import { vi } from 'vitest';

/**
 * Setup de Vitest para `convex/**` (ver `vite.config.ts`).
 *
 * `getAuthUserId` de Convex Auth 2.x busca la sesión en el componente `auth`,
 * que convex-test no trae registrado. En los tests lo sustituimos por una
 * versión que lee el id de usuario del `subject` de la identidad, con el
 * formato `${userId}|${sessionId}`. El resto de `@convex-dev/auth/server` queda
 * intacto; `requireUser` y los demás ayudantes se ejercitan tal cual.
 */
vi.mock('@convex-dev/auth/server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@convex-dev/auth/server')>();
  return {
    ...actual,
    getAuthUserId: async (ctx: {
      auth: { getUserIdentity: () => Promise<{ subject: string } | null> };
    }) => {
      const identity = await ctx.auth.getUserIdentity();
      if (identity === null) return null;
      return identity.subject.split('|')[0] ?? null;
    },
  };
});
