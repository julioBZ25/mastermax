import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import { mutation, type MutationCtx } from './_generated/server';
import { MSG, fail, requireEncounterMaster, requireMaster } from './lib/access';
import { logEvent } from './lib/events';
import { MAX_COMBATANTS_PER_ENCOUNTER } from './lib/limits';

export const create = mutation({
  args: { campaignId: v.id('campaigns'), name: v.string() },
  handler: async (ctx, { campaignId, name }) => {
    await requireMaster(ctx, campaignId);
    if (name.trim() === '') return fail('El encuentro necesita un nombre.');
    return await ctx.db.insert('encounters', {
      campaignId,
      name: name.trim(),
      status: 'prepared',
      round: 0,
      version: 0,
    });
  },
});

/** Añade un combatiente (máximo 25 por encuentro, §15). Solo el Master. */
export const addCombatant = mutation({
  args: {
    encounterId: v.id('encounters'),
    kind: v.union(v.literal('pc'), v.literal('monster')),
    characterId: v.optional(v.id('characters')),
    monsterId: v.optional(v.id('monsters')),
    // Para monstruos sin ficha de bestiario.
    name: v.optional(v.string()),
    hp: v.optional(v.number()),
    ac: v.optional(v.number()),
    initiative: v.optional(v.number()),
    hidden: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { userId, encounter } = await requireEncounterMaster(ctx, args.encounterId);
    const current = await ctx.db
      .query('combatants')
      .withIndex('by_encounter', (q) => q.eq('encounterId', args.encounterId))
      .take(MAX_COMBATANTS_PER_ENCOUNTER);
    if (current.length >= MAX_COMBATANTS_PER_ENCOUNTER) {
      return fail(
        `El encuentro ya tiene el máximo de ${MAX_COMBATANTS_PER_ENCOUNTER} combatientes.`,
      );
    }

    let base: {
      name: string;
      hp: number;
      hpMax: number;
      hpTemp: number;
      ac: number;
      initMod: number;
      token?: (typeof current)[number]['token'];
    };
    if (args.kind === 'pc') {
      if (args.characterId === undefined) return fail('Falta el personaje.');
      const linked = await ctx.db
        .query('campaignCharacters')
        .withIndex('by_campaign', (q) => q.eq('campaignId', encounter.campaignId))
        .collect();
      if (!linked.some((l) => l.characterId === args.characterId)) {
        return fail('Ese personaje no pertenece a la campaña.');
      }
      const character = await ctx.db.get('characters', args.characterId);
      if (character === null) return fail(MSG.characterNotFound);
      base = {
        name: character.name,
        hp: character.hp,
        hpMax: character.hpMax,
        hpTemp: character.hpTemp,
        ac: character.ac,
        initMod: character.initMod,
        token: character.token,
      };
    } else if (args.monsterId !== undefined) {
      const monster = await ctx.db.get('monsters', args.monsterId);
      if (monster === null || (monster.source === 'custom' && monster.ownerId !== userId)) {
        return fail('Monstruo no encontrado.');
      }
      base = {
        name: args.name?.trim() || monster.name,
        hp: monster.hp,
        hpMax: monster.hp,
        hpTemp: 0,
        ac: monster.ac,
        initMod: 0,
        token: monster.token,
      };
    } else {
      if (!args.name?.trim() || args.hp === undefined || args.ac === undefined) {
        return fail('Faltan el nombre, los PV o la CA del monstruo.');
      }
      if (args.hp < 1) return fail('Los PV deben ser al menos 1.');
      base = {
        name: args.name.trim(),
        hp: args.hp,
        hpMax: args.hp,
        hpTemp: 0,
        ac: args.ac,
        initMod: 0,
      };
    }

    const hidden = args.kind === 'monster' && args.hidden === true;
    const combatantId = await ctx.db.insert('combatants', {
      encounterId: args.encounterId,
      kind: args.kind,
      characterId: args.kind === 'pc' ? args.characterId : undefined,
      monsterId: args.kind === 'monster' ? args.monsterId : undefined,
      name: base.name,
      initiative: args.initiative ?? 0,
      initMod: base.initMod,
      hp: base.hp,
      hpMax: base.hpMax,
      hpTemp: base.hpTemp,
      ac: base.ac,
      acRevealed: false,
      hidden,
      defeated: false,
      deathSaves: { successes: 0, failures: 0 },
      token: base.token,
    });
    await logEvent(ctx, encounter, userId, {
      type: 'combatant_added',
      subjectCombatantId: combatantId,
      payload: { combatantId },
      publicText: hidden ? undefined : `${base.name} se une al combate.`,
      privateText: `${base.name} se une al combate${hidden ? ' (oculto)' : ''}.`,
      inverse: { op: 'remove_combatant', combatantId },
    });
    return combatantId;
  },
});

async function loadCombatantAsMaster(ctx: MutationCtx, combatantId: Id<'combatants'>) {
  const combatant = await ctx.db.get('combatants', combatantId);
  if (combatant === null) return fail(MSG.combatantNotFound);
  const ctxInfo = await requireEncounterMaster(ctx, combatant.encounterId);
  return { combatant, ...ctxInfo };
}

/** Oculta o muestra un monstruo (§7). Solo el Master. */
export const setHidden = mutation({
  args: { combatantId: v.id('combatants'), hidden: v.boolean() },
  handler: async (ctx, { combatantId, hidden }) => {
    const { combatant, userId, encounter } = await loadCombatantAsMaster(ctx, combatantId);
    if (combatant.kind !== 'monster') return fail('Solo se pueden ocultar monstruos.');
    if (combatant.hidden === hidden) return;
    await ctx.db.patch('combatants', combatantId, { hidden });
    await logEvent(ctx, encounter, userId, {
      type: hidden ? 'combatant_hidden' : 'combatant_revealed',
      subjectCombatantId: combatantId,
      payload: { combatantId, hidden },
      publicText: hidden ? undefined : `${combatant.name} aparece.`,
      privateText: hidden
        ? `${combatant.name} pasa a estar oculto.`
        : `${combatant.name} se revela.`,
      inverse: { op: 'set_hidden', combatantId, hidden: combatant.hidden },
    });
  },
});

/** Revela (o vuelve a ocultar) la CA de un monstruo concreto (§7). Solo el Master. */
export const revealAc = mutation({
  args: { combatantId: v.id('combatants'), revealed: v.boolean() },
  handler: async (ctx, { combatantId, revealed }) => {
    const { combatant, userId, encounter } = await loadCombatantAsMaster(ctx, combatantId);
    if (combatant.kind !== 'monster') return fail('Solo los monstruos tienen la CA oculta.');
    if (combatant.acRevealed === revealed) return;
    await ctx.db.patch('combatants', combatantId, { acRevealed: revealed });
    await logEvent(ctx, encounter, userId, {
      type: 'ac_reveal',
      subjectCombatantId: combatantId,
      payload: { combatantId, revealed },
      publicText:
        revealed && !combatant.hidden ? `Se revela la CA de ${combatant.name}.` : undefined,
      privateText: `${revealed ? 'Revela' : 'Oculta'} la CA de ${combatant.name} (${combatant.ac}).`,
      inverse: { op: 'reveal_ac', combatantId, revealed: combatant.acRevealed },
    });
  },
});
