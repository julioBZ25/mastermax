import { ConvexAuthProvider } from '@convex-dev/auth/react';
import { ConvexReactClient, useConvexAuth } from 'convex/react';
import type { ReactNode } from 'react';
import { api } from '../convex/_generated/api';
import { AuthStatusContext } from './auth/status';
import { AppConnectionBanner, type AppRouter } from './ui/AppConnectionBanner';
import type { RetryOptions } from './ui/ConnectionBanner';

const url = import.meta.env.VITE_CONVEX_URL;

// Sin URL la app sigue renderizando (sin backend): solo avisa en consola.
const client = url ? new ConvexReactClient(url) : null;
if (!client) {
  console.warn(
    'VITE_CONVEX_URL no está definida: la app funciona sin backend. Ejecuta `npx convex dev`.',
  );
}

/**
 * Reintentar la conexión (botón de la cinta). `ConvexReactClient` no expone un
 * "reconectar" público, pero su socket escucha el evento `online` de la ventana
 * y, si estaba esperando para reintentar, cancela la espera y conecta ya. Si a
 * los 4 s sigue sin conexión, hay red y no hay cambios en cola (recargar los
 * perdería), se recarga la página para abrir un socket nuevo.
 */
const RELOAD_AFTER_RETRY_MS = 4000;
function retryConnection({ auto = false }: RetryOptions = {}) {
  if (!client) return;
  window.dispatchEvent(new Event('online'));
  // El reintento automático (cada 5 s con la cinta visible) solo reconecta: recargar
  // cada pocos segundos tiraría el diálogo de dados o el texto a medias.
  if (auto) return;
  window.setTimeout(() => {
    const state = client.connectionState();
    if (!state.isWebSocketConnected && !state.hasInflightRequests && navigator.onLine) {
      window.location.reload();
    }
  }, RELOAD_AFTER_RETRY_MS);
}

function AuthStatusBridge({ children }: { children: ReactNode }) {
  const status = useConvexAuth();
  return <AuthStatusContext.Provider value={status}>{children}</AuthStatusContext.Provider>;
}

/*
 * Interfaz optimista (ESPECIFICACION §10.3), patrón para T10/T11. Solo en
 * acciones PROPIAS del usuario que actúa (por ejemplo, el jugador pulsa
 * "Terminar turno"); nunca para lo que decide el servidor (tiradas digitales,
 * reglas) ni para datos ocultos:
 *
 *   const nextTurn = useMutation(api.combat.nextTurn).withOptimisticUpdate(
 *     (store, args) => {
 *       const view = store.getQuery(api.combat.playerView, { encounterId: args.encounterId });
 *       if (view) store.setQuery(api.combat.playerView, { encounterId: args.encounterId }, nextTurnOf(view));
 *     },
 *   );
 *
 * (`nextTurnOf` es una función pura que calcula el turno siguiente.)
 * Si la mutation falla, Convex revierte la actualización solo; al llegar el
 * resultado real, la query reactiva reemplaza lo optimista. Mientras no hay
 * conexión, las mutations quedan en cola y se envían al reconectar (la cinta
 * de conexión lo avisa).
 */

/** Proveedor de Convex + Convex Auth, y del estado de sesión para los guardas de ruta. */
export function Backend({ children, router }: { children: ReactNode; router: AppRouter }) {
  if (!client) return <>{children}</>;
  return (
    <ConvexAuthProvider client={client} api={api.auth}>
      <AuthStatusBridge>{children}</AuthStatusBridge>
      <AppConnectionBanner router={router} source={client} onRetry={retryConnection} />
    </ConvexAuthProvider>
  );
}

/** ¿Hay backend configurado? Las pantallas lo usan para avisar en vez de fallar. */
export const hasBackend = client !== null;
