import { describe, expect, test } from 'vitest';
import { cryptoRandomInt, facesRng, rollDie, sequenceRng } from './random';

describe('aleatoriedad (§10.4)', () => {
  test('cryptoRandomInt da enteros dentro del rango y cubre todos los valores', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const n = cryptoRandomInt(20);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(20);
      seen.add(n);
    }
    expect(seen.size).toBe(20);
    expect(cryptoRandomInt(1)).toBe(0);
  });

  test('rechaza límites inválidos', () => {
    expect(() => cryptoRandomInt(0)).toThrow(RangeError);
    expect(() => cryptoRandomInt(1.5)).toThrow(RangeError);
  });

  test('usa el muestreo por rechazo: descarta la cola y no sesga', () => {
    const real = crypto.getRandomValues.bind(crypto);
    // Con límite 3, 2^32 % 3 = 1: el valor 2^32-1 se descarta y se vuelve a tirar.
    const draws = [0xffff_ffff, 4];
    let i = 0;
    crypto.getRandomValues = ((buf: Uint32Array) => {
      buf[0] = draws[i++]!;
      return buf;
    }) as typeof crypto.getRandomValues;
    try {
      expect(cryptoRandomInt(3)).toBe(1);
      expect(i).toBe(2);
    } finally {
      crypto.getRandomValues = real;
    }
  });

  test('los generadores fijos de test', () => {
    expect(rollDie(facesRng([20, 3]), 20)).toBe(20);
    const rng = sequenceRng([0, 5]);
    expect(rng(6)).toBe(0);
    expect(rng(6)).toBe(5);
    expect(() => rng(6)).toThrow();
    expect(() => sequenceRng([9])(6)).toThrow();
  });
});
