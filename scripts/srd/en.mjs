// Textos en inglés del SRD 5.2.1 (ESPECIFICACION §9.3): literales, sin convertir unidades.
// Los perfiles españoles ordenan rasgos y acciones alfabéticamente en español, así que
// cada uno se empareja con el inglés por contenido (dados, CD, bonos, usos y cifras) y
// las listas inglesas salen en el orden español.
import { slug } from './lib/text.mjs';
import { makeBlocks, makeJoin } from './lib/en-text.mjs';
import { jaccard } from './lib/match.mjs';
import { parseSpells, spellSection } from './parse-spells.mjs';
import { monsterSection, parseMonsters } from './parse-monsters.mjs';
import { parseConditions } from './parse-conditions.mjs';

export const SECTIONS = ['traits', 'actions', 'bonusActions', 'reactions', 'legendaryActions'];

/** Vocabulario cerrado de tipos de daño y estados, para ordenar las listas como en español. */
export const TERMS = {
  contundente: 'Bludgeoning',
  cortante: 'Slashing',
  perforante: 'Piercing',
  relámpago: 'Lightning',
  veneno: 'Poison',
  frío: 'Cold',
  radiante: 'Radiant',
  fuego: 'Fire',
  necrótico: 'Necrotic',
  ácido: 'Acid',
  trueno: 'Thunder',
  psíquico: 'Psychic',
  fuerza: 'Force',
  'tipo de daño elegido para el atributo Origen dracónico más adelante':
    'Damage type chosen for the Draconic Origin trait below',
  'daño perforante de armas empuñadas por criaturas bajo el efecto de un conjuro bendición':
    'Piercing damage from weapons wielded by creatures under the effect of a Bless spell',
  envenenado: 'Poisoned',
  agarrado: 'Grappled',
  apresado: 'Restrained',
  cansancio: 'Exhaustion',
  derribado: 'Prone',
  inconsciente: 'Unconscious',
  paralizado: 'Paralyzed',
  petrificado: 'Petrified',
  asustado: 'Frightened',
  ensordecido: 'Deafened',
  hechizado: 'Charmed',
  'hechizado (con mente en blanco)': 'Charmed (with Mind Blank)',
  'hechizado (salvo por parte de su amo vampiro)': 'Charmed (except from its vampire master)',
  aturdido: 'Stunned',
  cegado: 'Blinded',
  incapacitado: 'Incapacitated',
};

/**
 * Tablas cuya cabecera el PDF apila en dos líneas, cuya fila se parte por la mitad o que
 * van una al lado de otra: solo se reordenan las mismas palabras (al separar dos tablas
 * se repite la cabecera). Falla si el texto ya no está.
 */
const TABLE_FIXES = {
  'control-weather': [
    [
      'Temperature Wind\nStage Condition Stage Condition\n1 Heat wave 1 Calm\n2 Hot 2 Moderate wind\n3 Warm 3 Strong wind\n4 Cool 4 Gale\n5 Cold 5 Storm\n6 Freezing',
      'Temperature\nStage Condition\n1 Heat wave\n2 Hot\n3 Warm\n4 Cool\n5 Cold\n6 Freezing\nWind\nStage Condition\n1 Calm\n2 Moderate wind\n3 Strong wind\n4 Gale\n5 Storm',
    ],
  ],
  reincarnate: [
    [
      '1d10 Species 1d10 Species\n1 Roll again. 6 Goliath\n2 Dragonborn 7 Halfling\n3 Dwarf 8 Human\n4 Elf 9 Orc\n5 Gnome 10 Tiefling',
      '1d10 Species\n1 Roll again.\n2 Dragonborn\n3 Dwarf\n4 Elf\n5 Gnome\n6 Goliath\n7 Halfling\n8 Human\n9 Orc\n10 Tiefling',
    ],
  ],
  teleport: [
    [
      'Similar Off On\nFamiliarity Mishap Area Target Target',
      'Familiarity Mishap Similar Area Off Target On Target',
    ],
    [
      'Viewed once or 01–43 44–53 54–73 74–00 described',
      'Viewed once or described 01–43 44–53 54–73 74–00',
    ],
  ],
};

// ---------- Emparejado de rasgos y acciones ----------

/** Nombres que ni las cifras ni el orden permiten distinguir (ninguno de los dos trae dados). */
const NAME_PAIRS = [
  ['Aversión al fuego', 'Aversion to Fire'],
  ['Absorción de relámpago', 'Lightning Absorption'],
];

export const dice = (t) =>
  (t.match(/\d+d\d+(?:\s*[+−–-]\s*\d+)?/g) ?? []).map((x) =>
    x.replace(/\s/g, '').replace(/[−–]/, '-'),
  );
const sorted = (a) => [...a].sort().join(',');
const DC = { es: /\bCD(?: de)?(?: salvación de conjuros)? (\d+)/g, en: /\bDC (\d+)/g };
export const dcs = (t, lang) => [...t.matchAll(DC[lang])].map((m) => m[1]);

/** Usos y recarga que van en el nombre: "(recarga 5–6)" / "(Recharge 5–6)", "(2/día)". */
function uses(name) {
  const n = name.toLowerCase();
  const out = [];
  const recharge = /(?:recarga|recharge) (\d(?:–\d)?)/.exec(n);
  if (recharge) out.push(`r${recharge[1]}`);
  for (const m of n.matchAll(/(\d+)\/(?:día|day)/g)) out.push(`d${m[1]}`);
  if (/descanso|rest\b/.test(n)) out.push('rest');
  if (/en forma|form only/.test(n)) out.push('form');
  return out.join(' ');
}

/** Cifras del texto sin los dados; las distancias inglesas pasan a metros. */
function numbers(t, lang) {
  let s = t.replace(/\d+d\d+/g, ' ');
  if (lang === 'en') {
    s = s.replace(/(\d+)(?=[- ](?:feet|foot))/g, (n) => String(Math.round(n * 3) / 10));
    s = s.replace(/(\d+)(?=[- ]miles?)/g, (n) => String(n * 1.5));
  } else s = s.replace(/(\d),(\d)/g, '$1.$2');
  return s.match(/\d+(?:\.\d+)?/g) ?? [];
}

export function featureScore(es, en, known) {
  let s = 0;
  const de = dice(es.text);
  const dn = dice(en.text);
  s += sorted(de) === sorted(dn) ? (de.length > 0 ? 30 : 4) : -20;
  const ce = dcs(es.text, 'es');
  const cn = dcs(en.text, 'en');
  s += sorted(ce) === sorted(cn) ? (ce.length > 0 ? 20 : 3) : -15;
  s += (es.bonus ?? null) === (en.bonus ?? null) ? (es.bonus !== undefined ? 10 : 2) : -15;
  s += (es.attackType ?? null) === (en.attackType ?? null) ? 2 : -10;
  s += uses(es.name) === uses(en.name) ? (uses(es.name) ? 20 : 2) : -20;
  s += jaccard(numbers(es.text, 'es'), numbers(en.text, 'en')) * 8;
  const ratio = es.text.length / en.text.length;
  s -= Math.abs(Math.log(ratio / 1.1)) * 10;
  const best = known.get(es.name);
  if (best === en.name) s += 15;
  if (NAME_PAIRS.some(([a, b]) => a === es.name && b === en.name)) s += 100;
  return s;
}

function permutations(n) {
  if (n === 0) return [[]];
  return permutations(n - 1).flatMap((p) =>
    Array.from({ length: n }, (_, i) => [...p.slice(0, i), n - 1, ...p.slice(i)]),
  );
}

/** Para cada elemento español, el índice del inglés que da la mejor suma. */
export function pairFeatures(es, en, known = new Map()) {
  if (es.length !== en.length)
    throw new Error(
      `distinto número: ${es.map((f) => f.name).join('; ')} / ${en.map((f) => f.name).join('; ')}`,
    );
  if (es.length > 9) throw new Error(`demasiados elementos para emparejar: ${es.length}`);
  const scores = es.map((a) => en.map((b) => featureScore(a, b, known)));
  let best = null;
  let bestScore = -Infinity;
  for (const p of permutations(es.length)) {
    const total = p.reduce((sum, j, i) => sum + scores[i][j], 0);
    if (total > bestScore) [best, bestScore] = [p, total];
  }
  return best;
}

// ---------- Composición de los textos ----------

/** Los enjambres se parten como en español: tipo "Swarm", etiqueta "of Tiny Beasts". */
function typeAndTags(m) {
  const swarm = /^(Swarm) (of .+)$/.exec(m.type);
  return swarm ? [swarm[1], swarm[2]] : [m.type, m.tags ?? null];
}

/** La lista inglesa en el orden de la española. */
function orderTerms(es, en, where) {
  return es.map((term) => {
    const found = en.find((x) => x.toLowerCase() === TERMS[term]?.toLowerCase());
    if (!found) throw new Error(`${where}: sin equivalente para "${term}" en ${en.join(', ')}`);
    return found;
  });
}

export function spellText(s) {
  let description = s.description;
  const scaling = s.scaling ?? null;
  for (const [from, to] of TABLE_FIXES[slug(s.nameEn)] ?? []) {
    if (!description.includes(from)) throw new Error(`${s.nameEn}: no encuentro "${from}"`);
    description = description.replace(from, to);
  }
  return {
    time: s.castingTime,
    range: s.range,
    components: s.components.text,
    duration: s.duration,
    description,
    scaling,
  };
}

export function monsterText(es, en, known) {
  const [type, tags] = typeAndTags(en);
  const out = {
    type,
    size: en.size,
    alignment: en.alignment,
    tags,
    acNote: en.acNote ?? null,
    speed: en.speed,
    skills: en.skills ?? null,
    gear: en.gear ?? null,
    senses: en.senses,
    languages: en.languages ?? null,
  };
  for (const k of ['resist', 'vuln', 'immune', 'condImmune']) {
    if (es[k].length !== en[k].length) throw new Error(`${es.srdKey}: ${k} no cuadra`);
    out[k] = orderTerms(es[k], en[k], `${es.srdKey} ${k}`);
  }
  out.legendaryIntro = en.legendaryIntro ?? null;
  for (const section of SECTIONS) {
    let order;
    try {
      order = pairFeatures(es[section], en[section], known);
    } catch (e) {
      throw new Error(`${es.srdKey} ${section}: ${e.message}`, { cause: e });
    }
    out[section] = order.map((j) => ({ name: en[section][j].name, text: en[section][j].text }));
  }
  return out;
}

/** Nombre inglés más frecuente de cada nombre español: refuerza los casos sin cifras. */
export function learnNames(pairs) {
  const votes = new Map();
  for (const { es, en } of pairs)
    for (const section of SECTIONS) {
      const order = pairFeatures(es[section], en[section]);
      order.forEach((j, i) => {
        const name = es[section][i].name;
        const m = votes.get(name) ?? new Map();
        m.set(en[section][j].name, (m.get(en[section][j].name) ?? 0) + 1);
        votes.set(name, m);
      });
    }
  return new Map([...votes].map(([k, m]) => [k, [...m].sort((a, b) => b[1] - a[1])[0][0]]));
}

/**
 * Textos en inglés de todo el SRD, por `srdKey`.
 * @param lines líneas del PDF inglés
 * @param es datos españoles ya emparejados `{ conditions, spells, monsters }`
 */
export function buildEnglish(lines, es) {
  const corpus = lines
    .map((l) => l.text)
    .join('\n')
    .toLowerCase();
  const join = makeJoin(corpus);
  const blocks = makeBlocks(join);
  const spells = new Map(
    parseSpells(spellSection(lines, 'en'), 'en', { blocks }).map((s) => [slug(s.nameEn), s]),
  );
  const monsters = new Map(
    parseMonsters(monsterSection(lines, 'en'), 'en', { blocks, join }).monsters.map((m) => [
      slug(m.name),
      m,
    ]),
  );
  const conditions = new Map(
    parseConditions(lines, 'en', { blocks }).conditions.map((c) => [slug(c.name), c]),
  );
  const get = (map, key) => {
    const x = map.get(key);
    if (!x) throw new Error(`sin texto en inglés: ${key}`);
    return x;
  };
  const pairs = es.monsters.map((m) => ({ es: m, en: get(monsters, m.srdKey) }));
  const known = learnNames(pairs);
  const entry = (srdKey, text) => ({ srdKey, text });
  return {
    spells: es.spells.map((s) => entry(s.srdKey, spellText(get(spells, s.srdKey)))),
    monsters: pairs.map((p) => entry(p.es.srdKey, monsterText(p.es, p.en, known))),
    conditions: es.conditions.map((c) =>
      entry(c.srdKey, { description: get(conditions, c.srdKey).description }),
    ),
  };
}
