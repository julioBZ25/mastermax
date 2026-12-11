import { describe, expect, it } from 'vitest';
import { diceRange, rollDice } from '../../convex/rules/dice';
import {
  letterSuffix,
  nextInstanceNames,
  parseLetterSuffix,
} from '../../convex/rules/encounterNames';
import { defaultMonsterToken } from '../../convex/rules/monsterToken';
import { CR_VALUES, CR_XP, crValue } from '../../convex/rules/monsters';
import { MONSTER_KEYS } from '../../convex/rules/tokens';

describe('letras de las instancias (§4.5)', () => {
  it('va de A a Z y sigue con AA, AB…', () => {
    const first = Array.from({ length: 30 }, (_, i) => letterSuffix(i));
    expect(first.slice(0, 3)).toEqual(['A', 'B', 'C']);
    expect(first[25]).toBe('Z');
    expect(first.slice(26)).toEqual(['AA', 'AB', 'AC', 'AD']);
    expect(letterSuffix(701)).toBe('ZZ');
    expect(letterSuffix(702)).toBe('AAA');
  });

  it('es reversible', () => {
    for (let i = 0; i < 1500; i += 7) expect(parseLetterSuffix(letterSuffix(i))).toBe(i);
    expect(parseLetterSuffix('a')).toBeNull();
  });

  it('continúa donde se quedó y no repite', () => {
    expect(nextInstanceNames('Goblin', ['Goblin A', 'Goblin B'], 2)).toEqual([
      'Goblin C',
      'Goblin D',
    ]);
    expect(nextInstanceNames('Goblin', [], 1)).toEqual(['Goblin A']);
  });
});

describe('token por defecto de un monstruo', () => {
  const key = (type: string, name = '') => defaultMonsterToken(type, name).key;
  it('sigue el tipo', () => {
    expect(key('Dragón')).toBe('dragon');
    expect(key('Bestia')).toBe('beast');
    expect(key('Muerto viviente')).toBe('skull');
    expect(key('Aberración')).toBe('beast');
    expect(key('Monstruosidad')).toBe('beast');
    expect(key('Gigante')).toBe('ogre');
    expect(key('Humanoide')).toBe('orc');
  });
  it('el nombre tiene prioridad para goblinoides, lobos y arañas', () => {
    expect(key('Humanoide', 'Goblin jefe')).toBe('goblin');
    expect(key('Feérico', 'Guerrero goblin')).toBe('goblin');
    expect(key('Bestia', 'Lobo terrible')).toBe('wolf');
    expect(key('Bestia', 'Araña gigante')).toBe('spider');
    expect(key('Monstruosidad', 'Arácnido de las cavernas')).toBe('spider');
  });
  it('cae en el cráneo, siempre en rojo y siempre una clave del pool', () => {
    expect(key('Celestial')).toBe('skull');
    expect(key('')).toBe('skull');
    for (const t of ['Dragón', 'Bestia', 'Planta', '', 'Cieno']) {
      const token = defaultMonsterToken(t);
      expect(token.color).toBe('rojo');
      expect((MONSTER_KEYS as readonly string[]).includes(token.key)).toBe(true);
    }
  });
});

describe('dados y VD', () => {
  it('rango y tirada acotados', () => {
    expect(diceRange('8d10+24')).toEqual({ min: 32, max: 104 });
    for (let i = 0; i < 200; i++) {
      const r = rollDice('8d10+24')!;
      expect(r).toBeGreaterThanOrEqual(32);
      expect(r).toBeLessThanOrEqual(104);
    }
    expect(diceRange('nada')).toBeNull();
  });
  it('cada VD tiene sus PX y se ordena bien', () => {
    for (const c of CR_VALUES) expect(CR_XP[c]).toBeGreaterThan(0);
    expect(crValue('1/8')).toBeLessThan(crValue('1/4'));
    expect(crValue('2')).toBe(2);
  });
});
