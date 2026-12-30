/**
 * Modo guía (§9.5): la hoja del glosario y el botón "?". La hoja sale entera en el idioma de
 * "Términos del juego", también desde Ajustes. Con la guía apagada no se dibuja nada.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { GLOSSARY_KEYS, GUIDE, type GlossaryKey } from '../content/guide';
import { useCombatPhrases } from '../content/phrases/combat';
import { useTerms } from '../content/terms';
import { useSettingsStore } from '../store/settings';
import styles from './glossary.module.css';
import ui from './ui.module.css';

/** Sin mayúsculas ni acentos, para buscar. */
const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

type SheetProps = {
  /** Un solo término; sin él, el glosario completo. */
  term?: GlossaryKey;
  /** Quien la abrió: recupera el foco al cerrar. */
  opener: HTMLElement;
  onClose: () => void;
};

export function GlossarySheet({ term, opener, onClose }: SheetProps) {
  const [all, setAll] = useState(term === undefined);
  const [query, setQuery] = useState('');
  const { lang } = useTerms();
  const p = useCombatPhrases().guide;
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const { glossary } = GUIDE[lang];

  useEffect(() => {
    closeRef.current?.focus();
    return () => opener.focus();
  }, [opener]);

  useEffect(() => {
    if (all && term !== undefined) searchRef.current?.focus();
  }, [all, term]);

  useEffect(() => {
    // En captura: Escape cierra solo esta hoja, no el diálogo que haya debajo.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const q = plain(query.trim());
  const keys: GlossaryKey[] = all
    ? GLOSSARY_KEYS.filter((k) =>
        plain(`${glossary[k].term} ${glossary[k].text} ${glossary[k].example ?? ''}`).includes(q),
      ).sort((a, b) => glossary[a].term.localeCompare(glossary[b].term, lang))
    : [term!];

  return createPortal(
    <>
      <div className={styles.scrim} onClick={onClose} aria-hidden="true" />
      <div
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        lang={lang}
      >
        <div className={styles.head}>
          <h2 id={titleId} className={styles.title}>
            {all ? p.glossaryTitle : glossary[term!].term}
          </h2>
          <button ref={closeRef} type="button" className={ui.btn} onClick={onClose}>
            {p.close}
          </button>
        </div>
        {all ? (
          <>
            <input
              ref={searchRef}
              type="search"
              className={ui.input}
              aria-label={p.search}
              placeholder={p.search}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {keys.length === 0 ? (
              <p role="status" className={styles.example}>
                {p.noResults}
              </p>
            ) : null}
          </>
        ) : null}
        {keys.map((k) => (
          <section key={k} className={styles.entry}>
            {all ? <h3 className={styles.term}>{glossary[k].term}</h3> : null}
            <p>{glossary[k].text}</p>
            {glossary[k].example ? <p className={styles.example}>{glossary[k].example}</p> : null}
          </section>
        ))}
        {all ? null : (
          <button type="button" className={`${ui.btn} ${ui.block}`} onClick={() => setAll(true)}>
            {p.fullGlossary}
          </button>
        )}
      </div>
    </>,
    document.body,
  );
}

/** Botón "?" de un término. No debe ir dentro de otro botón ni de una etiqueta. */
export function HelpMark({ term }: { term: GlossaryKey }) {
  const guide = useSettingsStore((s) => s.guide);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const { lang } = useTerms();
  const p = useCombatPhrases().guide;
  if (!guide) return null;
  const name = p.short[term] ?? GUIDE[lang].glossary[term].term.replace(/\s*\(.*\)$/, '');
  return (
    <>
      <button
        type="button"
        className={styles.help}
        aria-label={p.whatIs(name)}
        aria-haspopup="dialog"
        onClick={(e) => setOpener(e.currentTarget)}
      >
        <span aria-hidden="true">?</span>
      </button>
      {opener ? (
        <GlossarySheet term={term} opener={opener} onClose={() => setOpener(null)} />
      ) : null}
    </>
  );
}

type WithHelpProps = {
  term: GlossaryKey;
  children: ReactNode;
  /** `row`: título con su "?"; `fill`: control ancho; `inline`: dato; `corner`: sobre un dibujo. */
  layout?: 'row' | 'fill' | 'inline' | 'corner';
};

/** Algo con su "?" al lado. Con la guía apagada deja el contenido tal cual, sin envoltorio. */
export function WithHelp({ term, children, layout = 'row' }: WithHelpProps) {
  const guide = useSettingsStore((s) => s.guide);
  if (!guide) return <>{children}</>;
  const Tag = layout === 'inline' ? 'span' : 'div';
  return (
    <Tag className={styles[layout]}>
      {children}
      <HelpMark term={term} />
    </Tag>
  );
}

/** Nombres con "?" para una lista que se repite; solo existen con la guía encendida. */
export function HelpLabels({ items }: { items: readonly (readonly [GlossaryKey, string])[] }) {
  const guide = useSettingsStore((s) => s.guide);
  if (!guide) return null;
  return (
    <div className={styles.labels}>
      {items.map(([term, label]) => (
        <span key={term} className={styles.row}>
          <span>{label}</span>
          <HelpMark term={term} />
        </span>
      ))}
    </div>
  );
}
