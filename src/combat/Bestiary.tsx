import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { byPrimary, useTerms } from '../content/terms';
import { Token } from '../tokens/Token';
import { Icon } from '../ui/icons';
import ui from '../ui/ui.module.css';
import { useToast } from '../ui/Toast';
import { useGameAction } from './useGameAction';
import styles from './combat.module.css';

/** Bestiario del Master: la "+" añade el monstruo al combate, oculto y con su iniciativa tirada. */
export function Bestiary({ encounterId }: { encounterId: Id<'encounters'> }) {
  const [search, setSearch] = useState('');
  const term = search.trim();
  const list = useQuery(api.bestiary.list, term === '' ? {} : { search: term });
  const addCombatant = useMutation(api.combat.addCombatant);
  const { run, dialog } = useGameAction();
  const toast = useToast();
  const t = useTerms();
  const items = (list?.items ?? [])
    .map((m) => ({ ...m, names: t.monster(m.name, m.nameEn, m.renamed) }))
    .sort((a, b) => byPrimary(a.names, b.names));

  async function add(monsterId: string, name: string) {
    const r = await run(() =>
      addCombatant({
        encounterId,
        kind: 'monster',
        monsterId: monsterId as Id<'monsters'>,
        hidden: true,
      }),
    );
    if (r !== undefined) toast(`${name} entra oculto, con ${r.initiative} de iniciativa.`);
  }

  return (
    <section className={`${styles.panel} ${styles.corn}`} aria-labelledby="bestiario-titulo">
      <h3 id="bestiario-titulo" className={styles.h3}>
        Bestiario
      </h3>
      <input
        className={ui.input}
        type="search"
        aria-label="Buscar en el bestiario"
        placeholder="Buscar monstruo"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {list === undefined ? (
        <p role="status" className={styles.metaText}>
          Cargando…
        </p>
      ) : list.items.length === 0 ? (
        <p className={styles.metaText}>
          {term === '' ? 'Tu bestiario está vacío. ' : 'Ningún monstruo coincide. '}
          <Link to="/bestiario" className={ui.link}>
            Abrir el bestiario
          </Link>
        </p>
      ) : (
        <ul className={styles.bgrid}>
          {items.map((m) => (
            <li key={m.id} className={styles.bi}>
              <Token token={m.token} size={48} />
              <div>
                <b>{m.names.primary}</b>
                <span className={styles.metaText}>
                  {t.ac} {m.ac} · {m.hp} {t.hp}
                </span>
              </div>
              <button
                type="button"
                className={`${ui.btn} ${styles.sq}`}
                aria-label={`Añadir ${m.names.primary} al combate`}
                title="Añadir al combate (oculto)"
                onClick={() => void add(m.id, m.names.primary)}
              >
                <Icon name="plus" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {dialog}
    </section>
  );
}
