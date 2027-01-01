import { useCallback, useEffect, useRef, useState } from 'react';

/** El segundo toque de un doble toque no cuenta, aunque el servidor ya haya respondido. */
const COOLDOWN_MS = 400;

/** Una sola acción a la vez. Devuelve `false` si no se hizo o falló. */
export function useOneAtATime(onError?: (e: unknown) => void) {
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const run = useCallback(
    async (action: () => Promise<unknown>): Promise<boolean> => {
      if (lock.current) return false;
      lock.current = true;
      setBusy(true);
      const release = () => {
        lock.current = false;
        setBusy(false);
      };
      try {
        await action();
      } catch (e) {
        release();
        onError?.(e);
        return false;
      }
      timer.current = window.setTimeout(release, COOLDOWN_MS);
      return true;
    },
    [onError],
  );

  return { busy, run };
}
