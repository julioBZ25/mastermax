import { describe, expect, test } from 'vitest';
import { addFailures, resolveDeathSave } from './deathSaves';

const s = (successes: number, failures: number) => ({ successes, failures });

describe('salvaciones contra muerte (§6.6)', () => {
  test('10 o más es éxito; 9 o menos es fallo', () => {
    expect(resolveDeathSave(s(0, 0), 10)).toMatchObject({ outcome: 'success', saves: s(1, 0) });
    expect(resolveDeathSave(s(0, 0), 9)).toMatchObject({ outcome: 'failure', saves: s(0, 1) });
    expect(resolveDeathSave(s(0, 0), 19).saves).toEqual(s(1, 0));
    expect(resolveDeathSave(s(0, 0), 2).saves).toEqual(s(0, 1));
  });

  test('1 natural cuenta como dos fallos', () => {
    expect(resolveDeathSave(s(0, 0), 1)).toMatchObject({
      outcome: 'criticalFailure',
      saves: s(0, 2),
      dead: false,
    });
    expect(resolveDeathSave(s(0, 2), 1)).toMatchObject({ saves: s(0, 3), dead: true });
  });

  test('20 natural: recupera 1 PV, consciente y contadores a cero', () => {
    expect(resolveDeathSave(s(1, 2), 20)).toEqual({
      outcome: 'revive',
      saves: s(0, 0),
      stable: false,
      dead: false,
      revived: true,
    });
  });

  test('3 éxitos: estable; 3 fallos: muere', () => {
    expect(resolveDeathSave(s(2, 1), 12)).toMatchObject({
      stable: true,
      dead: false,
      saves: s(3, 1),
    });
    expect(resolveDeathSave(s(1, 2), 5)).toMatchObject({
      dead: true,
      stable: false,
      saves: s(1, 3),
    });
  });

  test('fallos por daño con 0 PV', () => {
    expect(addFailures(s(1, 0), 1)).toEqual({ saves: s(1, 1), dead: false });
    expect(addFailures(s(0, 2), 2)).toEqual({ saves: s(0, 3), dead: true });
  });
});
