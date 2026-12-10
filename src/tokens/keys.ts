export * from '../../convex/rules/tokens';
import type { PortraitKey, SwatchKey } from '../../convex/rules/tokens';

/** Token tal como lo entregan las queries: el archivo subido ya viene como URL. */
export type TokenView =
  { kind: 'pool'; key: string; color: string } | { kind: 'upload'; url: string };

export type PoolSelection = { kind: 'pool'; key: PortraitKey; color: SwatchKey };

export const DEFAULT_HERO_TOKEN: PoolSelection = { kind: 'pool', key: 'fighter', color: 'azul' };

/** Nombres en español de los retratos (etiquetas accesibles). */
export const PORTRAIT_LABELS: Record<PortraitKey, string> = {
  fighter: 'Guerrero',
  mage: 'Mago',
  rogue: 'Pícaro',
  knight: 'Caballero',
  cleric: 'Clérigo',
  barbarian: 'Bárbaro',
  ranger: 'Explorador',
  bard: 'Bardo',
  druid: 'Druida',
  warlock: 'Brujo',
  monk: 'Monje',
  paladin: 'Paladín',
  goblin: 'Goblin',
  ogre: 'Ogro',
  wolf: 'Lobo',
  skull: 'Esqueleto',
  beast: 'Bestia',
  orc: 'Orco',
  spider: 'Araña',
  dragon: 'Dragón',
};

export const SWATCH_LABELS: Record<SwatchKey, string> = {
  azul: 'Azul',
  verde: 'Verde',
  purpura: 'Púrpura',
  ambar: 'Ámbar',
  gris: 'Gris',
  rojo: 'Rojo',
};
