import { setupEmailMagicLink } from '@convex-dev/auth/methods/email-magic-link/server';
import { setupGoogle } from '@convex-dev/auth/methods/google/server';
import { setupConvexAuth } from '@convex-dev/auth/server';
import { anyApi } from 'convex/server';
import { components } from './_generated/api';
import { query } from './_generated/server';

/**
 * Acceso (ESPECIFICACION §10.2): en la app publicada, solo Google. Apple llega
 * en la fase 3. El enlace mágico es una herramienta del despliegue local
 * (scripts y tests) y no envía correos: escribe el enlace en los logs.
 *
 * Variables del despliegue (se fijan con `npx convex env set`, nunca en el repo):
 * - SITE_URL: origen del front (Google devuelve a él; los enlaces apuntan a él).
 * - AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET: Google (obligatorio en producción).
 * - MASTERMAX_DEV_EMAIL_LOG=1: SOLO en local; activa el enlace mágico
 *   (ver `convex/devEmail.ts`).
 */
// `anyApi` en lugar de `internal`: este módulo forma parte de `api`, y referirse
// a `internal.*` aquí crearía un ciclo de tipos (TS7022). Las rutas son las de
// `convex/users.ts` y `convex/devEmail.ts`.
const internalRefs = anyApi as unknown as {
  users: Record<
    'createUserEmailMagicLink' | 'onSignInEmailMagicLink' | 'createUserGoogle' | 'onSignInGoogle',
    never
  >;
  devEmail: { logSignInLink: never };
};

const devLogEnabled = process.env.MASTERMAX_DEV_EMAIL_LOG === '1';
const siteUrl = process.env.SITE_URL ?? (devLogEnabled ? 'http://localhost:5173' : undefined);
if (siteUrl === undefined) {
  throw new Error(
    'Falta SITE_URL en este despliegue (origen del front, p. ej. https://mastermax.example). ' +
      'Defínela con `npx convex env set SITE_URL <url>`.',
  );
}
const origin = siteUrl.replace(/\/+$/, '');

const auth = setupConvexAuth({ component: components.auth });
export const { signOut, refreshSession, isAuthenticated } = auth;

export const { sendEmailMagicLink, signInWithEmailMagicLink } = setupEmailMagicLink(auth, {
  component: components.authEmail,
  emailSender: {
    // La librería solo admite la forma de Resend, pero aquí no se envía nada:
    // `devEmail.logSignInLink` escribe el enlace en los logs y falla sin
    // MASTERMAX_DEV_EMAIL_LOG=1. `apiKey` y `from` son obligatorios e inertes.
    kind: 'resend',
    sendEmail: internalRefs.devEmail.logSignInLink,
    apiKey: 'sin-clave',
    from: 'MasterMax <no-reply@localhost>',
  },
  url: `${origin}/acceso/enlace`,
}).attachUserCallbacks({
  createUser: internalRefs.users.createUserEmailMagicLink,
  onSignIn: internalRefs.users.onSignInEmailMagicLink,
});

export const { startSignInWithGoogle, completeSignInWithGoogle } = setupGoogle(auth, {
  component: components.authGoogle,
  allowedRedirectOrigins: [origin],
}).attachUserCallbacks({
  createUser: internalRefs.users.createUserGoogle,
  onSignIn: internalRefs.users.onSignInGoogle,
});

/** Métodos de acceso configurados. Público y sin secretos: solo booleanos. */
export const providers = query({
  args: {},
  handler: async () => ({
    magicLink: process.env.MASTERMAX_DEV_EMAIL_LOG === '1',
    google:
      (process.env.AUTH_GOOGLE_ID ?? '') !== '' && (process.env.AUTH_GOOGLE_SECRET ?? '') !== '',
  }),
});
