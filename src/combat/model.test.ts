import { describe, expect, it } from 'vitest';
import {
  afterNextTurn,
  attackIcon,
  durationText,
  moveBy,
  moveTo,
  nextOf,
  shortName,
  type Combatant,
  type MasterView,
} from './model';

const c = (id: string, over: Partial<Combatant> = {}) =>
  ({ _id: id, name: id, defeated: false, ...over }) as unknown as Combatant;

const view = (list: Combatant[], current: string, round = 1) =>
  ({
    encounter: { currentCombatantId: current, round },
    combatants: list,
    lastUndoable: null,
  }) as unknown as MasterView;

describe('siguiente turno (optimista)', () => {
  const list = [
    c('a'),
    c('b', { defeated: true }),
    c('c', { retired: true }),
    c('d'),
    c('e', { dead: true }),
  ];

  it('salta derrotados, retirados y muertos', () => {
    expect(nextOf(list, 'a')?.next._id).toBe('d');
  });

  it('al pasar del último al primero sube la ronda', () => {
    const v = afterNextTurn(view(list, 'd', 3));
    expect(v.encounter.currentCombatantId).toBe('a');
    expect(v.encounter.round).toBe(4);
  });

  it('sin vuelta, la ronda no cambia', () => {
    const v = afterNextTurn(view(list, 'a', 3));
    expect(v.encounter).toMatchObject({ currentCombatantId: 'd', round: 3 });
  });

  it('con un solo combatiente activo vuelve a él y cuenta ronda', () => {
    const v = afterNextTurn(view([c('a'), c('b', { defeated: true })], 'a'));
    expect(v.encounter).toMatchObject({ currentCombatantId: 'a', round: 2 });
  });

  it('si nadie puede actuar o el actual no existe, no cambia nada', () => {
    const all = view([c('a', { defeated: true })], 'a');
    expect(afterNextTurn(all)).toBe(all);
    const lost = view([c('a')], 'zzz');
    expect(afterNextTurn(lost)).toBe(lost);
  });
});

describe('reordenar', () => {
  it('moveTo y moveBy respetan los extremos', () => {
    expect(moveTo(['a', 'b', 'c', 'd'], 'a', 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveTo(['a', 'b', 'c', 'd'], 'd', 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(moveBy(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(moveBy(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c']);
    expect(moveBy(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b']);
    expect(moveTo(['a', 'b'], 'x', 0)).toEqual(['a', 'b']);
  });
});

describe('textos', () => {
  const name = (id: string) => (id === 'l' ? 'Lyra' : '?');
  it('duración de los estados (§6.4)', () => {
    expect(durationText({ kind: 'none' }, name)).toBe('');
    expect(durationText({ kind: 'rounds', n: 1 }, name)).toBe('1 ronda');
    expect(durationText({ kind: 'rounds', n: 3 }, name)).toBe('3 rondas');
    expect(durationText({ kind: 'untilStartOfTurn', combatantId: 'l' } as never, name)).toBe(
      'hasta el inicio del turno de Lyra',
    );
    expect(durationText({ kind: 'untilEndOfTurn', combatantId: 'l' } as never, name)).toBe(
      'hasta el final del turno de Lyra',
    );
    expect(durationText({ kind: 'untilSave', ability: 'wis', dc: 14 }, name)).toBe(
      'hasta superar salvación de SAB CD 14',
    );
  });

  it('icono del ataque según su nombre (DISENO §6)', () => {
    expect(attackIcon('Arco corto')).toBe('bow');
    expect(attackIcon('Daga')).toBe('dagger');
    expect(attackIcon('Hacha de batalla')).toBe('axe');
    expect(attackIcon('Clava')).toBe('club');
    expect(attackIcon('Mordisco')).toBe('claw');
    expect(attackIcon('Cimitarra')).toBe('sword');
  });
});

describe('nombre corto', () => {
  it('conserva la letra de instancia', () => {
    expect(shortName('Guerrero goblin A')).toEqual({ head: 'Guerrero', tag: 'A' });
    expect(shortName('Ogro A')).toEqual({ head: 'Ogro', tag: 'A' });
    expect(shortName('Lyra')).toEqual({ head: 'Lyra', tag: '' });
    expect(shortName('Lord Vex')).toEqual({ head: 'Lord', tag: '' });
  });
});
