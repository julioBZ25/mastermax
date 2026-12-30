// Las distancias que la app muestra en pies (src/content/distance.ts) deben ser las del SRD en
// inglés del mismo elemento. Se comparan los conjuntos de distancias, no sus repeticiones.
import { toFeet } from '../../src/content/distance.ts';

const strings = (value) =>
  typeof value === 'string'
    ? [value]
    : value && typeof value === 'object'
      ? Object.values(value).flatMap(strings)
      : [];

const NUM = String.raw`\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?`;

/** "24/96 pies", "40,000 square feet" o "entre 5 y 20 pies" como claves "24 ft", "96 ft"… */
function collect(text, pattern, number) {
  const found = new Set();
  for (const [, amounts, unit] of text.matchAll(pattern)) {
    const kind = /^(mi)/.test(unit) ? 'mi' : /^(pulg|inch)/.test(unit) ? 'in' : 'ft';
    for (const raw of amounts.match(new RegExp(NUM, 'g'))) found.add(`${number(raw)} ${kind}`);
  }
  return found;
}

const SPANISH = new RegExp(
  String.raw`((?:entre (?:${NUM}) y |(?:${NUM})\/)?(?:${NUM}))\s*(pies?|millas?|pulgadas?)(?![\p{L}])`,
  'gu',
);
const spanishNumber = (raw) =>
  Number(/\.\d{3}/.test(raw) ? raw.replaceAll('.', '').replace(',', '.') : raw.replace(',', '.'));

const ENGLISH = new RegExp(
  String.raw`((?:(?:${NUM})(?:\/| to ))?(?:${NUM}))\+?(?:\s|-)*(?:square |cubic )?(feet|foot|ft\.?|miles?|inch(?:es)?)(?![a-z])`,
  'g',
);
/** Cantidades que el inglés escribe con palabras. */
const spelled = (text) =>
  text
    .replace(/half[- ](a )?mile/gi, '0.5 mile')
    .replace(/1\/2([- ])inch/g, '0.5$1inch')
    .replace(/1\/4([- ])inch/g, '0.25$1inch')
    .replace(/\b(a|one|an extra|every|per) (foot|mile|inch)\b/gi, '1 $2')
    .replace(/\bextra foot\b/g, 'extra 1 foot')
    .replace(/number of feet equal to (\d+) times/g, '$1 feet');

/**
 * Diferencias reales entre las dos ediciones del SRD, revisadas a mano: la app muestra lo que
 * dice el texto en español.
 */
export const KNOWN_DIFFERENCES = {
  // "Las criaturas situadas en la zona de 4,5 m"; el inglés dice solo "in the area".
  'spells/fire-storm': ['15 ft'],
};
const englishNumber = (raw) => Number(raw.replaceAll(',', ''));

export const spanishDistances = (text) =>
  // "por cada pie" (every 1 foot) es también una distancia de 1 pie.
  collect(toFeet(text).replace(/cada pie\b/g, 'cada 1 pie'), SPANISH, spanishNumber);
export const englishDistances = (text) => collect(spelled(text), ENGLISH, englishNumber);

/** Lista de diferencias, una por elemento; vacía si todo coincide. */
export function checkDistances(es, en) {
  const errors = [];
  for (const kind of ['spells', 'monsters', 'conditions']) {
    const english = new Map(en[kind].map((x) => [x.srdKey, x.text]));
    for (const item of es[kind]) {
      // Cada campo por separado: una medida no continúa en el campo siguiente.
      const shown = spanishDistances(strings(item).join('\n'));
      const official = englishDistances(strings(english.get(item.srdKey)).join('\n'));
      const known = KNOWN_DIFFERENCES[`${kind}/${item.srdKey}`] ?? [];
      const onlyEs = [...shown].filter((d) => !official.has(d) && !known.includes(d));
      const onlyEn = [...official].filter((d) => !shown.has(d));
      const left = strings(item).filter((s) => /\d\s*(k|c|m)?m(?![\p{L}])/u.test(toFeet(s)));
      if (onlyEs.length || onlyEn.length || left.length)
        errors.push(
          `${kind}/${item.srdKey}: distancias distintas del inglés (solo es: ${onlyEs.join(', ') || '-'}; solo en: ${onlyEn.join(', ') || '-'}${left.length ? '; quedan metros' : ''})`,
        );
    }
  }
  return errors;
}
