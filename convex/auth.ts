import { setupEmailMagicLink } from '@convex-dev/auth/methods/email-magic-link/server';
import { setupGoogle } from '@convex-dev/auth/methods/google/server';
import { setupConvexAuth } from '@convex-dev/auth/server';
import { anyApi } from 'convex/server';
import { components } from './_generated/api';
import { query } from './_generated/server';

/**
 * Acceso (ESPECIFICACION §10.2): enlace mágico por correo y Google. Apple llega
 * en la fase 3.
 *
 * Variables del despliegue (se fijan con `npx convex env set`, nunca en el repo):
 * - SITE_URL: origen del front (los enlaces del correo apuntan a él).
 * - AUTH_RESEND_KEY, AUTH_RESEND_FROM: envío real del enlace con Resend.
 * - MASTERMAX_DEV_EMAIL_LOG=1: SOLO en local; sin AUTH_RESEND_KEY escribe el
 *   enlace en los logs (ver `convex/devEmail.ts`).
 * - AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET: Google (opcional).
 */
// `anyApi` en lugar de `internal`: este módulo forma parte de `api`, y referirse
// a `internal.*` aquí crearía un ciclo de tipos (TS7022). Las rutas son las de
// `convex/users.ts` y `convex/devEmail.ts`.
const internalRefs = anyApi as unknown as {
  users: Record<
    'createUserEmailMagicLink' | 'onSignInEmailMagicLink' | 'createUserGoogle' | 'onSignInGoogle',
    never
  >;
  devEmail: { logSignInLink: typeof components.resend.lib.sendEmail };
};

const resendKey = process.env.AUTH_RESEND_KEY;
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
    kind: 'resend',
    // Con clave: Resend. Sin clave: `devEmail.logSignInLink`, que solo
    // funciona con MASTERMAX_DEV_EMAIL_LOG=1 y si no, lanza un error claro.
    sendEmail:
      resendKey !== undefined && resendKey !== ''
        ? components.resend.lib.sendEmail
        : internalRefs.devEmail.logSignInLink,
    apiKey: resendKey ?? 'sin-clave',
    from: process.env.AUTH_RESEND_FROM ?? 'MasterMax <onboarding@resend.dev>',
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
    magicLink: true,
    google:
      (process.env.AUTH_GOOGLE_ID ?? '') !== '' && (process.env.AUTH_GOOGLE_SECRET ?? '') !== '',
  }),
});
