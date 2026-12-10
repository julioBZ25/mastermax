import { v } from 'convex/values';
import { components, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { internalMutation, mutation, type MutationCtx } from './_generated/server';
import { fail, requireUser } from './lib/access';
import { purgeUserData } from './lib/purge';

/** Documentos que borra cada mutation antes de continuar en otra (límites de Convex). */
const BATCH_BUDGET = 1000;
export const DELETE_CONFIRMATION = 'BORRAR';

/** Cierra todas las sesiones y borra las cuentas de acceso del usuario (componentes de auth). */
async function revokeAccess(ctx: MutationCtx, userId: Id<'users'>) {
  const sessions = await ctx.runQuery(components.auth.public.listSessions, { userId });
  if (sessions.length > 0) {
    await ctx.runMutation(components.auth.public.revokeSessions, {
      sessionIds: sessions.map((s) => s.sessionId),
    });
  }
  await ctx.runMutation(components.authEmail.verifiedEmails.deleteUser, { userId });
  await ctx.runMutation(components.authGoogle.provider.deleteUser, { userId });
}

async function runBatch(ctx: MutationCtx, userId: Id<'users'>, budget: number) {
  const done = await purgeUserData(ctx, userId, { left: budget });
  if (!done) await ctx.scheduler.runAfter(0, internal.account.continuePurge, { userId });
  return done;
}

/**
 * Borra la cuenta y todo su contenido (§12). Exige escribir BORRAR (también en
 * el servidor, no solo en la interfaz). Cierra las sesiones de inmediato; si el
 * contenido es muy grande, el resto se borra en lotes programados.
 */
export const deleteMyAccount = mutation({
  args: { confirmation: v.string() },
  handler: async (ctx, { confirmation }) => {
    const userId = await requireUser(ctx);
    if (confirmation !== DELETE_CONFIRMATION) {
      return fail(`Escribe ${DELETE_CONFIRMATION} para confirmar.`);
    }
    await revokeAccess(ctx, userId);
    const done = await runBatch(ctx, userId, BATCH_BUDGET);
    return { done };
  },
});

export const continuePurge = internalMutation({
  args: { userId: v.id('users') },
  handler: async (ctx, { userId }) => {
    await runBatch(ctx, userId, BATCH_BUDGET);
  },
});
