import type { Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';

/**
 * Un archivo de token de monstruo puede estar referenciado por varios documentos:
 * el monstruo del bestiario, sus copias (duplicar) y las instantáneas de sus
 * combatientes en los encuentros. Solo se borra cuando ya no lo usa nadie más.
 * (Los tokens de personajes tienen su propio archivo y no pasan por aquí.)
 */
export async function releaseMonsterTokenFile(
  ctx: MutationCtx,
  storageId: Id<'_storage'>,
  ignore: { monsterId?: Id<'monsters'>; combatantId?: Id<'combatants'> } = {},
): Promise<boolean> {
  const monsters = await ctx.db
    .query('monsters')
    .withIndex('by_token_file', (q) => q.eq('token.storageId', storageId))
    .take(3);
  if (monsters.some((m) => m._id !== ignore.monsterId)) return false;
  const combatants = await ctx.db
    .query('combatants')
    .withIndex('by_token_file', (q) => q.eq('token.storageId', storageId))
    .take(3);
  if (combatants.some((c) => c._id !== ignore.combatantId)) return false;
  if ((await ctx.db.system.get('_storage', storageId)) !== null)
    await ctx.storage.delete(storageId);
  return true;
}
