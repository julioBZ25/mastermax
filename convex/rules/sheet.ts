/**
 * Reglas puras de la hoja de personaje (ESPECIFICACION §4.2, §5).
 * Sin dependencias de Convex ni de React: las usan el servidor (validación) y la
 * interfaz (modificadores y bonos calculados). Los nombres de habilidad son los
 * del SRD 5.2.1 en español.
 */

export const ABILITY_KEYS = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type AbilityKey = (typeof ABILITY_KEYS)[number];
export type Abilities = Record<AbilityKey, number>;

export const isAbilityKey = (k: string): k is AbilityKey =>
  (ABILITY_KEYS as readonly string[]).includes(k);

/** Habilidades con su característica (tabla "Habilidades" del SRD 5.2.1 ES). */
export const SKILLS = [
  { key: 'acrobacias', label: 'Acrobacias', ability: 'dex' },
  { key: 'atletismo', label: 'Atletismo', ability: 'str' },
  { key: 'conocimiento-arcano', label: 'Conocimiento arcano', ability: 'int' },
  { key: 'engano', label: 'Engaño', ability: 'cha' },
  { key: 'historia', label: 'Historia', ability: 'int' },
  { key: 'interpretacion', label: 'Interpretación', ability: 'cha' },
  { key: 'intimidacion', label: 'Intimidación', ability: 'cha' },
  { key: 'investigacion', label: 'Investigación', ability: 'int' },
  { key: 'juego-de-manos', label: 'Juego de manos', ability: 'dex' },
  { key: 'medicina', label: 'Medicina', ability: 'wis' },
  { key: 'naturaleza', label: 'Naturaleza', ability: 'int' },
  { key: 'percepcion', label: 'Percepción', ability: 'wis' },
  { key: 'perspicacia', label: 'Perspicacia', ability: 'wis' },
  { key: 'persuasion', label: 'Persuasión', ability: 'cha' },
  { key: 'religion', label: 'Religión', ability: 'int' },
  { key: 'sigilo', label: 'Sigilo', ability: 'dex' },
  { key: 'supervivencia', label: 'Supervivencia', ability: 'wis' },
  { key: 'trato-con-animales', label: 'Trato con animales', ability: 'wis' },
] as const satisfies readonly { key: string; label: string; ability: AbilityKey }[];

export type SkillKey = (typeof SKILLS)[number]['key'];
export const SKILL_KEYS: readonly string[] = SKILLS.map((s) => s.key);

/** Grado de una habilidad: 0 sin competencia, 1 competencia, 2 pericia. */
export type SkillRank = 0 | 1 | 2;

/** Dados de golpe por clase (SRD 5.2.1 ES, "Dado de puntos de golpe"). */
export const HIT_DIE_TYPES = ['d6', 'd8', 'd10', 'd12'] as const;
export type HitDieType = (typeof HIT_DIE_TYPES)[number];

/** Especies del SRD 5.2.1 en español (capítulo "Especies de personaje"). */
export const SPECIES_SUGGESTIONS = [
  'Dracónido',
  'Elfo',
  'Enano',
  'Gnomo',
  'Goliat',
  'Humano',
  'Mediano',
  'Orco',
  'Tiefling',
] as const;

/** Clases del SRD 5.2.1 en español con su dado de golpe. */
export const CLASS_SUGGESTIONS = [
  { name: 'Bárbaro', hitDie: 'd12' },
  { name: 'Bardo', hitDie: 'd8' },
  { name: 'Brujo', hitDie: 'd8' },
  { name: 'Clérigo', hitDie: 'd8' },
  { name: 'Druida', hitDie: 'd8' },
  { name: 'Explorador', hitDie: 'd10' },
  { name: 'Guerrero', hitDie: 'd10' },
  { name: 'Hechicero', hitDie: 'd6' },
  { name: 'Mago', hitDie: 'd6' },
  { name: 'Monje', hitDie: 'd8' },
  { name: 'Paladín', hitDie: 'd10' },
  { name: 'Pícaro', hitDie: 'd8' },
] as const satisfies readonly { name: string; hitDie: HitDieType }[];

/** Tipos de daño del SRD (en minúsculas, como los guarda el catálogo). */
export const DAMAGE_TYPES = [
  'ácido',
  'contundente',
  'cortante',
  'frío',
  'fuego',
  'fuerza',
  'necrótico',
  'perforante',
  'psíquico',
  'radiante',
  'relámpago',
  'trueno',
  'veneno',
] as const;

/** Límites de validación (tarea T05). */
export const LIMITS = {
  nameMax: 40,
  levelMax: 20,
  maxClasses: 6,
  abilityMin: 1,
  abilityMax: 30,
  hpMax: 999,
  acMin: 1,
  acMax: 30,
  speedMax: 100,
  initMin: -20,
  initMax: 30,
  attackBonusMin: -10,
  attackBonusMax: 30,
  maxAttacks: 30,
  maxSpells: 200,
  slotMax: 9,
  hitDiceMax: 20,
  featuresMax: 8000,
  textMax: 80,
  noteMax: 300,
} as const;

export const abilityMod = (score: number) => Math.floor((score - 10) / 2);

export const totalLevel = (classes: readonly { level: number }[]) =>
  classes.reduce((sum, c) => sum + c.level, 0);

/** Bono de competencia por nivel total: +2 (1-4), +3 (5-8), +4 (9-12), +5 (13-16), +6 (17-20). */
export function proficiencyBonus(level: number): number {
  const l = Math.min(Math.max(Math.floor(level), 1), LIMITS.levelMax);
  return 2 + Math.floor((l - 1) / 4);
}

export const saveBonus = (
  abilities: Abilities,
  ability: AbilityKey,
  saveProfs: readonly string[],
  level: number,
) => abilityMod(abilities[ability]) + (saveProfs.includes(ability) ? proficiencyBonus(level) : 0);

export function skillRank(skillProfs: Readonly<Record<string, number>>, key: string): SkillRank {
  const r = skillProfs[key];
  return r === 2 ? 2 : r === 1 ? 1 : 0;
}

export function skillBonus(
  abilities: Abilities,
  skillKey: string,
  skillProfs: Readonly<Record<string, number>>,
  level: number,
): number {
  const skill = SKILLS.find((s) => s.key === skillKey);
  if (!skill) return 0;
  return (
    abilityMod(abilities[skill.ability]) + proficiencyBonus(level) * skillRank(skillProfs, skillKey)
  );
}

export const passivePerception = (
  abilities: Abilities,
  skillProfs: Readonly<Record<string, number>>,
  level: number,
) => 10 + skillBonus(abilities, 'percepcion', skillProfs, level);

export const spellAttackBonus = (abilities: Abilities, ability: AbilityKey, level: number) =>
  proficiencyBonus(level) + abilityMod(abilities[ability]);

export const spellSaveDc = (abilities: Abilities, ability: AbilityKey, level: number) =>
  8 + proficiencyBonus(level) + abilityMod(abilities[ability]);

/** "+3" / "−1" / "+0" (con el signo menos tipográfico). */
export const formatBonus = (n: number) => (n < 0 ? '−' : '+') + Math.abs(n);

/**
 * Dados de daño: `XdY`, con `±Z` y más términos (`1d8+3`, `2d6`, `1d8+2d6+4`).
 * Caras: 2 a 100; hasta 99 dados por término.
 */
const DICE_TERM = String.raw`[1-9]\d?d(?:[2-9]|[1-9]\d|100)`;
const DAMAGE_RE = new RegExp(String.raw`^${DICE_TERM}(?:[+-](?:${DICE_TERM}|\d{1,3}))*$`);

/** Quita espacios y pasa a minúsculas. Devuelve `null` si no es una fórmula válida. */
export function normalizeDamage(input: string): string | null {
  const s = input.replace(/\s+/g, '').toLowerCase();
  return DAMAGE_RE.test(s) ? s : null;
}
