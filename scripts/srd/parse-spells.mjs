// Analizador de conjuros del SRD 5.2.1 (español e inglés) a partir de líneas de pdf-text.mjs.
import { joinLines, normalize } from './lib/text.mjs';
import { paragraphs } from './lib/paragraphs.mjs';

export const LANGS = {
  es: {
    sectionStart: /^Descripciones de conjuros$/,
    sectionEnd: /^Glosario de reglas$/,
    levelLine: [
      { re: /^(\p{L}+) de nivel (\d) \((.*)\)$/u, school: 1, levelGroup: 2, classes: 3 },
      { re: /^Truco de (\p{L}+) \((.*)\)$/u, school: 1, fixedLevel: 0, classes: 2 },
    ],
    labels: {
      time: /^Tiempo de lanzamiento:$/,
      range: /^Alcance:$/,
      components: /^Componentes:$/,
      duration: /^Duración:$/,
    },
    ritual: /\s+(?:o|u)\s+(?:un\s+)?ritual$/i,
    concentration: /^Concentración/i,
    scalingLead: /^(Con un espacio de conjuro de nivel superior|Mejora de truco)\.?$/,
    saveRe:
      /tirada de salvación de (Fuerza|Destreza|Constitución|Inteligencia|Sabiduría|Carisma)/gi,
    attackRe: /ataque (?:de conjuro|cuerpo a cuerpo de conjuro|a distancia de conjuro)/i,
    damageRe:
      /(\d+d\d+(?:\s*[+−–-]\s*\d+)?)\s+de\s+daño\s+(?:de\s+)?(ácido|contundente|cortante|frío|fuego|fuerza|necrótico|perforante|psíquico|radiante|relámpago|trueno|veneno)/gi,
    abilities: {
      fuerza: 'str',
      destreza: 'dex',
      constitución: 'con',
      inteligencia: 'int',
      sabiduría: 'wis',
      carisma: 'cha',
    },
  },
  en: {
    sectionStart: /^Spell Descriptions$/,
    sectionEnd: /^Rules Glossary$/,
    levelLine: [
      { re: /^Level (\d) (\p{L}+) \((.*)\)$/u, school: 2, levelGroup: 1, classes: 3 },
      { re: /^(\p{L}+) Cantrip \((.*)\)$/u, school: 1, fixedLevel: 0, classes: 2 },
    ],
    labels: {
      time: /^Casting Time:$/,
      range: /^Range:$/,
      components: /^Components?:$/, // "Component:" es una errata del PDF (Barkskin)
      duration: /^Duration:$/,
    },
    ritual: /\s+or\s+Ritual$/i,
    concentration: /^Concentration/i,
    scalingLead: /^(Using a Higher-Level Spell Slot|Cantrip Upgrade)\.?$/,
    saveRe: /(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw/gi,
    attackRe: /spell attack/i,
    damageRe:
      /(\d+d\d+(?:\s*[+−–-]\s*\d+)?)\s+(Acid|Bludgeoning|Cold|Fire|Force|Lightning|Necrotic|Piercing|Poison|Psychic|Radiant|Slashing|Thunder)\s+damage/gi,
    abilities: {
      strength: 'str',
      dexterity: 'dex',
      constitution: 'con',
      intelligence: 'int',
      wisdom: 'wis',
      charisma: 'cha',
    },
  },
};

/** Versalitas del PDF ("SplASh"): una mayúscula tras una minúscula pasa a minúscula. */
export function fixCaps(name) {
  let out = '';
  for (const ch of name) {
    const prev = out[out.length - 1];
    out += prev && /\p{Ll}/u.test(prev) && /\p{Lu}/u.test(ch) ? ch.toLowerCase() : ch;
  }
  return out;
}

const isHeading = (l) => l.sans && l.size === 12 && l.runs[0]?.bold && l.runs.length === 1;

/** Extrae el tramo de líneas que contiene las descripciones de conjuros. */
export function spellSection(lines, lang) {
  const cfg = LANGS[lang];
  const start = lines.findIndex((l) => l.size >= 18 && cfg.sectionStart.test(l.text));
  if (start < 0) throw new Error('No encuentro el inicio de las descripciones de conjuros');
  let end = lines.findIndex((l, i) => i > start && l.size >= 26 && cfg.sectionEnd.test(l.text));
  if (end < 0) end = lines.length;
  return lines.slice(start + 1, end);
}

/** Dados normalizados: "7d8 + 30" -> "7d8+30". */
const normDice = (s) => s.replace(/\s+/g, '').replace(/[−–]/g, '-');

/** Detecta cómo se resuelve un conjuro y su daño. Lo dudoso queda en null. */
export function inferMechanics(description, lang) {
  const cfg = LANGS[lang];
  const attack = cfg.attackRe.test(description);
  const saves = new Set();
  for (const m of description.matchAll(cfg.saveRe)) saves.add(cfg.abilities[m[1].toLowerCase()]);
  const dmg = new Map();
  for (const m of description.matchAll(cfg.damageRe))
    dmg.set(`${normDice(m[1])}|${m[2].toLowerCase()}`, [normDice(m[1]), m[2].toLowerCase()]);
  let resolution = null;
  let saveAbility = null;
  if (attack && saves.size === 0) resolution = 'attack';
  else if (!attack && saves.size >= 1) {
    resolution = 'save';
    if (saves.size === 1) saveAbility = [...saves][0];
  } else if (!attack && saves.size === 0) resolution = dmg.size > 0 ? 'auto' : 'none';
  // attack && saves (ataque y salvación a la vez): dudoso, resolution queda null
  let damage = null;
  let damageType = null;
  if (dmg.size === 1) [damage, damageType] = [...dmg.values()][0];
  return { resolution, saveAbility, damage, damageType };
}

function parseComponents(text) {
  const m = /^([VSM](?:,\s*[VSM])*)\s*(?:\((.*)\))?$/s.exec(text.trim());
  if (!m) return { v: false, s: false, m: false, material: null, text };
  const flags = m[1].split(',').map((x) => x.trim());
  return {
    v: flags.includes('V'),
    s: flags.includes('S'),
    m: flags.includes('M'),
    material: m[2] ? m[2].trim() : null,
    text: text.trim(),
  };
}

/**
 * Parsea todos los conjuros del tramo de descripciones.
 * `blocks` cambia cómo se agrupan las líneas del cuerpo (lo usa el texto en inglés).
 */
export function parseSpells(sectionLines, lang, { blocks = paragraphs } = {}) {
  const cfg = LANGS[lang];
  const spells = [];
  let i = 0;
  const L = sectionLines;
  const levelInfo = (idx) => {
    // La línea de escuela puede ocupar dos líneas cursivas.
    let t = L[idx]?.runs.every((r) => r.italic) ? L[idx].text : null;
    if (t === null) return null;
    let used = 1;
    if (!/\)$/.test(t) && L[idx + 1]?.runs.every((r) => r.italic)) {
      t = joinLines([t, L[idx + 1].text]);
      used = 2;
    }
    for (const f of cfg.levelLine) {
      const m = f.re.exec(t);
      if (m) {
        const school = m[f.school];
        return {
          school: school[0].toUpperCase() + school.slice(1),
          level: f.levelGroup ? Number(m[f.levelGroup]) : f.fixedLevel,
          classes: m[f.classes],
          used,
        };
      }
    }
    return null;
  };
  const heads = [];
  for (; i < L.length; i++) {
    if (isHeading(L[i])) {
      const info = levelInfo(i + 1);
      if (info) heads.push({ idx: i, info });
    }
  }
  for (let h = 0; h < heads.length; h++) {
    const { idx, info } = heads[h];
    const endIdx = h + 1 < heads.length ? heads[h + 1].idx : L.length;
    const nameEs = fixCaps(L[idx].text);
    let p = idx + 1 + info.used;
    const fields = {};
    // Campos con etiqueta en negrita; el valor puede continuar en líneas siguientes.
    let current = null;
    for (; p < endIdx; p++) {
      const l = L[p];
      const first = l.runs[0];
      const labelKey = first?.bold
        ? Object.keys(cfg.labels).find((k) => cfg.labels[k].test(first.text.trim()))
        : undefined;
      if (labelKey) {
        current = labelKey;
        fields[current] = [
          l.runs
            .slice(1)
            .map((r) => r.text)
            .join('')
            .trim(),
        ];
        continue;
      }
      if (current && l.size === 9.5 && l.sans && !first?.bold && current !== 'duration') {
        fields[current].push(l.text);
        continue;
      }
      if (current === 'duration') break;
      break;
    }
    const get = (k) => joinLines(fields[k] ?? []);
    const body = L.slice(p, endIdx);
    const paras = blocks(body);
    const description = paras.map((q) => q.text).join('\n');
    const scalingIdx = paras.findIndex((q) => q.boldLead && cfg.scalingLead.test(q.boldLead));
    const scaling =
      scalingIdx >= 0
        ? paras
            .slice(scalingIdx)
            .map((q) => q.text)
            .join('\n')
        : null;
    let castingTime = get('time');
    const ritual = cfg.ritual.test(castingTime);
    if (ritual) castingTime = castingTime.replace(cfg.ritual, '');
    const duration = get('duration');
    const classes = info.classes
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);
    spells.push({
      nameEs: lang === 'es' ? nameEs : undefined,
      nameEn: lang === 'en' ? nameEs : undefined,
      level: info.level,
      school: info.school,
      castingTime,
      ritual,
      range: get('range'),
      components: parseComponents(get('components')),
      duration,
      concentration: cfg.concentration.test(duration),
      classes,
      description,
      scaling,
      ...inferMechanics(description, lang),
    });
  }
  return spells.map((s) => JSON.parse(JSON.stringify(s)));
}

/**
 * Filas de las listas de conjuros por clase: { name, school, special, classKey, level }.
 * Los nombres largos se parten en dos líneas ("... explosión Evocación C" / "retardada"):
 * una línea en minúscula sin escuela continúa el nombre de la fila anterior.
 */
export function parseClassLists(lines, lang) {
  const schools =
    lang === 'es'
      ? 'Abjuración|Adivinación|Conjuración|Encantamiento|Evocación|Ilusionismo|Nigromancia|Transmutación'
      : 'Abjuration|Divination|Conjuration|Enchantment|Evocation|Illusion|Necromancy|Transmutation';
  const dash = '[—–-]';
  const rowRe = new RegExp(`^(.+?) (${schools}) (${dash}|[CRM](?:, [CRM])*)$`, 'u');
  const rows = [];
  let cls = null;
  let level = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const t = l.text;
    let m;
    if (lang === 'es') {
      if ((m = /^Trucos \(conjuros de (\p{L}+) de nivel 0\)$/u.exec(t))) [cls, level] = [m[1], 0];
      else if ((m = /^Conjuros de (\p{L}+) de nivel (\d)$/u.exec(t)))
        [cls, level] = [m[1], Number(m[2])];
    } else {
      if ((m = /^Cantrips \(Level 0 (\p{L}+) Spells\)$/u.exec(t))) [cls, level] = [m[1], 0];
      else if ((m = /^Level (\d) (\p{L}+) Spells$/u.exec(t))) [cls, level] = [m[2], Number(m[1])];
    }
    const r = rowRe.exec(t);
    if (!r || !cls || l.size > 10) continue;
    let name = r[1].trim();
    // El resto del nombre baja a la línea siguiente (minúscula y sin escuela).
    for (let fwd = 1; fwd <= 2; fwd++) {
      const next = lines[i + fwd];
      if (
        !next ||
        next.page !== l.page ||
        next.col !== l.col ||
        rowRe.test(next.text) ||
        !/^\p{Ll}/u.test(next.text)
      )
        break;
      name += ' ' + next.text;
    }
    rows.push({ name, school: r[2], special: r[3], classKey: cls.toLowerCase(), level });
  }
  return rows;
}

export const spellNameKey = (s) => normalize(s);
