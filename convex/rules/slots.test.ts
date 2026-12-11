import { describe, expect, test } from 'vitest';
import { availableCastLevels, spendSlot, type Slots } from './slots';

const slots = (): Slots => ({
  '1': { total: 4, used: 4 },
  '2': { total: 3, used: 1 },
  '3': { total: 2, used: 0 },
});

describe('espacios de conjuro (§6.8)', () => {
  test('los trucos no gastan espacios', () => {
    const s = slots();
    expect(spendSlot(s, 0)).toEqual({ ok: true, slots: s, spent: null });
  });

  test('lanzar gasta un espacio de su nivel', () => {
    const r = spendSlot(slots(), 2);
    expect(r).toMatchObject({ ok: true, spent: 2 });
    if (r.ok) expect(r.slots['2']).toEqual({ total: 3, used: 2 });
  });

  test('a nivel superior gasta el espacio elegido y no toca los demás', () => {
    const r = spendSlot(slots(), 2, 3);
    expect(r).toMatchObject({ ok: true, spent: 3 });
    if (r.ok) {
      expect(r.slots['3']).toEqual({ total: 2, used: 1 });
      expect(r.slots['2']).toEqual({ total: 3, used: 1 });
    }
  });

  test('sin espacios o con un nivel inválido, error', () => {
    expect(spendSlot(slots(), 1)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/nivel 1/),
    });
    expect(spendSlot(slots(), 3, 2)).toMatchObject({ ok: false });
    expect(spendSlot(slots(), 2, 10)).toMatchObject({ ok: false });
    expect(spendSlot(slots(), 5)).toMatchObject({ ok: false });
    expect(spendSlot({ '2': { total: 1, used: 0 } }, 2, 2.5)).toMatchObject({ ok: false });
  });

  test('niveles disponibles para lanzar', () => {
    expect(availableCastLevels(slots(), 1)).toEqual([2, 3]);
    expect(availableCastLevels(slots(), 3)).toEqual([3]);
    expect(availableCastLevels(slots(), 0)).toEqual([]);
  });
});
