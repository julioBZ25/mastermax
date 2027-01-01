/**
 * Construcción de inversos para Deshacer (ESPECIFICACION §6.9). Reglas puras.
 *
 * Una acción puede cambiar varios documentos. Su inverso es la lista ORDENADA de
 * cambios, cada uno con los valores ANTERIORES de los campos que tocó (o la marca de
 * "creado", para borrarlo). Al deshacer se aplican en orden inverso. Los estados no se
 * borran nunca (se marcan `removed`), así que los ids siguen siendo válidos.
 */
export type FieldsBefore = { set: Record<string, unknown>; unset: string[] };

export type Change =
  | { op: 'patch'; table: string; id: string; before: FieldsBefore }
  | { op: 'insert'; table: string; id: string }
  // §6.14: usos de un rasgo. Se revierte la diferencia, sin pisar ediciones de la hoja.
  | { op: 'counter'; table: 'characters'; id: string; counterId: string; delta: number };

export type Inverse = { v: 1; changes: Change[] };

export const emptyInverse = (): Inverse => ({ v: 1, changes: [] });

/** Igualdad profunda de valores de Convex (JSON). */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a as object).filter(
    (k) => (a as Record<string, unknown>)[k] !== undefined,
  );
  const kb = Object.keys(b as object).filter(
    (k) => (b as Record<string, unknown>)[k] !== undefined,
  );
  if (ka.length !== kb.length) return false;
  return ka.every((k) =>
    sameValue((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
  );
}

/**
 * Valores anteriores de los campos que `patch` realmente cambia. `undefined` en el
 * parche significa "quitar el campo". `null` si no cambia nada.
 */
export function fieldsBefore(
  doc: Record<string, unknown>,
  patch: Record<string, unknown>,
): FieldsBefore | null {
  const before: FieldsBefore = { set: {}, unset: [] };
  for (const [key, next] of Object.entries(patch)) {
    const prev = doc[key];
    if (sameValue(prev, next)) continue;
    if (prev === undefined) before.unset.push(key);
    else before.set[key] = prev;
  }
  return Object.keys(before.set).length === 0 && before.unset.length === 0 ? null : before;
}

/** Parche que restaura los valores anteriores (`undefined` quita el campo). */
export function restorePatch(before: FieldsBefore): Record<string, unknown> {
  const patch: Record<string, unknown> = { ...before.set };
  for (const key of before.unset) patch[key] = undefined;
  return patch;
}

/** Cambios en el orden en que se deben revertir. */
export const revertOrder = (inverse: Inverse): Change[] => [...inverse.changes].reverse();

/** Aplica un parche a un documento en memoria (para probar las reglas). */
export function applyPatch(
  doc: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const out = { ...doc };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete out[k];
    else out[k] = v;
  }
  return out;
}

export function isInverse(value: unknown): value is Inverse {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Inverse).v === 1 &&
    Array.isArray((value as Inverse).changes)
  );
}
