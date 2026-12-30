import { useEffect, useRef, useState } from 'react';
import { CONNECTION_PHRASES, type ConnectionPhrases } from '../content/phrases/connection';
import styles from './ConnectionBanner.module.css';

/** Lo mínimo que se lee del cliente de Convex (`ConvexReactClient` lo cumple). */
export type ConnectionSnapshot = { isWebSocketConnected: boolean; hasInflightRequests: boolean };
export type ConnectionSource = {
  connectionState(): ConnectionSnapshot;
  subscribeToConnectionState(cb: (state: ConnectionSnapshot) => void): () => void;
};

/** Sin conexión durante más de 5 s antes de avisar (evita parpadeos). */
export const OFFLINE_GRACE_MS = 5000;
/** Cuánto se ve "Conectado" tras recuperar la conexión. */
export const RESTORED_MS = 2000;
/** Mientras la cinta de "Sin conexión" está visible, reintenta sola cada 5 s (T10). */
export const AUTO_RETRY_MS = 5000;

type Notice = { phase: 'hidden' | 'offline' | 'restored'; pending: boolean };

/**
 * Estado del aviso de conexión (T09). Sin conexión: espera `graceMs` y entonces
 * pasa a "offline"; al volver, si el aviso estaba visible, muestra "restored"
 * durante `restoredMs`. Si la conexión vuelve antes de `graceMs`, no se ve nada.
 */
export function useConnectionNotice(
  source: ConnectionSource,
  graceMs = OFFLINE_GRACE_MS,
  restoredMs = RESTORED_MS,
): Notice {
  const [notice, setNotice] = useState<Notice>({ phase: 'hidden', pending: false });

  useEffect(() => {
    let graceTimer: ReturnType<typeof setTimeout> | undefined;
    let restoredTimer: ReturnType<typeof setTimeout> | undefined;
    let phase: Notice['phase'] = 'hidden';
    let pending = false;
    const push = (next: Notice['phase']) => {
      phase = next;
      setNotice({ phase, pending });
    };
    const apply = (state: ConnectionSnapshot) => {
      if (state.isWebSocketConnected) {
        clearTimeout(graceTimer);
        graceTimer = undefined;
        if (phase === 'offline') {
          push('restored');
          restoredTimer = setTimeout(() => push('hidden'), restoredMs);
        }
        return;
      }
      clearTimeout(restoredTimer);
      restoredTimer = undefined;
      const nowPending = state.hasInflightRequests;
      if (phase === 'offline') {
        if (nowPending !== pending) {
          pending = nowPending;
          push('offline');
        }
        return;
      }
      pending = nowPending;
      if (phase === 'restored') {
        // Se cayó de nuevo mientras decía "Conectado": vuelve a avisar sin esperar.
        push('offline');
      } else if (graceTimer === undefined) {
        graceTimer = setTimeout(() => {
          graceTimer = undefined;
          pending = source.connectionState().hasInflightRequests;
          push('offline');
        }, graceMs);
      }
    };
    apply(source.connectionState());
    const unsubscribe = source.subscribeToConnectionState(apply);
    return () => {
      unsubscribe();
      clearTimeout(graceTimer);
      clearTimeout(restoredTimer);
    };
  }, [source, graceMs, restoredMs]);

  return notice;
}

/** `auto`: lo llama el temporizador, no el botón (no debe recargar la página). */
export type RetryOptions = { auto?: boolean };

type Props = {
  source: ConnectionSource;
  /** Fuerza la reconexión (ver `retryConnection` en `src/convex.tsx`). */
  onRetry: (options?: RetryOptions) => void;
  graceMs?: number;
  restoredMs?: number;
  autoRetryMs?: number;
  /** Textos de la cinta (por defecto, en español). */
  labels?: ConnectionPhrases;
};

/**
 * Cinta fija de estado de la conexión. Se monta una vez en la raíz. La región
 * `role="status"` existe siempre (así los lectores de pantalla anuncian los
 * cambios); solo el contenido aparece y desaparece.
 */
export function ConnectionBanner({
  source,
  onRetry,
  graceMs,
  restoredMs,
  autoRetryMs = AUTO_RETRY_MS,
  labels = CONNECTION_PHRASES.es,
}: Props) {
  const { phase, pending } = useConnectionNotice(source, graceMs, restoredMs);
  const retryRef = useRef(onRetry);
  useEffect(() => {
    retryRef.current = onRetry;
  });
  // Con la cinta visible, reintenta cada `autoRetryMs`: al volver el servidor la
  // reconexión tarda como mucho ese tiempo, sin esperar al reintento lento del cliente.
  useEffect(() => {
    if (phase !== 'offline') return;
    const timer = setInterval(() => retryRef.current({ auto: true }), autoRetryMs);
    return () => clearInterval(timer);
  }, [phase, autoRetryMs]);
  return (
    <div className={styles.host} role="status" aria-live="polite">
      {phase === 'offline' && (
        <div className={`${styles.bar} ${styles.offline}`}>
          <span className={styles.dot} aria-hidden="true" />
          <span className={styles.text}>{pending ? labels.pending : labels.offline}</span>
          <button type="button" className={styles.retry} onClick={() => onRetry()}>
            {labels.retry}
          </button>
        </div>
      )}
      {phase === 'restored' && (
        <div className={`${styles.bar} ${styles.restored}`}>
          <span className={styles.dot} aria-hidden="true" />
          <span className={styles.text}>{labels.restored}</span>
        </div>
      )}
    </div>
  );
}
