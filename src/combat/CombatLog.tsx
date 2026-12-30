import { useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { useCombatPhrases } from '../content/phrases/combat';
import { useTerms } from '../content/terms';
import { inLang } from './names';
import styles from './combat.module.css';

/** Registro de combate (texto privado del Master); lo deshecho va tachado. */
export function CombatLog({ encounterId }: { encounterId: Id<'encounters'> }) {
  const log = useQuery(api.combat.masterLog, { encounterId });
  const t = useTerms();
  const p = useCombatPhrases();
  return (
    <section className={`${styles.panel} ${styles.corn}`} aria-labelledby="registro-titulo">
      <h3 id="registro-titulo" className={styles.h3}>
        {p.combatLog}
      </h3>
      {log === undefined ? (
        <p role="status" className={styles.metaText}>
          {p.loading}
        </p>
      ) : log.length === 0 ? (
        <p className={styles.metaText}>{p.nothingYet}</p>
      ) : (
        <ol className={styles.log} aria-label={p.combatLog}>
          {log.map((e) => {
            // Los sucesos anteriores a §9.3 solo existen en español.
            const text = inLang(t, e.text, e.textEn);
            return (
              <li key={e.eventId} className={e.undone ? styles.undone : undefined}>
                <span aria-label={e.round === null ? undefined : p.roundN(e.round)}>
                  {e.round === null ? '·' : `R${e.round}`}
                </span>
                <div>
                  {e.undone ? <s>{text}</s> : text}
                  {e.undone ? <span className={styles.srOnly}>{p.undone}</span> : null}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
