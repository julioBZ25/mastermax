import { mutation, query, type QueryCtx } from './_generated/server';
import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import { requireEncounterMaster, requireEncounterMember, requireUser } from './lib/access';
import { resolveToken } from './lib/tokens';
import { normalizeDamage } from './rules/sheet';
import { activeConditions, lastUndoable } from './lib/combat/access';
import {
  applyAreaAction,
  areaArgs,
  cancelAreaAction,
  createAreaAction,
  createAreaArgs,
  rollAreaSaveAction,
  rollAreaSaveArgs,
  setAreaSaveAction,
  setAreaSaveArgs,
} from './lib/combat/area';
import { openAreaView } from './lib/combat/areaView';
import { parseSaveAction, type SaveAction } from './rules/area';
import { englishMonsterText } from './catalog';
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
import { changeCounterAction, changeCounterArgs } from './lib/combat/counters';
import { setReactionAction, setReactionArgs } from './lib/combat/reaction';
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
import {
  castSpellAction,
  castSpellArgs,
  setSlotUsedAction,
  setSlotUsedArgs,
} from './lib/combat/spells';
import { orderOf, turnEntries } from './lib/combat/state';
import { nextTurnAction, nextTurnArgs } from './lib/combat/turns';
import { nextInOrder } from './rules/turns';
import { conditionBi, spellNameEn } from './lib/combat/text';
import { CONDITION_SUMMARIES } from './rules/conditions';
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
export const setReaction = mutation({ args: setReactionArgs, handler: setReactionAction });
export const setSlotUsed = mutation({ args: setSlotUsedArgs, handler: setSlotUsedAction });
// Usos de rasgos (§6.14).
export const changeCounter = mutation({ args: changeCounterArgs, handler: changeCounterAction });
export const resolvePending = mutation({ args: resolvePendingArgs, handler: resolvePendingAction });
export const undo = mutation({ args: undoArgs, handler: undoAction });
// Efectos de área y conjuros de salvación (§6.12).
export const createArea = mutation({ args: createAreaArgs, handler: createAreaAction });
export const rollAreaSave = mutation({ args: rollAreaSaveArgs, handler: rollAreaSaveAction });
export const setAreaSave = mutation({ args: setAreaSaveArgs, handler: setAreaSaveAction });
export const applyArea = mutation({ args: areaArgs, handler: applyAreaAction });
export const cancelArea = mutation({ args: areaArgs, handler: cancelAreaAction });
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
const PLAYER_LOG_SCAN = 2000;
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
  const out = [];
  for (const c of conditions) {
    const d = c.duration;
    const duration =
      d.kind === 'rounds'
        ? { kind: d.kind, rounds: d.n }
        : d.kind === 'untilSave'
          ? { kind: d.kind, ability: d.ability, dc: d.dc }
          : { kind: d.kind };
    out.push({
      conditionKey: c.conditionKey,
      custom:
        c.custom === undefined
          ? undefined
          : { name: c.custom.name, description: c.custom.description, color: c.custom.color },
      level: c.level,
      duration,
      // Descripción corta para la tarjeta del jugador (T11). Los estados son públicos (§7).
      description:
        c.custom !== undefined
          ? c.custom.description
          : (CONDITION_SUMMARIES[c.conditionKey] ?? null),
    });
  }
  return out;
}

/** Lo pendiente de MI personaje (nunca el de otro). */
async function publicPending(ctx: QueryCtx, combatant: Doc<'combatants'>) {
  const out = [];
  for (const p of combatant.pending ?? []) {
    if (p.kind === 'concentration') {
      const spellEn = p.spell === undefined ? null : await spellNameEn(ctx, combatant, p.spell);
      out.push({ kind: p.kind, dc: p.dc, spell: p.spell, spellEn });
    } else if (p.kind === 'death') out.push({ kind: p.kind });
    else {
      const cond = await ctx.db.get('combatantConditions', p.conditionId);
      const name = cond === null ? null : conditionBi(cond.conditionKey, cond.custom);
      out.push({
        kind: p.kind,
        conditionId: p.conditionId,
        ability: p.ability,
        dc: p.dc,
        name: name?.es ?? 'Estado',
        nameEn: name?.en ?? 'Condition',
      });
    }
  }
  return out;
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

type SaveActionView = SaveAction & { name: string; nameEn: string | null };

async function saveActionsOf(ctx: QueryCtx, m: Doc<'monsters'>): Promise<SaveActionView[]> {
  const found = m.actions.flatMap((a, index) => {
    const parsed = parseSaveAction(a.description);
    return parsed === null ? [] : [{ index, name: a.name, parsed }];
  });
  if (found.length === 0) return [];
  const en = await englishMonsterText(ctx, m);
  return found.map(({ index, name, parsed }) => ({
    name,
    nameEn: en?.actions[index]?.name ?? null,
    ...parsed,
  }));
}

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
    // Reacciones de la ficha del monstruo (§6.11). El inglés lo pide la pantalla, como en los ataques.
    reactions: [] as { name: string; text: string }[],
    // Acciones con salvación que la app entiende (§6.12).
    saveActions: [] as SaveActionView[],
    // Usos de rasgos de un PJ (§6.14) y sus clases, para nombrarlos.
    counters: [] as NonNullable<Doc<'characters'>['counters']>,
    classes: [] as Doc<'characters'>['classes'],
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
      reactions: (m.reactions ?? []).map((r) => ({ name: r.name, text: r.description })),
      saveActions: await saveActionsOf(ctx, m),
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
      counters: ch.counters ?? [],
      classes: ch.classes,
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
    const { userId, encounter, campaign } = await requireEncounterMaster(ctx, encounterId);
    const combatants = await ctx.db
      .query('combatants')
      .withIndex('by_encounter', (q) => q.eq('encounterId', encounterId))
      .collect();
    const full = await Promise.all(
      orderOf(combatants).map(async (c) => ({
        ...c,
        nameEn: c.nameEn ?? null,
        reactionUsed: c.reactionUsed === true,
        concentrationEn:
          c.concentration === undefined ? null : await spellNameEn(ctx, c, c.concentration),
        conditions: await activeConditions(ctx, c._id),
        ...(await masterExtras(ctx, c)),
      })),
    );
    const last = await lastUndoable(ctx, encounterId);
    return {
      encounter,
      campaign: { _id: campaign._id, name: campaign.name, showMonsterAc: campaign.showMonsterAc },
      combatants: full,
      area: await openAreaView(ctx, encounterId, { isMaster: true, userId }),
      lastUndoable:
        last === null
          ? null
          : {
              eventId: last._id,
              type: last.type,
              text: last.privateText,
              textEn: last.privateTextEn ?? null,
            },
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

    const mineIds = new Set<string>();
    const combatants = [];
    for (const c of all) {
      if (c.hidden) continue;
      const conditions = await publicConditions(ctx, c);
      const common = {
        _id: c._id,
        name: c.name,
        nameEn: c.nameEn ?? null,
        defeated: c.defeated,
        retired: c.retired === true,
        token: publicToken(c.token),
        // Imagen ya resuelta (URL del archivo subido), para pintar el retrato (T11).
        portrait: await resolveToken(ctx, c.token),
        conditions,
        ...(c.initiative === undefined ? {} : { initiative: c.initiative }),
      };
      if (c.kind === 'pc') {
        const character =
          c.characterId === undefined ? null : await ctx.db.get('characters', c.characterId);
        const isMine = character !== null && character.ownerId === userId;
        if (isMine) mineIds.add(c._id);
        combatants.push({
          ...common,
          kind: 'pc' as const,
          characterId: c.characterId,
          isMine,
          hp: c.hp,
          hpMax: c.hpMax,
          hpTemp: c.hpTemp,
          ac: c.ac,
          initMod: c.initMod,
          deathSaves: { successes: c.deathSaves.successes, failures: c.deathSaves.failures },
          stable: c.stable === true,
          dead: c.dead === true,
          // Solo la de los PJ: la de los monstruos es cosa del Master (§6.11).
          reactionUsed: c.reactionUsed === true,
          concentration: c.concentration,
          concentrationEn:
            c.concentration === undefined ? null : await spellNameEn(ctx, c, c.concentration),
          ...(isMine ? { pending: await publicPending(ctx, c) } : {}),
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

    // ¿Le toca a un PJ mío justo después? Se calcula con el orden completo (un monstruo oculto
    // entre medias cuenta) y solo se entrega el booleano.
    const next =
      encounter.status === 'active' && current !== undefined
        ? nextInOrder(turnEntries(all), current._id)
        : null;
    const nextIsMine = next !== null && next.id !== current?._id && mineIds.has(next.id);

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
        nextIsMine,
      },
      combatants,
      area: await openAreaView(ctx, encounterId, { isMaster: false, userId }),
      // ¿Puede este jugador deshacer? Solo su último evento, si nadie actuó después (§2).
      canUndo: last !== null && last.actorUserId === userId,
    };
  },
});

/**
 * El combate en curso de una sesión, para que el celular del jugador pase solo del lobby al
 * combate (T11). Solo para miembros de la campaña; los encuentros preparados no cuentan (§7).
 */
export const activeForSession = query({
  args: { sessionId: v.string() },
  handler: async (ctx, { sessionId: rawId }) => {
    const userId = await requireUser(ctx);
    const sessionId = ctx.db.normalizeId('sessions', rawId);
    const session = sessionId === null ? null : await ctx.db.get('sessions', sessionId);
    if (session === null) return null;
    const membership = await ctx.db
      .query('campaignMembers')
      .withIndex('by_campaign_user', (q) =>
        q.eq('campaignId', session.campaignId).eq('userId', userId),
      )
      .unique();
    if (membership === null) return null;
    const encounters = await ctx.db
      .query('encounters')
      .withIndex('by_session', (q) => q.eq('sessionId', session._id))
      .collect();
    const active = encounters.find((e) => e.status === 'active');
    return active === undefined ? null : { encounterId: active._id, name: active.name };
  },
});

/**
 * Registro público: `publicText` y `publicTextEn`, sin eventos de combatientes ocultos. A quien
 * es `ownerUserId` se le añaden sus sucesos propios (§6.14), con la misma forma de entrada.
 */
export const playerLog = query({
  args: { encounterId: v.id('encounters') },
  handler: async (ctx, { encounterId }) => {
    const { encounter, userId } = await requireEncounterMember(ctx, encounterId);
    if (encounter.status === 'prepared') return [];
    const events = ctx.db
      .query('events')
      .withIndex('by_encounter', (q) => q.eq('encounterId', encounterId))
      .order('desc');
    const hiddenCache = new Map<string, boolean>();
    const entries: { version: number; text: string; textEn: string | null; at: number }[] = [];
    // Se recorre del más nuevo al más viejo hasta reunir N entradas VISIBLES: filtrar después
    // de un `take` dejaría pocas si hay muchos eventos privados, ocultos o deshechos.
    let scanned = 0;
    const isHidden = async (id: Id<'combatants'>) => {
      let hidden = hiddenCache.get(id);
      if (hidden === undefined) {
        const subject = await ctx.db.get('combatants', id);
        // Si el combatiente ya no existe, por prudencia no se muestra.
        hidden = subject === null || subject.hidden;
        hiddenCache.set(id, hidden);
      }
      return hidden;
    };
    for await (const e of events) {
      if (entries.length >= PLAYER_LOG_LIMIT || ++scanned > PLAYER_LOG_SCAN) break;
      const shown =
        e.publicText !== undefined
          ? { text: e.publicText, textEn: e.publicTextEn ?? null }
          : e.ownerUserId === userId && e.ownerText !== undefined
            ? { text: e.ownerText, textEn: e.ownerTextEn ?? null }
            : null;
      if (shown === null || e.undoneBy !== undefined) continue;
      // Un texto que nombra a varios (§6.12) deja de verse si alguno está oculto.
      const named = (e.payload as { named?: Id<'combatants'>[] }).named ?? [];
      let anyHidden = false;
      for (const id of named) anyHidden ||= await isHidden(id);
      if (anyHidden) continue;
      if (e.subjectCombatantId !== undefined && (await isHidden(e.subjectCombatantId))) continue;
      entries.push({
        version: e.version,
        ...shown,
        at: e._creationTime,
      });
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
      textEn: e.privateTextEn ?? null,
      undone: e.undoneBy !== undefined,
      at: e._creationTime,
    }));
  },
});
