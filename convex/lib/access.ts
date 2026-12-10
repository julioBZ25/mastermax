import { getAuthUserId } from '@convex-dev/auth/server';
import { ConvexError } from 'convex/values';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';

/**
 * Ayudantes de permisos (ESPECIFICACION §2, §10.3). Toda función pública
 * empieza por uno de ellos. Lanzan `ConvexError` con un mensaje en español.
 *
 * Identidad: Convex Auth 2.x firma un JWT cuyo `subject` es el id de la
 * sesión; `getAuthUserId` busca la sesión en el componente `auth` y devuelve
 * el id del usuario de la tabla `users`.
 */
type Ctx = QueryCtx | MutationCtx;

export const MSG = {
  noSession: 'Debes iniciar sesión.',
  noCampaignAccess: 'No tienes acceso a esta campaña.',
  masterOnly: 'Solo el Master de la campaña puede hacer esto.',
  notOwner: 'Este personaje no es tuyo.',
  characterNotFound: 'Personaje no encontrado.',
  encounterNotFound: 'Encuentro no encontrado.',
  combatantNotFound: 'Combatiente no encontrado.',
} as const;

export function fail(message: string): never {
  throw new ConvexError(message);
}

export async function requireUser(ctx: Ctx): Promise<Id<'users'>> {
  const userId = await getAuthUserId(ctx);
  if (userId === null) return fail(MSG.noSession);
  const user = await ctx.db.get('users', userId);
  if (user === null) return fail(MSG.noSession);
  return userId;
}

/** Miembro de la campaña (Master o jugador). Un id inexistente se trata como "sin acceso". */
export async function requireMember(
  ctx: Ctx,
  campaignId: Id<'campaigns'>,
): Promise<{
  userId: Id<'users'>;
  campaign: Doc<'campaigns'>;
  membership: Doc<'campaignMembers'>;
}> {
  const userId = await requireUser(ctx);
  const campaign = await ctx.db.get('campaigns', campaignId);
  if (campaign === null) return fail(MSG.noCampaignAccess);
  const membership = await ctx.db
    .query('campaignMembers')
    .withIndex('by_campaign_user', (q) => q.eq('campaignId', campaignId).eq('userId', userId))
    .unique();
  if (membership === null) return fail(MSG.noCampaignAccess);
  return { userId, campaign, membership };
}

export async function requireMaster(ctx: Ctx, campaignId: Id<'campaigns'>) {
  const result = await requireMember(ctx, campaignId);
  if (result.membership.role !== 'master' || result.campaign.masterId !== result.userId) {
    return fail(MSG.masterOnly);
  }
  return result;
}

export async function requireCharacterOwner(
  ctx: Ctx,
  characterId: Id<'characters'>,
): Promise<{ userId: Id<'users'>; character: Doc<'characters'> }> {
  const userId = await requireUser(ctx);
  const character = await ctx.db.get('characters', characterId);
  // Mismo mensaje para "no existe" y "no es tuyo": no revela ids ajenos.
  if (character === null || character.ownerId !== userId) return fail(MSG.notOwner);
  return { userId, character };
}

/** Carga el encuentro y exige ser miembro de su campaña. */
export async function requireEncounterMember(ctx: Ctx, encounterId: Id<'encounters'>) {
  const userId = await requireUser(ctx);
  const encounter = await ctx.db.get('encounters', encounterId);
  if (encounter === null) return fail(MSG.noCampaignAccess);
  const member = await requireMember(ctx, encounter.campaignId);
  return { ...member, userId, encounter };
}

/** Carga el encuentro y exige ser el Master de su campaña. */
export async function requireEncounterMaster(ctx: Ctx, encounterId: Id<'encounters'>) {
  const userId = await requireUser(ctx);
  const encounter = await ctx.db.get('encounters', encounterId);
  if (encounter === null) return fail(MSG.noCampaignAccess);
  const master = await requireMaster(ctx, encounter.campaignId);
  return { ...master, userId, encounter };
}
