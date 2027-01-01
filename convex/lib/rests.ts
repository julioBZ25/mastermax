import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';

/** Lo que comparten los descansos con el combate y las sesiones (ESPECIFICACION §6.13). */
export async function openRestOf(ctx: QueryCtx, sessionId: Id<'sessions'>) {
  return await ctx.db
    .query('rests')
    .withIndex('by_session_status', (q) => q.eq('sessionId', sessionId).eq('status', 'open'))
    .first();
}

export async function lastFinishedRestOf(
  ctx: QueryCtx,
  sessionId: Id<'sessions'>,
): Promise<Doc<'rests'> | null> {
  return await ctx.db
    .query('rests')
    .withIndex('by_session_status', (q) => q.eq('sessionId', sessionId).eq('status', 'finished'))
    .order('desc')
    .first();
}

const sessionsOf = (ctx: QueryCtx, campaignId: Id<'campaigns'>) =>
  ctx.db
    .query('sessions')
    .withIndex('by_campaign', (q) => q.eq('campaignId', campaignId))
    .order('desc')
    .take(200);

/**
 * El último terminado de cada sesión de la campaña deja de poder deshacerse (empieza otro
 * descanso o un combate, también si es en otra sesión).
 */
export async function lockRests(ctx: MutationCtx, campaignId: Id<'campaigns'>) {
  for (const session of await sessionsOf(ctx, campaignId)) {
    const last = await lastFinishedRestOf(ctx, session._id);
    if (last !== null && last.locked !== true) {
      await ctx.db.patch('rests', last._id, { locked: true });
    }
  }
}

/**
 * ¿Hay un descanso terminado y sin deshacer posterior a ese momento? `undoable`: el Master
 * aún puede deshacerlo (no lo bloquea otro descanso o combate, y su sesión sigue abierta).
 * Durante un combate no se anuncia ninguno: uno creado después del suceso terminó después.
 */
export async function restSince(
  ctx: QueryCtx,
  campaignId: Id<'campaigns'>,
  time: number,
): Promise<{ undoable: boolean } | null> {
  let found: { undoable: boolean } | null = null;
  for (const session of await sessionsOf(ctx, campaignId)) {
    const rests = await ctx.db
      .query('rests')
      .withIndex('by_session_status', (q) =>
        q.eq('sessionId', session._id).eq('status', 'finished'),
      )
      .order('desc')
      .take(200);
    for (const rest of rests) {
      if (rest.undone || rest._creationTime <= time) continue;
      const undoable = rest.locked !== true && session.status === 'open';
      // Basta uno que ya no se pueda deshacer para que el combate no se reabra.
      if (!undoable) return { undoable };
      found = { undoable };
    }
  }
  return found;
}

export async function cancelOpenRest(ctx: MutationCtx, sessionId: Id<'sessions'>) {
  const open = await openRestOf(ctx, sessionId);
  if (open !== null) {
    await ctx.db.patch('rests', open._id, { status: 'cancelled', endedAt: Date.now() });
  }
}

/** Empieza (o vuelve) un combate: se interrumpe el descanso y ya no se deshace el anterior. */
export async function closeRestsForCombat(
  ctx: MutationCtx,
  campaignId: Id<'campaigns'>,
  sessionId: Id<'sessions'>,
) {
  await cancelOpenRest(ctx, sessionId);
  await lockRests(ctx, campaignId);
}

/**
 * Quita al personaje de los descansos de la campaña (§12). Se llama al desvincularlo: sin el
 * vínculo ya no habría cómo llegar a ellos al borrar la cuenta.
 */
export async function removeFromRests(
  ctx: MutationCtx,
  campaignId: Id<'campaigns'>,
  characterId: Id<'characters'>,
) {
  for (const session of await sessionsOf(ctx, campaignId)) {
    const rests = await ctx.db
      .query('rests')
      .withIndex('by_session', (q) => q.eq('sessionId', session._id))
      .take(200);
    for (const rest of rests) {
      const participants = rest.participants.filter((p) => p.characterId !== characterId);
      if (participants.length !== rest.participants.length) {
        await ctx.db.patch('rests', rest._id, { participants });
      }
    }
  }
}
