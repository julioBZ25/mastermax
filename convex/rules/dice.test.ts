import { describe, expect, test } from 'vitest';
import {
  criticalFormula,
  d20Count,
  diceOnlyRange,
  isCritical,
  isFumble,
  keepD20,
  physicalDamage,
  rollD20,
  rollDamage,
  rollDice,
  validatePhysicalD20,
  validatePhysicalDamage,
} from './dice';
import { facesRng } from './random';

describe('d20, ventaja y desventaja (§6.1)', () => {
  test('cuántos dados y cuál se queda', () => {
    expect(d20Count('normal')).toBe(1);
    expect(d20Count('advantage')).toBe(2);
    expect(keepD20('advantage', [4, 17])).toBe(17);
    expect(keepD20('disadvantage', [4, 17])).toBe(4);
    expect(keepD20('normal', [9])).toBe(9);
    expect(() => keepD20('advantage', [4])).toThrow();
  });

  test('rollD20 con el generador inyectado', () => {
    expect(rollD20(facesRng([3, 18]), 'advantage')).toEqual({ rolls: [3, 18], kept: 18 });
    expect(rollD20(facesRng([3, 18]), 'disadvantage')).toEqual({ rolls: [3, 18], kept: 3 });
    expect(rollD20(facesRng([11]), 'normal')).toEqual({ rolls: [11], kept: 11 });
  });

  test('crítico (20) y pifia (1) naturales', () => {
    expect(isCritical(20)).toBe(true);
    expect(isCritical(19)).toBe(false);
    expect(isFumble(1)).toBe(true);
    expect(isFumble(2)).toBe(false);
  });

  test('dado físico: el d20 va de 1 a 20 y con ventaja se piden dos', () => {
    expect(validatePhysicalD20('normal', [20])).toBeNull();
    expect(validatePhysicalD20('normal', [0])).toMatch(/entre 1 y 20/);
    expect(validatePhysicalD20('normal', [21])).toMatch(/entre 1 y 20/);
    expect(validatePhysicalD20('normal', [10.5])).toMatch(/entre 1 y 20/);
    expect(validatePhysicalD20('normal', [])).toMatch(/d20/);
    expect(validatePhysicalD20('advantage', [5])).toMatch(/dos d20/);
    expect(validatePhysicalD20('advantage', [5, 7])).toBeNull();
  });
});

describe('daño y crítico (§6.1)', () => {
  test('el crítico duplica los dados, no el modificador', () => {
    expect(criticalFormula('1d8+3')).toBe('2d8+3');
    expect(criticalFormula('2d6+1d4-1')).toBe('4d6+2d4-1');
    expect(criticalFormula('xx')).toBeNull();
  });

  test('rango de la suma de dados y validación del dado físico', () => {
    expect(diceOnlyRange('2d6+3')).toEqual({ min: 2, max: 12, flat: 3 });
    expect(validatePhysicalDamage('2d6+3', 2, false)).toBeNull();
    expect(validatePhysicalDamage('2d6+3', 12, false)).toBeNull();
    expect(validatePhysicalDamage('2d6+3', 1, false)).toMatch(/entre 2 y 12/);
    expect(validatePhysicalDamage('2d6+3', 13, false)).toMatch(/entre 2 y 12/);
    // Con crítico el rango es el de los dados duplicados.
    expect(validatePhysicalDamage('2d6+3', 13, true)).toBeNull();
    expect(validatePhysicalDamage('2d6+3', 3, true)).toMatch(/entre 4 y 24/);
    expect(validatePhysicalDamage('nada', 3, false)).toMatch(/fórmula/);
  });

  test('tirada de daño con la app y con dado físico', () => {
    expect(rollDamage('1d8+3', facesRng([5]), false)).toEqual({
      diceTotal: 5,
      flat: 3,
      total: 8,
      formula: '1d8+3',
    });
    expect(rollDamage('1d8+3', facesRng([5, 6]), true)).toEqual({
      diceTotal: 11,
      flat: 3,
      total: 14,
      formula: '2d8+3',
    });
    expect(rollDamage('nada', facesRng([1]), false)).toBeNull();
    expect(physicalDamage('1d8+3', 6, false)).toEqual({
      diceTotal: 6,
      flat: 3,
      total: 9,
      formula: '1d8+3',
    });
    expect(physicalDamage('1d8+3', 12, true).total).toBe(15);
  });

  test('rollDice usa el generador criptográfico por defecto (valores dentro del rango)', () => {
    for (let i = 0; i < 200; i++) {
      const n = rollDice('2d6+3')!;
      expect(n).toBeGreaterThanOrEqual(5);
      expect(n).toBeLessThanOrEqual(15);
    }
  });
});
