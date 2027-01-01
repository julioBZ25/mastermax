import { useCallback, useState } from 'react';
import type { UseRestDismissed } from './contract';

const KEY = 'mastermax.rest.dismissed';

// Respaldo si el almacenamiento no está disponible (modo privado, bloqueado).
let memory: string | null = null;

function read(): string | null {
  try {
    return window.localStorage.getItem(KEY) ?? memory;
  } catch {
    return memory;
  }
}

/** Recuerda en este dispositivo el último resultado de descanso cerrado con "Seguir". */
export const useRestDismissed: UseRestDismissed = (restId) => {
  const [last, setLast] = useState(read);
  const dismiss = useCallback(() => {
    if (restId === null) return;
    memory = restId;
    try {
      window.localStorage.setItem(KEY, restId);
    } catch {
      // Queda solo en memoria.
    }
    setLast(restId);
  }, [restId]);
  return { dismissed: restId !== null && last === restId, dismiss };
};
