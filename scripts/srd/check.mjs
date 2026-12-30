// Comprobaciones de completitud del contenido SRD (npm run srd:check).
// Sin argumentos valida data/srd/*.json contra data/srd/expected.json (derivado del PDF).
// Con dos PDF (ES EN) vuelve a extraer todo a un directorio temporal y exige que sea idéntico.
import { readFileSync, mkdtempSync, existsSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize } from './lib/text.mjs';
import { checkEnglish } from './check-en.mjs';
import { checkDistances } from './check-distances.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const DATA = resolve(here, '../../data/srd');

export function loadData(dir = DATA) {
  const read = (f) => JSON.parse(readFileSync(resolve(dir, f), 'utf8'));
  return {
    conditions: read('conditions.json'),
    spells: read('spells.json'),
    monsters: read('monsters.json'),
    expected: read('expected.json'),
    overrides: existsSync(resolve(dir, 'overrides.json')) ? read('overrides.json') : {},
    english: {
      conditions: read('conditions.en.json'),
      spells: read('spells.en.json'),
      monsters: read('monsters.en.json'),
    },
  };
}

export const XP_BY_CR = {
  0: 10,
  '1/8': 25,
  '1/4': 50,
  '1/2': 100,
  1: 200,
  2: 450,
  3: 700,
  4: 1100,
  5: 1800,
  6: 2300,
  7: 2900,
  8: 3900,
  9: 5000,
  10: 5900,
  11: 7200,
  12: 8400,
  13: 10000,
  14: 11500,
  15: 13000,
  16: 15000,
  17: 18000,
  18: 20000,
  19: 22000,
  20: 25000,
  21: 33000,
  22: 41000,
  23: 50000,
  24: 62000,
  25: 75000,
  26: 90000,
  27: 105000,
  28: 120000,
  29: 135000,
  30: 155000,
};

/** Media (redondeada hacia abajo) de "NdM+K"; null si no hay fórmula. */
export function hpAverage(formula) {
  const f = /^(\d+)d(\d+)\s*(?:([+−-])\s*(\d+))?$/u.exec(formula ?? '');
  if (!f) return null;
  const bonus = f[3] ? (f[3] === '+' ? 1 : -1) * Number(f[4]) : 0;
  return Math.floor((Number(f[1]) * (Number(f[2]) + 1)) / 2) + bonus;
}

const DAMAGE_TYPES = new Set([
  'ácido',
  'contundente',
  'cortante',
  'frío',
  'fuego',
  'fuerza',
  'necrótico',
  'perforante',
  'psíquico',
  'radiante',
  'relámpago',
  'trueno',
  'veneno',
]);

/** Un título de capítulo o de sección del perfil colado tras el último punto de un texto. */
export const GLUED_TITLE =
  /[.:)]\s*(?:Animales|Animals|Atributos|Traits|Acciones(?: adicionales| legendarias)?|(?:Bonus |Legendary )?Actions|Reacciones|Reactions)$/;

const ABIL = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

/** Devuelve la lista de errores (vacía si todo cuadra). */
export function checkData({ conditions, spells, monsters, expected, overrides, english }) {
  const errors = [];
  const err = (m) => errors.push(m);
  const dupKeys = (arr, what) => {
    const seen = new Set();
    for (const x of arr) {
      if (!x.srdKey) err(`${what}: ${x.nameEs ?? '?'} sin srdKey`);
      else if (seen.has(x.srdKey)) err(`${what}: srdKey duplicado ${x.srdKey}`);
      seen.add(x.srdKey);
    }
  };

  // Estados: el glosario enumera los estados en la entrada "Estado".
  dupKeys(conditions, 'estados');
  const listedEs = new Set(expected.conditions.listedEs);
  if (conditions.length !== listedEs.size)
    err(`estados: ${conditions.length} analizados, ${listedEs.size} esperados`);
  for (const n of listedEs) if (!conditions.some((c) => c.nameEs === n)) err(`estados: falta ${n}`);
  for (const c of conditions) {
    if (!c.nameEs || !c.nameEn || !c.description) err(`estados: ${c.srdKey} incompleto`);
    if (typeof c.hasLevels !== 'boolean') err(`estados: ${c.srdKey} sin hasLevels`);
  }

  // Conjuros: unión de las listas por clase + los declarados sin lista.
  dupKeys(spells, 'conjuros');
  const allowed = new Set(overrides.spellsNotInClassLists ?? []);
  const e = expected.spells;
  const outside = e.notInClassListsEs.filter((n) => !allowed.has(n));
  if (outside.length)
    err(`conjuros: descritos pero sin lista por clase y no permitidos: ${outside.join(', ')}`);
  if (e.classListNotParsedEs.length)
    err(`conjuros: en listas pero sin descripción: ${e.classListNotParsedEs.join(', ')}`);
  const expectedSpells = e.classListUniqueEs + e.notInClassListsEs.length;
  if (spells.length !== expectedSpells)
    err(`conjuros: ${spells.length} analizados, ${expectedSpells} esperados`);
  if (e.classListUniqueEn + e.notInClassListsEn.length !== expectedSpells)
    err('conjuros: ES y EN no coinciden en el total');
  for (const s of spells) {
    const id = s.srdKey;
    if (!Number.isInteger(s.level) || s.level < 0 || s.level > 9)
      err(`conjuro ${id}: nivel inválido`);
    for (const k of [
      'nameEs',
      'nameEn',
      'school',
      'castingTime',
      'range',
      'duration',
      'description',
    ])
      if (!s[k]) err(`conjuro ${id}: falta ${k}`);
    if (!s.components || typeof s.components.v !== 'boolean') err(`conjuro ${id}: componentes`);
    if (!Array.isArray(s.classes) || s.classes.length === 0) err(`conjuro ${id}: sin clases`);
    if (s.resolution !== null && !['attack', 'save', 'auto', 'none'].includes(s.resolution))
      err(`conjuro ${id}: resolution ${s.resolution}`);
    if (s.damage !== null && !/^\d+d\d+([+-]\d+)?$/.test(s.damage))
      err(`conjuro ${id}: dados ${s.damage}`);
  }

  // Monstruos (perfiles + animales).
  dupKeys(monsters, 'monstruos');
  const me = expected.monstersEs;
  if (monsters.length !== me.total)
    err(`monstruos: ${monsters.length} analizados, ${me.total} esperados (líneas VD del PDF)`);
  const animals = monsters.filter((m) => m.category === 'animal').length;
  if (animals !== me.animals) err(`animales: ${animals} analizados, ${me.animals} esperados`);
  if (expected.monstersEn.total !== me.total) err('monstruos: ES y EN no coinciden en el total');
  if (expected.tocNamesFound !== monsters.length)
    err(`monstruos: ${expected.tocNamesFound} de ${monsters.length} nombres aparecen en el índice`);
  for (const p of expected.parseProblems ?? []) err(`monstruos: ${p}`);
  for (const m of monsters) {
    const id = m.srdKey;
    if (!Number.isInteger(m.ac) || !Number.isInteger(m.hp) || !m.cr || !Number.isInteger(m.xp))
      err(`monstruo ${id}: CA/PG/VD`);
    if (!m.abilities || ABIL.some((k) => !Number.isInteger(m.abilities[k])))
      err(`monstruo ${id}: características`);
    for (const k of ['nameEs', 'nameEn', 'size', 'type', 'alignment', 'speed', 'senses'])
      if (!m[k]) err(`monstruo ${id}: falta ${k}`);
    if (
      ![m.traits, m.actions, m.bonusActions, m.reactions, m.legendaryActions].some(
        (a) => a.length > 0,
      )
    )
      err(`monstruo ${id}: sin rasgos ni acciones`);
    if (!['monster', 'animal'].includes(m.category)) err(`monstruo ${id}: categoría`);
  }
  // Tipos de daño: solo los 13 del SRD, en ataques y en conjuros.
  const badType = (t) => t !== undefined && t !== null && !DAMAGE_TYPES.has(t);
  for (const s of spells)
    if (badType(s.damageType)) err(`conjuro ${s.srdKey}: tipo de daño "${s.damageType}"`);
  for (const m of monsters)
    for (const section of ['traits', 'actions', 'bonusActions', 'reactions', 'legendaryActions'])
      for (const f of m[section]) {
        for (const t of [f.damageType, ...(f.extraDamage ?? []).map((e) => e.damageType)])
          if (badType(t)) err(`monstruo ${m.srdKey} ${f.name}: tipo de daño "${t}"`);
        if (f.text.startsWith('.')) err(`monstruo ${m.srdKey} ${f.name}: empieza por punto`);
        if (GLUED_TITLE.test(f.text))
          err(`monstruo ${m.srdKey} ${f.name}: título de sección pegado al final`);
      }
  // Los estados de las inmunidades de los perfiles deben existir en el glosario.
  const known = new Set(conditions.map((c) => normalize(c.nameEs)));
  for (const m of monsters)
    for (const c of m.condImmune)
      if (!known.has(normalize(c.replace(/\s*\(.*$/, ''))))
        err(`monstruo ${m.srdKey}: estado desconocido "${c}"`);
  // PX oficiales por VD (tabla estándar 0-30) y PG = media de la fórmula de dados.
  for (const m of monsters) {
    const want = XP_BY_CR[m.cr];
    if (want === undefined) err(`monstruo ${m.srdKey}: VD desconocido "${m.cr}"`);
    else if (m.xp !== want && overrides?.xpExceptions?.[m.srdKey] !== m.xp)
      err(`monstruo ${m.srdKey}: PX ${m.xp}, la tabla de VD ${m.cr} dice ${want}`);
    const avg = hpAverage(m.hpFormula);
    if (avg !== null && avg !== m.hp)
      err(`monstruo ${m.srdKey}: PG ${m.hp} no es la media de ${m.hpFormula} (${avg})`);
  }
  if (english) errors.push(...checkEnglish({ conditions, spells, monsters }, english));
  if (english) errors.push(...checkDistances({ conditions, spells, monsters }, english));
  return errors;
}

export function counts({ conditions, spells, monsters }) {
  return {
    conditions: conditions.length,
    spells: spells.length,
    monsters: monsters.filter((m) => m.category === 'monster').length,
    animals: monsters.filter((m) => m.category === 'animal').length,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const data = loadData();
  const errors = checkData(data);
  console.log('Recuentos:', JSON.stringify(counts(data)));
  const pdfs = process.argv.slice(2);
  if (pdfs.length >= 2) {
    const { run } = await import('./extract.mjs');
    const tmp = mkdtempSync(resolve(tmpdir(), 'srd-check-'));
    cpSync(resolve(DATA, 'overrides.json'), resolve(tmp, 'overrides.json'));
    const r = await run(resolve(pdfs[0]), resolve(pdfs[1]), tmp);
    if (!r.ok) errors.push('la reextracción falló');
    else {
      for (const f of [
        'conditions.json',
        'spells.json',
        'monsters.json',
        'expected.json',
        'conditions.en.json',
        'spells.en.json',
        'monsters.en.json',
      ]) {
        if (readFileSync(resolve(tmp, f), 'utf8') !== readFileSync(resolve(DATA, f), 'utf8'))
          errors.push(`${f}: difiere de la extracción del PDF`);
      }
      console.log('Reextracción del PDF idéntica a data/srd:', errors.length === 0);
    }
  }
  if (errors.length) {
    console.error(`FALLOS (${errors.length}):\n- ` + errors.join('\n- '));
    process.exit(1);
  }
  console.log('srd:check OK');
}
