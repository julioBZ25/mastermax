import { v, type ObjectType } from 'convex/values';
import type { MutationCtx } from '../../_generated/server';
import {
  CUSTOM_CONDITION_KEY,
  EXHAUSTION_KEY,
  EXHAUSTION_MAX,
  breaksConcentration,
  isSrdCondition,
  validateDuration,
  validateExhaustionLevel,
  type Duration,
} from '../../rules/conditions';
import { MSG, fail } from '../access';
import { durationValidator } from '../../schema';
import {
  activeConditions,
  combatantsOf,
  loadActor,
  loadCombatant,
  requireActive,
  requireMasterActor,
} from './access';
import {
  concentrationEndPatch,
  orphanDependents,
  pendingWithout,
  pub,
  removeCondition as softRemove,
} from './state';
import { NOTHING, bi, conditionBi, joinBi, nameOf, spellBi, type Bi } from './text';
import { CombatTx } from './tx';

const customValidator = v.object({
  name: v.string(),
  description: v.string(),
  color: v.string(),
});

export const addConditionArgs = {
  combatantId: v.id('combatants'),
  conditionKey: v.string(),
  custom: v.optional(customValidator),
  level: v.optional(v.number()),
  duration: v.optional(durationValidator),
  sourceCombatantId: v.optional(v.id('combatants')),
  // El estado depende de la concentración de `sourceCombatantId` (§6.7).
  linkToConcentration: v.optional(v.boolean()),
};

const CUSTOM_NAME_MAX = 40;
const CUSTOM_DESCRIPTION_MAX = 300;

export async function addConditionAction(
  ctx: MutationCtx,
  args: ObjectType<typeof addConditionArgs>,
) {
  const first = await ctx.db.get('combatants', args.combatantId);
  if (first === null) return fail(MSG.combatantNotFound);
  const actor = await loadActor(ctx, first.encounterId);
  requireMasterActor(actor);
  requireActive(actor);
  const c = await loadCombatant(ctx, actor, args.combatantId);
  const all = await combatantsOf(ctx, c.encounterId);

  const key = args.conditionKey;
  let custom: ObjectType<{ c: typeof customValidator }>['c'] | undefined;
  if (key === CUSTOM_CONDITION_KEY) {
    if (args.custom === undefined)
      return fail('Un estado personalizado necesita nombre y descripción.');
    const name = args.custom.name.trim();
    const description = args.custom.description.trim();
    if (name === '' || name.length > CUSTOM_NAME_MAX) {
      return fail(`El nombre del estado debe tener entre 1 y ${CUSTOM_NAME_MAX} caracteres.`);
    }
    if (description.length > CUSTOM_DESCRIPTION_MAX) {
      return fail(`La descripción admite hasta ${CUSTOM_DESCRIPTION_MAX} caracteres.`);
    }
    custom = { name, description, color: args.custom.color.trim().slice(0, 20) };
  } else if (!isSrdCondition(key)) {
    return fail('Ese estado no existe.');
  }
  if (key !== EXHAUSTION_KEY && args.level !== undefined) {
    return fail('Solo Cansancio tiene niveles.');
  }
  const levelErr = validateExhaustionLevel(args.level);
  if (levelErr !== null) return fail(levelErr);

  const duration: NonNullable<typeof args.duration> = args.duration ?? { kind: 'none' };
  const durErr = validateDuration(duration, (id) => all.some((x) => x._id === id));
  if (durErr !== null) return fail(durErr);
  if (args.sourceCombatantId !== undefined) await loadCombatant(ctx, actor, args.sourceCombatantId);
  let fromConcentration = false;
  if (args.linkToConcentration === true) {
    const source =
      args.sourceCombatantId === undefined
        ? null
        : all.find((x) => x._id === args.sourceCombatantId);
    if (source === null || source === undefined || source.concentration === undefined) {
      return fail('Para ligar el estado a una concentración, el origen debe estar concentrándose.');
    }
    fromConcentration = true;
  }

  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  const existing = (await activeConditions(ctx, c._id)).find(
    (x) =>
      x.conditionKey === key && (key !== CUSTOM_CONDITION_KEY || x.custom?.name === custom?.name),
  );
  const fields = {
    duration,
    sourceCombatantId: args.sourceCombatantId,
    fromConcentration: fromConcentration ? true : undefined,
    orphaned: undefined,
  };
  let level: number | undefined;
  let conditionId;
  if (existing !== undefined) {
    // Cansancio sube o cambia de nivel; el resto de estados solo actualiza su duración.
    if (key === EXHAUSTION_KEY) {
      level = args.level ?? Math.min(EXHAUSTION_MAX, (existing.level ?? 1) + 1);
    }
    await tx.patch('combatantConditions', existing._id, {
      ...fields,
      ...(level !== undefined ? { level } : {}),
    });
    conditionId = existing._id;
  } else {
    if (key === EXHAUSTION_KEY) level = args.level ?? 1;
    conditionId = await tx.insert('combatantConditions', {
      combatantId: c._id,
      conditionKey: key,
      custom,
      level,
      duration,
      sourceCombatantId: args.sourceCombatantId,
      fromConcentration: fromConcentration ? true : undefined,
    });
  }

  // Inconsciente, Paralizado, Petrificado y Aturdido incluyen Incapacitado: rompe la concentración.
  let lostConcentration: string | undefined;
  if (breaksConcentration(key) && c.concentration !== undefined) {
    lostConcentration = c.concentration;
    await tx.patch('combatants', c._id, concentrationEndPatch(c));
    await orphanDependents(tx, c._id, all);
  }

  const who = nameOf(c);
  const base = conditionBi(key, custom);
  const name =
    level !== undefined ? joinBi([base, bi(` (nivel ${level})`, ` (level ${level})`)]) : base;
  let tail = NOTHING;
  if (lostConcentration !== undefined) {
    const spell = await spellBi(ctx, c, lostConcentration);
    tail = bi(
      ` Pierde la concentración en ${spell.es}.`,
      ` ${who.en} loses Concentration on ${spell.en}.`,
    );
  }
  const head = bi(
    `${who.es} queda con el estado ${name.es}`,
    `${who.en} has the ${name.en} condition`,
  );
  const dot = bi('.', '.');
  const eventId = await tx.log({
    type: 'condition_added',
    subjectCombatantId: c._id,
    payload: { combatantId: c._id, conditionId, conditionKey: key, level, duration },
    publicText: pub(c, joinBi([head, dot, tail])),
    privateText: joinBi([head, durationText(duration, all), dot, tail]),
  });
  return { eventId, conditionId };
}

function durationText(d: Duration, all: { _id: string; name: string; nameEn?: string }[]): Bi {
  const who = (id: string) => {
    const found = all.find((x) => x._id === id);
    return found === undefined ? bi('?', '?') : nameOf(found);
  };
  switch (d.kind) {
    case 'none':
      return NOTHING;
    case 'rounds':
      return bi(
        ` (${d.n} ${d.n === 1 ? 'ronda' : 'rondas'})`,
        ` (${d.n} ${d.n === 1 ? 'round' : 'rounds'})`,
      );
    case 'untilStartOfTurn': {
      const x = who(d.combatantId);
      return bi(` (hasta el inicio del turno de ${x.es})`, ` (until the start of ${x.en}'s turn)`);
    }
    case 'untilEndOfTurn': {
      const x = who(d.combatantId);
      return bi(` (hasta el final del turno de ${x.es})`, ` (until the end of ${x.en}'s turn)`);
    }
    case 'untilSave':
      return bi(
        ` (hasta superar una salvación, CD ${d.dc})`,
        ` (until a successful saving throw, DC ${d.dc})`,
      );
  }
}

export const removeConditionArgs = { conditionId: v.id('combatantConditions') };

export async function removeConditionAction(
  ctx: MutationCtx,
  args: ObjectType<typeof removeConditionArgs>,
) {
  const cond = await ctx.db.get('combatantConditions', args.conditionId);
  if (cond === null || cond.removed === true) return fail('Ese estado ya no está.');
  const first = await ctx.db.get('combatants', cond.combatantId);
  if (first === null) return fail(MSG.combatantNotFound);
  const actor = await loadActor(ctx, first.encounterId);
  requireMasterActor(actor);
  requireActive(actor);
  const c = await loadCombatant(ctx, actor, first._id);
  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  await softRemove(tx, cond);
  await tx.patch('combatants', c._id, {
    pending: pendingWithout(c.pending, (p) => p.kind === 'condition' && p.conditionId === cond._id),
  });
  const name = conditionBi(cond.conditionKey, cond.custom);
  const who = nameOf(c);
  const text = bi(
    `Se quita el estado ${name.es} de ${who.es}.`,
    `The ${name.en} condition is removed from ${who.en}.`,
  );
  const eventId = await tx.log({
    type: 'condition_removed',
    subjectCombatantId: c._id,
    payload: { combatantId: c._id, conditionId: cond._id, conditionKey: cond.conditionKey },
    publicText: pub(c, text),
    privateText: text,
  });
  return { eventId };
}
