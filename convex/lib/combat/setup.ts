import { v, type ObjectType } from 'convex/values';
import type { Doc, Id } from '../../_generated/dataModel';
import type { MutationCtx } from '../../_generated/server';
import { clearsAtEndOfCombat } from '../../rules/conditions';
import { rollD20 } from '../../rules/dice';
import { PRESENCE_WINDOW_MS } from '../../rules/codes';
import {
  insertionIndex,
  overridesFromOrder,
  withoutInitiative,
  type InitEntry,
} from '../../rules/initiative';
import { firstInOrder } from '../../rules/turns';
import { MSG, fail } from '../access';
import { MAX_COMBATANTS_PER_ENCOUNTER } from '../limits';
import { pcSnapshot, snapshotFor } from '../combatants';
import {
  allActiveConditions,
  combatantsOf,
  loadActor,
  loadCombatant,
  requireActive,
  requireMasterActor,
  requireMasterOrOwner,
} from './access';
import { d20Args, describeD20, resolveD20 } from './d20';
import { rng } from './rng';
import {
  SOURCE_TEXT,
  isSkipped,
  orderOf,
  pub,
  removeCondition,
  toInitEntry,
  turnEntries,
  type Combatant,
} from './state';
import { CombatTx } from './tx';
import { passTurn, startTurn, turnTexts, type TurnLog } from './turns';

const INIT_MIN = -50;
const INIT_MAX = 100;

async function combatantOrFail(ctx: MutationCtx, id: Id<'combatants'>) {
  const c = await ctx.db.get('combatants', id);
  if (c === null) return fail(MSG.combatantNotFound);
  return c;
}

/** Quita el orden manual de todos (tras tirar o cambiar una iniciativa, vuelve a mandar el natural). */
async function clearOverrides(tx: CombatTx, all: readonly Combatant[]) {
  for (const c of all) {
    if (c.sortOverride !== undefined)
      await tx.patch('combatants', c._id, { sortOverride: undefined });
  }
}

/* ------------------------------------------------------------------ */
/* startCombat                                                         */
/* ------------------------------------------------------------------ */

export const startCombatArgs = {
  encounterId: v.id('encounters'),
  // Una sola tirada por monstruo del bestiario (todos los goblins comparten total).
  groupMonsters: v.optional(v.boolean()),
  // Si se indica, entran estos personajes en lugar de los conectados.
  characterIds: v.optional(v.array(v.id('characters'))),
};

export async function startCombatAction(
  ctx: MutationCtx,
  args: ObjectType<typeof startCombatArgs>,
) {
  const actor = await loadActor(ctx, args.encounterId);
  requireMasterActor(actor);
  const { encounter } = actor;
  if (encounter.status !== 'prepared') return fail('Este encuentro ya empezó.');

  const session = await ctx.db
    .query('sessions')
    .withIndex('by_campaign_status', (q) =>
      q.eq('campaignId', encounter.campaignId).eq('status', 'open'),
    )
    .first();
  if (session === null) return fail('Abre una sesión antes de iniciar el combate.');
  const campaignEncounters = await ctx.db
    .query('encounters')
    .withIndex('by_campaign', (q) => q.eq('campaignId', encounter.campaignId))
    .take(500);
  if (campaignEncounters.some((e) => e._id !== encounter._id && e.status === 'active')) {
    return fail('Ya hay un combate en curso en esta campaña.');
  }

  // Personajes que entran: los elegidos, o los conectados (latido de hace menos de 45 s).
  const linked = await ctx.db
    .query('campaignCharacters')
    .withIndex('by_campaign', (q) => q.eq('campaignId', encounter.campaignId))
    .collect();
  let characterIds: Id<'characters'>[];
  if (args.characterIds !== undefined) {
    characterIds = [...new Set(args.characterIds)];
    for (const id of characterIds) {
      if (!linked.some((l) => l.characterId === id)) {
        return fail('Ese personaje no pertenece a la campaña.');
      }
    }
  } else {
    const now = Date.now();
    const rows = await ctx.db
      .query('sessionPlayers')
      .withIndex('by_session', (q) => q.eq('sessionId', session._id))
      .collect();
    characterIds = rows
      .filter((r) => now - r.lastSeen < PRESENCE_WINDOW_MS)
      .map((r) => r.characterId);
  }
  const characters: Doc<'characters'>[] = [];
  for (const id of characterIds) {
    const ch = await ctx.db.get('characters', id);
    if (ch === null) return fail(MSG.characterNotFound);
    if (ch.status !== 'complete') return fail(`${ch.name} aún no está terminado.`);
    characters.push(ch);
  }

  const existing = await combatantsOf(ctx, encounter._id);
  const present = new Set(
    existing.filter((c) => c.characterId !== undefined).map((c) => c.characterId),
  );
  const fresh = characters.filter((ch) => !present.has(ch._id));
  if (existing.length + fresh.length > MAX_COMBATANTS_PER_ENCOUNTER) {
    return fail(`El encuentro no puede pasar de ${MAX_COMBATANTS_PER_ENCOUNTER} combatientes.`);
  }

  const tx = new CombatTx(ctx, encounter, actor.userId);
  // Un PJ ya preparado refresca su copia; los demás entran ahora.
  for (const ch of characters) {
    const snap = pcSnapshot(ch);
    const already = existing.find((c) => c.characterId === ch._id);
    if (already !== undefined) {
      await tx.patch('combatants', already._id, {
        hp: snap.hp,
        hpMax: snap.hpMax,
        hpTemp: snap.hpTemp,
        ac: snap.ac,
        initMod: snap.initMod,
        deathSaves: snap.deathSaves,
        token: snap.token,
      });
      continue;
    }
    await tx.insert('combatants', {
      encounterId: encounter._id,
      kind: 'pc',
      characterId: ch._id,
      name: snap.name,
      initMod: snap.initMod,
      hp: snap.hp,
      hpMax: snap.hpMax,
      hpTemp: snap.hpTemp,
      ac: snap.ac,
      acRevealed: false,
      hidden: false,
      defeated: false,
      deathSaves: snap.deathSaves ?? { successes: 0, failures: 0 },
      token: snap.token,
    });
  }

  // Los monstruos tiran solos.
  const rolled: string[] = [];
  const groupTotals = new Map<string, number>();
  for (const m of existing.filter((c) => c.kind === 'monster')) {
    const key = m.monsterId;
    let total = key === undefined ? undefined : groupTotals.get(key);
    if (total === undefined) {
      total = rollD20(rng, 'normal').kept + m.initMod;
      if (args.groupMonsters === true && key !== undefined) groupTotals.set(key, total);
    }
    await tx.patch('combatants', m._id, { initiative: total });
    rolled.push(`${m.name} ${total}`);
  }

  await tx.patch('encounters', encounter._id, {
    status: 'active',
    round: 0,
    sessionId: session._id,
    currentCombatantId: undefined,
  });
  const eventId = await tx.log({
    type: 'combat_started',
    payload: { characterIds, groupMonsters: args.groupMonsters === true },
    publicText: 'Comienza el combate. Tira tu iniciativa.',
    privateText: `Comienza el combate. Entran ${characters.length} personajes. Iniciativa de los monstruos: ${rolled.join(', ') || 'ninguno'}.`,
  });
  return { eventId };
}

/* ------------------------------------------------------------------ */
/* Iniciativa                                                          */
/* ------------------------------------------------------------------ */

export const rollInitiativeArgs = { combatantId: v.id('combatants'), ...d20Args };

export async function rollInitiativeAction(
  ctx: MutationCtx,
  args: ObjectType<typeof rollInitiativeArgs>,
) {
  const first = await combatantOrFail(ctx, args.combatantId);
  const actor = await loadActor(ctx, first.encounterId);
  requireActive(actor);
  const c = await loadCombatant(ctx, actor, args.combatantId);
  await requireMasterOrOwner(ctx, actor, c);
  if (actor.encounter.round !== 0) {
    return fail('La iniciativa se tira antes de empezar la primera ronda.');
  }
  if (!actor.isMaster && c.initiative !== undefined) return fail('Ya tiraste la iniciativa.');
  if (isSkipped(c)) return fail(`${c.name} no participa en el combate.`);
  const d20 = resolveD20(args);
  const total = d20.kept + c.initMod;
  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  await clearOverrides(tx, await combatantsOf(ctx, c.encounterId));
  await tx.patch('combatants', c._id, { initiative: total });
  const eventId = await tx.log({
    type: 'initiative',
    subjectCombatantId: c._id,
    payload: { combatantId: c._id, source: d20.source, rolls: d20.rolls, kept: d20.kept, total },
    publicText: pub(c, `${c.name} saca ${total} de iniciativa.`),
    privateText: `${c.name} saca ${total} de iniciativa (d20 ${describeD20(d20)} ${c.initMod >= 0 ? '+' : '−'}${Math.abs(c.initMod)}; ${SOURCE_TEXT[d20.source]}).`,
  });
  return { eventId, total, kept: d20.kept };
}

export const setInitiativeArgs = { combatantId: v.id('combatants'), initiative: v.number() };

export async function setInitiativeAction(
  ctx: MutationCtx,
  args: ObjectType<typeof setInitiativeArgs>,
) {
  const first = await combatantOrFail(ctx, args.combatantId);
  const actor = await loadActor(ctx, first.encounterId);
  requireMasterActor(actor);
  requireActive(actor);
  const c = await loadCombatant(ctx, actor, args.combatantId);
  if (
    !Number.isInteger(args.initiative) ||
    args.initiative < INIT_MIN ||
    args.initiative > INIT_MAX
  ) {
    return fail(`La iniciativa debe ser un entero entre ${INIT_MIN} y ${INIT_MAX}.`);
  }
  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  await clearOverrides(tx, await combatantsOf(ctx, c.encounterId));
  await tx.patch('combatants', c._id, { initiative: args.initiative });
  const eventId = await tx.log({
    type: 'initiative_set',
    subjectCombatantId: c._id,
    payload: { combatantId: c._id, initiative: args.initiative },
    publicText: pub(c, `El Master fija la iniciativa de ${c.name} en ${args.initiative}.`),
    privateText: `El Master fija la iniciativa de ${c.name} en ${args.initiative}.`,
  });
  return { eventId };
}

export const beginRoundsArgs = { encounterId: v.id('encounters') };

export async function beginRoundsAction(
  ctx: MutationCtx,
  args: ObjectType<typeof beginRoundsArgs>,
) {
  const actor = await loadActor(ctx, args.encounterId);
  requireMasterActor(actor);
  requireActive(actor);
  if (actor.encounter.round !== 0) return fail('Las rondas ya empezaron.');
  const all = await combatantsOf(ctx, args.encounterId);
  const active = all.filter((c) => !isSkipped(c));
  const missing = withoutInitiative(active.map(toInitEntry)).map((e) => e.doc.name);
  if (missing.length > 0) return fail(`Falta la iniciativa de: ${missing.join(', ')}.`);
  const order = orderOf(all);
  const firstId = firstInOrder(turnEntries(order));
  if (firstId === null) return fail('No hay nadie que pueda actuar.');
  const first = order.find((c) => c._id === firstId)!;

  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  await tx.patch('encounters', args.encounterId, { round: 1, currentCombatantId: first._id });
  const log: TurnLog = { publicParts: [], privateParts: [] };
  await startTurn(tx, all, first, log);
  const texts = turnTexts(first, 1, true, log);
  const eventId = await tx.log({
    type: 'rounds_begin',
    payload: { first: first._id },
    ...texts,
  });
  return { eventId, currentCombatantId: first._id };
}

/* ------------------------------------------------------------------ */
/* reorder                                                             */
/* ------------------------------------------------------------------ */

export const reorderArgs = {
  encounterId: v.id('encounters'),
  order: v.array(v.id('combatants')),
};

export async function reorderAction(ctx: MutationCtx, args: ObjectType<typeof reorderArgs>) {
  const actor = await loadActor(ctx, args.encounterId);
  requireMasterActor(actor);
  requireActive(actor);
  const all = await combatantsOf(ctx, args.encounterId);
  const ids = new Set<string>(args.order);
  if (
    ids.size !== args.order.length ||
    ids.size !== all.length ||
    !all.every((c) => ids.has(c._id))
  ) {
    return fail('El orden debe incluir a todos los combatientes, una sola vez.');
  }
  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  const overrides = overridesFromOrder(args.order);
  for (const c of all) await tx.patch('combatants', c._id, { sortOverride: overrides.get(c._id) });
  const names = args.order.map((id) => all.find((c) => c._id === id)!.name);
  const eventId = await tx.log({
    type: 'reorder',
    payload: { order: args.order },
    publicText: 'El Master reordena la iniciativa.',
    privateText: `El Master reordena la iniciativa: ${names.join(' → ')}.`,
  });
  return { eventId };
}

/* ------------------------------------------------------------------ */
/* addCombatant a mitad de combate (§6.2)                              */
/* ------------------------------------------------------------------ */

export const addCombatantArgs = {
  encounterId: v.id('encounters'),
  kind: v.union(v.literal('pc'), v.literal('monster')),
  characterId: v.optional(v.id('characters')),
  monsterId: v.optional(v.id('monsters')),
  name: v.optional(v.string()),
  hp: v.optional(v.number()),
  ac: v.optional(v.number()),
  hidden: v.optional(v.boolean()),
  // Si el Master ya conoce el total (p. ej. dado físico). Si no, tira la app.
  initiative: v.optional(v.number()),
};

export async function addCombatantAction(
  ctx: MutationCtx,
  args: ObjectType<typeof addCombatantArgs>,
) {
  const actor = await loadActor(ctx, args.encounterId);
  requireMasterActor(actor);
  requireActive(actor);
  const existing = await combatantsOf(ctx, args.encounterId);
  if (existing.length >= MAX_COMBATANTS_PER_ENCOUNTER) {
    return fail(`El encuentro ya tiene el máximo de ${MAX_COMBATANTS_PER_ENCOUNTER} combatientes.`);
  }
  if (args.kind === 'pc' && existing.some((c) => c.characterId === args.characterId)) {
    return fail('Ese personaje ya está en el combate.');
  }
  if (
    args.initiative !== undefined &&
    (!Number.isInteger(args.initiative) || args.initiative < INIT_MIN || args.initiative > INIT_MAX)
  ) {
    return fail(`La iniciativa debe ser un entero entre ${INIT_MIN} y ${INIT_MAX}.`);
  }
  const base = await snapshotFor(ctx, actor.userId, actor.encounter.campaignId, args);
  const hidden = args.kind === 'monster' && args.hidden === true;
  const d20 = args.initiative === undefined ? rollD20(rng, 'normal').kept : undefined;
  const initiative = args.initiative ?? d20! + base.initMod;

  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  const id = await tx.insert('combatants', {
    encounterId: args.encounterId,
    kind: args.kind,
    characterId: args.kind === 'pc' ? args.characterId : undefined,
    monsterId: args.kind === 'monster' ? args.monsterId : undefined,
    name: base.name,
    initiative,
    initMod: base.initMod,
    hp: base.hp,
    hpMax: base.hpMax,
    hpTemp: base.hpTemp,
    ac: base.ac,
    acRevealed: false,
    hidden,
    defeated: false,
    deathSaves: base.deathSaves ?? { successes: 0, failures: 0 },
    token: base.token,
  });
  // Si el Master fijó un orden a mano, el recién llegado entra según su total y se reasigna el orden.
  if (existing.some((c) => c.sortOverride !== undefined)) {
    const created = (await ctx.db.get('combatants', id))!;
    const order: InitEntry[] = orderOf(existing).map(toInitEntry);
    order.splice(insertionIndex(order, toInitEntry(created)), 0, toInitEntry(created));
    const overrides = overridesFromOrder(order.map((e) => e.id));
    for (const e of order)
      await tx.patch('combatants', e.id as Id<'combatants'>, { sortOverride: overrides.get(e.id) });
  }
  const eventId = await tx.log({
    type: 'combatant_added',
    subjectCombatantId: id,
    payload: { combatantId: id, initiative },
    publicText: hidden
      ? undefined
      : `${base.name} se une al combate con ${initiative} de iniciativa.`,
    privateText: `${base.name} se une al combate${hidden ? ' (oculto)' : ''} con ${initiative} de iniciativa.`,
  });
  return { eventId, combatantId: id, initiative };
}

/* ------------------------------------------------------------------ */
/* retireCombatant                                                     */
/* ------------------------------------------------------------------ */

export const retireCombatantArgs = { combatantId: v.id('combatants'), retired: v.boolean() };

export async function retireCombatantAction(
  ctx: MutationCtx,
  args: ObjectType<typeof retireCombatantArgs>,
) {
  const first = await combatantOrFail(ctx, args.combatantId);
  const actor = await loadActor(ctx, first.encounterId);
  requireMasterActor(actor);
  requireActive(actor);
  const c = await loadCombatant(ctx, actor, args.combatantId);
  if ((c.retired === true) === args.retired) return { changed: false as const };
  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  await tx.patch('combatants', c._id, { retired: args.retired ? true : undefined });
  // Si se retira a quien tiene el turno, el turno pasa al siguiente (sin cerrar el suyo).
  const log: TurnLog = { publicParts: [], privateParts: [] };
  let turnText: { publicText: string; privateText: string } | null = null;
  if (args.retired && actor.encounter.currentCombatantId === c._id && actor.encounter.round >= 1) {
    const all = await combatantsOf(ctx, c.encounterId);
    const { next, wrapped } = await passTurn(tx, all, c._id, false, log);
    turnText = turnTexts(next, tx.encounter.round, wrapped, log);
  }
  const verb = args.retired ? 'abandona el combate' : 'vuelve al combate';
  const eventId = await tx.log({
    type: 'combatant_retired',
    subjectCombatantId: c._id,
    payload: { combatantId: c._id, retired: args.retired },
    publicText: pub(c, `${c.name} ${verb}.${turnText ? ` ${turnText.publicText}` : ''}`),
    privateText: `${c.name} ${verb}.${turnText ? ` ${turnText.privateText}` : ''}`,
  });
  return { changed: true as const, eventId };
}

/* ------------------------------------------------------------------ */
/* Ocultar y revelar (§7)                                              */
/* ------------------------------------------------------------------ */

export const setHiddenArgs = { combatantId: v.id('combatants'), hidden: v.boolean() };

export async function setHiddenAction(ctx: MutationCtx, args: ObjectType<typeof setHiddenArgs>) {
  const first = await combatantOrFail(ctx, args.combatantId);
  const actor = await loadActor(ctx, first.encounterId);
  requireMasterActor(actor);
  requireActive(actor);
  const c = await loadCombatant(ctx, actor, args.combatantId);
  if (c.kind !== 'monster') return fail('Solo se pueden ocultar monstruos.');
  if (c.hidden === args.hidden) return { changed: false as const };
  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  await tx.patch('combatants', c._id, { hidden: args.hidden });
  const eventId = await tx.log({
    type: args.hidden ? 'combatant_hidden' : 'combatant_revealed',
    subjectCombatantId: c._id,
    payload: { combatantId: c._id, hidden: args.hidden },
    // Revelar escribe "Aparece X". Ocultar no tiene texto público (§6.10).
    publicText: args.hidden ? undefined : `Aparece ${c.name}.`,
    privateText: args.hidden ? `${c.name} pasa a estar oculto.` : `${c.name} se revela.`,
  });
  return { changed: true as const, eventId };
}

export const setAcRevealedArgs = { combatantId: v.id('combatants'), revealed: v.boolean() };

export async function setAcRevealedAction(
  ctx: MutationCtx,
  args: ObjectType<typeof setAcRevealedArgs>,
) {
  const first = await combatantOrFail(ctx, args.combatantId);
  const actor = await loadActor(ctx, first.encounterId);
  requireMasterActor(actor);
  requireActive(actor);
  const c = await loadCombatant(ctx, actor, args.combatantId);
  if (c.kind !== 'monster') return fail('Solo los monstruos tienen la CA oculta.');
  if (c.acRevealed === args.revealed) return { changed: false as const };
  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  await tx.patch('combatants', c._id, { acRevealed: args.revealed });
  const eventId = await tx.log({
    type: 'ac_reveal',
    subjectCombatantId: c._id,
    payload: { combatantId: c._id, revealed: args.revealed },
    publicText: args.revealed ? pub(c, `Se revela la CA de ${c.name}.`) : undefined,
    privateText: `${args.revealed ? 'Revela' : 'Oculta'} la CA de ${c.name} (${c.ac}).`,
  });
  return { changed: true as const, eventId };
}

/* ------------------------------------------------------------------ */
/* endCombat                                                           */
/* ------------------------------------------------------------------ */

export const endCombatArgs = { encounterId: v.id('encounters') };

export async function endCombatAction(ctx: MutationCtx, args: ObjectType<typeof endCombatArgs>) {
  const actor = await loadActor(ctx, args.encounterId);
  requireMasterActor(actor);
  requireActive(actor);
  const all = await combatantsOf(ctx, args.encounterId);
  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  // Se quitan los estados con duración (rondas, turnos o salvación), las tiradas pendientes y la concentración.
  for (const cond of await allActiveConditions(ctx, all)) {
    if (clearsAtEndOfCombat(cond.duration)) await removeCondition(tx, cond);
  }
  let saved = 0;
  for (const c of all) {
    await tx.patch('combatants', c._id, { pending: undefined, concentration: undefined });
    // El personaje guarda sus PV, PV temporales y salvaciones contra muerte.
    if (c.kind === 'pc' && c.characterId !== undefined) {
      const ch = await ctx.db.get('characters', c.characterId);
      if (ch !== null) {
        await tx.patch('characters', ch._id, {
          hp: c.hp,
          hpTemp: c.hpTemp,
          deathSaves: c.deathSaves,
        });
        saved++;
      }
    }
  }
  await tx.patch('encounters', args.encounterId, {
    status: 'ended',
    currentCombatantId: undefined,
  });
  const eventId = await tx.log({
    type: 'combat_ended',
    payload: { round: actor.encounter.round },
    publicText: 'Termina el combate.',
    privateText: `Termina el combate en la ronda ${actor.encounter.round}. Se guardan los PV de ${saved} personajes.`,
  });
  return { eventId };
}
