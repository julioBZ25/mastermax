import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import { fail, requireMaster, requireUser } from './lib/access';
import { rng } from './lib/combat/rng';
import { lastFinishedRestOf, lockRests, openRestOf } from './lib/rests';
import { resolveToken } from './lib/tokens';
import { sameValue } from './rules/inverse';
import { rollDie } from './rules/random';
import {
  canRest,
  canSpendDie,
  canStabilize,
  capPact,
  conModifier,
  countersUntouched,
  restoreCounters,
  dieFaces,
  diceLeft,
  healingPerDie,
  isDead,
  longRestResult,
  projectedHp,
  restChanges,
  shortRestResult,
  warlockKind,
  type RestState,
} from './rules/rest';

/**
 * Descansos (ESPECIFICACION §6.13). Los anuncia el Master fuera de combate, cada jugador
 * resuelve lo suyo y las hojas solo cambian al terminar. La vista del jugador se arma campo
 * a campo: de los demás, solo nombre y si están listos (§7).
 */
type Rest = Doc<'rests'>;
type Participant = Rest['participants'][number];

const MSG = {
  noSession: 'Esa sesión no existe o ya terminó.',
  noRest: 'Ese descanso ya no está abierto.',
  combat: 'No se puede descansar con un combate en curso.',
  notYours: 'Solo puedes descansar con tu personaje.',
  ready: 'Ya dijiste que estás listo. Toca «Cambiar» para seguir.',
} as const;

async function requireSessionMaster(ctx: MutationCtx, sessionId: Id<'sessions'>) {
  await requireUser(ctx);
  const session = await ctx.db.get('sessions', sessionId);
  if (session === null) return fail(MSG.noSession);
  await requireMaster(ctx, session.campaignId);
  return session;
}

async function combatActive(ctx: QueryCtx, campaignId: Id<'campaigns'>) {
  const encounters = await ctx.db
    .query('encounters')
    .withIndex('by_campaign', (q) => q.eq('campaignId', campaignId))
    .take(500);
  return encounters.some((e) => e.status === 'active');
}

async function playersOf(ctx: QueryCtx, sessionId: Id<'sessions'>) {
  return await ctx.db
    .query('sessionPlayers')
    .withIndex('by_session', (q) => q.eq('sessionId', sessionId))
    .collect();
}

async function linkedIds(ctx: QueryCtx, campaignId: Id<'campaigns'>) {
  const links = await ctx.db
    .query('campaignCharacters')
    .withIndex('by_campaign', (q) => q.eq('campaignId', campaignId))
    .collect();
  return new Set<Id<'characters'>>(links.map((l) => l.characterId));
}

/** El personaje, si sigue existiendo y en la campaña. */
async function characterIn(
  ctx: QueryCtx,
  linked: ReadonlySet<Id<'characters'>>,
  characterId: Id<'characters'>,
) {
  return linked.has(characterId) ? await ctx.db.get('characters', characterId) : null;
}

const stateOf = (c: Doc<'characters'>): RestState => ({
  hp: c.hp,
  hpTemp: c.hpTemp,
  hitDice: c.hitDice,
  slots: c.slots,
  ...(c.exhaustion === undefined ? {} : { exhaustion: c.exhaustion }),
  ...(c.counters?.length ? { counters: c.counters } : {}),
});

/** El resto de la hoja: `sameValue` ignora los campos `undefined`. */
const withoutCounters = (s: RestState): RestState => ({ ...s, counters: undefined });

/** El descanso abierto y MI fila en él. El Master no tiene fila: no gasta por nadie. */
async function myOpenRest(ctx: MutationCtx, restId: Id<'rests'>) {
  const userId = await requireUser(ctx);
  const rest = await ctx.db.get('rests', restId);
  if (rest === null) return fail(MSG.noRest);
  const mine = rest.participants.find((p) => p.userId === userId);
  if (mine === undefined) return fail(MSG.notYours);
  if (rest.status !== 'open') return fail(MSG.noRest);
  const session = await ctx.db.get('sessions', rest.sessionId);
  if (session === null) return fail(MSG.noSession);
  const character = await characterIn(
    ctx,
    await linkedIds(ctx, session.campaignId),
    mine.characterId,
  );
  if (character === null || character.ownerId !== userId) return fail(MSG.notYours);
  return { rest, mine, character };
}

async function saveParticipant(ctx: MutationCtx, rest: Rest, next: Participant) {
  await ctx.db.patch('rests', rest._id, {
    participants: rest.participants.map((p) => (p.characterId === next.characterId ? next : p)),
  });
}

export const start = mutation({
  args: {
    sessionId: v.id('sessions'),
    kind: v.union(v.literal('short'), v.literal('long')),
    characterIds: v.array(v.id('characters')),
  },
  handler: async (ctx, { sessionId, kind, characterIds }) => {
    const session = await requireSessionMaster(ctx, sessionId);
    if (session.status !== 'open') return fail(MSG.noSession);
    if (await combatActive(ctx, session.campaignId)) return fail(MSG.combat);
    if ((await openRestOf(ctx, sessionId)) !== null) return fail('Ya hay un descanso abierto.');
    const ids = [...new Set(characterIds)];
    if (ids.length === 0) return fail('Marca al menos un personaje.');
    const rows = await playersOf(ctx, sessionId);
    const linked = await linkedIds(ctx, session.campaignId);
    const participants: Participant[] = [];
    for (const id of ids) {
      const row = rows.find((r) => r.characterId === id);
      const character = row === undefined ? null : await characterIn(ctx, linked, id);
      if (row === undefined || character === null) {
        return fail('Ese personaje no está en la sesión.');
      }
      if (isDead(character.deathSaves)) return fail(`${character.name} ha muerto: no descansa.`);
      if (!canRest(character)) return fail(`${character.name} está a 0 PV: no puede descansar.`);
      participants.push({ characterId: id, userId: row.userId, ready: false, dice: [] });
    }
    await lockRests(ctx, session.campaignId);
    return await ctx.db.insert('rests', {
      sessionId,
      kind,
      status: 'open',
      participants,
      startedAt: Date.now(),
      undone: false,
    });
  },
});

export const spendDie = mutation({
  args: {
    restId: v.id('rests'),
    die: v.union(v.literal('d6'), v.literal('d8'), v.literal('d10'), v.literal('d12')),
    source: v.union(v.literal('app'), v.literal('physical')),
    physical: v.optional(v.number()),
  },
  handler: async (ctx, { restId, die, source, physical }) => {
    const { rest, mine, character } = await myOpenRest(ctx, restId);
    if (rest.kind !== 'short') return fail('En un descanso largo no se tiran dados.');
    if (mine.ready) return fail(MSG.ready);
    if (!canRest(character)) return fail('A 0 PV no puedes descansar.');
    if (diceLeft(character.hitDice, mine.dice, die) === 0) {
      return fail(`No te quedan dados de golpe ${die}.`);
    }
    if (!canSpendDie(character, mine.dice, die)) return fail('Ya llegas a tus PV máximos.');
    const faces = dieFaces(die);
    let roll: number;
    if (source === 'physical') {
      if (
        physical === undefined ||
        !Number.isInteger(physical) ||
        physical < 1 ||
        physical > faces
      ) {
        return fail(`El ${die} debe dar un valor entre 1 y ${faces}.`);
      }
      roll = physical;
    } else {
      roll = rollDie(rng, faces);
    }
    const healed = healingPerDie(roll, conModifier(character.abilities));
    await saveParticipant(ctx, rest, {
      ...mine,
      dice: [...mine.dice, { die, roll, healed, source }],
    });
    return { roll, healed };
  },
});

/** Brujo multiclase: cuántos espacios recupera de cada nivel, hasta los gastados. */
export const setPactSlots = mutation({
  args: { restId: v.id('rests'), slots: v.record(v.string(), v.number()) },
  handler: async (ctx, { restId, slots }) => {
    const { rest, mine, character } = await myOpenRest(ctx, restId);
    if (rest.kind !== 'short' || warlockKind(character.classes) !== 'multi') {
      return fail('Aquí no hay espacios que elegir.');
    }
    if (mine.ready) return fail(MSG.ready);
    for (const [level, n] of Object.entries(slots)) {
      if (!Number.isInteger(n) || n < 0 || n > (character.slots[level]?.used ?? 0)) {
        return fail('No puedes recuperar más espacios de los que gastaste.');
      }
    }
    await saveParticipant(ctx, rest, { ...mine, pact: capPact(slots, character.slots) });
  },
});

export const setReady = mutation({
  args: { restId: v.id('rests'), ready: v.boolean() },
  handler: async (ctx, { restId, ready }) => {
    const { rest, mine } = await myOpenRest(ctx, restId);
    await saveParticipant(ctx, rest, { ...mine, ready });
  },
});

async function requireRestMaster(ctx: MutationCtx, restId: Id<'rests'>) {
  await requireUser(ctx);
  const rest = await ctx.db.get('rests', restId);
  if (rest === null) return fail(MSG.noRest);
  const session = await requireSessionMaster(ctx, rest.sessionId);
  return { rest, session };
}

/** "Terminar descanso": recalcula sobre la hoja de ahora y guarda el antes y el después. */
export const finish = mutation({
  args: { restId: v.id('rests') },
  handler: async (ctx, { restId }) => {
    const { rest, session } = await requireRestMaster(ctx, restId);
    if (rest.status === 'finished') return;
    if (rest.status !== 'open') return fail(MSG.noRest);
    if (await combatActive(ctx, session.campaignId)) return fail(MSG.combat);
    const linked = await linkedIds(ctx, session.campaignId);
    const participants: Participant[] = [];
    for (const p of rest.participants) {
      const c = await characterIn(ctx, linked, p.characterId);
      // Borrado o fuera de la campaña desde que empezó: se salta.
      if (c === null) continue;
      if (!canRest(c)) {
        participants.push({ ...p, skipped: true });
        continue;
      }
      const before = stateOf(c);
      const after =
        rest.kind === 'long'
          ? longRestResult(before, c.hpMax)
          : shortRestResult(before, {
              hpMax: c.hpMax,
              classes: c.classes,
              spent: p.dice,
              pact: p.pact,
            });
      await ctx.db.patch('characters', c._id, after);
      participants.push({ ...p, before, after, hpMax: c.hpMax });
    }
    await ctx.db.patch('rests', restId, {
      status: 'finished',
      participants,
      endedAt: Date.now(),
    });
  },
});

/** El Master lo interrumpe: nadie recupera ni gasta nada. */
export const interrupt = mutation({
  args: { restId: v.id('rests') },
  handler: async (ctx, { restId }) => {
    const { rest } = await requireRestMaster(ctx, restId);
    if (rest.status === 'cancelled') return;
    if (rest.status !== 'open') return fail(MSG.noRest);
    await ctx.db.patch('rests', restId, { status: 'cancelled', endedAt: Date.now() });
  },
});

/** Deshace el último descanso terminado. Quien cambió su hoja después no se toca. */
export const undoLast = mutation({
  args: { sessionId: v.id('sessions') },
  handler: async (ctx, { sessionId }) => {
    const session = await requireSessionMaster(ctx, sessionId);
    const rest = await lastFinishedRestOf(ctx, sessionId);
    if (
      rest === null ||
      rest.undone ||
      rest.locked === true ||
      (await combatActive(ctx, session.campaignId))
    ) {
      return fail('No hay ningún descanso que se pueda deshacer.');
    }
    const linked = await linkedIds(ctx, session.campaignId);
    const skipped: string[] = [];
    for (const p of rest.participants) {
      if (p.before === undefined || p.after === undefined) continue;
      if (sameValue(p.before, p.after)) continue;
      const c = await characterIn(ctx, linked, p.characterId);
      if (c === null) continue;
      // Los contadores se comparan y devuelven aparte: solo los que el descanso cambió (§6.14).
      const current = c.counters ?? [];
      if (
        !sameValue(withoutCounters(stateOf(c)), withoutCounters(p.after)) ||
        !countersUntouched(current, p.before, p.after)
      ) {
        skipped.push(c.name);
        continue;
      }
      const before = withoutCounters(p.before);
      await ctx.db.patch('characters', c._id, {
        ...before,
        counters:
          p.before.counters === undefined
            ? c.counters
            : restoreCounters(current, p.before, p.after),
        exhaustion: before.exhaustion,
      });
    }
    await ctx.db.patch('rests', rest._id, { undone: true });
    return { skipped };
  },
});

/** "Dejar con 1 PV" (criatura estable): lo único que se aplica al momento. */
export const stabilize = mutation({
  args: { sessionId: v.id('sessions'), characterId: v.id('characters') },
  handler: async (ctx, { sessionId, characterId }) => {
    const session = await requireSessionMaster(ctx, sessionId);
    if (session.status !== 'open') return fail(MSG.noSession);
    if (await combatActive(ctx, session.campaignId)) return fail(MSG.combat);
    const rows = await playersOf(ctx, sessionId);
    const c = rows.some((r) => r.characterId === characterId)
      ? await characterIn(ctx, await linkedIds(ctx, session.campaignId), characterId)
      : null;
    if (c === null) return fail('Ese personaje no está en la sesión.');
    if (!canStabilize(c)) return fail('Solo se puede con un personaje vivo a 0 PV.');
    await ctx.db.patch('characters', characterId, {
      hp: 1,
      deathSaves: { successes: 0, failures: 0 },
    });
  },
});

/* ------------------------------------------------------------------ */
/* Lectura                                                             */
/* ------------------------------------------------------------------ */

/** La fila completa de un participante: solo para su dueño y para el Master. */
async function participantView(
  ctx: QueryCtx,
  kind: Rest['kind'],
  p: Participant,
  c: Doc<'characters'>,
) {
  const state = stateOf(c);
  const conMod = conModifier(c.abilities);
  const warlock = warlockKind(c.classes);
  return {
    characterId: c._id,
    name: c.name,
    token: await resolveToken(ctx, c.token),
    ready: p.ready,
    hp: c.hp,
    hpMax: c.hpMax,
    projected: kind === 'long' ? c.hpMax : projectedHp(c.hp, c.hpMax, p.dice),
    conMod,
    dice: Object.entries(c.hitDice)
      .sort(([a], [b]) => dieFaces(a) - dieFaces(b))
      .map(([die, pool]) => ({
        die,
        total: pool.total,
        left: diceLeft(c.hitDice, p.dice, die),
        canSpend: canSpendDie(c, p.dice, die),
      })),
    spent: p.dice.map((d) => ({ die: d.die, roll: d.roll, healed: d.healed, source: d.source })),
    warlock,
    pactSlots:
      warlock === 'multi'
        ? Object.entries(c.slots)
            .filter(([, s]) => s.used > 0)
            .sort(([a], [b]) => Number(a) - Number(b))
            .map(([level, s]) => ({
              level: Number(level),
              used: s.used,
              chosen: Math.min(p.pact?.[level] ?? 0, s.used),
            }))
        : [],
    // Descanso largo: lo que va a recuperar. En el corto, solo los usos de rasgos (§6.14).
    preview:
      kind === 'long'
        ? restChanges(state, longRestResult(state, c.hpMax), c.classes)
        : restChanges(
            state,
            shortRestResult(state, { hpMax: c.hpMax, classes: c.classes, spent: [] }),
            c.classes,
          ).filter((change) => change.kind === 'counter'),
  };
}

function resultView(p: Participant, c: Doc<'characters'>) {
  const done = p.before !== undefined && p.after !== undefined;
  return {
    name: c.name,
    skipped: p.skipped === true,
    atMax: done && p.after!.hp >= (p.hpMax ?? c.hpMax),
    changes: done ? restChanges(p.before!, p.after!, c.classes) : [],
  };
}

export const current = query({
  args: { sessionId: v.id('sessions') },
  handler: async (ctx, { sessionId }) => {
    const userId = await requireUser(ctx);
    const session = await ctx.db.get('sessions', sessionId);
    if (session === null) return null;
    const membership = await ctx.db
      .query('campaignMembers')
      .withIndex('by_campaign_user', (q) =>
        q.eq('campaignId', session.campaignId).eq('userId', userId),
      )
      .unique();
    if (membership === null) return null;
    const isMaster = membership.role === 'master';
    const linked = await linkedIds(ctx, session.campaignId);

    const open = session.status === 'open' ? await openRestOf(ctx, sessionId) : null;
    const last = await lastFinishedRestOf(ctx, sessionId);
    // Un descanso deshecho, o anterior a un combate, no enseña resultado.
    const shown = last !== null && !last.undone && last.locked !== true ? last : null;

    const results = async (rest: Rest, only?: Id<'users'>) => {
      const out = [];
      for (const p of rest.participants) {
        if (only !== undefined && p.userId !== only) continue;
        const c = await characterIn(ctx, linked, p.characterId);
        if (c !== null) out.push(resultView(p, c));
      }
      return out;
    };

    if (!isMaster) {
      let openView = null;
      const mine = open?.participants.find((p) => p.userId === userId);
      if (open !== null && mine !== undefined) {
        const c = await characterIn(ctx, linked, mine.characterId);
        if (c !== null && c.ownerId === userId) {
          const others = [];
          for (const p of open.participants) {
            if (p === mine) continue;
            const other = await characterIn(ctx, linked, p.characterId);
            if (other !== null) others.push({ name: other.name, ready: p.ready });
          }
          openView = {
            restId: open._id,
            kind: open.kind,
            me: await participantView(ctx, open.kind, mine, c),
            others,
          };
        }
      }
      const isIn = shown?.participants.some((p) => p.userId === userId) === true;
      return {
        role: 'player' as const,
        open: openView,
        last: isIn
          ? { restId: shown!._id, kind: shown!.kind, results: await results(shown!, userId) }
          : null,
      };
    }

    const party = [];
    for (const row of await playersOf(ctx, sessionId)) {
      const c = await characterIn(ctx, linked, row.characterId);
      if (c === null) continue;
      party.push({
        characterId: c._id,
        name: c.name,
        token: await resolveToken(ctx, c.token),
        hp: c.hp,
        hpMax: c.hpMax,
        canRest: canRest(c),
        canStabilize: canStabilize(c),
        dead: isDead(c.deathSaves),
      });
    }
    let openView = null;
    if (open !== null) {
      const participants = [];
      for (const p of open.participants) {
        const c = await characterIn(ctx, linked, p.characterId);
        if (c !== null) participants.push(await participantView(ctx, open.kind, p, c));
      }
      openView = { restId: open._id, kind: open.kind, participants };
    }
    const active = await combatActive(ctx, session.campaignId);
    return {
      role: 'master' as const,
      combatActive: active,
      party,
      open: openView,
      last:
        shown === null
          ? null
          : {
              restId: shown._id,
              kind: shown.kind,
              results: await results(shown),
              canUndo: !active,
            },
    };
  },
});
