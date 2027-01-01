import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import type { Bi } from './combat/text';

/**
 * Escribe un evento y sube `encounter.version` (§10.3). El texto público no
 * debe contener PV exactos de monstruos; si el evento trata de un combatiente
 * oculto, no se pasa `publicText`. Cada texto va en los dos idiomas (§9.3): `publicTextEn`
 * existe exactamente cuando existe `publicText`. Solo el texto privado puede quedar sin
 * inglés (`en: null`), cuando cita un suceso antiguo que no lo tiene.
 */
export async function logEvent(
  ctx: MutationCtx,
  encounter: Doc<'encounters'>,
  actorUserId: Id<'users'>,
  event: {
    type: string;
    subjectCombatantId?: Id<'combatants'>;
    payload?: unknown;
    publicText?: Bi;
    privateText: Bi | { es: string; en: null };
    inverse?: unknown;
    /** Solo lo lee este usuario en su registro (§6.14). */
    owner?: { userId: Id<'users'>; text: Bi };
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
    publicText: event.publicText?.es,
    privateText: event.privateText.es,
    publicTextEn: event.publicText?.en,
    privateTextEn: event.privateText.en ?? undefined,
    ownerUserId: event.owner?.userId,
    ownerText: event.owner?.text.es,
    ownerTextEn: event.owner?.text.en,
    inverse: event.inverse ?? {},
    version,
    round: encounter.round,
  });
}
