/**
 * Barrido de §9.3: con "Términos del juego: Inglés", nada de lo que se lee en una pantalla
 * de combate (texto y atributos accesibles) está en español. Tres redes: cada frase `es` que
 * difiera de su `en`, cada término `es` del glosario y, para lo que se escriba a mano en un
 * componente, acentos y palabras muy comunes del español.
 */
import { ES_TERMS, termsFor } from '../content/terms';
import { COMBAT_PHRASES } from '../content/phrases/combat';
import { SRD_CONDITIONS } from '../../convex/rules/conditions';

/** Juegos de argumentos para sacar las partes fijas de las frases con datos. */
const ARGS: unknown[][] = [
  ['§', '§', '§', '§'],
  [1, 1, 1, 1],
  [undefined, undefined, undefined, undefined],
  ['§', true, true, 'defeated'],
  ['§', false, false, 'dead'],
  ['§', false, false, 'retired'],
  [false, 2, 2],
  ['advantage', '§'],
  ['save', '§'],
  ['attack', null],
  ['auto', null],
  ['none', null],
];

function phrasesOf(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value === 'function') {
    return ARGS.flatMap((args) => {
      const out = (value as (...a: unknown[]) => unknown)(...args);
      return typeof out === 'string' ? [out] : [];
    });
  }
  if (value !== null && typeof value === 'object') return Object.values(value).flatMap(phrasesOf);
  return [];
}

/** Trozos fijos, sin los huecos, los números ni la puntuación de los extremos. */
const fragments = (text: string) =>
  text
    .split(/§|undefined|null|\d+|[·…:.,;()]/)
    .map((part) => part.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''))
    .filter((part) => part.length > 1);

const whole = (part: string) =>
  new RegExp(`(?<!\\p{L})${part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`, 'iu');

const english = [
  ...phrasesOf(COMBAT_PHRASES.en),
  ...Object.values(termsFor('en')).filter((v) => typeof v === 'string'),
  ...SRD_CONDITIONS.map((c) => termsFor('en').condition(c.key)),
  'd20 STR DEX CON INT WIS CHA',
].join('\n');

const glossary = [
  ...Object.values(ES_TERMS).filter((v) => typeof v === 'string'),
  ...(['str', 'dex', 'con', 'int', 'wis', 'cha'] as const).flatMap((k) => [
    ES_TERMS.ability(k)!,
    ES_TERMS.abilityShort(k),
  ]),
  ...SRD_CONDITIONS.map((c) => c.name),
];

/** Lo que está en `es` y no puede ser también inglés. */
export const SPANISH = [...new Set([...phrasesOf(COMBAT_PHRASES.es), ...glossary])]
  .flatMap(fragments)
  .filter((part) => !whole(part).test(english))
  .map((part) => [part, whole(part)] as const);

const GENERIC =
  /[áéíóúñ¿¡]|(?<!\p{L})(de|del|el|la|los|las|un|una|tu|tus|su|al|que|con|sin|por|para|y|en)(?!\p{L})/iu;

/**
 * Restos en español de lo que hay en pantalla. `handWritten`: textos escritos a mano (nombre
 * del encuentro, de la campaña…), que se muestran tal cual.
 */
export function spanishLeftovers(handWritten: string[] = []): string[] {
  const copy = document.body.cloneNode(true) as HTMLElement;
  // El segundo nombre va en el otro idioma por diseño.
  copy.querySelectorAll('[class*="dualName"] > small, small[class*="other"]').forEach((e) => {
    e.remove();
  });
  const texts: string[] = [];
  const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) texts.push(walker.currentNode.textContent ?? '');
  for (const el of copy.querySelectorAll('*')) {
    for (const name of ['aria-label', 'aria-valuetext', 'title', 'placeholder', 'alt']) {
      const value = el.getAttribute(name);
      if (value !== null) texts.push(value);
    }
  }
  return texts.flatMap((text) => {
    const rest = handWritten.reduce((s, own) => s.split(own).join(''), text);
    const found = SPANISH.filter(([, re]) => re.test(rest)).map(([part]) => part);
    // La sigla inglesa de Constitución se escribe igual que la preposición.
    const generic = GENERIC.exec(rest.replace(/\bCON\b/g, ''))?.[0];
    if (generic !== undefined) found.push(generic);
    return found.length === 0 ? [] : [`${found.join(', ')} «${text}»`];
  });
}
