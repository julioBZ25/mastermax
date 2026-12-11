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

/** Tira la fórmula con `random` (0 ≤ r < 1). `null` si no es válida. */
export function rollDice(formula: string, random: () => number = Math.random): number | null {
  const terms = parseDice(formula);
  if (terms === null) return null;
  let total = 0;
  for (const t of terms) {
    if (t.kind === 'flat') total += t.sign * t.value;
    else for (let i = 0; i < t.count; i++) total += t.sign * (1 + Math.floor(random() * t.faces));
  }
  return total;
}
