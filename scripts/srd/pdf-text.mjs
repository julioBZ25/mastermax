// PDF -> líneas por página con pdfjs-dist, respetando el diseño a dos columnas.
// Cada línea conserva tamaño de letra, familia (sans/serif) y sangría, que
// los analizadores usan para reconocer títulos y párrafos.
import { readFileSync } from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

/** Agrupa items (misma columna) en líneas ordenadas de arriba abajo. */
function itemsToLines(items) {
  const rows = [];
  for (const it of items) {
    let row = rows.find((r) => Math.abs(r.y - it.y) < 2.5);
    if (!row) {
      row = { y: it.y, items: [] };
      rows.push(row);
    }
    row.items.push(it);
  }
  rows.sort((a, b) => b.y - a.y);
  return rows.map((r) => {
    r.items.sort((a, b) => a.x - b.x);
    // Tramos consecutivos con la misma fuente (negrita de apertura, cursivas...).
    // El espacio entre items se guarda al inicio del tramo donde empieza el item.
    const runs = [];
    let lastEnd = null;
    for (const it of r.items) {
      const gap = lastEnd !== null && it.x - lastEnd > 1.2 && !it.str.startsWith(' ');
      const piece = (gap ? ' ' : '') + it.str;
      const last = runs[runs.length - 1];
      if (last && last.font === it.font) last.text += piece;
      else runs.push({ font: it.font, text: piece });
      lastEnd = it.x + it.w;
    }
    const first = r.items[0];
    const outRuns = runs.map((r2) => ({
      font: r2.font,
      bold: /Bold|SemiBold|Black|Heavy/i.test(r2.font),
      italic: /Italic|Oblique/i.test(r2.font),
      text: r2.text.replace(/\s+/g, ' '),
    }));
    return {
      runs: outRuns,
      text: outRuns
        .map((x) => x.text)
        .join('')
        .replace(/\s+/g, ' ')
        .trim(),
      size: Math.round(first.h * 10) / 10,
      sans: first.family === 'sans-serif',
      x: first.x,
      y: r.y,
    };
  });
}

/**
 * Devuelve `pages`: array (uno por página) de líneas
 * `{ text, size, sans, x, indent, col, page }`, columna izquierda y luego derecha.
 * `indent` es la distancia al margen izquierdo de su columna.
 */
export async function extractPages(pdfPath) {
  const data = new Uint8Array(readFileSync(pdfPath));
  const doc = await getDocument({
    data,
    useSystemFonts: true,
    verbosity: 0,
    fontExtraProperties: true,
  }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    await page.getOperatorList(); // carga las fuentes para conocer su nombre real
    const fontName = (id) => {
      try {
        return String(page.commonObjs.get(id)?.name ?? id).replace(/^[A-Z]{6}\+/, '');
      } catch {
        return id;
      }
    };
    const items = content.items
      .map((i) => ({
        str: i.str,
        x: i.transform[4],
        y: i.transform[5],
        w: i.width,
        h: Math.abs(i.transform[3]),
        family: content.styles[i.fontName]?.fontFamily,
        font: fontName(i.fontName),
      }))
      .filter((i) => i.str.trim() !== '');
    const mid = vp.width / 2;
    const body = items.filter((i) => i.y > 45 && i.y < vp.height - 30); // sin pie ni cabecera
    // Texto que cruza la mitad en muchas líneas = tablas de ancho completo / índice: una sola columna.
    const crossing = body.filter((i) => i.x < mid - 5 && i.x + i.w > mid + 5);
    const oneColumn = crossing.length > 8;
    const left = oneColumn ? body : body.filter((i) => i.x < mid - 2);
    const right = oneColumn ? [] : body.filter((i) => i.x >= mid - 2);
    const out = [];
    for (const [col, group] of [
      [0, left],
      [1, right],
    ]) {
      const lines = itemsToLines(group);
      if (lines.length === 0) continue;
      const base = Math.min(...lines.filter((l) => l.size <= 12).map((l) => l.x), Infinity);
      for (const l of lines)
        out.push({ ...l, col, page: p, indent: Math.round((l.x - base) * 10) / 10 });
    }
    pages.push(out.filter((l) => l.text !== ''));
  }
  return pages;
}

export function pagesToText(pages) {
  return pages
    .map((lines, i) => `=== PAGE ${i + 1} ===\n` + lines.map((l) => l.text).join('\n'))
    .join('\n');
}
