/**
 * Frases del selector de token (§9.3): se usa en el editor de personaje y en el bestiario,
 * pantallas del juego que con "Inglés" salen enteras en inglés.
 */
import { IMAGE_ERRORS } from '../../tokens/image';
import {
  PORTRAIT_LABELS,
  SWATCH_LABELS,
  type PortraitKey,
  type SwatchKey,
} from '../../tokens/keys';
import { useTerms, type TermsLang } from '../terms';

const es = {
  portraits: PORTRAIT_LABELS as Record<PortraitKey, string>,
  swatches: SWATCH_LABELS as Record<SwatchKey, string>,
  monsters: 'Monstruos',
  heroes: 'Héroes',
  preview: 'Vista previa del token',
  source: 'Origen del token',
  gallery: 'Galería',
  upload: 'Subir imagen',
  background: 'Color de fondo',
  chooseImage: 'Elegir imagen',
  formats: 'PNG, JPG o WEBP · máx. 5 MB · mínimo 128×128',
  dragToFrame: 'Arrastra la imagen para encuadrarla',
  cropPreview: 'Vista previa',
  chooseAnother: 'Elegir otra',
  preparing: 'Preparando…',
  useImage: 'Usar esta imagen',
  errors: {
    ...IMAGE_ERRORS,
  } as Record<keyof typeof IMAGE_ERRORS, string>,
};

const en: typeof es = {
  portraits: {
    fighter: 'Fighter',
    mage: 'Wizard',
    rogue: 'Rogue',
    knight: 'Knight',
    cleric: 'Cleric',
    barbarian: 'Barbarian',
    ranger: 'Ranger',
    bard: 'Bard',
    druid: 'Druid',
    warlock: 'Warlock',
    monk: 'Monk',
    paladin: 'Paladin',
    goblin: 'Goblin',
    ogre: 'Ogre',
    wolf: 'Wolf',
    skull: 'Skeleton',
    beast: 'Beast',
    orc: 'Orc',
    spider: 'Spider',
    dragon: 'Dragon',
  },
  swatches: {
    azul: 'Blue',
    verde: 'Green',
    purpura: 'Purple',
    ambar: 'Amber',
    gris: 'Gray',
    rojo: 'Red',
  },
  monsters: 'Monsters',
  heroes: 'Heroes',
  preview: 'Token preview',
  source: 'Token source',
  gallery: 'Gallery',
  upload: 'Upload image',
  background: 'Background color',
  chooseImage: 'Choose image',
  formats: 'PNG, JPG or WEBP · max. 5 MB · at least 128×128',
  dragToFrame: 'Drag the image to frame it',
  cropPreview: 'Preview',
  chooseAnother: 'Choose another',
  preparing: 'Preparing…',
  useImage: 'Use this image',
  errors: {
    type: 'Unsupported format. Use PNG, JPG or WEBP.',
    size: 'The image is larger than 5 MB.',
    small: 'The image is too small (at least 128×128).',
    decode: 'The image could not be read.',
    upload: 'The image could not be uploaded.',
  },
};

export type TokenPhrases = typeof es;
export const TOKEN_PHRASES: Record<TermsLang, TokenPhrases> = { es, en };
export const useTokenPhrases = (): TokenPhrases => TOKEN_PHRASES[useTerms().lang];

/** Un mensaje de `tokens/image` en el idioma elegido; cualquier otro texto, tal cual. */
export function imageErrorText(message: string, phrases: TokenPhrases): string {
  const key = (Object.keys(IMAGE_ERRORS) as (keyof typeof IMAGE_ERRORS)[]).find(
    (k) => IMAGE_ERRORS[k] === message,
  );
  return key ? phrases.errors[key] : message;
}
