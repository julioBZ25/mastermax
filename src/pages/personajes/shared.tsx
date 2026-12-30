import type { FunctionReturnType } from 'convex/server';
import { ConvexError } from 'convex/values';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import type { api } from '../../../convex/_generated/api';
import {
  CHARACTER_PHRASES,
  useCharacterPhrases,
  type CharacterPhrases,
} from '../../content/phrases/characters';
import ui from '../../ui/ui.module.css';
import styles from './personajes.module.css';

export type CharacterDoc = NonNullable<FunctionReturnType<typeof api.characters.get>>;

export const LAST_STEP = 8;

/** Mensaje para mostrar: el de `ConvexError` o el de un error de validación local. */
export function errorMessage(e: unknown, p: CharacterPhrases = CHARACTER_PHRASES.es): string {
  if (e instanceof ConvexError && typeof e.data === 'string') return e.data;
  if (e instanceof Error && e.message !== '') return e.message;
  return p.saveFailed;
}

/** Número entero de un campo de texto. Lanza un error legible si no lo es. */
export function toInt(
  text: string,
  label: string,
  p: CharacterPhrases = CHARACTER_PHRASES.es,
): number {
  const n = Number(text.trim().replace(',', '.'));
  if (text.trim() === '' || !Number.isInteger(n)) {
    throw new Error(p.notInteger(label));
  }
  return n;
}

/** Número (admite coma decimal). */
export function toNum(
  text: string,
  label: string,
  p: CharacterPhrases = CHARACTER_PHRASES.es,
): number {
  const n = Number(text.trim().replace(',', '.'));
  if (text.trim() === '' || !Number.isFinite(n)) throw new Error(p.notNumber(label));
  return n;
}

type NumFieldProps = {
  label: string;
  value: string;
  onChange: (v: string) => void;
  min?: number;
  max?: number;
  step?: number | 'any';
  hint?: ReactNode;
  className?: string;
};

export function NumField({
  label,
  value,
  onChange,
  min,
  max,
  step,
  hint,
  className,
}: NumFieldProps) {
  return (
    <label className={`${ui.field} ${className ?? ''}`}>
      {label}
      <input
        className={ui.input}
        type="number"
        inputMode={step === 'any' || (step ?? 1) % 1 !== 0 ? 'decimal' : 'numeric'}
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(e.target.value)}
      />
      {hint ? <span className={ui.meta}>{hint}</span> : null}
    </label>
  );
}

type ShellProps = {
  title: string;
  intro?: string;
  children: ReactNode;
  /** Guarda el paso. Si lanza, se muestra el mensaje y no se avanza. */
  onSubmit: () => Promise<void>;
  onBack?: () => void;
  last?: boolean;
};

/** Formulario de un paso: errores, "Atrás" y "Guardar y seguir" (o "Terminar"). */
export function StepShell({ title, intro, children, onSubmit, onBack, last }: ShellProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const headingId = useId();
  const p = useCharacterPhrases();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit();
    } catch (err) {
      setError(errorMessage(err, p));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={ui.frame} onSubmit={submit} noValidate aria-labelledby={headingId}>
      <div className={ui.stack}>
        <h2 id={headingId} className={ui.sectionTitle} style={{ margin: 0 }}>
          {title}
        </h2>
        {intro ? <p className={ui.meta}>{intro}</p> : null}
        {children}
        {error ? (
          <p role="alert" className={ui.error}>
            {error}
          </p>
        ) : null}
      </div>
      <div className={styles.footer}>
        {onBack ? (
          <button type="button" className={ui.btn} onClick={onBack} disabled={busy}>
            {p.previous}
          </button>
        ) : null}
        <button type="submit" className={`${ui.btn} ${ui.primary}`} disabled={busy}>
          {busy ? p.saving : last ? p.finish : p.saveAndContinue}
        </button>
      </div>
    </form>
  );
}
