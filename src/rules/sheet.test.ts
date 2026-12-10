import { describe, expect, it } from 'vitest';
import {
  CLASS_SUGGESTIONS,
  SKILLS,
  abilityMod,
  formatBonus,
  normalizeDamage,
  passivePerception,
  proficiencyBonus,
  saveBonus,
  skillBonus,
  spellAttackBonus,
  spellSaveDc,
  totalLevel,
  type Abilities,
} from './sheet';

const abilities: Abilities = { str: 16, dex: 14, con: 15, int: 8, wis: 12, cha: 10 };

describe('modificadores y competencia', () => {
  it('abilityMod: floor((n - 10) / 2), también bajo 10', () => {
    expect([1, 8, 9, 10, 11, 12, 15, 16, 20, 30].map(abilityMod)).toEqual([
      -5, -1, -1, 0, 0, 1, 2, 3, 5, 10,
    ]);
  });

  it('el bono de competencia sube cada 4 niveles', () => {
    const levels = [1, 4, 5, 8, 9, 12, 13, 16, 17, 20];
    expect(levels.map(proficiencyBonus)).toEqual([2, 2, 3, 3, 4, 4, 5, 5, 6, 6]);
  });

  it('el nivel total suma las clases', () => {
    expect(totalLevel([{ level: 3 }, { level: 2 }])).toBe(5);
    expect(totalLevel([])).toBe(0);
  });

  it('salvaciones: modificador, más competencia si la tiene', () => {
    expect(saveBonus(abilities, 'str', ['str'], 5)).toBe(6);
    expect(saveBonus(abilities, 'dex', ['str'], 5)).toBe(2);
    expect(saveBonus(abilities, 'int', [], 5)).toBe(-1);
  });

  it('habilidades: competencia suma una vez, pericia dos', () => {
    // Atletismo usa FUE (+3); con nivel 5 el bono de competencia es +3.
    expect(skillBonus(abilities, 'atletismo', {}, 5)).toBe(3);
    expect(skillBonus(abilities, 'atletismo', { atletismo: 1 }, 5)).toBe(6);
    expect(skillBonus(abilities, 'atletismo', { atletismo: 2 }, 5)).toBe(9);
    // Sigilo usa DES (+2).
    expect(skillBonus(abilities, 'sigilo', { sigilo: 1 }, 1)).toBe(4);
    expect(skillBonus(abilities, 'no-existe', {}, 1)).toBe(0);
  });

  it('cada habilidad usa la característica del SRD', () => {
    const byKey = Object.fromEntries(SKILLS.map((s) => [s.key, s.ability]));
    expect(SKILLS).toHaveLength(18);
    expect(byKey).toMatchObject({
      acrobacias: 'dex',
      'conocimiento-arcano': 'int',
      'juego-de-manos': 'dex',
      medicina: 'wis',
      'trato-con-animales': 'wis',
      interpretacion: 'cha',
    });
  });

  it('percepción pasiva: 10 + bono de Percepción', () => {
    expect(passivePerception(abilities, {}, 5)).toBe(11);
    expect(passivePerception(abilities, { percepcion: 1 }, 5)).toBe(14);
  });

  it('conjuros: bono de ataque y CD', () => {
    expect(spellAttackBonus(abilities, 'wis', 5)).toBe(4);
    expect(spellSaveDc(abilities, 'wis', 5)).toBe(12);
    expect(spellSaveDc(abilities, 'int', 1)).toBe(9);
  });

  it('formatBonus usa el signo menos tipográfico', () => {
    expect(formatBonus(3)).toBe('+3');
    expect(formatBonus(0)).toBe('+0');
    expect(formatBonus(-2)).toBe('−2');
  });

  it('hay un dado de golpe por cada clase del SRD', () => {
    expect(CLASS_SUGGESTIONS).toHaveLength(12);
    expect(CLASS_SUGGESTIONS.find((c) => c.name === 'Bárbaro')?.hitDie).toBe('d12');
    expect(CLASS_SUGGESTIONS.find((c) => c.name === 'Mago')?.hitDie).toBe('d6');
  });
});

describe('dados de daño', () => {
  it('acepta XdY, con bono y varios términos, y normaliza', () => {
    expect(normalizeDamage('1d8+3')).toBe('1d8+3');
    expect(normalizeDamage('2d6')).toBe('2d6');
    expect(normalizeDamage(' 1D10 - 1 ')).toBe('1d10-1');
    expect(normalizeDamage('1d8+2d6+4')).toBe('1d8+2d6+4');
  });

  it('rechaza lo demás', () => {
    for (const bad of ['', 'd8', '1d', 'ocho', '1d8+', '+3', '0d6', '1d1', '2d6+', '1d8 + x']) {
      expect(normalizeDamage(bad), bad).toBeNull();
    }
  });
});
