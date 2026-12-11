import { describe, expect, test } from 'vitest';
import {
  applyPatch,
  emptyInverse,
  fieldsBefore,
  isInverse,
  restorePatch,
  revertOrder,
  sameValue,
} from './inverse';

describe('inversos para deshacer (§6.9)', () => {
  test('guarda los valores anteriores solo de lo que cambia', () => {
    const doc = { hp: 20, hpTemp: 0, name: 'Lyra', concentration: 'Bendición' };
    const before = fieldsBefore(doc, {
      hp: 12,
      hpTemp: 0,
      concentration: undefined,
      pending: [{ kind: 'death' }],
    });
    expect(before).toEqual({ set: { hp: 20, concentration: 'Bendición' }, unset: ['pending'] });
    expect(fieldsBefore(doc, { hp: 20 })).toBeNull();
  });

  test('aplicar el parche y luego el inverso devuelve el documento idéntico', () => {
    const doc = { hp: 20, deathSaves: { successes: 1, failures: 0 }, concentration: 'x' };
    const patch = {
      hp: 0,
      deathSaves: { successes: 0, failures: 0 },
      concentration: undefined,
      stable: false,
    };
    const before = fieldsBefore(doc, patch)!;
    const after = applyPatch(doc, patch);
    expect(after).toEqual({ hp: 0, deathSaves: { successes: 0, failures: 0 }, stable: false });
    expect(applyPatch(after, restorePatch(before))).toEqual(doc);
  });

  test('igualdad profunda y orden de reversión', () => {
    expect(sameValue({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true);
    expect(sameValue({ a: 1 }, { a: 2 })).toBe(false);
    expect(sameValue({ a: undefined }, {})).toBe(true);
    expect(sameValue([1], { 0: 1 })).toBe(false);
    const inv = {
      v: 1 as const,
      changes: [
        { op: 'insert' as const, table: 't', id: '1' },
        { op: 'insert' as const, table: 't', id: '2' },
      ],
    };
    expect(revertOrder(inv).map((c) => c.id)).toEqual(['2', '1']);
    expect(isInverse(inv)).toBe(true);
    expect(isInverse({})).toBe(false);
    expect(isInverse(emptyInverse())).toBe(true);
  });
});
