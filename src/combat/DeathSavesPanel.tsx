import { useMutation } from 'convex/react';
import { api } from '../../convex/_generated/api';
import { useCombatPhrases } from '../content/phrases/combat';
import ui from '../ui/ui.module.css';
import type { Combatant } from './model';
import { useGameAction } from './useGameAction';
import styles from './combat.module.css';

type Row = {
  label: string;
  one: string;
  kind: 'successes' | 'failures';
  count: number;
  tone: string;
};

/**
 * Salvaciones contra muerte de un PJ (§6.6): 3 éxitos, 3 fallos, estable y muerto. El Master
 * puede ajustarlos a mano ("la narrativa manda"); cada ajuste es un evento que se deshace.
 */
export function DeathSavesPanel({ combatant: c }: { combatant: Combatant }) {
  const setDeathSaves = useMutation(api.combat.setDeathSaves);
  const { run, dialog } = useGameAction();
  const p = useCombatPhrases();
  const rows: Row[] = [
    {
      label: p.successes,
      one: p.success,
      kind: 'successes',
      count: c.deathSaves.successes,
      tone: styles.pipOk!,
    },
    {
      label: p.failures,
      one: p.failure,
      kind: 'failures',
      count: c.deathSaves.failures,
      tone: styles.pipBad!,
    },
  ];
  return (
    <section aria-label={p.deathSaves}>
      <h4 className={styles.h4}>{p.deathSaves}</h4>
      {rows.map((row) => (
        <div key={row.kind} className={styles.pipRow}>
          <span className={styles.pipLabel}>{row.label}</span>
          {[1, 2, 3].map((n) => (
            <button
              key={n}
              type="button"
              className={styles.pipBtn}
              aria-pressed={row.count >= n}
              aria-label={`${row.one} ${n}`}
              onClick={() =>
                void run(() =>
                  setDeathSaves({
                    combatantId: c._id,
                    // Pulsar el último marcado lo quita.
                    [row.kind]: row.count === n ? n - 1 : n,
                  }),
                )
              }
            >
              <i className={`${styles.pip} ${row.count >= n ? row.tone : ''}`} />
            </button>
          ))}
        </div>
      ))}
      <div className={styles.line}>
        <button
          type="button"
          className={ui.btn}
          aria-pressed={c.stable === true}
          onClick={() =>
            void run(() => setDeathSaves({ combatantId: c._id, stable: c.stable !== true }))
          }
        >
          {c.stable === true ? p.removeStable : p.markStable}
        </button>
        <button
          type="button"
          className={`${ui.btn} ${c.dead === true ? '' : ui.danger}`}
          aria-pressed={c.dead === true}
          onClick={() =>
            void run(() => setDeathSaves({ combatantId: c._id, dead: c.dead !== true }))
          }
        >
          {c.dead === true ? p.revertDeath : p.markDead}
        </button>
      </div>
      {dialog}
    </section>
  );
}
