import { v, type ObjectType } from 'convex/values';
import type { Doc, Id } from '../../_generated/dataModel';
import type { MutationCtx } from '../../_generated/server';
import { EXHAUSTION_KEY, clearsAtEndOfCombat } from '../../rules/conditions';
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
import { closeRestsForCombat } from '../rests';
import { combatantNameEn } from '../monster';
import {
  activeConditions,
  allActiveConditions,
  combatantsOf,
  loadActor,
  loadCombatant,
  requireActive,
  requireMasterActor,
  requireMasterOrOwner,
} from './access';
import { openEffectOf } from './areaAccess';
import { d20Args, describeD20, resolveD20 } from './d20';
import { rng } from './rng';
import {
  isSkipped,
  orderOf,
  pub,
  removeCondition,
  toInitEntry,
  turnEntries,
  type Combatant,
} from './state';
import { SOURCE_BI, bi, joinBi, nameOf, type Bi } from './text';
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

/** §6.13: el Cansancio guardado en la hoja entra como estado sin duración, sin duplicarlo. */
async function enterExhaustion(
  tx: CombatTx,
  combatantId: Id<'combatants'>,
  level: number | undefined,
) {
  if (level === undefined || level < 1) return;
  const existing = (await activeConditions(tx.ctx, combatantId)).find(
    (c) => c.conditionKey === EXHAUSTION_KEY,
  );
  if (existing !== undefined) {
    await tx.patch('combatantConditions', existing._id, { level, duration: { kind: 'none' } });
    return;
  }
  await tx.insert('combatantConditions', {
    combatantId,
    conditionKey: EXHAUSTION_KEY,
    level,
    duration: { kind: 'none' },
  });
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

  // También los PJ preparados que no se eligieron: combaten con el Cansancio de su hoja.
  for (const c of await combatantsOf(ctx, encounter._id)) {
    if (c.kind !== 'pc' || c.characterId === undefined) continue;
    const ch = await ctx.db.get('characters', c.characterId);
    await enterExhaustion(tx, c._id, ch?.exhaustion);
  }
  // §6.13: empezar un combate interrumpe el descanso. No forma parte del inverso.
  await closeRestsForCombat(ctx, encounter.campaignId, session._id);

  // Los monstruos tiran solos.
  const rolled: Bi[] = [];
  const groupTotals = new Map<string, number>();
  for (const m of existing.filter((c) => c.kind === 'monster')) {
    const key = m.monsterId;
    let total = key === undefined ? undefined : groupTotals.get(key);
    if (total === undefined) {
      total = rollD20(rng, 'normal').kept + m.initMod;
      if (args.groupMonsters === true && key !== undefined) groupTotals.set(key, total);
    }
    await tx.patch('combatants', m._id, { initiative: total });
    const who = nameOf(m);
    rolled.push(bi(`${who.es} ${total}`, `${who.en} ${total}`));
  }

  await tx.patch('encounters', encounter._id, {
    status: 'active',
    round: 0,
    sessionId: session._id,
    currentCombatantId: undefined,
  });
  const list = joinBi(rolled, ', ');
  const joined = characters.length;
  const eventId = await tx.log({
    type: 'combat_started',
    payload: { characterIds, groupMonsters: args.groupMonsters === true },
    publicText: bi(
      'Comienza el combate. Tira tu iniciativa.',
      'Combat begins. Roll your Initiative.',
    ),
    privateText: bi(
      `Comienza el combate. Entran ${joined} personajes. Iniciativa de los monstruos: ${list.es || 'ninguno'}.`,
      `Combat begins. ${joined} ${joined === 1 ? 'character joins' : 'characters join'}. Monster Initiative: ${list.en || 'none'}.`,
    ),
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
  const who = nameOf(c);
  const text = bi(
    `${who.es} saca ${total} de iniciativa`,
    `${who.en} rolls ${total} for Initiative`,
  );
  const die = describeD20(d20);
  const mod = `${c.initMod >= 0 ? '+' : '−'}${Math.abs(c.initMod)}`;
  const origin = SOURCE_BI[d20.source];
  const eventId = await tx.log({
    type: 'initiative',
    subjectCombatantId: c._id,
    payload: { combatantId: c._id, source: d20.source, rolls: d20.rolls, kept: d20.kept, total },
    publicText: pub(c, bi(`${text.es}.`, `${text.en}.`)),
    privateText: bi(
      `${text.es} (d20 ${die.es} ${mod}; ${origin.es}).`,
      `${text.en} (d20 ${die.en} ${mod}; ${origin.en}).`,
    ),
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
  const who = nameOf(c);
  const text = bi(
    `El Master fija la iniciativa de ${who.es} en ${args.initiative}.`,
    `The Master sets ${who.en}'s Initiative to ${args.initiative}.`,
  );
  const eventId = await tx.log({
    type: 'initiative_set',
    subjectCombatantId: c._id,
    payload: { combatantId: c._id, initiative: args.initiative },
    publicText: pub(c, text),
    privateText: text,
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
  const names = joinBi(
    args.order.map((id) => nameOf(all.find((c) => c._id === id)!)),
    ' → ',
  );
  const eventId = await tx.log({
    type: 'reorder',
    payload: { order: args.order },
    publicText: bi('El Master reordena la iniciativa.', 'The Master reorders the Initiative.'),
    privateText: bi(
      `El Master reordena la iniciativa: ${names.es}.`,
      `The Master reorders the Initiative: ${names.en}.`,
    ),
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
  const nameEn =
    args.kind === 'monster' ? await combatantNameEn(ctx, args.monsterId, base.name) : undefined;

  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  const id = await tx.insert('combatants', {
    encounterId: args.encounterId,
    kind: args.kind,
    characterId: args.kind === 'pc' ? args.characterId : undefined,
    monsterId: args.kind === 'monster' ? args.monsterId : undefined,
    name: base.name,
    nameEn,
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
  if (args.kind === 'pc' && args.characterId !== undefined) {
    const ch = await ctx.db.get('characters', args.characterId);
    await enterExhaustion(tx, id, ch?.exhaustion);
  }
  // Si el Master fijó un orden a mano, el recién llegado entra según su total y se reasigna el orden.
  if (existing.some((c) => c.sortOverride !== undefined)) {
    const created = (await ctx.db.get('combatants', id))!;
    const order: InitEntry[] = orderOf(existing).map(toInitEntry);
    order.splice(insertionIndex(order, toInitEntry(created)), 0, toInitEntry(created));
    const overrides = overridesFromOrder(order.map((e) => e.id));
    for (const e of order)
      await tx.patch('combatants', e.id as Id<'combatants'>, { sortOverride: overrides.get(e.id) });
  }
  const who = nameOf({ name: base.name, nameEn });
  const eventId = await tx.log({
    type: 'combatant_added',
    subjectCombatantId: id,
    payload: { combatantId: id, initiative },
    publicText: hidden
      ? undefined
      : bi(
          `${who.es} se une al combate con ${initiative} de iniciativa.`,
          `${who.en} joins the combat with ${initiative} Initiative.`,
        ),
    privateText: bi(
      `${who.es} se une al combate${hidden ? ' (oculto)' : ''} con ${initiative} de iniciativa.`,
      `${who.en} joins the combat${hidden ? ' (hidden)' : ''} with ${initiative} Initiative.`,
    ),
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
  let turnText: { publicText: Bi; privateText: Bi } | null = null;
  if (args.retired && actor.encounter.currentCombatantId === c._id && actor.encounter.round >= 1) {
    const all = await combatantsOf(ctx, c.encounterId);
    const { next, wrapped } = await passTurn(tx, all, c._id, false, log);
    turnText = turnTexts(next, tx.encounter.round, wrapped, log);
  }
  const who = nameOf(c);
  const text = args.retired
    ? bi(`${who.es} abandona el combate.`, `${who.en} leaves the combat.`)
    : bi(`${who.es} vuelve al combate.`, `${who.en} returns to the combat.`);
  const eventId = await tx.log({
    type: 'combatant_retired',
    subjectCombatantId: c._id,
    payload: { combatantId: c._id, retired: args.retired },
    publicText: pub(c, turnText ? joinBi([text, turnText.publicText], ' ') : text),
    privateText: turnText ? joinBi([text, turnText.privateText], ' ') : text,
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
  const who = nameOf(c);
  const eventId = await tx.log({
    type: args.hidden ? 'combatant_hidden' : 'combatant_revealed',
    subjectCombatantId: c._id,
    payload: { combatantId: c._id, hidden: args.hidden },
    // Revelar escribe "Aparece X". Ocultar no tiene texto público (§6.10).
    publicText: args.hidden ? undefined : bi(`Aparece ${who.es}.`, `${who.en} appears.`),
    privateText: args.hidden
      ? bi(`${who.es} pasa a estar oculto.`, `${who.en} is now hidden.`)
      : bi(`${who.es} se revela.`, `${who.en} is revealed.`),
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
  const who = nameOf(c);
  const eventId = await tx.log({
    type: 'ac_reveal',
    subjectCombatantId: c._id,
    payload: { combatantId: c._id, revealed: args.revealed },
    publicText: args.revealed
      ? pub(c, bi(`Se revela la CA de ${who.es}.`, `${who.en}'s AC is revealed.`))
      : undefined,
    privateText: bi(
      `${args.revealed ? 'Revela' : 'Oculta'} la CA de ${who.es} (${c.ac}).`,
      `${args.revealed ? 'Reveals' : 'Hides'} ${who.en}'s AC (${c.ac}).`,
    ),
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
  const conditions = await allActiveConditions(ctx, all);
  for (const cond of conditions) {
    if (clearsAtEndOfCombat(cond.duration)) await removeCondition(tx, cond);
  }
  let saved = 0;
  for (const c of all) {
    await tx.patch('combatants', c._id, { pending: undefined, concentration: undefined });
    // El personaje guarda sus PV, PV temporales y salvaciones contra muerte.
    if (c.kind === 'pc' && c.characterId !== undefined) {
      const ch = await ctx.db.get('characters', c.characterId);
      if (ch !== null) {
        const exhaustion = conditions.find(
          (x) =>
            x.combatantId === c._id &&
            x.conditionKey === EXHAUSTION_KEY &&
            !clearsAtEndOfCombat(x.duration),
        );
        await tx.patch('characters', ch._id, {
          hp: c.hp,
          hpTemp: c.hpTemp,
          // §6.13: "muerto" se reconoce por los tres fallos, también tras una muerte instantánea.
          deathSaves: c.dead === true ? { ...c.deathSaves, failures: 3 } : c.deathSaves,
          exhaustion: exhaustion === undefined ? 0 : (exhaustion.level ?? 1),
        });
        saved++;
      }
    }
  }
  // §6.12: terminar el combate cancela el efecto abierto.
  const openEffect = await openEffectOf(ctx, args.encounterId);
  if (openEffect !== null) await tx.patch('areaEffects', openEffect._id, { status: 'cancelled' });
  await tx.patch('encounters', args.encounterId, {
    status: 'ended',
    currentCombatantId: undefined,
  });
  const eventId = await tx.log({
    type: 'combat_ended',
    payload: { round: actor.encounter.round },
    publicText: bi('Termina el combate.', 'Combat ends.'),
    privateText: bi(
      `Termina el combate en la ronda ${actor.encounter.round}. Se guardan los PV de ${saved} personajes.`,
      `Combat ends in round ${actor.encounter.round}. HP saved for ${saved} ${saved === 1 ? 'character' : 'characters'}.`,
    ),
  });
  return { eventId };
}
