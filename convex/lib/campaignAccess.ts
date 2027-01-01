import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { INVITE_ALPHABET, INVITE_CODE_LENGTH, randomCode } from '../rules/codes';
import { fail } from './access';
import { CAMPAIGN_NAME_MAX } from './campaignName';
import { MAX_PLAYERS_PER_CAMPAIGN } from './limits';
import { removeFromRests } from './rests';

type Ctx = QueryCtx | MutationCtx;

/** Recorta el nombre y comprueba 1–60 caracteres. */
export function parseCampaignName(raw: string): string {
  const name = raw.trim();
  if (name.length < 1 || name.length > CAMPAIGN_NAME_MAX) {
    return fail(`El nombre de la campaña debe tener entre 1 y ${CAMPAIGN_NAME_MAX} caracteres.`);
  }
  return name;
}

/** Nombre visible de un usuario (perfil), con valor de respaldo. */
export async function displayNameOf(ctx: Ctx, userId: Id<'users'>): Promise<string> {
  const profile = await ctx.db
    .query('profiles')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .unique();
  return profile?.displayName ?? 'Jugador';
}

/** Código de invitación libre (8 caracteres sin ambiguos, único entre campañas). */
export async function newInviteCode(ctx: MutationCtx): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const code = randomCode(INVITE_ALPHABET, INVITE_CODE_LENGTH);
    const used = await ctx.db
      .query('campaigns')
      .withIndex('by_inviteCode', (q) => q.eq('inviteCode', code))
      .first();
    if (used === null) return code;
  }
  return fail('No pudimos generar un código. Inténtalo de nuevo.');
}

/**
 * Añade a `userId` como jugador. Rechaza si es el Master, ya es miembro o la
 * campaña tiene 6 jugadores (§15).
 */
export async function addPlayerToCampaign(
  ctx: MutationCtx,
  campaign: Doc<'campaigns'>,
  userId: Id<'users'>,
): Promise<void> {
  if (campaign.masterId === userId) {
    return fail('Eres el Master de esta campaña: no puedes unirte como jugador.');
  }
  const members = await ctx.db
    .query('campaignMembers')
    .withIndex('by_campaign', (q) => q.eq('campaignId', campaign._id))
    .collect();
  if (members.some((m) => m.userId === userId)) return fail('Ya estás en esta campaña.');
  const players = members.filter((m) => m.role === 'player').length;
  if (players >= MAX_PLAYERS_PER_CAMPAIGN) {
    return fail(`La campaña ya tiene el máximo de ${MAX_PLAYERS_PER_CAMPAIGN} jugadores.`);
  }
  await ctx.db.insert('campaignMembers', { campaignId: campaign._id, userId, role: 'player' });
}

/**
 * Quita de las sesiones ABIERTAS de la campaña las filas de `userId`
 * (todas, o solo las de `characterId`).
 */
export async function removeSessionRows(
  ctx: MutationCtx,
  campaignId: Id<'campaigns'>,
  userId: Id<'users'>,
  characterId?: Id<'characters'>,
): Promise<void> {
  const rows = await ctx.db
    .query('sessionPlayers')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .take(200);
  for (const row of rows) {
    if (characterId !== undefined && row.characterId !== characterId) continue;
    const session = await ctx.db.get('sessions', row.sessionId);
    if (session?.campaignId === campaignId && session.status === 'open') {
      await ctx.db.delete('sessionPlayers', row._id);
    }
  }
}

/** Desvincula los personajes de `userId` de la campaña (todos o uno). */
export async function removeLinks(
  ctx: MutationCtx,
  campaignId: Id<'campaigns'>,
  userId: Id<'users'>,
  characterId?: Id<'characters'>,
): Promise<void> {
  const links = await ctx.db
    .query('campaignCharacters')
    .withIndex('by_campaign', (q) => q.eq('campaignId', campaignId))
    .collect();
  for (const link of links) {
    if (characterId !== undefined && link.characterId !== characterId) continue;
    const character = await ctx.db.get('characters', link.characterId);
    if (character === null || character.ownerId === userId) {
      await removeFromRests(ctx, campaignId, link.characterId);
      await ctx.db.delete('campaignCharacters', link._id);
    }
  }
}

/** Saca a un jugador de la campaña: su membresía, sus vínculos y sus filas en sesiones abiertas. */
export async function removeMemberCompletely(
  ctx: MutationCtx,
  campaignId: Id<'campaigns'>,
  membership: Doc<'campaignMembers'>,
): Promise<void> {
  await removeSessionRows(ctx, campaignId, membership.userId);
  await removeLinks(ctx, campaignId, membership.userId);
  await ctx.db.delete('campaignMembers', membership._id);
}
