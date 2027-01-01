import { parseDice, type DiceTerm } from './dice';
import { normalizeDamage, type AbilityKey } from './sheet';

/**
 * Efectos de área y conjuros de salvación (ESPECIFICACION §6.12). Reglas puras: leen el texto
 * del SRD y, ante la duda, devuelven `null` (el Master lo resuelve a mano).
 */

export type OnSave = 'half' | 'none';

/** Espacios, saltos de línea y palabras cortadas con guion, como vienen del SRD. */
const flat = (text: string) => text.replace(/-\n\s*/g, '').replace(/\s+/g, ' ');

/** Daño tras la salvación: fallo, entero; éxito, la mitad hacia abajo o nada. */
export function damageAfterSave(total: number, success: boolean, onSave: OnSave): number {
  if (!success) return total;
  return onSave === 'half' ? Math.floor(total / 2) : 0;
}

/* ------------------------------ escalado ------------------------------ */

const PER_LEVEL =
  /(?:^|\. )(?:El|Todo el) daño(?: y la curación)? aumentan? en (\d+)d(\d+) por cada nivel por encima de (\d+)\b/;
const CANTRIP =
  /Mejora de truco\. El daño aumenta en (\d+)d(\d+) cuando alcanzas los niveles 5 \(\d+d\d+\), 11 \(\d+d\d+\) y 17 \(\d+d\d+\)/;

const printTerm = (t: DiceTerm, first: boolean) => {
  const sign = t.sign === -1 ? '-' : first ? '' : '+';
  return t.kind === 'flat' ? `${sign}${t.value}` : `${sign}${t.count}d${t.faces}`;
};

/** Suma `count`d`faces` a la fórmula: se junta con el término de las mismas caras. */
export function addDice(formula: string, count: number, faces: number): string | null {
  const terms = parseDice(formula);
  if (terms === null) return null;
  if (count === 0) return normalizeDamage(formula);
  const same = terms.find((t) => t.kind === 'dice' && t.sign === 1 && t.faces === faces);
  const next: DiceTerm[] =
    same === undefined
      ? [...terms, { kind: 'dice', sign: 1, count, faces }]
      : terms.map((t) => (t === same && t.kind === 'dice' ? { ...t, count: t.count + count } : t));
  return normalizeDamage(next.map((t, i) => printTerm(t, i === 0)).join(''));
}

export type Scaled = {
  formula: string;
  /** `true`: dados ya sumados; `false`: no hacía falta; `null`: no se entendió el texto. */
  scaled: boolean | null;
};

/**
 * Dados del conjuro con el nivel del espacio (`slotLevel`) o, en un truco, el nivel del
 * personaje (`characterLevel`).
 */
export function scaleSpellDamage(input: {
  damage: string;
  level: number;
  slotLevel?: number;
  characterLevel?: number;
  scaling?: string | null;
}): Scaled {
  const base = normalizeDamage(input.damage) ?? input.damage;
  const text = flat(input.scaling ?? '');
  if (input.level === 0) {
    const times = [5, 11, 17].filter((n) => (input.characterLevel ?? 1) >= n).length;
    if (times === 0) return { formula: base, scaled: false };
    const m = CANTRIP.exec(text);
    const formula = m === null ? null : addDice(base, Number(m[1]) * times, Number(m[2]));
    return formula === null ? { formula: base, scaled: null } : { formula, scaled: true };
  }
  const slot = input.slotLevel ?? input.level;
  if (slot <= input.level) return { formula: base, scaled: false };
  const m = PER_LEVEL.exec(text);
  if (m === null) return { formula: base, scaled: null };
  const times = Math.max(0, slot - Number(m[3]));
  const formula = addDice(base, Number(m[1]) * times, Number(m[2]));
  return formula === null ? { formula: base, scaled: null } : { formula, scaled: times > 0 };
}

/* ------------------------------ Mitad o Nada ------------------------------ */

// Solo "la mitad DEL DAÑO si supera": la palabra "mitad" sale también por otras razones.
const HALF = [
  /mitad (?:del?|de ese) daño si (?:la )?superan?\b/i,
  /si (?:la )?superan?(?: la tirada)?, (?:solo )?(?:sufrirán?|recibirán?) (?:solo )?(?:la )?mitad (?:del?|de ese) daño/i,
  /Éxito: (?:solo )?la mitad (?:del?|de ese) daño/i,
];

/** Qué se propone "si supera la salvación", según el texto. */
export function proposeOnSave(description: string): OnSave {
  const text = flat(description);
  return HALF.some((re) => re.test(text)) ? 'half' : 'none';
}

/* ------------------------- acciones de monstruo ------------------------- */

const ABILITY_WORDS: Readonly<Record<string, AbilityKey>> = {
  Fuerza: 'str',
  Destreza: 'dex',
  Constitución: 'con',
  Inteligencia: 'int',
  Sabiduría: 'wis',
  Carisma: 'cha',
};

const DAMAGE_WORDS: Readonly<Record<string, string>> = {
  'de ácido': 'ácido',
  'de frío': 'frío',
  'de fuego': 'fuego',
  'de fuerza': 'fuerza',
  'de relámpago': 'relámpago',
  'de trueno': 'trueno',
  'de veneno': 'veneno',
  contundente: 'contundente',
  cortante: 'cortante',
  perforante: 'perforante',
  necrótico: 'necrótico',
  radiante: 'radiante',
  psíquico: 'psíquico',
};

const SAVE_HEAD =
  /Tirada de salvación de (Fuerza|Destreza|Constitución|Inteligencia|Sabiduría|Carisma): CD (\d{1,2})\b/g;
const FAIL_DAMAGE = new RegExp(
  String.raw`^Fallo: \d+ \((\d+d\d+(?: ?[+−-] ?\d+)?)\) de daño (${Object.keys(DAMAGE_WORDS).join('|')})(?=[ .,;]|$)`,
);

export type SaveAction = {
  ability: AbilityKey;
  dc: number;
  formula: string;
  damageType: string;
  onSave: OnSave;
};

/**
 * Lee una acción "Tirada de salvación de X: CD N, … Fallo: N (XdY) de daño Z. Éxito: la mitad
 * del daño.". Solo el primer daño. `null` si es un ataque, hay más de una salvación, el daño no
 * va justo tras "Fallo:" o algo no se reconoce.
 */
export function parseSaveAction(description: string): SaveAction | null {
  const text = flat(description);
  if (/Tirada de ataque/i.test(text)) return null;
  const heads = [...text.matchAll(SAVE_HEAD)];
  if (heads.length !== 1) return null;
  const head = heads[0]!;
  const rest = text.slice(head.index + head[0].length);
  const at = rest.indexOf('Fallo:');
  if (at < 0 || /(Primer|Segundo) fallo/i.test(rest.slice(0, at))) return null;
  const damage = FAIL_DAMAGE.exec(rest.slice(at));
  if (damage === null) return null;
  const formula = normalizeDamage(damage[1]!.replace('−', '-'));
  const ability = ABILITY_WORDS[head[1]!];
  const dc = Number(head[2]);
  if (formula === null || ability === undefined || dc < 1 || dc > 40) return null;
  return {
    ability,
    dc,
    formula,
    damageType: DAMAGE_WORDS[damage[2]!]!,
    onSave: proposeOnSave(rest),
  };
}

/* ----------------------------- por estados ----------------------------- */

const AUTO_FAIL = ['stunned', 'unconscious', 'paralyzed', 'petrified'];

/** Aturdido, Inconsciente, Paralizado y Petrificado fallan solos en Fuerza y Destreza. */
export const autoFailsSave = (ability: string, conditions: readonly string[]): boolean =>
  (ability === 'str' || ability === 'dex') && conditions.some((c) => AUTO_FAIL.includes(c));

/** Un monstruo Apresado tira Destreza con desventaja. */
export const saveDisadvantage = (
  kind: 'pc' | 'monster',
  ability: string,
  conditions: readonly string[],
): boolean => kind === 'monster' && ability === 'dex' && conditions.includes('restrained');

export const isSaveDc = (dc: number): boolean => Number.isInteger(dc) && dc >= 1 && dc <= 40;
