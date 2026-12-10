import { createContext, useContext } from 'react';

/**
 * Estado de la sesión que leen las pantallas y los guardas de ruta. Lo provee
 * `Backend` (a partir de Convex Auth); sin proveedor (tests o sin backend)
 * equivale a "sin sesión".
 */
export type AuthStatus = { isLoading: boolean; isAuthenticated: boolean };

export const AuthStatusContext = createContext<AuthStatus>({
  isLoading: false,
  isAuthenticated: false,
});

export function useAuthStatus(): AuthStatus {
  return useContext(AuthStatusContext);
}
