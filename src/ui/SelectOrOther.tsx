import { useEffect, useId, useRef, useState } from 'react';
import ui from './ui.module.css';

/** Valor interno de la última opción ("Otra…"); no se guarda nunca. */
const OTHER = '__otra__';

type Props = {
  label: string;
  otherLabel: string;
  /** Texto de la opción vacía ("Sin especie", "Elige una clase"). Sin él no se ofrece. */
  emptyLabel?: string;
  /** Texto de la última opción, la que abre el campo propio. */
  otherOptionLabel?: string;
  /** Compara con la lista sin distinguir mayúsculas; lo guardado no se modifica. */
  ignoreCase?: boolean;
  options: readonly string[];
  /** Etiqueta visible de una opción; el valor que se guarda sigue siendo la opción. */
  labelOf?: (option: string) => string;
  /** Texto tal como se guarda: una opción de la lista o uno propio. */
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  /** Clase para el bloque del `<select>` (p. ej. para que ocupe su línea en una rejilla). */
  className?: string;
  /** Clase para el campo de texto propio (p. ej. para que ocupe su línea en una rejilla). */
  otherClassName?: string;
};

/** `<select>` nativo con una última opción ("Otra…") que abre un campo de texto libre. */
export function SelectOrOther({
  label,
  otherLabel,
  emptyLabel,
  otherOptionLabel = 'Otra…',
  ignoreCase = false,
  options,
  labelOf,
  value,
  onChange,
  maxLength,
  className,
  otherClassName,
}: Props) {
  const id = useId();
  const fold = (s: string) => (ignoreCase ? s.toLocaleLowerCase('es') : s);
  const match = options.find((o) => fold(o) === fold(value));
  const [other, setOther] = useState(() => value !== '' && match === undefined);
  const input = useRef<HTMLInputElement>(null);
  // Solo se enfoca cuando la persona elige "Otra…", no al abrir un valor propio ya guardado.
  const focusOther = useRef(false);

  useEffect(() => {
    if (!focusOther.current) return;
    focusOther.current = false;
    input.current?.focus();
  }, [other]);

  return (
    <>
      <div className={className ? `${ui.field} ${className}` : ui.field}>
        <label htmlFor={id}>{label}</label>
        <select
          id={id}
          className={ui.input}
          value={other ? OTHER : (match ?? value)}
          onChange={(e) => {
            const next = e.target.value;
            focusOther.current = next === OTHER;
            setOther(next === OTHER);
            onChange(next === OTHER ? '' : next);
          }}
        >
          {emptyLabel === undefined ? null : <option value="">{emptyLabel}</option>}
          {options.map((o) => (
            <option key={o} value={o}>
              {labelOf ? labelOf(o) : o}
            </option>
          ))}
          <option value={OTHER}>{otherOptionLabel}</option>
        </select>
      </div>
      {other ? (
        <div className={otherClassName ? `${ui.field} ${otherClassName}` : ui.field}>
          <label htmlFor={`${id}-otra`}>{otherLabel}</label>
          <input
            ref={input}
            id={`${id}-otra`}
            className={`${ui.input} ${ui.clearFooter}`}
            value={value}
            maxLength={maxLength}
            autoComplete="off"
            // Que no quede bajo la barra fija de acciones. jsdom no tiene `scrollIntoView`.
            onFocus={(e) => e.currentTarget.scrollIntoView?.({ block: 'nearest' })}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
      ) : null}
    </>
  );
}
