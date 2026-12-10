import { ConvexAuthProvider } from '@convex-dev/auth/react';
import { ConvexReactClient, useConvexAuth } from 'convex/react';
import type { ReactNode } from 'react';
import { api } from '../convex/_generated/api';
import { AuthStatusContext } from './auth/status';

const url = import.meta.env.VITE_CONVEX_URL;

// Sin URL la app sigue renderizando (sin backend): solo avisa en consola.
const client = url ? new ConvexReactClient(url) : null;
if (!client) {
  console.warn(
    'VITE_CONVEX_URL no está definida: la app funciona sin backend. Ejecuta `npx convex dev`.',
  );
}

function AuthStatusBridge({ children }: { children: ReactNode }) {
  const status = useConvexAuth();
  return <AuthStatusContext.Provider value={status}>{children}</AuthStatusContext.Provider>;
}

/** Proveedor de Convex + Convex Auth, y del estado de sesión para los guardas de ruta. */
export function Backend({ children }: { children: ReactNode }) {
  if (!client) return <>{children}</>;
  return (
    <ConvexAuthProvider client={client} api={api.auth}>
      <AuthStatusBridge>{children}</AuthStatusBridge>
    </ConvexAuthProvider>
  );
}

/** ¿Hay backend configurado? Las pantallas lo usan para avisar en vez de fallar. */
export const hasBackend = client !== null;
