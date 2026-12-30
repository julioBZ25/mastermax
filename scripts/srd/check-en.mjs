// Comprobaciones de los textos en inglés (data/srd/*.en.json) contra los españoles.
import { GLUED_TITLE } from './check.mjs';
import { SECTIONS, TERMS, dcs, dice } from './en.mjs';

export const EN_TOTALS = { conditions: 15, spells: 339, monsters: 330 };

/** El manual español y el inglés difieren de verdad en estas cifras (revisado en los PDF). */
// Mirror Image: el inglés dice "roll a d6" y el español "tira 1d6".
// Reincarnate: la tabla va a dos columnas con "1d10" en cada cabecera; en inglés queda una.
const DICE_EXCEPTIONS = new Set(['conjuro mirror-image', 'conjuro reincarnate']);

/** Letras y palabras españolas. "Con" con mayúscula es la característica inglesa. */
const SPANISH =
  /[áíóúñ¿¡]|(?<![\p{L}’])(?:el|los|las|una|del|con|que|por|para|daño|tirada|conjuro)(?![\p{L}’])/u;
/** Cabeceras, pies de página y restos de maquetación. */
const FURNITURE = /System Reference Document|SRD 5\.2|===|\ufffd|[\ufb00-\ufb06]|\p{L}[‑­]/u;

const EN_DAMAGE =
  /\d+\s*\(\d+d\d+(?:\s*[+−–-]\s*\d+)?\)\s+(Acid|Bludgeoning|Cold|Fire|Force|Lightning|Necrotic|Piercing|Poison|Psychic|Radiant|Slashing|Thunder)\s+damage/g;
const sorted = (a) => [...a].sort().join(',');

export function checkEnglish(es, en) {
  const errors = [];
  const err = (m) => errors.push(m);

  const text = (where, s, min = 1) => {
    if (typeof s !== 'string' || s.length < min) return err(`${where}: vacío o demasiado corto`);
    if (s !== s.trim() || /^[.,;:)]/.test(s) || / {2}/.test(s)) err(`${where}: mal recortado`);
    if (SPANISH.test(s)) err(`${where}: parece español ("${SPANISH.exec(s)[0]}")`);
    if (FURNITURE.test(s)) err(`${where}: restos de maquetación ("${FURNITURE.exec(s)[0]}")`);
  };
  /** Misma cantidad de dados y CD en los dos idiomas. */
  const same = (where, a, b) => {
    if (sorted(dice(a)) !== sorted(dice(b)) && !DICE_EXCEPTIONS.has(where))
      err(`${where}: dados ${sorted(dice(a))} / ${sorted(dice(b))}`);
    if (sorted(dcs(a, 'es')) !== sorted(dcs(b, 'en')))
      err(`${where}: CD ${sorted(dcs(a, 'es'))} / ${sorted(dcs(b, 'en'))}`);
    const ratio = a.length / b.length;
    if (ratio < 0.75 || ratio > 1.8) err(`${where}: longitudes dispares (${ratio.toFixed(2)})`);
  };
  const byKey = (what) => {
    const list = en[what];
    if (list.length !== EN_TOTALS[what])
      err(`${what} en inglés: ${list.length}, se esperaban ${EN_TOTALS[what]}`);
    const map = new Map(list.map((x) => [x.srdKey, x.text]));
    if (map.size !== list.length) err(`${what} en inglés: claves repetidas`);
    return map;
  };

  const conditions = byKey('conditions');
  for (const c of es.conditions) {
    const t = conditions.get(c.srdKey);
    if (!t) {
      err(`estado ${c.srdKey}: sin inglés`);
      continue;
    }
    text(`estado ${c.srdKey}`, t.description, 80);
    same(`estado ${c.srdKey}`, c.description, t.description);
  }

  const spells = byKey('spells');
  for (const s of es.spells) {
    const t = spells.get(s.srdKey);
    const where = `conjuro ${s.srdKey}`;
    if (!t) {
      err(`${where}: sin inglés`);
      continue;
    }
    for (const k of ['time', 'range', 'components', 'duration']) text(`${where} ${k}`, t[k]);
    text(`${where} description`, t.description, 40);
    same(where, s.description, t.description);
    if ((s.scaling === null) !== (t.scaling === null)) err(`${where}: mejora solo en un idioma`);
    if (t.scaling !== null) text(`${where} scaling`, t.scaling, 40);
  }

  const monsters = byKey('monsters');
  for (const m of es.monsters) {
    const t = monsters.get(m.srdKey);
    const where = `monstruo ${m.srdKey}`;
    if (!t) {
      err(`${where}: sin inglés`);
      continue;
    }
    for (const k of ['type', 'size', 'alignment', 'speed', 'senses'])
      text(`${where} ${k}`, t[k], 3);
    for (const k of ['tags', 'acNote', 'skills', 'gear', 'languages', 'legendaryIntro']) {
      if (!m[k] !== !t[k]) err(`${where}: ${k} solo en un idioma`);
      else if (t[k]) text(`${where} ${k}`, t[k]);
    }
    for (const k of ['resist', 'vuln', 'immune', 'condImmune'])
      if (m[k].map((x) => TERMS[x]?.toLowerCase()).join('|') !== t[k].join('|').toLowerCase())
        err(`${where}: ${k} no corresponde`);
    for (const section of SECTIONS) {
      if (m[section].length !== t[section].length) {
        err(`${where}: ${section} ${m[section].length} / ${t[section].length}`);
        continue;
      }
      m[section].forEach((f, i) => {
        const g = t[section][i];
        const at = `${where} ${section} ${g.name}`;
        text(`${at} (nombre)`, g.name, 2);
        text(at, g.text, 10);
        if (GLUED_TITLE.test(g.text)) err(`${at}: título de sección pegado al final`);
        same(at, f.text, g.text);
        if (f.attackType !== undefined) {
          // Cada tipo de daño del ataque español es el del inglés, en el mismo orden.
          const types = [f.damageType, ...(f.extraDamage ?? []).map((e) => e.damageType)]
            .filter(Boolean)
            .map((x) => TERMS[x]?.toLowerCase());
          const english = [...g.text.matchAll(EN_DAMAGE)].map((x) => x[1].toLowerCase());
          if (types.join() !== english.join()) err(`${at}: tipos de daño ${types} / ${english}`);
        }
        if (f.bonus !== undefined) {
          const bonus = /Attack Roll:\s*([+−-]\d+)/.exec(g.text)?.[1].replace('−', '-');
          if (Number(bonus) !== f.bonus) err(`${at}: bono ${f.bonus} / ${bonus}`);
        }
      });
    }
  }
  return errors;
}
