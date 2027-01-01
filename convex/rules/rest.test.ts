import { describe, expect, test } from 'vitest';
import {
  canRest,
  canSpendDie,
  canStabilize,
  capPact,
  conModifier,
  diceLeft,
  healingPerDie,
  isDead,
  longRestResult,
  projectedHp,
  restChanges,
  shortRestResult,
  warlockKind,
  type DieSpent,
  type RestState,
} from './rest';

const die = (d: string, healed: number): DieSpent => ({
  die: d,
  roll: healed,
  healed,
  source: 'app',
});

const state: RestState = {
  hp: 10,
  hpTemp: 5,
  hitDice: { d10: { total: 3, used: 1 }, d8: { total: 2, used: 2 } },
  slots: { '1': { total: 4, used: 3 }, '2': { total: 2, used: 1 } },
  exhaustion: 2,
};

describe('dados de golpe (§6.13)', () => {
  test('cada dado cura tirada + CON, como mínimo 1', () => {
    expect(healingPerDie(7, 2)).toBe(9);
    expect(healingPerDie(1, -3)).toBe(1);
    expect(healingPerDie(4, -1)).toBe(3);
    expect(conModifier({ con: 14 })).toBe(2);
    expect(conModifier({ con: 7 })).toBe(-2);
  });

  test('dados que quedan', () => {
    expect(diceLeft(state.hitDice, [], 'd10')).toBe(2);
    expect(diceLeft(state.hitDice, [die('d10', 3)], 'd10')).toBe(1);
    expect(diceLeft(state.hitDice, [], 'd8')).toBe(0);
    expect(diceLeft(state.hitDice, [], 'd12')).toBe(0);
  });

  test('PV proyectados y si se puede gastar otro', () => {
    const s = { hp: 10, hpMax: 18, hitDice: state.hitDice };
    expect(projectedHp(10, 18, [die('d10', 5)])).toBe(15);
    expect(projectedHp(10, 18, [die('d10', 50)])).toBe(18);
    expect(canSpendDie(s, [], 'd10')).toBe(true);
    expect(canSpendDie(s, [die('d10', 8)], 'd10')).toBe(false);
    expect(canSpendDie(s, [die('d10', 1), die('d10', 1)], 'd10')).toBe(false);
    expect(canSpendDie({ ...s, hp: 18 }, [], 'd10')).toBe(false);
  });
});

describe('quién puede descansar', () => {
  test('1 PV o más y sin tres fallos', () => {
    expect(canRest({ hp: 1, deathSaves: { failures: 0 } })).toBe(true);
    expect(canRest({ hp: 0, deathSaves: { failures: 0 } })).toBe(false);
    expect(canRest({ hp: 5, deathSaves: { failures: 3 } })).toBe(false);
    expect(isDead({ failures: 2 })).toBe(false);
    expect(canStabilize({ hp: 0, deathSaves: { failures: 2 } })).toBe(true);
    expect(canStabilize({ hp: 0, deathSaves: { failures: 3 } })).toBe(false);
    expect(canStabilize({ hp: 1, deathSaves: { failures: 0 } })).toBe(false);
  });
});

describe('Brujo', () => {
  test('solo o multiclase, sin importar mayúsculas ni acentos', () => {
    expect(warlockKind([{ name: 'Brujo' }])).toBe('pure');
    expect(warlockKind([{ name: '  bRúJo ' }])).toBe('pure');
    expect(warlockKind([{ name: 'WARLOCK' }])).toBe('pure');
    expect(warlockKind([{ name: 'Brujo' }, { name: 'Bardo' }])).toBe('multi');
    expect(warlockKind([{ name: 'Mago' }])).toBe('none');
    expect(warlockKind([{ name: 'Brujería' }])).toBe('none');
    expect(warlockKind([])).toBe('none');
  });

  test('recuperación manual limitada a lo gastado', () => {
    expect(capPact({ '1': 9, '2': 0, '5': 2 }, state.slots)).toEqual({ '1': 3 });
  });
});

describe('resultado del descanso', () => {
  const spent = [die('d10', 6)];

  test('corto: PV y dados; sin Brujo los espacios no cambian', () => {
    const after = shortRestResult(state, { hpMax: 30, classes: [{ name: 'Mago' }], spent });
    expect(after).toEqual({
      ...state,
      hp: 16,
      hitDice: { d10: { total: 3, used: 2 }, d8: { total: 2, used: 2 } },
    });
  });

  test('corto: Brujo puro recupera todo; multiclase, solo lo elegido', () => {
    const pure = shortRestResult(state, { hpMax: 30, classes: [{ name: 'Brujo' }], spent: [] });
    expect(pure.slots).toEqual({ '1': { total: 4, used: 0 }, '2': { total: 2, used: 0 } });
    const multi = shortRestResult(state, {
      hpMax: 30,
      classes: [{ name: 'Brujo' }, { name: 'Bardo' }],
      spent: [],
      pact: { '1': 2, '2': 7 },
    });
    expect(multi.slots).toEqual({ '1': { total: 4, used: 1 }, '2': { total: 2, used: 0 } });
  });

  test('corto: si la hoja cambió, se limita', () => {
    const edited = { ...state, hp: 29, hitDice: { d10: { total: 1, used: 1 } } };
    const after = shortRestResult(edited, { hpMax: 30, classes: [], spent });
    expect(after.hp).toBe(30);
    expect(after.hitDice.d10).toEqual({ total: 1, used: 1 });
    expect(shortRestResult({ ...state, hp: 35 }, { hpMax: 30, classes: [], spent: [] }).hp).toBe(
      35,
    );
  });

  test('largo: todo, Cansancio baja 1 y se pierden los PV temporales', () => {
    expect(longRestResult(state, 30)).toEqual({
      hp: 30,
      hpTemp: 0,
      hitDice: { d10: { total: 3, used: 0 }, d8: { total: 2, used: 0 } },
      slots: { '1': { total: 4, used: 0 }, '2': { total: 2, used: 0 } },
      exhaustion: 1,
    });
    expect(longRestResult({ ...state, exhaustion: 0 }, 30).exhaustion).toBe(0);
    expect('exhaustion' in longRestResult({ ...state, exhaustion: undefined }, 30)).toBe(true);
    const plain = { ...state };
    delete plain.exhaustion;
    expect('exhaustion' in longRestResult(plain, 30)).toBe(false);
  });

  test('resumen de cambios, sin frases', () => {
    expect(restChanges(state, longRestResult(state, 30))).toEqual([
      { kind: 'hp', from: 10, to: 30 },
      { kind: 'diceRecovered', die: 'd8', n: 2 },
      { kind: 'diceRecovered', die: 'd10', n: 1 },
      { kind: 'slots', level: 1, n: 3 },
      { kind: 'slots', level: 2, n: 1 },
      { kind: 'exhaustion', from: 2, to: 1 },
      { kind: 'hpTemp', lost: 5 },
    ]);
    const short = shortRestResult(state, { hpMax: 30, classes: [], spent });
    expect(restChanges(state, short)).toEqual([
      { kind: 'hp', from: 10, to: 16 },
      { kind: 'diceSpent', die: 'd10', n: 1 },
    ]);
    expect(restChanges(state, state)).toEqual([]);
  });
});
