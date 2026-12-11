/**
 * Concentración (ESPECIFICACION §6.7). Reglas puras.
 */
export const CONCENTRATION_DC_MIN = 10;
export const CONCENTRATION_DC_MAX = 30;

/** CD = máx(10, ⌊daño / 2⌋), con tope 30. */
export function concentrationDc(damage: number): number {
  return Math.min(CONCENTRATION_DC_MAX, Math.max(CONCENTRATION_DC_MIN, Math.floor(damage / 2)));
}

/** Una salvación se supera con total ≥ CD. */
export const saveSucceeds = (total: number, dc: number) => total >= dc;
