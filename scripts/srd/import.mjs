// Uso: npm run srd:import [-- <opciones de "convex run", p. ej. --prod>]
// Sube data/srd/*.json al despliegue de Convex actual por lotes (npx convex run srd:upsert...).
// Es idempotente: ejecutarlo dos veces no crea duplicados ni cambia nada.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const dataDir = resolve(root, 'data/srd');
const extraArgs = process.argv.slice(2);
// Un argumento de línea de comandos pesa, así que los lotes se mantienen por debajo de este tamaño (bytes).
const MAX_BATCH_BYTES = 90_000;

const read = (f) => JSON.parse(readFileSync(resolve(dataDir, f), 'utf8'));

/** Deja solo los campos que acepta la mutation (el JSON tiene alguno más, p. ej. crRaw). */
const pick = (obj, keys) =>
  Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

const CONDITION_KEYS = ['srdKey', 'nameEs', 'nameEn', 'description', 'hasLevels'];
const SPELL_KEYS = [
  'srdKey',
  'nameEs',
  'nameEn',
  'level',
  'school',
  'castingTime',
  'ritual',
  'range',
  'components',
  'duration',
  'concentration',
  'classes',
  'description',
  'scaling',
  'resolution',
  'saveAbility',
  'damage',
  'damageType',
];
const FEATURE_KEYS = ['name', 'text', 'attackType', 'bonus', 'damage', 'damageType', 'extraDamage'];
const MONSTER_KEYS = [
  'srdKey',
  'nameEs',
  'nameEn',
  'category',
  'size',
  'type',
  'tags',
  'alignment',
  'ac',
  'acNote',
  'initiative',
  'hp',
  'hpFormula',
  'speed',
  'abilities',
  'saves',
  'skills',
  'resist',
  'vuln',
  'immune',
  'condImmune',
  'gear',
  'senses',
  'languages',
  'cr',
  'xp',
  'xpLair',
  'legendaryIntro',
];
const SECTIONS = ['traits', 'actions', 'bonusActions', 'reactions', 'legendaryActions'];

function monsterItem(m) {
  const out = pick(m, MONSTER_KEYS);
  for (const s of SECTIONS) out[s] = m[s].map((f) => pick(f, FEATURE_KEYS));
  // Los campos "nullables" de la mutation deben viajar como null, no faltar.
  for (const k of ['tags', 'acNote', 'hpFormula', 'skills', 'gear', 'languages'])
    if (out[k] === undefined) out[k] = null;
  return out;
}

function batches(items) {
  const out = [];
  let cur = [];
  let size = 0;
  for (const it of items) {
    const n = JSON.stringify(it).length;
    if (cur.length > 0 && size + n > MAX_BATCH_BYTES) {
      out.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(it);
    size += n;
  }
  if (cur.length) out.push(cur);
  return out;
}

function run(fn, items) {
  const total = { inserted: 0, updated: 0, unchanged: 0 };
  const parts = batches(items);
  parts.forEach((part, i) => {
    const out = execFileSync(
      'npx',
      ['convex', 'run', fn, JSON.stringify({ items: part }), ...extraArgs],
      {
        cwd: root,
        env: process.env,
        encoding: 'utf8',
        maxBuffer: 10 * 1024 * 1024,
      },
    );
    // `convex run` imprime el valor devuelto como JSON (puede ir precedido de líneas de log).
    const json = out.slice(out.indexOf('{'));
    const r = JSON.parse(json);
    for (const k of Object.keys(total)) total[k] += r[k];
    process.stdout.write(
      `  ${fn} lote ${i + 1}/${parts.length}: +${r.inserted} ~${r.updated} =${r.unchanged}\n`,
    );
  });
  return total;
}

const conditions = read('conditions.json').map((c) => pick(c, CONDITION_KEYS));
const spells = read('spells.json').map((s) => pick(s, SPELL_KEYS));
const monsters = read('monsters.json').map(monsterItem);

const summary = {
  conditions: run('srd:upsertConditions', conditions),
  spells: run('srd:upsertSpells', spells),
  monsters: run('srd:upsertMonsters', monsters),
};
console.log('Importación terminada:', JSON.stringify(summary));
