import { cryptoRandomInt, rollDie, type Rng } from './random';
import { normalizeDamage } from './sheet';

/**
 * Dados (reglas puras, sin base de datos). Acepta las mismas fórmulas que
 * `normalizeDamage` (`3d6`, `8d10+24`, `2d8+1d4-1`).
 */
export type DiceTerm =
  | { kind: 'dice'; sign: 1 | -1; count: number; faces: number }
  | { kind: 'flat'; sign: 1 | -1; value: number };

export function parseDice(formula: string): DiceTerm[] | null {
  const norm = normalizeDamage(formula);
  if (norm === null) return null;
  const terms: DiceTerm[] = [];
  for (const m of norm.matchAll(/([+-]?)(\d+)(?:d(\d+))?/g)) {
    const sign = m[1] === '-' ? -1 : 1;
    if (m[3] === undefined) terms.push({ kind: 'flat', sign, value: Number(m[2]) });
    else terms.push({ kind: 'dice', sign, count: Number(m[2]), faces: Number(m[3]) });
  }
  return terms;
}

/** Mínimo y máximo posibles de la fórmula (para validar tiradas). `null` si no es válida. */
export function diceRange(formula: string): { min: number; max: number } | null {
  const terms = parseDice(formula);
  if (terms === null) return null;
  let min = 0;
  let max = 0;
  for (const t of terms) {
    if (t.kind === 'flat') {
      min += t.sign * t.value;
      max += t.sign * t.value;
    } else if (t.sign === 1) {
      min += t.count;
      max += t.count * t.faces;
    } else {
      min -= t.count * t.faces;
      max -= t.count;
    }
  }
  return { min, max };
}

/** Tira la fórmula con `rng` (por defecto, el generador criptográfico). `null` si no es válida. */
export function rollDice(formula: string, rng: Rng = cryptoRandomInt): number | null {
  const terms = parseDice(formula);
  if (terms === null) return null;
  let total = 0;
  for (const t of terms) {
    if (t.kind === 'flat') total += t.sign * t.value;
    else for (let i = 0; i < t.count; i++) total += t.sign * rollDie(rng, t.faces);
  }
  return total;
}

/* ------------------------------------------------------------------ */
/* §6.1: d20, ventaja, crítico, pifia, dado físico                     */
/* ------------------------------------------------------------------ */

export const ROLL_MODES = ['normal', 'advantage', 'disadvantage'] as const;
export type RollMode = (typeof ROLL_MODES)[number];

/** Cuántos d20 se tiran (o se piden con dado físico). */
export const d20Count = (mode: RollMode): 1 | 2 => (mode === 'normal' ? 1 : 2);

/** Con ventaja se queda el mayor; con desventaja, el menor. */
export function keepD20(mode: RollMode, rolls: readonly number[]): number {
  if (rolls.length !== d20Count(mode)) throw new RangeError('Cantidad de d20 incorrecta.');
  if (mode === 'advantage') return Math.max(...rolls);
  if (mode === 'disadvantage') return Math.min(...rolls);
  return rolls[0]!;
}

export function rollD20(rng: Rng, mode: RollMode): { rolls: number[]; kept: number } {
  const rolls: number[] = [];
  for (let i = 0; i < d20Count(mode); i++) rolls.push(rollDie(rng, 20));
  return { rolls, kept: keepD20(mode, rolls) };
}

/** Dado físico (d20): `null` si es válido; si no, el mensaje para el usuario. */
export function validatePhysicalD20(mode: RollMode, rolls: readonly number[]): string | null {
  const need = d20Count(mode);
  if (rolls.length !== need) {
    return need === 1
      ? 'Escribe el resultado del d20.'
      : 'Con ventaja o desventaja escribe los dos d20.';
  }
  for (const r of rolls) {
    if (!Number.isInteger(r) || r < 1 || r > 20) return 'El d20 debe dar un valor entre 1 y 20.';
  }
  return null;
}

/** 20 natural en un ataque: crítico. 1 natural: pifia (falla automáticamente). */
export const isCritical = (kept: number) => kept === 20;
export const isFumble = (kept: number) => kept === 1;

/** Crítico: se duplica la cantidad de dados, no el modificador. `null` si la fórmula no es válida. */
export function criticalFormula(formula: string): string | null {
  const terms = parseDice(formula);
  if (terms === null) return null;
  return terms
    .map((t, i) => {
      const sign = t.sign === -1 ? '-' : i === 0 ? '' : '+';
      return t.kind === 'flat' ? `${sign}${t.value}` : `${sign}${t.count * 2}d${t.faces}`;
    })
    .join('');
}

/** Rango de la suma de los DADOS (sin el modificador fijo), para validar el dado físico. */
export function diceOnlyRange(formula: string): { min: number; max: number; flat: number } | null {
  const terms = parseDice(formula);
  if (terms === null) return null;
  let min = 0;
  let max = 0;
  let flat = 0;
  for (const t of terms) {
    if (t.kind === 'flat') flat += t.sign * t.value;
    else if (t.sign === 1) {
      min += t.count;
      max += t.count * t.faces;
    } else {
      min -= t.count * t.faces;
      max -= t.count;
    }
  }
  return { min, max, flat };
}

/** Daño con dado físico: la suma de los dados debe caer en el rango de la fórmula (con crítico, la duplicada). */
export function validatePhysicalDamage(
  formula: string,
  diceSum: number,
  critical: boolean,
): string | null {
  const f = critical ? criticalFormula(formula) : formula;
  const range = f === null ? null : diceOnlyRange(f);
  if (range === null) return 'La fórmula de daño no es válida.';
  if (!Number.isInteger(diceSum) || diceSum < range.min || diceSum > range.max) {
    return `La suma de los dados debe estar entre ${range.min} y ${range.max}.`;
  }
  return null;
}

export type DamageRoll = { diceTotal: number; flat: number; total: number; formula: string };

/** Tira el daño con el generador (con crítico, dados duplicados). `null` si la fórmula no es válida. */
export function rollDamage(formula: string, rng: Rng, critical: boolean): DamageRoll | null {
  const f = critical ? criticalFormula(formula) : normalizeDamage(formula);
  if (f === null) return null;
  const range = diceOnlyRange(f);
  if (range === null) return null;
  const total = rollDice(f, rng);
  if (total === null) return null;
  return { diceTotal: total - range.flat, flat: range.flat, total, formula: f };
}

/** Daño con dado físico: la suma de dados que escribió el usuario más el modificador fijo. */
export function physicalDamage(formula: string, diceSum: number, critical: boolean): DamageRoll {
  const f = (critical ? criticalFormula(formula) : normalizeDamage(formula)) ?? formula;
  const flat = diceOnlyRange(f)?.flat ?? 0;
  return { diceTotal: diceSum, flat, total: diceSum + flat, formula: f };
}
