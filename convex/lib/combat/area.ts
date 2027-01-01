import { v, type ObjectType } from 'convex/values';
import type { Doc, Id } from '../../_generated/dataModel';
import type { MutationCtx } from '../../_generated/server';
import { autoFailsSave, damageAfterSave, isSaveDc, saveDisadvantage } from '../../rules/area';
import { saveSucceeds } from '../../rules/concentration';
import { physicalDamage, rollDamage, validatePhysicalDamage } from '../../rules/dice';
import { isAbilityKey, normalizeDamage, spellSaveDc } from '../../rules/sheet';
import { MSG, fail } from '../access';
import {
  activeConditions,
  loadActor,
  loadCombatant,
  requireActive,
  requireMasterActor,
  requireMasterOrOwner,
  type Actor,
} from './access';
import { openEffectOf } from './areaAccess';
import { d20Args, resolveD20, signed } from './d20';
import { damageNotes, damageText, dealDamage } from './damage';
import { requireRounds, spendReaction } from './reaction';
import { rng } from './rng';
import { saveBonusOf } from './rolls';
import { hasPending, type Combatant } from './state';
import { ABILITY_BI, NOTHING, SOURCE_BI, bi, damageTypeEn, joinBi, nameOf, type Bi } from './text';
import { CombatTx } from './tx';

/**
 * Efectos de área y conjuros de salvación (ESPECIFICACION §6.12). Una tirada de daño para
 * todos y una salvación por criatura. Información oculta (§7): el texto público nunca nombra
 * a un oculto, no dice cuánto recibe un monstruo y no lleva el nombre ni el daño de una acción
 * de monstruo.
 */

type Effect = Doc<'areaEffects'>;
type Target = Effect['targets'][number];

const MAX_TARGETS = 25;
const MSG_EFFECT = 'Ese efecto ya no existe.';
const MSG_CLOSED = 'Ese efecto ya se cerró.';
// Genérico: no dice nada del efecto abierto, que quizá el jugador no ve (§7).
export const MSG_OPEN =
  'Hay otro efecto de área sin resolver. Espera a que se aplique o se cancele.';
const MSG_NOT_PENDING = 'No tienes ninguna salvación pendiente en este efecto.';

const abilityBi = (ability: string): Bi => ABILITY_BI[ability] ?? bi(ability, ability);
const effectName = (e: Effect): Bi => bi(e.nameEs, e.nameEn ?? e.nameEs);

/** Retirado, muerto o (monstruo) derrotado: no puede ser objetivo y al aplicar se le salta. */
export const isOutOfPlay = (c: Combatant) =>
  c.retired === true || c.dead === true || (c.kind === 'monster' && c.defeated);

const conditionKeys = async (ctx: MutationCtx, c: Combatant) =>
  (await activeConditions(ctx, c._id)).map((x) => x.conditionKey);

/** "Goblin A: falla (7)", para el Master. */
function privateResult(c: Combatant, t: Target): Bi {
  const who = nameOf(c);
  if (t.status === 'pending') return bi(`${who.es}: pendiente`, `${who.en}: pending`);
  const ok = t.status === 'success';
  const total = t.total === undefined ? '' : ` (${t.total})`;
  return bi(
    `${who.es}: ${ok ? 'supera' : 'falla'}${t.autoFail ? ' (falla sola)' : total}`,
    `${who.en}: ${ok ? 'succeeds' : 'fails'}${t.autoFail ? ' (automatic)' : total}`,
  );
}

function publicResult(c: Combatant, status: Target['status']): Bi {
  const who = nameOf(c);
  if (status === 'pending') return bi(`${who.es} debe tirar.`, `${who.en} must roll.`);
  const ok = status === 'success';
  return bi(
    `${who.es} ${ok ? 'supera' : 'falla'} la salvación.`,
    `${who.en} ${ok ? 'succeeds on' : 'fails'} the saving throw.`,
  );
}

/** CD de salvación de conjuros de la hoja; `null` si no es un PJ o no se puede calcular. */
export async function sheetSaveDc(ctx: MutationCtx, c: Combatant): Promise<number | null> {
  if (c.kind !== 'pc' || c.characterId === undefined) return null;
  const ch = await ctx.db.get('characters', c.characterId);
  const casting = ch?.spellAbility ?? '';
  return ch !== null && isAbilityKey(casting) ? spellSaveDc(ch.abilities, casting, ch.level) : null;
}

/* ------------------------------------------------------------------ */
/* createArea                                                          */
/* ------------------------------------------------------------------ */

export const createAreaArgs = {
  casterId: v.id('combatants'),
  // Etiqueta para el registro. La de una acción de monstruo no sale en el registro público.
  name: v.string(),
  nameEn: v.optional(v.string()),
  saveAbility: v.string(),
  // Para un personaje manda la CD de su hoja; esta vale para monstruos (o si la hoja no la tiene).
  dc: v.number(),
  formula: v.string(),
  damageType: v.optional(v.string()),
  onSave: v.union(v.literal('half'), v.literal('none')),
  targetIds: v.array(v.id('combatants')),
  // Sin valor tira la app; con valor, es la suma de los dados físicos.
  physicalTotal: v.optional(v.number()),
  // Solo acciones de monstruo: en un conjuro la reacción ya se gastó al lanzarlo.
  useReaction: v.optional(v.boolean()),
};

export async function createAreaAction(ctx: MutationCtx, args: ObjectType<typeof createAreaArgs>) {
  const first = await ctx.db.get('combatants', args.casterId);
  if (first === null) return fail(MSG.combatantNotFound);
  const actor = await loadActor(ctx, first.encounterId);
  requireActive(actor);
  const caster = await loadCombatant(ctx, actor, args.casterId);
  await requireMasterOrOwner(ctx, actor, caster);
  if (!actor.isMaster && hasPending(caster, 'death')) {
    return fail('Antes debes tirar la salvación contra muerte.');
  }
  if (isOutOfPlay(caster) || (caster.kind === 'pc' && caster.hp === 0)) {
    return fail(`${caster.name} no puede hacerlo ahora.`);
  }
  if ((await openEffectOf(ctx, caster.encounterId)) !== null) return fail(MSG_OPEN);

  const name = args.name.trim().slice(0, 60);
  const nameEn = args.nameEn?.trim().slice(0, 60) || undefined;
  if (name === '') return fail('Falta el nombre.');
  const ability = args.saveAbility;
  if (!isAbilityKey(ability)) return fail('La característica de la salvación no es válida.');
  // La CD que llega se valida siempre, aunque mande la de la hoja.
  if (!isSaveDc(args.dc)) return fail('La CD debe ser un entero entre 1 y 40.');
  const dc = (await sheetSaveDc(ctx, caster)) ?? args.dc;

  if (args.targetIds.length < 1 || args.targetIds.length > MAX_TARGETS) {
    return fail(`Elige entre 1 y ${MAX_TARGETS} criaturas.`);
  }
  if (new Set(args.targetIds).size !== args.targetIds.length) {
    return fail('Hay criaturas repetidas.');
  }
  const chosen: Combatant[] = [];
  for (const id of args.targetIds) {
    // Para un jugador, un oculto "no existe": el mismo error que uno inexistente.
    const c = await loadCombatant(ctx, actor, id);
    if (isOutOfPlay(c)) return fail(`${c.name} no puede ser objetivo.`);
    chosen.push(c);
  }

  const formula = normalizeDamage(args.formula);
  if (formula === null || formula.length > 40) return fail('La fórmula de daño no es válida.');
  const source = args.physicalTotal === undefined ? ('app' as const) : ('physical' as const);
  let roll;
  if (args.physicalTotal !== undefined) {
    const err = validatePhysicalDamage(formula, args.physicalTotal, false);
    if (err !== null) return fail(err);
    roll = physicalDamage(formula, args.physicalTotal, false);
  } else roll = rollDamage(formula, rng, false)!;
  // Un modificador negativo no puede dejar el daño por debajo de 0.
  const total = Math.max(0, roll.total);
  const useReaction = args.useReaction === true && caster.kind === 'monster';
  if (useReaction) requireRounds(actor);

  const targets: Target[] = [];
  for (const c of chosen) {
    const conditions = await conditionKeys(ctx, c);
    if (autoFailsSave(ability, conditions)) {
      targets.push({ combatantId: c._id, status: 'fail', autoFail: true });
    } else if (c.kind === 'pc') {
      targets.push({ combatantId: c._id, status: 'pending', autoFail: false });
    } else {
      const mode = saveDisadvantage(c.kind, ability, conditions)
        ? ('disadvantage' as const)
        : ('normal' as const);
      const d20 = resolveD20({ source: 'app', mode });
      const bonus = await saveBonusOf(ctx, c, ability);
      targets.push({
        combatantId: c._id,
        status: saveSucceeds(d20.kept + bonus, dc) ? 'success' : 'fail',
        d20: d20.kept,
        bonus,
        total: d20.kept + bonus,
        autoFail: false,
        source: 'app',
      });
    }
  }

  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  const damageType = args.damageType?.trim().slice(0, 30) || undefined;
  const effectId = await tx.insert('areaEffects', {
    encounterId: caster.encounterId,
    casterId: caster._id,
    creatorUserId: actor.userId,
    nameEs: name,
    nameEn,
    saveAbility: ability,
    dc,
    formula: roll.formula,
    damageType,
    onSave: args.onSave,
    total,
    source,
    status: 'open',
    targets,
  });

  const who = nameOf(caster);
  const save = abilityBi(ability);
  const label = bi(name, nameEn ?? name);
  const visible = chosen.map((c, i) => ({ c, t: targets[i]! })).filter((x) => !x.c.hidden);
  const secret = caster.kind === 'monster';
  let head: Bi;
  if (!secret) {
    head = bi(
      `${who.es}: ${label.es}, ${total} de daño${damageText(damageType)}. Salvación de ${save.es}.`,
      `${who.en}: ${label.en}, ${total}${damageTypeEn(damageType)} damage. ${save.en} saving throw.`,
    );
  } else if (caster.hidden) {
    head = bi(`Salvación de ${save.es}.`, `${save.en} saving throw.`);
  } else {
    head = bi(
      `${who.es} obliga a una salvación de ${save.es}.`,
      `${who.en} forces a ${save.en} saving throw.`,
    );
  }
  const publicText =
    caster.hidden && visible.length === 0
      ? undefined
      : joinBi([head, ...visible.map((x) => publicResult(x.c, x.t.status))], ' ');
  const results = joinBi(
    chosen.map((c, i) => privateResult(c, targets[i]!)),
    '; ',
  );
  const note = useReaction ? await spendReaction(tx, caster) : NOTHING;
  await tx.log({
    type: 'area_created',
    payload: {
      effectId,
      casterId: caster._id,
      // Combatientes que nombra el texto público: si se ocultan, deja de verse (§7).
      named: [...visible.map((x) => x.c._id), ...(caster.hidden ? [] : [caster._id])],
    },
    publicText,
    privateText: joinBi([
      bi(
        `${who.es}: ${label.es} (CD ${dc} ${save.es}), ${total} de daño${damageText(damageType)} (${roll.formula}; ${SOURCE_BI[source].es}). ${results.es}.`,
        `${who.en}: ${label.en} (DC ${dc} ${save.en}), ${total}${damageTypeEn(damageType)} damage (${roll.formula}; ${SOURCE_BI[source].en}). ${results.en}.`,
      ),
      note,
    ]),
  });
  return { effectId };
}

/* ------------------------------------------------------------------ */
/* rollAreaSave y setAreaSave                                          */
/* ------------------------------------------------------------------ */

async function loadEffect(ctx: MutationCtx, effectId: Id<'areaEffects'>) {
  const effect = await ctx.db.get('areaEffects', effectId);
  if (effect === null) return fail(MSG_EFFECT);
  const actor = await loadActor(ctx, effect.encounterId);
  requireActive(actor);
  return { effect, actor };
}

const withTarget = (effect: Effect, next: Target): Target[] =>
  effect.targets.map((t) => (t.combatantId === next.combatantId ? next : t));

async function logSave(
  tx: CombatTx,
  effect: Effect,
  c: Combatant,
  next: Target,
  detail: Bi,
  override: boolean,
) {
  const caster = await tx.ctx.db.get('combatants', effect.casterId);
  const ability = abilityBi(effect.saveAbility);
  const who = nameOf(c);
  const ok = next.status === 'success';
  const name = effectName(effect);
  // El nombre de una acción de monstruo no sale en el registro público.
  const against =
    caster === null || caster.kind === 'monster'
      ? NOTHING
      : bi(` contra ${name.es}`, ` against ${name.en}`);
  const text = bi(
    `${who.es} ${ok ? 'supera' : 'falla'} la salvación de ${ability.es}${against.es}.`,
    `${who.en} ${ok ? 'succeeds on' : 'fails'} the ${ability.en} saving throw${against.en}.`,
  );
  await tx.log({
    type: override ? 'area_override' : 'area_save',
    subjectCombatantId: c._id,
    payload: { effectId: effect._id, combatantId: c._id, named: [c._id] },
    publicText: c.hidden ? undefined : text,
    privateText: joinBi([
      override ? bi('El Master decide: ', 'The Master rules: ') : NOTHING,
      text,
      detail,
    ]),
  });
}

export const rollAreaSaveArgs = {
  effectId: v.id('areaEffects'),
  combatantId: v.id('combatants'),
  // Solo el Master: sustituye el modificador calculado de la hoja o ficha.
  bonus: v.optional(v.number()),
  ...d20Args,
};

export async function rollAreaSaveAction(
  ctx: MutationCtx,
  args: ObjectType<typeof rollAreaSaveArgs>,
) {
  const { effect, actor } = await loadEffect(ctx, args.effectId);
  const c = await loadCombatant(ctx, actor, args.combatantId);
  await requireMasterOrOwner(ctx, actor, c);
  if (args.bonus !== undefined) requireMasterActor(actor);
  if (effect.status !== 'open') return fail(MSG_CLOSED);
  const target = effect.targets.find((t) => t.combatantId === c._id);
  if (target === undefined || target.status !== 'pending') return fail(MSG_NOT_PENDING);
  if (isOutOfPlay(c)) return fail(`${c.name} ya no está en el combate.`);
  const conditions = await conditionKeys(ctx, c);

  let next: Target;
  let detail: Bi = bi(' (falla sola)', ' (fails automatically)');
  let dice = { kept: 0, bonus: 0, total: 0 };
  if (autoFailsSave(effect.saveAbility, conditions)) {
    next = { combatantId: c._id, status: 'fail', autoFail: true };
  } else {
    const forced = saveDisadvantage(c.kind, effect.saveAbility, conditions);
    const d20 = resolveD20(forced ? { ...args, mode: 'disadvantage' } : args);
    let bonus = await saveBonusOf(ctx, c, effect.saveAbility);
    if (args.bonus !== undefined) {
      if (!Number.isInteger(args.bonus) || args.bonus < -30 || args.bonus > 60) {
        return fail('El modificador debe ser un entero entre -30 y 60.');
      }
      bonus = args.bonus;
    }
    const total = d20.kept + bonus;
    dice = { kept: d20.kept, bonus, total };
    next = {
      combatantId: c._id,
      status: saveSucceeds(total, effect.dc) ? 'success' : 'fail',
      d20: d20.kept,
      bonus,
      total,
      autoFail: false,
      source: d20.source,
    };
    detail = bi(
      ` (d20 ${d20.kept} ${signed(bonus)} = ${total} contra CD ${effect.dc}; ${SOURCE_BI[d20.source].es})`,
      ` (d20 ${d20.kept} ${signed(bonus)} = ${total} vs. DC ${effect.dc}; ${SOURCE_BI[d20.source].en})`,
    );
  }
  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  await tx.patch('areaEffects', effect._id, { targets: withTarget(effect, next) });
  await logSave(tx, effect, c, next, detail, false);
  return {
    success: next.status === 'success',
    ...dice,
    dc: effect.dc,
    ...(next.autoFail ? { autoFail: true as const } : {}),
  };
}

export const setAreaSaveArgs = {
  effectId: v.id('areaEffects'),
  combatantId: v.id('combatants'),
  success: v.boolean(),
};

export async function setAreaSaveAction(
  ctx: MutationCtx,
  args: ObjectType<typeof setAreaSaveArgs>,
) {
  const { effect, actor } = await loadEffect(ctx, args.effectId);
  requireMasterActor(actor);
  if (effect.status !== 'open') return fail(MSG_CLOSED);
  const c = await loadCombatant(ctx, actor, args.combatantId);
  const target = effect.targets.find((t) => t.combatantId === c._id);
  if (target === undefined) return fail(MSG.combatantNotFound);
  const status = args.success ? ('success' as const) : ('fail' as const);
  if (target.status === status) return null;
  const next: Target = { ...target, status, autoFail: false };
  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  await tx.patch('areaEffects', effect._id, { targets: withTarget(effect, next) });
  await logSave(tx, effect, c, next, NOTHING, true);
  return null;
}

/* ------------------------------------------------------------------ */
/* applyArea y cancelArea                                              */
/* ------------------------------------------------------------------ */

export const areaArgs = { effectId: v.id('areaEffects') };

/** Quien lanzó (dueño del PJ) o el Master. Para cualquier otro jugador, "no existe". */
async function loadManaged(ctx: MutationCtx, effectId: Id<'areaEffects'>) {
  const { effect, actor } = await loadEffect(ctx, effectId);
  const caster = await ctx.db.get('combatants', effect.casterId);
  if (!actor.isMaster) {
    if (caster === null || caster.kind !== 'pc') return fail(MSG_EFFECT);
    await requireMasterOrOwner(ctx, actor, caster);
  }
  return { effect, actor, caster };
}

/** Resultado por criatura. Un jugador no ve ocultos ni cuánto recibe un monstruo (§7). */
async function appliedOf(ctx: MutationCtx, actor: Actor, targets: readonly Target[]) {
  const out = [];
  for (const t of targets) {
    const c = await ctx.db.get('combatants', t.combatantId);
    if (c === null || (!actor.isMaster && c.hidden)) continue;
    out.push({
      combatantId: t.combatantId,
      success: t.status === 'success',
      dealt: !actor.isMaster && c.kind === 'monster' ? null : (t.dealt ?? 0),
      skipped: t.skipped === true,
    });
  }
  return out;
}

export async function applyAreaAction(ctx: MutationCtx, args: ObjectType<typeof areaArgs>) {
  const { effect, actor, caster } = await loadManaged(ctx, args.effectId);
  // Dos personas tocan a la vez: la segunda no hace daño ni deja suceso, solo recibe lo aplicado.
  if (effect.status === 'applied') return { applied: await appliedOf(ctx, actor, effect.targets) };
  if (effect.status !== 'open') return fail(MSG_CLOSED);
  for (const t of effect.targets) {
    const c = await ctx.db.get('combatants', t.combatantId);
    if (t.status === 'pending' && c !== null && !isOutOfPlay(c)) {
      return fail('Aún faltan salvaciones.');
    }
  }

  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  const secret = caster === null || caster.kind === 'monster';
  const name = effectName(effect);
  const typeText = damageText(effect.damageType);
  const typeEn = damageTypeEn(effect.damageType);
  const publicLines: Bi[] = [];
  const privateLines: Bi[] = [];
  const named: Id<'combatants'>[] = [];
  const targets: Target[] = [];

  for (const target of effect.targets) {
    // Se lee aquí: el daño anterior puede haber cambiado algo.
    const c = await ctx.db.get('combatants', target.combatantId);
    if (c === null || isOutOfPlay(c) || target.status === 'pending') {
      targets.push({ ...target, skipped: true });
      continue;
    }
    const success = target.status === 'success';
    const amount = damageAfterSave(effect.total, success, effect.onSave);
    const who = nameOf(c);
    let dealt = 0;
    let line = bi(`${who.es} no recibe daño.`, `${who.en} takes no damage.`);
    let publicLine = line;
    if (amount > 0) {
      const result = await dealDamage(tx, c, { amount, damageType: effect.damageType });
      dealt = result.adjusted;
      const { traitNote, consequence, concText } = await damageNotes(ctx, c, result);
      line = joinBi([
        bi(
          `${who.es} recibe ${dealt} de daño${typeText}${traitNote.es}.`,
          `${who.en} takes ${dealt}${typeEn} damage${traitNote.en}.`,
        ),
        consequence,
        concText,
      ]);
      // De un monstruo no se publica cuánto recibe: delataría sus resistencias (§7).
      publicLine =
        c.kind === 'monster'
          ? joinBi([
              success
                ? bi(`${who.es} recibe la mitad del daño.`, `${who.en} takes half damage.`)
                : bi(`${who.es} recibe el daño.`, `${who.en} takes the damage.`),
              consequence,
            ])
          : line;
      privateLines.push(
        joinBi([line, bi(` PV ${c.hp} → ${result.hp}.`, ` HP ${c.hp} → ${result.hp}.`)]),
      );
    } else privateLines.push(line);
    if (!c.hidden) {
      publicLines.push(publicLine);
      named.push(c._id);
    }
    targets.push({ ...target, dealt });
  }

  await tx.patch('areaEffects', effect._id, { status: 'applied', targets });
  const header = bi(`${name.es}.`, `${name.en}.`);
  await tx.log({
    type: 'area_applied',
    payload: { effectId: effect._id, named },
    publicText:
      publicLines.length === 0
        ? undefined
        : joinBi(secret ? publicLines : [header, ...publicLines], ' '),
    privateText: joinBi([header, ...privateLines], ' '),
  });
  return { applied: await appliedOf(ctx, actor, targets) };
}

export async function cancelAreaAction(ctx: MutationCtx, args: ObjectType<typeof areaArgs>) {
  const { effect, actor, caster } = await loadManaged(ctx, args.effectId);
  // Cancelar dos veces no hace nada; cancelar lo ya aplicado avisa (para eso está Deshacer).
  if (effect.status === 'cancelled') return null;
  if (effect.status !== 'open') return fail(MSG_CLOSED);
  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  await tx.patch('areaEffects', effect._id, { status: 'cancelled' });
  const name = effectName(effect);
  const secret = caster === null || caster.kind === 'monster';
  const visible: Id<'combatants'>[] = [];
  for (const t of effect.targets) {
    const c = await ctx.db.get('combatants', t.combatantId);
    if (c !== null && !c.hidden) visible.push(c._id);
  }
  const casterShown = caster !== null && !caster.hidden;
  let publicText: Bi | undefined;
  if (!secret) {
    if (casterShown) publicText = bi(`Se cancela ${name.es}.`, `${name.en} is cancelled.`);
  } else if (casterShown || visible.length > 0) {
    publicText = bi('Se cancela la salvación.', 'The saving throw is cancelled.');
  }
  await tx.log({
    type: 'area_cancelled',
    payload: { effectId: effect._id, named: casterShown ? [effect.casterId] : visible },
    publicText,
    privateText: bi(`Se cancela ${name.es}.`, `${name.en} is cancelled.`),
  });
  return null;
}
