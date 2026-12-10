/// <reference types="vite/client" />
import { registerCore } from '@convex-dev/auth/test';
import { registerEmail, registerResendStub } from '@convex-dev/auth/components/email/test';
import { registerGoogleOauth } from '@convex-dev/auth/components/google/test';
import { api } from './_generated/api';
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

type TestUser = Awaited<ReturnType<ReturnType<typeof setupTest>['makeUser']>>;

/** Da a cada usuario un perfil con su nombre de usuario de prueba como nombre visible. */
export async function nameUsers(...users: TestUser[]) {
  for (const u of users) {
    const name = (await u.as.query(api.profiles.me, {}))?.displayName;
    if (name === null || name === undefined) {
      const doc = await u.as.run((ctx) => ctx.db.get('users', u.userId));
      await u.as.mutation(api.profiles.setDisplayName, { displayName: doc?.name ?? 'Jugador' });
    }
  }
}

/** Personaje completo (o borrador) de `user`. */
export async function makeCharacter(user: TestUser, name: string, complete = true) {
  const characterId = await user.as.mutation(api.characters.create, {
    name,
    classes: [{ name: 'Guerrero', level: 3 }],
    species: 'Enano',
    hpMax: 30,
    ac: 16,
  });
  if (complete) await user.as.mutation(api.characters.complete, { characterId });
  return characterId;
}

/** `campaigns.get` que falla si devuelve `null` (para tests donde el usuario sí es miembro). */
export async function campaignOf(user: TestUser, campaignId: Id<'campaigns'> | string) {
  const info = await user.as.query(api.campaigns.get, { campaignId });
  if (info === null) throw new Error('campaigns.get devolvió null');
  return info;
}
