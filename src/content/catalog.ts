/** Etiquetas y opciones del catálogo (T04). El texto de reglas viene del servidor. */

export const SRD_LABEL = 'SRD 5.2.1';
export const OWN_LABEL = 'Propio';

export type Source = 'srd' | 'custom';
export const sourceLabel = (source: Source) => (source === 'srd' ? SRD_LABEL : OWN_LABEL);

/** En la URL el contenido propio se llama "propio". */
export const sourceToUrl = (s: Source) => (s === 'srd' ? 'srd' : 'propio');
export const sourceFromUrl = (s: string | undefined): Source | null =>
  s === 'srd' ? 'srd' : s === 'propio' ? 'custom' : null;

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

export const CLASSES = [
  'bardo',
  'brujo',
  'clérigo',
  'druida',
  'explorador',
  'hechicero',
  'mago',
  'paladín',
] as const;

export const levelLabel = (level: number) => (level === 0 ? 'Truco' : `Nivel ${level}`);

export const ABILITIES = [
  { key: 'str', label: 'Fuerza', short: 'FUE' },
  { key: 'dex', label: 'Destreza', short: 'DES' },
  { key: 'con', label: 'Constitución', short: 'CON' },
  { key: 'int', label: 'Inteligencia', short: 'INT' },
  { key: 'wis', label: 'Sabiduría', short: 'SAB' },
  { key: 'cha', label: 'Carisma', short: 'CAR' },
] as const;
export const abilityLabel = (key: string | null) =>
  ABILITIES.find((a) => a.key === key)?.label ?? null;

export const RESOLUTIONS = [
  { value: 'attack', label: 'Tirada de ataque' },
  { value: 'save', label: 'Tirada de salvación' },
  { value: 'auto', label: 'Impacto automático' },
  { value: 'none', label: 'Ninguna' },
] as const;

export function resolutionText(
  resolution: string | null,
  saveAbility: string | null,
): string | null {
  if (resolution === 'attack') return 'Ataque de conjuro';
  if (resolution === 'save') {
    const a = abilityLabel(saveAbility);
    return a ? `Salvación de ${a}` : 'Tirada de salvación';
  }
  if (resolution === 'auto') return 'Impacto automático';
  if (resolution === 'none') return 'Sin tirada';
  return null;
}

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

/** Valores de VD para los filtros, en orden. */
export const CR_OPTIONS = [
  '0',
  '1/8',
  '1/4',
  '1/2',
  ...Array.from({ length: 30 }, (_, i) => String(i + 1)),
] as const;

/** Modificador de característica. */
export const modifier = (score: number) => Math.floor((score - 10) / 2);
export const signed = (n: number) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

/** Mismo formato que valida el servidor: `2d6`, `1d10+3`. */
export const DICE_RE = /^\d{1,2}d\d{1,3}([+-]\d{1,3})?$/;
