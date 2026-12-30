import { useMutation, useQuery } from 'convex/react';
import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import {
  ABILITIES,
  DAMAGE_TYPES,
  DICE_RE,
  RESOLUTIONS,
  SCHOOLS,
  levelName,
} from '../../content/catalog';
import {
  CATALOG_PHRASES,
  spellValueLabel,
  storedSpellValue,
  useCatalogPhrases,
  type CatalogPhrases,
} from '../../content/phrases/catalog';
import { useTerms } from '../../content/terms';
import { SelectOrOther } from '../../ui/SelectOrOther';
import ui from '../../ui/ui.module.css';
import styles from './catalog.module.css';
import { BackLink, Loading, errorText } from './shared';
import { toFeet } from '../../content/distance';

type Draft = {
  name: string;
  nameEn: string;
  level: string;
  school: string;
  time: string;
  range: string;
  components: string;
  duration: string;
  concentration: boolean;
  ritual: boolean;
  resolution: string;
  saveAbility: string;
  damage: string;
  damageType: string;
  scaling: string;
  description: string;
};

const EMPTY: Draft = {
  name: '',
  nameEn: '',
  level: '1',
  school: 'Evocación',
  time: 'Acción',
  range: '',
  components: 'V, S',
  duration: 'Instantáneo',
  concentration: false,
  ritual: false,
  resolution: 'none',
  saveAbility: 'dex',
  damage: '',
  damageType: '',
  scaling: '',
  description: '',
};

/** Validación local (el servidor vuelve a validar, §9.2). Devuelve un mensaje o null. */
export function validateDraft(d: Draft, p: CatalogPhrases = CATALOG_PHRASES.es): string | null {
  if (d.name.trim() === '') return p.errName;
  const level = Number(d.level);
  if (!Number.isInteger(level) || level < 0 || level > 9) return p.errLevel;
  for (const field of ['time', 'range', 'components', 'duration'] as const) {
    if (d[field].trim() === '') return p.errRequired(field);
  }
  const dice = d.damage.replace(/\s+/g, '').toLowerCase();
  if (dice !== '' && !DICE_RE.test(dice)) return p.errDiceFormat;
  if (d.damageType.trim() !== '' && dice === '') return p.errDamageWithoutDice;
  return null;
}

const CONVERTED = ['time', 'range', 'components', 'duration', 'scaling', 'description'] as const;

/**
 * Los valores conocidos se editan en el idioma de los términos (se guardan en español), y las
 * distancias en pies.
 */
function shownDraft(d: Draft, lang: 'es' | 'en'): Draft {
  const shown = {
    ...d,
    time: spellValueLabel(d.time, lang),
    range: spellValueLabel(d.range, lang),
    duration: spellValueLabel(d.duration, lang),
  };
  for (const field of CONVERTED) shown[field] = toFeet(shown[field], lang);
  return shown;
}

function Form({ stored, spellId }: { stored: Draft; spellId?: string }) {
  const create = useMutation(api.spells.createCustom);
  const update = useMutation(api.spells.updateCustom);
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const t = useTerms();
  const p = useCatalogPhrases();
  const [initial] = useState(() => shownDraft(stored, p.lang));
  const [d, setD] = useState<Draft>(initial);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const problem = validateDraft(d, p);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    // Sin el argumento el servidor conserva lo que haya; vacío lo borra.
    const nameEn = d.nameEn.trim();
    // Un campo sin tocar se guarda exactamente como estaba (de eso depende el inglés).
    const saved = (field: (typeof CONVERTED)[number]) =>
      d[field] === initial[field]
        ? stored[field]
        : field === 'time' || field === 'range' || field === 'duration'
          ? storedSpellValue(d[field].trim())
          : d[field].trim();
    const args = {
      name: d.name.trim(),
      ...(nameEn !== '' || initial.nameEn !== '' ? { nameEn } : {}),
      level: Number(d.level),
      school: d.school,
      time: saved('time'),
      range: saved('range'),
      components: saved('components'),
      duration: saved('duration'),
      concentration: d.concentration,
      ritual: d.ritual,
      resolution: d.resolution,
      saveAbility: d.resolution === 'save' ? d.saveAbility : undefined,
      damage: d.damage.trim() === '' ? undefined : d.damage.trim(),
      damageType: d.damageType.trim() === '' ? undefined : d.damageType.trim(),
      scaling: d.scaling.trim() === '' ? undefined : saved('scaling'),
      description: saved('description'),
    };
    try {
      const id = spellId
        ? (await update({ spellId: spellId as never, ...args }), spellId)
        : await create(args);
      navigate(`/catalogo/conjuros/propio/${id}`, { replace: true });
    } catch (err) {
      setError(errorText(err, p.saveSpellError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className={`${ui.frame} ${ui.stack}`}
      onSubmit={onSubmit}
      noValidate
      aria-label={p.ownSpellForm}
    >
      <h1 className={ui.title}>{spellId ? p.editSpell : p.newSpell}</h1>
      <label className={ui.field}>
        {p.name}
        <input
          className={ui.input}
          value={d.name}
          maxLength={120}
          onChange={(e) => set('name', e.target.value)}
        />
      </label>
      <label className={ui.field}>
        {p.englishName}
        <input
          className={ui.input}
          value={d.nameEn}
          maxLength={120}
          placeholder={p.optional}
          lang="en"
          onChange={(e) => set('nameEn', e.target.value)}
        />
      </label>
      <div className={styles.grid2}>
        <label className={ui.field}>
          {t.level}
          <select
            className={ui.input}
            value={d.level}
            onChange={(e) => set('level', e.target.value)}
          >
            {Array.from({ length: 10 }, (_, i) => (
              <option key={i} value={i}>
                {levelName(i, t)}
              </option>
            ))}
          </select>
        </label>
        <label className={ui.field}>
          {t.schoolLabel}
          <select
            className={ui.input}
            value={d.school}
            onChange={(e) => set('school', e.target.value)}
          >
            {SCHOOLS.map((s) => (
              <option key={s} value={s}>
                {t.school(s)}
              </option>
            ))}
          </select>
        </label>
        <label className={ui.field}>
          {t.castingTime}
          <input
            className={ui.input}
            value={d.time}
            maxLength={120}
            onChange={(e) => set('time', e.target.value)}
          />
        </label>
        <label className={ui.field}>
          {t.range}
          <input
            className={ui.input}
            value={d.range}
            maxLength={120}
            placeholder={p.rangePlaceholder}
            onChange={(e) => set('range', e.target.value)}
          />
        </label>
        <label className={ui.field}>
          {t.components}
          <input
            className={ui.input}
            value={d.components}
            maxLength={120}
            placeholder={p.componentsPlaceholder}
            onChange={(e) => set('components', e.target.value)}
          />
        </label>
        <label className={ui.field}>
          {t.duration}
          <input
            className={ui.input}
            value={d.duration}
            maxLength={120}
            onChange={(e) => set('duration', e.target.value)}
          />
        </label>
      </div>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={d.concentration}
          onChange={(e) => set('concentration', e.target.checked)}
        />
        {t.concentration}
      </label>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={d.ritual}
          onChange={(e) => set('ritual', e.target.checked)}
        />
        {t.ritual}
      </label>
      <div className={styles.grid2}>
        <label className={ui.field}>
          {p.resolutionLabel}
          <select
            className={ui.input}
            value={d.resolution}
            onChange={(e) => set('resolution', e.target.value)}
          >
            {RESOLUTIONS.map((r) => (
              <option key={r.value} value={r.value}>
                {p.resolutionOption(r.value)}
              </option>
            ))}
          </select>
        </label>
        {d.resolution === 'save' ? (
          <label className={ui.field}>
            {p.saveOfLabel}
            <select
              className={ui.input}
              value={d.saveAbility}
              onChange={(e) => set('saveAbility', e.target.value)}
            >
              {ABILITIES.map((a) => (
                <option key={a.key} value={a.key}>
                  {t.ability(a.key)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className={ui.field}>
          {p.damageDice}
          <input
            className={ui.input}
            value={d.damage}
            placeholder="2d6 o 1d10+3"
            inputMode="text"
            autoCapitalize="none"
            onChange={(e) => set('damage', e.target.value)}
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
          value={d.damageType}
          maxLength={40}
          onChange={(v) => set('damageType', v)}
        />
      </div>
      <label className={ui.field}>
        {p.higherLevelsField}
        <textarea
          className={`${ui.input} ${styles.textarea}`}
          value={d.scaling}
          onChange={(e) => set('scaling', e.target.value)}
        />
      </label>
      <label className={ui.field}>
        {p.description}
        <textarea
          className={`${ui.input} ${styles.textarea}`}
          value={d.description}
          onChange={(e) => set('description', e.target.value)}
        />
      </label>
      {error ? (
        <p role="alert" className={ui.error}>
          {error}
        </p>
      ) : null}
      <div className={ui.row}>
        <button type="submit" className={`${ui.btn} ${ui.primary}`} disabled={busy}>
          {busy ? p.saving : p.saveSpell}
        </button>
      </div>
    </form>
  );
}

export function SpellFormPage() {
  const { id } = useParams();
  const p = useCatalogPhrases();
  const editing = id !== undefined;
  const spell = useQuery(api.catalog.getSpell, editing ? { source: 'custom', id } : 'skip');
  return (
    <main className={ui.shell}>
      <div className={styles.wide}>
        <BackLink />
        {!editing ? (
          <Form stored={EMPTY} />
        ) : spell === undefined ? (
          <Loading />
        ) : spell === null ? (
          <p role="alert" className={ui.error}>
            {p.spellNotFound}
          </p>
        ) : (
          <Form
            spellId={spell.id}
            stored={{
              name: spell.nameEs,
              nameEn: spell.nameEn ?? '',
              level: String(spell.level),
              school: spell.school,
              time: spell.time,
              range: spell.range,
              components: spell.components,
              duration: spell.duration,
              concentration: spell.concentration,
              ritual: spell.ritual,
              resolution: spell.resolution ?? 'none',
              saveAbility: spell.saveAbility ?? 'dex',
              damage: spell.damage ?? '',
              damageType: spell.damageType ?? '',
              scaling: spell.scaling ?? '',
              description: spell.description,
            }}
          />
        )}
      </div>
    </main>
  );
}
