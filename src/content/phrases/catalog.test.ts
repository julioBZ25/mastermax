import { describe, expect, it } from 'vitest';
import monsters from '../../../data/srd/monsters.json';
import monstersEn from '../../../data/srd/monsters.en.json';
import spells from '../../../data/srd/spells.json';
import spellsEn from '../../../data/srd/spells.en.json';
import { resolutionText } from '../catalog';
import { termsFor } from '../terms';
import {
  CATALOG_PHRASES,
  MONSTER_SIZE_EN,
  MONSTER_TYPE_EN,
  castingTimeLabel,
  monsterSizeLabel,
  monsterTypeLabel,
  spellValueLabel,
} from './catalog';

const monsterEn = new Map(monstersEn.map((m) => [m.srdKey, m.text]));
const spellEn = new Map(spellsEn.map((s) => [s.srdKey, s.text]));

describe('pares de valores frente a data/srd', () => {
  it('están los 14 tipos de criatura y los 6 tamaños', () => {
    const types = Object.values(MONSTER_TYPE_EN);
    for (const t of [
      'Aberration',
      'Beast',
      'Celestial',
      'Construct',
      'Dragon',
      'Elemental',
      'Fey',
      'Fiend',
      'Giant',
      'Humanoid',
      'Monstrosity',
      'Ooze',
      'Plant',
      'Undead',
    ])
      expect(types).toContain(t);
    for (const s of ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'])
      expect(Object.values(MONSTER_SIZE_EN)).toContain(s);
  });

  it('cada tipo y tamaño usado coincide con el SRD en inglés', () => {
    for (const m of monsters) {
      const en = monsterEn.get(m.srdKey)!;
      expect(monsterTypeLabel(m.type, 'en'), m.srdKey).toBe(en.type);
      expect(monsterSizeLabel(m.size!, 'en'), m.srdKey).toBe(en.size);
    }
  });

  it('cada tiempo de lanzamiento y duración usados tienen su inglés oficial', () => {
    for (const s of spells) {
      const en = spellEn.get(s.srdKey)!;
      // De las reacciones largas solo se da el principio.
      expect(en.time.split(', which')[0], s.srdKey).toBe(castingTimeLabel(s.castingTime, 'en'));
      // El PDF en inglés omite alguna coma ("Concentration up to…").
      expect(spellValueLabel(s.duration, 'en').replace(',', ''), s.srdKey).toBe(
        en.duration.replace(',', ''),
      );
      // Las distancias métricas se quedan como están.
      if (!/\d/.test(s.range)) expect(spellValueLabel(s.range, 'en'), s.srdKey).toBe(en.range);
    }
  });

  it('en español y lo escrito a mano no se tocan', () => {
    expect(monsterTypeLabel('Feérico', 'es')).toBe('Feérico');
    expect(monsterTypeLabel('Cosa rara', 'en')).toBe('Cosa rara');
    expect(castingTimeLabel('Acción, si quieres', 'en')).toBe('Acción, si quieres');
    expect(spellValueLabel('18 m', 'en')).toBe('18 m');
  });

  it('resolución entera en un idioma', () => {
    expect(resolutionText('save', 'wis', termsFor('en'))).toBe('Wisdom Saving Throw');
    expect(resolutionText('save', 'wis')).toBe('Salvación de Sabiduría');
    expect(resolutionText('attack', null, termsFor('en'))).toBe('Spell Attack');
    expect(resolutionText('attack', null)).toBe('Ataque de conjuro');
  });

  it('las frases en español de filtros no cambian', () => {
    const es = CATALOG_PHRASES.es;
    expect(es.crRange({ min: '0', max: '1' })).toBe('VD 0 a 1');
    expect(es.crRange({ min: '17' })).toBe('VD 17 o más');
    expect(es.allCr).toBe('Todos los VD');
  });
});
