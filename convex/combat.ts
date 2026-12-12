import { mutation, query, type QueryCtx } from './_generated/server';
import { v } from 'convex/values';
import type { Doc } from './_generated/dataModel';
import { requireEncounterMaster, requireEncounterMember } from './lib/access';
import { resolveToken } from './lib/tokens';
import { normalizeDamage } from './rules/sheet';
import { activeConditions, lastUndoable } from './lib/combat/access';
import {
  addConditionAction,
  addConditionArgs,
  removeConditionAction,
  removeConditionArgs,
} from './lib/combat/conditions';
import {
  applyDamageAction,
  applyDamageArgs,
  healAction,
  healArgs,
  setDeathSavesAction,
  setDeathSavesArgs,
  setHpAction,
  setHpArgs,
  setTempHpAction,
  setTempHpArgs,
} from './lib/combat/damage';
import { endConcentrationAction, endConcentrationArgs } from './lib/combat/concentration';
import { resolvePendingAction, resolvePendingArgs, rollAction, rollArgs } from './lib/combat/rolls';
import {
  addCombatantAction,
  addCombatantArgs,
  beginRoundsAction,
  beginRoundsArgs,
  endCombatAction,
  endCombatArgs,
  reorderAction,
  reorderArgs,
  retireCombatantAction,
  retireCombatantArgs,
  rollInitiativeAction,
  rollInitiativeArgs,
  setAcRevealedAction,
  setAcRevealedArgs,
  setHiddenAction,
  setHiddenArgs,
  setInitiativeAction,
  setInitiativeArgs,
  startCombatAction,
  startCombatArgs,
} from './lib/combat/setup';
import { castSpellAction, castSpellArgs } from './lib/combat/spells';
import { orderOf } from './lib/combat/state';
import { nextTurnAction, nextTurnArgs } from './lib/combat/turns';
import { undoAction, undoArgs } from './lib/combat/undo';

/**
 * Combate (ESPECIFICACION §6, §7, §10.3). Cada mutation comprueba quién llama, aplica las
 * reglas puras de `convex/rules/`, escribe los cambios y UN evento (con su inverso) y sube
 * `encounter.version`, todo en la misma transacción. La lógica vive en `lib/combat/`.
 *
 * Las vistas para jugadores se construyen CAMPO A CAMPO: nunca se devuelve ni se expande
 * (`...doc`) un documento crudo de la base de datos.
 */

/* ------------------------------------------------------------------ */
/* Acciones de juego                                                   */
/* ------------------------------------------------------------------ */

export const startCombat = mutation({ args: startCombatArgs, handler: startCombatAction });
export const rollInitiative = mutation({ args: rollInitiativeArgs, handler: rollInitiativeAction });
export const setInitiative = mutation({ args: setInitiativeArgs, handler: setInitiativeAction });
export const beginRounds = mutation({ args: beginRoundsArgs, handler: beginRoundsAction });
export const nextTurn = mutation({ args: nextTurnArgs, handler: nextTurnAction });
export const roll = mutation({ args: rollArgs, handler: rollAction });
export const applyDamage = mutation({ args: applyDamageArgs, handler: applyDamageAction });
export const heal = mutation({ args: healArgs, handler: healAction });
export const setTempHp = mutation({ args: setTempHpArgs, handler: setTempHpAction });
export const addCondition = mutation({ args: addConditionArgs, handler: addConditionAction });
export const removeCondition = mutation({
  args: removeConditionArgs,
  handler: removeConditionAction,
});
export const endConcentration = mutation({
  args: endConcentrationArgs,
  handler: endConcentrationAction,
});
export const castSpell = mutation({ args: castSpellArgs, handler: castSpellAction });
export const resolvePending = mutation({ args: resolvePendingArgs, handler: resolvePendingAction });
export const undo = mutation({ args: undoArgs, handler: undoAction });
export const endCombat = mutation({ args: endCombatArgs, handler: endCombatAction });

// Ajustes manuales del Master (§6.10).
export const setHp = mutation({ args: setHpArgs, handler: setHpAction });
export const setDeathSaves = mutation({ args: setDeathSavesArgs, handler: setDeathSavesAction });
export const reorder = mutation({ args: reorderArgs, handler: reorderAction });
export const addCombatant = mutation({ args: addCombatantArgs, handler: addCombatantAction });
export const retireCombatant = mutation({
  args: retireCombatantArgs,
  handler: retireCombatantAction,
});
export const setHidden = mutation({ args: setHiddenArgs, handler: setHiddenAction });
export const setAcRevealed = mutation({ args: setAcRevealedArgs, handler: setAcRevealedAction });

/* ------------------------------------------------------------------ */
/* Vistas                                                              */
/* ------------------------------------------------------------------ */

const PLAYER_LOG_LIMIT = 200;
const MASTER_LOG_LIMIT = 300;

type HpBand = 'ileso' | 'herido' | 'ensangrentado' | 'derrotado';

/** Estado cualitativo de un monstruo (§7). Con la barra cuantizada a 4 niveles. */
export function monsterHpBand(hp: number, hpMax: number, defeated: boolean) {
  let band: HpBand;
  if (defeated || hp <= 0) band = 'derrotado';
  else if (hp >= hpMax) band = 'ileso';
  else if (hp * 2 > hpMax) band = 'herido';
  else band = 'ensangrentado';
  const barPct = { ileso: 100, herido: 75, ensangrentado: 25, derrotado: 0 }[band];
  return { band, barPct };
}

function publicToken(token: Doc<'combatants'>['token']) {
  if (token === undefined) return undefined;
  if (token.kind === 'pool') return { kind: 'pool' as const, key: token.key, color: token.color };
  return { kind: 'upload' as const, storageId: token.storageId };
}

/**
 * Estados de un combatiente visible para jugadores. La duración no lleva ids de otros
 * combatientes (podrían ser ocultos): solo el tipo, las rondas que quedan y la salvación.
 */
async function publicConditions(ctx: QueryCtx, combatant: Doc<'combatants'>) {
  const conditions = await activeConditions(ctx, combatant._id);
  return conditions.map((c) => {
    const d = c.duration;
    const duration =
      d.kind === 'rounds'
        ? { kind: d.kind, rounds: d.n }
        : d.kind === 'untilSave'
          ? { kind: d.kind, ability: d.ability, dc: d.dc }
          : { kind: d.kind };
    return {
      conditionKey: c.conditionKey,
      custom:
        c.custom === undefined
          ? undefined
          : { name: c.custom.name, description: c.custom.description, color: c.custom.color },
      level: c.level,
      duration,
    };
  });
}

/** Lo pendiente de MI personaje (nunca el de otro). */
function publicPending(pending: Doc<'combatants'>['pending']) {
  return (pending ?? []).map((p) => {
    if (p.kind === 'concentration') return { kind: p.kind, dc: p.dc, spell: p.spell };
    if (p.kind === 'death') return { kind: p.kind };
    return { kind: p.kind, conditionId: p.conditionId, ability: p.ability, dc: p.dc };
  });
}

/** Ataque listo para la botonera del Master (T10): del monstruo o de la hoja del PJ. */
type AttackView = {
  name: string;
  bonus: number;
  damage: string | null;
  damageType: string | null;
  note: string | null;
};

const attackOf = (a: {
  name: string;
  bonus?: number;
  damage?: string;
  damageType?: string;
  note?: string;
}): AttackView | null =>
  a.bonus === undefined
    ? null
    : {
        name: a.name,
        bonus: a.bonus,
        damage: a.damage === undefined ? null : normalizeDamage(a.damage),
        damageType: a.damageType ?? null,
        note: a.note ?? null,
      };

/**
 * Datos de ficha que la pantalla del Master necesita de cada combatiente (T10): subtítulo,
 * ataques, rasgos de daño y token resuelto. Solo para el Master: aquí sí hay datos ocultos.
 */
async function masterExtras(ctx: QueryCtx, c: Doc<'combatants'>) {
  const base = {
    tokenView: await resolveToken(ctx, c.token),
    sub: c.kind === 'pc' ? 'Personaje' : 'Monstruo',
    attacks: [] as AttackView[],
    traits: { resist: [] as string[], vuln: [] as string[], immune: [] as string[] },
  };
  if (c.kind === 'monster' && c.monsterId !== undefined) {
    const m = await ctx.db.get('monsters', c.monsterId);
    if (m === null) return base;
    return {
      ...base,
      tokenView: base.tokenView ?? (await resolveToken(ctx, m.token)),
      sub: `${m.type} · VD ${m.cr}`,
      attacks: m.actions.map(attackOf).filter((a): a is AttackView => a !== null),
      traits: { resist: m.resist, vuln: m.vuln, immune: m.immune },
    };
  }
  if (c.kind === 'pc' && c.characterId !== undefined) {
    const ch = await ctx.db.get('characters', c.characterId);
    if (ch === null) return base;
    const attacks = await ctx.db
      .query('characterAttacks')
      .withIndex('by_character', (q) => q.eq('characterId', ch._id))
      .collect();
    const klass = ch.classes.map((k) => `${k.name} ${k.level}`).join(' / ');
    return {
      ...base,
      sub:
        [ch.species, klass].filter((x) => x !== undefined && x !== '').join(' · ') || 'Personaje',
      attacks: attacks
        .sort((a, b) => a.sort - b.sort)
        .map(attackOf)
        .filter((a): a is AttackView => a !== null),
    };
  }
  return base;
}

/** Vista completa del Master. */
export const masterView = query({
  args: { encounterId: v.id('encounters') },
  handler: async (ctx, { encounterId }) => {
    const { encounter, campaign } = await requireEncounterMaster(ctx, encounterId);
    const combatants = await ctx.db
      .query('combatants')
      .withIndex('by_encounter', (q) => q.eq('encounterId', encounterId))
      .collect();
    const full = await Promise.all(
      orderOf(combatants).map(async (c) => ({
        ...c,
        conditions: await activeConditions(ctx, c._id),
        ...(await masterExtras(ctx, c)),
      })),
    );
    const last = await lastUndoable(ctx, encounterId);
    return {
      encounter,
      campaign: { _id: campaign._id, name: campaign.name, showMonsterAc: campaign.showMonsterAc },
      combatants: full,
      lastUndoable:
        last === null ? null : { eventId: last._id, type: last.type, text: last.privateText },
    };
  },
});

/** Vista del jugador: sin ocultos, sin PV exactos de monstruos, CA solo si se permite. */
export const playerView = query({
  args: { encounterId: v.id('encounters') },
  handler: async (ctx, { encounterId }) => {
    const { encounter, campaign, userId } = await requireEncounterMember(ctx, encounterId);
    // Un encuentro en preparación es cosa del Master: para los jugadores "no hay combate" (§7).
    if (encounter.status === 'prepared') return null;
    const all = orderOf(
      await ctx.db
        .query('combatants')
        .withIndex('by_encounter', (q) => q.eq('encounterId', encounterId))
        .collect(),
    );

    const current = all.find((c) => c._id === encounter.currentCombatantId);
    // El turno de un monstruo oculto se muestra como "Turno de los enemigos" (§7).
    const enemyTurn = current !== undefined && current.hidden;

    const combatants = [];
    for (const c of all) {
      if (c.hidden) continue;
      const conditions = await publicConditions(ctx, c);
      const common = {
        _id: c._id,
        name: c.name,
        defeated: c.defeated,
        retired: c.retired === true,
        token: publicToken(c.token),
        conditions,
        ...(c.initiative === undefined ? {} : { initiative: c.initiative }),
      };
      if (c.kind === 'pc') {
        const character =
          c.characterId === undefined ? null : await ctx.db.get('characters', c.characterId);
        const isMine = character !== null && character.ownerId === userId;
        combatants.push({
          ...common,
          kind: 'pc' as const,
          characterId: c.characterId,
          isMine,
          hp: c.hp,
          hpMax: c.hpMax,
          hpTemp: c.hpTemp,
          ac: c.ac,
          deathSaves: { successes: c.deathSaves.successes, failures: c.deathSaves.failures },
          stable: c.stable === true,
          dead: c.dead === true,
          concentration: c.concentration,
          ...(isMine ? { pending: publicPending(c.pending) } : {}),
        });
        continue;
      }
      const { band, barPct } = monsterHpBand(c.hp, c.hpMax, c.defeated);
      const base = {
        ...common,
        kind: 'monster' as const,
        hpStatus: band,
        hpBarPct: barPct,
      };
      // La clave `ac` solo existe si el ajuste de campaña o la revelación individual lo permiten.
      combatants.push(campaign.showMonsterAc || c.acRevealed ? { ...base, ac: c.ac } : base);
    }

    const last = encounter.status === 'active' ? await lastUndoable(ctx, encounterId) : null;
    return {
      encounter: {
        _id: encounter._id,
        name: encounter.name,
        status: encounter.status,
        round: encounter.round,
        version: encounter.version,
        currentCombatantId: current !== undefined && !current.hidden ? current._id : null,
        enemyTurn,
      },
      combatants,
      // ¿Puede este jugador deshacer? Solo su último evento, si nadie actuó después (§2).
      canUndo: last !== null && last.actorUserId === userId,
    };
  },
});

/** Registro público: solo `publicText`, sin eventos de combatientes ocultos. */
export const playerLog = query({
  args: { encounterId: v.id('encounters') },
  handler: async (ctx, { encounterId }) => {
    const { encounter } = await requireEncounterMember(ctx, encounterId);
    if (encounter.status === 'prepared') return [];
    const events = await ctx.db
      .query('events')
      .withIndex('by_encounter', (q) => q.eq('encounterId', encounterId))
      .order('desc')
      .take(PLAYER_LOG_LIMIT);

    const hiddenCache = new Map<string, boolean>();
    const entries: { version: number; text: string; at: number }[] = [];
    for (const e of events) {
      if (e.publicText === undefined || e.undoneBy !== undefined) continue;
      if (e.subjectCombatantId !== undefined) {
        let hidden = hiddenCache.get(e.subjectCombatantId);
        if (hidden === undefined) {
          const subject = await ctx.db.get('combatants', e.subjectCombatantId);
          // Si el combatiente ya no existe, por prudencia no se muestra.
          hidden = subject === null || subject.hidden;
          hiddenCache.set(e.subjectCombatantId, hidden);
        }
        if (hidden) continue;
      }
      entries.push({ version: e.version, text: e.publicText, at: e._creationTime });
    }
    return entries;
  },
});

/** Registro completo del Master (texto privado, con lo deshecho marcado). */
export const masterLog = query({
  args: { encounterId: v.id('encounters') },
  handler: async (ctx, { encounterId }) => {
    await requireEncounterMaster(ctx, encounterId);
    const events = await ctx.db
      .query('events')
      .withIndex('by_encounter', (q) => q.eq('encounterId', encounterId))
      .order('desc')
      .take(MASTER_LOG_LIMIT);
    return events.map((e) => ({
      eventId: e._id,
      version: e.version,
      type: e.type,
      round: e.round ?? null,
      text: e.privateText,
      undone: e.undoneBy !== undefined,
      at: e._creationTime,
    }));
  },
});
