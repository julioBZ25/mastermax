// Uso: node scripts/srd/extract.mjs <SRD_ES.pdf> <SRD_EN.pdf> [--out data/srd]
// Lee los dos PDF oficiales del SRD 5.2.1, analiza estados, conjuros y monstruos,
// empareja ES<->EN por firma y escribe los JSON en data/srd/ (los textos en inglés
// van aparte, en *.en.json).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractPages } from './pdf-text.mjs';
import { parseConditions } from './parse-conditions.mjs';
import { parseSpells, spellSection, parseClassLists } from './parse-spells.mjs';
import { monsterSection, parseMonsters } from './parse-monsters.mjs';
import { matchItems } from './lib/match.mjs';
import { conditionScore, monsterScore, spellScore } from './match.mjs';
import { normalize, slug } from './lib/text.mjs';
import { buildEnglish } from './en.mjs';

const here = dirname(fileURLToPath(import.meta.url));

/** Cuentas esperadas, derivadas del propio PDF (independientes de los analizadores). */
export function deriveExpected(esLines, enLines, parsed) {
  const out = {};
  const listsEs = parseClassLists(esLines, 'es');
  const listsEn = parseClassLists(enLines, 'en');
  const namesEs = new Set(listsEs.map((r) => r.name));
  const namesEn = new Set(listsEn.map((r) => r.name));
  out.spells = {
    classListUniqueEs: namesEs.size,
    classListUniqueEn: namesEn.size,
    // Conjuros con su descripción pero sin fila en ninguna lista por clase.
    notInClassListsEs: parsed.spellNamesEs.filter((n) => !namesEs.has(n)),
    notInClassListsEn: parsed.spellNamesEn.filter((n) => !namesEn.has(n)),
    classListNotParsedEs: [...namesEs].filter((n) => !parsed.spellNamesEs.includes(n)),
    classListNotParsedEn: [...namesEn].filter((n) => !parsed.spellNamesEn.includes(n)),
  };
  const countVd = (lines, lang) => {
    const sec = monsterSection(lines, lang);
    const animalsAt = sec.findIndex((l) => l.size >= 26 && /^(Animales|Animals)$/.test(l.text));
    const vd = sec
      .map((l, i) =>
        l.size === 9 && l.runs[0]?.bold && /^(VD:|CR)$/.test(l.runs[0].text.trim()) ? i : -1,
      )
      .filter((i) => i >= 0);
    return { total: vd.length, animals: vd.filter((i) => i > animalsAt).length };
  };
  out.monstersEs = countVd(esLines, 'es');
  out.monstersEn = countVd(enLines, 'en');
  // Índice del documento (páginas 2-4): todos los nombres de monstruo deben aparecer.
  const toc = esLines
    .filter((l) => l.page >= 2 && l.page <= 4)
    .map((l) => l.text)
    .join(' ');
  out.tocText = normalize(toc);
  return out;
}

export async function run(esPdf, enPdf, outDir) {
  const overridesPath = resolve(outDir, 'overrides.json');
  const overrides = existsSync(overridesPath)
    ? JSON.parse(readFileSync(overridesPath, 'utf8'))
    : {};
  const [esPages, enPages] = [await extractPages(esPdf), await extractPages(enPdf)];
  const esLines = esPages.flat();
  const enLines = enPages.flat();
  const stats = {};

  // Estados
  const condEs = parseConditions(esLines, 'es');
  const condEn = parseConditions(enLines, 'en');
  const cm = matchItems(condEs.conditions, condEn.conditions, conditionScore, {
    keyEs: (x) => x.name,
    keyEn: (x) => x.name,
    overrides: overrides.conditions,
    minMargin: 3,
  });
  stats.conditions = summarize(cm);
  const conditions = cm.pairs.map((p) => ({
    srdKey: slug(p.en.name),
    nameEs: p.es.name,
    nameEn: p.en.name,
    description: p.es.description,
    hasLevels: p.es.hasLevels,
  }));

  // Conjuros
  const spEs = parseSpells(spellSection(esLines, 'es'), 'es');
  const spEn = parseSpells(spellSection(enLines, 'en'), 'en');
  const sm = matchItems(spEs, spEn, spellScore, {
    keyEs: (x) => x.nameEs,
    keyEn: (x) => x.nameEn,
    overrides: overrides.spells,
  });
  stats.spells = summarize(sm);
  const spells = sm.pairs.map((p) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { nameEs: _n, ...rest } = p.es;
    return { srdKey: slug(p.en.nameEn), nameEs: p.es.nameEs, nameEn: p.en.nameEn, ...rest };
  });

  // Monstruos y animales
  const moEs = parseMonsters(monsterSection(esLines, 'es'), 'es');
  const moEn = parseMonsters(monsterSection(enLines, 'en'), 'en');
  const mm = matchItems(moEs.monsters, moEn.monsters, monsterScore, {
    keyEs: (x) => x.name,
    keyEn: (x) => x.name,
    overrides: overrides.monsters,
  });
  stats.monsters = summarize(mm);
  const monsters = mm.pairs.map((p) => {
    const { name, ...rest } = p.es;
    return { srdKey: slug(p.en.name), nameEs: name, nameEn: p.en.name, ...rest };
  });

  const expected = deriveExpected(esLines, enLines, {
    spellNamesEs: spEs.map((s) => s.nameEs),
    spellNamesEn: spEn.map((s) => s.nameEn),
  });
  expected.conditions = { listedEs: condEs.listed, listedEn: condEn.listed };
  expected.parseProblems = [...moEs.problems, ...moEn.problems];

  const unresolved = { conditions: cm.unresolved, spells: sm.unresolved, monsters: mm.unresolved };
  const failed = Object.entries(unresolved).filter(([, v]) => v.length > 0);
  if (failed.length > 0) {
    for (const [k, v] of failed) console.error(`Sin emparejar (${k}):`, JSON.stringify(v, null, 1));
    console.error('Añade esos pares a data/srd/overrides.json y vuelve a ejecutar.');
    return { ok: false, stats };
  }
  const byKey = (a, b) => a.srdKey.localeCompare(b.srdKey);
  const w = (name, data) =>
    writeFileSync(resolve(outDir, name), JSON.stringify(data, null, 1) + '\n');
  mkdirSync(outDir, { recursive: true });
  w('conditions.json', conditions.sort(byKey));
  w('spells.json', spells.sort(byKey));
  w('monsters.json', monsters.sort(byKey));
  const english = buildEnglish(enLines, { conditions, spells, monsters });
  w('conditions.en.json', english.conditions);
  w('spells.en.json', english.spells);
  w('monsters.en.json', english.monsters);
  const { tocText, ...expectedOut } = expected;
  w('expected.json', {
    ...expectedOut,
    tocNamesFound: monsters.filter((m) => tocText.includes(normalize(m.nameEs))).length,
  });
  w('meta.json', {
    source: 'SRD 5.2.1 (CC-BY-4.0), edición oficial en español; la inglesa solo da nameEn y srdKey',
    counts: {
      conditions: conditions.length,
      spells: spells.length,
      monsters: monsters.filter((m) => m.category === 'monster').length,
      animals: monsters.filter((m) => m.category === 'animal').length,
    },
    matching: stats,
  });
  return {
    ok: true,
    stats,
    counts: { conditions: conditions.length, spells: spells.length, monsters: monsters.length },
  };
}

function summarize(m) {
  return {
    auto: m.pairs.filter((p) => p.how === 'auto').length,
    override: m.pairs.filter((p) => p.how === 'override').length,
    unresolved: m.unresolved.length,
    unmatchedEn: m.unmatchedEn.length,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const outIdx = args.indexOf('--out');
  const outDir = resolve(outIdx >= 0 ? args[outIdx + 1] : resolve(here, '../../data/srd'));
  const pdfs = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--out');
  if (pdfs.length < 2) {
    console.error('Uso: node scripts/srd/extract.mjs <SRD_ES.pdf> <SRD_EN.pdf> [--out data/srd]');
    process.exit(2);
  }
  const r = await run(resolve(pdfs[0]), resolve(pdfs[1]), outDir);
  console.log(JSON.stringify(r, null, 1));
  process.exit(r.ok ? 0 : 1);
}
