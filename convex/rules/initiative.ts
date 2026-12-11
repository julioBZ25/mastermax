/**
 * Iniciativa y orden de turnos (ESPECIFICACION §6.2). Reglas puras.
 */
export type InitEntry = {
  id: string;
  kind: 'pc' | 'monster';
  /** Total (d20 + mod.). `undefined` hasta que se tira. */
  initiative?: number;
  initMod: number;
  /** Posición fijada a mano por el Master (§6.10). */
  sortOverride?: number;
  /** Orden de creación, para un desempate estable. */
  created: number;
};

export const initiativeTotal = (d20: number, mod: number) => d20 + mod;

/**
 * Orden natural: mayor total; empate: mayor modificador; luego los PJ antes que
 * los monstruos; y al final el orden de creación (§6.3: lo decide el Master arrastrando).
 * Sin iniciativa va al final.
 */
export function compareNatural(a: InitEntry, b: InitEntry): number {
  const ai = a.initiative ?? Number.NEGATIVE_INFINITY;
  const bi = b.initiative ?? Number.NEGATIVE_INFINITY;
  if (ai !== bi) return bi > ai ? 1 : -1;
  if (a.initMod !== b.initMod) return b.initMod - a.initMod;
  if (a.kind !== b.kind) return a.kind === 'pc' ? -1 : 1;
  return a.created - b.created;
}

/**
 * Orden del combate. Si TODOS tienen `sortOverride` manda el orden manual;
 * si no, el natural (el servidor mantiene "todos o ninguno").
 */
export function orderCombatants<T extends InitEntry>(list: readonly T[]): T[] {
  const allOverridden = list.length > 0 && list.every((c) => c.sortOverride !== undefined);
  const sorted = [...list];
  if (allOverridden) {
    return sorted.sort((a, b) => a.sortOverride! - b.sortOverride! || a.created - b.created);
  }
  return sorted.sort(compareNatural);
}

/** Quién aún no tiene iniciativa. */
export const withoutInitiative = <T extends InitEntry>(list: readonly T[]): T[] =>
  list.filter((c) => c.initiative === undefined);

/**
 * Posición donde entra `entry` en un orden ya fijado (§6.2): delante del primero al que
 * le gana en el orden natural; si a ninguno, al final.
 */
export function insertionIndex(order: readonly InitEntry[], entry: InitEntry): number {
  const idx = order.findIndex((o) => compareNatural(entry, o) < 0);
  return idx === -1 ? order.length : idx;
}

/** `sortOverride` = posición, a partir de una lista de ids en el orden deseado. */
export function overridesFromOrder(ids: readonly string[]): Map<string, number> {
  return new Map(ids.map((id, i) => [id, i]));
}
