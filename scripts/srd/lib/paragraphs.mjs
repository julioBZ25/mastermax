import { joinLines } from './text.mjs';

/** El título en negrita con el que abre un párrafo, aunque se parta en dos líneas. */
function leadTitle(lines) {
  const parts = [lines[0].runs[0].text.trim()];
  for (let i = 1; i < lines.length; i++) {
    const prev = lines[i - 1];
    if (!prev.runs.every((r) => r.bold) || /[.:]$/.test(prev.text)) break;
    if (lines[i].runs[0]?.bold !== true) break;
    parts.push(lines[i].runs[0].text.trim());
  }
  return joinLines(parts);
}

/**
 * Agrupa líneas de cuerpo en párrafos. Un párrafo nuevo empieza con una sangría
 * de primera línea (texto serif), con una apertura en negrita o cuando cambia
 * el tamaño de letra (cabeceras de perfiles dentro de un conjuro).
 */
export function paragraphs(lines) {
  const paras = [];
  let cur = null;
  let prev = null;
  for (const l of lines) {
    const boldStart = l.runs[0]?.bold === true;
    const indented = !l.sans && l.indent >= 5;
    // Un título en negrita partido en dos líneas ("... se recarga tras un des-" / "canso largo).").
    const titleContinues =
      boldStart &&
      prev &&
      prev.runs.every((r) => r.bold) &&
      !/[.:]$/.test(prev.text) &&
      prev.size === l.size;
    const startsNew =
      cur === null ||
      (!titleContinues && (indented || boldStart || (prev && prev.size !== l.size)));
    if (startsNew) {
      cur = { lines: [l], first: l };
      paras.push(cur);
    } else cur.lines.push(l);
    prev = l;
  }
  return paras.map((p) => ({
    text: joinLines(p.lines.map((l) => l.text)),
    boldLead: p.first.runs[0]?.bold === true ? leadTitle(p.lines) : null,
    firstLine: p.first,
  }));
}
