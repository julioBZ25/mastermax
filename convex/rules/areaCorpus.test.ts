import { describe, expect, test } from 'vitest';
import monsters from '../../data/srd/monsters.json';
import spells from '../../data/srd/spells.json';
import { parseSaveAction, proposeOnSave, scaleSpellDamage } from './area';

/** Corpus del SRD leído a mano (§6.12). Lo peligroso es un valor equivocado, no un `null`. */

type Action = { name: string; text: string };
const KINDS = ['actions', 'bonusActions', 'reactions', 'legendaryActions', 'traits'] as const;
const flat = (t: string) => t.replace(/-\n\s*/g, '').replace(/\s+/g, ' ');

const saveSpells = spells.filter((s) => s.damage && s.resolution === 'save');

describe('conjuros de salvación con daño', () => {
  test('son 51', () => expect(saveSpells).toHaveLength(51));

  test('Mitad o Nada: exactamente estos proponen Nada', () => {
    const none = saveSpells.filter((s) => proposeOnSave(s.description) === 'none');
    expect(none.map((s) => s.nameEs).sort()).toEqual(
      [
        'Burla dañina',
        'Calentar metal',
        'Castigo abrasador',
        'Conjurar animales',
        'Contactar con otro plano',
        'Contagio',
        'Desintegrar',
        'Ensueño',
        'Fuerza fantasmal',
        'Geas',
        'Golpe apresador',
        'Imponer maldición',
        'Llama sagrada',
        'Mastín fiel',
        'Salpicadura ácida',
        'Telaraña',
        'Tentáculos negros',
      ].sort(),
    );
  });

  test('dados con espacio 9 o personaje de nivel 17', () => {
    const got = Object.fromEntries(
      saveSpells.map((s) => {
        const r = scaleSpellDamage({
          damage: s.damage!,
          level: s.level,
          slotLevel: 9,
          characterLevel: 17,
          scaling: s.scaling,
        });
        return [s.nameEs, r.scaled === null ? null : r.formula];
      }),
    );
    expect(got).toMatchObject({
      'Salpicadura ácida': '4d6',
      'Llama sagrada': '4d8',
      'Burla dañina': '4d6',
      Marchitar: '13d8',
      'Manos ardientes': '11d6',
      'Llamar al relámpago': '9d10',
      'Círculo de muerte': '14d8',
      'Nube aniquiladora': '9d8',
      'Cono de frío': '12d8',
      'Conjurar animales': '9d10',
      'Conjurar seres del bosque': '10d8',
      Desintegrar: '19d6+40',
      'Susurros discordantes': '11d6',
      'Golpe apresador': '9d6',
      'Esfera de llamas': '9d6',
      'Esfera congelante': '13d6',
      'Calentar metal': '9d8',
      'Reprensión infernal': '10d10',
      'Infligir heridas': '10d10',
      'Plaga de insectos': '8d10',
      Relámpago: '14d6',
      'Clavo mental': '10d8',
      'Rayo de luna': '9d10',
      'Asesino fantasmal': '9d10',
      'Castigo abrasador': '9d6',
      'Hacer añicos': '10d8',
      'Ola atronadora': '10d8',
      'Muro de fuego': '10d8',
      'Bola de fuego': '14d6',
      // Sin texto que sumar de forma segura.
      'Relámpago en cadena': null,
      'Glifo custodio': null,
      Geas: null,
      'Imponer maldición': null,
    });
  });

  test('nunca se escala por debajo del nivel del conjuro', () => {
    for (const s of saveSpells) {
      const r = scaleSpellDamage({
        damage: s.damage!,
        level: s.level,
        slotLevel: s.level,
        characterLevel: 1,
        scaling: s.scaling,
      });
      expect(r, s.nameEs).toEqual({ formula: s.damage!.replace(/\s/g, ''), scaled: false });
    }
  });
});

const all = monsters.flatMap((m) =>
  KINDS.flatMap((kind) =>
    ((m[kind] ?? []) as Action[]).map((a) => ({
      who: `${m.nameEs}: ${a.name}`,
      kind,
      text: flat(a.text),
      parsed: parseSaveAction(a.text),
    })),
  ),
);
const parsed = all.filter((a) => a.parsed !== null);
const find = (who: string) => all.find((a) => a.who.startsWith(who))!.parsed;

describe('acciones de monstruo', () => {
  test('cuántas se entienden', () => {
    const count = (k: string) => parsed.filter((a) => a.kind === k).length;
    expect({
      total: parsed.length,
      actions: count('actions'),
    }).toEqual({ total: 116, actions: 89 });
  });

  test('CD, dados y Mitad coinciden con el texto, leído aparte', () => {
    for (const { who, text, parsed: p } of parsed) {
      expect(Number(/salvación de \p{L}+: CD (\d+)/u.exec(text)![1]), who).toBe(p!.dc);
      const dice = /Fallo: \d+ \(([^)]*)\)/.exec(text)![1]!.replace(/\s/g, '');
      expect(p!.formula, who).toBe(dice);
      expect(p!.onSave, who).toBe(/Éxito: (solo )?la mitad/.test(text) ? 'half' : 'none');
    }
  });

  test('casos con trampa', () => {
    // Solo el primer daño del texto (§6.12).
    expect(find('Balor: Últimos estertores')).toMatchObject({
      formula: '9d6',
      damageType: 'fuego',
    });
    expect(find('Salamandra: Constreñir')).toMatchObject({ formula: '2d6+4' });
    // "Fallo o éxito: …" no cambia la propuesta.
    expect(find('Súcubo: Beso debilitador')).toMatchObject({ onSave: 'half' });
    expect(find('Diablo de las cadenas: Conjurar')).toMatchObject({ onSave: 'none' });
    expect(find('Elemental de agua: Anegar')).toMatchObject({ formula: '4d8+4', onSave: 'half' });
  });

  test.each([
    'Behir: Engullir',
    'Gusano púrpura: Engullir',
    'Remorhaz: Engullir',
    'Tarasca: Engullir',
    'Djinn: Crear torbellino',
    'Esfinge del valor: Rugido',
    'Semidragón: Aliento de dragón',
    'Solar: Arco asesino',
    'Saga de los mares: Mirada mortal',
    'Ghast: Garra',
    'Perro del inframundo: Mordisco',
  ])('null porque no es un daño tras la salvación: %s', (who) => {
    expect(find(who)).toBeNull();
  });
});
