import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { SRD_LABEL } from '../../content/catalog';
import { byPrimary, useTerms } from '../../content/terms';
import { Token } from '../../tokens/Token';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Icon } from '../../ui/icons';
import ui from '../../ui/ui.module.css';
import { errorMessage } from '../personajes/shared';
import styles from './bestiario.module.css';

/** Rangos de VD del filtro: valor del selector -> `crMin`/`crMax` de la consulta. */
export const CR_RANGES = [
  { value: '', label: 'Todos los VD' },
  { value: '0-1', label: 'VD 0 a 1', crMin: '0', crMax: '1' },
  { value: '2-4', label: 'VD 2 a 4', crMin: '2', crMax: '4' },
  { value: '5-10', label: 'VD 5 a 10', crMin: '5', crMax: '10' },
  { value: '11-16', label: 'VD 11 a 16', crMin: '11', crMax: '16' },
  { value: '17+', label: 'VD 17 o más', crMin: '17' },
] as const;

/** /bestiario: mi bestiario (propio y copias del SRD), compartido por todas mis campañas. */
export function Bestiario() {
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [cr, setCr] = useState('');
  const [srdOpen, setSrdOpen] = useState(false);
  const range = CR_RANGES.find((r) => r.value === cr);
  const t = useTerms();
  const res = useQuery(api.bestiary.list, {
    search: search.trim() || undefined,
    type: type || undefined,
    crMin: range && 'crMin' in range ? range.crMin : undefined,
    crMax: range && 'crMax' in range ? range.crMax : undefined,
  });
  const duplicate = useMutation(api.monsters.duplicate);
  const remove = useMutation(api.monsters.remove);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [navNote, setNavNote] = useState<string | null>(null);

  async function onDuplicate(id: string) {
    setError(null);
    setNavNote(null);
    try {
      await duplicate({ monsterId: id as Id<'monsters'> });
      setNavNote('Copia creada.');
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function doDelete() {
    if (!target) return;
    setDeleteError(null);
    try {
      await remove({ monsterId: target.id as Id<'monsters'> });
      setTarget(null);
    } catch (e) {
      setDeleteError(errorMessage(e));
    }
  }

  const full = res !== undefined && res.total >= res.max;
  const monsters = (res?.items ?? [])
    .map((m) => ({ ...m, names: t.monster(m.name, m.nameEn, m.renamed) }))
    .sort((a, b) => byPrimary(a.names, b.names));
  return (
    <main className={ui.shell}>
      <div className={styles.wide}>
        <Link to="/" className={styles.back}>
          ← Inicio
        </Link>
        <header className={ui.stack} style={{ gap: 'var(--space-2)' }}>
          <h1 className={ui.title}>Bestiario</h1>
          <p className={ui.text}>
            Tus monstruos, propios o copiados del SRD. Sirven en todas tus campañas.
            {res ? ` Tienes ${res.total} de ${res.max}.` : ''}
          </p>
        </header>

        <div className={ui.row}>
          <Link
            to="/bestiario/nuevo"
            className={`${ui.btn} ${ui.primary}`}
            aria-disabled={full}
            onClick={(e) => full && e.preventDefault()}
          >
            <Icon name="plus" size={18} /> Nuevo monstruo
          </Link>
          <button
            type="button"
            className={ui.btn}
            aria-expanded={srdOpen}
            onClick={() => setSrdOpen((o) => !o)}
          >
            {srdOpen ? 'Cerrar el SRD' : 'Añadir del SRD'}
          </button>
        </div>
        {full ? (
          <p className={ui.hint}>Tu bestiario está lleno: borra alguno para añadir más.</p>
        ) : null}

        {srdOpen ? <SrdPanel full={full} /> : null}

        <section className={`${ui.frame} ${ui.stack}`} aria-label="Mis monstruos">
          <div className={styles.filters}>
            <label className={ui.field}>
              Buscar
              <input
                className={ui.input}
                type="search"
                value={search}
                placeholder="Nombre del monstruo"
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <label className={ui.field}>
              Tipo
              <select className={ui.input} value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">Todos los tipos</option>
                {(res?.types ?? []).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className={ui.field}>
              {t.challenge}
              <select className={ui.input} value={cr} onChange={(e) => setCr(e.target.value)}>
                {CR_RANGES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label.replace('VD', t.cr)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {error ? (
            <p role="alert" className={ui.error}>
              {error}
            </p>
          ) : null}
          {navNote ? (
            <p role="status" className={ui.hint}>
              {navNote}
            </p>
          ) : null}

          {res === undefined ? (
            <p role="status" className={ui.meta}>
              Cargando…
            </p>
          ) : res.items.length === 0 ? (
            <p className={ui.text}>
              {res.total === 0
                ? 'Aún no tienes monstruos. Crea uno o añade uno del SRD.'
                : 'Ningún monstruo coincide con la búsqueda.'}
            </p>
          ) : (
            <ul className={styles.cards}>
              {monsters.map((m) => (
                <li key={m.id} className={styles.card}>
                  <div className={styles.cardHead}>
                    <Token token={m.token} size={56} />
                    <span className={styles.cardText}>
                      <span className={styles.cardName}>{m.names.primary}</span>
                      <span className={ui.meta}>
                        {[m.type, m.size].filter(Boolean).join(' · ')}
                      </span>
                      <span className={styles.stats}>
                        <span>
                          {t.cr} {m.cr}
                        </span>
                        <span>
                          {t.ac} {m.ac}
                        </span>
                        <span>
                          {t.hp} {m.hp}
                        </span>
                      </span>
                    </span>
                  </div>
                  {m.basedOnSrd ? (
                    <span className={styles.tags}>
                      <span className={styles.tag}>Basado en {SRD_LABEL}</span>
                    </span>
                  ) : null}
                  <div className={styles.cardActions}>
                    <Link
                      to={`/bestiario/${m.id}`}
                      className={ui.btn}
                      aria-label={`Ver ${m.names.primary}`}
                    >
                      Ver
                    </Link>
                    <Link
                      to={`/bestiario/${m.id}/editar`}
                      className={ui.btn}
                      aria-label={`Editar ${m.names.primary}`}
                    >
                      Editar
                    </Link>
                    <button
                      type="button"
                      className={ui.btn}
                      aria-label={`Duplicar ${m.names.primary}`}
                      onClick={() => void onDuplicate(m.id)}
                    >
                      Duplicar
                    </button>
                    <button
                      type="button"
                      className={`${ui.btn} ${ui.danger}`}
                      aria-label={`Borrar ${m.names.primary}`}
                      onClick={() => setTarget({ id: m.id, name: m.names.primary })}
                    >
                      Borrar
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className={ui.meta}>
          Los monstruos del SRD 5.2.1 son contenido CC-BY-4.0; tu copia es tuya y puedes cambiarla.
        </p>

        {target ? (
          <ConfirmDialog
            title={`Borrar «${target.name}»`}
            text="Se quita de tu bestiario. Los encuentros que ya lo usan conservan sus monstruos tal como están. No se puede deshacer."
            confirmLabel="Borrar monstruo"
            error={deleteError}
            onConfirm={doDelete}
            onCancel={() => {
              setTarget(null);
              setDeleteError(null);
            }}
          />
        ) : null}
      </div>
    </main>
  );
}

/** "Añadir del SRD": copia un monstruo del SRD al bestiario (§4.5). */
function SrdPanel({ full }: { full: boolean }) {
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const t = useTerms();
  const res = useQuery(api.bestiary.srdList, {
    ...(t.lang === 'en' ? { lang: t.lang } : {}),
    search: search.trim() || undefined,
    type: type || undefined,
    limit: 60,
  });
  const importSrd = useMutation(api.monsters.importSrd);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);

  async function add(id: string, name: string) {
    setError(null);
    setAdded(null);
    try {
      await importSrd({ monsterId: id as Id<'monsters'> });
      setAdded(`«${name}» se añadió a tu bestiario.`);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <section className={`${ui.frame} ${ui.stack}`} aria-label="Añadir del SRD">
      <h2 className={ui.sectionTitle} style={{ margin: 0 }}>
        Añadir del SRD
      </h2>
      <div className={styles.filters}>
        <label className={ui.field}>
          Buscar en el SRD
          <input
            className={ui.input}
            type="search"
            value={search}
            placeholder="Por ejemplo: goblin"
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label className={ui.field}>
          Tipo
          <select className={ui.input} value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Todos los tipos</option>
            {(res?.types ?? []).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error ? (
        <p role="alert" className={ui.error}>
          {error}
        </p>
      ) : null}
      {added ? (
        <p role="status" className={ui.hint}>
          {added}
        </p>
      ) : null}
      {res === undefined ? (
        <p role="status" className={ui.meta}>
          Cargando…
        </p>
      ) : (
        <>
          <p className={ui.meta}>
            {res.total} monstruos
            {res.total > res.items.length ? ` (mostrando ${res.items.length})` : ''}
          </p>
          <ul className={`${styles.rows} ${styles.scroll}`}>
            {res.items
              .map((srd) => ({ ...srd, name: t.monster(srd.name, srd.nameEn).primary }))
              .map((m) => (
                <li key={m.id} className={styles.srdRow}>
                  <Token token={m.token} size={44} />
                  <span className={styles.cardText}>
                    <span className={styles.cardName}>{m.name}</span>
                    <span className={ui.meta}>
                      {m.type} · {t.cr} {m.cr} · {t.ac} {m.ac} · {t.hp} {m.hp}
                    </span>
                    {m.copies > 0 ? (
                      <span className={styles.tags}>
                        <span className={`${styles.tag} ${styles.tagOwn}`}>
                          Ya está en tu bestiario
                          {m.copies > 1 ? ` (${m.copies})` : ''}
                        </span>
                      </span>
                    ) : null}
                  </span>
                  <button
                    type="button"
                    className={`${ui.btn} ${m.copies === 0 ? ui.primary : ''}`}
                    disabled={full}
                    aria-label={
                      m.copies > 0 ? `Añadir otra copia de ${m.name}` : `Añadir ${m.name}`
                    }
                    onClick={() => void add(m.id, m.name)}
                  >
                    {m.copies > 0 ? 'Añadir otra copia' : 'Añadir'}
                  </button>
                </li>
              ))}
          </ul>
        </>
      )}
    </section>
  );
}
