/**
 * Galería de tokens (ESPECIFICACION §8, DISENO §15.2). Los jugadores solo
 * pueden elegir héroes; el Master, monstruos y héroes.
 */
export const HERO_KEYS = [
  'fighter',
  'mage',
  'rogue',
  'knight',
  'cleric',
  'barbarian',
  'ranger',
  'bard',
  'druid',
  'warlock',
  'monk',
  'paladin',
] as const;

export const MONSTER_KEYS = [
  'goblin',
  'ogre',
  'wolf',
  'skull',
  'beast',
  'orc',
  'spider',
  'dragon',
] as const;

export type HeroKey = (typeof HERO_KEYS)[number];
export type MonsterKey = (typeof MONSTER_KEYS)[number];
export type PortraitKey = HeroKey | MonsterKey;

/** Colores de fondo (DISENO §15.2): centro, borde y color del reborde. */
export const SWATCHES = {
  azul: ['#3f84b3', '#0e2131', '#a9dcff'],
  verde: ['#3f9a6c', '#0c2419', '#9fe8c0'],
  purpura: ['#7a52b8', '#1a0f2e', '#cfb4ff'],
  ambar: ['#b8863f', '#2a1a08', '#ffd596'],
  gris: ['#7a7f88', '#16181c', '#d4d8e0'],
  rojo: ['#9a2a36', '#1e070c', '#ff9a7e'],
} as const;
export type SwatchKey = keyof typeof SWATCHES;
export const SWATCH_KEYS = Object.keys(SWATCHES) as SwatchKey[];

export const isHeroKey = (k: string): k is HeroKey => (HERO_KEYS as readonly string[]).includes(k);
export const isMonsterKey = (k: string): k is MonsterKey =>
  (MONSTER_KEYS as readonly string[]).includes(k);
export const isSwatchKey = (k: string): k is SwatchKey => k in SWATCHES;

/** Límites de la imagen subida (§8, §15). */
export const TOKEN_OUTPUT_SIZE = 512;
export const TOKEN_MIN_SIDE = 128;
export const TOKEN_MAX_BYTES = 5 * 1024 * 1024;
export const TOKEN_ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
