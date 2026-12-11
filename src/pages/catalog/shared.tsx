import { ConvexError } from 'convex/values';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { OWN_LABEL, SRD_LABEL, type Source } from '../../content/catalog';
import ui from '../../ui/ui.module.css';
import styles from './catalog.module.css';

export function errorText(e: unknown, fallback: string): string {
  return e instanceof ConvexError && typeof e.data === 'string' ? e.data : fallback;
}

/** Etiqueta "SRD 5.2.1" o "Propio" (§9.1, §9.2). */
export function Origin({ source }: { source: Source }) {
  return (
    <span className={`${styles.origin} ${source === 'custom' ? styles.originOwn : ''}`}>
      {source === 'srd' ? SRD_LABEL : OWN_LABEL}
    </span>
  );
}

/** Vuelve a la lista anterior (con sus filtros) o, si se entró directo, al catálogo. */
export function BackLink({
  fallback = '/catalogo',
  label = 'Catálogo',
}: {
  fallback?: string;
  label?: string;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <Link
      to={fallback}
      className={styles.back}
      onClick={(e) => {
        if (location.key !== 'default') {
          e.preventDefault();
          navigate(-1);
        }
      }}
    >
      ← {label}
    </Link>
  );
}

/** Párrafos separados por salto de línea; pone en negrita el encabezado de escalado. */
const LEAD_RE = /^(Con un espacio de conjuro de nivel superior\.|Mejora de truco\.)/;
export function Paragraphs({ text }: { text: string }) {
  return (
    <div className={styles.prose}>
      {text.split('\n').map((p, i) => {
        const lead = LEAD_RE.exec(p)?.[1] ?? '';
        return (
          <p key={i}>
            {lead ? <strong>{lead}</strong> : null}
            {p.slice(lead.length)}
          </p>
        );
      })}
    </div>
  );
}

export function Loading() {
  return (
    <p role="status" className={ui.meta}>
      Cargando…
    </p>
  );
}
