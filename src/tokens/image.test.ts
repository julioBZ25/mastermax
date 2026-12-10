import { describe, expect, it } from 'vitest';
import { IMAGE_ERRORS, checkFile, cropSquare, initialCrop, isBigEnough, panCrop } from './image';

describe('validación del archivo', () => {
  it('acepta PNG, JPG y WEBP de hasta 5 MB', () => {
    for (const type of ['image/png', 'image/jpeg', 'image/webp']) {
      expect(checkFile({ type, size: 5 * 1024 * 1024 })).toBeNull();
    }
  });

  it('rechaza otros formatos y más de 5 MB', () => {
    expect(checkFile({ type: 'image/gif', size: 10 })).toBe(IMAGE_ERRORS.type);
    expect(checkFile({ type: 'application/pdf', size: 10 })).toBe(IMAGE_ERRORS.type);
    expect(checkFile({ type: 'image/png', size: 5 * 1024 * 1024 + 1 })).toBe(IMAGE_ERRORS.size);
  });

  it('mínimo 128 en el lado menor', () => {
    expect(isBigEnough(128, 128)).toBe(true);
    expect(isBigEnough(800, 127)).toBe(false);
    expect(isBigEnough(100, 100)).toBe(false);
  });
});

describe('recorte', () => {
  it('a zoom 1 se ve el lado menor completo, centrado', () => {
    const sq = cropSquare(800, 600, initialCrop(800, 600));
    expect(sq).toEqual({ sx: 100, sy: 0, side: 600 });
  });

  it('con zoom 2 el cuadrado mide la mitad y nunca sale de la imagen', () => {
    const sq = cropSquare(800, 600, { cx: 0, cy: 0, zoom: 2 });
    expect(sq).toEqual({ sx: 0, sy: 0, side: 300 });
    const far = cropSquare(800, 600, { cx: 9999, cy: 9999, zoom: 3 });
    expect(far.sx + far.side).toBeLessThanOrEqual(800);
    expect(far.sy + far.side).toBeLessThanOrEqual(600);
  });

  it('arrastrar mueve el recorte en sentido contrario y se queda dentro', () => {
    const start = initialCrop(800, 600);
    // Visor de 200 px que muestra 600 px de imagen: 1 px de pantalla = 3 px de imagen.
    const moved = panCrop(800, 600, start, -30, 0, 200);
    expect(moved.cx).toBe(490);
    const clamped = panCrop(800, 600, start, -1000, 1000, 200);
    expect(clamped.cx).toBe(500);
    expect(clamped.cy).toBe(300);
  });
});

describe('imagen de campaña (T06)', () => {
  it('reduce a 1200 px de ancho conservando la proporción y no agranda', async () => {
    const { fitWidth } = await import('./image');
    expect(fitWidth(2400, 1200, 1200)).toEqual({ width: 1200, height: 600 });
    expect(fitWidth(4000, 3000, 1200)).toEqual({ width: 1200, height: 900 });
    expect(fitWidth(800, 600, 1200)).toEqual({ width: 800, height: 600 });
    expect(fitWidth(10000, 1, 1200)).toEqual({ width: 1200, height: 1 });
  });
});
