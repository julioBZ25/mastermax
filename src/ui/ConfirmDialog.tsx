import { useEffect, useId, useState } from 'react';
import styles from './ui.module.css';

type Props = {
  title: string;
  text: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
  onCancel: () => void;
  error?: string | null;
  /** Texto del botón mientras trabaja (por defecto, "Borrando…"). */
  busyLabel?: string;
  /** Texto del botón de cancelar (por defecto, "Cancelar"). */
  cancelLabel?: string;
};

/** Confirmación sencilla para acciones destructivas (Cancelar / confirmar). */
export function ConfirmDialog({
  title,
  text,
  confirmLabel,
  onConfirm,
  onCancel,
  error,
  busyLabel = 'Borrando…',
  cancelLabel = 'Cancelar',
}: Props) {
  const [busy, setBusy] = useState(false);
  const titleId = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  async function confirm() {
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
        <div className={styles.dialogInner}>
          <h2 id={titleId} className={styles.sectionTitle}>
            {title}
          </h2>
          <p className={styles.text}>{text}</p>
          {error ? (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          ) : null}
          <div className={styles.row}>
            <button
              type="button"
              className={styles.btn}
              onClick={onCancel}
              disabled={busy}
              autoFocus
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.danger}`}
              onClick={confirm}
              disabled={busy}
            >
              {busy ? busyLabel : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
