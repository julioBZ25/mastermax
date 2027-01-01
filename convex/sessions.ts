import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import {
  fail,
  requireCharacterOwner,
  requireMaster,
  requireMember,
  requireUser,
} from './lib/access';
import { addPlayerToCampaign, displayNameOf } from './lib/campaignAccess';
import { MAX_PLAYERS_PER_CAMPAIGN } from './lib/limits';
import { cancelOpenRest } from './lib/rests';
import { resolveToken } from './lib/tokens';
import {
  SESSION_ALPHABET,
  SESSION_CODE_LENGTH,
  isSessionCode,
  normalizeCode,
  randomCode,
} from './rules/codes';

/**
 * Sesiones y lobby (ESPECIFICACION §4.4, §13.5). Una campaña tiene como máximo
 * una sesión abierta. La presencia es `lastSeen` (jugadores) y `masterLastSeen`
 * (Master): las queries los devuelven tal cual y el cliente decide, con su
 * reloj, quién está conectado (T09: visto hace menos de 45 s).
 */

const MSG_NO_SESSION = 'Esa sesión no existe o ya terminó.';

async function openSessionByCode(ctx: QueryCtx, rawCode: string): Promise<Doc<'sessions'> | null> {
  const code = normalizeCode(rawCode);
  if (!isSessionCode(code)) return null;
  const sessions = await ctx.db
    .query('sessions')
    .withIndex('by_code', (q) => q.eq('code', code))
    .collect();
  return sessions.find((s) => s.status === 'open') ?? null;
}

async function newSessionCode(ctx: MutationCtx): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const code = randomCode(SESSION_ALPHABET, SESSION_CODE_LENGTH);
    if ((await openSessionByCode(ctx, code)) === null) return code;
  }
  return fail('No pudimos generar un código. Inténtalo de nuevo.');
}

/** Carga la sesión y exige ser miembro de su campaña. */
async function requireSessionMember(ctx: QueryCtx, sessionId: Id<'sessions'>) {
  const session = await ctx.db.get('sessions', sessionId);
  if (session === null) return fail(MSG_NO_SESSION);
  const member = await requireMember(ctx, session.campaignId);
  return { ...member, session };
}

/** "Abrir sesión": crea la única sesión abierta de la campaña, o devuelve la que ya está abierta. */
export const open = mutation({
  args: { campaignId: v.id('campaigns') },
  handler: async (ctx, { campaignId }) => {
    await requireMaster(ctx, campaignId);
    const existing = await ctx.db
      .query('sessions')
      .withIndex('by_campaign_status', (q) => q.eq('campaignId', campaignId).eq('status', 'open'))
      .first();
    if (existing !== null) return existing._id;
    const now = Date.now();
    return await ctx.db.insert('sessions', {
      campaignId,
      code: await newSessionCode(ctx),
      status: 'open',
      openedAt: now,
      masterLastSeen: now,
    });
  },
});

export const close = mutation({
  args: { sessionId: v.id('sessions') },
  handler: async (ctx, { sessionId }) => {
    const session = await ctx.db.get('sessions', sessionId);
    if (session === null) return fail(MSG_NO_SESSION);
    await requireMaster(ctx, session.campaignId);
    if (session.status === 'closed') return;
    // §6.13: cerrar la sesión interrumpe el descanso.
    await cancelOpenRest(ctx, sessionId);
    await ctx.db.patch('sessions', sessionId, { status: 'closed', closedAt: Date.now() });
  },
});

/** Qué ve quien escribe un código en /unirse: la campaña, su rol y qué personajes puede usar. */
export const previewByCode = query({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const userId = await requireUser(ctx);
    const session = await openSessionByCode(ctx, code);
    if (session === null) return null;
    const campaign = await ctx.db.get('campaigns', session.campaignId);
    if (campaign === null) return null;
    const members = await ctx.db
      .query('campaignMembers')
      .withIndex('by_campaign', (q) => q.eq('campaignId', campaign._id))
      .collect();
    const mine = members.find((m) => m.userId === userId);
    const players = members.filter((m) => m.role === 'player').length;
    const role = mine?.role ?? null;

    let linkedCharacterIds: Id<'characters'>[] = [];
    let takenCharacterIds: Id<'characters'>[] = [];
    let myCharacterId: Id<'characters'> | null = null;
    if (role === 'player') {
      const links = await ctx.db
        .query('campaignCharacters')
        .withIndex('by_campaign', (q) => q.eq('campaignId', campaign._id))
        .collect();
      const owned: Id<'characters'>[] = [];
      for (const link of links) {
        const c = await ctx.db.get('characters', link.characterId);
        if (c?.ownerId === userId) owned.push(c._id);
      }
      linkedCharacterIds = owned;
      const rows = await ctx.db
        .query('sessionPlayers')
        .withIndex('by_session', (q) => q.eq('sessionId', session._id))
        .collect();
      takenCharacterIds = rows.filter((r) => r.userId !== userId).map((r) => r.characterId);
      myCharacterId = rows.find((r) => r.userId === userId)?.characterId ?? null;
    }
    return {
      sessionId: session._id,
      campaignId: campaign._id,
      campaignName: campaign.name,
      role,
      full: role === null && players >= MAX_PLAYERS_PER_CAMPAIGN,
      linkedCharacterIds,
      takenCharacterIds,
      myCharacterId,
    };
  },
});

/** Unirse a la campaña de una sesión abierta a partir del código de sesión (mismas reglas que la invitación). */
export const joinCampaign = mutation({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const userId = await requireUser(ctx);
    const session = await openSessionByCode(ctx, code);
    if (session === null) return fail(MSG_NO_SESSION);
    const campaign = await ctx.db.get('campaigns', session.campaignId);
    if (campaign === null) return fail(MSG_NO_SESSION);
    await addPlayerToCampaign(ctx, campaign, userId);
    return campaign._id;
  },
});

/**
 * Entra a la sesión con un personaje completo propio. Si aún no estaba
 * vinculado a la campaña, se vincula. Un usuario ocupa un solo lugar y un
 * personaje no puede estar en dos lugares.
 */
export const join = mutation({
  args: { code: v.string(), characterId: v.id('characters') },
  handler: async (ctx, { code, characterId }) => {
    const { userId, character } = await requireCharacterOwner(ctx, characterId);
    const session = await openSessionByCode(ctx, code);
    if (session === null) return fail(MSG_NO_SESSION);
    const { membership } = await requireMember(ctx, session.campaignId);
    if (membership.role === 'master') {
      return fail('Eres el Master de esta campaña: no puedes entrar como jugador.');
    }
    if (character.status !== 'complete') return fail('Termina el personaje antes de jugar con él.');

    const rows = await ctx.db
      .query('sessionPlayers')
      .withIndex('by_session', (q) => q.eq('sessionId', session._id))
      .collect();
    if (rows.some((r) => r.characterId === characterId && r.userId !== userId)) {
      return fail('Otro jugador ya está usando ese personaje.');
    }

    const links = await ctx.db
      .query('campaignCharacters')
      .withIndex('by_character', (q) => q.eq('characterId', characterId))
      .collect();
    if (!links.some((l) => l.campaignId === session.campaignId)) {
      await ctx.db.insert('campaignCharacters', { campaignId: session.campaignId, characterId });
    }

    const now = Date.now();
    const mine = rows.find((r) => r.userId === userId);
    if (mine === undefined) {
      await ctx.db.insert('sessionPlayers', {
        sessionId: session._id,
        userId,
        characterId,
        lastSeen: now,
      });
    } else {
      await ctx.db.patch('sessionPlayers', mine._id, { characterId, lastSeen: now });
    }
    return session._id;
  },
});

/** El jugador sale de la sesión (borra su fila). Sigue siendo miembro de la campaña. */
export const leave = mutation({
  args: { sessionId: v.id('sessions') },
  handler: async (ctx, { sessionId }) => {
    const { userId } = await requireSessionMember(ctx, sessionId);
    const row = await ctx.db
      .query('sessionPlayers')
      .withIndex('by_session_user', (q) => q.eq('sessionId', sessionId).eq('userId', userId))
      .unique();
    if (row !== null) await ctx.db.delete('sessionPlayers', row._id);
  },
});

/** Latido de presencia: jugadores en `sessionPlayers.lastSeen`, el Master en `masterLastSeen`. */
export const heartbeat = mutation({
  args: { sessionId: v.id('sessions') },
  handler: async (ctx, { sessionId }) => {
    const { userId, membership, session } = await requireSessionMember(ctx, sessionId);
    if (session.status !== 'open') return;
    const now = Date.now();
    if (membership.role === 'master') {
      await ctx.db.patch('sessions', sessionId, { masterLastSeen: now });
      return;
    }
    const row = await ctx.db
      .query('sessionPlayers')
      .withIndex('by_session_user', (q) => q.eq('sessionId', sessionId).eq('userId', userId))
      .unique();
    if (row !== null) await ctx.db.patch('sessionPlayers', row._id, { lastSeen: now });
  },
});

/** Lobby: quién está en la sesión. Sin `Date.now()`: el cliente calcula "conectado" con `lastSeen`. */
export const get = query({
  args: { sessionId: v.string() },
  handler: async (ctx, { sessionId: rawId }) => {
    const userId = await requireUser(ctx);
    const sessionId = ctx.db.normalizeId('sessions', rawId);
    const session = sessionId === null ? null : await ctx.db.get('sessions', sessionId);
    if (session === null) return null;
    const campaign = await ctx.db.get('campaigns', session.campaignId);
    if (campaign === null) return null;
    const membership = await ctx.db
      .query('campaignMembers')
      .withIndex('by_campaign_user', (q) => q.eq('campaignId', campaign._id).eq('userId', userId))
      .unique();
    // Quien no es miembro no distingue "no existe" de "no es tuya".
    if (membership === null) return null;
    const isMaster = membership.role === 'master';

    const rows = await ctx.db
      .query('sessionPlayers')
      .withIndex('by_session', (q) => q.eq('sessionId', session._id))
      .collect();
    const players = [];
    for (const row of rows) {
      const c = await ctx.db.get('characters', row.characterId);
      if (c === null) continue;
      players.push({
        userId: row.userId,
        playerName: await displayNameOf(ctx, row.userId),
        characterName: c.name,
        characterId: c._id,
        token: await resolveToken(ctx, c.token),
        lastSeen: row.lastSeen,
        isMe: row.userId === userId,
      });
    }

    return {
      _id: session._id,
      campaignId: campaign._id,
      campaignName: campaign.name,
      role: membership.role,
      status: session.status,
      // El código solo lo muestra el lobby del Master.
      code: isMaster ? session.code : null,
      masterName: await displayNameOf(ctx, campaign.masterId),
      masterLastSeen: session.masterLastSeen ?? null,
      viewerInSession: isMaster || rows.some((r) => r.userId === userId),
      players,
    };
  },
});
