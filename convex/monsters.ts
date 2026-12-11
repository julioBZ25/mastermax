import { v } from 'convex/values';
import type { Doc } from './_generated/dataModel';
import { mutation } from './_generated/server';
import { fail, requireUser } from './lib/access';
import {
  assertRoomInBestiary,
  copySrdMonster,
  monsterFieldArgs,
  ownedMonsters,
  parseMonsterInput,
  validateMonsterToken,
} from './lib/monster';
import { buildSearchText } from './lib/text';
import { assertValidUploadedToken } from './lib/tokens';
import { releaseMonsterTokenFile } from './lib/tokenFiles';
import { defaultMonsterToken } from './rules/monsterToken';

/**
 * Bestiario del usuario (§4.5, §9.2, §15). Cada usuario tiene el suyo, compartido
 * entre todas sus campañas; solo él puede leerlo o cambiarlo.
 */

async function requireOwnMonster(
  ctx: Parameters<typeof requireUser>[0],
  monsterId: Doc<'monsters'>['_id'],
) {
  const userId = await requireUser(ctx);
  const monster = await ctx.db.get('monsters', monsterId);
  // Mismo mensaje para "no existe", "es del SRD" y "es de otro".
  if (monster === null || monster.source !== 'custom' || monster.ownerId !== userId) {
    return fail('Este monstruo no es tuyo.');
  }
  return { userId, monster };
}

/** Crea un monstruo propio desde cero (máximo 200, §15). Sin token elegido, usa uno por su tipo. */
export const create = mutation({
  args: monsterFieldArgs,
  handler: async (ctx, args) => {
    const ownerId = await requireUser(ctx);
    const data = parseMonsterInput(args);
    const owned = await ownedMonsters(ctx, ownerId);
    assertRoomInBestiary(owned.length);
    if (args.token !== undefined) await validateMonsterToken(ctx, args.token);
    return await ctx.db.insert('monsters', {
      ...data,
      ownerId,
      source: 'custom',
      token: args.token ?? defaultMonsterToken(data.type, data.name),
      searchText: buildSearchText(data.name),
    });
  },
});

/** Reemplaza los campos editables de un monstruo propio. El token solo cambia si se envía. */
export const update = mutation({
  args: { monsterId: v.id('monsters'), ...monsterFieldArgs },
  handler: async (ctx, { monsterId, token, ...rest }) => {
    const { monster } = await requireOwnMonster(ctx, monsterId);
    const data = parseMonsterInput(rest);
    if (token !== undefined) await validateMonsterToken(ctx, token);
    await ctx.db.patch('monsters', monsterId, {
      ...data,
      searchText: buildSearchText(data.name, monster.nameEn),
      ...(token === undefined ? {} : { token }),
    });
    const old = monster.token;
    if (
      token !== undefined &&
      old?.kind === 'upload' &&
      !(token.kind === 'upload' && token.storageId === old.storageId)
    ) {
      await releaseMonsterTokenFile(ctx, old.storageId, { monsterId });
    }
  },
});

/** Copia un monstruo del SRD al bestiario. Se puede repetir (dos variantes del mismo monstruo). */
export const importSrd = mutation({
  args: { monsterId: v.id('monsters') },
  handler: async (ctx, { monsterId }) => {
    const ownerId = await requireUser(ctx);
    const srd = await ctx.db.get('monsters', monsterId);
    if (srd === null || srd.source !== 'srd') return fail('Monstruo del SRD no encontrado.');
    return await copySrdMonster(ctx, ownerId, srd);
  },
});

/** Duplica un monstruo propio: copia editable con "(copia)" en el nombre. */
export const duplicate = mutation({
  args: { monsterId: v.id('monsters') },
  handler: async (ctx, { monsterId }) => {
    const { userId, monster } = await requireOwnMonster(ctx, monsterId);
    const owned = await ownedMonsters(ctx, userId);
    assertRoomInBestiary(owned.length);
    const { _id, _creationTime, ...rest } = monster;
    void [_id, _creationTime];
    const suffix = ' (copia)';
    const name = monster.name.slice(0, 60 - suffix.length) + suffix;
    return await ctx.db.insert('monsters', {
      ...rest,
      name,
      searchText: buildSearchText(name, monster.nameEn),
    });
  },
});

/**
 * Borra un monstruo propio. Los combatientes de encuentros ya creados conservan su
 * instantánea; solo se suelta la referencia `monsterId`. El archivo del token se borra
 * si nadie más (copias, instantáneas) lo usa.
 */
export const remove = mutation({
  args: { monsterId: v.id('monsters') },
  handler: async (ctx, { monsterId }) => {
    const { monster } = await requireOwnMonster(ctx, monsterId);
    const refs = await ctx.db
      .query('combatants')
      .withIndex('by_monster', (q) => q.eq('monsterId', monsterId))
      .take(500);
    for (const c of refs) await ctx.db.patch('combatants', c._id, { monsterId: undefined });
    await ctx.db.delete('monsters', monsterId);
    if (monster.token?.kind === 'upload') {
      await releaseMonsterTokenFile(ctx, monster.token.storageId, { monsterId });
    }
  },
});

/** Archivo de imagen para un token de monstruo (el cliente lo sube y luego lo adjunta). */
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireUser(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

export const attachUploadedToken = mutation({
  args: { monsterId: v.id('monsters'), storageId: v.id('_storage') },
  handler: async (ctx, { monsterId, storageId }) => {
    const { monster } = await requireOwnMonster(ctx, monsterId);
    await assertValidUploadedToken(ctx, storageId);
    if (monster.token?.kind === 'upload' && monster.token.storageId !== storageId) {
      await releaseMonsterTokenFile(ctx, monster.token.storageId, { monsterId });
    }
    await ctx.db.patch('monsters', monsterId, { token: { kind: 'upload', storageId } });
  },
});
