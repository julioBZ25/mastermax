import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import { mutation, query } from './_generated/server';
import {
  fail,
  requireCharacterOwner,
  requireMaster,
  requireMember,
  requireUser,
} from './lib/access';
import { MAX_PLAYERS_PER_CAMPAIGN } from './lib/limits';

export const create = mutation({
  args: { name: v.string() },
  handler: async (ctx, { name }) => {
    const userId = await requireUser(ctx);
    const trimmed = name.trim();
    if (trimmed === '') return fail('La campaña necesita un nombre.');
    const campaignId = await ctx.db.insert('campaigns', {
      masterId: userId,
      name: trimmed,
      showMonsterAc: false,
    });
    await ctx.db.insert('campaignMembers', { campaignId, userId, role: 'master' });
    return campaignId;
  },
});

/** El Master añade a un jugador a su campaña (máximo 6, §15). */
export const addPlayer = mutation({
  args: { campaignId: v.id('campaigns'), userId: v.id('users') },
  handler: async (ctx, { campaignId, userId }) => {
    await requireMaster(ctx, campaignId);
    const user = await ctx.db.get('users', userId);
    if (user === null) return fail('Usuario no encontrado.');
    const members = await ctx.db
      .query('campaignMembers')
      .withIndex('by_campaign', (q) => q.eq('campaignId', campaignId))
      .collect();
    if (members.some((m) => m.userId === userId)) return fail('Ese usuario ya está en la campaña.');
    const players = members.filter((m) => m.role === 'player').length;
    if (players >= MAX_PLAYERS_PER_CAMPAIGN) {
      return fail(`La campaña ya tiene el máximo de ${MAX_PLAYERS_PER_CAMPAIGN} jugadores.`);
    }
    return await ctx.db.insert('campaignMembers', { campaignId, userId, role: 'player' });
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

/** El dueño de un personaje lo lleva a una campaña de la que es miembro. */
export const linkCharacter = mutation({
  args: { campaignId: v.id('campaigns'), characterId: v.id('characters') },
  handler: async (ctx, { campaignId, characterId }) => {
    await requireCharacterOwner(ctx, characterId);
    await requireMember(ctx, campaignId);
    const existing = await ctx.db
      .query('campaignCharacters')
      .withIndex('by_campaign', (q) => q.eq('campaignId', campaignId))
      .collect();
    if (existing.some((c) => c.characterId === characterId))
      return existing.find((c) => c.characterId === characterId)!._id;
    return await ctx.db.insert('campaignCharacters', { campaignId, characterId });
  },
});

/** Datos de campaña para sus miembros, construidos campo a campo. */
export const get = query({
  args: { campaignId: v.id('campaigns') },
  handler: async (ctx, { campaignId }) => {
    const { campaign, membership } = await requireMember(ctx, campaignId);
    return {
      _id: campaign._id,
      name: campaign.name,
      role: membership.role,
      showMonsterAc: campaign.showMonsterAc,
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
    const result: { _id: Id<'campaigns'>; name: string; role: 'master' | 'player' }[] = [];
    for (const m of memberships) {
      const campaign = await ctx.db.get('campaigns', m.campaignId);
      if (campaign !== null) result.push({ _id: campaign._id, name: campaign.name, role: m.role });
    }
    return result;
  },
});
