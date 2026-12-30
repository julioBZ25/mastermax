import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { diceRange } from '../../../convex/rules/dice';
import { CR_VALUES, CR_XP, MONSTER_LIMITS, MONSTER_SIZES } from '../../../convex/rules/monsters';
import { defaultMonsterToken } from '../../../convex/rules/monsterToken';
import { ABILITIES, DAMAGE_TYPES } from '../../content/catalog';
import {
  CATALOG_PHRASES,
  monsterSizeLabel,
  monsterTypeLabel,
  storedMonsterSize,
  storedMonsterType,
  useCatalogPhrases,
} from '../../content/phrases/catalog';
import { CHARACTER_PHRASES } from '../../content/phrases/characters';
import { imageErrorText, TOKEN_PHRASES } from '../../content/phrases/tokens';
import { uploadBlob } from '../../tokens/image';
import { useTerms, ES_TERMS, type Terms } from '../../content/terms';
import { Token } from '../../tokens/Token';
import { TokenPicker, type TokenSelection } from '../../tokens/TokenPicker';
import { Icon } from '../../ui/icons';
import { SelectOrOther } from '../../ui/SelectOrOther';
import ui from '../../ui/ui.module.css';
import { errorMessage, toInt } from '../personajes/shared';
import styles from './bestiario.module.css';
import { keepOriginal, toFeet } from '../../content/distance';

type Loaded = NonNullable<FunctionReturnType<typeof api.bestiary.get>>;
type FeatureKind = 'traits' | 'actions' | 'bonusActions' | 'reactions' | 'legendaryActions';

type FeatureDraft = {
  key: number;
  name: string;
  description: string;
  bonus: string;
  damage: string;
  damageType: string;
  // No se editan, pero se conservan al guardar (vienen de una copia del SRD).
  attackType?: string;
  extraDamage?: { damage: string; damageType: string }[];
  /** Descripción guardada, antes de convertirla a pies. */
  original?: string;
};

const FEATURE_SECTIONS = [
  { kind: 'traits', title: 'traitsTitle', attack: false },
  { kind: 'actions', title: 'actionsTitle', attack: true },
  { kind: 'bonusActions', title: 'bonusActionsTitle', attack: true },
  { kind: 'reactions', title: 'reactionsTitle', attack: true },
  { kind: 'legendaryActions', title: 'legendaryActionsTitle', attack: true },
] as const;

type Draft = {
  name: string;
  size: string;
  type: string;
  alignment: string;
  ac: string;
  hp: string;
  hpFormula: string;
  speed: string;
  cr: string;
  xp: string;
  abilities: Record<string, string>;
  saves: Record<string, string>;
  skills: string;
  senses: string;
  languages: string;
  resist: string;
  vuln: string;
  immune: string;
  condImmune: string;
  legendaryIntro: string;
  features: Record<FeatureKind, FeatureDraft[]>;
  /** Textos guardados de los campos que se muestran convertidos a pies. */
  original?: Partial<Record<'speed' | 'senses' | 'languages' | 'legendaryIntro', string>>;
};

let nextKey = 1;
const lines = (a: string[]) => a.join('\n');

function featureDrafts(items: Loaded['actions'], lang: Terms['lang']): FeatureDraft[] {
  return items.map((f) => ({
    key: nextKey++,
    name: f.name,
    description: toFeet(f.description, lang),
    original: f.description,
    bonus: f.bonus === undefined ? '' : String(f.bonus),
    damage: f.damage ?? '',
    damageType: f.damageType ?? '',
    attackType: f.attackType,
    extraDamage: f.extraDamage,
  }));
}

function emptyDraft(lang: Terms['lang']): Draft {
  const abilities: Record<string, string> = {};
  for (const a of ABILITIES) abilities[a.key] = '10';
  return {
    name: '',
    size: 'Mediano',
    type: '',
    alignment: '',
    ac: '10',
    hp: '10',
    hpFormula: '',
    speed: toFeet('9 m', lang),
    cr: '0',
    xp: '',
    abilities,
    saves: {},
    skills: '',
    senses: '',
    languages: '',
    resist: '',
    vuln: '',
    immune: '',
    condImmune: '',
    legendaryIntro: '',
    features: { traits: [], actions: [], bonusActions: [], reactions: [], legendaryActions: [] },
  };
}

/** El tipo, que es texto libre, se edita en el idioma de los términos. */
function draftFrom(m: Loaded, t: Terms): Draft {
  const saves: Record<string, string> = {};
  for (const [k, v] of Object.entries(m.saves)) saves[k] = String(v);
  return {
    name: m.name,
    size: m.size ?? '',
    type: monsterTypeLabel(m.type, t.lang),
    alignment: m.alignment ?? '',
    ac: String(m.ac),
    hp: String(m.hp),
    hpFormula: m.hpFormula ?? '',
    speed: toFeet(m.speed, t.lang),
    cr: m.cr,
    xp: m.xp === null ? '' : String(m.xp),
    abilities: Object.fromEntries(Object.entries(m.abilities).map(([k, v]) => [k, String(v)])),
    saves,
    skills: m.skills ?? '',
    senses: toFeet(m.senses ?? '', t.lang),
    languages: toFeet(m.languages ?? '', t.lang),
    resist: lines(m.resist),
    vuln: lines(m.vuln),
    immune: lines(m.immune),
    condImmune: lines(m.condImmune),
    legendaryIntro: toFeet(m.legendaryIntro ?? '', t.lang),
    original: {
      speed: m.speed,
      senses: m.senses ?? '',
      languages: m.languages ?? '',
      legendaryIntro: m.legendaryIntro ?? '',
    },
    features: {
      traits: featureDrafts(m.traits, t.lang),
      actions: featureDrafts(m.actions, t.lang),
      bonusActions: featureDrafts(m.bonusActions, t.lang),
      reactions: featureDrafts(m.reactions, t.lang),
      legendaryActions: featureDrafts(m.legendaryActions, t.lang),
    },
  };
}

const splitLines = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

function featureArgs(items: FeatureDraft[], t: Terms) {
  const p = CATALOG_PHRASES[t.lang];
  const c = CHARACTER_PHRASES[t.lang];
  return items.map((f) => ({
    name: f.name.trim(),
    description: keepOriginal(f.description.trim(), f.original ?? ''),
    ...(f.attackType ? { attackType: f.attackType } : {}),
    ...(f.bonus.trim() !== '' ? { bonus: toInt(f.bonus, p.bonusFieldError(f.name), c) } : {}),
    ...(f.damage.trim() !== '' ? { damage: f.damage.trim() } : {}),
    ...(f.damageType.trim() !== '' ? { damageType: f.damageType.trim() } : {}),
    ...(f.extraDamage && f.extraDamage.length > 0 ? { extraDamage: f.extraDamage } : {}),
  }));
}

/** Convierte el formulario en los argumentos de `monsters.create` / `monsters.update`. */
export function draftToArgs(d: Draft, t: Terms = ES_TERMS) {
  const p = CATALOG_PHRASES[t.lang];
  const c = CHARACTER_PHRASES[t.lang];
  const saves: Record<string, number> = {};
  for (const [k, v] of Object.entries(d.saves)) {
    if (v.trim() !== '') saves[k] = toInt(v, p.saveFieldError, c);
  }
  const abilities = Object.fromEntries(
    ABILITIES.map((a) => [a.key, toInt(d.abilities[a.key] ?? '', t.ability(a.key)!, c)]),
  ) as Record<'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha', number>;
  // Lo que no se tocó se guarda tal como estaba, en metros incluidos.
  const stored = (key: keyof NonNullable<Draft['original']>) =>
    keepOriginal(d[key].trim(), d.original?.[key] ?? '') || undefined;
  return {
    name: d.name.trim(),
    ac: toInt(d.ac, p.acField, c),
    hp: toInt(d.hp, p.hpFieldError, c),
    hpFormula: d.hpFormula.trim() || undefined,
    type: storedMonsterType(d.type.trim()) || undefined,
    size: storedMonsterSize(d.size.trim()) || undefined,
    alignment: d.alignment.trim() || undefined,
    speed: stored('speed'),
    cr: d.cr,
    xp: d.xp.trim() === '' ? undefined : toInt(d.xp, p.xpFieldError, c),
    abilities,
    saves,
    skills: d.skills.trim() || undefined,
    senses: stored('senses'),
    languages: stored('languages'),
    resist: splitLines(d.resist),
    vuln: splitLines(d.vuln),
    immune: splitLines(d.immune),
    condImmune: splitLines(d.condImmune),
    traits: featureArgs(d.features.traits, t),
    actions: featureArgs(d.features.actions, t),
    bonusActions: featureArgs(d.features.bonusActions, t),
    reactions: featureArgs(d.features.reactions, t),
    legendaryActions: featureArgs(d.features.legendaryActions, t),
    legendaryIntro: stored('legendaryIntro'),
  };
}

/** /bestiario/nuevo y /bestiario/:id/editar */
export function MonsterEditor() {
  const { id } = useParams();
  const existing = useQuery(api.bestiary.get, id ? { id } : 'skip');
  const p = useCatalogPhrases();
  if (id && existing === undefined) {
    return (
      <main className={ui.shell}>
        <p role="status" className={ui.text}>
          {p.loading}
        </p>
      </main>
    );
  }
  if (id && existing === null) {
    return (
      <main className={ui.shell}>
        <div className={ui.column}>
          <p role="alert" className={ui.error}>
            {p.notInBestiary}
          </p>
          <Link to="/bestiario" className={ui.btn}>
            {p.backToBestiary}
          </Link>
        </div>
      </main>
    );
  }
  return <MonsterForm monster={existing ?? null} />;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={`${ui.frame} ${ui.stack}`} aria-label={title}>
      <h2 className={ui.sectionTitle} style={{ margin: 0 }}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function MonsterForm({ monster }: { monster: Loaded | null }) {
  const navigate = useNavigate();
  const t = useTerms();
  const p = useCatalogPhrases();
  const create = useMutation(api.monsters.create);
  const update = useMutation(api.monsters.update);
  const generateUploadUrl = useMutation(api.monsters.generateUploadUrl);
  const [draft, setDraft] = useState<Draft>(() =>
    monster ? draftFrom(monster, t) : emptyDraft(t.lang),
  );
  const [token, setToken] = useState<TokenSelection | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  function setFeature(kind: FeatureKind, key: number, patch: Partial<FeatureDraft>) {
    setDraft((d) => ({
      ...d,
      features: {
        ...d.features,
        [kind]: d.features[kind].map((f) => (f.key === key ? { ...f, ...patch } : f)),
      },
    }));
  }
  function addFeature(kind: FeatureKind) {
    setDraft((d) => ({
      ...d,
      features: {
        ...d.features,
        [kind]: [
          ...d.features[kind],
          { key: nextKey++, name: '', description: '', bonus: '', damage: '', damageType: '' },
        ],
      },
    }));
  }
  function removeFeature(kind: FeatureKind, key: number) {
    setDraft((d) => ({
      ...d,
      features: { ...d.features, [kind]: d.features[kind].filter((f) => f.key !== key) },
    }));
  }

  const range = diceRange(draft.hpFormula);
  function useAverage() {
    if (range) set('hp', String(Math.max(1, Math.floor((range.min + range.max) / 2))));
  }

  const previewToken =
    token?.kind === 'image'
      ? ({ kind: 'upload', url: token.previewUrl } as const)
      : token?.kind === 'pool'
        ? token
        : (monster?.token ?? defaultMonsterToken(storedMonsterType(draft.type), draft.name));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const args = draftToArgs(draft, t);
      let tokenArg:
        | { kind: 'pool'; key: string; color: string }
        | { kind: 'upload'; storageId: Id<'_storage'> }
        | undefined;
      if (token?.kind === 'pool') tokenArg = { kind: 'pool', key: token.key, color: token.color };
      else if (token?.kind === 'image') {
        const url = await generateUploadUrl({});
        tokenArg = {
          kind: 'upload',
          storageId: (await uploadBlob(url, token.blob)) as Id<'_storage'>,
        };
      }
      if (monster) {
        await update({ monsterId: monster.id as Id<'monsters'>, ...args, token: tokenArg });
        navigate(`/bestiario/${monster.id}`);
      } else {
        const newId = await create({ ...args, token: tokenArg });
        navigate(`/bestiario/${newId}`);
      }
    } catch (err) {
      setError(imageErrorText(errorMessage(err, CHARACTER_PHRASES[t.lang]), TOKEN_PHRASES[t.lang]));
      setBusy(false);
    }
  }

  const text = (label: string, key: 'name' | 'type' | 'alignment' | 'speed', props = {}) => (
    <label className={ui.field}>
      {label}
      <input
        className={ui.input}
        value={draft[key]}
        onChange={(e) => set(key, e.target.value)}
        {...props}
      />
    </label>
  );

  return (
    <main className={ui.shell}>
      <form className={styles.wide} onSubmit={onSubmit} noValidate>
        <Link to={monster ? `/bestiario/${monster.id}` : '/bestiario'} className={styles.back}>
          ← {monster ? p.viewMonster : p.bestiary}
        </Link>
        <header className={ui.stack} style={{ gap: 'var(--space-2)' }}>
          <h1 className={ui.title}>{monster ? p.editMonster : p.newMonster}</h1>
          {monster?.basedOnSrd ? <p className={ui.meta}>{p.basedOnNote}</p> : null}
        </header>

        <Section title={p.identity}>
          {text(p.name, 'name', { maxLength: MONSTER_LIMITS.nameMax, required: true })}
          <div className={styles.grid2}>
            <label className={ui.field}>
              {p.size}
              <select
                className={ui.input}
                value={draft.size}
                onChange={(e) => set('size', e.target.value)}
              >
                <option value="">{p.noSize}</option>
                {draft.size && !(MONSTER_SIZES as readonly string[]).includes(draft.size) ? (
                  <option value={draft.size}>{monsterSizeLabel(draft.size, t.lang)}</option>
                ) : null}
                {MONSTER_SIZES.map((s) => (
                  <option key={s} value={s}>
                    {monsterSizeLabel(s, t.lang)}
                  </option>
                ))}
              </select>
            </label>
            {text(p.typeLabel, 'type', { placeholder: p.typePlaceholder })}
            {text(p.alignment, 'alignment', { placeholder: p.alignmentPlaceholder })}
          </div>
          <div className={styles.tokenRow}>
            <Token token={previewToken} size={72} label={p.monsterToken} />
            <button type="button" className={ui.btn} onClick={() => setPicking((p) => !p)}>
              {picking ? p.close : p.changeToken}
            </button>
            {token === null && !monster ? (
              <span className={ui.meta}>{p.defaultTokenNote}</span>
            ) : null}
          </div>
          {picking ? (
            <TokenPicker allowed="all" value={token} onChange={setToken} defaultColor="rojo" />
          ) : null}
        </Section>

        <Section title={p.combatSection}>
          <div className={styles.grid2}>
            <label className={ui.field}>
              {t.armorClass} ({t.ac})
              <input
                className={ui.input}
                type="number"
                inputMode="numeric"
                min={MONSTER_LIMITS.acMin}
                max={MONSTER_LIMITS.acMax}
                value={draft.ac}
                onChange={(e) => set('ac', e.target.value)}
              />
            </label>
            <label className={ui.field}>
              {t.hitPointsField}
              <input
                className={ui.input}
                type="number"
                inputMode="numeric"
                min={MONSTER_LIMITS.hpMin}
                max={MONSTER_LIMITS.hpMax}
                value={draft.hp}
                onChange={(e) => set('hp', e.target.value)}
              />
            </label>
            <label className={ui.field}>
              {p.hpFormulaLabel}
              <input
                className={ui.input}
                value={draft.hpFormula}
                placeholder="8d10+24"
                autoCapitalize="none"
                onChange={(e) => set('hpFormula', e.target.value)}
              />
              {range ? (
                <span className={ui.meta}>
                  {p.diceRange(Math.max(1, range.min), range.max)}{' '}
                  <button type="button" className={ui.link} onClick={useAverage}>
                    {p.useAverage}
                  </button>
                </span>
              ) : null}
            </label>
            {text(t.speed, 'speed', { placeholder: p.speedPlaceholder })}
            <label className={ui.field}>
              {t.challenge} ({t.cr})
              <select
                className={ui.input}
                value={draft.cr}
                onChange={(e) => set('cr', e.target.value)}
              >
                {CR_VALUES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className={ui.field}>
              {p.xpField}
              <input
                className={ui.input}
                type="number"
                inputMode="numeric"
                min={0}
                value={draft.xp}
                placeholder={String(CR_XP[draft.cr] ?? '')}
                onChange={(e) => set('xp', e.target.value)}
              />
            </label>
          </div>
        </Section>

        <Section title={p.abilitiesAndSaves}>
          <div className={styles.abilityGrid}>
            {ABILITIES.map((a) => (
              <label key={a.key} className={ui.field}>
                {t.abilityShort(a.key)}
                <input
                  className={ui.input}
                  type="number"
                  inputMode="numeric"
                  min={MONSTER_LIMITS.abilityMin}
                  max={MONSTER_LIMITS.abilityMax}
                  aria-label={t.ability(a.key)!}
                  value={draft.abilities[a.key] ?? ''}
                  onChange={(e) =>
                    set('abilities', { ...draft.abilities, [a.key]: e.target.value })
                  }
                />
              </label>
            ))}
          </div>
          <p className={ui.meta}>{p.saveHelp}</p>
          <div className={styles.abilityGrid}>
            {ABILITIES.map((a) => (
              <label key={a.key} className={ui.field}>
                {p.saveColumn(t.abilityShort(a.key))}
                <input
                  className={ui.input}
                  type="number"
                  inputMode="numeric"
                  aria-label={p.saveAria(t.ability(a.key)!)}
                  value={draft.saves[a.key] ?? ''}
                  onChange={(e) => set('saves', { ...draft.saves, [a.key]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <label className={ui.field}>
            {t.skillsTitle}
            <input
              className={ui.input}
              value={draft.skills}
              placeholder={p.skillsPlaceholder}
              onChange={(e) => set('skills', e.target.value)}
            />
          </label>
        </Section>

        <Section title={p.defenses}>
          <p className={ui.meta}>{p.onePerLine}</p>
          <div className={styles.grid2}>
            {(
              [
                ['resist', t.resistances],
                ['vuln', t.vulnerabilities],
                ['immune', p.damageImmunities],
                ['condImmune', p.conditionImmunities],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className={ui.field}>
                {label}
                <textarea
                  className={`${ui.input} ${styles.textarea}`}
                  value={draft[key]}
                  onChange={(e) => set(key, e.target.value)}
                />
              </label>
            ))}
          </div>
          <label className={ui.field}>
            {t.senses}
            <input
              className={ui.input}
              value={draft.senses}
              placeholder={p.sensesPlaceholder}
              onChange={(e) => set('senses', e.target.value)}
            />
          </label>
          <label className={ui.field}>
            {t.languages}
            <input
              className={ui.input}
              value={draft.languages}
              placeholder={p.languagesPlaceholder}
              onChange={(e) => set('languages', e.target.value)}
            />
          </label>
        </Section>

        {FEATURE_SECTIONS.map(({ kind, title: titleKey, attack }) => {
          const title = t[titleKey];
          return (
            <Section key={kind} title={title}>
              {kind === 'legendaryActions' ? (
                <label className={ui.field}>
                  {p.introduction}
                  <textarea
                    className={`${ui.input} ${styles.textarea}`}
                    value={draft.legendaryIntro}
                    onChange={(e) => set('legendaryIntro', e.target.value)}
                  />
                </label>
              ) : null}
              {draft.features[kind].length === 0 ? (
                <p className={ui.meta}>{p.noFeatures(kind, title)}</p>
              ) : null}
              {draft.features[kind].map((f, i) => (
                <div
                  key={f.key}
                  className={styles.feature}
                  role="group"
                  aria-label={`${title} ${i + 1}`}
                >
                  <label className={ui.field}>
                    {p.name}
                    <input
                      className={ui.input}
                      value={f.name}
                      maxLength={MONSTER_LIMITS.featureNameMax}
                      onChange={(e) => setFeature(kind, f.key, { name: e.target.value })}
                    />
                  </label>
                  {attack ? (
                    <div className={styles.grid2}>
                      <label className={ui.field}>
                        {t.attackBonus}
                        <input
                          className={ui.input}
                          type="number"
                          inputMode="numeric"
                          value={f.bonus}
                          onChange={(e) => setFeature(kind, f.key, { bonus: e.target.value })}
                        />
                      </label>
                      <label className={ui.field}>
                        {p.damageDice}
                        <input
                          className={ui.input}
                          value={f.damage}
                          placeholder="1d6+2"
                          autoCapitalize="none"
                          onChange={(e) => setFeature(kind, f.key, { damage: e.target.value })}
                        />
                      </label>
                      <SelectOrOther
                        label={t.damageTypeLabel}
                        otherLabel={p.typeDamage}
                        emptyLabel={p.noType}
                        otherOptionLabel={p.otherType}
                        ignoreCase
                        options={DAMAGE_TYPES}
                        labelOf={t.damageType}
                        value={f.damageType}
                        maxLength={30}
                        onChange={(damageType) => setFeature(kind, f.key, { damageType })}
                      />
                    </div>
                  ) : null}
                  <label className={ui.field}>
                    {p.description}
                    <textarea
                      className={`${ui.input} ${styles.textarea}`}
                      value={f.description}
                      onChange={(e) => setFeature(kind, f.key, { description: e.target.value })}
                    />
                  </label>
                  <button
                    type="button"
                    className={`${ui.btn} ${ui.danger}`}
                    style={{ alignSelf: 'flex-start' }}
                    aria-label={p.removeAria(f.name || `${title} ${i + 1}`)}
                    onClick={() => removeFeature(kind, f.key)}
                  >
                    <Icon name="trash" size={18} /> {p.remove}
                  </button>
                </div>
              ))}
              <button
                type="button"
                className={ui.btn}
                style={{ alignSelf: 'flex-start' }}
                onClick={() => addFeature(kind)}
              >
                <Icon name="plus" size={18} /> {p.addFeature(kind)}
              </button>
            </Section>
          );
        })}

        {error ? (
          <p role="alert" className={ui.error}>
            {error}
          </p>
        ) : null}
        <div className={ui.row}>
          <button type="submit" className={`${ui.btn} ${ui.primary}`} disabled={busy}>
            {busy ? p.saving : monster ? p.saveChanges : p.createMonster}
          </button>
          <Link to={monster ? `/bestiario/${monster.id}` : '/bestiario'} className={ui.btn}>
            {p.cancel}
          </Link>
        </div>
      </form>
    </main>
  );
}
