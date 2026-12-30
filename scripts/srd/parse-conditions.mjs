// Analizador de estados del glosario del SRD 5.2.1 (español e inglés).
import { joinLines } from './lib/text.mjs';
import { paragraphs } from './lib/paragraphs.mjs';

const CFG = {
  es: {
    start: /^Glosario de reglas$/,
    end: /^Herramientas$/,
    tag: /^(.+?) \[estado\]$/,
    family: /^Estado$/,
    levels: /^Niveles? de /i,
  },
  en: {
    start: /^Rules Glossary$/,
    end: /^Gameplay Toolbox$/,
    tag: /^(.+?) \[Condition\]$/,
    family: /^Condition$/,
    levels: /Exhaustion Level|^Levels? of /i,
  },
};

const isHead = (l) => l.sans && l.size === 12 && l.runs[0]?.bold && l.runs.length === 1;

/** Devuelve { conditions, listed } : los estados con tag y la lista de nombres de la entrada "Estado". */
export function parseConditions(lines, lang, { blocks = paragraphs } = {}) {
  const cfg = CFG[lang];
  const start = lines.findIndex((l) => l.size >= 26 && cfg.start.test(l.text));
  if (start < 0) throw new Error('No encuentro el glosario');
  let end = lines.findIndex((l, i) => i > start && l.size >= 26 && !cfg.start.test(l.text));
  if (end < 0) end = lines.length;
  // El título de capítulo siguiente puede venir en dos líneas ("Herramientas" / "del juego").
  const G = lines.slice(start + 1, end);
  const heads = G.map((l, i) => (isHead(l) ? i : -1)).filter((i) => i >= 0);
  const conditions = [];
  let listed = [];
  for (let h = 0; h < heads.length; h++) {
    const text = G[heads[h]].text;
    const body = G.slice(heads[h] + 1, h + 1 < heads.length ? heads[h + 1] : G.length);
    const tag = cfg.tag.exec(text);
    if (tag) {
      const paras = blocks(body);
      conditions.push({
        name: tag[1],
        description: paras.map((p) => p.text).join('\n'),
        hasLevels: paras.some((p) => p.boldLead && cfg.levels.test(p.boldLead)),
      });
    } else if (cfg.family.test(text)) {
      // Lista tabulada con los nombres de todos los estados (3 por línea, en 10s sans).
      const rows = body.filter((l) => l.sans && l.size === 10);
      listed = rows.flatMap((l) => l.text.split(/\s+/)).filter(Boolean);
    }
  }
  return { conditions, listed: lang === 'es' ? listed : listed };
}

export { joinLines };
