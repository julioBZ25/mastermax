// Analizador de perfiles de monstruos del SRD 5.2.1 (español e inglés).
import { clean, joinLines } from './lib/text.mjs';

export const MLANGS = {
  es: {
    start: /^Monstruos de la A$/,
    sections: {
      Atributos: 'traits',
      Acciones: 'actions',
      'Acciones adicionales': 'bonusActions',
      Reacciones: 'reactions',
      'Acciones legendarias': 'legendaryActions',
    },
    ac: /^CA:$/,
    labels: {
      skills: /^Habilidades:$/,
      resist: /^Resistencias:$/,
      vuln: /^Vulnerabilidades:$/,
      immune: /^Inmunidades:$/,
      gear: /^Equipo:$/,
      senses: /^Sentidos:$/,
      languages: /^Idiomas:$/,
      cr: /^VD:$/,
      hp: /^PG:$/,
      speed: /^Velocidad:$/,
    },
    sizes: [
      'Diminuto',
      'Diminuta',
      'Pequeño',
      'Pequeña',
      'Mediano',
      'Mediana',
      'Grande',
      'Enorme',
      'Gargantuesco',
      'Gargantuesca',
    ],
    typeFirst: true,
    conditions: [
      'agarrado',
      'apresado',
      'asustado',
      'aturdido',
      'cansancio',
      'cegado',
      'derribado',
      'ensordecido',
      'envenenado',
      'hechizado',
      'incapacitado',
      'inconsciente',
      'invisible',
      'paralizado',
      'petrificado',
    ],
    attackRe:
      /Tirada de ataque (cuerpo a cuerpo o a distancia|cuerpo a cuerpo|a distancia)\s*:\s*([+−-]\d+)/i,
    // "de daño cortante", "de daño de ácido". Solo los 13 tipos: "daño del tipo elegido" no lo es.
    dmgRe:
      /\d+\s*\((\d+d\d+(?:\s*[+−-]\s*\d+)?)\)\s+de\s+daño\s+(?:de\s+)?(ácido|contundente|cortante|frío|fuego|fuerza|necrótico|perforante|psíquico|radiante|relámpago|trueno|veneno)(?!\p{L})/giu,
    meleeRanged: {
      'cuerpo a cuerpo o a distancia': 'melee-or-ranged',
      'cuerpo a cuerpo': 'melee',
      'a distancia': 'ranged',
    },
  },
  en: {
    start: /^Monsters A–Z$/,
    sections: {
      Traits: 'traits',
      Actions: 'actions',
      'Bonus Actions': 'bonusActions',
      Reactions: 'reactions',
      'Legendary Actions': 'legendaryActions',
    },
    ac: /^AC$/,
    labels: {
      skills: /^Skills$/,
      resist: /^Resistances$/,
      vuln: /^Vulnerabilities$/,
      immune: /^Immunities$/,
      gear: /^Gear$/,
      senses: /^Senses$/,
      languages: /^Languages$/,
      cr: /^CR$/,
      hp: /^HP$/,
      speed: /^Speed$/,
    },
    sizes: ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'],
    typeFirst: false,
    conditions: [
      'blinded',
      'charmed',
      'deafened',
      'exhaustion',
      'frightened',
      'grappled',
      'incapacitated',
      'invisible',
      'paralyzed',
      'petrified',
      'poisoned',
      'prone',
      'restrained',
      'stunned',
      'unconscious',
    ],
    attackRe: /(Melee or Ranged|Melee|Ranged) Attack Roll\s*:\s*([+−-]\d+)/i,
    dmgRe: /\d+\s*\((\d+d\d+(?:\s*[+−-]\s*\d+)?)\)\s+(\p{L}+)\s+damage/giu,
    meleeRanged: { 'melee or ranged': 'melee-or-ranged', melee: 'melee', ranged: 'ranged' },
  },
};

const ABILITY = {
  fue: 'str',
  str: 'str',
  des: 'dex',
  dex: 'dex',
  con: 'con',
  int: 'int',
  sab: 'wis',
  wis: 'wis',
  car: 'cha',
  cha: 'cha',
};
const toInt = (s) => Number(s.replace('−', '-').replace('+', ''));
const normDice = (s) => s.replace(/\s+/g, '').replace(/[−–]/g, '-');

/** Tramo del documento con los perfiles (desde "Monstruos de la A a la Z" hasta el final). */
export function monsterSection(lines, lang) {
  const cfg = MLANGS[lang];
  const i = lines.findIndex((l) => l.size >= 26 && cfg.start.test(l.text));
  if (i < 0) throw new Error('No encuentro "Monstruos de la A a la Z"');
  return lines.slice(i + 1);
}

/** Posiciones de cada perfil: línea de CA/AC, y rango de la cabecera (nombre + tipo). */
export function findStatBlocks(L, lang) {
  const cfg = MLANGS[lang];
  const blocks = [];
  for (let j = 0; j < L.length; j++) {
    const l = L[j];
    const first = l.runs[0];
    if (!(
      l.size === 9 &&
      first?.bold &&
      cfg.ac.test(first.text.replace(/:?$/, lang === 'es' ? ':' : '').trim())
    )) {
      if (!(l.size === 9 && first?.bold && /^(CA:|AC)$/.test(first.text.trim()))) continue;
      if (!cfg.ac.test(first.text.trim())) continue;
    }
    let k = j - 1;
    const typeLines = [];
    while (k >= 0 && L[k].size === 9 && L[k].runs.every((r) => r.italic)) typeLines.unshift(L[k--]);
    const nameLines = [];
    while (k >= 0 && L[k].size >= 14 && L[k].size <= 16 && L[k].sans) nameLines.unshift(L[k--]);
    if (typeLines.length === 0 || nameLines.length === 0) continue;
    // Cabecera de grupo ("Goblins", tamaño 18) justo encima del nombre: no pertenece al perfil anterior.
    let headStart = k + 1;
    while (
      headStart > 0 &&
      L[headStart - 1].size >= 17 &&
      L[headStart - 1].size < 26 &&
      L[headStart - 1].sans
    )
      headStart--;
    blocks.push({ ac: j, headStart, typeLines, nameLines });
  }
  return blocks;
}

function parseTypeLine(text, cfg) {
  const sizeRe = cfg.sizes.join('|');
  let m;
  if (cfg.typeFirst) {
    m = new RegExp(
      `^(.+?) ((?:${sizeRe})(?: o (?:${sizeRe}))?)(?: \\((.*?)\\))?,\\s*(.+)$`,
      'u',
    ).exec(text);
    if (!m) {
      // "Enjambre Mediano de bestias Diminutas, sin alineamiento"
      const sw = new RegExp(`^(Enjambre) ((?:${sizeRe})) (de .+?),\\s*(.+)$`, 'u').exec(text);
      if (!sw) return null;
      return { type: sw[1], size: sw[2], tags: sw[3], alignment: sw[4] };
    }
    return {
      type: m[1],
      size: m[2].replace(/(Diminut|Pequeñ|Median|Gargantuesc)a/g, '$1o'),
      tags: m[3] ?? null,
      alignment: m[4],
    };
  }
  m = new RegExp(
    `^((?:${sizeRe})(?: or (?:${sizeRe}))?) (.+?)(?: \\((.*?)\\))?,\\s*(.+)$`,
    'u',
  ).exec(text);
  if (!m) return null;
  return { size: m[1], type: m[2], tags: m[3] ?? null, alignment: m[4] };
}

function listOf(s) {
  return s
    .split(/[,;]\s*/)
    .map((x) => x.trim())
    .filter(Boolean);
}

function splitImmunities(raw, cfg) {
  const damage = [];
  const cond = [];
  const parts = raw.split(';').map((p) => p.trim());
  const classify = (item, forced) => {
    const key = item
      .replace(/\s*\(.*$/, '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '');
    const isCond = cfg.conditions.some((c) => c.normalize('NFD').replace(/[̀-ͯ]/g, '') === key);
    if (forced === 'cond' || (forced !== 'dmg' && isCond)) cond.push(item);
    else damage.push(item);
  };
  if (parts.length === 2) {
    // "daño; estados"
    listOf(parts[0]).forEach((i) => classify(i, 'dmg'));
    listOf(parts[1]).forEach((i) => classify(i, 'cond'));
  } else {
    // Sin ";": los estados se reconocen por su nombre.
    listOf(raw).forEach((i) => classify(i, null));
  }
  return { damage, cond };
}

/** Línea sin las primeras `skip` tiradas de fuente (el título de un rasgo). */
const without = (l, skip) => ({ ...l, runs: l.runs.slice(skip) });

/**
 * Rasgos/acciones de una sección: [{ name, text }] y el posible texto introductorio.
 * `blocks` compone el texto a partir de las líneas (lo usa el texto en inglés).
 */
function parseFeatures(lines, blocks) {
  const features = [];
  let intro = [];
  let cur = null;
  for (const l of lines) {
    const first = l.runs[0];
    if (cur && cur.open && first?.bold) {
      cur.name = joinLines([cur.name, first.text.trim()]);
      const rest = l.runs
        .slice(1)
        .map((r) => r.text)
        .join('')
        .trim();
      if (rest) cur.paras[0].push(rest);
      if (rest) cur.lines.push(without(l, 1));
      if (/\.$/.test(cur.name)) cur.open = false;
      continue;
    }
    if (first?.bold && first.italic) {
      let name = first.text.trim();
      let rest = l.runs.slice(1);
      cur = { name, paras: [[]], lines: rest.length > 0 ? [without(l, 1)] : [] };
      features.push(cur);
      if (rest.length > 0 || /[.)]$/.test(name)) {
        cur.name = name;
        if (rest.length)
          cur.paras[0].push(
            rest
              .map((r) => r.text)
              .join('')
              .trim(),
          );
      }
      cur.open = !/\.$/.test(name) && rest.length === 0; // el título sigue en la línea siguiente
      continue;
    }
    if (!cur) {
      intro.push(l);
      continue;
    }
    cur.lines.push(l);
    if (l.indent >= 5 && cur.paras[cur.paras.length - 1].length > 0) cur.paras.push([l.text]);
    else cur.paras[cur.paras.length - 1].push(l.text);
  }
  const compose = (ls) =>
    blocks(ls)
      .map((p) => p.text)
      .join('\n');
  const out = features.map((f) => ({
    name: clean(f.name.replace(/\.$/, '')),
    // Algún título lleva su punto final en otra tirada de fuente y queda al principio del texto.
    text: (blocks
      ? compose(f.lines)
      : f.paras
          .map((p) => joinLines(p))
          .filter(Boolean)
          .join('\n')
    ).replace(/^\.\s*/, ''),
  }));
  return { features: out, intro: blocks ? compose(intro) : joinLines(intro.map((l) => l.text)) };
}

function enrichAttack(f, cfg) {
  const a = cfg.attackRe.exec(f.text);
  if (!a) return f;
  const parts = [];
  for (const m of f.text.matchAll(cfg.dmgRe))
    parts.push({ damage: normDice(m[1]), damageType: m[2].toLowerCase() });
  const out = { ...f, attackType: cfg.meleeRanged[a[1].toLowerCase()] ?? null, bonus: toInt(a[2]) };
  if (parts.length > 0) {
    out.damage = parts[0].damage;
    out.damageType = parts[0].damageType;
    if (parts.length > 1) out.extraDamage = parts.slice(1);
  }
  return out;
}

/** Parsea todos los perfiles. */
export function parseMonsters(sectionLines, lang, { blocks: compose, join = joinLines } = {}) {
  const cfg = MLANGS[lang];
  const L = sectionLines;
  const blocks = findStatBlocks(L, lang);
  // Los animales del apéndice van tras el título "Animales".
  const animalsAt = L.findIndex((l) => l.size >= 26 && /^(Animales|Animals)$/.test(l.text));
  const monsters = [];
  const problems = [];
  for (let b = 0; b < blocks.length; b++) {
    const blk = blocks[b];
    const end = b + 1 < blocks.length ? blocks[b + 1].headStart : L.length;
    const name = joinLines(blk.nameLines.map((l) => l.text));
    const typeInfo = parseTypeLine(joinLines(blk.typeLines.map((l) => l.text)), cfg);
    if (!typeInfo) {
      problems.push(`${name}: línea de tipo no reconocida`);
      continue;
    }
    // Cabecera: campos con etiqueta en negrita hasta la primera sección o el primer rasgo.
    const m = {
      name,
      category: animalsAt >= 0 && blk.ac > animalsAt ? 'animal' : 'monster',
      ...typeInfo,
    };
    const fields = {};
    let i = blk.ac;
    let label = null;
    const abilityLines = [];
    for (; i < end; i++) {
      const l = L[i];
      const first = l.runs[0];
      if (l.size === 12 && !first?.bold) break; // sección
      if (l.size === 6) continue; // "MOD. SALV."
      if (l.size === 9.8) {
        abilityLines.push(l);
        continue;
      }
      if (l.size === 9.5) break;
      if (first?.bold && l.size === 9) {
        // La primera línea contiene "CA: 17 Iniciativa: +7 (17)": varios pares etiqueta/valor.
        label = null;
        const pairs = [];
        for (let r = 0; r < l.runs.length; r++) {
          if (l.runs[r].bold) pairs.push({ label: l.runs[r].text.trim(), value: '' });
          else if (pairs.length) pairs[pairs.length - 1].value += l.runs[r].text;
        }
        for (const p of pairs) {
          const key =
            p.label === (lang === 'es' ? 'CA:' : 'AC')
              ? 'ac'
              : p.label === (lang === 'es' ? 'Iniciativa:' : 'Initiative')
                ? 'init'
                : Object.keys(cfg.labels).find((k) => cfg.labels[k].test(p.label));
          if (key) {
            fields[key] = [p.value.trim()];
            label = key;
          }
        }
        continue;
      }
      if (label && l.size === 9 && !first?.bold) fields[label].push(l.text);
    }
    const f = (k) => (fields[k] ? join(fields[k]) : null);
    m.ac = f('ac') ? Number(/^\d+/.exec(f('ac'))?.[0]) : null;
    m.acNote =
      f('ac') && /^\d+\s+\((.*)\)/.exec(f('ac'))?.[1] ? /^\d+\s+\((.*)\)/.exec(f('ac'))[1] : null;
    const init = f('init');
    m.initiative = init ? toInt(init.split(' ')[0]) : null;
    const hp = f('hp');
    const hpm = hp ? /^(\d+)(?:\s*\((.*)\))?$/.exec(hp) : null;
    m.hp = hpm ? Number(hpm[1]) : null;
    m.hpFormula = hpm?.[2] ? normDice(hpm[2]) : null;
    m.speed = f('speed');
    const abil = {};
    const saves = {};
    for (const al of abilityLines) {
      for (const am of al.text.matchAll(/(\p{L}{3})\s*(\d+)\s+([+−-]\d+)\s+([+−-]?\d+)/gu)) {
        const key = ABILITY[am[1].toLowerCase()];
        if (!key) continue;
        abil[key] = Number(am[2]);
        const mod = toInt(am[3]);
        // El PDF omite el signo en un caso ("Int 6 −2 2"): sin signo y con el mismo valor absoluto, es el modificador.
        const signless = /^\d/.test(am[4]);
        const save = signless && Math.abs(toInt(am[4])) === Math.abs(mod) ? mod : toInt(am[4]);
        if (save !== mod) saves[key] = save;
      }
    }
    m.abilities = abil;
    m.saves = saves;
    m.skills = f('skills');
    m.resist = f('resist') ? listOf(f('resist')) : [];
    m.vuln = f('vuln') ? listOf(f('vuln')) : [];
    const imm = f('immune') ? splitImmunities(f('immune'), cfg) : { damage: [], cond: [] };
    m.immune = imm.damage;
    m.condImmune = imm.cond;
    m.gear = f('gear');
    m.senses = f('senses');
    m.languages = f('languages');
    const crRaw = f('cr') ?? '';
    // Miles: espacio (también NBSP U+00A0, U+202F, U+2009), "." o "," entre grupos de 3 cifras.
    const NUM = '\\d{1,3}(?:[\\s\u00a0\u202f\u2009.,]\\d{3})+|\\d+';
    const crm = new RegExp(`^([\\d/]+|None)\\s*\\(\\s*(?:XP\\s+)?(${NUM})`, 'u').exec(crRaw);
    const lairm = new RegExp(`(?:\\bo|\\bor)\\s+(${NUM})\\s*(?:en la guarida|in lair)`, 'u').exec(
      crRaw,
    );
    const toNum = (t) => Number(t.replace(/[^\d]/g, ''));
    m.cr = crm ? crm[1] : null;
    m.xp = crm ? toNum(crm[2]) : null;
    if (lairm) m.xpLair = toNum(lairm[1]);
    m.crRaw = crRaw;
    // Secciones.
    const sectionLinesAll = L.slice(i, end);
    const secs = {};
    let curSec = null;
    for (const l of sectionLinesAll) {
      // Título del capítulo siguiente ("Animales"): el perfil ya ha terminado.
      if (l.size >= 17) break;
      if (l.size === 12 && !l.runs[0]?.bold && cfg.sections[l.text]) {
        curSec = cfg.sections[l.text];
        secs[curSec] = [];
        continue;
      }
      if (curSec) secs[curSec].push(l);
    }
    for (const key of ['traits', 'actions', 'bonusActions', 'reactions', 'legendaryActions']) {
      const parsed = parseFeatures(secs[key] ?? [], compose);
      m[key] = parsed.features.map((x) =>
        key === 'actions' || key === 'bonusActions' || key === 'legendaryActions'
          ? enrichAttack(x, cfg)
          : x,
      );
      if (key === 'legendaryActions' && parsed.intro) m.legendaryIntro = parsed.intro;
    }
    monsters.push(m);
  }
  return { monsters, problems, blocks: blocks.length };
}
