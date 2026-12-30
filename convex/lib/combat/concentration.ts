import { v, type ObjectType } from 'convex/values';
import type { MutationCtx } from '../../_generated/server';
import { MSG, fail } from '../access';
import {
  combatantsOf,
  loadActor,
  loadCombatant,
  requireActive,
  requireMasterActor,
} from './access';
import { bi, nameOf, spellBi } from './text';
import { concentrationEndPatch, orphanDependents, pub } from './state';
import { CombatTx } from './tx';

export const endConcentrationArgs = { combatantId: v.id('combatants') };

/**
 * Romper la concentración a mano (el Master, §6.10 "toda regla se puede anular").
 * Los estados que dependían de ella quedan marcados para que el Master decida (§6.7).
 */
export async function endConcentrationAction(
  ctx: MutationCtx,
  args: ObjectType<typeof endConcentrationArgs>,
) {
  const first = await ctx.db.get('combatants', args.combatantId);
  if (first === null) return fail(MSG.combatantNotFound);
  const actor = await loadActor(ctx, first.encounterId);
  requireMasterActor(actor);
  requireActive(actor);
  const c = await loadCombatant(ctx, actor, args.combatantId);
  const spell = c.concentration;
  if (spell === undefined) return fail(`${c.name} no se está concentrando.`);
  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  await tx.patch('combatants', c._id, concentrationEndPatch(c));
  await orphanDependents(tx, c._id, await combatantsOf(ctx, c.encounterId));
  const who = nameOf(c);
  const what = await spellBi(ctx, c, spell);
  const text = bi(
    `${who.es} deja de concentrarse en ${what.es}.`,
    `${who.en} stops concentrating on ${what.en}.`,
  );
  const eventId = await tx.log({
    type: 'concentration_ended',
    subjectCombatantId: c._id,
    payload: { combatantId: c._id, spell },
    publicText: pub(c, text),
    privateText: text,
  });
  return { eventId };
}
