// Funciones de puntuación para emparejar conjuros, monstruos y estados entre idiomas.
import { jaccard } from './lib/match.mjs';

const SCHOOL = {
  abjuración: 'abjuration',
  adivinación: 'divination',
  conjuración: 'conjuration',
  encantamiento: 'enchantment',
  evocación: 'evocation',
  ilusionismo: 'illusion',
  nigromancia: 'necromancy',
  transmutación: 'transmutation',
};
const CLASS = {
  bardo: 'bard',
  brujo: 'warlock',
  clérigo: 'cleric',
  druida: 'druid',
  explorador: 'ranger',
  hechicero: 'sorcerer',
  mago: 'wizard',
  paladín: 'paladin',
};

const FEET_TO_M = (ft) => Math.round(ft * 0.3 * 10) / 10;
const sortStr = (a) => [...a].sort().join(',');

/** Forma canónica (en inglés, en metros) de tiempo de lanzamiento, alcance y duración. */
export function canonTime(s, lang) {
  const t = s.toLowerCase();
  const num = /^(\d+)\s+(minut|hour|hora)/.exec(t);
  if (num) return `${num[1]} ${num[2].startsWith('minut') ? 'minute' : 'hour'}`;
  if (/^(acción adicional|bonus action)/.test(t)) return 'bonus';
  if (/^(reacción|reaction)/.test(t)) return 'reaction';
  if (/^(acción|action)/.test(t)) return 'action';
  return lang + ':' + t.slice(0, 12);
}
export function canonRange(s) {
  const t = s.toLowerCase();
  if (/^(lanzador|self)/.test(t)) return 'self';
  if (/^(toque|touch)/.test(t)) return 'touch';
  if (/^(vista|visión|sight)/.test(t)) return 'sight';
  if (/^(especial|special)/.test(t)) return 'special';
  if (/^(ilimitado|unlimited)/.test(t)) return 'unlimited';
  const km = /^([\d,.]+)\s*km/.exec(t);
  if (km) return `${Number(km[1].replace(',', '.')) * 1000}m`;
  const m = /^([\d,.]+)\s*m\b/.exec(t);
  if (m) return `${Number(m[1].replace(',', '.'))}m`;
  const ft = /^([\d,]+)\s*(?:feet|foot|ft)/.exec(t);
  if (ft) return `${FEET_TO_M(Number(ft[1].replace(',', '')))}m`;
  const mi = /^([\d,]+)\s*miles?/.exec(t);
  if (mi) return `${Number(mi[1]) * 1600}m`; // 1 milla ~ 1,5 km; la comparación es aproximada
  return t.slice(0, 10);
}
export function canonDuration(s) {
  const t = s.toLowerCase();
  const conc = /concentra/.test(t) ? 'C' : '';
  const unit = (u) =>
    /^(minut)/.test(u)
      ? 'min'
      : /^(hora|hour)/.test(u)
        ? 'h'
        : /^(asalto|round)/.test(u)
          ? 'r'
          : /^(día|day)/.test(u)
            ? 'd'
            : u.slice(0, 3);
  const num = /(\d+)\s*(minut\w*|hora\w*|hour\w*|asalto\w*|round\w*|día\w*|day\w*)/.exec(t);
  if (/instant/.test(t)) return 'instant';
  if (/disipad|dispel/.test(t)) return 'dispelled';
  if (num) return conc + num[1] + unit(num[2]);
  return conc + (/especial|special/.test(t) ? 'special' : t.slice(0, 8));
}

const numberTokens = (txt) => txt.match(/\d+(?:d\d+)?/g) ?? [];
const diceTokens = (txt) => txt.match(/\d+d\d+/g) ?? [];

export function spellScore(es, en) {
  if (es.level !== en.level) return -1000;
  if (SCHOOL[es.school.toLowerCase()] !== en.school.toLowerCase()) return -1000;
  let s = 20;
  const esClasses = sortStr(es.classes.map((c) => CLASS[c] ?? c));
  const enClasses = sortStr(en.classes.map((c) => c.toLowerCase()));
  s += esClasses === enClasses ? 10 : -10;
  s += canonTime(es.castingTime, 'es') === canonTime(en.castingTime, 'en') ? 6 : -4;
  s += canonRange(es.range) === canonRange(en.range) ? 6 : -4;
  s += canonDuration(es.duration) === canonDuration(en.duration) ? 6 : -4;
  s +=
    es.components.v === en.components.v &&
    es.components.s === en.components.s &&
    es.components.m === en.components.m
      ? 4
      : -4;
  s += es.ritual === en.ritual ? 2 : -4;
  s += es.concentration === en.concentration ? 2 : -4;
  s += jaccard(diceTokens(es.description), diceTokens(en.description)) * 8;
  s += jaccard(numberTokens(es.description), numberTokens(en.description)) * 6;
  const ratio =
    Math.min(es.description.length, en.description.length) /
    Math.max(es.description.length, en.description.length);
  s += ratio * 4;
  return s;
}

const countOf = (m) =>
  [m.traits, m.actions, m.bonusActions, m.reactions, m.legendaryActions]
    .map((a) => a.length)
    .join('/');

export function monsterScore(es, en) {
  if (es.cr !== en.cr || es.ac !== en.ac || es.hp !== en.hp) return -1000;
  for (const k of ['str', 'dex', 'con', 'int', 'wis', 'cha'])
    if (es.abilities[k] !== en.abilities[k]) return -1000;
  let s = 30;
  s += es.hpFormula === en.hpFormula ? 6 : -3;
  s += JSON.stringify(es.saves) === JSON.stringify(en.saves) ? 6 : -3;
  s += es.initiative === en.initiative ? 3 : -3;
  s += es.xp === en.xp ? 3 : -3;
  s += countOf(es) === countOf(en) ? 10 : -5;
  s +=
    jaccard(
      numberTokens(es.actions.map((a) => a.text).join(' ')),
      numberTokens(en.actions.map((a) => a.text).join(' ')),
    ) * 6;
  s +=
    jaccard(
      numberTokens(es.traits.map((a) => a.text).join(' ')),
      numberTokens(en.traits.map((a) => a.text).join(' ')),
    ) * 4;
  return s;
}

/**
 * Estados: la firma es la secuencia de longitudes de sus párrafos (el español es
 * ~1,2 veces más largo que el inglés, de forma bastante uniforme) más los números.
 */
export function conditionScore(es, en) {
  const pe = es.description.split('\n');
  const pn = en.description.split('\n');
  if (pe.length !== pn.length) return -50;
  let s = 20;
  s += es.hasLevels === en.hasLevels ? 10 : -10;
  const logs = pe.map((p, i) => Math.log(p.length / pn[i].length));
  const mean = logs.reduce((a, b) => a + b, 0) / logs.length;
  const spread = logs.reduce((a, b) => a + Math.abs(b - mean), 0) / logs.length;
  s -= spread * 30;
  s -= Math.abs(mean - Math.log(1.2)) * 10;
  s += jaccard(numberTokens(es.description), numberTokens(en.description)) * 10;
  return s;
}
