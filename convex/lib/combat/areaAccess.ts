import type { Doc, Id } from '../../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../../_generated/server';

/** El efecto de área abierto del encuentro, si hay (como mucho uno, §6.12). */
export async function openEffectOf(
  ctx: MutationCtx | QueryCtx,
  encounterId: Id<'encounters'>,
): Promise<Doc<'areaEffects'> | null> {
  return await ctx.db
    .query('areaEffects')
    .withIndex('by_encounter_status', (q) => q.eq('encounterId', encounterId).eq('status', 'open'))
    .first();
}
