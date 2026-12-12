import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';

/**
 * Escribe un evento y sube `encounter.version` (§10.3). El texto público no
 * debe contener PV exactos de monstruos; si el evento trata de un combatiente
 * oculto, no se pasa `publicText`.
 */
export async function logEvent(
  ctx: MutationCtx,
  encounter: Doc<'encounters'>,
  actorUserId: Id<'users'>,
  event: {
    type: string;
    subjectCombatantId?: Id<'combatants'>;
    payload?: unknown;
    publicText?: string;
    privateText: string;
    inverse?: unknown;
  },
): Promise<Id<'events'>> {
  const version = encounter.version + 1;
  await ctx.db.patch('encounters', encounter._id, { version });
  return await ctx.db.insert('events', {
    encounterId: encounter._id,
    sessionId: encounter.sessionId,
    actorUserId,
    subjectCombatantId: event.subjectCombatantId,
    type: event.type,
    payload: event.payload ?? {},
    publicText: event.publicText,
    privateText: event.privateText,
    inverse: event.inverse ?? {},
    version,
    round: encounter.round,
  });
}
