import { useQuery } from 'convex/react';
import { Link } from 'react-router-dom';
import { api } from '../../convex/_generated/api';
import styles from '../ui/ui.module.css';

export function Inicio() {
  const me = useQuery(api.profiles.me);
  const characters = useQuery(api.characters.listMine);
  const campaigns = useQuery(api.campaigns.listMine);

  return (
    <main className={styles.shell}>
      <div className={styles.column}>
        <header className={`${styles.row} ${styles.spread}`}>
          <h1 className={styles.wordmark}>MasterMax</h1>
          <Link to="/ajustes" className={styles.btn}>
            Ajustes
          </Link>
        </header>
        {me?.displayName ? <p className={styles.text}>Hola, {me.displayName}.</p> : null}

        <Link to="/unirse" className={`${styles.btn} ${styles.primary} ${styles.block}`}>
          Unirse a una sesión
        </Link>
        <Link to="/catalogo" className={`${styles.btn} ${styles.block}`}>
          Catálogo de reglas
        </Link>

        <section className={styles.frame} aria-labelledby="mis-personajes">
          <h2 id="mis-personajes" className={styles.sectionTitle}>
            Mis personajes
          </h2>
          {characters === undefined ? (
            <p className={styles.meta} role="status">
              Cargando…
            </p>
          ) : characters.length === 0 ? (
            <p className={styles.text}>Aún no tienes personajes. Pronto podrás crear el primero.</p>
          ) : (
            <ul className={styles.list}>
              {characters.map((c) => (
                <li key={c._id} className={styles.listItem}>
                  <span>{c.name}</span>
                  <span className={styles.meta}>
                    {[c.species, `Nivel ${c.level}`].filter(Boolean).join(' · ')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={styles.frame} aria-labelledby="mis-campanas">
          <h2 id="mis-campanas" className={styles.sectionTitle}>
            Mis campañas
          </h2>
          {campaigns === undefined ? (
            <p className={styles.meta} role="status">
              Cargando…
            </p>
          ) : campaigns.length === 0 ? (
            <p className={styles.text}>
              Aún no estás en ninguna campaña. Pronto podrás crear una o unirte a la de tu Master.
            </p>
          ) : (
            <ul className={styles.list}>
              {campaigns.map((c) => (
                <li key={c._id} className={styles.listItem}>
                  <span>{c.name}</span>
                  <span className={styles.meta}>{c.role === 'master' ? 'Master' : 'Jugador'}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className={styles.meta}>Compatible con la quinta edición</p>
      </div>
    </main>
  );
}
