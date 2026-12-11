import { describe, expect, test } from 'vitest';
import {
  compareNatural,
  initiativeTotal,
  insertionIndex,
  orderCombatants,
  overridesFromOrder,
  withoutInitiative,
  type InitEntry,
} from './initiative';

const e = (id: string, o: Partial<InitEntry> = {}, created = 0): InitEntry => ({
  id,
  kind: 'monster',
  initMod: 0,
  created,
  ...o,
});
const ids = (l: InitEntry[]) => l.map((x) => x.id);

describe('iniciativa (§6.2)', () => {
  test('total = d20 + modificador', () => {
    expect(initiativeTotal(14, 3)).toBe(17);
    expect(initiativeTotal(2, -1)).toBe(1);
  });

  test('de mayor a menor', () => {
    const list = [
      e('a', { initiative: 10 }),
      e('b', { initiative: 18 }),
      e('c', { initiative: 14 }),
    ];
    expect(ids(orderCombatants(list))).toEqual(['b', 'c', 'a']);
  });

  test('empate: mayor modificador, luego PJ antes que monstruos, luego orden de creación', () => {
    const list = [
      e('m1', { initiative: 12, initMod: 1 }, 1),
      e('pc', { initiative: 12, initMod: 1, kind: 'pc' }, 2),
      e('m2', { initiative: 12, initMod: 3 }, 3),
      e('m0', { initiative: 12, initMod: 1 }, 0),
    ];
    expect(ids(orderCombatants(list))).toEqual(['m2', 'pc', 'm0', 'm1']);
  });

  test('sin iniciativa va al final y se detecta', () => {
    const list = [e('x'), e('a', { initiative: 1 })];
    expect(ids(orderCombatants(list))).toEqual(['a', 'x']);
    expect(ids(withoutInitiative(list))).toEqual(['x']);
  });

  test('el orden manual manda cuando todos lo tienen; si falta alguno, el natural', () => {
    const base = [
      e('a', { initiative: 20 }),
      e('b', { initiative: 5 }),
      e('c', { initiative: 10 }),
    ];
    const manual = base.map((c, i) => ({ ...c, sortOverride: [2, 0, 1][i]! }));
    expect(ids(orderCombatants(manual))).toEqual(['b', 'c', 'a']);
    const mixed = [{ ...base[0]!, sortOverride: 5 }, base[1]!, base[2]!];
    expect(ids(orderCombatants(mixed))).toEqual(['a', 'c', 'b']);
    expect([...overridesFromOrder(['z', 'y'])]).toEqual([
      ['z', 0],
      ['y', 1],
    ]);
  });

  test('posición de entrada a mitad de combate según su total', () => {
    const order = [
      e('a', { initiative: 18 }),
      e('b', { initiative: 12 }),
      e('c', { initiative: 4 }),
    ];
    expect(insertionIndex(order, e('n', { initiative: 15 }))).toBe(1);
    expect(insertionIndex(order, e('n', { initiative: 30 }))).toBe(0);
    expect(insertionIndex(order, e('n', { initiative: 1 }))).toBe(3);
    // Empate con "b": un PJ con el mismo total y modificador entra delante de un monstruo.
    expect(insertionIndex(order, e('n', { initiative: 12, kind: 'pc' }))).toBe(1);
    expect(compareNatural(e('n', { initiative: 12 }, 9), order[1]!)).toBeGreaterThan(0);
  });
});
