import { ConvexAuthProvider } from '@convex-dev/auth/react';
import { ConvexReactClient } from 'convex/react';
import type { ReactNode } from 'react';
import { api } from '../convex/_generated/api';

const url = import.meta.env.VITE_CONVEX_URL;

// Sin URL la app sigue renderizando (sin backend): solo avisa en consola.
const client = url ? new ConvexReactClient(url) : null;
if (!client) {
  console.warn(
    'VITE_CONVEX_URL no está definida: la app funciona sin backend. Ejecuta `npx convex dev`.',
  );
}

/** Proveedor de Convex + Convex Auth. Las pantallas de acceso llegan en T03. */
export function Backend({ children }: { children: ReactNode }) {
  if (!client) return <>{children}</>;
  return (
    <ConvexAuthProvider client={client} api={api.auth}>
      {children}
    </ConvexAuthProvider>
  );
}
