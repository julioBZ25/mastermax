import { getAuthUserId } from '@convex-dev/auth/server';
import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { requireUser } from './lib/access';
import { parseDisplayName } from './lib/profiles';

/** Perfil propio (nombre visible y correo). `null` si no hay sesión. */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return null;
    const user = await ctx.db.get('users', userId);
    if (user === null) return null;
    const profile = await ctx.db
      .query('profiles')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .unique();
    return {
      userId,
      displayName: profile?.displayName ?? null,
      email: user.email ?? null,
    };
  },
});

/** Cambia el nombre visible (1–40 caracteres, recortado). */
export const setDisplayName = mutation({
  args: { displayName: v.string() },
  handler: async (ctx, { displayName }) => {
    const userId = await requireUser(ctx);
    const name = parseDisplayName(displayName);
    const profile = await ctx.db
      .query('profiles')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .unique();
    if (profile === null) {
      await ctx.db.insert('profiles', { userId, displayName: name });
    } else {
      await ctx.db.patch('profiles', profile._id, { displayName: name });
    }
    return name;
  },
});
