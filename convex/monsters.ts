import { v } from 'convex/values';
import { mutation } from './_generated/server';
import { fail, requireUser } from './lib/access';
import { MAX_MONSTERS_PER_OWNER } from './lib/limits';
import { buildSearchText } from './lib/text';
import { assertValidUploadedToken } from './lib/tokens';

/** Crea un monstruo propio en el bestiario del usuario (máximo 200, §15). */
export const create = mutation({
  args: {
    name: v.string(),
    ac: v.number(),
    hp: v.number(),
    type: v.optional(v.string()),
    cr: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const ownerId = await requireUser(ctx);
    if (args.name.trim() === '') return fail('El monstruo necesita un nombre.');
    if (args.hp < 1) return fail('Los PV deben ser al menos 1.');
    const owned = await ctx.db
      .query('monsters')
      .withIndex('by_owner', (q) => q.eq('ownerId', ownerId))
      .take(MAX_MONSTERS_PER_OWNER);
    if (owned.length >= MAX_MONSTERS_PER_OWNER) {
      return fail(`Tu bestiario ya tiene el máximo de ${MAX_MONSTERS_PER_OWNER} monstruos.`);
    }
    return await ctx.db.insert('monsters', {
      ownerId,
      source: 'custom',
      name: args.name.trim(),
      type: args.type ?? 'Sin tipo',
      cr: args.cr ?? '0',
      ac: args.ac,
      hp: args.hp,
      speed: '30 pies',
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      resist: [],
      vuln: [],
      immune: [],
      condImmune: [],
      actions: [],
      searchText: buildSearchText(args.name),
    });
  },
});

export const attachUploadedToken = mutation({
  args: { monsterId: v.id('monsters'), storageId: v.id('_storage') },
  handler: async (ctx, { monsterId, storageId }) => {
    const userId = await requireUser(ctx);
    const monster = await ctx.db.get('monsters', monsterId);
    if (monster === null || monster.ownerId !== userId) return fail('Este monstruo no es tuyo.');
    await assertValidUploadedToken(ctx, storageId);
    if (monster.token?.kind === 'upload' && monster.token.storageId !== storageId) {
      await ctx.storage.delete(monster.token.storageId);
    }
    await ctx.db.patch('monsters', monsterId, { token: { kind: 'upload', storageId } });
  },
});
