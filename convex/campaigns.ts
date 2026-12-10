import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { internalMutation, mutation, query, type QueryCtx } from './_generated/server';
import {
  fail,
  requireCharacterOwner,
  requireMaster,
  requireMember,
  requireUser,
} from './lib/access';
import {
  addPlayerToCampaign,
  displayNameOf,
  newInviteCode,
  parseCampaignName,
  removeLinks,
  removeMemberCompletely,
  removeSessionRows,
} from './lib/campaignAccess';
import { MAX_PLAYERS_PER_CAMPAIGN } from './lib/limits';
import { purgeCampaignData } from './lib/purge';
import { assertValidUploadedToken, resolveToken } from './lib/tokens';
import { isInviteCode, normalizeCode } from './rules/codes';

/** Presupuesto de documentos por lote al borrar una campaña. */
const REMOVE_BUDGET = 1000;

/** Sube la imagen de campaña (solo usuarios con sesión). */
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireUser(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

export const create = mutation({
  args: { name: v.string(), image: v.optional(v.id('_storage')) },
  handler: async (ctx, { name, image }) => {
    const userId = await requireUser(ctx);
    const trimmed = parseCampaignName(name);
    if (image !== undefined) await assertValidUploadedToken(ctx, image, 'archivo de imagen');
    const campaignId = await ctx.db.insert('campaigns', {
      masterId: userId,
      name: trimmed,
      image,
      showMonsterAc: false,
      inviteCode: await newInviteCode(ctx),
    });
    await ctx.db.insert('campaignMembers', { campaignId, userId, role: 'master' });
    return campaignId;
  },
});

export const rename = mutation({
  args: { campaignId: v.id('campaigns'), name: v.string() },
  handler: async (ctx, { campaignId, name }) => {
    await requireMaster(ctx, campaignId);
    await ctx.db.patch('campaigns', campaignId, { name: parseCampaignName(name) });
  },
});

/** Cambia o quita (`null`) la imagen de campaña; el archivo anterior se borra (§12). */
export const setImage = mutation({
  args: { campaignId: v.id('campaigns'), image: v.union(v.id('_storage'), v.null()) },
  handler: async (ctx, { campaignId, image }) => {
    const { campaign } = await requireMaster(ctx, campaignId);
    if (image !== null) await assertValidUploadedToken(ctx, image, 'archivo de imagen');
    const old = campaign.image;
    if (old !== undefined && old !== image && (await ctx.db.system.get('_storage', old)) !== null) {
      await ctx.storage.delete(old);
    }
    await ctx.db.patch('campaigns', campaignId, { image: image ?? undefined });
  },
});

/** Ajuste de campaña "Mostrar CA de monstruos" (§7, §15.5). */
export const setShowMonsterAc = mutation({
  args: { campaignId: v.id('campaigns'), value: v.boolean() },
  handler: async (ctx, { campaignId, value }) => {
    await requireMaster(ctx, campaignId);
    await ctx.db.patch('campaigns', campaignId, { showMonsterAc: value });
  },
});

/** Genera un código nuevo; el anterior deja de funcionar. */
export const regenerateInviteCode = mutation({
  args: { campaignId: v.id('campaigns') },
  handler: async (ctx, { campaignId }) => {
    await requireMaster(ctx, campaignId);
    const inviteCode = await newInviteCode(ctx);
    await ctx.db.patch('campaigns', campaignId, { inviteCode });
    return inviteCode;
  },
});

/** Borra la campaña con todo lo que cuelga de ella (§12). Los personajes de los jugadores se quedan. */
export const remove = mutation({
  args: { campaignId: v.id('campaigns') },
  handler: async (ctx, { campaignId }) => {
    const { campaign } = await requireMaster(ctx, campaignId);
    const done = await purgeCampaignData(ctx, { left: REMOVE_BUDGET }, campaign);
    if (done) await ctx.db.delete('campaigns', campaignId);
    else await ctx.scheduler.runAfter(0, internal.campaigns.continueRemove, { campaignId });
    return { done };
  },
});

export const continueRemove = internalMutation({
  args: { campaignId: v.id('campaigns') },
  handler: async (ctx, { campaignId }) => {
    const campaign = await ctx.db.get('campaigns', campaignId);
    if (campaign === null) return;
    const done = await purgeCampaignData(ctx, { left: REMOVE_BUDGET }, campaign);
    if (done) await ctx.db.delete('campaigns', campaignId);
    else await ctx.scheduler.runAfter(0, internal.campaigns.continueRemove, { campaignId });
  },
});

/** El Master añade a un jugador a su campaña (máximo 6, §15). */
export const addPlayer = mutation({
  args: { campaignId: v.id('campaigns'), userId: v.id('users') },
  handler: async (ctx, { campaignId, userId }) => {
    const { campaign } = await requireMaster(ctx, campaignId);
    const user = await ctx.db.get('users', userId);
    if (user === null) return fail('Usuario no encontrado.');
    await addPlayerToCampaign(ctx, campaign, userId);
  },
});

async function campaignByInvite(ctx: QueryCtx, rawCode: string) {
  const code = normalizeCode(rawCode);
  if (!isInviteCode(code)) return null;
  return await ctx.db
    .query('campaigns')
    .withIndex('by_inviteCode', (q) => q.eq('inviteCode', code))
    .unique();
}

/** Lo que ve quien abre un enlace de invitación: nombre y si puede unirse. Nunca la imagen (§12). */
export const previewInvite = query({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const userId = await requireUser(ctx);
    const campaign = await campaignByInvite(ctx, code);
    if (campaign === null) return null;
    const members = await ctx.db
      .query('campaignMembers')
      .withIndex('by_campaign', (q) => q.eq('campaignId', campaign._id))
      .collect();
    const mine = members.find((m) => m.userId === userId);
    const players = members.filter((m) => m.role === 'player').length;
    const state: 'master' | 'member' | 'full' | 'ok' =
      mine?.role === 'master'
        ? 'master'
        : mine !== undefined
          ? 'member'
          : players >= MAX_PLAYERS_PER_CAMPAIGN
            ? 'full'
            : 'ok';
    return { campaignId: campaign._id, name: campaign.name, state };
  },
});

/** Unirse como jugador con el código de invitación. */
export const joinByInvite = mutation({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const userId = await requireUser(ctx);
    const campaign = await campaignByInvite(ctx, code);
    if (campaign === null) return fail('Ese código de invitación no existe o ya no sirve.');
    await addPlayerToCampaign(ctx, campaign, userId);
    return campaign._id;
  },
});

/** El jugador sale de la campaña: pierde sus vínculos y sus filas en sesiones abiertas. */
export const leave = mutation({
  args: { campaignId: v.id('campaigns') },
  handler: async (ctx, { campaignId }) => {
    const { membership } = await requireMember(ctx, campaignId);
    if (membership.role === 'master') {
      return fail('El Master no puede salir de su campaña. Bórrala si ya no la quieres.');
    }
    await removeMemberCompletely(ctx, campaignId, membership);
  },
});

/** El Master echa a un jugador. */
export const removeMember = mutation({
  args: { campaignId: v.id('campaigns'), userId: v.id('users') },
  handler: async (ctx, { campaignId, userId }) => {
    await requireMaster(ctx, campaignId);
    const membership = await ctx.db
      .query('campaignMembers')
      .withIndex('by_campaign_user', (q) => q.eq('campaignId', campaignId).eq('userId', userId))
      .unique();
    if (membership === null) return fail('Ese jugador no está en la campaña.');
    if (membership.role === 'master') return fail('No puedes quitar al Master de su campaña.');
    await removeMemberCompletely(ctx, campaignId, membership);
  },
});

/** El dueño lleva un personaje COMPLETO a una campaña de la que es jugador. */
export const linkCharacter = mutation({
  args: { campaignId: v.id('campaigns'), characterId: v.id('characters') },
  handler: async (ctx, { campaignId, characterId }) => {
    const { character } = await requireCharacterOwner(ctx, characterId);
    const { membership } = await requireMember(ctx, campaignId);
    if (membership.role === 'master') {
      return fail('El Master no puede vincular personajes a su propia campaña.');
    }
    if (character.status !== 'complete') {
      return fail('Termina el personaje antes de vincularlo a una campaña.');
    }
    const existing = await ctx.db
      .query('campaignCharacters')
      .withIndex('by_character', (q) => q.eq('characterId', characterId))
      .collect();
    const already = existing.find((c) => c.campaignId === campaignId);
    if (already !== undefined) return already._id;
    return await ctx.db.insert('campaignCharacters', { campaignId, characterId });
  },
});

/** Desvincula un personaje propio; si estaba en una sesión abierta de la campaña, sale de ella. */
export const unlinkCharacter = mutation({
  args: { campaignId: v.id('campaigns'), characterId: v.id('characters') },
  handler: async (ctx, { campaignId, characterId }) => {
    const { userId } = await requireCharacterOwner(ctx, characterId);
    await requireMember(ctx, campaignId);
    await removeLinks(ctx, campaignId, userId, characterId);
    await removeSessionRows(ctx, campaignId, userId, characterId);
  },
});

/**
 * Datos de campaña para sus miembros, construidos campo a campo. Para quien no
 * es miembro (o si el id no existe) devuelve `null`: la pantalla muestra "no
 * encontrada" sin revelar si la campaña existe.
 */
export const get = query({
  // Texto y no `v.id`: un enlace con un id mal escrito no debe romper la pantalla.
  args: { campaignId: v.string() },
  handler: async (ctx, { campaignId: rawId }) => {
    const userId = await requireUser(ctx);
    const campaignId = ctx.db.normalizeId('campaigns', rawId);
    const campaign = campaignId === null ? null : await ctx.db.get('campaigns', campaignId);
    if (campaignId === null || campaign === null) return null;
    const membership = await ctx.db
      .query('campaignMembers')
      .withIndex('by_campaign_user', (q) => q.eq('campaignId', campaignId).eq('userId', userId))
      .unique();
    if (membership === null) return null;
    const isMaster = membership.role === 'master';

    const members = await ctx.db
      .query('campaignMembers')
      .withIndex('by_campaign', (q) => q.eq('campaignId', campaignId))
      .collect();
    const names = new Map<Id<'users'>, string>();
    for (const m of members) names.set(m.userId, await displayNameOf(ctx, m.userId));

    const links = await ctx.db
      .query('campaignCharacters')
      .withIndex('by_campaign', (q) => q.eq('campaignId', campaignId))
      .collect();
    const characters = [];
    for (const link of links) {
      const c = await ctx.db.get('characters', link.characterId);
      if (c === null) continue;
      // Información pública de un personaje ajeno: nunca PV, CA ni la hoja (§7).
      characters.push({
        _id: c._id,
        name: c.name,
        species: c.species ?? null,
        classes: c.classes,
        level: c.level,
        token: await resolveToken(ctx, c.token),
        ownerId: c.ownerId,
        ownerName: names.get(c.ownerId) ?? 'Jugador',
        isMine: c.ownerId === userId,
      });
    }

    const open = await ctx.db
      .query('sessions')
      .withIndex('by_campaign_status', (q) => q.eq('campaignId', campaignId).eq('status', 'open'))
      .first();
    let openSession: { _id: Id<'sessions'>; code: string; joined: boolean } | null = null;
    if (open !== null) {
      const mine = await ctx.db
        .query('sessionPlayers')
        .withIndex('by_session_user', (q) => q.eq('sessionId', open._id).eq('userId', userId))
        .unique();
      openSession = { _id: open._id, code: open.code, joined: mine !== null };
    }

    return {
      _id: campaign._id,
      name: campaign.name,
      role: membership.role,
      showMonsterAc: campaign.showMonsterAc,
      imageUrl: campaign.image === undefined ? null : await ctx.storage.getUrl(campaign.image),
      // El código de invitación solo lo ve el Master.
      inviteCode: isMaster ? campaign.inviteCode : null,
      maxPlayers: MAX_PLAYERS_PER_CAMPAIGN,
      members: members.map((m) => ({
        userId: m.userId,
        name: names.get(m.userId) ?? 'Jugador',
        role: m.role,
        isMe: m.userId === userId,
      })),
      characters,
      openSession,
    };
  },
});

/** Mis campañas (como Master o jugador) para Inicio, campo a campo. */
export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    const memberships = await ctx.db
      .query('campaignMembers')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .take(200);
    const result: {
      _id: Id<'campaigns'>;
      name: string;
      role: 'master' | 'player';
      imageUrl: string | null;
      hasOpenSession: boolean;
    }[] = [];
    for (const m of memberships) {
      const campaign: Doc<'campaigns'> | null = await ctx.db.get('campaigns', m.campaignId);
      if (campaign === null) continue;
      const open = await ctx.db
        .query('sessions')
        .withIndex('by_campaign_status', (q) =>
          q.eq('campaignId', campaign._id).eq('status', 'open'),
        )
        .first();
      result.push({
        _id: campaign._id,
        name: campaign.name,
        role: m.role,
        imageUrl: campaign.image === undefined ? null : await ctx.storage.getUrl(campaign.image),
        hasOpenSession: open !== null,
      });
    }
    return result;
  },
});
