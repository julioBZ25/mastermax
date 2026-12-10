import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import styles from './ui.module.css';

export const DELETE_WORD = 'BORRAR';

type Props = {
  onConfirm: () => Promise<void>;
  onCancel: () => void;
  error?: string | null;
};

/** Diálogo de confirmación: el botón solo se habilita al escribir BORRAR (§12). */
export function ConfirmDelete({ onConfirm, onCancel, error }: Props) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (typed !== DELETE_WORD || busy) return;
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.backdrop}>
      <div
        className={`${styles.frame} ${styles.dialog}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <form className={styles.dialogInner} onSubmit={submit}>
          <h2 id={titleId} className={styles.sectionTitle}>
            Borrar mi cuenta
          </h2>
          <p className={styles.text}>
            Se borrarán para siempre tu perfil, tus personajes, tus campañas y todo lo que
            contienen. No se puede deshacer.
          </p>
          <label className={styles.field}>
            Escribe {DELETE_WORD} para confirmar
            <input
              ref={inputRef}
              className={styles.input}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
            />
          </label>
          {error ? (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          ) : null}
          <div className={styles.row}>
            <button type="button" className={styles.btn} onClick={onCancel} disabled={busy}>
              Cancelar
            </button>
            <button
              type="submit"
              className={`${styles.btn} ${styles.danger}`}
              disabled={typed !== DELETE_WORD || busy}
            >
              {busy ? 'Borrando…' : 'Borrar mi cuenta'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
