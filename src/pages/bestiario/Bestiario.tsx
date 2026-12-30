import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import {
  monsterSizeLabel,
  monsterTypeLabel,
  useCatalogPhrases,
} from '../../content/phrases/catalog';
import { useCharacterPhrases } from '../../content/phrases/characters';
import { byPrimary, useTerms } from '../../content/terms';
import { Token } from '../../tokens/Token';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { DualName } from '../../ui/DualName';
import { Icon } from '../../ui/icons';
import ui from '../../ui/ui.module.css';
import { errorMessage } from '../personajes/shared';
import styles from './bestiario.module.css';

/** Rangos de VD del filtro: valor del selector -> `crMin`/`crMax` de la consulta. */
export const CR_RANGES: readonly { value: string; crMin?: string; crMax?: string }[] = [
  { value: '' },
  { value: '0-1', crMin: '0', crMax: '1' },
  { value: '2-4', crMin: '2', crMax: '4' },
  { value: '5-10', crMin: '5', crMax: '10' },
  { value: '11-16', crMin: '11', crMax: '16' },
  { value: '17+', crMin: '17' },
];

/** /bestiario: mi bestiario (propio y copias del SRD), compartido por todas mis campañas. */
export function Bestiario() {
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [cr, setCr] = useState('');
  const [srdOpen, setSrdOpen] = useState(false);
  const range = CR_RANGES.find((r) => r.value === cr);
  const t = useTerms();
  const p = useCatalogPhrases();
  const cp = useCharacterPhrases();
  const res = useQuery(api.bestiary.list, {
    search: search.trim() || undefined,
    type: type || undefined,
    crMin: range?.crMin,
    crMax: range?.crMax,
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
      setNavNote(p.copyCreated);
    } catch (e) {
      setError(errorMessage(e, cp));
    }
  }

  async function doDelete() {
    if (!target) return;
    setDeleteError(null);
    try {
      await remove({ monsterId: target.id as Id<'monsters'> });
      setTarget(null);
    } catch (e) {
      setDeleteError(errorMessage(e, cp));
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
          ← {p.home}
        </Link>
        <header className={ui.stack} style={{ gap: 'var(--space-2)' }}>
          <h1 className={ui.title}>{p.bestiary}</h1>
          <p className={ui.text}>{p.bestiaryIntro(res ?? null)}</p>
        </header>

        <div className={ui.row}>
          <Link
            to="/bestiario/nuevo"
            className={`${ui.btn} ${ui.primary}`}
            aria-disabled={full}
            onClick={(e) => full && e.preventDefault()}
          >
            <Icon name="plus" size={18} /> {p.newMonster}
          </Link>
          <button
            type="button"
            className={ui.btn}
            aria-expanded={srdOpen}
            onClick={() => setSrdOpen((o) => !o)}
          >
            {srdOpen ? p.closeSrd : p.addFromSrd}
          </button>
        </div>
        {full ? <p className={ui.hint}>{p.bestiaryFull}</p> : null}

        {srdOpen ? <SrdPanel full={full} /> : null}

        <section className={`${ui.frame} ${ui.stack}`} aria-label={p.myMonsters}>
          <div className={styles.filters}>
            <label className={ui.field}>
              {p.search}
              <input
                className={ui.input}
                type="search"
                value={search}
                placeholder={p.monsterNamePlaceholder}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <label className={ui.field}>
              {p.typeLabel}
              <select className={ui.input} value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">{p.allTypes}</option>
                {(res?.types ?? []).map((v) => (
                  <option key={v} value={v}>
                    {monsterTypeLabel(v, t.lang)}
                  </option>
                ))}
              </select>
            </label>
            <label className={ui.field}>
              {t.challenge}
              <select className={ui.input} value={cr} onChange={(e) => setCr(e.target.value)}>
                {CR_RANGES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.crMin === undefined ? p.allCr : p.crRange({ min: r.crMin, max: r.crMax })}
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
              {p.loading}
            </p>
          ) : res.items.length === 0 ? (
            <p className={ui.text}>
              {res.total === 0 ? p.noMonstersYet : p.noMonsterMatchesSearch}
            </p>
          ) : (
            <ul className={styles.cards}>
              {monsters.map((m) => (
                <li key={m.id} className={styles.card}>
                  <div className={styles.cardHead}>
                    <Token token={m.token} size={56} />
                    <span className={styles.cardText}>
                      <DualName names={m.names} className={styles.cardName} />
                      <span className={ui.meta}>
                        {[
                          monsterTypeLabel(m.type, t.lang),
                          m.size ? monsterSizeLabel(m.size, t.lang) : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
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
                      <span className={styles.tag}>{p.basedOnSrd}</span>
                    </span>
                  ) : null}
                  <div className={styles.cardActions}>
                    <Link
                      to={`/bestiario/${m.id}`}
                      className={ui.btn}
                      aria-label={p.viewAria(m.names.primary)}
                    >
                      {p.view}
                    </Link>
                    <Link
                      to={`/bestiario/${m.id}/editar`}
                      className={ui.btn}
                      aria-label={p.editAria(m.names.primary)}
                    >
                      {p.edit}
                    </Link>
                    <button
                      type="button"
                      className={ui.btn}
                      aria-label={p.duplicateAria(m.names.primary)}
                      onClick={() => void onDuplicate(m.id)}
                    >
                      {p.duplicate}
                    </button>
                    <button
                      type="button"
                      className={`${ui.btn} ${ui.danger}`}
                      aria-label={p.deleteAria(m.names.primary)}
                      onClick={() => setTarget({ id: m.id, name: m.names.primary })}
                    >
                      {p.delete}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className={ui.meta}>{p.srdLicense}</p>

        {target ? (
          <ConfirmDialog
            title={p.deleteTitle(target.name)}
            text={p.deleteMonsterText}
            confirmLabel={p.deleteMonster}
            cancelLabel={p.cancel}
            busyLabel={p.deleting}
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
  const p = useCatalogPhrases();
  const cp = useCharacterPhrases();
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
      setAdded(p.addedToBestiary(name));
    } catch (e) {
      setError(errorMessage(e, cp));
    }
  }

  return (
    <section className={`${ui.frame} ${ui.stack}`} aria-label={p.addFromSrd}>
      <h2 className={ui.sectionTitle} style={{ margin: 0 }}>
        {p.addFromSrd}
      </h2>
      <div className={styles.filters}>
        <label className={ui.field}>
          {p.searchSrd}
          <input
            className={ui.input}
            type="search"
            value={search}
            placeholder={p.srdPlaceholder}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label className={ui.field}>
          {p.typeLabel}
          <select className={ui.input} value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">{p.allTypes}</option>
            {(res?.types ?? []).map((v) => (
              <option key={v} value={v}>
                {monsterTypeLabel(v, t.lang)}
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
          {p.loading}
        </p>
      ) : (
        <>
          <p className={ui.meta}>{p.monsterCount(res.total, res.items.length)}</p>
          <ul className={`${styles.rows} ${styles.scroll}`}>
            {res.items
              .map((srd) => {
                const names = t.monster(srd.name, srd.nameEn);
                return { ...srd, names, name: names.primary };
              })
              .map((m) => (
                <li key={m.id} className={styles.srdRow}>
                  <Token token={m.token} size={44} />
                  <span className={styles.cardText}>
                    <DualName names={m.names} className={styles.cardName} />
                    <span className={ui.meta}>
                      {monsterTypeLabel(m.type, t.lang)} · {t.cr} {m.cr} · {t.ac} {m.ac} · {t.hp}{' '}
                      {m.hp}
                    </span>
                    {m.copies > 0 ? (
                      <span className={styles.tags}>
                        <span className={`${styles.tag} ${styles.tagOwn}`}>
                          {p.alreadyInBestiary}
                          {m.copies > 1 ? ` (${m.copies})` : ''}
                        </span>
                      </span>
                    ) : null}
                  </span>
                  <button
                    type="button"
                    className={`${ui.btn} ${m.copies === 0 ? ui.primary : ''}`}
                    disabled={full}
                    aria-label={m.copies > 0 ? p.addCopyAria(m.name) : p.addAria(m.name)}
                    onClick={() => void add(m.id, m.name)}
                  >
                    {m.copies > 0 ? p.addCopy : p.add}
                  </button>
                </li>
              ))}
          </ul>
        </>
      )}
    </section>
  );
}
