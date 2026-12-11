/** Constantes del bestiario compartidas por el servidor y la interfaz (T07). */

export const MONSTER_LIMITS = {
  nameMax: 60,
  acMin: 1,
  acMax: 30,
  hpMin: 1,
  hpMax: 999,
  abilityMin: 1,
  abilityMax: 30,
  shortTextMax: 200,
  featureNameMax: 60,
  featureTextMax: 3000,
  featuresMax: 30,
  listMax: 30,
  listItemMax: 200,
} as const;

/** Valores de desafío (VD) válidos, en el orden del SRD. */
export const CR_VALUES = [
  '0',
  '1/8',
  '1/4',
  '1/2',
  ...Array.from({ length: 30 }, (_, i) => String(i + 1)),
] as const;

/** Puntos de experiencia por VD (tabla del SRD). */
export const CR_XP: Record<string, number> = {
  '0': 10,
  '1/8': 25,
  '1/4': 50,
  '1/2': 100,
  '1': 200,
  '2': 450,
  '3': 700,
  '4': 1100,
  '5': 1800,
  '6': 2300,
  '7': 2900,
  '8': 3900,
  '9': 5000,
  '10': 5900,
  '11': 7200,
  '12': 8400,
  '13': 10000,
  '14': 11500,
  '15': 13000,
  '16': 15000,
  '17': 18000,
  '18': 20000,
  '19': 22000,
  '20': 25000,
  '21': 33000,
  '22': 41000,
  '23': 50000,
  '24': 62000,
  '25': 75000,
  '26': 90000,
  '27': 105000,
  '28': 120000,
  '29': 135000,
  '30': 155000,
};

export const MONSTER_SIZES = [
  'Diminuto',
  'Pequeño',
  'Mediano',
  'Grande',
  'Enorme',
  'Gigantesco',
] as const;

/** "1/8" -> 0.125, "10" -> 10. */
export function crValue(cr: string): number {
  const m = /^(\d+)\/(\d+)$/.exec(cr.trim());
  return m ? Number(m[1]) / Number(m[2]) : Number(cr);
}
