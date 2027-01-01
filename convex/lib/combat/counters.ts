import { v, type ObjectType } from 'convex/values';
import type { MutationCtx } from '../../_generated/server';
import { counterName, needsClassLabel } from '../../rules/counters';
import { MSG, fail } from '../access';
import { spendOrReturn } from '../counters';
import { loadActor, loadCombatant, requireActive, requireMasterOrOwner } from './access';
import { CombatTx } from './tx';
import { bi, nameOf } from './text';

export const changeCounterArgs = {
  combatantId: v.id('combatants'),
  counterId: v.string(),
  // Positivo gasta, negativo devuelve.
  delta: v.number(),
};

/**
 * Usos de rasgos en combate (§6.14): el dueño en cualquier turno, o el Master. El suceso no
 * tiene texto público: los contadores son de la hoja (§7) y solo lo leen el Master y su dueño.
 */
export async function changeCounterAction(
  ctx: MutationCtx,
  args: ObjectType<typeof changeCounterArgs>,
) {
  const first = await ctx.db.get('combatants', args.combatantId);
  if (first === null) return fail(MSG.combatantNotFound);
  const actor = await loadActor(ctx, first.encounterId);
  requireActive(actor);
  const c = await loadCombatant(ctx, actor, args.combatantId);
  await requireMasterOrOwner(ctx, actor, c);
  if (c.kind !== 'pc' || c.characterId === undefined) {
    return fail('Solo los personajes tienen usos de rasgos.');
  }
  const character = await ctx.db.get('characters', c.characterId);
  if (character === null) return fail(MSG.characterNotFound);
  const { counter, counters } = spendOrReturn(character, args.counterId, args.delta);

  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  await tx.counter(character, counter.id, args.delta, counters);

  const who = nameOf(c);
  const withClass = needsClassLabel(counter.key, character.classes);
  const es = counterName(counter, 'es', withClass);
  const en = counterName(counter, 'en', withClass);
  const n = Math.abs(args.delta);
  const left = counter.total - counter.used;
  const verb =
    args.delta > 0
      ? bi(`${who.es} usa ${es}`, `${who.en} uses ${en}`)
      : bi(`${who.es} recupera ${es}`, `${who.en} regains ${en}`);
  const amount = n === 1 ? bi('', '') : bi(` (${n} usos)`, ` (${n} uses)`);
  const text = bi(
    `${verb.es}${amount.es}. Quedan ${left} de ${counter.total}.`,
    `${verb.en}${amount.en}. ${left} of ${counter.total} left.`,
  );
  const eventId = await tx.log({
    type: 'counter_changed',
    subjectCombatantId: c._id,
    payload: { combatantId: c._id, counterId: counter.id, delta: args.delta },
    privateText: text,
    // El dueño también lo lee, aunque gaste el Master.
    owner: { userId: character.ownerId, text },
  });
  return { eventId };
}
