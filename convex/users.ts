import { vGoogleProfile } from '@convex-dev/auth/methods/google/server';
import { v } from 'convex/values';
import { components } from './_generated/api';
import { internalMutation } from './_generated/server';
import { ensureProfile } from './lib/profiles';

/**
 * Devoluciones de llamada de Convex Auth (una por método). `createUser` crea
 * la fila de `users`; `onSignIn` corre en cada acceso y garantiza el perfil
 * (§4.1). En el enlace mágico el correo no viaja en el perfil: el componente
 * de correo lo registra justo antes de `onSignIn`, así que se lee de allí.
 */

export const createUserEmailMagicLink = internalMutation({
  args: { method: v.object({ name: v.literal('emailMagicLink'), profile: v.object({}) }) },
  handler: async (ctx) => await ctx.db.insert('users', {}),
});

export const createUserGoogle = internalMutation({
  args: { method: v.object({ name: v.literal('google'), profile: vGoogleProfile }) },
  handler: async (ctx, { method }) => {
    const { email, name, picture, emailVerified } = method.profile;
    return await ctx.db.insert('users', {
      ...(emailVerified && email !== undefined ? { email } : {}),
      ...(name !== undefined ? { name } : {}),
      ...(picture !== undefined ? { image: picture } : {}),
    });
  },
});

export const onSignInEmailMagicLink = internalMutation({
  args: {
    method: v.object({ name: v.literal('emailMagicLink'), profile: v.object({}) }),
    userId: v.id('users'),
  },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    const email = await ctx.runQuery(components.authEmail.verifiedEmails.getPrimaryEmail, {
      userId,
    });
    await ensureProfile(ctx, userId, email);
    return null;
  },
});

export const onSignInGoogle = internalMutation({
  args: {
    method: v.object({ name: v.literal('google'), profile: vGoogleProfile }),
    userId: v.id('users'),
  },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    // El correo y el nombre ya los dejó `createUserGoogle` en `users`.
    await ensureProfile(ctx, userId, undefined);
    return null;
  },
});
