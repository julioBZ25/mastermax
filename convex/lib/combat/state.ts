import type { Doc, Id } from '../../_generated/dataModel';
import type { QueryCtx } from '../../_generated/server';
import {
  UNCONSCIOUS_KEY,
  breaksConcentration,
  type CondEntry,
  type Duration,
} from '../../rules/conditions';
import type { HpState } from '../../rules/hp';
import { NO_TRAITS, type DamageTraits } from '../../rules/hp';
import { orderCombatants, type InitEntry } from '../../rules/initiative';
import type { TurnEntry } from '../../rules/turns';
import { activeConditions, allActiveConditions } from './access';
import type { CombatTx } from './tx';

export type Combatant = Doc<'combatants'>;
export type Pending = NonNullable<Combatant['pending']>[number];

/** Derrotados, muertos y retirados no tienen turno (§6.3). */
export const isSkipped = (c: Combatant) => c.defeated || c.dead === true || c.retired === true;

export const toInitEntry = (c: Combatant): InitEntry & { doc: Combatant } => ({
  id: c._id,
  kind: c.kind,
  initiative: c.initiative,
  initMod: c.initMod,
  sortOverride: c.sortOverride,
  created: c._creationTime,
  doc: c,
});

/** Orden del combate (iniciativa, desempates y orden manual). */
export const orderOf = (combatants: readonly Combatant[]): Combatant[] =>
  orderCombatants(combatants.map(toInitEntry)).map((e) => e.doc);

export const turnEntries = (order: readonly Combatant[]): TurnEntry[] =>
  order.map((c) => ({ id: c._id, skipped: isSkipped(c) }));

export const hpStateOf = (c: Combatant): HpState => ({
  kind: c.kind,
  hp: c.hp,
  hpMax: c.hpMax,
  hpTemp: c.hpTemp,
  deathSaves: c.deathSaves,
  stable: c.stable === true,
  dead: c.dead === true,
  defeated: c.defeated,
  concentrating: c.concentration !== undefined,
});

/** Resistencias, vulnerabilidades e inmunidades: solo los monstruos las tienen en su ficha. */
export async function traitsOf(ctx: QueryCtx, c: Combatant): Promise<DamageTraits> {
  if (c.kind !== 'monster' || c.monsterId === undefined) return NO_TRAITS;
  const m = await ctx.db.get('monsters', c.monsterId);
  if (m === null) return NO_TRAITS;
  return { resist: m.resist, vuln: m.vuln, immune: m.immune };
}

/** Texto para el registro público: ausente si el sujeto está oculto (§6.10, §7). */
export const pub = (subject: Combatant, text: string): string | undefined =>
  subject.hidden ? undefined : text;

/** Nombre para el texto público; los ocultos nunca se nombran. */
export const publicName = (c: Combatant): string | undefined => (c.hidden ? undefined : c.name);

/* ------------------------------ pendientes ------------------------------ */

const samePending = (a: Pending, b: Pending) =>
  a.kind === b.kind &&
  (a.kind !== 'condition' || (b.kind === 'condition' && a.conditionId === b.conditionId));

/** Añade o reemplaza (mismo tipo, y mismo estado si es de estado). `undefined` si queda vacío. */
export function pendingWith(list: Pending[] | undefined, item: Pending): Pending[] {
  return [...(list ?? []).filter((p) => !samePending(p, item)), item];
}

export function pendingWithout(
  list: Pending[] | undefined,
  pred: (p: Pending) => boolean,
): Pending[] | undefined {
  const rest = (list ?? []).filter((p) => !pred(p));
  return rest.length === 0 ? undefined : rest;
}

export const hasPending = (c: Combatant, kind: Pending['kind']) =>
  (c.pending ?? []).some((p) => p.kind === kind);

/** Parche que termina la concentración de `c` (y su tirada pendiente). */
export function concentrationEndPatch(c: Combatant): Partial<Combatant> {
  return {
    concentration: undefined,
    pending: pendingWithout(c.pending, (p) => p.kind === 'concentration'),
  };
}

/** Marca los estados que dependían de la concentración de `casterId` para que el Master decida (§6.7). */
export async function orphanDependents(
  tx: CombatTx,
  casterId: Id<'combatants'>,
  combatants: readonly Combatant[],
): Promise<string[]> {
  const names: string[] = [];
  for (const cond of await allActiveConditions(tx.ctx, combatants)) {
    if (
      cond.fromConcentration === true &&
      cond.sourceCombatantId === casterId &&
      cond.orphaned !== true
    ) {
      await tx.patch('combatantConditions', cond._id, { orphaned: true });
      names.push(cond._id);
    }
  }
  return names;
}

/* ------------------------------- estados -------------------------------- */

export const asDuration = (d: Doc<'combatantConditions'>['duration']): Duration => d;

export const toCondEntry = (c: Doc<'combatantConditions'>): CondEntry => ({
  id: c._id,
  combatantId: c.combatantId,
  duration: c.duration,
});

/** Quita un estado sin borrarlo (Deshacer conserva los ids). */
export async function removeCondition(tx: CombatTx, cond: Doc<'combatantConditions'>) {
  await tx.patch('combatantConditions', cond._id, { removed: true });
}

/** Añade Inconsciente si no lo tiene (0 PV de un PJ, §6.5). */
export async function addUnconscious(tx: CombatTx, c: Combatant) {
  const have = await activeConditions(tx.ctx, c._id);
  if (have.some((x) => x.conditionKey === UNCONSCIOUS_KEY)) return;
  await tx.insert('combatantConditions', {
    combatantId: c._id,
    conditionKey: UNCONSCIOUS_KEY,
    duration: { kind: 'none' },
  });
}

/** Quita Inconsciente (curar a un PJ con 0 PV, §6.5). */
export async function clearUnconscious(tx: CombatTx, c: Combatant) {
  for (const x of await activeConditions(tx.ctx, c._id)) {
    if (x.conditionKey === UNCONSCIOUS_KEY) await removeCondition(tx, x);
  }
}

export { breaksConcentration };

/** "5 de daño", "1 fallo"… */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Los booleanos opcionales se guardan solo cuando son verdaderos (el estado "limpio" no lleva el campo). */
export const flag = (b: boolean): true | undefined => (b ? true : undefined);

export const SOURCE_TEXT = { app: 'dado de la app', physical: 'dado físico' } as const;
