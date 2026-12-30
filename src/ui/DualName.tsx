import type { Names } from '../content/terms';
import ui from './ui.module.css';

/** Los dos nombres de algo del SRD: el del ajuste y, debajo y más pequeño, el otro (§9.3). */
export function DualName({
  names,
  className,
  primaryClassName,
}: {
  names: Names;
  className?: string;
  /** Estilo solo para el nombre principal (p. ej. el recorte a dos líneas de la baldosa). */
  primaryClassName?: string;
}) {
  return (
    <span className={className ? `${ui.dualName} ${className}` : ui.dualName}>
      <span className={primaryClassName}>{names.primary}</span>
      {names.secondary === null ? null : (
        <>
          {' '}
          <small>{names.secondary}</small>
        </>
      )}
    </span>
  );
}
