/// <reference types="vite/client" />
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

  async function makeUser(name: string) {
    const userId: Id<'users'> = await t.run((ctx) => ctx.db.insert('users', { name }));
    const as = t.withIdentity({ subject: `${userId}|test-session` });
    return { userId, as };
  }

  return { t, makeUser };
}
