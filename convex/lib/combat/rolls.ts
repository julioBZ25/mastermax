import { v, type ObjectType } from 'convex/values';
import type { Doc } from '../../_generated/dataModel';
import type { MutationCtx } from '../../_generated/server';
import { saveSucceeds } from '../../rules/concentration';
import { conditionName } from '../../rules/conditions';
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
} from './access';
import { damageText } from './damage';
import { d20Args, describeD20, resolveD20, signed } from './d20';
import { rng } from './rng';
import {
  SOURCE_TEXT,
  addUnconscious,
  clearUnconscious,
  concentrationEndPatch,
  flag,
  hasPending,
  orphanDependents,
  pendingWithout,
  plural,
  pub,
  removeCondition,
  type Combatant,
} from './state';
import { CombatTx } from './tx';

const ABILITY_NAMES: Record<string, string> = {
  str: 'Fuerza',
  dex: 'Destreza',
  con: 'Constitución',
  int: 'Inteligencia',
  wis: 'Sabiduría',
  cha: 'Carisma',
};

const KIND_NAMES = {
  attack: 'ataque',
  damage: 'daño',
  save: 'salvación',
  check: 'prueba',
} as const;

/** "salvación de Constitución", "prueba de Atletismo", "ataque con Espada larga": sin repetir el tipo. */
function describeRoll(kind: keyof typeof KIND_NAMES, label: string | undefined): string {
  const word = KIND_NAMES[kind];
  if (label === undefined) return word;
  if (kind === 'attack') return `${word} con ${label}`;
  if (kind === 'damage') return `${word} con ${label}`;
  const rest = label.replace(new RegExp(`^${word}(\\s+de)?\\s+`, 'i'), '').trim();
  return `${word} de ${rest === '' ? label : rest}`;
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

/* ------------------------------------------------------------------ */
/* roll (§4.7, §6.1, §10.4)                                            */
/* ------------------------------------------------------------------ */

export const rollArgs = {
  encounterId: v.id('encounters'),
  combatantId: v.id('combatants'),
  kind: v.union(v.literal('attack'), v.literal('damage'), v.literal('save'), v.literal('check')),
  label: v.optional(v.string()),
  // Modificador del d20 (ataque, salvación, prueba).
  bonus: v.optional(v.number()),
  // Daño: fórmula (`1d8+3`), crítico y tipo. Con dado físico, `physicalDice` es la suma de los dados.
  formula: v.optional(v.string()),
  critical: v.optional(v.boolean()),
  damageType: v.optional(v.string()),
  physicalDice: v.optional(v.number()),
  // Salvación o prueba contra una CD.
  dc: v.optional(v.number()),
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
  const label = args.label?.trim().slice(0, 60) || undefined;
  const source = args.source ?? 'app';
  const what = describeRoll(args.kind, label);
  const origin = SOURCE_TEXT[source];
  let privateText: string;
  let publicBody: string;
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
      formula: roll.formula,
      diceTotal: roll.diceTotal,
      flat: roll.flat,
      total: roll.total,
      critical,
      damageType: type,
    };
    privateText = `${c.name}: ${what}, ${roll.total}${type ? ` de daño${damageText(type)}` : ''} (${roll.formula}${critical ? ', crítico' : ''}; ${origin}).`;
    publicBody = `${c.name}: ${what}, ${roll.total}${critical ? ' (crítico)' : ''} (${origin}).`;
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
    payload = {
      combatantId: c._id,
      kind: args.kind,
      source,
      label,
      mode: d20.mode,
      rolls: d20.rolls,
      kept: d20.kept,
      bonus,
      total,
      critical,
      fumble,
      dc,
      success,
    };
    const flags = `${critical ? ' ¡Crítico!' : ''}${fumble ? ' Pifia: falla automáticamente.' : ''}${
      success === undefined ? '' : success ? ' Supera la CD.' : ' No supera la CD.'
    }`;
    privateText = `${c.name}: ${what}, ${total} (d20 ${describeD20(d20)} ${signed(bonus)}; ${origin}).${flags}`;
    publicBody = `${c.name}: ${what}, ${total} (${origin}).${critical ? ' ¡Crítico!' : ''}${fumble ? ' Pifia.' : ''}`;
    result = {
      kept: d20.kept,
      rolls: d20.rolls,
      total,
      critical,
      fumble,
      success,
      // Con dado físico, un crítico pide tirar el doble de dados de daño.
      hint: critical && source === 'physical' ? 'Tira el doble de dados.' : undefined,
    };
  }

  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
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
    const text =
      r.outcome === 'revive'
        ? `${c.name} saca un 20 natural en la salvación contra muerte: recupera 1 PV y recobra el conocimiento.`
        : `${c.name} ${r.outcome === 'success' ? 'supera' : r.outcome === 'criticalFailure' ? 'falla de forma crítica (1 natural, dos fallos)' : 'falla'} la salvación contra muerte (${plural(r.saves.successes, 'éxito', 'éxitos')}, ${plural(r.saves.failures, 'fallo', 'fallos')}).${r.stable ? ' Queda estable.' : ''}${r.dead ? ' Muere.' : ''}`;
    const eventId = await tx.log({
      type: 'pending_resolved',
      subjectCombatantId: c._id,
      payload: { combatantId: c._id, kind: 'death', source: d20.source, kept: d20.kept, ...r },
      publicText: pub(c, text),
      privateText: `${text} (d20 ${d20.kept}; ${SOURCE_TEXT[d20.source]}).`,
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
  const rollText = `(d20 ${describeD20(d20)} ${signed(bonus)} = ${total} contra CD ${dc}; ${SOURCE_TEXT[d20.source]})`;
  const abilityName = ABILITY_NAMES[ability] ?? ability;

  if (entry.kind === 'concentration') {
    const spell = c.concentration ?? entry.spell;
    const patch: Partial<Combatant> = success
      ? { pending: pendingWithout(c.pending, (p) => p.kind === 'concentration') }
      : concentrationEndPatch(c);
    await tx.patch('combatants', c._id, patch);
    if (!success) await orphanDependents(tx, c._id, all);
    const text = success
      ? `${c.name} mantiene la concentración${spell ? ` en ${spell}` : ''}.`
      : `${c.name} pierde la concentración${spell ? ` en ${spell}` : ''}.`;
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
      privateText: `${text} Salvación de ${abilityName} ${rollText}.`,
    });
    return { eventId, kept: d20.kept, total, dc, success };
  }

  // Salvación de un estado con duración "hasta que pase una salvación".
  const cond = await ctx.db.get('combatantConditions', entry.conditionId);
  const condName = cond === null ? 'el estado' : conditionName(cond.conditionKey, cond.custom);
  await tx.patch('combatants', c._id, {
    pending: pendingWithout(
      c.pending,
      (p) => p.kind === 'condition' && p.conditionId === entry.conditionId,
    ),
  });
  if (success && cond !== null && cond.removed !== true)
    await removeCondition(tx, cond as Doc<'combatantConditions'>);
  const text = success
    ? `${c.name} supera la salvación y se libra de ${condName}.`
    : `${c.name} falla la salvación y sigue con ${condName}.`;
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
    privateText: `${text} Salvación de ${abilityName} ${rollText}.`,
  });
  return { eventId, kept: d20.kept, total, dc, success };
}
