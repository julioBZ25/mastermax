import { useMutation } from 'convex/react';
import { useEffect } from 'react';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { HEARTBEAT_INTERVAL_MS } from '../../convex/rules/codes';

/**
 * Latido de presencia (T09): al entrar, cada 20 s, al volver a ver la pestaña y
 * al recuperar la red (`online`). Sin conexión, Convex deja la mutation en cola
 * y la envía al reconectar, con la hora del servidor: por eso solo hay un
 * latido en vuelo a la vez (no se apilan latidos viejos). Nada se envía al
 * cerrar (`pagehide`): no se puede garantizar que llegue; el lobby marca como
 * desconectado a quien deja de latir tras 45 s (más ≤ 5 s del reloj del lobby).
 * No hace nada si `active` es falso (sesión cerrada, o el jugador ya salió).
 */
export function useHeartbeat(sessionId: Id<'sessions'> | null, active: boolean) {
  const heartbeat = useMutation(api.sessions.heartbeat);
  useEffect(() => {
    if (sessionId === null || !active) return;
    let inFlight = false;
    const beat = () => {
      if (inFlight) return;
      inFlight = true;
      heartbeat({ sessionId })
        .catch(() => {
          // Sesión ya cerrada o error de red: el siguiente latido lo reintenta.
        })
        .finally(() => {
          inFlight = false;
        });
    };
    beat();
    const id = setInterval(beat, HEARTBEAT_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') beat();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', beat);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', beat);
    };
  }, [sessionId, active, heartbeat]);
}
