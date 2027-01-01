import { v, type ObjectType } from 'convex/values';
import type { Id } from '../../_generated/dataModel';
import type { MutationCtx } from '../../_generated/server';
import { fail } from '../access';
import { displayNameOf } from '../campaignAccess';
import { logEvent } from '../events';
import { closeRestsForCombat, restSince } from '../rests';
import { isInverse, restorePatch, revertOrder } from '../../rules/inverse';
import { lastUndoable, loadActor } from './access';
import { bi } from './text';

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

  // §6.13: reabrir el combate borraría en silencio lo que recuperó un descanso posterior.
  if (last.type === 'combat_ended') {
    const rest = await restSince(ctx, encounter.campaignId, last._creationTime);
    if (rest !== null) {
      return fail(
        rest.undoable
          ? 'Ya hubo un descanso después de este combate. Deshaz primero el descanso.'
          : 'Ya hubo un descanso después de este combate: no se puede reabrir.',
      );
    }
  }

  // Se revierten los cambios en orden inverso; los documentos que ya no existen se ignoran.
  let counterGone = false;
  for (const change of revertOrder(last.inverse)) {
    if (change.op === 'counter') {
      const id = change.id as Id<'characters'>;
      const character = await ctx.db.get('characters', id);
      const counter = character?.counters?.find((c) => c.id === change.counterId);
      // Quitado de la hoja desde entonces: no hay nada que devolver, y se dice.
      if (character === null || counter === undefined) {
        counterGone = true;
        continue;
      }
      const used = Math.min(Math.max(counter.used - change.delta, 0), counter.total);
      await ctx.db.patch('characters', id, {
        counters: character.counters!.map((c) => (c.id === counter.id ? { ...c, used } : c)),
      });
    } else if (change.op === 'patch') {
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
  // §6.13: si el combate vuelve a estar en curso, no puede quedar un descanso abierto.
  if (last.type === 'combat_ended' && fresh.sessionId !== undefined) {
    await closeRestsForCombat(ctx, fresh.campaignId, fresh.sessionId);
  }
  const player = actor.isMaster ? null : await displayNameOf(ctx, actor.userId);
  const who = bi(player ?? 'el Master', player ?? 'the Master');
  const note = counterGone
    ? bi(
        ' (el contador ya no está en la hoja: no cambia)',
        ' (the counter is no longer on the sheet: nothing changes)',
      )
    : bi('', '');
  const undoId = await logEvent(ctx, fresh, actor.userId, {
    type: 'undo',
    subjectCombatantId: last.subjectCombatantId,
    payload: { undoneEventId: last._id, undoneType: last.type },
    publicText:
      last.publicText === undefined
        ? undefined
        : bi(`Acción deshecha por ${who.es}.`, `Action undone by ${who.en}.`),
    // Un suceso antiguo no tiene inglés: el privado queda solo en español, sin mezclar.
    privateText:
      last.privateTextEn === undefined
        ? { es: `Deshecho por ${who.es}: ${last.privateText}`, en: null }
        : bi(
            `Deshecho por ${who.es}: ${last.privateText}${note.es}`,
            `Undone by ${who.en}: ${last.privateTextEn}${note.en}`,
          ),
  });
  await ctx.db.patch('events', last._id, { undoneBy: undoId });
  return {
    undone: true as const,
    eventId: undoId,
    undoneEventId: last._id,
    type: last.type,
    ...(counterGone ? { counterGone } : {}),
  };
}
