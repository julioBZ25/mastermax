import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import styles from './toast.module.css';

/** Cuánto se ve un aviso (DISENO §9). */
export const TOAST_MS = 3500;

type ToastApi = { show: (message: string) => void };
const ToastContext = createContext<ToastApi>({ show: () => undefined });

/** Avisos arriba al centro (DISENO §9). Los errores del servidor y las confirmaciones breves. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const counter = useRef(0);

  const show = useCallback((message: string) => {
    clearTimeout(timer.current);
    counter.current += 1;
    setToast({ id: counter.current, message });
    timer.current = setTimeout(() => setToast(null), TOAST_MS);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      <div className={styles.host} role="status" aria-live="polite">
        {toast ? (
          <div key={toast.id} className={styles.toast}>
            {toast.message}
          </div>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext).show;
