import { useMutation } from 'convex/react';
import { useCallback, useState, type KeyboardEvent } from 'react';
import { api } from '../../../../convex/_generated/api';
import type { Id } from '../../../../convex/_generated/dataModel';
import {
  COUNTER_LIMITS,
  RECHARGES,
  counterName,
  missingSuggestions,
  needsClassLabel,
  type Counter,
  type Recharge,
  type Suggestion,
} from '../../../../convex/rules/counters';
import { useCharacterPhrases } from '../../../content/phrases/characters';
import { useCounterPhrases } from '../../../content/phrases/counters';
import { useTerms } from '../../../content/terms';
import styles from '../../../counters/counters.module.css';
import { toInput, type CounterDraft } from '../../../counters/input';
import { LevelNotices } from '../../../counters/LevelNotices';
import { useOneAtATime } from '../../../counters/useOneAtATime';
import ui from '../../../ui/ui.module.css';
import { errorMessage, type CharacterDoc } from '../shared';

/** Lo que se está escribiendo. Sin `id`, es uno nuevo. */
type Form = { id?: string; key?: string; name: string; total: string; recharge: Recharge };

/** Paso 7, debajo del texto: contadores de usos (§6.14). Cada cambio se guarda al momento. */
export function Contadores({ character }: { character: CharacterDoc }) {
  const p = useCounterPhrases();
  const errors = useCharacterPhrases();
  const { lang } = useTerms();
  const saveCounters = useMutation(api.characters.saveCounters);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const onError = useCallback((e: unknown) => setError(errorMessage(e, errors)), [errors]);
  const { busy, run } = useOneAtATime(onError);

  const counters: readonly Counter[] = character.counters ?? [];
  const suggestions = missingSuggestions(character, counters);
  const room = COUNTER_LIMITS.max - counters.length;
  const nameOf = (c: { name: string; key?: string }) =>
    counterName(c, lang, needsClassLabel(c.key, character.classes));

  function save(list: CounterDraft[]) {
    setError(null);
    return run(() =>
      saveCounters({ characterId: character._id as Id<'characters'>, counters: list }),
    );
  }

  const add = (list: readonly Suggestion[]) =>
    void save([...counters.map(toInput), ...list.slice(0, room)]);

  async function submit() {
    if (form === null) return;
    const name = form.name.trim();
    const total = Number(form.total.trim());
    if (name === '' || name.length > COUNTER_LIMITS.nameMax) {
      return setError(p.needName(COUNTER_LIMITS.nameMax));
    }
    if (!Number.isInteger(total) || total < 1 || total > COUNTER_LIMITS.totalMax) {
      return setError(p.badAmount(COUNTER_LIMITS.totalMax));
    }
    // Un sugerido al que no se le toca el nombre conserva su clave (lo confirma el servidor).
    const item: CounterDraft = {
      ...(form.id === undefined ? {} : { id: form.id }),
      ...(form.key === undefined ? {} : { key: form.key }),
      name,
      total,
      recharge: form.recharge,
    };
    const list = counters.map(toInput);
    const ok = await save(
      form.id === undefined ? [...list, item] : list.map((c) => (c.id === form.id ? item : c)),
    );
    if (ok) setForm(null);
  }

  // Este bloque está dentro del formulario del paso: Intro no debe pasar de paso.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (!busy) void submit();
  };

  return (
    <div className={styles.section} role="group" aria-label={p.editorTitle}>
      <h3 className={styles.title}>{p.editorTitle}</h3>
      {counters.length === 0 ? <p className={ui.meta}>{p.editorEmpty}</p> : null}
      <ul className={styles.list}>
        {counters.map((c) => (
          <li key={c.id} className={styles.row}>
            <div className={styles.head}>
              <span className={styles.name}>{nameOf(c)}</span>
              <span className={styles.left}>{p.uses(c.total)}</span>
            </div>
            <span className={styles.recharge}>{p.recharge[c.recharge]}</span>
            <div className={styles.actions}>
              <button
                type="button"
                className={ui.btn}
                aria-label={p.editNamed(nameOf(c))}
                onClick={() => {
                  setError(null);
                  setForm({
                    ...toInput(c),
                    // El nombre de la tabla en el idioma elegido, sin la clase.
                    name: counterName(c, lang),
                    total: String(c.total),
                  });
                }}
              >
                {p.edit}
              </button>
              <button
                type="button"
                className={`${ui.btn} ${ui.danger}`}
                aria-label={p.removeNamed(nameOf(c))}
                disabled={busy}
                onClick={() => {
                  if (form?.id === c.id) setForm(null);
                  void save(counters.filter((x) => x.id !== c.id).map(toInput));
                }}
              >
                {p.remove}
              </button>
            </div>
          </li>
        ))}
      </ul>
      <LevelNotices
        character={character}
        counters={counters}
        disabled={busy}
        onSave={(list) => void save(list)}
      />

      {suggestions.length > 0 && room > 0 ? (
        <div className={styles.section} role="group" aria-label={p.suggested}>
          <h4 className={styles.title}>{p.suggested}</h4>
          <ul className={styles.list}>
            {suggestions.map((s) => (
              <li key={s.key} className={styles.row}>
                <div className={styles.head}>
                  <span className={styles.name}>{nameOf(s)}</span>
                  <span className={styles.left}>{p.uses(s.total)}</span>
                </div>
                <span className={styles.recharge}>{p.recharge[s.recharge]}</span>
                <div className={styles.actions}>
                  <button
                    type="button"
                    className={ui.btn}
                    aria-label={p.addNamed(nameOf(s))}
                    disabled={busy}
                    onClick={() => add([s])}
                  >
                    {p.add}
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <button type="button" className={ui.btn} disabled={busy} onClick={() => add(suggestions)}>
            {p.addAll}
          </button>
        </div>
      ) : null}

      {form !== null ? (
        <div className={styles.section}>
          <label className={ui.field}>
            {p.nameField}
            <input
              className={ui.input}
              value={form.name}
              maxLength={COUNTER_LIMITS.nameMax}
              autoFocus
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              onKeyDown={onKeyDown}
            />
          </label>
          <label className={ui.field}>
            {p.totalField}
            <input
              className={ui.input}
              type="number"
              inputMode="numeric"
              min={1}
              max={COUNTER_LIMITS.totalMax}
              value={form.total}
              onChange={(e) => setForm({ ...form, total: e.target.value })}
              onKeyDown={onKeyDown}
            />
          </label>
          <label className={ui.field}>
            {p.rechargeField}
            <select
              className={ui.input}
              value={form.recharge}
              onChange={(e) => setForm({ ...form, recharge: e.target.value as Recharge })}
            >
              {RECHARGES.map((r) => (
                <option key={r} value={r}>
                  {p.recharge[r]}
                </option>
              ))}
            </select>
          </label>
          <div className={styles.actions}>
            <button
              type="button"
              className={`${ui.btn} ${ui.primary}`}
              disabled={busy}
              onClick={() => void submit()}
            >
              {form.id === undefined ? p.create : p.save}
            </button>
            <button type="button" className={ui.btn} onClick={() => setForm(null)}>
              {p.cancel}
            </button>
          </div>
        </div>
      ) : room > 0 ? (
        <button
          type="button"
          className={ui.btn}
          onClick={() => {
            setError(null);
            setForm({ name: '', total: '1', recharge: 'long' });
          }}
        >
          {p.addOther}
        </button>
      ) : (
        <p className={ui.meta}>{p.full(COUNTER_LIMITS.max)}</p>
      )}
      {error ? (
        <p role="alert" className={ui.error}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
