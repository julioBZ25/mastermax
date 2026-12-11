/**
 * Turnos y rondas (ESPECIFICACION §6.3). Reglas puras.
 */
export type TurnEntry = { id: string; skipped: boolean };

/**
 * Siguiente combatiente que actúa después de `currentId`. Salta a los derrotados,
 * muertos y retirados (`skipped`). Al pasar del último al primero, `wrapped` es
 * `true` (la ronda aumenta). `null` si nadie puede actuar.
 */
export function nextInOrder(
  order: readonly TurnEntry[],
  currentId: string | undefined,
): { id: string; wrapped: boolean } | null {
  const n = order.length;
  if (n === 0) return null;
  const idx = currentId === undefined ? -1 : order.findIndex((e) => e.id === currentId);
  for (let k = 1; k <= n; k++) {
    const raw = idx + k;
    const entry = order[raw % n]!;
    if (!entry.skipped) return { id: entry.id, wrapped: idx >= 0 && raw >= n };
  }
  return null;
}

/** Primer combatiente que actúa (ronda 1). */
export function firstInOrder(order: readonly TurnEntry[]): string | null {
  return order.find((e) => !e.skipped)?.id ?? null;
}
