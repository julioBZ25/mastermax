/// <reference types="vite/client" />
import { registerCore } from '@convex-dev/auth/test';
import { registerEmail, registerResendStub } from '@convex-dev/auth/components/email/test';
import { registerGoogleOauth } from '@convex-dev/auth/components/google/test';
import { convexTest } from 'convex-test';
import type { Id } from './_generated/dataModel';
import schema from './schema';

/**
 * Cómo actúan los tests como distintos usuarios
 * -------------------------------------------
 * `makeUser` inserta un documento en `users` y devuelve `as`, el accesor de
 * convex-test con `t.withIdentity({ subject: `${userId}|test-session` })`.
 * `convex/test.mock.ts` hace que `getAuthUserId` lea el usuario de ese subject
 * (en producción lo resuelve la sesión del componente `auth`).
 */
export const modules = import.meta.glob(['./**/*.ts', './_generated/*.js']);

export function setupTest() {
  const t = convexTest(schema, modules);
  // Componentes de Convex Auth (sesiones, correo, Google) y un sustituto de
  // Resend que guarda los correos en vez de enviarlos.
  registerCore(t);
  registerEmail(t);
  registerGoogleOauth(t);
  registerResendStub(t);

  async function makeUser(name: string) {
    const userId: Id<'users'> = await t.run((ctx) => ctx.db.insert('users', { name }));
    const as = t.withIdentity({ subject: `${userId}|test-session` });
    return { userId, as };
  }

  return { t, makeUser };
}
