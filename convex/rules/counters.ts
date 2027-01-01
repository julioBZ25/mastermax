/**
 * Contadores de rasgos (ESPECIFICACION §6.14, SRD 5.2.1). Reglas puras: las usan el servidor
 * y la interfaz. La app lleva la cuenta; no aplica el efecto del rasgo.
 */
import { normalizeName } from './rest';
import { abilityMod, proficiencyBonus, totalLevel, type Abilities } from './sheet';

export type Recharge = 'shortOne' | 'short' | 'long' | 'manual';
export const RECHARGES: readonly Recharge[] = ['shortOne', 'short', 'long', 'manual'];

export type Counter = {
  id: string;
  name: string;
  /** Solo en los sugeridos: el nombre sale en el idioma elegido. */
  key?: string;
  total: number;
  used: number;
  recharge: Recharge;
};

export const COUNTER_LIMITS = { max: 20, nameMax: 40, totalMax: 200 } as const;
/** Hasta aquí se pintan puntos; por encima de `amountOver` se escribe cuántos. */
export const PIPS_MAX = 6;
export const AMOUNT_OVER = 10;

type ClassId =
  | 'barbarian'
  | 'bard'
  | 'warlock'
  | 'cleric'
  | 'druid'
  | 'ranger'
  | 'fighter'
  | 'sorcerer'
  | 'wizard'
  | 'monk'
  | 'paladin'
  | 'rogue';
type SpeciesId = 'dragonborn' | 'dwarf' | 'goliath' | 'orc';

// Nombres admitidos, ya sin acentos y en minúsculas.
const CLASS_NAMES: Record<ClassId, readonly string[]> = {
  barbarian: ['barbaro', 'barbarian'],
  bard: ['bardo', 'bard'],
  warlock: ['brujo', 'warlock'],
  cleric: ['clerigo', 'cleric'],
  druid: ['druida', 'druid'],
  ranger: ['explorador', 'ranger'],
  fighter: ['guerrero', 'fighter'],
  sorcerer: ['hechicero', 'sorcerer'],
  wizard: ['mago', 'wizard'],
  monk: ['monje', 'monk'],
  paladin: ['paladin'],
  rogue: ['picaro', 'rogue'],
};
const SPECIES_NAMES: Record<SpeciesId, readonly string[]> = {
  dragonborn: ['draconido', 'dragonborn'],
  dwarf: ['enano', 'dwarf'],
  goliath: ['goliat', 'goliath'],
  orc: ['orco', 'orc'],
};

export type CounterCharacter = {
  classes: readonly { name: string; level: number }[];
  species?: string | null;
  abilities: Abilities;
};

type Ctx = { level: number; pb: number; abilities: Abilities };
type Row = {
  key: string;
  es: string;
  en: string;
  origin: { class: ClassId } | { species: SpeciesId };
  /** `level`: el de la clase, o el total del personaje en las especies. 0 = todavía no. */
  uses: (c: Ctx) => number;
  recharge: Recharge | ((level: number) => Recharge);
};

/** "2@1, 3@3": N usos desde el nivel L. */
const steps =
  (...list: [number, number][]) =>
  ({ level }: Ctx) =>
    list.reduce((uses, [n, from]) => (level >= from ? n : uses), 0);
const fromLevel = (n: number, from: number) => steps([n, from]);
const modFrom =
  (ability: 'wis' | 'cha', from: number) =>
  ({ level, abilities }: Ctx) =>
    level >= from ? Math.max(1, abilityMod(abilities[ability])) : 0;
const pbUses = ({ pb }: Ctx) => pb;

const row = (
  origin: Row['origin'],
  key: string,
  es: string,
  en: string,
  uses: Row['uses'],
  recharge: Row['recharge'],
): Row => ({ origin, key, es, en, uses, recharge });

const cls = (id: ClassId) => ({ class: id });
const sp = (id: SpeciesId) => ({ species: id });

export const COUNTER_TABLE: readonly Row[] = [
  row(
    cls('barbarian'),
    'rage',
    'Furia',
    'Rage',
    steps([2, 1], [3, 3], [4, 6], [5, 12], [6, 17]),
    'shortOne',
  ),
  row(
    cls('barbarian'),
    'persistent-rage',
    'Furia persistente',
    'Persistent Rage',
    fromLevel(1, 15),
    'long',
  ),
  row(
    cls('bard'),
    'bardic-inspiration',
    'Inspiración bárdica',
    'Bardic Inspiration',
    modFrom('cha', 1),
    (l) => (l >= 5 ? 'short' : 'long'),
  ),
  row(
    cls('warlock'),
    'magical-cunning',
    'Astucia mágica',
    'Magical Cunning',
    fromLevel(1, 2),
    'long',
  ),
  row(
    cls('warlock'),
    'contact-patron',
    'Contactar patrón',
    'Contact Patron',
    fromLevel(1, 9),
    'long',
  ),
  row(
    cls('warlock'),
    'mystic-arcanum-6',
    'Arcanum místico (nivel 6)',
    'Mystic Arcanum (level 6)',
    fromLevel(1, 11),
    'long',
  ),
  row(
    cls('warlock'),
    'mystic-arcanum-7',
    'Arcanum místico (nivel 7)',
    'Mystic Arcanum (level 7)',
    fromLevel(1, 13),
    'long',
  ),
  row(
    cls('warlock'),
    'mystic-arcanum-8',
    'Arcanum místico (nivel 8)',
    'Mystic Arcanum (level 8)',
    fromLevel(1, 15),
    'long',
  ),
  row(
    cls('warlock'),
    'mystic-arcanum-9',
    'Arcanum místico (nivel 9)',
    'Mystic Arcanum (level 9)',
    fromLevel(1, 17),
    'long',
  ),
  row(
    cls('cleric'),
    'channel-divinity-cleric',
    'Canalizar divinidad',
    'Channel Divinity',
    steps([2, 2], [3, 6], [4, 18]),
    'shortOne',
  ),
  row(
    cls('cleric'),
    'divine-intervention',
    'Intercesión divina',
    'Divine Intervention',
    fromLevel(1, 10),
    'long',
  ),
  row(
    cls('druid'),
    'wild-shape',
    'Forma salvaje',
    'Wild Shape',
    steps([2, 2], [3, 6], [4, 17]),
    'shortOne',
  ),
  row(
    cls('ranger'),
    'favored-enemy',
    'Enemigo predilecto',
    'Favored Enemy',
    steps([2, 1], [3, 5], [4, 9], [5, 13], [6, 17]),
    'long',
  ),
  row(cls('ranger'), 'tireless', 'Infatigable', 'Tireless', modFrom('wis', 10), 'long'),
  row(
    cls('ranger'),
    'natures-veil',
    'Velo de la naturaleza',
    'Nature’s Veil',
    modFrom('wis', 14),
    'long',
  ),
  row(
    cls('fighter'),
    'second-wind',
    'Tomar aliento',
    'Second Wind',
    steps([2, 1], [3, 4], [4, 10]),
    'shortOne',
  ),
  row(
    cls('fighter'),
    'action-surge',
    'Acción súbita',
    'Action Surge',
    steps([1, 2], [2, 17]),
    'short',
  ),
  row(
    cls('fighter'),
    'indomitable',
    'Indómito',
    'Indomitable',
    steps([1, 9], [2, 13], [3, 17]),
    'long',
  ),
  row(
    cls('sorcerer'),
    'innate-sorcery',
    'Hechicería innata',
    'Innate Sorcery',
    fromLevel(2, 1),
    'long',
  ),
  row(
    cls('sorcerer'),
    'sorcery-points',
    'Puntos de hechicería',
    'Sorcery Points',
    ({ level }) => (level >= 2 ? level : 0),
    'long',
  ),
  row(
    cls('sorcerer'),
    'sorcerous-restoration',
    'Recuperación mágica',
    'Sorcerous Restoration',
    fromLevel(1, 5),
    'long',
  ),
  row(
    cls('wizard'),
    'arcane-recovery',
    'Recuperación arcana',
    'Arcane Recovery',
    fromLevel(1, 1),
    'long',
  ),
  row(
    cls('monk'),
    'focus-points',
    'Puntos de concentración',
    'Focus Points',
    ({ level }) => (level >= 2 ? level : 0),
    'short',
  ),
  row(
    cls('monk'),
    'uncanny-metabolism',
    'Metabolismo asombroso',
    'Uncanny Metabolism',
    fromLevel(1, 2),
    'long',
  ),
  row(
    cls('paladin'),
    'lay-on-hands',
    'Imponer las manos',
    'Lay On Hands',
    ({ level }) => 5 * level,
    'long',
  ),
  row(
    cls('paladin'),
    'paladins-smite',
    'Castigo de paladín',
    'Paladin’s Smite',
    fromLevel(1, 2),
    'long',
  ),
  row(
    cls('paladin'),
    'channel-divinity-paladin',
    'Canalizar divinidad',
    'Channel Divinity',
    steps([2, 3], [3, 11]),
    'shortOne',
  ),
  row(cls('paladin'), 'faithful-steed', 'Corcel fiel', 'Faithful Steed', fromLevel(1, 5), 'long'),
  row(
    cls('rogue'),
    'stroke-of-luck',
    'Golpe de suerte',
    'Stroke of Luck',
    fromLevel(1, 20),
    'short',
  ),
  row(sp('dragonborn'), 'breath-weapon', 'Ataque de aliento', 'Breath Weapon', pbUses, 'long'),
  row(
    sp('dragonborn'),
    'draconic-flight',
    'Vuelo dracónico',
    'Draconic Flight',
    fromLevel(1, 5),
    'long',
  ),
  row(sp('dwarf'), 'stonecunning', 'Afinidad con la piedra', 'Stonecunning', pbUses, 'long'),
  row(sp('goliath'), 'giant-ancestry', 'Linaje gigante', 'Giant Ancestry', pbUses, 'long'),
  row(sp('goliath'), 'large-form', 'Forma grande', 'Large Form', fromLevel(1, 5), 'long'),
  row(sp('orc'), 'adrenaline-rush', 'Descarga de adrenalina', 'Adrenaline Rush', pbUses, 'short'),
  row(
    sp('orc'),
    'relentless-endurance',
    'Aguante incansable',
    'Relentless Endurance',
    () => 1,
    'long',
  ),
];

const BY_KEY = new Map(COUNTER_TABLE.map((r) => [r.key, r]));

const classLevel = (classes: CounterCharacter['classes'], id: ClassId) =>
  classes
    .filter((c) => CLASS_NAMES[id].includes(normalizeName(c.name)))
    .reduce((sum, c) => sum + c.level, 0);

export type Suggestion = { key: string; name: string; total: number; recharge: Recharge };

/** Lo que toca por clase, nivel y especie. `name` es el español, el que se guarda. */
export function suggestedCounters(c: CounterCharacter): Suggestion[] {
  const level = Math.max(1, totalLevel(c.classes));
  const species = normalizeName(c.species ?? '');
  const out: Suggestion[] = [];
  for (const r of COUNTER_TABLE) {
    let origin: number;
    if ('class' in r.origin) origin = classLevel(c.classes, r.origin.class);
    else origin = SPECIES_NAMES[r.origin.species].includes(species) ? level : 0;
    if (origin === 0) continue;
    const total = r.uses({ level: origin, pb: proficiencyBonus(level), abilities: c.abilities });
    if (total <= 0) continue;
    const recharge = typeof r.recharge === 'function' ? r.recharge(origin) : r.recharge;
    out.push({ key: r.key, name: r.es, total, recharge });
  }
  return out;
}

/** Sugeridos que el personaje aún no tiene. */
export const missingSuggestions = (c: CounterCharacter, counters: readonly Counter[]) =>
  suggestedCounters(c).filter((s) => !counters.some((own) => own.key === s.key));

/** Sugeridos que ya no coinciden con la tabla (al subir de nivel). */
export function counterMismatches(c: CounterCharacter, counters: readonly Counter[]) {
  const table = new Map(suggestedCounters(c).map((s) => [s.key, s]));
  return counters.flatMap((counter) => {
    const s = counter.key === undefined ? undefined : table.get(counter.key);
    return s === undefined || (s.total === counter.total && s.recharge === counter.recharge)
      ? []
      : [{ counter, total: s.total, recharge: s.recharge }];
  });
}

const CHANNEL: Readonly<Record<string, { class: ClassId; es: string; en: string }>> = {
  'channel-divinity-cleric': { class: 'cleric', es: 'clérigo', en: 'Cleric' },
  'channel-divinity-paladin': { class: 'paladin', es: 'paladín', en: 'Paladin' },
};

/** ¿Hay que decir de qué clase es? Solo los dos "Canalizar divinidad", con ambas clases. */
export const needsClassLabel = (key: string | undefined, classes: CounterCharacter['classes']) =>
  key !== undefined &&
  CHANNEL[key] !== undefined &&
  classLevel(classes, 'cleric') > 0 &&
  classLevel(classes, 'paladin') > 0;

/** Nombre que se lee: el de la tabla en los sugeridos, el escrito en los propios. */
export function counterName(
  counter: { name: string; key?: string },
  lang: 'es' | 'en',
  withClass = false,
): string {
  const r = counter.key === undefined ? undefined : BY_KEY.get(counter.key);
  if (r === undefined) return counter.name;
  const channel = withClass ? CHANNEL[r.key] : undefined;
  return channel === undefined ? r[lang] : `${r[lang]} (${channel[lang]})`;
}

/** Gasta (`delta` > 0) o devuelve (`delta` < 0). `null` si no cabe. */
export function usedAfter(counter: { total: number; used: number }, delta: number): number | null {
  if (!Number.isInteger(delta) || delta === 0) return null;
  const used = counter.used + delta;
  return used < 0 || used > counter.total ? null : used;
}

export function rechargedUsed(counter: Counter, rest: 'short' | 'long'): number {
  if (counter.recharge === 'manual') return counter.used;
  if (rest === 'long') return 0;
  if (counter.recharge === 'short') return 0;
  return counter.recharge === 'shortOne' ? Math.max(0, counter.used - 1) : counter.used;
}

export const rechargeCounters = (counters: readonly Counter[], rest: 'short' | 'long') =>
  counters.map((c) => ({ ...c, used: rechargedUsed(c, rest) }));

export type CounterInput = {
  id?: string;
  name: string;
  key?: string;
  total: number;
  recharge: Recharge;
};

/**
 * La lista que guarda el editor. Los gastados salen de lo guardado (nunca del dispositivo) y no
 * pasan del total nuevo. Un sugerido al que se le cambia el nombre pasa a ser propio.
 */
export function buildCounters(
  input: readonly CounterInput[],
  current: readonly Counter[],
  newId: () => string,
): { ok: true; counters: Counter[] } | { ok: false; error: string } {
  const error = (text: string) => ({ ok: false as const, error: text });
  if (input.length > COUNTER_LIMITS.max)
    return error(`Como máximo ${COUNTER_LIMITS.max} contadores.`);
  const ids = new Set<string>();
  const keys = new Set<string>();
  const counters: Counter[] = [];
  for (const item of input) {
    const typed = item.name.trim();
    if (typed === '' || typed.length > COUNTER_LIMITS.nameMax) {
      return error(`Cada contador necesita un nombre (hasta ${COUNTER_LIMITS.nameMax} letras).`);
    }
    if (!Number.isInteger(item.total) || item.total < 1 || item.total > COUNTER_LIMITS.totalMax) {
      return error(`Los usos deben ser un número entero entre 1 y ${COUNTER_LIMITS.totalMax}.`);
    }
    const table = item.key === undefined ? undefined : BY_KEY.get(item.key);
    const key =
      table !== undefined && (typed === table.es || typed === table.en) ? table.key : undefined;
    if (key !== undefined) {
      if (keys.has(key)) return error(`Ya tienes el contador «${table!.es}».`);
      keys.add(key);
    }
    const old = current.find((c) => c.id === item.id);
    let id = old !== undefined && !ids.has(old.id) ? old.id : newId();
    while (ids.has(id) || (id !== old?.id && current.some((c) => c.id === id))) id = newId();
    ids.add(id);
    counters.push({
      id,
      name: key === undefined ? typed : table!.es,
      ...(key === undefined ? {} : { key }),
      total: item.total,
      used: Math.min(old?.used ?? 0, item.total),
      recharge: item.recharge,
    });
  }
  return { ok: true, counters };
}
