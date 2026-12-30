import { useEffect, useId, useRef, useState } from 'react';
import ui from './ui.module.css';

/** Valor interno de la opción "Otra…"; no se guarda nunca. */
const OTHER = '__otra__';

type Props = {
  label: string;
  otherLabel: string;
  /** Texto de la opción vacía ("Sin especie", "Elige una clase"). */
  emptyLabel: string;
  options: readonly string[];
  /** Texto tal como se guarda: una opción de la lista o uno propio. */
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  /** Clase para el campo de texto propio (p. ej. para que ocupe su línea en una rejilla). */
  otherClassName?: string;
};

/** `<select>` nativo con opción "Otra…" que abre un campo de texto libre. */
export function SelectOrOther({
  label,
  otherLabel,
  emptyLabel,
  options,
  value,
  onChange,
  maxLength,
  otherClassName,
}: Props) {
  const id = useId();
  const [other, setOther] = useState(() => value !== '' && !options.includes(value));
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
      <div className={ui.field}>
        <label htmlFor={id}>{label}</label>
        <select
          id={id}
          className={ui.input}
          value={other ? OTHER : value}
          onChange={(e) => {
            const next = e.target.value;
            focusOther.current = next === OTHER;
            setOther(next === OTHER);
            onChange(next === OTHER ? '' : next);
          }}
        >
          <option value="">{emptyLabel}</option>
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
          <option value={OTHER}>Otra…</option>
        </select>
      </div>
      {other ? (
        <div className={otherClassName ? `${ui.field} ${otherClassName}` : ui.field}>
          <label htmlFor={`${id}-otra`}>{otherLabel}</label>
          <input
            ref={input}
            id={`${id}-otra`}
            className={ui.input}
            value={value}
            maxLength={maxLength}
            autoComplete="off"
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
      ) : null}
    </>
  );
}
