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
  levelLabel,
} from '../../content/catalog';
import { useTerms } from '../../content/terms';
import { SelectOrOther } from '../../ui/SelectOrOther';
import ui from '../../ui/ui.module.css';
import styles from './catalog.module.css';
import { BackLink, Loading, errorText } from './shared';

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
export function validateDraft(d: Draft): string | null {
  if (d.name.trim() === '') return 'El nombre es obligatorio.';
  const level = Number(d.level);
  if (!Number.isInteger(level) || level < 0 || level > 9)
    return 'El nivel debe estar entre 0 (truco) y 9.';
  for (const [label, v] of [
    ['El tiempo de lanzamiento', d.time],
    ['El alcance', d.range],
    ['Los componentes', d.components],
    ['La duración', d.duration],
  ] as const) {
    if (v.trim() === '') return `${label} es obligatorio.`;
  }
  const dice = d.damage.replace(/\s+/g, '').toLowerCase();
  if (dice !== '' && !DICE_RE.test(dice))
    return 'Los dados de daño deben tener el formato 2d6 o 1d10+3.';
  if (d.damageType.trim() !== '' && dice === '')
    return 'Indica los dados de daño o quita el tipo de daño.';
  return null;
}

function Form({ initial, spellId }: { initial: Draft; spellId?: string }) {
  const create = useMutation(api.spells.createCustom);
  const update = useMutation(api.spells.updateCustom);
  const navigate = useNavigate();
  const [d, setD] = useState<Draft>(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const t = useTerms();
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const problem = validateDraft(d);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    // Sin el argumento el servidor conserva lo que haya; vacío lo borra.
    const nameEn = d.nameEn.trim();
    const args = {
      name: d.name.trim(),
      ...(nameEn !== '' || initial.nameEn !== '' ? { nameEn } : {}),
      level: Number(d.level),
      school: d.school,
      time: d.time.trim(),
      range: d.range.trim(),
      components: d.components.trim(),
      duration: d.duration.trim(),
      concentration: d.concentration,
      ritual: d.ritual,
      resolution: d.resolution,
      saveAbility: d.resolution === 'save' ? d.saveAbility : undefined,
      damage: d.damage.trim() === '' ? undefined : d.damage.trim(),
      damageType: d.damageType.trim() === '' ? undefined : d.damageType.trim(),
      scaling: d.scaling.trim() === '' ? undefined : d.scaling.trim(),
      description: d.description.trim(),
    };
    try {
      const id = spellId
        ? (await update({ spellId: spellId as never, ...args }), spellId)
        : await create(args);
      navigate(`/catalogo/conjuros/propio/${id}`, { replace: true });
    } catch (err) {
      setError(errorText(err, 'No pudimos guardar el conjuro. Inténtalo de nuevo.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className={`${ui.frame} ${ui.stack}`}
      onSubmit={onSubmit}
      noValidate
      aria-label="Conjuro propio"
    >
      <h1 className={ui.title}>{spellId ? 'Editar conjuro' : 'Nuevo conjuro'}</h1>
      <label className={ui.field}>
        Nombre
        <input
          className={ui.input}
          value={d.name}
          maxLength={120}
          onChange={(e) => set('name', e.target.value)}
        />
      </label>
      <label className={ui.field}>
        Nombre en inglés
        <input
          className={ui.input}
          value={d.nameEn}
          maxLength={120}
          placeholder="Opcional"
          lang="en"
          onChange={(e) => set('nameEn', e.target.value)}
        />
      </label>
      <div className={styles.grid2}>
        <label className={ui.field}>
          Nivel
          <select
            className={ui.input}
            value={d.level}
            onChange={(e) => set('level', e.target.value)}
          >
            {Array.from({ length: 10 }, (_, i) => (
              <option key={i} value={i}>
                {levelLabel(i)}
              </option>
            ))}
          </select>
        </label>
        <label className={ui.field}>
          Escuela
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
          Tiempo de lanzamiento
          <input
            className={ui.input}
            value={d.time}
            maxLength={120}
            onChange={(e) => set('time', e.target.value)}
          />
        </label>
        <label className={ui.field}>
          Alcance
          <input
            className={ui.input}
            value={d.range}
            maxLength={120}
            placeholder="18 m"
            onChange={(e) => set('range', e.target.value)}
          />
        </label>
        <label className={ui.field}>
          Componentes
          <input
            className={ui.input}
            value={d.components}
            maxLength={120}
            placeholder="V, S, M (una pizca de sal)"
            onChange={(e) => set('components', e.target.value)}
          />
        </label>
        <label className={ui.field}>
          Duración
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
        Concentración
      </label>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={d.ritual}
          onChange={(e) => set('ritual', e.target.checked)}
        />
        Ritual
      </label>
      <div className={styles.grid2}>
        <label className={ui.field}>
          Cómo se resuelve
          <select
            className={ui.input}
            value={d.resolution}
            onChange={(e) => set('resolution', e.target.value)}
          >
            {RESOLUTIONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
        {d.resolution === 'save' ? (
          <label className={ui.field}>
            Salvación de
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
          Dados de daño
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
          label="Tipo de daño"
          otherLabel="Escribe el tipo de daño"
          emptyLabel="Sin tipo"
          otherOptionLabel="Otro…"
          ignoreCase
          options={DAMAGE_TYPES}
          labelOf={t.damageType}
          value={d.damageType}
          maxLength={40}
          onChange={(v) => set('damageType', v)}
        />
      </div>
      <label className={ui.field}>
        Con niveles superiores (escalado)
        <textarea
          className={`${ui.input} ${styles.textarea}`}
          value={d.scaling}
          onChange={(e) => set('scaling', e.target.value)}
        />
      </label>
      <label className={ui.field}>
        Descripción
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
          {busy ? 'Guardando…' : 'Guardar conjuro'}
        </button>
      </div>
    </form>
  );
}

export function SpellFormPage() {
  const { id } = useParams();
  const editing = id !== undefined;
  const spell = useQuery(api.catalog.getSpell, editing ? { source: 'custom', id } : 'skip');
  return (
    <main className={ui.shell}>
      <div className={styles.wide}>
        <BackLink />
        {!editing ? (
          <Form initial={EMPTY} />
        ) : spell === undefined ? (
          <Loading />
        ) : spell === null ? (
          <p role="alert" className={ui.error}>
            No encontramos este conjuro.
          </p>
        ) : (
          <Form
            spellId={spell.id}
            initial={{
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
