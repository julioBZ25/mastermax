import { v, type ObjectType } from 'convex/values';
import type { Id } from '../../_generated/dataModel';
import type { MutationCtx } from '../../_generated/server';
import { NO_DEATH_SAVES } from '../../rules/deathSaves';
import { applyDamage, applyHeal, applyTempHp, type DamageResult } from '../../rules/hp';
import { MSG, fail } from '../access';
import {
  combatantsOf,
  loadActor,
  loadCombatant,
  requireActive,
  requireMasterActor,
  type Actor,
} from './access';
import {
  addUnconscious,
  clearUnconscious,
  concentrationEndPatch,
  flag,
  hpStateOf,
  orphanDependents,
  pendingWith,
  pendingWithout,
  pub,
  traitsOf,
  type Combatant,
} from './state';
import {
  NOTHING,
  bi,
  damageTypeEn,
  failuresBi,
  joinBi,
  nameOf,
  spellBi,
  successesBi,
} from './text';
import { CombatTx } from './tx';

const AMOUNT_MAX = 9999;

function checkAmount(n: number, label: string, min = 1): number {
  if (!Number.isInteger(n) || n < min || n > AMOUNT_MAX) {
    return fail(`${label} debe ser un número entero entre ${min} y ${AMOUNT_MAX}.`);
  }
  return n;
}

async function combatantOrFail(ctx: MutationCtx, id: Id<'combatants'>) {
  const c = await ctx.db.get('combatants', id);
  if (c === null) return fail(MSG.combatantNotFound);
  return c;
}

// Tipos SRD que en español van como adjetivo ("15 de daño contundente"); el resto, con "de".
const ADJECTIVE_TYPES = new Set([
  'contundente',
  'perforante',
  'cortante',
  'necrótico',
  'radiante',
  'psíquico',
]);
export const damageText = (type?: string) => {
  const t = type?.trim().toLowerCase() ?? '';
  if (t === '') return '';
  return ADJECTIVE_TYPES.has(t) ? ` ${t}` : ` de ${t}`;
};

/** Tirada de daño de un evento `roll` válida para aplicar (§6.10). */
async function loadDamageRoll(
  ctx: MutationCtx,
  actor: Actor,
  rollEventId: Id<'events'>,
  target: Id<'combatants'>,
) {
  const roll = await ctx.db.get('events', rollEventId);
  const payload = roll?.payload as
    { kind?: string; total?: number; critical?: boolean; damageType?: string } | undefined;
  if (
    roll === null ||
    roll.encounterId !== actor.encounter._id ||
    roll.type !== 'roll' ||
    roll.undoneBy !== undefined ||
    payload?.kind !== 'damage' ||
    typeof payload.total !== 'number' ||
    (!actor.isMaster && roll.actorUserId !== actor.userId)
  ) {
    return fail('Esa tirada de daño no es válida.');
  }
  // La misma tirada puede aplicarse a varios objetivos, pero una sola vez a cada uno.
  const recent = ctx.db
    .query('events')
    .withIndex('by_encounter', (q) => q.eq('encounterId', actor.encounter._id))
    .order('desc');
  let seen = 0;
  for await (const e of recent) {
    if (++seen > 300 || e.version <= roll.version) break;
    if (
      e.type === 'damage' &&
      e.undoneBy === undefined &&
      e.subjectCombatantId === target &&
      (e.payload as { rollEventId?: Id<'events'> }).rollEventId === rollEventId
    ) {
      return fail('Esa tirada de daño ya se aplicó a este objetivo.');
    }
  }
  return {
    total: payload.total,
    critical: payload.critical === true,
    damageType: payload.damageType,
  };
}

/** Lo que ve quien llama: a un jugador no se le devuelven los PV exactos de un monstruo. */
function visibleHp(actor: Actor, c: Combatant, hp: number, hpTemp: number) {
  return actor.isMaster || c.kind === 'pc' ? { hp, hpTemp } : {};
}

/**
 * §6.5: aplica daño a `c` (resistencias, PV temporales, concentración, 0 PV, muerte) dentro de
 * la acción en curso. `c` debe ser el documento actual.
 */
export async function dealDamage(
  tx: CombatTx,
  c: Combatant,
  input: { amount: number; damageType?: string; ignoreTraits?: boolean; critical?: boolean },
): Promise<DamageResult> {
  const result = applyDamage(hpStateOf(c), { ...input, traits: await traitsOf(tx.ctx, c) });
  const all = await combatantsOf(tx.ctx, c.encounterId);
  const patch: Partial<Combatant> = {
    hp: result.hp,
    hpTemp: result.hpTemp,
    deathSaves: result.deathSaves,
    stable: flag(result.stable),
    dead: flag(result.dead),
    defeated: result.defeated,
  };
  let pending = c.pending;
  if (result.concentrationEnds) {
    Object.assign(patch, concentrationEndPatch(c));
    pending = patch.pending;
  } else if (result.concentrationDc !== null) {
    const existing = (c.pending ?? []).find((p) => p.kind === 'concentration');
    const dc = Math.max(
      result.concentrationDc,
      existing?.kind === 'concentration' ? existing.dc : 0,
    );
    pending = pendingWith(c.pending, { kind: 'concentration', dc, spell: c.concentration });
  }
  if (result.dead || (c.kind === 'monster' && result.defeated)) pending = undefined;
  patch.pending = pending;
  await tx.patch('combatants', c._id, patch);
  if (result.concentrationEnds) await orphanDependents(tx, c._id, all);
  if (c.kind === 'pc' && (result.droppedToZero || result.dead)) await addUnconscious(tx, c);
  return result;
}

/** Frases de lo que provoca un daño (§6.10). `c` es el documento de ANTES del daño. */
export async function damageNotes(ctx: MutationCtx, c: Combatant, result: DamageResult) {
  const who = nameOf(c);
  const traitNote =
    result.effect === 'immune'
      ? bi(' (inmune)', ' (immune)')
      : result.effect === 'resist'
        ? bi(' (resistencia)', ' (resistance)')
        : result.effect === 'vuln'
          ? bi(' (vulnerabilidad)', ' (vulnerability)')
          : result.effect === 'resistVuln'
            ? bi(' (resistencia y vulnerabilidad)', ' (resistance and vulnerability)')
            : NOTHING;
  let consequence = NOTHING;
  if (c.kind === 'monster') {
    if (result.defeated) consequence = bi(' Queda derrotado.', ` ${who.en} is defeated.`);
  } else if (result.instantDeath)
    consequence = bi(' Muere al instante.', ` ${who.en} dies instantly.`);
  else if (result.dead) consequence = bi(' Muere.', ` ${who.en} dies.`);
  else if (result.droppedToZero) consequence = bi(' Cae a 0 PV.', ` ${who.en} drops to 0 HP.`);
  else if (result.failuresAdded === 1)
    consequence = bi(
      ' Falla una salvación contra muerte.',
      ` ${who.en} fails one Death Saving Throw.`,
    );
  else if (result.failuresAdded === 2)
    consequence = bi(
      ' Falla dos salvaciones contra muerte.',
      ` ${who.en} fails two Death Saving Throws.`,
    );
  let concText = NOTHING;
  if (result.concentrationEnds && c.concentration !== undefined) {
    const spell = await spellBi(ctx, c, c.concentration);
    concText = bi(
      ` Pierde la concentración en ${spell.es}.`,
      ` ${who.en} loses Concentration on ${spell.en}.`,
    );
  } else if (result.concentrationDc !== null) {
    concText = bi(
      ` Debe superar una salvación de Constitución (CD ${result.concentrationDc}) para mantener la concentración.`,
      ` ${who.en} must succeed on a Constitution saving throw (DC ${result.concentrationDc}) to maintain Concentration.`,
    );
  }
  return { traitNote, consequence, concText };
}

/* ------------------------------------------------------------------ */
/* applyDamage                                                         */
/* ------------------------------------------------------------------ */

export const applyDamageArgs = {
  combatantId: v.id('combatants'),
  amount: v.optional(v.number()),
  damageType: v.optional(v.string()),
  ignoreTraits: v.optional(v.boolean()),
  critical: v.optional(v.boolean()),
  rollEventId: v.optional(v.id('events')),
  sourceCombatantId: v.optional(v.id('combatants')),
};

export async function applyDamageAction(
  ctx: MutationCtx,
  args: ObjectType<typeof applyDamageArgs>,
) {
  const first = await combatantOrFail(ctx, args.combatantId);
  const actor = await loadActor(ctx, first.encounterId);
  requireActive(actor);
  const c = await loadCombatant(ctx, actor, args.combatantId);

  let amount = args.amount;
  let critical = args.critical === true;
  let damageType = args.damageType;
  if (args.rollEventId !== undefined) {
    const roll = await loadDamageRoll(ctx, actor, args.rollEventId, c._id);
    if (amount !== undefined && amount !== roll.total) {
      return fail('La cantidad no coincide con la tirada de daño.');
    }
    amount = roll.total;
    critical ||= roll.critical;
    damageType ??= roll.damageType;
  } else if (!actor.isMaster && c.kind === 'monster') {
    return fail('Solo puedes dañar a un monstruo con una tirada de daño tuya.');
  }
  if (amount === undefined) return fail('Falta la cantidad de daño.');
  checkAmount(amount, 'El daño');
  if (c.dead === true || (c.kind === 'monster' && c.defeated)) {
    return fail(`${c.name} ya está ${c.kind === 'pc' ? 'muerto' : 'derrotado'}.`);
  }
  let source: Combatant | null = null;
  if (args.sourceCombatantId !== undefined) {
    source = await loadCombatant(ctx, actor, args.sourceCombatantId);
  }

  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  const result = await dealDamage(tx, c, {
    amount,
    damageType,
    ignoreTraits: args.ignoreTraits === true,
    critical,
  });

  // Registro (§6.10): el texto público nunca nombra a un oculto y no existe si el sujeto está oculto.
  const who = nameOf(c);
  const typeText = damageText(damageType);
  const typeEn = damageTypeEn(damageType);
  const { traitNote, consequence, concText } = await damageNotes(ctx, c, result);
  const dealt = (from: Combatant) => {
    const s = nameOf(from);
    return bi(
      `${s.es} hace ${result.adjusted} de daño${typeText} a ${who.es}${traitNote.es}.`,
      `${s.en} deals ${result.adjusted}${typeEn} damage to ${who.en}${traitNote.en}.`,
    );
  };
  const visibleSource = source !== null && !source.hidden ? source : null;
  const head =
    visibleSource !== null
      ? dealt(visibleSource)
      : bi(
          `${who.es} recibe ${result.adjusted} de daño${typeText}${traitNote.es}.`,
          `${who.en} takes ${result.adjusted}${typeEn} damage${traitNote.en}.`,
        );
  const privateHead = source !== null ? dealt(source) : head;
  const pvText = bi(
    ` PV ${c.hp}+${c.hpTemp} → ${result.hp}+${result.hpTemp}.`,
    ` HP ${c.hp}+${c.hpTemp} → ${result.hp}+${result.hpTemp}.`,
  );
  const eventId = await tx.log({
    type: 'damage',
    subjectCombatantId: c._id,
    payload: {
      combatantId: c._id,
      amount,
      adjusted: result.adjusted,
      damageType,
      effect: result.effect,
      critical,
      rollEventId: args.rollEventId,
      sourceCombatantId: args.sourceCombatantId,
    },
    publicText: pub(c, joinBi([head, consequence, concText])),
    privateText: joinBi([privateHead, pvText, consequence, concText]),
  });
  return {
    eventId,
    adjusted: result.adjusted,
    effect: result.effect,
    droppedToZero: result.droppedToZero,
    defeated: result.defeated,
    dead: result.dead,
    concentrationDc: result.concentrationDc,
    ...visibleHp(actor, c, result.hp, result.hpTemp),
  };
}

/* ------------------------------------------------------------------ */
/* heal                                                                */
/* ------------------------------------------------------------------ */

export const healArgs = { combatantId: v.id('combatants'), amount: v.number() };

export async function healAction(ctx: MutationCtx, args: ObjectType<typeof healArgs>) {
  const first = await combatantOrFail(ctx, args.combatantId);
  const actor = await loadActor(ctx, first.encounterId);
  requireActive(actor);
  const c = await loadCombatant(ctx, actor, args.combatantId);
  if (!actor.isMaster && c.kind === 'monster') {
    return fail('Solo el Master puede curar a un monstruo.');
  }
  const amount = checkAmount(args.amount, 'La curación');
  if (c.dead === true) return fail(`${c.name} está muerto. El Master puede revertirlo.`);

  const result = applyHeal(hpStateOf(c), amount);
  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  await tx.patch('combatants', c._id, {
    hp: result.hp,
    deathSaves: result.deathSaves,
    stable: flag(result.stable),
    defeated: result.defeated,
    pending: result.revived ? pendingWithout(c.pending, (p) => p.kind === 'death') : c.pending,
  });
  if (result.revived && c.kind === 'pc') await clearUnconscious(tx, c);
  const gained = result.hp - c.hp;
  const who = nameOf(c);
  const awake = result.revived
    ? bi(' Recobra el conocimiento.', ` ${who.en} regains consciousness.`)
    : NOTHING;
  const eventId = await tx.log({
    type: 'heal',
    subjectCombatantId: c._id,
    payload: { combatantId: c._id, amount, gained },
    publicText: pub(
      c,
      c.kind === 'pc'
        ? joinBi([bi(`${who.es} recupera ${gained} PV.`, `${who.en} regains ${gained} HP.`), awake])
        : bi(`${who.es} recupera vida.`, `${who.en} regains some health.`),
    ),
    privateText: joinBi([
      bi(
        `${who.es} recupera ${gained} PV (PV ${c.hp} → ${result.hp}).`,
        `${who.en} regains ${gained} HP (HP ${c.hp} → ${result.hp}).`,
      ),
      awake,
    ]),
  });
  return { eventId, gained, revived: result.revived, ...visibleHp(actor, c, result.hp, c.hpTemp) };
}

/* ------------------------------------------------------------------ */
/* setTempHp                                                           */
/* ------------------------------------------------------------------ */

export const setTempHpArgs = {
  combatantId: v.id('combatants'),
  amount: v.number(),
  // Solo el Master: fija el valor en vez de quedarse con el mayor.
  replace: v.optional(v.boolean()),
};

export async function setTempHpAction(ctx: MutationCtx, args: ObjectType<typeof setTempHpArgs>) {
  const first = await combatantOrFail(ctx, args.combatantId);
  const actor = await loadActor(ctx, first.encounterId);
  requireActive(actor);
  const c = await loadCombatant(ctx, actor, args.combatantId);
  if (!actor.isMaster) {
    if (c.kind === 'monster') return fail('Solo el Master puede dar PV temporales a un monstruo.');
    if (args.replace === true) return fail('Solo el Master puede fijar los PV temporales.');
  }
  const amount = checkAmount(args.amount, 'Los PV temporales', args.replace === true ? 0 : 1);
  const hpTemp = args.replace === true ? amount : applyTempHp(c.hpTemp, amount);
  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  await tx.patch('combatants', c._id, { hpTemp });
  const who = nameOf(c);
  const eventId = await tx.log({
    type: 'temp_hp',
    subjectCombatantId: c._id,
    payload: { combatantId: c._id, amount, hpTemp },
    publicText: pub(
      c,
      c.kind === 'pc'
        ? bi(`${who.es} tiene ${hpTemp} PV temporales.`, `${who.en} has ${hpTemp} Temp HP.`)
        : bi(`${who.es} gana PV temporales.`, `${who.en} gains Temp HP.`),
    ),
    privateText: bi(
      `${who.es}: PV temporales ${c.hpTemp} → ${hpTemp}.`,
      `${who.en}: Temp HP ${c.hpTemp} → ${hpTemp}.`,
    ),
  });
  return { eventId, ...visibleHp(actor, c, c.hp, hpTemp) };
}

/* ------------------------------------------------------------------ */
/* Ajustes manuales del Master (§6.10): setHp y setDeathSaves          */
/* ------------------------------------------------------------------ */

export const setHpArgs = {
  combatantId: v.id('combatants'),
  hp: v.optional(v.number()),
  hpMax: v.optional(v.number()),
  hpTemp: v.optional(v.number()),
};

export async function setHpAction(ctx: MutationCtx, args: ObjectType<typeof setHpArgs>) {
  const first = await combatantOrFail(ctx, args.combatantId);
  const actor = await loadActor(ctx, first.encounterId);
  requireMasterActor(actor);
  requireActive(actor);
  const c = await loadCombatant(ctx, actor, args.combatantId);
  const hpMax = args.hpMax === undefined ? c.hpMax : checkAmount(args.hpMax, 'Los PV máximos');
  const hp = Math.min(args.hp === undefined ? c.hp : checkAmount(args.hp, 'Los PV', 0), hpMax);
  const hpTemp =
    args.hpTemp === undefined ? c.hpTemp : checkAmount(args.hpTemp, 'Los PV temporales', 0);

  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  const all = await combatantsOf(ctx, c.encounterId);
  const patch: Partial<Combatant> = { hp, hpMax, hpTemp };
  const dropped = c.hp > 0 && hp === 0;
  const raised = c.hp === 0 && hp > 0;
  if (dropped) {
    if (c.kind === 'monster') patch.defeated = true;
    else {
      patch.deathSaves = { ...NO_DEATH_SAVES };
      patch.stable = undefined;
    }
    if (c.concentration !== undefined) {
      Object.assign(patch, concentrationEndPatch(c));
      await orphanDependents(tx, c._id, all);
    }
  } else if (raised) {
    if (c.kind === 'monster') patch.defeated = false;
    else {
      patch.deathSaves = { ...NO_DEATH_SAVES };
      patch.stable = undefined;
      patch.pending = pendingWithout(c.pending, (p) => p.kind === 'death');
    }
  }
  await tx.patch('combatants', c._id, patch);
  if (c.kind === 'pc' && dropped) await addUnconscious(tx, c);
  if (c.kind === 'pc' && raised) await clearUnconscious(tx, c);
  const who = nameOf(c);
  const eventId = await tx.log({
    type: 'hp_set',
    subjectCombatantId: c._id,
    payload: { combatantId: c._id, hp, hpMax, hpTemp },
    // El Master ajusta números a mano: para los jugadores no hay texto (no revela PV de monstruos).
    publicText:
      c.kind === 'pc'
        ? pub(c, bi(`El Master ajusta los PV de ${who.es}.`, `The Master adjusts ${who.en}'s HP.`))
        : undefined,
    privateText: bi(
      `El Master fija ${who.es}: PV ${c.hp}/${c.hpMax} (+${c.hpTemp}) → ${hp}/${hpMax} (+${hpTemp}).`,
      `The Master sets ${who.en}: HP ${c.hp}/${c.hpMax} (+${c.hpTemp}) → ${hp}/${hpMax} (+${hpTemp}).`,
    ),
  });
  return { eventId };
}

export const setDeathSavesArgs = {
  combatantId: v.id('combatants'),
  successes: v.optional(v.number()),
  failures: v.optional(v.number()),
  stable: v.optional(v.boolean()),
  dead: v.optional(v.boolean()),
};

export async function setDeathSavesAction(
  ctx: MutationCtx,
  args: ObjectType<typeof setDeathSavesArgs>,
) {
  const first = await combatantOrFail(ctx, args.combatantId);
  const actor = await loadActor(ctx, first.encounterId);
  requireMasterActor(actor);
  requireActive(actor);
  const c = await loadCombatant(ctx, actor, args.combatantId);
  if (c.kind !== 'pc') return fail('Solo los personajes hacen salvaciones contra muerte.');
  const check = (n: number | undefined, label: string) => {
    if (n !== undefined && (!Number.isInteger(n) || n < 0 || n > 3)) {
      fail(`${label} van de 0 a 3.`);
    }
  };
  check(args.successes, 'Los éxitos');
  check(args.failures, 'Los fallos');
  const deathSaves = {
    successes: args.successes ?? c.deathSaves.successes,
    failures: args.failures ?? c.deathSaves.failures,
  };
  const dead = args.dead ?? c.dead === true;
  const stable = args.stable ?? c.stable === true;
  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  const all = await combatantsOf(ctx, c.encounterId);
  const patch: Partial<Combatant> = { deathSaves, dead: flag(dead), stable: flag(stable && !dead) };
  if (dead || stable) patch.pending = pendingWithout(c.pending, (p) => p.kind === 'death');
  if (dead && c.concentration !== undefined) {
    Object.assign(patch, concentrationEndPatch(c));
    await orphanDependents(tx, c._id, all);
  }
  await tx.patch('combatants', c._id, patch);
  if (dead) await addUnconscious(tx, c);
  const state = dead
    ? bi('muerto', 'dead')
    : stable
      ? bi('estable', 'Stable')
      : bi('inconsciente', 'Unconscious');
  const who = nameOf(c);
  const s = successesBi(deathSaves.successes);
  const f = failuresBi(deathSaves.failures);
  const tally = bi(`${s.es}, ${f.es} (${state.es}).`, `${s.en}, ${f.en} (${state.en}).`);
  const eventId = await tx.log({
    type: 'death_saves_set',
    subjectCombatantId: c._id,
    payload: { combatantId: c._id, ...deathSaves, stable, dead },
    publicText: pub(
      c,
      bi(
        `El Master ajusta las salvaciones contra muerte de ${who.es}: ${tally.es}`,
        `The Master adjusts ${who.en}'s Death Saving Throws: ${tally.en}`,
      ),
    ),
    privateText: bi(
      `El Master fija las salvaciones contra muerte de ${who.es}: ${tally.es}`,
      `The Master sets ${who.en}'s Death Saving Throws: ${tally.en}`,
    ),
  });
  return { eventId };
}
