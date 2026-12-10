import { setupConvexAuth } from '@convex-dev/auth/server';
import { components } from './_generated/api';

/**
 * Núcleo de Convex Auth. Los métodos de acceso (enlace mágico y Google, §10.2)
 * y las pantallas se añaden en T03.
 */
const auth = setupConvexAuth({ component: components.auth });
export const { signOut, refreshSession, isAuthenticated } = auth;
