import { useQuery } from 'convex/react';
import { Link } from 'react-router-dom';
import { api } from '../../convex/_generated/api';
import { Token } from '../tokens/Token';
import styles from '../ui/ui.module.css';
import cards from './personajes/personajes.module.css';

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
            <p className={styles.text}>Aún no tienes personajes. Crea el primero.</p>
          ) : (
            <ul className={cards.cards}>
              {characters.map((c) => (
                <li key={c._id}>
                  <Link
                    to={
                      c.status === 'draft' ? `/personajes/${c._id}/editar` : `/personajes/${c._id}`
                    }
                    className={cards.card}
                  >
                    <Token token={c.token} size={48} />
                    <span className={cards.cardText}>
                      <span className={cards.cardName}>{c.name}</span>
                      <span className={styles.meta}>
                        {[
                          c.species,
                          c.classes.length > 0 ? c.classes.map((k) => k.name).join(' / ') : null,
                          `Nivel ${c.level}`,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    {c.status === 'draft' ? <span className={cards.badge}>Borrador</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link
            to="/personajes/nuevo"
            className={`${styles.btn} ${styles.primary} ${styles.block}`}
            style={{ marginTop: 'var(--space-3)' }}
          >
            Nuevo personaje
          </Link>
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
