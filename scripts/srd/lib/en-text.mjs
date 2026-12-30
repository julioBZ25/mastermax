// Composición del texto en inglés del SRD a partir de líneas de pdf-text.mjs.
// A diferencia del español, conserva una línea por párrafo, viñeta, elemento de
// lista y fila de tabla, y no rompe las palabras compuestas cortadas al final de línea.
import { clean } from './text.mjs';

/** Compuestos que el PDF parte justo en el guion y no aparecen enteros en ningún otro sitio. */
const KEEP_HYPHEN = new Set(['long-dead', 'nine-course']);

/**
 * Unión de líneas. `corpus` es todo el texto del PDF en minúsculas: decide si un
 * guion final es de partición de palabra o propio de un compuesto.
 */
export function makeJoin(corpus) {
  const cache = new Map();
  const count = (s) => corpus.split(s).length - 1;
  const keep = (head, tail) => {
    const hyphenated = `${head}-${tail}`.toLowerCase();
    if (!cache.has(hyphenated))
      cache.set(
        hyphenated,
        KEEP_HYPHEN.has(hyphenated) ||
          /\d/.test(head) ||
          (count(hyphenated) > 0 && count((head + tail).toLowerCase()) === 0),
      );
    return cache.get(hyphenated);
  };
  return (lines) => {
    let out = '';
    for (const raw of lines) {
      const line = raw.trim();
      if (line === '') continue;
      const cut = /([\p{L}\d’]+)[-‑­]$/u.exec(out);
      const next = /^[\p{L}\d’]+/u.exec(line);
      if (out === '') out = line;
      else if (cut && next)
        out = keep(cut[1], next[0]) ? out.slice(0, -1) + '-' + line : out.slice(0, -1) + line;
      else if (out.endsWith('—') || line.startsWith('—')) out += line;
      else out += ' ' + line;
    }
    return clean(out);
  };
}

const TABLE_CAPTION = 10.5;
const TABLE_HEADER = 9.3;
const ABILITY_LINE = 9.8;

const textOf = (runs) =>
  runs
    .map((r) => r.text)
    .join('')
    .replace(/\s+/g, ' ')
    .trim();

/** "dex", "WiS", "chA" (versalitas del PDF) -> "Dex", "Wis", "Cha". */
const fixAbilities = (s) =>
  s.replace(
    /\b(str|dex|con|int|wis|cha)\b/gi,
    (w) => w[0].toUpperCase() + w.slice(1).toLowerCase(),
  );

/**
 * Líneas de cuerpo -> párrafos `{ text, boldLead }`.
 * @param {ReturnType<typeof makeJoin>} join
 */
export function makeBlocks(join) {
  return (lines) => {
    const paras = [];
    let cur = null;
    let table = null; // { headers: Set, base: Map<columna, sangría mínima> }
    const start = (text, kind, line) => {
      cur = {
        parts: [text],
        kind,
        boldLead: line.runs[0]?.bold === true ? line.runs[0].text.trim() : null,
      };
      paras.push(cur);
    };
    const column = (l) => `${l.page}/${l.col}`;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (l.size >= 17) break; // título del capítulo o grupo siguiente
      const text = l.size === ABILITY_LINE ? fixAbilities(textOf(l.runs)) : textOf(l.runs);
      if (l.size === TABLE_CAPTION) {
        table = null;
        start(text, 'caption', l);
        continue;
      }
      if (l.size === TABLE_HEADER && !table) {
        table = { headers: new Set(), base: new Map() };
        for (let j = i; j < lines.length; j++) {
          const r = lines[j];
          if (!r.sans || (r.size !== TABLE_HEADER && r.size !== 9.5)) break;
          if (r.size === TABLE_HEADER) continue; // la sangría la marcan las filas
          table.base.set(column(r), Math.min(table.base.get(column(r)) ?? Infinity, r.indent));
        }
      }
      if (table && l.sans && (l.size === TABLE_HEADER || l.size === 9.5)) {
        if (l.size === TABLE_HEADER) {
          // La cabecera se repite al saltar de columna: solo se escribe una vez.
          if (!table.headers.has(text)) start(text, 'header', l);
          table.headers.add(text);
        } else if (
          cur.kind === 'row' &&
          (l.indent > table.base.get(column(l)) + 8 || /^\p{Ll}/u.test(text))
        )
          cur.parts.push(text);
        else start(text, 'row', l);
        continue;
      }
      table = null;
      const bold = l.runs[0]?.bold === true;
      const italic = l.runs[0]?.italic === true;
      const bullet = text.startsWith('•');
      const prev = lines[i - 1];
      const indented = l.indent >= 5;
      // Elementos con sangría francesa (viñetas, "At Will: …", opciones de Wish): la
      // segunda línea fija la sangría y se vuelve al margen al terminar.
      const item = cur?.kind === 'item';
      if (item && cur.parts.length === 1 && indented && !bold && !bullet) cur.hang = l.indent;
      const continuesItem = item && cur.hang !== undefined && Math.abs(l.indent - cur.hang) < 2;
      const leavesItem =
        item && cur.hang !== undefined && !indented && prev && column(prev) === column(l);
      // Un título en negrita partido en dos líneas.
      const titleContinues =
        bold && prev?.size === l.size && prev.runs.every((r) => r.bold) && !/[.:]$/.test(prev.text);
      const sizeChange = prev !== undefined && prev.size !== l.size;
      const startsNew =
        !cur ||
        sizeChange ||
        (!titleContinues &&
          (bullet || bold || leavesItem || (indented && !continuesItem && l.indent < 40)));
      if (startsNew) {
        const isItem = bullet || (bold && !italic && l.indent < 5);
        start(text, isItem ? 'item' : 'body', l);
      } else cur.parts.push(text);
    }
    return paras.map((p) => ({ text: join(p.parts), boldLead: p.boldLead }));
  };
}
