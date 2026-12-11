import { describe, expect, test } from 'vitest';
import {
  breaksConcentration,
  clearsAtEndOfCombat,
  conditionName,
  endOfTurnEffects,
  isSrdCondition,
  startOfTurnEffects,
  validateDuration,
  validateExhaustionLevel,
  type CondEntry,
} from './conditions';

const c = (id: string, combatantId: string, duration: CondEntry['duration']): CondEntry => ({
  id,
  combatantId,
  duration,
});

describe('estados y duración (§6.4, §6.10)', () => {
  test('catálogo y nombres', () => {
    expect(isSrdCondition('prone')).toBe(true);
    expect(isSrdCondition('flying')).toBe(false);
    expect(conditionName('prone')).toBe('Derribado');
    expect(conditionName('custom', { name: 'Bendecido' })).toBe('Bendecido');
  });

  test('"N rondas" cuenta al final del turno del afectado y vence al llegar a 0', () => {
    const conds = [c('1', 'x', { kind: 'rounds', n: 1 }), c('2', 'x', { kind: 'rounds', n: 3 })];
    expect(endOfTurnEffects(conds, 'x')).toEqual({
      remove: ['1'],
      tick: [{ id: '2', n: 2 }],
      saves: [],
    });
    // El final del turno de otro no los toca.
    expect(endOfTurnEffects(conds, 'y')).toEqual({ remove: [], tick: [], saves: [] });
  });

  test('hasta el final del próximo turno de X (el lanzador) y hasta su inicio', () => {
    const conds = [
      c('1', 'victim', { kind: 'untilEndOfTurn', combatantId: 'caster' }),
      c('2', 'victim', { kind: 'untilStartOfTurn', combatantId: 'caster' }),
    ];
    expect(endOfTurnEffects(conds, 'victim').remove).toEqual([]);
    expect(endOfTurnEffects(conds, 'caster').remove).toEqual(['1']);
    expect(startOfTurnEffects(conds, 'caster').remove).toEqual(['2']);
    expect(startOfTurnEffects(conds, 'victim').remove).toEqual([]);
  });

  test('hasta que pase una salvación: se pide al final de cada turno del afectado', () => {
    const conds = [
      c('1', 'x', { kind: 'untilSave', ability: 'wis', dc: 14 }),
      c('2', 'x', { kind: 'none' }),
    ];
    expect(endOfTurnEffects(conds, 'x').saves).toEqual(['1']);
    expect(endOfTurnEffects(conds, 'y').saves).toEqual([]);
  });

  test('Inconsciente, Paralizado, Petrificado y Aturdido incluyen Incapacitado', () => {
    for (const k of ['unconscious', 'paralyzed', 'petrified', 'stunned', 'incapacitated']) {
      expect(breaksConcentration(k)).toBe(true);
    }
    expect(breaksConcentration('prone')).toBe(false);
  });

  test('validación de duraciones', () => {
    const known = (id: string) => id === 'ok';
    expect(validateDuration({ kind: 'none' }, known)).toBeNull();
    expect(validateDuration({ kind: 'rounds', n: 2 }, known)).toBeNull();
    expect(validateDuration({ kind: 'rounds', n: 0 }, known)).toMatch(/rondas/);
    expect(validateDuration({ kind: 'rounds', n: 1.5 }, known)).toMatch(/rondas/);
    expect(validateDuration({ kind: 'untilEndOfTurn', combatantId: 'ok' }, known)).toBeNull();
    expect(validateDuration({ kind: 'untilStartOfTurn', combatantId: 'no' }, known)).toMatch(
      /encuentro/,
    );
    expect(validateDuration({ kind: 'untilSave', ability: 'wis', dc: 13 }, known)).toBeNull();
    expect(validateDuration({ kind: 'untilSave', ability: 'xx', dc: 13 }, known)).toMatch(
      /característica/,
    );
    expect(validateDuration({ kind: 'untilSave', ability: 'wis', dc: 31 }, known)).toMatch(/CD/);
  });

  test('al terminar el combate se quitan todas menos las "sin límite"; Cansancio 1-6', () => {
    expect(clearsAtEndOfCombat({ kind: 'none' })).toBe(false);
    expect(clearsAtEndOfCombat({ kind: 'rounds', n: 2 })).toBe(true);
    expect(clearsAtEndOfCombat({ kind: 'untilSave', ability: 'con', dc: 10 })).toBe(true);
    expect(validateExhaustionLevel(undefined)).toBeNull();
    expect(validateExhaustionLevel(3)).toBeNull();
    expect(validateExhaustionLevel(7)).toMatch(/1 a 6/);
    expect(validateExhaustionLevel(0)).toMatch(/1 a 6/);
  });
});
