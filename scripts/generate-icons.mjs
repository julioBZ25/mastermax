// Genera los iconos PWA (una "M" bronce sobre fondo piedra oscura) solo con módulos integrados.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const BG = [0x0b, 0x0c, 0x0f];
const FG = [0xb5, 0x8a, 0x4c];

function crc32(buf) {
  let c,
    crc = ~0;
  for (let i = 0; i < buf.length; i++) {
    c = (crc ^ buf[i]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return ~crc >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x, y);
      const o = y * (size * 3 + 1) + 1 + x * 3;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// "M" en coordenadas unitarias (0..1 dentro de su caja): polígonos.
const M = [
  [
    [0, 1],
    [0, 0],
    [0.16, 0],
    [0.16, 1],
  ],
  [
    [0.84, 1],
    [0.84, 0],
    [1, 0],
    [1, 1],
  ],
  [
    [0, 0],
    [0.16, 0],
    [0.58, 0.62],
    [0.5, 0.78],
  ],
  [
    [1, 0],
    [0.84, 0],
    [0.42, 0.62],
    [0.5, 0.78],
  ],
];
function inPoly(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// scale: fracción del lado ocupada por la "M" (menor en el icono maskable: zona segura).
function make(size, scale) {
  const box = size * scale;
  const off = (size - box) / 2;
  const ss = 3; // supermuestreo para bordes suaves
  return png(size, (x, y) => {
    let hits = 0;
    for (let sy = 0; sy < ss; sy++)
      for (let sx = 0; sx < ss; sx++) {
        const u = (x + (sx + 0.5) / ss - off) / box;
        const v = (y + (sy + 0.5) / ss - off) / box;
        if (u >= 0 && u <= 1 && v >= 0 && v <= 1 && M.some((p) => inPoly(u, v, p))) hits++;
      }
    const t = hits / (ss * ss);
    return BG.map((c, i) => Math.round(c + (FG[i] - c) * t));
  });
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', make(192, 0.5));
writeFileSync('public/icons/icon-512.png', make(512, 0.5));
writeFileSync('public/icons/icon-maskable-512.png', make(512, 0.4));
console.log('Iconos generados en public/icons');
