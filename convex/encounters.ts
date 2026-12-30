import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import { MSG, fail, requireEncounterMaster, requireMaster } from './lib/access';
import { snapshotFor } from './lib/combatants';
import { addCombatantAction, setAcRevealedAction, setHiddenAction } from './lib/combat/setup';
import { MAX_COMBATANTS_PER_ENCOUNTER } from './lib/limits';
import {
  assertRoomInBestiary,
  combatantNameEn,
  copySrdMonster,
  ownedMonsters,
} from './lib/monster';
import { purgeEncounterData } from './lib/purge';
import { releaseMonsterTokenFile } from './lib/tokenFiles';
import { resolveToken } from './lib/tokens';
import { rollDice } from './rules/dice';
import { nextInstanceNames } from './rules/encounterNames';
import { MONSTER_LIMITS } from './rules/monsters';
import { defaultMonsterToken } from './rules/monsterToken';

/** Máximo de letras del nombre de un encuentro (T07). */
const ENCOUNTER_NAME_MAX = 60;

function parseEncounterName(name: string): string {
  const n = name.trim();
  if (n === '') return fail('El encuentro necesita un nombre.');
  if (n.length > ENCOUNTER_NAME_MAX) {
    return fail(`El nombre del encuentro admite hasta ${ENCOUNTER_NAME_MAX} letras.`);
  }
  return n;
}

function requirePrepared(encounter: { status: string }) {
  if (encounter.status !== 'prepared') return fail('Este encuentro ya no está en preparación.');
}

export const create = mutation({
  args: { campaignId: v.id('campaigns'), name: v.string() },
  handler: async (ctx, { campaignId, name }) => {
    await requireMaster(ctx, campaignId);
    return await ctx.db.insert('encounters', {
      campaignId,
      name: parseEncounterName(name),
      status: 'prepared',
      round: 0,
      version: 0,
    });
  },
});

/**
 * Añade un combatiente (máximo 25 por encuentro, §15). Solo el Master. En preparación no deja
 * rastro en el registro (§7); con el combate activo es `combat.addCombatant` (tira iniciativa).
 */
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
    if (encounter.status !== 'prepared') {
      const added = await addCombatantAction(ctx, args);
      return added.combatantId;
    }
    const current = await ctx.db
      .query('combatants')
      .withIndex('by_encounter', (q) => q.eq('encounterId', args.encounterId))
      .take(MAX_COMBATANTS_PER_ENCOUNTER);
    if (current.length >= MAX_COMBATANTS_PER_ENCOUNTER) {
      return fail(
        `El encuentro ya tiene el máximo de ${MAX_COMBATANTS_PER_ENCOUNTER} combatientes.`,
      );
    }
    const base = await snapshotFor(ctx, userId, encounter.campaignId, args);
    return await ctx.db.insert('combatants', {
      encounterId: args.encounterId,
      kind: args.kind,
      characterId: args.kind === 'pc' ? args.characterId : undefined,
      monsterId: args.kind === 'monster' ? args.monsterId : undefined,
      name: base.name,
      nameEn:
        args.kind === 'monster' ? await combatantNameEn(ctx, args.monsterId, base.name) : undefined,
      initiative: args.initiative,
      initMod: base.initMod,
      hp: base.hp,
      hpMax: base.hpMax,
      hpTemp: base.hpTemp,
      ac: base.ac,
      acRevealed: false,
      hidden: args.kind === 'monster' && args.hidden === true,
      defeated: false,
      deathSaves: base.deathSaves ?? { successes: 0, failures: 0 },
      token: base.token,
    });
  },
});

async function loadCombatantAsMaster(ctx: MutationCtx, combatantId: Id<'combatants'>) {
  const combatant = await ctx.db.get('combatants', combatantId);
  if (combatant === null) return fail(MSG.combatantNotFound);
  const ctxInfo = await requireEncounterMaster(ctx, combatant.encounterId);
  return { combatant, ...ctxInfo };
}

/**
 * Oculta o muestra un monstruo (§7). Solo el Master. En preparación no escribe eventos; con el
 * combate activo es la misma acción que `combat.setHidden` (con su evento y su inverso).
 */
export const setHidden = mutation({
  args: { combatantId: v.id('combatants'), hidden: v.boolean() },
  handler: async (ctx, args) => {
    const { combatant, encounter } = await loadCombatantAsMaster(ctx, args.combatantId);
    if (encounter.status !== 'prepared') {
      await setHiddenAction(ctx, args);
      return;
    }
    if (combatant.kind !== 'monster') return fail('Solo se pueden ocultar monstruos.');
    if (combatant.hidden === args.hidden) return;
    await ctx.db.patch('combatants', args.combatantId, { hidden: args.hidden });
  },
});

/** Revela (o vuelve a ocultar) la CA de un monstruo concreto (§7). Solo el Master. */
export const revealAc = mutation({
  args: { combatantId: v.id('combatants'), revealed: v.boolean() },
  handler: async (ctx, { combatantId, revealed }) => {
    const { combatant, encounter } = await loadCombatantAsMaster(ctx, combatantId);
    if (encounter.status !== 'prepared') {
      await setAcRevealedAction(ctx, { combatantId, revealed });
      return;
    }
    if (combatant.kind !== 'monster') return fail('Solo los monstruos tienen la CA oculta.');
    if (combatant.acRevealed === revealed) return;
    await ctx.db.patch('combatants', combatantId, { acRevealed: revealed });
  },
});

/* ------------------------------------------------------------------ */
/* Preparación de encuentros (T07): solo el Master                     */
/* ------------------------------------------------------------------ */

async function combatantsOf(ctx: MutationCtx | QueryCtx, encounterId: Id<'encounters'>) {
  return await ctx.db
    .query('combatants')
    .withIndex('by_encounter', (q) => q.eq('encounterId', encounterId))
    .take(MAX_COMBATANTS_PER_ENCOUNTER + 1);
}

/** Encuentros de la campaña con sus cuentas. Master de la campaña. */
export const listForCampaign = query({
  args: { campaignId: v.id('campaigns') },
  handler: async (ctx, { campaignId }) => {
    await requireMaster(ctx, campaignId);
    const encounters = await ctx.db
      .query('encounters')
      .withIndex('by_campaign', (q) => q.eq('campaignId', campaignId))
      .take(200);
    return await Promise.all(
      encounters.map(async (e) => {
        const all = await combatantsOf(ctx, e._id);
        const monsters = all.filter((c) => c.kind === 'monster');
        return {
          _id: e._id,
          name: e.name,
          status: e.status,
          monsterCount: monsters.length,
          hiddenCount: monsters.filter((c) => c.hidden).length,
          combatantCount: all.length,
        };
      }),
    );
  },
});

/** Un encuentro para el constructor. `null` si no existe o no eres su Master. */
export const get = query({
  args: { encounterId: v.id('encounters') },
  handler: async (ctx, { encounterId }) => {
    let info;
    try {
      info = await requireEncounterMaster(ctx, encounterId);
    } catch {
      return null;
    }
    const { encounter, campaign } = info;
    const all = (await combatantsOf(ctx, encounterId)).sort(
      (a, b) => a._creationTime - b._creationTime,
    );
    const formulas = new Map<string, string | null>();
    for (const c of all) {
      if (c.monsterId === undefined || formulas.has(c.monsterId)) continue;
      const m = await ctx.db.get('monsters', c.monsterId);
      formulas.set(c.monsterId, m?.hpFormula ?? null);
    }
    const combatants = await Promise.all(
      all.map(async (c) => ({
        _id: c._id,
        kind: c.kind,
        name: c.name,
        nameEn: c.nameEn ?? null,
        hp: c.hpMax,
        ac: c.ac,
        acRevealed: c.acRevealed,
        hidden: c.hidden,
        monsterId: c.monsterId ?? null,
        hpFormula: c.monsterId === undefined ? null : (formulas.get(c.monsterId) ?? null),
        token: (await resolveToken(ctx, c.token)) ?? defaultMonsterToken('', c.name),
      })),
    );
    // T10: "Iniciar combate" necesita saber si hay una sesión abierta (§6.10).
    const open = await ctx.db
      .query('sessions')
      .withIndex('by_campaign_status', (q) =>
        q.eq('campaignId', encounter.campaignId).eq('status', 'open'),
      )
      .first();
    return {
      encounter: {
        _id: encounter._id,
        name: encounter.name,
        status: encounter.status,
        round: encounter.round,
        campaignId: encounter.campaignId,
      },
      campaign: { _id: campaign._id, name: campaign.name },
      openSession: open === null ? null : { _id: open._id },
      max: MAX_COMBATANTS_PER_ENCOUNTER,
      combatants,
    };
  },
});

export const rename = mutation({
  args: { encounterId: v.id('encounters'), name: v.string() },
  handler: async (ctx, { encounterId, name }) => {
    await requireEncounterMaster(ctx, encounterId);
    await ctx.db.patch('encounters', encounterId, { name: parseEncounterName(name) });
  },
});

/** Copia el encuentro con sus instancias (instantáneas, ocultos y CA revelada incluidos). */
export const duplicate = mutation({
  args: { encounterId: v.id('encounters') },
  handler: async (ctx, { encounterId }) => {
    const { encounter } = await requireEncounterMaster(ctx, encounterId);
    const suffix = ' (copia)';
    const copyId = await ctx.db.insert('encounters', {
      campaignId: encounter.campaignId,
      name: encounter.name.slice(0, ENCOUNTER_NAME_MAX - suffix.length) + suffix,
      status: 'prepared',
      round: 0,
      version: 0,
    });
    for (const c of await combatantsOf(ctx, encounterId)) {
      if (c.kind !== 'monster') continue;
      await ctx.db.insert('combatants', {
        encounterId: copyId,
        kind: 'monster',
        monsterId: c.monsterId,
        name: c.name,
        // Se conserva; a los combatientes antiguos se les pone si siguen con su nombre.
        nameEn: c.nameEn ?? (await combatantNameEn(ctx, c.monsterId, c.name)),
        initMod: c.initMod,
        hp: c.hpMax,
        hpMax: c.hpMax,
        hpTemp: 0,
        ac: c.ac,
        acRevealed: c.acRevealed,
        hidden: c.hidden,
        defeated: false,
        deathSaves: { successes: 0, failures: 0 },
        token: c.token,
      });
    }
    return copyId;
  },
});

/** Borra el encuentro con todo lo suyo. Los archivos de token se sueltan si nadie más los usa. */
export const remove = mutation({
  args: { encounterId: v.id('encounters') },
  handler: async (ctx, { encounterId }) => {
    const { encounter } = await requireEncounterMaster(ctx, encounterId);
    const done = await purgeEncounterData(ctx, { left: 4000 }, encounter);
    if (!done) return fail('Este encuentro tiene demasiados datos. Vuelve a intentarlo.');
    await ctx.db.delete('encounters', encounterId);
  },
});

/**
 * Añade `quantity` instancias de un monstruo (del bestiario o del SRD). Un monstruo del SRD
 * que aún no está en el bestiario se importa antes (cuenta para el límite de 200).
 */
export const addMonsters = mutation({
  args: {
    encounterId: v.id('encounters'),
    monsterId: v.id('monsters'),
    quantity: v.number(),
    hidden: v.optional(v.boolean()),
  },
  handler: async (ctx, { encounterId, monsterId, quantity, hidden }) => {
    const { userId, encounter } = await requireEncounterMaster(ctx, encounterId);
    requirePrepared(encounter);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_COMBATANTS_PER_ENCOUNTER) {
      return fail(`La cantidad debe ser un número entre 1 y ${MAX_COMBATANTS_PER_ENCOUNTER}.`);
    }
    const picked = await ctx.db.get('monsters', monsterId);
    if (picked === null || (picked.source === 'custom' && picked.ownerId !== userId)) {
      return fail('Monstruo no encontrado.');
    }
    const current = await combatantsOf(ctx, encounterId);
    const room = MAX_COMBATANTS_PER_ENCOUNTER - current.length;
    if (room <= 0) {
      return fail(
        `El encuentro ya tiene el máximo de ${MAX_COMBATANTS_PER_ENCOUNTER} combatientes.`,
      );
    }
    if (quantity > room) {
      return fail(
        `Solo caben ${room} más: el máximo es ${MAX_COMBATANTS_PER_ENCOUNTER} combatientes.`,
      );
    }

    let monster = picked;
    let imported = false;
    if (picked.source === 'srd') {
      const owned = await ownedMonsters(ctx, userId);
      const copy = owned.find(
        (m) => m.basedOnSrdKey !== undefined && m.basedOnSrdKey === picked.srdKey,
      );
      if (copy !== undefined) {
        monster = copy;
      } else {
        assertRoomInBestiary(owned.length);
        const copyId = await copySrdMonster(ctx, userId, picked);
        const created = await ctx.db.get('monsters', copyId);
        if (created === null) return fail('Monstruo no encontrado.');
        monster = created;
        imported = true;
      }
    }

    const names = nextInstanceNames(
      monster.name,
      current.map((c) => c.name),
      quantity,
    );
    const dex = monster.abilities.dex;
    const initMod = monster.initiative ?? Math.floor((dex - 10) / 2);
    const token = monster.token ?? defaultMonsterToken(monster.type, monster.name);
    const ids: Id<'combatants'>[] = [];
    for (const name of names) {
      const nameEn = await combatantNameEn(ctx, monster._id, name);
      ids.push(
        await ctx.db.insert('combatants', {
          encounterId,
          kind: 'monster',
          monsterId: monster._id,
          name,
          nameEn,
          initMod,
          hp: monster.hp,
          hpMax: monster.hp,
          hpTemp: 0,
          ac: monster.ac,
          acRevealed: false,
          hidden: hidden === true,
          defeated: false,
          deathSaves: { successes: 0, failures: 0 },
          token,
        }),
      );
    }
    return { monsterId: monster._id, imported, combatantIds: ids, names };
  },
});

/** Cambia el nombre o los PV de una instancia preparada (los PV fijan también el máximo). */
export const updateCombatant = mutation({
  args: {
    combatantId: v.id('combatants'),
    name: v.optional(v.string()),
    hp: v.optional(v.number()),
  },
  handler: async (ctx, { combatantId, name, hp }) => {
    const { combatant, encounter } = await loadCombatantAsMaster(ctx, combatantId);
    requirePrepared(encounter);
    if (combatant.kind !== 'monster') return fail('Solo se editan monstruos aquí.');
    const patch: { name?: string; nameEn?: undefined; hp?: number; hpMax?: number } = {};
    if (name !== undefined) {
      const n = name.trim();
      if (n === '') return fail('La instancia necesita un nombre.');
      if (n.length > MONSTER_LIMITS.nameMax) {
        return fail(`El nombre admite hasta ${MONSTER_LIMITS.nameMax} letras.`);
      }
      patch.name = n;
      // Cambiar el nombre borra el inglés: el subtítulo no puede revelar qué es (§9.3).
      if (n !== combatant.name) patch.nameEn = undefined;
    }
    if (hp !== undefined) {
      if (!Number.isInteger(hp) || hp < MONSTER_LIMITS.hpMin || hp > MONSTER_LIMITS.hpMax) {
        return fail(`Los PV deben estar entre ${MONSTER_LIMITS.hpMin} y ${MONSTER_LIMITS.hpMax}.`);
      }
      patch.hp = hp;
      patch.hpMax = hp;
    }
    await ctx.db.patch('combatants', combatantId, patch);
  },
});

/**
 * "Tirar PV": tira la fórmula de PV del monstruo en el servidor, una vez por instancia.
 * Con `monsterId`, todas las instancias de ese monstruo; con `combatantId`, solo esa.
 */
export const rollHp = mutation({
  args: {
    encounterId: v.id('encounters'),
    monsterId: v.optional(v.id('monsters')),
    combatantId: v.optional(v.id('combatants')),
  },
  handler: async (ctx, { encounterId, monsterId, combatantId }) => {
    const { encounter } = await requireEncounterMaster(ctx, encounterId);
    requirePrepared(encounter);
    if ((monsterId === undefined) === (combatantId === undefined)) {
      return fail('Indica un monstruo o una instancia.');
    }
    const all = await combatantsOf(ctx, encounterId);
    const targets = all.filter((c) =>
      combatantId !== undefined ? c._id === combatantId : c.monsterId === monsterId,
    );
    if (targets.length === 0) return fail(MSG.combatantNotFound);
    const rolled: { combatantId: Id<'combatants'>; hp: number }[] = [];
    for (const c of targets) {
      const monster = c.monsterId === undefined ? null : await ctx.db.get('monsters', c.monsterId);
      if (monster?.hpFormula === undefined) {
        return fail('Este monstruo no tiene fórmula de PV para tirar.');
      }
      const total = rollDice(monster.hpFormula);
      if (total === null) return fail('Este monstruo no tiene fórmula de PV para tirar.');
      const hp = Math.min(Math.max(total, MONSTER_LIMITS.hpMin), MONSTER_LIMITS.hpMax);
      await ctx.db.patch('combatants', c._id, { hp, hpMax: hp });
      rolled.push({ combatantId: c._id, hp });
    }
    return rolled;
  },
});

/** Quita una instancia del encuentro preparado. */
export const removeCombatant = mutation({
  args: { combatantId: v.id('combatants') },
  handler: async (ctx, { combatantId }) => {
    const { combatant, encounter } = await loadCombatantAsMaster(ctx, combatantId);
    requirePrepared(encounter);
    await ctx.db.delete('combatants', combatantId);
    if (combatant.kind === 'monster' && combatant.token?.kind === 'upload') {
      await releaseMonsterTokenFile(ctx, combatant.token.storageId, { combatantId });
    }
  },
});
