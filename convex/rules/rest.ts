/**
 * Descansos (ESPECIFICACION §6.13, SRD 5.2.1). Reglas puras: las usan el servidor
 * (para escribir las hojas) y sus tests.
 */
import { needsClassLabel, rechargeCounters, type Counter } from './counters';
import { abilityMod, type HitDieType } from './sheet';

export type RestKind = 'short' | 'long';
export type Pool = Record<string, { total: number; used: number }>;
export type DieSpent = { die: string; roll: number; healed: number; source: 'app' | 'physical' };

/** Lo que un descanso puede cambiar de una hoja. */
export type RestState = {
  hp: number;
  hpTemp: number;
  hitDice: Pool;
  slots: Pool;
  exhaustion?: number;
  /** §6.14. Ausente si el personaje no tiene: así se siguen comparando los descansos antiguos. */
  counters?: Counter[];
};

export const dieFaces = (die: HitDieType | string) => Number(die.slice(1));

/** PV que recupera un dado de golpe: tirada + modificador de CON, mínimo 1. */
export const healingPerDie = (roll: number, conMod: number) => Math.max(1, roll + conMod);

export const conModifier = (abilities: { con: number }) => abilityMod(abilities.con);

const healedBy = (spent: readonly DieSpent[]) => spent.reduce((sum, d) => sum + d.healed, 0);

export function diceLeft(hitDice: Pool, spent: readonly DieSpent[], die: string): number {
  const pool = hitDice[die];
  if (pool === undefined) return 0;
  return Math.max(0, pool.total - pool.used - spent.filter((d) => d.die === die).length);
}

export const projectedHp = (hp: number, hpMax: number, spent: readonly DieSpent[]) =>
  Math.min(hpMax, hp + healedBy(spent));

/** Queda ese dado y todavía no llegaría a sus PV máximos. */
export const canSpendDie = (
  state: { hp: number; hpMax: number; hitDice: Pool },
  spent: readonly DieSpent[],
  die: string,
) => diceLeft(state.hitDice, spent, die) > 0 && state.hp + healedBy(spent) < state.hpMax;

/** Muerto: tres fallos en las salvaciones contra muerte. */
export const isDead = (deathSaves: { failures: number }) => deathSaves.failures >= 3;

/** Para descansar hace falta al menos 1 PV. */
export const canRest = (c: { hp: number; deathSaves: { failures: number } }) =>
  c.hp >= 1 && !isDead(c.deathSaves);

export const canStabilize = (c: { hp: number; deathSaves: { failures: number } }) =>
  c.hp === 0 && !isDead(c.deathSaves);

/** Sin acentos ni mayúsculas, para reconocer clases y especies escritas a mano. */
export const normalizeName = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');

/** "Brujo" (o "Warlock" escrito a mano): solo, o junto a otra clase. */
export function warlockKind(classes: readonly { name: string }[]): 'none' | 'pure' | 'multi' {
  const is = (c: { name: string }) => ['brujo', 'warlock'].includes(normalizeName(c.name));
  if (!classes.some(is)) return 'none';
  return classes.every(is) ? 'pure' : 'multi';
}

/** Recuperación manual (multiclase): por nivel, sin pasar de los espacios gastados. */
export function capPact(chosen: Readonly<Record<string, number>>, slots: Pool) {
  const out: Record<string, number> = {};
  for (const [level, n] of Object.entries(chosen)) {
    const capped = Math.min(Math.floor(n), slots[level]?.used ?? 0);
    if (capped > 0) out[level] = capped;
  }
  return out;
}

const mapPool = (pool: Pool, used: (key: string, p: Pool[string]) => number): Pool =>
  Object.fromEntries(
    Object.entries(pool).map(([key, p]) => [key, { total: p.total, used: used(key, p) }]),
  );

export function shortRestResult(
  state: RestState,
  input: {
    hpMax: number;
    classes: readonly { name: string }[];
    spent: readonly DieSpent[];
    pact?: Readonly<Record<string, number>>;
  },
): RestState {
  const warlock = warlockKind(input.classes);
  const pact = warlock === 'multi' ? capPact(input.pact ?? {}, state.slots) : {};
  return {
    ...state,
    // Nunca baja los PV, aunque la hoja ya pasara del máximo.
    hp: Math.max(state.hp, projectedHp(state.hp, input.hpMax, input.spent)),
    hitDice: mapPool(state.hitDice, (die, p) =>
      Math.min(p.total, p.used + input.spent.filter((d) => d.die === die).length),
    ),
    slots: mapPool(state.slots, (level, p) =>
      warlock === 'pure' ? 0 : p.used - (pact[level] ?? 0),
    ),
    ...(state.counters === undefined
      ? {}
      : { counters: rechargeCounters(state.counters, 'short') }),
  };
}

export function longRestResult(state: RestState, hpMax: number): RestState {
  return {
    ...state,
    hp: hpMax,
    hpTemp: 0,
    hitDice: mapPool(state.hitDice, () => 0),
    slots: mapPool(state.slots, () => 0),
    ...(state.counters === undefined ? {} : { counters: rechargeCounters(state.counters, 'long') }),
    ...(state.exhaustion === undefined ? {} : { exhaustion: Math.max(0, state.exhaustion - 1) }),
  };
}

/** Qué cambió, sin frases: cada pantalla lo redacta en su idioma. */
export type RestChange =
  | { kind: 'hp'; from: number; to: number }
  | { kind: 'hpTemp'; lost: number }
  | { kind: 'diceSpent'; die: string; n: number }
  | { kind: 'diceRecovered'; die: string; n: number }
  | { kind: 'slots'; level: number; n: number }
  | { kind: 'exhaustion'; from: number; to: number }
  // `withClass`: hay que decir de qué clase es (dos "Canalizar divinidad").
  | { kind: 'counter'; name: string; key?: string; withClass: boolean; n: number };

const dieOrder = (a: string, b: string) => dieFaces(a) - dieFaces(b);

export function restChanges(
  before: RestState,
  after: RestState,
  classes: readonly { name: string; level: number }[] = [],
): RestChange[] {
  const out: RestChange[] = [];
  if (before.hp !== after.hp) out.push({ kind: 'hp', from: before.hp, to: after.hp });
  for (const die of Object.keys(after.hitDice).sort(dieOrder)) {
    const n = (before.hitDice[die]?.used ?? 0) - after.hitDice[die]!.used;
    if (n > 0) out.push({ kind: 'diceRecovered', die, n });
    if (n < 0) out.push({ kind: 'diceSpent', die, n: -n });
  }
  for (const level of Object.keys(after.slots).sort()) {
    const n = (before.slots[level]?.used ?? 0) - after.slots[level]!.used;
    if (n > 0) out.push({ kind: 'slots', level: Number(level), n });
  }
  for (const c of after.counters ?? []) {
    const n = (before.counters?.find((b) => b.id === c.id)?.used ?? 0) - c.used;
    if (n <= 0) continue;
    const key = c.key === undefined ? {} : { key: c.key };
    out.push({
      kind: 'counter',
      name: c.name,
      ...key,
      withClass: needsClassLabel(c.key, classes),
      n,
    });
  }
  const from = before.exhaustion ?? 0;
  const to = after.exhaustion ?? 0;
  if (from !== to) out.push({ kind: 'exhaustion', from, to });
  if (after.hpTemp < before.hpTemp) {
    out.push({ kind: 'hpTemp', lost: before.hpTemp - after.hpTemp });
  }
  return out;
}

/** Contadores que el descanso cambió. */
const changedCounters = (before: RestState, after: RestState) =>
  (after.counters ?? []).flatMap((a) => {
    const b = before.counters?.find((x) => x.id === a.id);
    return b === undefined || b.used === a.used ? [] : [{ id: a.id, from: b.used, to: a.used }];
  });

/** ¿Siguen como los dejó el descanso? Los que no cambió, o los nuevos, no cuentan. */
export const countersUntouched = (
  current: readonly Counter[],
  before: RestState,
  after: RestState,
) =>
  changedCounters(before, after).every((ch) => current.find((c) => c.id === ch.id)?.used === ch.to);

/** Devuelve solo los gastados que el descanso cambió: nombres y totales editados se quedan. */
export function restoreCounters(
  current: readonly Counter[],
  before: RestState,
  after: RestState,
): Counter[] {
  const changed = changedCounters(before, after);
  return current.map((c) => {
    const ch = changed.find((x) => x.id === c.id);
    return ch === undefined ? c : { ...c, used: Math.min(ch.from, c.total) };
  });
}
