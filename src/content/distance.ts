/**
 * Distancias en pies (§9.4). El SRD en español viene en metros y se convierte al mostrarlo, con la
 * equivalencia del manual: 1,5 m = 5 pies, 1,5 km = 1 milla, 2,5 cm = 1 pulgada. El texto guardado
 * no cambia. Sin imports: `scripts/srd` carga este archivo directamente con Node.
 */

type Lang = 'es' | 'en';

/**
 * Frases del SRD en español que la regla general convertiría mal, contrastadas con el inglés.
 * Cada una va con su contexto para no alterar el contenido propio que use las mismas cifras.
 */
export const DISTANCE_EXCEPTIONS: readonly (readonly [RegExp, string])[] = [
  // "every foot of movement costs an extra foot" (grappled, etherealness).
  [
    /cada metro de movimiento (te|le) cuesta 1\s*m adicional/g,
    'cada pie de movimiento $1 cuesta 1 pie adicional',
  ],
  // "2 (o 4) feet of movement for every 1 foot" (gust-of-wind, plant-growth, wall-of-thorns).
  [/(\d+)\s*m de movimiento por cada metro\b/g, '$1 pies de movimiento por cada pie'],
  // Errata del texto: "una emanación de 18 m metros".
  [/(\d\s*m) metros\b/g, '$1'],
  // Superficies y volúmenes: el texto extraído perdió el exponente (m², m³).
  [/suelo de 4000\s*m(?= hasta)/g, 'suelo de 40.000 pies cuadrados'], // 40,000 square feet
  [/250\s*m de espacio en el suelo/g, '2500 pies cuadrados de espacio en el suelo'], // 2,500
  [/hasta 0,03\s*m(?: (?=\.))?(?![\p{L}])/gu, 'hasta 1 pie cúbico'], // 1 cubic foot
  [/hasta 0,34\s*m de material/g, 'hasta 12 pies cúbicos de material'], // 12 cubic feet
  // El español redondeó a una medida que no da la cifra inglesa.
  [/radio de 750\s*m\b/g, 'radio de 0,5 millas'], // half-mile radius
  [/20\s*km\/h/g, '13 millas/h'], // 13 miles in an hour
  [/(\d+d\d+) × 1,5\s*km\b/g, '$1 millas'], // teleport: "2d12 miles"
  [/grosor de 6\s*mm\b/g, 'grosor de 0,25 pulgadas'], // wall-of-force: 1/4 inch
];

const NUMBER = String.raw`\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?`;
const UNIT = String.raw`(?:kil[oó]metros?|cent[ií]metros?|mil[ií]metros?|metros?|mts?|km|cm|mm|m)(?:[²³])?`;
/** Una cifra o varias ("24/96", "entre 1,5 y 6") seguidas de la unidad. */
const MEASURE = new RegExp(
  String.raw`(?<![\p{L}\d.,])((?:entre (?:${NUMBER}) y |(?:${NUMBER})\s*\/\s*)?(?:${NUMBER}))(\s*)(${UNIT})(?![\p{L}\d²³])(\.?)`,
  'gu',
);

const parse = (raw: string): number =>
  /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(raw)
    ? Number(raw.replaceAll('.', '').replace(',', '.'))
    : Number(raw.replace(',', '.'));

/** Cifra con coma decimal en español; enteros grandes con separador de millares. */
function format(n: number, lang: Lang): string {
  const rounded = n >= 10 ? Math.round(n) : Math.round(n * 100) / 100;
  const [int, dec] = String(rounded).split('.') as [string, string?];
  const grouped = int.length > 4 ? int.replace(/\B(?=(\d{3})+$)/g, lang === 'es' ? '.' : ',') : int;
  return dec === undefined ? grouped : `${grouped}${lang === 'es' ? ',' : '.'}${dec}`;
}

type Target = 'foot' | 'mile' | 'inch' | 'squareFoot' | 'cubicFoot';

const WORDS: Record<Lang, Record<Target, [string, string]>> = {
  es: {
    foot: ['pie', 'pies'],
    mile: ['milla', 'millas'],
    inch: ['pulgada', 'pulgadas'],
    squareFoot: ['pie cuadrado', 'pies cuadrados'],
    cubicFoot: ['pie cúbico', 'pies cúbicos'],
  },
  en: {
    foot: ['ft.', 'ft.'],
    mile: ['mile', 'miles'],
    inch: ['inch', 'inches'],
    squareFoot: ['sq. ft.', 'sq. ft.'],
    cubicFoot: ['cu. ft.', 'cu. ft.'],
  },
};

function target(unit: string, values: number[]): { kind: Target; values: number[] } {
  if (unit.endsWith('²')) return { kind: 'squareFoot', values: values.map((v) => (v * 100) / 9) };
  if (unit.endsWith('³')) return { kind: 'cubicFoot', values: values.map((v) => (v * 1000) / 27) };
  if (/^(km|kil)/.test(unit)) return { kind: 'mile', values: values.map((v) => v / 1.5) };
  if (/^(cm|cent|mm|mil)/.test(unit)) {
    const inches = values.map((v) => v / (/^(mm|mil)/.test(unit) ? 25 : 2.5));
    // 30 cm = 1 pie, 90 cm = 3 pies: el inglés usa pies cuando son pies enteros.
    return inches.every((v) => v >= 12 && v % 12 === 0)
      ? { kind: 'foot', values: inches.map((v) => v / 12) }
      : { kind: 'inch', values: inches };
  }
  return { kind: 'foot', values: values.map((v) => (v * 10) / 3) };
}

/** Texto con todas las medidas en pies, millas o pulgadas. Idempotente. */
export function toFeet(text: string, lang: Lang = 'es'): string {
  const prepared = DISTANCE_EXCEPTIONS.reduce((s, [re, to]) => s.replace(re, to), text);
  return prepared.replace(
    MEASURE,
    (_, amounts: string, _space: string, unit: string, dot: string) => {
      const numbers = amounts.match(new RegExp(NUMBER, 'g'))!;
      const { kind, values } = target(unit, numbers.map(parse));
      let i = 0;
      const shown = amounts.replace(new RegExp(NUMBER, 'g'), () => format(values[i++]!, lang));
      const [one, many] = WORDS[lang][kind];
      const word = values[values.length - 1] === 1 ? one : many;
      // "ft." al final de una frase ya lleva el punto.
      return `${shown} ${word}${word.endsWith('.') ? '' : dot}`;
    },
  );
}

/** `toFeet` para campos opcionales. */
export const toFeetMaybe = <T extends string | null | undefined>(text: T, lang: Lang = 'es'): T =>
  (typeof text === 'string' ? toFeet(text, lang) : text) as T;

/**
 * Lo que se guarda de un campo que se mostró convertido: si no se tocó, el texto original tal cual
 * (de él depende el texto en inglés de las copias); si se editó, lo escrito.
 */
export const keepOriginal = (edited: string, original: string): string =>
  (['es', 'en'] as const).some((lang) => edited.trim() === toFeet(original, lang).trim())
    ? original
    : edited;

/** Velocidad guardada (metros) como número de pies. */
export const feetFromMeters = (meters: number): number => Math.round((meters * 10) / 3);

/** Pies (múltiplo de 5) como metros: 30 da 9 y 25 da 7,5, sin error de coma flotante. */
export const metersFromFeet = (feet: number): number => (feet * 3) / 10;
