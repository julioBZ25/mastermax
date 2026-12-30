import { v, type ObjectType } from 'convex/values';
import type { MutationCtx } from '../../_generated/server';
import { MSG, fail } from '../access';
import {
  MSG_MASTER_ONLY,
  loadActor,
  loadCombatant,
  requireActive,
  requireMasterOrOwner,
  type Actor,
} from './access';
import { pub, type Combatant } from './state';
import { NOTHING, bi, nameOf, type Bi } from './text';
import { CombatTx } from './tx';

/** Reacciones (ESPECIFICACION §6.11). La de los monstruos solo la ve el Master. */

export function requireRounds(actor: Actor): void {
  if (actor.encounter.round < 1) fail('Las reacciones se usan cuando empiezan las rondas.');
}

/**
 * Gasta la reacción dentro de la acción en curso (mismo evento, mismo Deshacer). Devuelve la
 * frase para el registro; vacía si ya estaba gastada.
 */
export async function spendReaction(tx: CombatTx, c: Combatant): Promise<Bi> {
  if (c.reactionUsed === true) return NOTHING;
  await tx.patch('combatants', c._id, { reactionUsed: true });
  return bi(' Usa su reacción.', ' Uses its Reaction.');
}

export const setReactionArgs = {
  combatantId: v.id('combatants'),
  used: v.boolean(),
  // Nombre de una reacción de la ficha del monstruo (solo el Master; va en el texto privado).
  label: v.optional(v.string()),
  labelEn: v.optional(v.string()),
};

export async function setReactionAction(
  ctx: MutationCtx,
  args: ObjectType<typeof setReactionArgs>,
) {
  const first = await ctx.db.get('combatants', args.combatantId);
  if (first === null) return fail(MSG.combatantNotFound);
  const actor = await loadActor(ctx, first.encounterId);
  requireActive(actor);
  const c = await loadCombatant(ctx, actor, args.combatantId);
  await requireMasterOrOwner(ctx, actor, c);
  if (!actor.isMaster) {
    if (!args.used) return fail('Solo el Master puede devolver una reacción.');
    if (args.label !== undefined || args.labelEn !== undefined) return fail(MSG_MASTER_ONLY);
  }
  requireRounds(actor);
  const label = args.used ? args.label?.trim().slice(0, 60) || undefined : undefined;
  const labelEn = label === undefined ? undefined : args.labelEn?.trim().slice(0, 60) || label;
  // Repetir sin etiqueta no cambia nada. Con etiqueta ("Usar" otra vez) queda anotado.
  if ((c.reactionUsed === true) === args.used && label === undefined) {
    return { changed: false as const };
  }
  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  await tx.patch('combatants', c._id, { reactionUsed: args.used ? true : undefined });
  const who = nameOf(c);
  const text = args.used
    ? bi(`${who.es} usa su reacción.`, `${who.en} uses its Reaction.`)
    : bi(
        `El Master devuelve la reacción a ${who.es}.`,
        `The Master gives ${who.en}'s Reaction back.`,
      );
  const eventId = await tx.log({
    type: 'reaction',
    subjectCombatantId: c._id,
    payload: { combatantId: c._id, used: args.used, label, labelEn },
    publicText: c.kind === 'pc' ? pub(c, text) : undefined,
    privateText:
      label === undefined
        ? text
        : bi(`${who.es} usa su reacción: ${label}.`, `${who.en} uses its Reaction: ${labelEn}.`),
  });
  return { changed: true as const, eventId };
}
