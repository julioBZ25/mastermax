import { describe, expect, test } from 'vitest';
import {
  buildCounters,
  counterMismatches,
  counterName,
  missingSuggestions,
  needsClassLabel,
  rechargeCounters,
  suggestedCounters,
  usedAfter,
  type Counter,
  type CounterCharacter,
} from './counters';

const abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 18 };
const of = (name: string, level: number, species?: string): CounterCharacter => ({
  classes: [{ name, level }],
  species,
  abilities,
});
const find = (c: CounterCharacter, key: string) => suggestedCounters(c).find((s) => s.key === key);

/** [clave, clase, [nivel, usos]…]: cada umbral de la tabla. El nivel anterior da el valor previo. */
const CLASS_ROWS: [string, string, string, [number, number][]][] = [
  [
    'rage',
    'Bárbaro',
    'shortOne',
    [
      [1, 2],
      [3, 3],
      [6, 4],
      [12, 5],
      [17, 6],
    ],
  ],
  ['persistent-rage', 'Bárbaro', 'long', [[15, 1]]],
  ['magical-cunning', 'Brujo', 'long', [[2, 1]]],
  ['contact-patron', 'Brujo', 'long', [[9, 1]]],
  ['mystic-arcanum-6', 'Brujo', 'long', [[11, 1]]],
  ['mystic-arcanum-7', 'Brujo', 'long', [[13, 1]]],
  ['mystic-arcanum-8', 'Brujo', 'long', [[15, 1]]],
  ['mystic-arcanum-9', 'Brujo', 'long', [[17, 1]]],
  [
    'channel-divinity-cleric',
    'Clérigo',
    'shortOne',
    [
      [2, 2],
      [6, 3],
      [18, 4],
    ],
  ],
  ['divine-intervention', 'Clérigo', 'long', [[10, 1]]],
  [
    'wild-shape',
    'Druida',
    'shortOne',
    [
      [2, 2],
      [6, 3],
      [17, 4],
    ],
  ],
  [
    'favored-enemy',
    'Explorador',
    'long',
    [
      [1, 2],
      [5, 3],
      [9, 4],
      [13, 5],
      [17, 6],
    ],
  ],
  ['tireless', 'Explorador', 'long', [[10, 3]]],
  ['natures-veil', 'Explorador', 'long', [[14, 3]]],
  [
    'second-wind',
    'Guerrero',
    'shortOne',
    [
      [1, 2],
      [4, 3],
      [10, 4],
    ],
  ],
  [
    'action-surge',
    'Guerrero',
    'short',
    [
      [2, 1],
      [17, 2],
    ],
  ],
  [
    'indomitable',
    'Guerrero',
    'long',
    [
      [9, 1],
      [13, 2],
      [17, 3],
    ],
  ],
  ['innate-sorcery', 'Hechicero', 'long', [[1, 2]]],
  [
    'sorcery-points',
    'Hechicero',
    'long',
    [
      [2, 2],
      [3, 3],
      [20, 20],
    ],
  ],
  ['sorcerous-restoration', 'Hechicero', 'long', [[5, 1]]],
  ['arcane-recovery', 'Mago', 'long', [[1, 1]]],
  [
    'focus-points',
    'Monje',
    'short',
    [
      [2, 2],
      [3, 3],
      [20, 20],
    ],
  ],
  ['uncanny-metabolism', 'Monje', 'long', [[2, 1]]],
  [
    'lay-on-hands',
    'Paladín',
    'long',
    [
      [1, 5],
      [2, 10],
      [20, 100],
    ],
  ],
  ['paladins-smite', 'Paladín', 'long', [[2, 1]]],
  [
    'channel-divinity-paladin',
    'Paladín',
    'shortOne',
    [
      [3, 2],
      [11, 3],
    ],
  ],
  ['faithful-steed', 'Paladín', 'long', [[5, 1]]],
  ['stroke-of-luck', 'Pícaro', 'short', [[20, 1]]],
];

describe('tabla de sugeridos (§6.14)', () => {
  test.each(CLASS_ROWS)('%s en cada umbral y en el nivel anterior', (key, cls, recharge, steps) => {
    let before = 0;
    for (const [level, uses] of steps) {
      if (level > 1) {
        const previous = find(of(cls, level - 1), key)?.total ?? 0;
        // Los que valen "tantos como el nivel" crecen entre umbrales.
        const grows = ['sorcery-points', 'focus-points', 'lay-on-hands'].includes(key);
        if (!grows) expect(previous, `${key}@${level - 1}`).toBe(before);
        else expect(previous, `${key}@${level - 1}`).toBeLessThan(uses);
      }
      expect(find(of(cls, level), key), `${key}@${level}`).toMatchObject({ total: uses, recharge });
      before = uses;
    }
  });

  test('inspiración bárdica: Carisma (mínimo 1) y desde el 5 se recarga en el corto', () => {
    expect(find(of('Bardo', 4), 'bardic-inspiration')).toMatchObject({
      total: 4,
      recharge: 'long',
    });
    expect(find(of('Bardo', 5), 'bardic-inspiration')).toMatchObject({
      total: 4,
      recharge: 'short',
    });
    const dull = { ...of('Bardo', 1), abilities: { ...abilities, cha: 6 } };
    expect(find(dull, 'bardic-inspiration')?.total).toBe(1);
    const blind = { ...of('Explorador', 10), abilities: { ...abilities, wis: 6 } };
    expect(find(blind, 'tireless')?.total).toBe(1);
  });

  test('especies: bonificador por competencia del nivel total y rasgos desde el 5', () => {
    for (const [key, species] of [
      ['breath-weapon', 'Dracónido'],
      ['stonecunning', 'enano'],
      ['giant-ancestry', 'Goliath'],
      ['adrenaline-rush', 'ORCO'],
    ] as const) {
      for (const [level, pb] of [
        [1, 2],
        [4, 2],
        [5, 3],
        [9, 4],
        [13, 5],
        [17, 6],
      ] as const) {
        expect(find(of('Mago', level, species), key)?.total, `${key}@${level}`).toBe(pb);
      }
    }
    for (const [key, species] of [
      ['draconic-flight', 'Dragonborn'],
      ['large-form', 'Goliat'],
    ] as const) {
      expect(find(of('Mago', 4, species), key)).toBeUndefined();
      expect(find(of('Mago', 5, species), key)?.total).toBe(1);
    }
    expect(find(of('Mago', 1, 'Orc'), 'relentless-endurance')).toMatchObject({ total: 1 });
    expect(find(of('Mago', 1, 'Orco'), 'adrenaline-rush')?.recharge).toBe('short');
    // Elfo, gnomo, tiefling y humano no tienen; tampoco una clase inventada.
    for (const species of ['Elfo', 'Gnomo', 'Tiefling', 'Humano']) {
      expect(suggestedCounters(of('Artífice', 5, species))).toEqual([]);
    }
  });

  test('clases sin acentos ni mayúsculas, y multiclase por nivel de cada una', () => {
    expect(find(of('  barbaro ', 3), 'rage')?.total).toBe(3);
    expect(find(of('Warlock', 2), 'magical-cunning')).toBeDefined();
    const multi: CounterCharacter = {
      classes: [
        { name: 'Clerigo', level: 2 },
        { name: 'PALADÍN', level: 3 },
      ],
      species: 'Orco',
      abilities,
    };
    expect(find(multi, 'channel-divinity-cleric')?.total).toBe(2);
    expect(find(multi, 'channel-divinity-paladin')?.total).toBe(2);
    expect(find(multi, 'lay-on-hands')?.total).toBe(15);
    // Nivel total 5: competencia +3.
    expect(find(multi, 'adrenaline-rush')?.total).toBe(3);
    expect(needsClassLabel('channel-divinity-paladin', multi.classes)).toBe(true);
    expect(needsClassLabel('channel-divinity-paladin', [{ name: 'Paladín', level: 3 }])).toBe(
      false,
    );
    const channel = { name: 'Canalizar divinidad', key: 'channel-divinity-paladin' };
    expect(counterName(channel, 'es', true)).toBe('Canalizar divinidad (paladín)');
    expect(counterName(channel, 'en', true)).toBe('Channel Divinity (Paladin)');
    expect(counterName(channel, 'en')).toBe('Channel Divinity');
    expect(counterName({ name: 'Poción' }, 'en')).toBe('Poción');
  });
});

const counter = (over: Partial<Counter> = {}): Counter => ({
  id: 'a',
  name: 'Furia',
  key: 'rage',
  total: 3,
  used: 2,
  recharge: 'shortOne',
  ...over,
});

describe('gastar, recargar y avisar', () => {
  test('no se gasta más de lo que queda ni se devuelve de más', () => {
    expect(usedAfter(counter(), 1)).toBe(3);
    expect(usedAfter(counter(), -2)).toBe(0);
    for (const delta of [2, -3, 0, 0.5, Number.NaN]) expect(usedAfter(counter(), delta)).toBeNull();
  });

  test('recarga por modo', () => {
    const list = (['shortOne', 'short', 'long', 'manual'] as const).map((recharge) =>
      counter({ id: recharge, recharge }),
    );
    expect(rechargeCounters(list, 'short').map((c) => c.used)).toEqual([1, 0, 2, 2]);
    expect(rechargeCounters(list, 'long').map((c) => c.used)).toEqual([0, 0, 0, 2]);
    expect(rechargeCounters([counter({ used: 0 })], 'short')[0]!.used).toBe(0);
  });

  test('aviso de nivel y sugeridos que faltan', () => {
    const c = of('Bárbaro', 6);
    expect(counterMismatches(c, [counter()])).toMatchObject([{ total: 4, recharge: 'shortOne' }]);
    expect(counterMismatches(c, [counter({ total: 4 })])).toEqual([]);
    expect(counterMismatches(c, [counter({ key: undefined })])).toEqual([]);
    // Ya no le toca (otra clase): no se dice nada.
    expect(counterMismatches(of('Mago', 6), [counter()])).toEqual([]);
    expect(missingSuggestions(c, [counter()])).toEqual([]);
    expect(missingSuggestions(c, []).map((s) => s.key)).toEqual(['rage']);
  });
});

describe('guardar la lista', () => {
  let n = 0;
  const newId = () => `n${++n}`;
  const build = (input: Parameters<typeof buildCounters>[0], current: Counter[] = []) => {
    const r = buildCounters(input, current, newId);
    if (!r.ok) throw new Error(r.error);
    return r.counters;
  };
  const item = { name: 'Varita', total: 7, recharge: 'manual' as const };

  test('ids estables, gastados conservados y sin pasar del total', () => {
    const [same] = build(
      [{ id: 'a', name: 'Furia', key: 'rage', total: 1, recharge: 'long' }],
      [counter()],
    );
    expect(same).toMatchObject({ id: 'a', key: 'rage', used: 1, total: 1, recharge: 'long' });
    const two = build([
      { ...item, id: 'x' },
      { ...item, id: 'x' },
    ]);
    expect(two[0]!.id).not.toBe(two[1]!.id);
    expect(two.map((c) => c.used)).toEqual([0, 0]);
  });

  test('renombrar un sugerido lo vuelve propio; el nombre en inglés no', () => {
    const base = { id: 'a', key: 'rage', total: 3, recharge: 'shortOne' as const };
    const [mine] = build([{ ...base, name: 'Mi furia' }], [counter()]);
    expect(mine).toMatchObject({ name: 'Mi furia', used: 2 });
    expect(mine).not.toHaveProperty('key');
    expect(build([{ ...base, name: 'Rage' }], [counter()])[0]).toMatchObject({
      key: 'rage',
      name: 'Furia',
    });
    expect(build([{ ...item, key: 'inventada' }])[0]).not.toHaveProperty('key');
  });

  test('límites', () => {
    const bad = [
      [{ ...item, name: ' ' }],
      [{ ...item, name: 'x'.repeat(41) }],
      [{ ...item, total: 0 }],
      [{ ...item, total: 201 }],
      [{ ...item, total: 1.5 }],
      Array.from({ length: 21 }, () => item),
      [
        { name: 'Furia', key: 'rage', total: 1, recharge: 'long' as const },
        { name: 'Rage', key: 'rage', total: 1, recharge: 'long' as const },
      ],
    ];
    for (const input of bad) expect(buildCounters(input, [], newId).ok).toBe(false);
    expect(build(Array.from({ length: 20 }, () => ({ ...item, total: 200 })))).toHaveLength(20);
    expect(build([{ ...item, name: 'x'.repeat(40), total: 1 }])).toHaveLength(1);
  });
});
