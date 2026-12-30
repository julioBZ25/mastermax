import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SRD_CONDITIONS } from '../../convex/rules/conditions';
import {
  ABILITY_KEYS,
  CLASS_SUGGESTIONS,
  DAMAGE_TYPES,
  SKILLS,
  SPECIES_SUGGESTIONS,
} from '../../convex/rules/sheet';
import { SCHOOLS } from './catalog';
import {
  ABILITY_TERMS,
  CLASS_EN,
  CONDITION_EN,
  DAMAGE_TYPE_EN,
  SCHOOL_EN,
  SKILL_EN,
  SPECIES_EN,
  termsFor,
} from './terms';

const en = termsFor('en');
const es = termsFor('es');
const keys = (table: object) => Object.keys(table).sort();

describe('glosario de términos (§9.3)', () => {
  it('cubre todas las habilidades, características, especies, clases, escuelas y daños', () => {
    expect(keys(SKILL_EN)).toEqual(SKILLS.map((s) => s.key).sort());
    expect(keys(ABILITY_TERMS)).toEqual([...ABILITY_KEYS].sort());
    expect(keys(SPECIES_EN)).toEqual([...SPECIES_SUGGESTIONS].sort());
    expect(keys(CLASS_EN)).toEqual(CLASS_SUGGESTIONS.map((c) => c.name).sort());
    expect(keys(SCHOOL_EN)).toEqual([...SCHOOLS].sort());
    expect(keys(DAMAGE_TYPE_EN)).toEqual([...DAMAGE_TYPES].sort());
  });

  it('los 15 estados coinciden con data/srd/conditions.json', () => {
    const srd = JSON.parse(
      readFileSync(resolve(process.cwd(), 'data/srd/conditions.json'), 'utf8'),
    ) as { srdKey: string; nameEs: string; nameEn: string }[];
    expect(srd).toHaveLength(15);
    expect(SRD_CONDITIONS).toHaveLength(15);
    for (const c of srd) {
      expect(CONDITION_EN[c.srdKey]).toBe(c.nameEn);
      expect(es.condition(c.srdKey)).toBe(c.nameEs);
      expect(en.conditionByName(c.nameEs)).toBe(c.nameEn);
    }
  });

  it('en español no cambia nada; un valor desconocido se devuelve tal cual', () => {
    expect(es.species('Elfo')).toBe('Elfo');
    expect(es.damageType('fuego')).toBe('fuego');
    for (const f of [en.species, en.className, en.school, en.damageType, en.conditionByName]) {
      expect(f('Algo Propio')).toBe('Algo Propio');
    }
    expect(en.condition('custom', { name: 'Cegado' })).toBe('Cegado');
  });

  it('respeta la mayúscula inicial del valor guardado', () => {
    expect(en.damageType('fuego')).toBe('fire');
    expect(en.damageType('Fuego')).toBe('Fire');
    expect(en.className('bardo')).toBe('bard');
    expect(en.species('Dracónido')).toBe('Dragonborn');
    expect(en.skill('juego-de-manos')).toBe('Sleight of Hand');
  });

  it('traduce el subtítulo del combatiente y las habilidades de un monstruo', () => {
    expect(en.combatantSub('pc', 'Elfo · Mago 3 / Cazador 1')).toBe('Elf · Wizard 3 / Cazador 1');
    expect(en.combatantSub('monster', 'Humanoide · VD 1/4')).toBe('Humanoide · CR 1/4');
    expect(en.skillList('Percepción +4, Sigilo +6, Juego de manos +2')).toBe(
      'Perception +4, Stealth +6, Sleight of Hand +2',
    );
  });

  it('nombres en dos idiomas: sin repetir, y manda el escrito en una copia renombrada', () => {
    const spell = { nameEs: 'Bola de fuego', nameEn: 'Fireball' };
    expect(en.spell(spell)).toEqual({ primary: 'Fireball', secondary: 'Bola de fuego' });
    expect(es.spell(spell)).toEqual({ primary: 'Bola de fuego', secondary: 'Fireball' });
    expect(en.spell({ nameEs: 'Aura', nameEn: 'Aura' }).secondary).toBeNull();
    expect(en.spell({ nameEs: 'Chispas' })).toEqual({ primary: 'Chispas', secondary: null });
    expect(en.monster('Grishnak', 'Goblin Warrior', true)).toEqual({
      primary: 'Grishnak',
      secondary: 'Goblin Warrior',
    });
  });
});
