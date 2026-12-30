import { useQuery } from 'convex/react';
import { useEffect, useState, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import {
  CLASSES,
  CR_OPTIONS,
  SCHOOLS,
  levelName,
  sourceToUrl,
  type Source,
} from '../../content/catalog';
import {
  monsterSizeLabel,
  monsterTypeLabel,
  useCatalogPhrases,
} from '../../content/phrases/catalog';
import { byPrimary, useTerms } from '../../content/terms';
import { DualName } from '../../ui/DualName';
import ui from '../../ui/ui.module.css';
import styles from './catalog.module.css';
import { Origin } from './shared';

const TABS = [
  { id: 'conjuros', label: 'tabSpells' },
  { id: 'monstruos', label: 'tabMonsters' },
  { id: 'estados', label: 'tabConditions' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const PAGE = 60;

/** Estado de filtros en la URL, para que "volver" desde una ficha conserve la búsqueda. */
function useParam(name: string) {
  const [params, setParams] = useSearchParams();
  const value = params.get(name) ?? '';
  const set = (next: string) =>
    setParams(
      (prev) => {
        const n = new URLSearchParams(prev);
        if (next === '') n.delete(name);
        else n.set(name, next);
        return n;
      },
      { replace: true },
    );
  return [value, set] as const;
}

function SearchBox({ label }: { label: string }) {
  const [q, setQ] = useParam('q');
  const [text, setText] = useState(q);
  const p = useCatalogPhrases();
  useEffect(() => {
    const t = setTimeout(() => {
      if (text !== q) setQ(text);
    }, 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  return (
    <label className={`${ui.field} ${styles.grow}`}>
      {label}
      <input
        type="search"
        className={ui.input}
        value={text}
        placeholder={p.searchPlaceholder}
        autoComplete="off"
        onChange={(e) => setText(e.target.value)}
      />
    </label>
  );
}

function Select({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label className={ui.field}>
      {label}
      <select className={ui.input} value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
    </label>
  );
}

function ShowMore({
  kind,
  shown,
  total,
  onMore,
}: {
  kind: 'spells' | 'monsters';
  shown: number;
  total: number;
  onMore: () => void;
}) {
  const p = useCatalogPhrases();
  return (
    <>
      <p className={styles.count} role="status">
        {total === 0 ? p.noResults : p.showing(shown, total, kind)}
      </p>
      {shown < total ? (
        <button type="button" className={`${ui.btn} ${ui.block}`} onClick={onMore}>
          {p.showMore}
        </button>
      ) : null}
    </>
  );
}

function SpellsTab() {
  const [q] = useParam('q');
  const [level, setLevel] = useParam('nivel');
  const [school, setSchool] = useParam('escuela');
  const [klass, setKlass] = useParam('clase');
  const [limit, setLimit] = useState(PAGE);
  const t = useTerms();
  const p = useCatalogPhrases();
  const res = useQuery(api.catalog.listSpells, {
    // Solo se envía en inglés: el servidor ordena por ese nombre antes de recortar.
    ...(t.lang === 'en' ? { lang: t.lang } : {}),
    search: q || undefined,
    level: level === '' ? undefined : Number(level),
    school: school || undefined,
    classKey: klass || undefined,
    limit,
  });
  return (
    <>
      <div className={styles.searchRow}>
        <SearchBox label={p.searchSpell} />
        <Link to="/catalogo/conjuros/nuevo" className={`${ui.btn} ${ui.primary}`}>
          {p.newSpell}
        </Link>
      </div>
      <div className={styles.filters}>
        <Select label={t.level} value={level} onChange={setLevel}>
          <option value="">{p.filterAll}</option>
          {Array.from({ length: 10 }, (_, i) => (
            <option key={i} value={i}>
              {levelName(i, t)}
            </option>
          ))}
        </Select>
        <Select label={t.schoolLabel} value={school} onChange={setSchool}>
          <option value="">{p.filterAllFeminine}</option>
          {SCHOOLS.map((s) => (
            <option key={s} value={s}>
              {t.school(s)}
            </option>
          ))}
        </Select>
        <Select label={p.classLabel} value={klass} onChange={setKlass}>
          <option value="">{p.filterAllFeminine}</option>
          {CLASSES.map((c) => (
            <option key={c} value={c}>
              {t.className(c[0]!.toUpperCase() + c.slice(1))}
            </option>
          ))}
        </Select>
      </div>
      {res === undefined ? (
        <p role="status" className={ui.meta}>
          {p.loading}
        </p>
      ) : (
        <>
          <ul className={styles.results}>
            {res.items.map((s) => (
              <li key={`${s.source}:${s.id}`}>
                <Link
                  to={`/catalogo/conjuros/${sourceToUrl(s.source)}/${s.id}`}
                  className={styles.row}
                >
                  <span className={styles.rowMain}>
                    <DualName names={t.spell(s)} className={styles.rowName} />
                    <span className={styles.rowMeta}>
                      {[
                        levelName(s.level, t),
                        t.school(s.school),
                        s.concentration ? t.concentration : null,
                        s.ritual ? t.ritual : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <span className={styles.rowSide}>
                    <Origin source={s.source as Source} />
                    {s.damage ? <span>{s.damage}</span> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <ShowMore
            kind="spells"
            shown={res.items.length}
            total={res.total}
            onMore={() => setLimit((n) => n + PAGE)}
          />
        </>
      )}
    </>
  );
}

function MonstersTab() {
  const [q] = useParam('q');
  const [type, setType] = useParam('tipo');
  const [crMin, setCrMin] = useParam('vdMin');
  const [crMax, setCrMax] = useParam('vdMax');
  const [limit, setLimit] = useState(PAGE);
  const t = useTerms();
  const p = useCatalogPhrases();
  const res = useQuery(api.catalog.listMonsters, {
    ...(t.lang === 'en' ? { lang: t.lang } : {}),
    search: q || undefined,
    type: type || undefined,
    crMin: crMin || undefined,
    crMax: crMax || undefined,
    limit,
  });
  return (
    <>
      <div className={styles.searchRow}>
        <SearchBox label={p.searchMonster} />
      </div>
      <div className={styles.filters}>
        <Select label={p.typeLabel} value={type} onChange={setType}>
          <option value="">{p.filterAll}</option>
          {(res?.types ?? []).map((v) => (
            <option key={v} value={v}>
              {monsterTypeLabel(v, t.lang)}
            </option>
          ))}
        </Select>
        <Select label={p.crFrom} value={crMin} onChange={setCrMin}>
          <option value="">{p.filterAny}</option>
          {CR_OPTIONS.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
        <Select label={p.crTo} value={crMax} onChange={setCrMax}>
          <option value="">{p.filterAny}</option>
          {CR_OPTIONS.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
      </div>
      {res === undefined ? (
        <p role="status" className={ui.meta}>
          {p.loading}
        </p>
      ) : (
        <>
          <ul className={styles.results}>
            {res.items.map((m) => (
              <li key={m.id}>
                <Link to={`/catalogo/monstruos/${m.id}`} className={styles.row}>
                  <span className={styles.rowMain}>
                    <DualName
                      names={t.monster(m.nameEs, m.nameEn, m.renamed)}
                      className={styles.rowName}
                    />
                    <span className={styles.rowMeta}>
                      {[
                        p.typeSize(
                          monsterTypeLabel(m.type, t.lang),
                          m.size ? monsterSizeLabel(m.size, t.lang) : null,
                        ),
                        `${t.cr} ${m.cr}`,
                        m.category === 'animal' ? 'Animal' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <span className={styles.rowSide}>
                    <Origin source={m.source as Source} />
                    <span>
                      {t.ac} {m.ac} · {t.hp} {m.hp}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <ShowMore
            kind="monsters"
            shown={res.items.length}
            total={res.total}
            onMore={() => setLimit((n) => n + PAGE)}
          />
        </>
      )}
    </>
  );
}

function ConditionsTab() {
  const [q] = useParam('q');
  const res = useQuery(api.catalog.listConditions, { search: q || undefined });
  const t = useTerms();
  const p = useCatalogPhrases();
  const rows = (res ?? [])
    .map((c) => ({ ...c, names: t.spell(c) }))
    .sort((a, b) => byPrimary(a.names, b.names));
  return (
    <>
      <div className={styles.searchRow}>
        <SearchBox label={p.searchCondition} />
      </div>
      {res === undefined ? (
        <p role="status" className={ui.meta}>
          {p.loading}
        </p>
      ) : (
        <>
          <ul className={styles.results}>
            {rows.map((c) => (
              <li key={c.id}>
                <Link to={`/catalogo/estados/${c.id}`} className={styles.row}>
                  <span className={styles.rowMain}>
                    <span className={styles.rowName}>{c.names.primary}</span>
                    {p.conditionMeta(c.names.secondary, c.hasLevels).map((line) => (
                      <span key={line} className={styles.rowMeta}>
                        {line}
                      </span>
                    ))}
                  </span>
                  <span className={styles.rowSide}>
                    <Origin source="srd" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className={styles.count} role="status">
            {res.length === 0 ? p.noResults : p.conditionCount(res.length)}
          </p>
        </>
      )}
    </>
  );
}

export function Catalogo() {
  const [params, setParams] = useSearchParams();
  const p = useCatalogPhrases();
  const tab = (TABS.find((t) => t.id === params.get('pestana'))?.id ?? 'conjuros') as TabId;

  function select(id: TabId) {
    // Cada pestaña empieza limpia: los filtros de una no valen para la otra.
    setParams({ pestana: id }, { replace: true });
  }
  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const i = TABS.findIndex((t) => t.id === tab);
    if (e.key === 'ArrowRight') select(TABS[(i + 1) % TABS.length]!.id);
    if (e.key === 'ArrowLeft') select(TABS[(i + TABS.length - 1) % TABS.length]!.id);
  }

  return (
    <main className={ui.shell}>
      <div className={styles.wide}>
        <Link to="/" className={styles.back}>
          ← {p.home}
        </Link>
        <h1 className={ui.title}>{p.catalog}</h1>
        <div role="tablist" aria-label={p.catalog} className={styles.tabs} onKeyDown={onKey}>
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              type="button"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls="catalogo-panel"
              tabIndex={tab === t.id ? 0 : -1}
              className={styles.tab}
              onClick={() => select(t.id)}
            >
              {p[t.label]}
            </button>
          ))}
        </div>
        <section
          id="catalogo-panel"
          role="tabpanel"
          aria-labelledby={`tab-${tab}`}
          className={`${ui.frame} ${ui.stack}`}
        >
          {tab === 'conjuros' ? (
            <SpellsTab />
          ) : tab === 'monstruos' ? (
            <MonstersTab />
          ) : (
            <ConditionsTab />
          )}
        </section>
      </div>
    </main>
  );
}
