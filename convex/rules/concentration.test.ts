import { describe, expect, test } from 'vitest';
import { concentrationDc, saveSucceeds } from './concentration';

describe('concentración (§6.7)', () => {
  test('CD = máx(10, ⌊daño/2⌋) con tope 30', () => {
    expect(concentrationDc(1)).toBe(10);
    expect(concentrationDc(20)).toBe(10);
    expect(concentrationDc(21)).toBe(10);
    expect(concentrationDc(22)).toBe(11);
    expect(concentrationDc(35)).toBe(17);
    expect(concentrationDc(60)).toBe(30);
    expect(concentrationDc(200)).toBe(30);
  });

  test('se supera con total igual o mayor que la CD', () => {
    expect(saveSucceeds(10, 10)).toBe(true);
    expect(saveSucceeds(9, 10)).toBe(false);
  });
});
