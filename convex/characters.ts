import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { fail, requireCharacterOwner, requireUser } from './lib/access';
import { assertValidUploadedToken } from './lib/tokens';

export const create = mutation({
  args: {
    name: v.string(),
    hpMax: v.number(),
    ac: v.number(),
    initMod: v.optional(v.number()),
    speed: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const ownerId = await requireUser(ctx);
    if (args.name.trim() === '') return fail('El personaje necesita un nombre.');
    if (args.hpMax < 1) return fail('Los PV máximos deben ser al menos 1.');
    return await ctx.db.insert('characters', {
      ownerId,
      name: args.name.trim(),
      classes: [],
      level: 1,
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      saveProfs: [],
      skillProfs: {},
      hpMax: args.hpMax,
      hp: args.hpMax,
      hpTemp: 0,
      ac: args.ac,
      speed: args.speed ?? 30,
      initMod: args.initMod ?? 0,
      hitDice: {},
      deathSaves: { successes: 0, failures: 0 },
      slots: {},
      features: '',
    });
  },
});

/** Solo el dueño edita su personaje (§2). */
export const update = mutation({
  args: {
    characterId: v.id('characters'),
    name: v.optional(v.string()),
    hp: v.optional(v.number()),
    ac: v.optional(v.number()),
  },
  handler: async (ctx, { characterId, ...changes }) => {
    const { character } = await requireCharacterOwner(ctx, characterId);
    const patch: { name?: string; hp?: number; ac?: number } = {};
    if (changes.name !== undefined) patch.name = changes.name.trim();
    if (changes.hp !== undefined) patch.hp = Math.min(Math.max(changes.hp, 0), character.hpMax);
    if (changes.ac !== undefined) patch.ac = changes.ac;
    await ctx.db.patch('characters', characterId, patch);
  },
});

/** Adjunta una imagen subida como token (≤ 5 MB, §15). Borra el archivo anterior (§12). */
export const attachUploadedToken = mutation({
  args: { characterId: v.id('characters'), storageId: v.id('_storage') },
  handler: async (ctx, { characterId, storageId }) => {
    const { character } = await requireCharacterOwner(ctx, characterId);
    await assertValidUploadedToken(ctx, storageId);
    if (character.token?.kind === 'upload' && character.token.storageId !== storageId) {
      await ctx.storage.delete(character.token.storageId);
    }
    await ctx.db.patch('characters', characterId, { token: { kind: 'upload', storageId } });
  },
});

/** Mis personajes (resumen para Inicio), construido campo a campo. */
export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    const characters = await ctx.db
      .query('characters')
      .withIndex('by_owner', (q) => q.eq('ownerId', userId))
      .take(200);
    return characters.map((c) => ({
      _id: c._id,
      name: c.name,
      species: c.species ?? null,
      level: c.level,
    }));
  },
});
