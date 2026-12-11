import { v, type ObjectType } from 'convex/values';
import type { Id } from '../../_generated/dataModel';
import type { MutationCtx } from '../../_generated/server';
import { fail } from '../access';
import { displayNameOf } from '../campaignAccess';
import { logEvent } from '../events';
import { isInverse, restorePatch, revertOrder } from '../../rules/inverse';
import { lastUndoable, loadActor } from './access';

export const undoArgs = {
  encounterId: v.id('encounters'),
  // El evento que el cliente cree que es el último; si ya no lo es, no se hace nada.
  eventId: v.optional(v.id('events')),
};

export async function undoAction(ctx: MutationCtx, args: ObjectType<typeof undoArgs>) {
  const actor = await loadActor(ctx, args.encounterId);
  const { encounter } = actor;
  if (encounter.status === 'prepared') return fail('Este encuentro aún no empezó.');
  const last = await lastUndoable(ctx, args.encounterId);
  if (last === null) return { undone: false as const };
  if (args.eventId !== undefined && args.eventId !== last._id) return { undone: false as const };
  // El jugador solo deshace su último evento, si nadie actuó después (§2, §6.9).
  if (!actor.isMaster && last.actorUserId !== actor.userId) {
    return fail('Solo puedes deshacer tu último evento, si nadie actuó después.');
  }
  if (encounter.status === 'ended' && last.type !== 'combat_ended') {
    return fail('El combate ya terminó.');
  }
  if (!isInverse(last.inverse)) return fail('Este evento no se puede deshacer.');

  // Se revierten los cambios en orden inverso; los documentos que ya no existen se ignoran.
  for (const change of revertOrder(last.inverse)) {
    if (change.op === 'patch') {
      const table = change.table as 'combatants';
      const id = change.id as Id<'combatants'>;
      if ((await ctx.db.get(table, id)) !== null) {
        await ctx.db.patch(table, id, restorePatch(change.before) as never);
      }
    } else {
      const table = change.table as 'combatants';
      const id = change.id as Id<'combatants'>;
      if ((await ctx.db.get(table, id)) !== null) await ctx.db.delete(table, id);
    }
  }

  const fresh = (await ctx.db.get('encounters', args.encounterId))!;
  const who = actor.isMaster ? 'el Master' : await displayNameOf(ctx, actor.userId);
  const undoId = await logEvent(ctx, fresh, actor.userId, {
    type: 'undo',
    subjectCombatantId: last.subjectCombatantId,
    payload: { undoneEventId: last._id, undoneType: last.type },
    publicText: last.publicText === undefined ? undefined : `Acción deshecha por ${who}.`,
    privateText: `Deshecho por ${who}: ${last.privateText}`,
  });
  await ctx.db.patch('events', last._id, { undoneBy: undoId });
  return { undone: true as const, eventId: undoId, undoneEventId: last._id, type: last.type };
}
