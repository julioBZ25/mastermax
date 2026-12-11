import { describe, expect, test } from 'vitest';
import {
  adjustDamage,
  applyDamage,
  applyHeal,
  applyTempHp,
  normalizeDamageType,
  type HpState,
} from './hp';

const pc = (o: Partial<HpState> = {}): HpState => ({
  kind: 'pc',
  hp: 20,
  hpMax: 30,
  hpTemp: 0,
  deathSaves: { successes: 0, failures: 0 },
  stable: false,
  dead: false,
  defeated: false,
  concentrating: false,
  ...o,
});
const monster = (o: Partial<HpState> = {}): HpState => pc({ kind: 'monster', ...o });
const traits = { resist: ['fuego'], vuln: ['frío'], immune: ['veneno'] };

describe('resistencia, vulnerabilidad e inmunidad (§6.5)', () => {
  test('×½ hacia abajo, ×2 y 0', () => {
    expect(adjustDamage(7, 'fuego', traits)).toEqual({ amount: 3, effect: 'resist' });
    expect(adjustDamage(7, 'Frío', traits)).toEqual({ amount: 14, effect: 'vuln' });
    expect(adjustDamage(7, 'veneno', traits)).toEqual({ amount: 0, effect: 'immune' });
    expect(adjustDamage(7, 'cortante', traits)).toEqual({ amount: 7, effect: 'none' });
    expect(adjustDamage(7, undefined, traits)).toEqual({ amount: 7, effect: 'none' });
    expect(adjustDamage(1, 'fuego', traits).amount).toBe(0);
  });

  test('anulable a mano y sin distinguir acentos', () => {
    expect(adjustDamage(7, 'veneno', traits, true)).toEqual({ amount: 7, effect: 'none' });
    expect(normalizeDamageType(' Frío ')).toBe('frio');
    expect(adjustDamage(8, 'frio', traits).amount).toBe(16);
  });

  test('resistencia y vulnerabilidad a la vez: primero ½ y luego ×2', () => {
    const both = { resist: ['fuego'], vuln: ['fuego'], immune: [] };
    expect(adjustDamage(7, 'fuego', both)).toEqual({ amount: 6, effect: 'resistVuln' });
  });
});

describe('daño (§6.5)', () => {
  test('resta primero de los PV temporales y después de los PV, sin bajar de 0', () => {
    const r = applyDamage(pc({ hpTemp: 5 }), { amount: 8 });
    expect(r).toMatchObject({
      tempAbsorbed: 5,
      hpLost: 3,
      hp: 17,
      hpTemp: 0,
      droppedToZero: false,
    });
    const all = applyDamage(monster({ hp: 4 }), { amount: 50 });
    expect(all.hp).toBe(0);
    expect(all.defeated).toBe(true);
  });

  test('aplica el rasgo del objetivo al daño', () => {
    const r = applyDamage(monster({ hp: 30 }), { amount: 9, damageType: 'fuego', traits });
    expect(r).toMatchObject({ adjusted: 4, hp: 26, effect: 'resist' });
  });

  test('monstruo a 0 PV: derrotado', () => {
    expect(applyDamage(monster({ hp: 5 }), { amount: 5 })).toMatchObject({
      defeated: true,
      droppedToZero: true,
      dead: false,
    });
  });

  test('PJ a 0 PV: cae, salvaciones a cero, sin muerte instantánea si lo que sobra < PV máx', () => {
    const r = applyDamage(pc({ hp: 5, deathSaves: { successes: 2, failures: 1 }, stable: true }), {
      amount: 15,
    });
    expect(r).toMatchObject({
      hp: 0,
      droppedToZero: true,
      instantDeath: false,
      dead: false,
      stable: false,
      deathSaves: { successes: 0, failures: 0 },
    });
  });

  test('muerte instantánea: lo que sobra después de llegar a 0 es igual o mayor que los PV máximos', () => {
    // hp 5, máx 30: 35 de daño deja 30 de sobra -> muere.
    expect(applyDamage(pc({ hp: 5 }), { amount: 35 })).toMatchObject({
      instantDeath: true,
      dead: true,
    });
    expect(applyDamage(pc({ hp: 5 }), { amount: 34 })).toMatchObject({
      instantDeath: false,
      dead: false,
    });
    // Los PV temporales también absorben antes de contar lo que sobra.
    expect(applyDamage(pc({ hp: 5, hpTemp: 10 }), { amount: 45 })).toMatchObject({
      instantDeath: true,
    });
    expect(applyDamage(pc({ hp: 5, hpTemp: 10 }), { amount: 44 }).instantDeath).toBe(false);
  });

  test('con 0 PV: un fallo por daño, dos si es crítico, y 3 fallos matan', () => {
    const base = pc({ hp: 0 });
    expect(applyDamage(base, { amount: 3 })).toMatchObject({
      failuresAdded: 1,
      deathSaves: { successes: 0, failures: 1 },
      dead: false,
    });
    expect(applyDamage(base, { amount: 3, critical: true })).toMatchObject({
      failuresAdded: 2,
      deathSaves: { successes: 0, failures: 2 },
    });
    expect(
      applyDamage(pc({ hp: 0, deathSaves: { successes: 1, failures: 2 } }), { amount: 1 }),
    ).toMatchObject({ dead: true, deathSaves: { successes: 1, failures: 3 } });
    // Con 0 PV y daño enorme: muerte instantánea.
    expect(applyDamage(base, { amount: 30 })).toMatchObject({ instantDeath: true, dead: true });
  });

  test('con 0 PV, los PV temporales que absorben todo el daño no cuentan como fallo', () => {
    expect(applyDamage(pc({ hp: 0, hpTemp: 5 }), { amount: 4 })).toMatchObject({
      failuresAdded: 0,
      hpTemp: 1,
    });
  });

  test('un PJ estable que recibe daño deja de estarlo', () => {
    const r = applyDamage(pc({ hp: 0, stable: true, deathSaves: { successes: 3, failures: 0 } }), {
      amount: 2,
    });
    expect(r).toMatchObject({ stable: false, deathSaves: { successes: 0, failures: 1 } });
  });

  test('concentración: CD según el daño, o termina sin tirada si cae a 0', () => {
    expect(applyDamage(pc({ concentrating: true }), { amount: 9 }).concentrationDc).toBe(10);
    expect(
      applyDamage(pc({ hp: 40, hpMax: 50, concentrating: true }), { amount: 26 }).concentrationDc,
    ).toBe(13);
    expect(applyDamage(pc({ concentrating: false }), { amount: 9 }).concentrationDc).toBeNull();
    const drop = applyDamage(pc({ hp: 3, concentrating: true }), { amount: 9 });
    expect(drop).toMatchObject({ concentrationEnds: true, concentrationDc: null });
    expect(
      applyDamage(monster({ hp: 3, concentrating: true }), { amount: 9 }).concentrationEnds,
    ).toBe(true);
    // Inmune: sin daño no hay salvación.
    expect(
      applyDamage(pc({ concentrating: true }), { amount: 9, damageType: 'veneno', traits })
        .concentrationDc,
    ).toBeNull();
  });
});

describe('curación y PV temporales (§6.5)', () => {
  test('suma hasta los PV máximos y no restaura PV temporales', () => {
    expect(applyHeal(pc({ hp: 25 }), 20)).toMatchObject({ hp: 30, revived: false });
  });

  test('curar a un PJ con 0 PV: consciente y salvaciones reiniciadas', () => {
    const r = applyHeal(pc({ hp: 0, deathSaves: { successes: 1, failures: 2 }, stable: true }), 4);
    expect(r).toMatchObject({
      hp: 4,
      revived: true,
      stable: false,
      deathSaves: { successes: 0, failures: 0 },
    });
  });

  test('curar a un monstruo derrotado lo levanta', () => {
    expect(applyHeal(monster({ hp: 0, defeated: true }), 3)).toMatchObject({
      hp: 3,
      defeated: false,
    });
  });

  test('los PV temporales no se acumulan: se queda el mayor', () => {
    expect(applyTempHp(5, 8)).toBe(8);
    expect(applyTempHp(8, 5)).toBe(8);
    expect(applyTempHp(0, 3)).toBe(3);
  });
});
