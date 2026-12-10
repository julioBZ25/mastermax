import { useMutation } from 'convex/react';
import { useEffect } from 'react';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { HEARTBEAT_INTERVAL_MS } from '../../convex/rules/codes';

/**
 * Latido de presencia (T09): al entrar, cada 20 s y al volver a ver la pestaña.
 * No hace nada si `active` es falso (sesión cerrada, o el jugador ya salió).
 */
export function useHeartbeat(sessionId: Id<'sessions'> | null, active: boolean) {
  const heartbeat = useMutation(api.sessions.heartbeat);
  useEffect(() => {
    if (sessionId === null || !active) return;
    const beat = () => {
      heartbeat({ sessionId }).catch(() => {
        // Sin red o sesión ya cerrada: el siguiente latido lo reintenta.
      });
    };
    beat();
    const id = setInterval(beat, HEARTBEAT_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') beat();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [sessionId, active, heartbeat]);
}
