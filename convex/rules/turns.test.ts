import { describe, expect, test } from 'vitest';
import { firstInOrder, nextInOrder, type TurnEntry } from './turns';

const o = (spec: string): TurnEntry[] =>
  spec.split(' ').map((s) => ({ id: s.replace('!', ''), skipped: s.endsWith('!') }));

describe('turnos y rondas (§6.3)', () => {
  test('pasa al siguiente y, al volver al primero, sube la ronda', () => {
    const order = o('a b c');
    expect(nextInOrder(order, 'a')).toEqual({ id: 'b', wrapped: false });
    expect(nextInOrder(order, 'b')).toEqual({ id: 'c', wrapped: false });
    expect(nextInOrder(order, 'c')).toEqual({ id: 'a', wrapped: true });
  });

  test('salta derrotados y retirados, también al dar la vuelta', () => {
    const order = o('a b! c d!');
    expect(nextInOrder(order, 'a')).toEqual({ id: 'c', wrapped: false });
    expect(nextInOrder(order, 'c')).toEqual({ id: 'a', wrapped: true });
    expect(firstInOrder(o('a! b c'))).toBe('b');
  });

  test('un solo combatiente activo vuelve a sí mismo y cambia de ronda', () => {
    expect(nextInOrder(o('a b! c!'), 'a')).toEqual({ id: 'a', wrapped: true });
  });

  test('nadie activo: null; combatiente actual desconocido: empieza por el primero', () => {
    expect(nextInOrder(o('a! b!'), 'a')).toBeNull();
    expect(nextInOrder([], undefined)).toBeNull();
    expect(nextInOrder(o('a b'), 'zz')).toEqual({ id: 'a', wrapped: false });
    expect(nextInOrder(o('a b'), undefined)).toEqual({ id: 'a', wrapped: false });
    expect(firstInOrder(o('a! b!'))).toBeNull();
  });
});
