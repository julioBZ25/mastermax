import { useState } from 'react';
import { useCharacterPhrases } from '../../../content/phrases/characters';
import { CLASS_SUGGESTIONS, HIT_DIE_TYPES, LIMITS, type HitDieType } from '../../../rules/sheet';
import { Icon } from '../../../ui/icons';
import ui from '../../../ui/ui.module.css';
import styles from '../personajes.module.css';
import { StepShell, toInt, type CharacterDoc } from '../shared';

type Row = { key: number; die: HitDieType; count: string };

type Props = {
  character: CharacterDoc;
  onSave: (hitDice: Record<string, number>) => Promise<void>;
  onBack: () => void;
};

/** Dados de golpe según las clases del personaje (un dado por nivel, SRD 5.2.1). */
export function suggestHitDice(classes: { name: string; level: number }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of classes) {
    const known = CLASS_SUGGESTIONS.find((k) => k.name.toLowerCase() === c.name.toLowerCase());
    if (known) out[known.hitDie] = (out[known.hitDie] ?? 0) + c.level;
  }
  return out;
}

const toRows = (dice: Record<string, number>): Row[] =>
  Object.entries(dice).map(([die, n], i) => ({ key: i, die: die as HitDieType, count: String(n) }));

/** Paso 8: tipo y cantidad de dados de golpe. */
export function DadosGolpe({ character, onSave, onBack }: Props) {
  const p = useCharacterPhrases();
  const initial = Object.fromEntries(
    Object.entries(character.hitDice).map(([die, d]) => [die, d.total]),
  );
  const [rows, setRows] = useState<Row[]>(() => toRows(initial));
  const [nextKey, setNextKey] = useState(rows.length);
  const suggestion = suggestHitDice(character.classes);
  const hasSuggestion = Object.keys(suggestion).length > 0;

  async function submit() {
    const out: Record<string, number> = {};
    for (const r of rows) {
      const n = toInt(r.count, p.diceValue(r.die), p);
      if (n < 0 || n > LIMITS.hitDiceMax) {
        throw new Error(p.range(p.diceValue(r.die), 0, LIMITS.hitDiceMax));
      }
      out[r.die] = (out[r.die] ?? 0) + n;
    }
    await onSave(out);
  }

  return (
    <StepShell
      title={p.stepTitles[7]!}
      intro={p.hitDiceIntro}
      onSubmit={submit}
      onBack={onBack}
      last
    >
      {hasSuggestion ? (
        <div className={ui.stack}>
          <p className={ui.meta}>
            {p.byClasses(
              Object.entries(suggestion)
                .map(([die, n]) => `${n}${die}`)
                .join(' + '),
            )}
          </p>
          <button
            type="button"
            className={ui.btn}
            onClick={() => {
              const next = toRows(suggestion);
              setRows(next);
              setNextKey(next.length);
            }}
          >
            {p.useClassDice}
          </button>
        </div>
      ) : null}
      <ul className={styles.rows}>
        {rows.map((r, i) => (
          <li key={r.key} className={styles.classRow}>
            <label className={ui.field}>
              {p.dieType(i + 1)}
              <select
                className={ui.input}
                value={r.die}
                onChange={(e) =>
                  setRows((rs) =>
                    rs.map((x) =>
                      x.key === r.key ? { ...x, die: e.target.value as HitDieType } : x,
                    ),
                  )
                }
              >
                {HIT_DIE_TYPES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
            <label className={ui.field}>
              {p.dieCount(i + 1)}
              <input
                className={ui.input}
                type="number"
                inputMode="numeric"
                min={0}
                max={LIMITS.hitDiceMax}
                value={r.count}
                onChange={(e) =>
                  setRows((rs) =>
                    rs.map((x) => (x.key === r.key ? { ...x, count: e.target.value } : x)),
                  )
                }
              />
            </label>
            <button
              type="button"
              className={`${ui.btn} ${styles.iconBtn}`}
              aria-label={p.removeDice(i + 1)}
              onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className={ui.btn}
        disabled={rows.length >= HIT_DIE_TYPES.length * 2}
        onClick={() => {
          setRows((rs) => [...rs, { key: nextKey, die: 'd8', count: '1' }]);
          setNextKey(nextKey + 1);
        }}
      >
        <Icon name="plus" size={18} /> {p.addDice}
      </button>
    </StepShell>
  );
}
