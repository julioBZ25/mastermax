import { useEffect, useState } from 'react';

/**
 * Reloj que avanza solo (ms desde 1970). Las queries de Convex no usan la hora:
 * quien dibuja la presencia compara `lastSeen` con este reloj (T06/T09).
 */
export function useNow(tickMs = 5000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), tickMs);
    return () => clearInterval(id);
  }, [tickMs]);
  return now;
}
