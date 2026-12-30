import { v, type ObjectType } from 'convex/values';
import type { Doc, Id } from '../../_generated/dataModel';
import type { MutationCtx } from '../../_generated/server';
import { saveSucceeds } from '../../rules/concentration';
import { resolveDeathSave } from '../../rules/deathSaves';
import {
  isCritical,
  isFumble,
  physicalDamage,
  rollDamage,
  validatePhysicalDamage,
} from '../../rules/dice';
import {
  abilityMod,
  isAbilityKey,
  normalizeDamage,
  saveBonus,
  type AbilityKey,
} from '../../rules/sheet';
import { MSG, fail } from '../access';
import {
  combatantsOf,
  loadActor,
  loadCombatant,
  requireActive,
  requireMasterOrOwner,
  type Actor,
} from './access';
import { damageText } from './damage';
import { d20Args, describeD20, resolveD20, signed } from './d20';
import { requireRounds, spendReaction } from './reaction';
import { rng } from './rng';
import {
  addUnconscious,
  clearUnconscious,
  concentrationEndPatch,
  flag,
  hasPending,
  orphanDependents,
  pendingWithout,
  pub,
  removeCondition,
  type Combatant,
} from './state';
import {
  ABILITY_BI,
  NOTHING,
  SOURCE_BI,
  bi,
  conditionBi,
  damageTypeEn,
  failuresBi,
  joinBi,
  nameOf,
  spellBi,
  successesBi,
  type Bi,
} from './text';
import { CombatTx } from './tx';

const KIND_NAMES = {
  attack: 'ataque',
  damage: 'daño',
  save: 'salvación',
  check: 'prueba',
} as const;

const KIND_NAMES_EN = {
  attack: 'attack',
  damage: 'damage',
  save: 'saving throw',
  check: 'check',
} as const;

/** La etiqueta sin el tipo de tirada: "Salvación de Constitución" -> "Constitución". */
function stripKind(label: string, kind: 'save' | 'check'): string {
  const rest = label.replace(new RegExp(`^${KIND_NAMES[kind]}(\\s+de)?\\s+`, 'i'), '').trim();
  return rest === '' ? label : rest;
}

/**
 * "salvación de Constitución", "prueba de Atletismo", "ataque con Espada larga": sin repetir el
 * tipo. Sin `labelEn`, la frase en inglés usa la etiqueta en español.
 */
function describeRoll(
  kind: keyof typeof KIND_NAMES,
  label: string | undefined,
  labelEn: string | undefined,
): Bi {
  const word = KIND_NAMES[kind];
  const wordEn = KIND_NAMES_EN[kind];
  if (label === undefined) {
    return bi(word, labelEn === undefined ? wordEn : describeRollEn(kind, labelEn));
  }
  if (kind === 'attack' || kind === 'damage') {
    return bi(`${word} con ${label}`, describeRollEn(kind, labelEn ?? label));
  }
  const rest = stripKind(label, kind);
  return bi(`${word} de ${rest}`, describeRollEn(kind, labelEn ?? rest));
}

/** "Wisdom saving throw", "Athletics check", "attack with Longsword". */
function describeRollEn(kind: keyof typeof KIND_NAMES, label: string): string {
  const word = KIND_NAMES_EN[kind];
  if (kind === 'attack' || kind === 'damage') return `${word} with ${label}`;
  const extra = kind === 'save' ? 'saving throws?|save' : 'check';
  const rest = label
    .replace(new RegExp(`^(${extra})(\\s*:|\\s+of)?\\s+`, 'i'), '')
    .replace(new RegExp(`(^|\\s+)(${extra})$`, 'i'), '')
    .trim();
  return rest === '' ? word : `${rest} ${word}`;
}

type RollResult = {
  total: number;
  kept?: number;
  rolls?: number[];
  diceTotal?: number;
  formula?: string;
  critical: boolean;
  fumble?: boolean;
  success?: boolean;
  /** Solo con objetivo. La CA nunca se devuelve (§7). */
  hit?: boolean;
  hint?: string;
};

const BONUS_MIN = -30;
const BONUS_MAX = 60;

const checkBonus = (n: number | undefined): number => {
  const b = n ?? 0;
  if (!Number.isInteger(b) || b < BONUS_MIN || b > BONUS_MAX) {
    return fail(`El modificador debe ser un entero entre ${BONUS_MIN} y ${BONUS_MAX}.`);
  }
  return b;
};

/** Modificador de la salvación de `ability` de un combatiente (hoja del PJ o ficha del monstruo). */
export async function saveBonusOf(
  ctx: MutationCtx,
  c: Combatant,
  ability: string,
): Promise<number> {
  if (!isAbilityKey(ability)) return 0;
  const key: AbilityKey = ability;
  if (c.kind === 'pc' && c.characterId !== undefined) {
    const ch = await ctx.db.get('characters', c.characterId);
    return ch === null ? 0 : saveBonus(ch.abilities, key, ch.saveProfs, ch.level);
  }
  if (c.monsterId !== undefined) {
    const m = await ctx.db.get('monsters', c.monsterId);
    if (m !== null) return m.saves?.[key] ?? abilityMod(m.abilities[key]);
  }
  return 0;
}

/** El objetivo de un ataque. Para un jugador, un oculto "no existe" (mismo error). */
async function loadTarget(
  ctx: MutationCtx,
  actor: Actor,
  attacker: Combatant,
  kind: keyof typeof KIND_NAMES,
  targetId: Id<'combatants'>,
): Promise<Combatant> {
  if (kind !== 'attack') return fail('Solo las tiradas de ataque tienen objetivo.');
  const target = await loadCombatant(ctx, actor, targetId);
  if (target._id === attacker._id) return fail('No puedes atacarte a ti mismo.');
  if (target.retired === true) return fail('El objetivo está retirado del combate.');
  if (target.dead === true) return fail('El objetivo está muerto.');
  if (target.defeated) return fail('El objetivo está derrotado.');
  return target;
}

/* ------------------------------------------------------------------ */
/* roll (§4.7, §6.1, §10.4)                                            */
/* ------------------------------------------------------------------ */

export const rollArgs = {
  encounterId: v.id('encounters'),
  combatantId: v.id('combatants'),
  kind: v.union(v.literal('attack'), v.literal('damage'), v.literal('save'), v.literal('check')),
  label: v.optional(v.string()),
  // La misma etiqueta con los términos en inglés (§9.3), para el registro.
  labelEn: v.optional(v.string()),
  // Modificador del d20 (ataque, salvación, prueba).
  bonus: v.optional(v.number()),
  // Ataque: objetivo elegido antes de tirar; el servidor compara con su CA (§4.7).
  targetCombatantId: v.optional(v.id('combatants')),
  // Daño: fórmula (`1d8+3`), crítico y tipo. Con dado físico, `physicalDice` es la suma de los dados.
  formula: v.optional(v.string()),
  critical: v.optional(v.boolean()),
  damageType: v.optional(v.string()),
  physicalDice: v.optional(v.number()),
  // Salvación o prueba contra una CD.
  dc: v.optional(v.number()),
  // Ataque fuera de turno: gasta la reacción al tirar (§6.11).
  useReaction: v.optional(v.boolean()),
  ...d20Args,
};

export async function rollAction(ctx: MutationCtx, args: ObjectType<typeof rollArgs>) {
  const actor = await loadActor(ctx, args.encounterId);
  requireActive(actor);
  const c = await loadCombatant(ctx, actor, args.combatantId);
  await requireMasterOrOwner(ctx, actor, c);
  if (!actor.isMaster && hasPending(c, 'death')) {
    return fail('Antes debes tirar la salvación contra muerte.');
  }
  if (args.useReaction === true) {
    if (args.kind !== 'attack') return fail('Solo un ataque puede gastar la reacción.');
    requireRounds(actor);
  }
  const target =
    args.targetCombatantId === undefined
      ? null
      : await loadTarget(ctx, actor, c, args.kind, args.targetCombatantId);
  const label = args.label?.trim().slice(0, 60) || undefined;
  const labelEn = args.labelEn?.trim().slice(0, 60) || undefined;
  const source = args.source ?? 'app';
  const who = nameOf(c);
  const what = describeRoll(args.kind, label, labelEn);
  const origin = SOURCE_BI[source];
  let privateText: Bi;
  let publicBody: Bi;
  let payload: Record<string, unknown>;
  let result: RollResult;

  if (args.kind === 'damage') {
    const formula = args.formula === undefined ? null : normalizeDamage(args.formula);
    if (formula === null) return fail('La fórmula de daño no es válida.');
    const critical = args.critical === true;
    let roll;
    if (source === 'physical') {
      const err = validatePhysicalDamage(formula, args.physicalDice ?? NaN, critical);
      if (err !== null) return fail(err);
      roll = physicalDamage(formula, args.physicalDice!, critical);
    } else {
      roll = rollDamage(formula, rng, critical)!;
    }
    const type = args.damageType?.trim().slice(0, 30) || undefined;
    payload = {
      combatantId: c._id,
      kind: 'damage',
      source,
      label,
      labelEn,
      formula: roll.formula,
      diceTotal: roll.diceTotal,
      flat: roll.flat,
      total: roll.total,
      critical,
      damageType: type,
    };
    privateText = bi(
      `${who.es}: ${what.es}, ${roll.total}${type ? ` de daño${damageText(type)}` : ''} (${roll.formula}${critical ? ', crítico' : ''}; ${origin.es}).`,
      `${who.en}: ${what.en}, ${roll.total}${type ? `${damageTypeEn(type)} damage` : ''} (${roll.formula}${critical ? ', Critical Hit' : ''}; ${origin.en}).`,
    );
    publicBody = bi(
      `${who.es}: ${what.es}, ${roll.total}${critical ? ' (crítico)' : ''} (${origin.es}).`,
      `${who.en}: ${what.en}, ${roll.total}${critical ? ' (Critical Hit)' : ''} (${origin.en}).`,
    );
    result = {
      total: roll.total,
      diceTotal: roll.diceTotal,
      formula: roll.formula,
      critical,
      hint: critical && source === 'physical' ? 'Tira el doble de dados.' : undefined,
    };
  } else {
    const bonus = checkBonus(args.bonus);
    const d20 = resolveD20(args);
    const total = d20.kept + bonus;
    const attack = args.kind === 'attack';
    const critical = attack && isCritical(d20.kept);
    const fumble = attack && isFumble(d20.kept);
    const dc = args.dc;
    if (dc !== undefined && (!Number.isInteger(dc) || dc < 1 || dc > 40)) {
      return fail('La CD debe ser un entero entre 1 y 40.');
    }
    const success = dc === undefined || attack ? undefined : saveSucceeds(total, dc);
    // 1 natural siempre falla y 20 natural siempre acierta.
    const hit = target === null ? undefined : !fumble && (critical || total >= target.ac);
    payload = {
      combatantId: c._id,
      kind: args.kind,
      source,
      label,
      labelEn,
      mode: d20.mode,
      rolls: d20.rolls,
      kept: d20.kept,
      bonus,
      total,
      critical,
      fumble,
      dc,
      success,
      targetCombatantId: target?._id,
      hit,
    };
    const crit = critical ? bi(' ¡Crítico!', ' Critical Hit!') : NOTHING;
    const verdict =
      success === undefined
        ? NOTHING
        : success
          ? bi(' Supera la CD.', ' Meets the DC.')
          : bi(' No supera la CD.', ' Does not meet the DC.');
    const die = describeD20(d20);
    const vs =
      target === null
        ? NOTHING
        : bi(` contra ${nameOf(target).es}`, ` against ${nameOf(target).en}`);
    // Con pifia no se repite que falla: el texto de la pifia ya lo dice.
    const outcome =
      hit === undefined || fumble
        ? NOTHING
        : hit
          ? bi(' Acierta.', ' Hits.')
          : bi(' Falla.', ' Misses.');
    // Si el objetivo está oculto, el texto público omite objetivo y resultado (§7).
    const shown = target !== null && !target.hidden;
    privateText = joinBi([
      bi(
        `${who.es}: ${what.es}${vs.es}, ${total} (d20 ${die.es} ${signed(bonus)}; ${origin.es}).`,
        `${who.en}: ${what.en}${vs.en}, ${total} (d20 ${die.en} ${signed(bonus)}; ${origin.en}).`,
      ),
      crit,
      fumble ? bi(' Pifia: falla automáticamente.', ' Natural 1: automatic miss.') : NOTHING,
      verdict,
      outcome,
      target === null ? NOTHING : bi(` (CA ${target.ac})`, ` (AC ${target.ac})`),
    ]);
    publicBody = joinBi([
      bi(
        `${who.es}: ${what.es}${shown ? vs.es : ''}, ${total} (${origin.es}).`,
        `${who.en}: ${what.en}${shown ? vs.en : ''}, ${total} (${origin.en}).`,
      ),
      crit,
      fumble ? bi(' Pifia.', ' Natural 1.') : NOTHING,
      shown ? outcome : NOTHING,
    ]);
    result = {
      kept: d20.kept,
      rolls: d20.rolls,
      total,
      critical,
      fumble,
      success,
      hit,
      // Con dado físico, un crítico pide tirar el doble de dados de daño.
      hint: critical && source === 'physical' ? 'Tira el doble de dados.' : undefined,
    };
  }

  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  if (args.useReaction === true) {
    const note = await spendReaction(tx, c);
    privateText = joinBi([privateText, note]);
    publicBody = joinBi([publicBody, note]);
  }
  const eventId = await tx.log({
    type: 'roll',
    subjectCombatantId: c._id,
    payload,
    // Las tiradas de monstruos son privadas (§6.10).
    publicText: c.kind === 'monster' ? undefined : pub(c, publicBody),
    privateText,
  });
  return { eventId, ...result };
}

/* ------------------------------------------------------------------ */
/* resolvePending (§6.6, §6.7, §6.10)                                  */
/* ------------------------------------------------------------------ */

export const resolvePendingArgs = {
  combatantId: v.id('combatants'),
  kind: v.union(v.literal('concentration'), v.literal('death'), v.literal('condition')),
  conditionId: v.optional(v.id('combatantConditions')),
  // Solo el Master: sustituye el modificador calculado de la hoja o ficha.
  bonus: v.optional(v.number()),
  ...d20Args,
};

export async function resolvePendingAction(
  ctx: MutationCtx,
  args: ObjectType<typeof resolvePendingArgs>,
) {
  const first = await ctx.db.get('combatants', args.combatantId);
  if (first === null) return fail(MSG.combatantNotFound);
  const actor = await loadActor(ctx, first.encounterId);
  requireActive(actor);
  const c = await loadCombatant(ctx, actor, args.combatantId);
  await requireMasterOrOwner(ctx, actor, c);
  const entry = (c.pending ?? []).find(
    (p) => p.kind === args.kind && (p.kind !== 'condition' || p.conditionId === args.conditionId),
  );
  if (entry === undefined) return fail('No hay ninguna tirada pendiente de ese tipo.');
  const all = await combatantsOf(ctx, c.encounterId);
  const tx = new CombatTx(ctx, actor.encounter, actor.userId);

  if (entry.kind === 'death') {
    const d20 = resolveD20(args, true);
    const r = resolveDeathSave(c.deathSaves, d20.kept);
    const patch: Partial<Combatant> = {
      deathSaves: r.saves,
      stable: flag(r.stable),
      dead: flag(r.dead),
      pending: r.dead ? undefined : pendingWithout(c.pending, (p) => p.kind === 'death'),
    };
    if (r.revived) patch.hp = 1;
    await tx.patch('combatants', c._id, patch);
    if (r.revived) await clearUnconscious(tx, c);
    if (r.dead) await addUnconscious(tx, c);
    const who = nameOf(c);
    const verb =
      r.outcome === 'success'
        ? bi('supera', 'succeeds on')
        : r.outcome === 'criticalFailure'
          ? bi('falla de forma crítica (1 natural, dos fallos)', 'critically fails')
          : bi('falla', 'fails');
    const critNote = r.outcome === 'criticalFailure' ? 'natural 1, two failures; ' : '';
    const s = successesBi(r.saves.successes);
    const f = failuresBi(r.saves.failures);
    const text =
      r.outcome === 'revive'
        ? bi(
            `${who.es} saca un 20 natural en la salvación contra muerte: recupera 1 PV y recobra el conocimiento.`,
            `${who.en} rolls a natural 20 on the Death Saving Throw, regains 1 HP, and regains consciousness.`,
          )
        : bi(
            `${who.es} ${verb.es} la salvación contra muerte (${s.es}, ${f.es}).${r.stable ? ' Queda estable.' : ''}${r.dead ? ' Muere.' : ''}`,
            `${who.en} ${verb.en} the Death Saving Throw (${critNote}${s.en}, ${f.en}).${r.stable ? ` ${who.en} is now Stable.` : ''}${r.dead ? ` ${who.en} dies.` : ''}`,
          );
    const eventId = await tx.log({
      type: 'pending_resolved',
      subjectCombatantId: c._id,
      payload: { combatantId: c._id, kind: 'death', source: d20.source, kept: d20.kept, ...r },
      publicText: pub(c, text),
      privateText: bi(
        `${text.es} (d20 ${d20.kept}; ${SOURCE_BI[d20.source].es}).`,
        `${text.en} (d20 ${d20.kept}; ${SOURCE_BI[d20.source].en}).`,
      ),
    });
    return {
      eventId,
      outcome: r.outcome,
      kept: d20.kept,
      deathSaves: r.saves,
      stable: r.stable,
      dead: r.dead,
      revived: r.revived,
    };
  }

  // Concentración y salvación de un estado: d20 + modificador de la salvación.
  const ability = entry.kind === 'concentration' ? 'con' : entry.ability;
  const dc = entry.dc;
  const d20 = resolveD20(args);
  const computed = await saveBonusOf(ctx, c, ability);
  const bonus = actor.isMaster && args.bonus !== undefined ? checkBonus(args.bonus) : computed;
  const total = d20.kept + bonus;
  const success = saveSucceeds(total, dc);
  const die = describeD20(d20);
  const origin = SOURCE_BI[d20.source];
  const abilityName = ABILITY_BI[ability] ?? bi(ability, ability);
  const saveLine = bi(
    ` Salvación de ${abilityName.es} (d20 ${die.es} ${signed(bonus)} = ${total} contra CD ${dc}; ${origin.es}).`,
    ` ${abilityName.en} saving throw (d20 ${die.en} ${signed(bonus)} = ${total} vs. DC ${dc}; ${origin.en}).`,
  );
  const who = nameOf(c);

  if (entry.kind === 'concentration') {
    const spell = c.concentration ?? entry.spell;
    const patch: Partial<Combatant> = success
      ? { pending: pendingWithout(c.pending, (p) => p.kind === 'concentration') }
      : concentrationEndPatch(c);
    await tx.patch('combatants', c._id, patch);
    if (!success) await orphanDependents(tx, c._id, all);
    const named = spell ? await spellBi(ctx, c, spell) : null;
    const onEs = named === null ? '' : ` en ${named.es}`;
    const onEn = named === null ? '' : ` on ${named.en}`;
    const text = success
      ? bi(
          `${who.es} mantiene la concentración${onEs}.`,
          `${who.en} maintains Concentration${onEn}.`,
        )
      : bi(`${who.es} pierde la concentración${onEs}.`, `${who.en} loses Concentration${onEn}.`);
    const eventId = await tx.log({
      type: 'pending_resolved',
      subjectCombatantId: c._id,
      payload: {
        combatantId: c._id,
        kind: 'concentration',
        source: d20.source,
        kept: d20.kept,
        bonus,
        total,
        dc,
        success,
      },
      publicText: pub(c, text),
      privateText: joinBi([text, saveLine]),
    });
    return { eventId, kept: d20.kept, total, dc, success };
  }

  // Salvación de un estado con duración "hasta que pase una salvación".
  const cond = await ctx.db.get('combatantConditions', entry.conditionId);
  const condName = cond === null ? null : conditionBi(cond.conditionKey, cond.custom);
  const condEs = condName?.es ?? 'el estado';
  const condEn = condName === null ? 'the condition' : `the ${condName.en} condition`;
  await tx.patch('combatants', c._id, {
    pending: pendingWithout(
      c.pending,
      (p) => p.kind === 'condition' && p.conditionId === entry.conditionId,
    ),
  });
  if (success && cond !== null && cond.removed !== true)
    await removeCondition(tx, cond as Doc<'combatantConditions'>);
  const text = success
    ? bi(
        `${who.es} supera la salvación y se libra de ${condEs}.`,
        `${who.en} succeeds on the saving throw and ends ${condEn}.`,
      )
    : bi(
        `${who.es} falla la salvación y sigue con ${condEs}.`,
        `${who.en} fails the saving throw and still has ${condEn}.`,
      );
  const eventId = await tx.log({
    type: 'pending_resolved',
    subjectCombatantId: c._id,
    payload: {
      combatantId: c._id,
      kind: 'condition',
      conditionId: entry.conditionId,
      source: d20.source,
      kept: d20.kept,
      bonus,
      total,
      dc,
      success,
    },
    publicText: pub(c, text),
    privateText: joinBi([text, saveLine]),
  });
  return { eventId, kept: d20.kept, total, dc, success };
}
