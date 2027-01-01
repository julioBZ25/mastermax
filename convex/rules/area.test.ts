import { describe, expect, test } from 'vitest';
import monsters from '../../data/srd/monsters.json';
import spells from '../../data/srd/spells.json';
import {
  addDice,
  autoFailsSave,
  damageAfterSave,
  parseSaveAction,
  proposeOnSave,
  saveDisadvantage,
  scaleSpellDamage,
} from './area';

const spell = (name: string) => spells.find((s) => s.nameEs === name)!;
const scaled = (name: string, slotLevel?: number, characterLevel?: number) => {
  const s = spell(name);
  return scaleSpellDamage({
    damage: s.damage!,
    level: s.level,
    slotLevel,
    characterLevel,
    scaling: s.scaling,
  });
};

describe('daño a nivel superior (§6.12)', () => {
  test('suma los dados por cada nivel por encima', () => {
    expect(scaled('Bola de fuego', 3)).toEqual({ formula: '8d6', scaled: false });
    expect(scaled('Bola de fuego', 5)).toEqual({ formula: '10d6', scaled: true });
    expect(scaled('Desintegrar', 7)).toEqual({ formula: '13d6+40', scaled: true });
    expect(scaled('Círculo de muerte', 7)).toEqual({ formula: '10d8', scaled: true });
    expect(scaled('Saeta guía', 2)).toEqual({ formula: '5d6', scaled: true });
  });

  test('la mejora de truco va por el nivel del personaje', () => {
    expect(scaled('Descarga de fuego', 0, 4)).toEqual({ formula: '1d10', scaled: false });
    expect(scaled('Descarga de fuego', 0, 5)).toEqual({ formula: '2d10', scaled: true });
    expect(scaled('Llama sagrada', 0, 11)).toEqual({ formula: '3d8', scaled: true });
    expect(scaled('Salpicadura ácida', 0, 17)).toEqual({ formula: '4d6', scaled: true });
  });

  test('lo que no se entiende deja el daño base', () => {
    expect(scaled('Descarga sobrenatural', 0, 5)).toEqual({ formula: '1d10', scaled: null });
    expect(scaled('Proyectil mágico', 3)).toEqual({ formula: '1d4+1', scaled: null });
    expect(scaled('Mano arcana', 6)).toEqual({ formula: '5d8', scaled: null });
    expect(addDice('2d6', 2, 8)).toBe('2d6+2d8');
  });

  test('cuántos conjuros con daño y texto de escalado se entienden', () => {
    const withText = spells.filter((s) => s.damage && s.scaling);
    const bad = withText.filter(
      (s) =>
        scaleSpellDamage({
          damage: s.damage!,
          level: s.level,
          slotLevel: 9,
          characterLevel: 17,
          scaling: s.scaling,
        }).scaled === null,
    );
    console.log(
      `escalado: ${withText.length - bad.length} de ${withText.length}; no: ${bad.map((s) => s.nameEs).join(', ')}`,
    );
    expect(bad.map((s) => s.nameEs).sort()).toEqual(
      [
        'Descarga sobrenatural',
        'Geas',
        'Glifo custodio',
        'Imponer maldición',
        'Insecto gigante',
        'Maleficio',
        'Mano arcana',
        'Marca del cazador',
        'Proyectil mágico',
        'Rayo abrasador',
        'Relámpago en cadena',
      ].sort(),
    );
  });
});

describe('Mitad o Nada', () => {
  test('solo "la mitad del daño si supera"', () => {
    for (const name of ['Bola de fuego', 'Cono de frío', 'Dañar', 'Rayo de luna', 'Rayo solar']) {
      expect(proposeOnSave(spell(name).description), name).toBe('half');
    }
    for (const name of ['Llama sagrada', 'Burla dañina', 'Telaraña', 'Terremoto']) {
      console.log(name, proposeOnSave(spell(name).description));
    }
    expect(proposeOnSave(spell('Llama sagrada').description)).toBe('none');
    expect(proposeOnSave('Derriba un muro a la mitad de su altura.')).toBe('none');
    expect(proposeOnSave('Si la supera, su velocidad se reduce a la mitad.')).toBe('none');
  });

  test('reparto del daño', () => {
    expect(damageAfterSave(27, false, 'half')).toBe(27);
    expect(damageAfterSave(27, true, 'half')).toBe(13);
    expect(damageAfterSave(27, true, 'none')).toBe(0);
  });

  test('lista de conjuros de salvación que proponen Mitad', () => {
    const saves = spells.filter((s) => s.damage && s.resolution === 'save');
    const half = saves.filter((s) => proposeOnSave(s.description) === 'half');
    console.log(
      `mitad: ${half.length} de ${saves.length}; nada: ${saves
        .filter((s) => !half.includes(s))
        .map((s) => s.nameEs)
        .join(', ')}`,
    );
    expect(half.length).toBeGreaterThan(20);
  });
});

describe('acciones de monstruo', () => {
  test('aliento de dragón', () => {
    expect(
      parseSaveAction(
        'Tirada de salvación de Destreza: CD 18, todas las criaturas en una línea. Fallo: 54 (12d8) de daño de ácido. Éxito: la mitad del daño.',
      ),
    ).toEqual({ ability: 'dex', dc: 18, formula: '12d8', damageType: 'ácido', onSave: 'half' });
    expect(
      parseSaveAction(
        'El mago lanza algo. Tirada de salvación de Fuerza: CD 13, una criatura. Fallo: 24 (4d10 +2) de daño de trueno y cae. Éxito: solo la mitad del daño.',
      ),
    ).toMatchObject({ formula: '4d10+2', onSave: 'half' });
    expect(
      parseSaveAction(
        'Tirada de salvación de Fuerza: CD 12, una criatura. Fallo: 7 (3d4) de daño contundente y queda agarrado.',
      ),
    ).toMatchObject({ damageType: 'contundente', onSave: 'none' });
  });

  test.each([
    'Tirada de ataque cuerpo a cuerpo: +5. Acierto: 8 (1d10) de daño cortante. Tirada de salvación de Constitución: CD 12. Fallo: 5 (1d10) de daño de veneno.',
    'Tirada de salvación de Fuerza: CD 17. Fallo: el objetivo queda apresado y sufrirá 21 (6d6) de daño de trueno.',
    'Tirada de salvación de Constitución: CD 11. Primer fallo: apresado.',
    'Tirada de salvación de Destreza: CD 14. Fallo: 28 (8d6) de daño del tipo elegido. Éxito: la mitad del daño.',
    'Tirada de salvación de Destreza: CD 14. Fallo: 1 de daño perforante.',
    'Una explosión de fuego.',
  ])('ante la duda, null: %s', (text) => {
    expect(parseSaveAction(text)).toBeNull();
  });

  test('cuántas acciones del SRD se entienden', () => {
    const all = monsters.flatMap((m) =>
      (m.actions as { name: string; text: string }[])
        .filter((a) => /Tirada de salvaci[óo]n/i.test(a.text) && /de daño/.test(a.text))
        .map((a) => ({ who: `${m.nameEs}: ${a.name}`, text: a.text })),
    );
    const bad = all.filter((a) => parseSaveAction(a.text) === null);
    console.log(
      `acciones: ${all.length - bad.length} de ${all.length}\n${bad.map((a) => a.who).join('\n')}`,
    );
    expect(all.length - bad.length).toBeGreaterThan(80);
  });
});

describe('estados', () => {
  test('fallo automático y desventaja', () => {
    expect(autoFailsSave('dex', ['stunned'])).toBe(true);
    expect(autoFailsSave('str', ['petrified'])).toBe(true);
    expect(autoFailsSave('wis', ['unconscious'])).toBe(false);
    expect(autoFailsSave('dex', ['restrained', 'poisoned'])).toBe(false);
    expect(saveDisadvantage('monster', 'dex', ['restrained'])).toBe(true);
    expect(saveDisadvantage('pc', 'dex', ['restrained'])).toBe(false);
    expect(saveDisadvantage('monster', 'str', ['restrained'])).toBe(false);
  });
});
