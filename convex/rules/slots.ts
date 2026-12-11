/**
 * Espacios de conjuro (ESPECIFICACION §6.8). Reglas puras.
 */
export type Slots = Record<string, { total: number; used: number }>;

export const SPELL_LEVEL_MAX = 9;

export type SpendResult =
  { ok: true; slots: Slots; spent: number | null } | { ok: false; error: string };

/** Niveles de espacio disponibles para lanzar un conjuro de `spellLevel` (el suyo o superiores). */
export function availableCastLevels(slots: Slots, spellLevel: number): number[] {
  if (spellLevel === 0) return [];
  const out: number[] = [];
  for (let l = spellLevel; l <= SPELL_LEVEL_MAX; l++) {
    const s = slots[String(l)];
    if (s !== undefined && s.used < s.total) out.push(l);
  }
  return out;
}

/**
 * Gasta el espacio para lanzar un conjuro de `spellLevel`. Los trucos (nivel 0) son gratis.
 * `castLevel` permite lanzar a nivel superior; por defecto, el del conjuro.
 */
export function spendSlot(slots: Slots, spellLevel: number, castLevel?: number): SpendResult {
  if (spellLevel === 0) return { ok: true, slots, spent: null };
  const level = castLevel ?? spellLevel;
  if (!Number.isInteger(level) || level < spellLevel || level > SPELL_LEVEL_MAX) {
    return {
      ok: false,
      error: `El conjuro es de nivel ${spellLevel}: el espacio debe ser de nivel ${spellLevel} a ${SPELL_LEVEL_MAX}.`,
    };
  }
  const slot = slots[String(level)];
  if (slot === undefined || slot.used >= slot.total) {
    return { ok: false, error: `No quedan espacios de conjuro de nivel ${level}.` };
  }
  return {
    ok: true,
    slots: { ...slots, [String(level)]: { total: slot.total, used: slot.used + 1 } },
    spent: level,
  };
}
