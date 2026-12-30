import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { diceRange } from '../../../convex/rules/dice';
import { CR_VALUES, CR_XP, MONSTER_LIMITS, MONSTER_SIZES } from '../../../convex/rules/monsters';
import { defaultMonsterToken } from '../../../convex/rules/monsterToken';
import { ABILITIES, DAMAGE_TYPES, SRD_LABEL } from '../../content/catalog';
import { uploadBlob } from '../../tokens/image';
import { useTerms, ES_TERMS, type Terms } from '../../content/terms';
import { Token } from '../../tokens/Token';
import { TokenPicker, type TokenSelection } from '../../tokens/TokenPicker';
import { Icon } from '../../ui/icons';
import { SelectOrOther } from '../../ui/SelectOrOther';
import ui from '../../ui/ui.module.css';
import { errorMessage, toInt } from '../personajes/shared';
import styles from './bestiario.module.css';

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
};

const FEATURE_SECTIONS: { kind: FeatureKind; title: string; attack: boolean; add: string }[] = [
  { kind: 'traits', title: 'Rasgos', attack: false, add: 'Añadir rasgo' },
  { kind: 'actions', title: 'Acciones', attack: true, add: 'Añadir acción' },
  {
    kind: 'bonusActions',
    title: 'Acciones adicionales',
    attack: true,
    add: 'Añadir acción adicional',
  },
  { kind: 'reactions', title: 'Reacciones', attack: true, add: 'Añadir reacción' },
  {
    kind: 'legendaryActions',
    title: 'Acciones legendarias',
    attack: true,
    add: 'Añadir acción legendaria',
  },
];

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
};

let nextKey = 1;
const lines = (a: string[]) => a.join('\n');

function featureDrafts(items: Loaded['actions']): FeatureDraft[] {
  return items.map((f) => ({
    key: nextKey++,
    name: f.name,
    description: f.description,
    bonus: f.bonus === undefined ? '' : String(f.bonus),
    damage: f.damage ?? '',
    damageType: f.damageType ?? '',
    attackType: f.attackType,
    extraDamage: f.extraDamage,
  }));
}

function emptyDraft(): Draft {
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
    speed: '9 m',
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

function draftFrom(m: Loaded): Draft {
  const saves: Record<string, string> = {};
  for (const [k, v] of Object.entries(m.saves)) saves[k] = String(v);
  return {
    name: m.name,
    size: m.size ?? '',
    type: m.type,
    alignment: m.alignment ?? '',
    ac: String(m.ac),
    hp: String(m.hp),
    hpFormula: m.hpFormula ?? '',
    speed: m.speed,
    cr: m.cr,
    xp: m.xp === null ? '' : String(m.xp),
    abilities: Object.fromEntries(Object.entries(m.abilities).map(([k, v]) => [k, String(v)])),
    saves,
    skills: m.skills ?? '',
    senses: m.senses ?? '',
    languages: m.languages ?? '',
    resist: lines(m.resist),
    vuln: lines(m.vuln),
    immune: lines(m.immune),
    condImmune: lines(m.condImmune),
    legendaryIntro: m.legendaryIntro ?? '',
    features: {
      traits: featureDrafts(m.traits),
      actions: featureDrafts(m.actions),
      bonusActions: featureDrafts(m.bonusActions),
      reactions: featureDrafts(m.reactions),
      legendaryActions: featureDrafts(m.legendaryActions),
    },
  };
}

const splitLines = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

function featureArgs(items: FeatureDraft[]) {
  return items.map((f) => ({
    name: f.name.trim(),
    description: f.description.trim(),
    ...(f.attackType ? { attackType: f.attackType } : {}),
    ...(f.bonus.trim() !== '' ? { bonus: toInt(f.bonus, `El bonificador de «${f.name}»`) } : {}),
    ...(f.damage.trim() !== '' ? { damage: f.damage.trim() } : {}),
    ...(f.damageType.trim() !== '' ? { damageType: f.damageType.trim() } : {}),
    ...(f.extraDamage && f.extraDamage.length > 0 ? { extraDamage: f.extraDamage } : {}),
  }));
}

/** Convierte el formulario en los argumentos de `monsters.create` / `monsters.update`. */
export function draftToArgs(d: Draft, t: Terms = ES_TERMS) {
  const saves: Record<string, number> = {};
  for (const [k, v] of Object.entries(d.saves)) {
    if (v.trim() !== '') saves[k] = toInt(v, 'La salvación');
  }
  const abilities = Object.fromEntries(
    ABILITIES.map((a) => [a.key, toInt(d.abilities[a.key] ?? '', t.ability(a.key)!)]),
  ) as Record<'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha', number>;
  return {
    name: d.name.trim(),
    ac: toInt(d.ac, `La ${t.ac}`),
    hp: toInt(d.hp, `Los ${t.hp}`),
    hpFormula: d.hpFormula.trim() || undefined,
    type: d.type.trim() || undefined,
    size: d.size.trim() || undefined,
    alignment: d.alignment.trim() || undefined,
    speed: d.speed.trim() || undefined,
    cr: d.cr,
    xp: d.xp.trim() === '' ? undefined : toInt(d.xp, 'Los PX'),
    abilities,
    saves,
    skills: d.skills.trim() || undefined,
    senses: d.senses.trim() || undefined,
    languages: d.languages.trim() || undefined,
    resist: splitLines(d.resist),
    vuln: splitLines(d.vuln),
    immune: splitLines(d.immune),
    condImmune: splitLines(d.condImmune),
    traits: featureArgs(d.features.traits),
    actions: featureArgs(d.features.actions),
    bonusActions: featureArgs(d.features.bonusActions),
    reactions: featureArgs(d.features.reactions),
    legendaryActions: featureArgs(d.features.legendaryActions),
    legendaryIntro: d.legendaryIntro.trim() || undefined,
  };
}

/** /bestiario/nuevo y /bestiario/:id/editar */
export function MonsterEditor() {
  const { id } = useParams();
  const existing = useQuery(api.bestiary.get, id ? { id } : 'skip');
  if (id && existing === undefined) {
    return (
      <main className={ui.shell}>
        <p role="status" className={ui.text}>
          Cargando…
        </p>
      </main>
    );
  }
  if (id && existing === null) {
    return (
      <main className={ui.shell}>
        <div className={ui.column}>
          <p role="alert" className={ui.error}>
            No encontramos este monstruo en tu bestiario.
          </p>
          <Link to="/bestiario" className={ui.btn}>
            Volver al bestiario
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
  const create = useMutation(api.monsters.create);
  const update = useMutation(api.monsters.update);
  const generateUploadUrl = useMutation(api.monsters.generateUploadUrl);
  const [draft, setDraft] = useState<Draft>(() => (monster ? draftFrom(monster) : emptyDraft()));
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
        : (monster?.token ?? defaultMonsterToken(draft.type, draft.name));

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
      setError(errorMessage(err));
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
          ← {monster ? 'Ver el monstruo' : 'Bestiario'}
        </Link>
        <header className={ui.stack} style={{ gap: 'var(--space-2)' }}>
          <h1 className={ui.title}>{monster ? 'Editar monstruo' : 'Nuevo monstruo'}</h1>
          {monster?.basedOnSrd ? (
            <p className={ui.meta}>Basado en {SRD_LABEL}. Esta copia es tuya y puedes cambiarla.</p>
          ) : null}
        </header>

        <Section title="Identidad">
          {text('Nombre', 'name', { maxLength: MONSTER_LIMITS.nameMax, required: true })}
          <div className={styles.grid2}>
            <label className={ui.field}>
              Tamaño
              <select
                className={ui.input}
                value={draft.size}
                onChange={(e) => set('size', e.target.value)}
              >
                <option value="">Sin tamaño</option>
                {draft.size && !(MONSTER_SIZES as readonly string[]).includes(draft.size) ? (
                  <option value={draft.size}>{draft.size}</option>
                ) : null}
                {MONSTER_SIZES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            {text('Tipo', 'type', { placeholder: 'Bestia, Dragón, Muerto viviente…' })}
            {text('Alineamiento', 'alignment', { placeholder: 'caótico malvado' })}
          </div>
          <div className={styles.tokenRow}>
            <Token token={previewToken} size={72} label="Token del monstruo" />
            <button type="button" className={ui.btn} onClick={() => setPicking((p) => !p)}>
              {picking ? 'Cerrar' : 'Cambiar token'}
            </button>
            {token === null && !monster ? (
              <span className={ui.meta}>Si no eliges uno, se usa el que corresponde al tipo.</span>
            ) : null}
          </div>
          {picking ? (
            <TokenPicker allowed="all" value={token} onChange={setToken} defaultColor="rojo" />
          ) : null}
        </Section>

        <Section title="Combate">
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
              Fórmula de {t.hp}
              <input
                className={ui.input}
                value={draft.hpFormula}
                placeholder="8d10+24"
                autoCapitalize="none"
                onChange={(e) => set('hpFormula', e.target.value)}
              />
              {range ? (
                <span className={ui.meta}>
                  De {Math.max(1, range.min)} a {range.max}.{' '}
                  <button type="button" className={ui.link} onClick={useAverage}>
                    Usar el promedio como {t.hp}
                  </button>
                </span>
              ) : null}
            </label>
            {text('Velocidad', 'speed', { placeholder: '9 m, volar 18 m' })}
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
              Puntos de experiencia (PX)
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

        <Section title="Características y salvaciones">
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
          <p className={ui.meta}>
            Bonificador de salvación (déjalo vacío si{' '}
            {t.lang === 'en' ? `no es ${t.proficient}` : 'no tiene competencia'}).
          </p>
          <div className={styles.abilityGrid}>
            {ABILITIES.map((a) => (
              <label key={a.key} className={ui.field}>
                Salv. {t.abilityShort(a.key)}
                <input
                  className={ui.input}
                  type="number"
                  inputMode="numeric"
                  aria-label={`Salvación de ${t.ability(a.key)}`}
                  value={draft.saves[a.key] ?? ''}
                  onChange={(e) => set('saves', { ...draft.saves, [a.key]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <label className={ui.field}>
            Habilidades
            <input
              className={ui.input}
              value={draft.skills}
              placeholder="Percepción +4, Sigilo +6"
              onChange={(e) => set('skills', e.target.value)}
            />
          </label>
        </Section>

        <Section title="Defensas, sentidos e idiomas">
          <p className={ui.meta}>Una por línea.</p>
          <div className={styles.grid2}>
            {(
              [
                ['resist', 'Resistencias'],
                ['vuln', 'Vulnerabilidades'],
                ['immune', 'Inmunidades al daño'],
                ['condImmune', 'Inmunidades a estados'],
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
            Sentidos
            <input
              className={ui.input}
              value={draft.senses}
              placeholder="visión en la oscuridad 18 m; Percepción pasiva 9"
              onChange={(e) => set('senses', e.target.value)}
            />
          </label>
          <label className={ui.field}>
            Idiomas
            <input
              className={ui.input}
              value={draft.languages}
              placeholder="común, goblin"
              onChange={(e) => set('languages', e.target.value)}
            />
          </label>
        </Section>

        {FEATURE_SECTIONS.map(({ kind, title, attack, add }) => (
          <Section key={kind} title={title}>
            {kind === 'legendaryActions' ? (
              <label className={ui.field}>
                Introducción
                <textarea
                  className={`${ui.input} ${styles.textarea}`}
                  value={draft.legendaryIntro}
                  onChange={(e) => set('legendaryIntro', e.target.value)}
                />
              </label>
            ) : null}
            {draft.features[kind].length === 0 ? (
              <p className={ui.meta}>Sin {title.toLowerCase()}.</p>
            ) : null}
            {draft.features[kind].map((f, i) => (
              <div
                key={f.key}
                className={styles.feature}
                role="group"
                aria-label={`${title} ${i + 1}`}
              >
                <label className={ui.field}>
                  Nombre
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
                      Bono de ataque
                      <input
                        className={ui.input}
                        type="number"
                        inputMode="numeric"
                        value={f.bonus}
                        onChange={(e) => setFeature(kind, f.key, { bonus: e.target.value })}
                      />
                    </label>
                    <label className={ui.field}>
                      Dados de daño
                      <input
                        className={ui.input}
                        value={f.damage}
                        placeholder="1d6+2"
                        autoCapitalize="none"
                        onChange={(e) => setFeature(kind, f.key, { damage: e.target.value })}
                      />
                    </label>
                    <SelectOrOther
                      label="Tipo de daño"
                      otherLabel="Escribe el tipo de daño"
                      emptyLabel="Sin tipo"
                      otherOptionLabel="Otro…"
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
                  Descripción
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
                  aria-label={`Quitar ${f.name || `${title} ${i + 1}`}`}
                  onClick={() => removeFeature(kind, f.key)}
                >
                  <Icon name="trash" size={18} /> Quitar
                </button>
              </div>
            ))}
            <button
              type="button"
              className={ui.btn}
              style={{ alignSelf: 'flex-start' }}
              onClick={() => addFeature(kind)}
            >
              <Icon name="plus" size={18} /> {add}
            </button>
          </Section>
        ))}

        {error ? (
          <p role="alert" className={ui.error}>
            {error}
          </p>
        ) : null}
        <div className={ui.row}>
          <button type="submit" className={`${ui.btn} ${ui.primary}`} disabled={busy}>
            {busy ? 'Guardando…' : monster ? 'Guardar cambios' : 'Crear monstruo'}
          </button>
          <Link to={monster ? `/bestiario/${monster.id}` : '/bestiario'} className={ui.btn}>
            Cancelar
          </Link>
        </div>
      </form>
    </main>
  );
}
