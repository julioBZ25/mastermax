import { fail } from './access';
import {
  ABILITY_KEYS,
  HIT_DIE_TYPES,
  LIMITS,
  SKILL_KEYS,
  isAbilityKey,
  normalizeDamage,
  type Abilities,
} from '../rules/sheet';

/** Validaciones del editor de personaje (T05). Todas lanzan `ConvexError` en español. */

function int(value: number, label: string, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    return fail(`${label} debe ser un número entero entre ${min} y ${max}.`);
  }
  return value;
}

export function validateName(name: string): string {
  const n = name.trim();
  if (n === '') return fail('El personaje necesita un nombre.');
  if (n.length > LIMITS.nameMax) return fail(`El nombre admite hasta ${LIMITS.nameMax} letras.`);
  return n;
}

export function validateSpecies(species: string | undefined): string | undefined {
  const s = species?.trim();
  if (s === undefined || s === '') return undefined;
  if (s.length > LIMITS.nameMax) return fail(`La especie admite hasta ${LIMITS.nameMax} letras.`);
  return s;
}

/** Clases y nivel: 1 a 20 en total entre todas las clases. */
export function validateClasses(
  classes: { name: string; level: number }[],
  opts: { allowEmpty?: boolean } = {},
): { classes: { name: string; level: number }[]; level: number } {
  if (classes.length === 0) {
    if (opts.allowEmpty) return { classes: [], level: 1 };
    return fail('Añade al menos una clase.');
  }
  if (classes.length > LIMITS.maxClasses) {
    return fail(`Como máximo ${LIMITS.maxClasses} clases.`);
  }
  const out = classes.map((c) => {
    const name = c.name.trim();
    if (name === '') return fail('Cada clase necesita un nombre.');
    if (name.length > LIMITS.nameMax) return fail('El nombre de la clase es demasiado largo.');
    return { name, level: int(c.level, 'El nivel', 1, LIMITS.levelMax) };
  });
  const level = out.reduce((sum, c) => sum + c.level, 0);
  if (level > LIMITS.levelMax) return fail(`El nivel total no puede pasar de ${LIMITS.levelMax}.`);
  return { classes: out, level };
}

export function validateAbilities(a: Abilities): Abilities {
  const out = {} as Abilities;
  for (const k of ABILITY_KEYS) {
    out[k] = int(a[k], 'Cada característica', LIMITS.abilityMin, LIMITS.abilityMax);
  }
  return out;
}

export const validateHpMax = (n: number) => int(n, 'Los PV máximos', 1, LIMITS.hpMax);
export const validateAc = (n: number) => int(n, 'La CA', LIMITS.acMin, LIMITS.acMax);
export const validateInitMod = (n: number) =>
  int(n, 'La iniciativa', LIMITS.initMin, LIMITS.initMax);

/** Velocidad en metros (0 a 100; admite medios, como 4,5 m). */
export function validateSpeed(n: number): number {
  if (!Number.isFinite(n) || n < 0 || n > LIMITS.speedMax || Math.round(n * 2) !== n * 2) {
    return fail(`La velocidad debe estar entre 0 y ${LIMITS.speedMax} m, en pasos de 0,5.`);
  }
  return n;
}

export function validateSaveProfs(profs: string[]): string[] {
  const out = new Set<string>();
  for (const p of profs) {
    if (!isAbilityKey(p)) return fail('Salvación desconocida.');
    out.add(p);
  }
  return ABILITY_KEYS.filter((k) => out.has(k));
}

/** 1 = competencia, 2 = pericia. Los grados 0 se descartan. */
export function validateSkillProfs(profs: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, rank] of Object.entries(profs)) {
    if (!SKILL_KEYS.includes(key)) return fail('Habilidad desconocida.');
    if (rank === 0) continue;
    if (rank !== 1 && rank !== 2)
      return fail('El grado de una habilidad es 1 (competencia) o 2 (pericia).');
    out[key] = rank;
  }
  return out;
}

export type AttackInput = {
  name: string;
  bonus: number;
  damage: string;
  damageType: string;
  note?: string;
};

export function validateAttacks(attacks: AttackInput[]) {
  if (attacks.length > LIMITS.maxAttacks) {
    return fail(`Como máximo ${LIMITS.maxAttacks} ataques.`);
  }
  return attacks.map((a, sort) => {
    const name = a.name.trim();
    if (name === '' || name.length > LIMITS.textMax) {
      return fail(`Cada ataque necesita un nombre (hasta ${LIMITS.textMax} letras).`);
    }
    const damage = normalizeDamage(a.damage);
    if (damage === null) return fail(`El daño de "${name}" debe ser como 1d8+3 o 2d6.`);
    const damageType = a.damageType.trim();
    if (damageType === '' || damageType.length > LIMITS.textMax) {
      return fail(`Indica el tipo de daño de "${name}".`);
    }
    const note = a.note?.trim();
    if (note !== undefined && note.length > LIMITS.noteMax) {
      return fail(`La nota de "${name}" es demasiado larga.`);
    }
    return {
      name,
      bonus: int(a.bonus, 'El bono de ataque', LIMITS.attackBonusMin, LIMITS.attackBonusMax),
      damage,
      damageType,
      ...(note ? { note } : {}),
      sort,
    };
  });
}

export function validateSpellAbility(ability: string | undefined): string | undefined {
  if (ability === undefined || ability === '') return undefined;
  if (!isAbilityKey(ability)) return fail('Característica de lanzamiento desconocida.');
  return ability;
}

/** Espacios totales por nivel ("1" a "9"); el total va de 0 a 9 y los 0 se descartan. */
export function validateSlotTotals(slots: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [level, total] of Object.entries(slots)) {
    if (!/^[1-9]$/.test(level)) return fail('Los espacios van del nivel 1 al 9.');
    int(total, 'Los espacios por nivel', 0, LIMITS.slotMax);
    if (total > 0) out[level] = total;
  }
  return out;
}

/** Dados de golpe por tipo (d6, d8, d10, d12): cantidad de 0 a 20; los 0 se descartan. */
export function validateHitDiceTotals(dice: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [die, total] of Object.entries(dice)) {
    if (!(HIT_DIE_TYPES as readonly string[]).includes(die))
      return fail('Dado de golpe desconocido.');
    int(total, 'La cantidad de dados de golpe', 0, LIMITS.hitDiceMax);
    if (total > 0) out[die] = total;
  }
  return out;
}

export function validateFeatures(text: string): string {
  if (text.length > LIMITS.featuresMax) {
    return fail(`Los rasgos admiten hasta ${LIMITS.featuresMax} caracteres.`);
  }
  return text;
}
