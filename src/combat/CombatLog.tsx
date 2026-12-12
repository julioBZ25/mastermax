import { useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import styles from './combat.module.css';

/** Registro de combate (texto privado del Master); lo deshecho va tachado. */
export function CombatLog({ encounterId }: { encounterId: Id<'encounters'> }) {
  const log = useQuery(api.combat.masterLog, { encounterId });
  return (
    <section className={`${styles.panel} ${styles.corn}`} aria-labelledby="registro-titulo">
      <h3 id="registro-titulo" className={styles.h3}>
        Registro de combate
      </h3>
      {log === undefined ? (
        <p role="status" className={styles.metaText}>
          Cargando…
        </p>
      ) : log.length === 0 ? (
        <p className={styles.metaText}>Aún no ha pasado nada.</p>
      ) : (
        <ol className={styles.log} aria-label="Registro de combate">
          {log.map((e) => (
            <li key={e.eventId} className={e.undone ? styles.undone : undefined}>
              <span aria-label={e.round === null ? undefined : `Ronda ${e.round}`}>
                {e.round === null ? '·' : `R${e.round}`}
              </span>
              <div>
                {e.undone ? <s>{e.text}</s> : e.text}
                {e.undone ? <span className={styles.srOnly}> (deshecho)</span> : null}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
