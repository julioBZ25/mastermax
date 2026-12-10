// Utilidades de texto compartidas por los analizadores del SRD.

/** Quita acentos y pasa a minúsculas (también para buscar). */
export function normalize(s) {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Identificador estable a partir de un nombre en inglés: "Delayed Blast Fireball" -> "delayed-blast-fireball". */
export function slug(s) {
  return normalize(s.replace(/[’']/g, '')).replace(/ /g, '-');
}

/** Normaliza signos tipográficos del PDF sin alterar el sentido. */
export function clean(s) {
  return s
    .replace(/‑/g, '-') // guion no separable
    .replace(/−/g, '−') // menos tipográfico: se conserva
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Une líneas de un mismo párrafo. Un guion al final de línea (el PDF usa U+2011
 * o "-") se elimina cuando la línea siguiente continúa en minúscula/dígito
 * (partición de palabra); si no, se conserva como espacio normal.
 */
export function joinLines(lines) {
  let out = '';
  for (const raw of lines) {
    const line = raw.trim();
    if (line === '') continue;
    if (out === '') {
      out = line;
      continue;
    }
    const soft = out.endsWith('‑');
    const hard = /[\p{L}]-$/u.test(out) && /^[\p{Ll}]/u.test(line);
    if (soft || hard) out = out.slice(0, -1) + line;
    else out += ' ' + line;
  }
  return clean(out);
}

/** Formato de volcado de depuración y de los fixtures de los tests. */
export function dumpLine(l) {
  const tag = (r) => (r.bold ? 'B' : '') + (r.italic ? 'I' : '');
  return `${l.size}${l.sans ? 's' : 'f'} i${l.indent} c${l.col}| ${l.runs.map((r) => '{' + tag(r) + '}' + r.text).join('')}`;
}

/** Lee líneas en el formato de `dumpLine` (para fixtures de tests). */
export function parseDump(text, page = 1) {
  const out = [];
  for (const raw of text.split('\n')) {
    if (raw.trim() === '') continue;
    const m = /^([\d.]+)([sf]) i([\d.]+) c(\d)\| (.*)$/.exec(raw);
    if (!m) throw new Error(`Línea de fixture no válida: ${raw}`);
    const runs = [];
    const re = /\{([BI]*)\}([^{]*)/g;
    let r;
    while ((r = re.exec(m[5]))) {
      runs.push({ font: '', bold: r[1].includes('B'), italic: r[1].includes('I'), text: r[2] });
    }
    out.push({
      size: Number(m[1]),
      sans: m[2] === 's',
      indent: Number(m[3]),
      col: Number(m[4]),
      page,
      x: 0,
      y: 0,
      runs,
      text: runs
        .map((x) => x.text)
        .join('')
        .replace(/\s+/g, ' ')
        .trim(),
    });
  }
  return out;
}

/** Aplana las páginas en una lista de líneas. */
export const flatten = (pages) => pages.flat();
