import { fail } from './access';

/** Escuelas de magia del SRD (español), en minúscula para comparar. */
export const SCHOOLS = [
  'Abjuración',
  'Adivinación',
  'Conjuración',
  'Encantamiento',
  'Evocación',
  'Ilusionismo',
  'Nigromancia',
  'Transmutación',
] as const;

export const RESOLUTIONS = ['attack', 'save', 'auto', 'none'] as const;
export type Resolution = (typeof RESOLUTIONS)[number];

/** Características para "salvación de X" (mismas claves que `abilities`). */
export const SAVE_ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

/** Dados de daño: `2d6`, `1d10+3`, `1d8-1`. */
export const DICE_RE = /^\d{1,2}d\d{1,3}([+-]\d{1,3})?$/;

const MAX_SHORT = 120;
const MAX_TEXT = 8000;

export type CustomSpellInput = {
  name: string;
  nameEn?: string;
  level: number;
  school: string;
  time: string;
  range: string;
  components: string;
  duration: string;
  concentration: boolean;
  resolution: string;
  saveAbility?: string;
  damage?: string;
  damageType?: string;
  scaling?: string;
  description: string;
  ritual?: boolean;
  material?: string;
};

const short = (label: string, value: string, required: boolean) => {
  const t = value.trim();
  if (required && t === '') return fail(`${label} es obligatorio.`);
  if (t.length > MAX_SHORT)
    return fail(`${label} es demasiado largo (máximo ${MAX_SHORT} caracteres).`);
  return t;
};

/** Valida y normaliza un conjuro propio (ESPECIFICACION §9.2). Lanza ConvexError en español. */
export function validateCustomSpell(input: CustomSpellInput) {
  const name = short('El nombre', input.name, true);
  const nameEn = short('El nombre en inglés', input.nameEn ?? '', false) || undefined;
  if (!Number.isInteger(input.level) || input.level < 0 || input.level > 9) {
    return fail('El nivel debe estar entre 0 (truco) y 9.');
  }
  const school = SCHOOLS.find((s) => s.toLowerCase() === input.school.trim().toLowerCase());
  if (school === undefined) return fail('Elige una escuela de magia válida.');
  if (!(RESOLUTIONS as readonly string[]).includes(input.resolution)) {
    return fail(
      'Elige cómo se resuelve el conjuro: ataque, salvación, impacto automático o ninguna.',
    );
  }
  const resolution = input.resolution as Resolution;
  let saveAbility: string | undefined;
  if (resolution === 'save') {
    if (
      input.saveAbility === undefined ||
      !(SAVE_ABILITIES as readonly string[]).includes(input.saveAbility)
    ) {
      return fail('Elige la característica de la tirada de salvación.');
    }
    saveAbility = input.saveAbility;
  }
  let damage: string | undefined;
  const rawDamage = (input.damage ?? '').replace(/\s+/g, '').toLowerCase();
  if (rawDamage !== '') {
    if (!DICE_RE.test(rawDamage))
      return fail('Los dados de daño deben tener el formato 2d6 o 1d10+3.');
    damage = rawDamage;
  }
  const damageType = short('El tipo de daño', input.damageType ?? '', false) || undefined;
  if (damageType !== undefined && damage === undefined) {
    return fail('Indica los dados de daño o quita el tipo de daño.');
  }
  const scaling = (input.scaling ?? '').trim();
  const description = input.description.trim();
  if (scaling.length > MAX_TEXT || description.length > MAX_TEXT) {
    return fail(`El texto es demasiado largo (máximo ${MAX_TEXT} caracteres).`);
  }
  const material = short('El material', input.material ?? '', false) || undefined;
  return {
    nameEs: name,
    nameEn,
    level: input.level,
    school,
    time: short('El tiempo de lanzamiento', input.time, true),
    range: short('El alcance', input.range, true),
    components: short('Los componentes', input.components, true),
    duration: short('La duración', input.duration, true),
    concentration: input.concentration,
    resolution,
    saveAbility,
    damage,
    damageType,
    scaling: scaling === '' ? undefined : scaling,
    description,
    ritual: input.ritual ?? false,
    material,
  };
}
