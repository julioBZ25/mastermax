import { describe, expect, it } from 'vitest';
import conditions from '../../data/srd/conditions.json';
import monsters from '../../data/srd/monsters.json';
import spells from '../../data/srd/spells.json';
import { CONDITION_SUMMARIES } from '../../convex/rules/conditions';
import { feetFromMeters, keepOriginal, metersFromFeet, toFeet } from './distance';

describe('toFeet', () => {
  it.each([
    ['1,5 m', '5 pies'],
    ['9 m, volar 18 m', '30 pies, volar 60 pies'],
    ['24/96 m', '80/320 pies'],
    ['entre 1,5 y 6 m', 'entre 5 y 20 pies'],
    ['−1,5 m de velocidad', '−5 pies de velocidad'],
    ['0,3 m', '1 pie'],
    ['1,5 km', '1 milla'],
    ['7,5 km', '5 millas'],
    ['2,5 cm', '1 pulgada'],
    ['1,25 cm', '0,5 pulgadas'],
    ['90 cm', '3 pies'],
    ['18 m metros', '60 pies'],
    ['18 metros.', '60 pies.'],
    ['Alcance 9m.', 'Alcance 30 pies.'],
    [
      'cada metro de movimiento te cuesta 1 m adicional',
      'cada pie de movimiento te cuesta 1 pie adicional',
    ],
    ['gastar 2 m de movimiento por cada metro', 'gastar 2 pies de movimiento por cada pie'],
    ['suelo de 4000 m hasta', 'suelo de 40.000 pies cuadrados hasta'],
    ['hasta 0,03 m .', 'hasta 1 pie cúbico.'],
  ])('%s', (metric, feet) => {
    expect(toFeet(metric)).toBe(feet);
    expect(toFeet(feet)).toBe(feet);
  });

  it('no toca pesos, volúmenes ni palabras que no son una medida', () => {
    const text = '5 kg, 4 litros, diámetro, los metros, 1 minuto, 2 monedas, V, S, M';
    expect(toFeet(text)).toBe(text);
  });

  it('en inglés usa las unidades inglesas', () => {
    expect(toFeet('18 m', 'en')).toBe('60 ft.');
    expect(toFeet('Alcance 9 m.', 'en')).toBe('Alcance 30 ft.');
    expect(toFeet('60 ft.', 'en')).toBe('60 ft.');
  });

  it('no deja medidas métricas en el SRD ni en los resúmenes de estados', () => {
    // Texto a texto: en un JSON serializado, "\\n" pegaría una letra a la cifra siguiente.
    const strings = (v: unknown): string[] =>
      typeof v === 'string'
        ? [v]
        : v && typeof v === 'object'
          ? Object.values(v).flatMap(strings)
          : [];
    const all = strings([spells, monsters, conditions, CONDITION_SUMMARIES]).join('\n');
    expect(toFeet(all).match(/\d\s*(k|c|m)?m(?![\p{L}])/gu)).toBeNull();
  });
});

describe('campos editados y velocidad', () => {
  it('guarda el original si no se tocó', () => {
    expect(keepOriginal('30 pies', '9 m')).toBe('9 m');
    expect(keepOriginal('40 pies', '9 m')).toBe('40 pies');
  });
  it('convierte la velocidad sin errores de coma flotante', () => {
    expect([30, 25, 35, 5].map(metersFromFeet)).toEqual([9, 7.5, 10.5, 1.5]);
    for (let ft = 0; ft <= 330; ft += 5) expect(feetFromMeters(metersFromFeet(ft))).toBe(ft);
  });
});
