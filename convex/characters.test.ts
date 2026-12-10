import { describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { setupTest } from './test.setup';

const abilities = { str: 16, dex: 14, con: 15, int: 8, wis: 12, cha: 10 };

async function draft() {
  const { t, makeUser } = setupTest();
  const ana = await makeUser('Ana');
  const characterId = await ana.as.mutation(api.characters.create, { name: '  Thorek  ' });
  return { t, makeUser, ana, characterId };
}

async function store(t: ReturnType<typeof setupTest>['t'], bytes: number, type: string) {
  return (await t.run((ctx) =>
    ctx.storage.store(new Blob([new Uint8Array(bytes)], { type })),
  )) as Id<'_storage'>;
}

describe('creación y pasos del editor', () => {
  test('se crea como borrador y recorre los 8 pasos hasta terminar', async () => {
    const { t, ana, characterId } = await draft();
    const srdSpell = await t.run((ctx) =>
      ctx.db.insert('spellsSrd', {
        nameEs: 'Bola de fuego',
        level: 3,
        school: 'Evocación',
        time: '1 acción',
        range: '45 m',
        components: 'V, S, M',
        duration: 'Instantánea',
        concentration: false,
        description: 'Explosión.',
      }),
    );
    const own = await ana.as.mutation(api.spells.createCustom, {
      name: 'Chispa',
      level: 0,
      school: 'Evocación',
      time: '1 acción',
      range: '9 m',
      components: 'V',
      duration: 'Instantánea',
      concentration: false,
      resolution: 'none',
      description: 'Una chispa.',
    });

    let c = await ana.as.query(api.characters.get, { characterId });
    expect(c).toMatchObject({
      name: 'Thorek',
      status: 'draft',
      editorStep: 1,
      level: 1,
      hp: 1,
      hpMax: 1,
      hpTemp: 0,
      deathSaves: { successes: 0, failures: 0 },
    });

    const save = (data: Record<string, unknown>) =>
      ana.as.mutation(api.characters.saveStep, { characterId, data: data as never });

    await save({
      step: 1,
      name: 'Thorek Martillo Gris',
      species: 'Enano',
      classes: [
        { name: 'Guerrero', level: 3 },
        { name: 'Clérigo', level: 2 },
      ],
    });
    await save({ step: 2, abilities });
    await save({ step: 3, hpMax: 44, ac: 18, speed: 7.5, initMod: 2 });
    await save({
      step: 4,
      saveProfs: ['str', 'con'],
      skillProfs: { atletismo: 2, percepcion: 1, sigilo: 0 },
    });
    await save({
      step: 5,
      attacks: [
        {
          name: 'Hacha',
          bonus: 6,
          damage: '1d12 + 3',
          damageType: 'cortante',
          note: 'Ataque extra',
        },
        { name: 'Daga', bonus: 5, damage: '1d4+3', damageType: 'perforante' },
      ],
    });
    await save({
      step: 6,
      spellAbility: 'wis',
      slots: { '1': 4, '2': 2, '3': 0 },
      spells: [
        { source: 'srd', id: srdSpell, prepared: true },
        { source: 'custom', id: own, prepared: false },
        { source: 'srd', id: srdSpell, prepared: false },
      ],
    });
    await save({ step: 7, features: 'Estilo de combate.' });
    await save({ step: 8, hitDice: { d10: 3, d8: 2, d12: 0 } });

    c = await ana.as.query(api.characters.get, { characterId });
    expect(c).toMatchObject({
      name: 'Thorek Martillo Gris',
      species: 'Enano',
      level: 5,
      abilities,
      saveProfs: ['str', 'con'],
      skillProfs: { atletismo: 2, percepcion: 1 },
      hpMax: 44,
      hp: 44,
      ac: 18,
      speed: 7.5,
      initMod: 2,
      spellAbility: 'wis',
      slots: { '1': { total: 4, used: 0 }, '2': { total: 2, used: 0 } },
      features: 'Estilo de combate.',
      hitDice: { d10: { total: 3, used: 0 }, d8: { total: 2, used: 0 } },
      status: 'draft',
      editorStep: 8,
    });
    expect(c?.attacks.map((a) => a.damage)).toEqual(['1d12+3', '1d4+3']);
    expect(c?.attacks[0]?.note).toBe('Ataque extra');
    expect(c?.spells.map((s) => [s.nameEs, s.prepared, s.source])).toEqual([
      ['Chispa', false, 'custom'],
      ['Bola de fuego', true, 'srd'],
    ]);

    await ana.as.mutation(api.characters.complete, { characterId });
    expect((await ana.as.query(api.characters.get, { characterId }))?.status).toBe('complete');
    const mine = await ana.as.query(api.characters.listMine, {});
    expect(mine).toMatchObject([{ name: 'Thorek Martillo Gris', status: 'complete', level: 5 }]);
  });

  test('guardar un paso no borra los demás ni baja el paso de retoma', async () => {
    const { ana, characterId } = await draft();
    await ana.as.mutation(api.characters.saveStep, {
      characterId,
      data: { step: 3, hpMax: 20, ac: 12, speed: 9, initMod: 1 },
    });
    await ana.as.mutation(api.characters.saveStep, {
      characterId,
      data: { step: 2, abilities },
    });
    const c = await ana.as.query(api.characters.get, { characterId });
    expect(c).toMatchObject({ hpMax: 20, abilities, editorStep: 4 });
  });

  test('terminado: subir los PV máximos no cura; bajarlos recorta los PV actuales', async () => {
    const { t, ana, characterId } = await draft();
    await ana.as.mutation(api.characters.saveStep, {
      characterId,
      data: { step: 1, name: 'A', classes: [{ name: 'Mago', level: 1 }] },
    });
    await ana.as.mutation(api.characters.saveStep, {
      characterId,
      data: { step: 3, hpMax: 30, ac: 12, speed: 9, initMod: 0 },
    });
    await ana.as.mutation(api.characters.complete, { characterId });
    await t.run((ctx) => ctx.db.patch('characters', characterId, { hp: 10 }));
    await ana.as.mutation(api.characters.saveStep, {
      characterId,
      data: { step: 3, hpMax: 40, ac: 12, speed: 9, initMod: 0 },
    });
    expect((await ana.as.query(api.characters.get, { characterId }))?.hp).toBe(10);
    await ana.as.mutation(api.characters.saveStep, {
      characterId,
      data: { step: 3, hpMax: 5, ac: 12, speed: 9, initMod: 0 },
    });
    expect((await ana.as.query(api.characters.get, { characterId }))?.hp).toBe(5);
  });

  test('los espacios usados se conservan al editar los totales', async () => {
    const { t, ana, characterId } = await draft();
    await ana.as.mutation(api.characters.saveStep, {
      characterId,
      data: { step: 6, slots: { '1': 3 }, spells: [] },
    });
    await t.run((ctx) =>
      ctx.db.patch('characters', characterId, { slots: { '1': { total: 3, used: 2 } } }),
    );
    await ana.as.mutation(api.characters.saveStep, {
      characterId,
      data: { step: 6, slots: { '1': 1 }, spells: [] },
    });
    expect((await ana.as.query(api.characters.get, { characterId }))?.slots).toEqual({
      '1': { total: 1, used: 1 },
    });
  });
});

describe('validaciones', () => {
  const step = (characterId: Id<'characters'>, data: Record<string, unknown>) => ({
    characterId,
    data: data as never,
  });

  test('nombre: 1 a 40 letras', async () => {
    const { ana } = await draft();
    await expect(ana.as.mutation(api.characters.create, { name: '   ' })).rejects.toThrow('nombre');
    await expect(ana.as.mutation(api.characters.create, { name: 'x'.repeat(41) })).rejects.toThrow(
      '40',
    );
    await ana.as.mutation(api.characters.create, { name: 'x'.repeat(40) });
  });

  test('nivel total de 1 a 20 entre todas las clases', async () => {
    const { ana, characterId } = await draft();
    const ok = (classes: { name: string; level: number }[]) =>
      ana.as.mutation(api.characters.saveStep, step(characterId, { step: 1, name: 'A', classes }));
    await ok([{ name: 'Mago', level: 20 }]);
    await expect(
      ok([
        { name: 'Mago', level: 15 },
        { name: 'Guerrero', level: 6 },
      ]),
    ).rejects.toThrow('20');
    await expect(ok([{ name: 'Mago', level: 0 }])).rejects.toThrow('nivel');
    await expect(ok([{ name: 'Mago', level: 1.5 }])).rejects.toThrow('nivel');
    await expect(ok([])).rejects.toThrow('clase');
    await expect(ok([{ name: ' ', level: 1 }])).rejects.toThrow('clase');
  });

  test('características 1 a 30', async () => {
    const { ana, characterId } = await draft();
    const set = (over: Partial<typeof abilities>) =>
      ana.as.mutation(
        api.characters.saveStep,
        step(characterId, { step: 2, abilities: { ...abilities, ...over } }),
      );
    await set({ str: 30, dex: 1 });
    await expect(set({ str: 31 })).rejects.toThrow('característica');
    await expect(set({ dex: 0 })).rejects.toThrow('característica');
  });

  test('PV máximos 1 a 999, CA 1 a 30 y velocidad', async () => {
    const { ana, characterId } = await draft();
    const base = { step: 3, hpMax: 10, ac: 10, speed: 9, initMod: 0 };
    const set = (over: Record<string, number>) =>
      ana.as.mutation(api.characters.saveStep, step(characterId, { ...base, ...over }));
    await set({ hpMax: 999, ac: 30, speed: 0 });
    await expect(set({ hpMax: 0 })).rejects.toThrow('PV');
    await expect(set({ hpMax: 1000 })).rejects.toThrow('PV');
    await expect(set({ ac: 0 })).rejects.toThrow('CA');
    await expect(set({ ac: 31 })).rejects.toThrow('CA');
    await expect(set({ speed: -1 })).rejects.toThrow('velocidad');
    await expect(set({ speed: 9.3 })).rejects.toThrow('velocidad');
    await expect(set({ initMod: 99 })).rejects.toThrow('iniciativa');
  });

  test('competencias solo de salvaciones y habilidades conocidas', async () => {
    const { ana, characterId } = await draft();
    const set = (saveProfs: string[], skillProfs: Record<string, number>) =>
      ana.as.mutation(
        api.characters.saveStep,
        step(characterId, { step: 4, saveProfs, skillProfs }),
      );
    await set(['dex'], { sigilo: 2 });
    await expect(set(['luck'], {})).rejects.toThrow('Salvación');
    await expect(set([], { magia: 1 })).rejects.toThrow('Habilidad');
    await expect(set([], { sigilo: 3 })).rejects.toThrow('grado');
  });

  test('ataques: dados de daño válidos y campos obligatorios', async () => {
    const { ana, characterId } = await draft();
    const atk = (over: Record<string, unknown>) =>
      ana.as.mutation(
        api.characters.saveStep,
        step(characterId, {
          step: 5,
          attacks: [{ name: 'Espada', bonus: 5, damage: '1d8+3', damageType: 'cortante', ...over }],
        }),
      );
    await atk({ damage: '2d6' });
    await atk({ damage: '1d8+2d6+4' });
    await atk({ damage: '1D10 - 1' });
    for (const bad of ['d8', '1d', 'ocho', '1d8+', '0d6', '1d1', '', '2d6+']) {
      await expect(atk({ damage: bad })).rejects.toThrow('daño');
    }
    await expect(atk({ name: ' ' })).rejects.toThrow('nombre');
    await expect(atk({ damageType: '' })).rejects.toThrow('tipo de daño');
    await expect(atk({ bonus: 99 })).rejects.toThrow('bono');
  });

  test('conjuros: espacios 0 a 9 por nivel 1 a 9 y característica válida', async () => {
    const { ana, characterId } = await draft();
    const set = (data: Record<string, unknown>) =>
      ana.as.mutation(
        api.characters.saveStep,
        step(characterId, { step: 6, spells: [], slots: {}, ...data }),
      );
    await set({ slots: { '1': 9, '9': 0 }, spellAbility: 'int' });
    await expect(set({ slots: { '1': 10 } })).rejects.toThrow('espacios');
    await expect(set({ slots: { '0': 1 } })).rejects.toThrow('nivel 1 al 9');
    await expect(set({ slots: { '10': 1 } })).rejects.toThrow('nivel 1 al 9');
    await expect(set({ spellAbility: 'luck' })).rejects.toThrow('lanzamiento');
    await expect(set({ spells: [{ source: 'srd', id: 'nope', prepared: true }] })).rejects.toThrow(
      'catálogo',
    );
  });

  test('dados de golpe: solo d6 a d12', async () => {
    const { ana, characterId } = await draft();
    const set = (hitDice: Record<string, number>) =>
      ana.as.mutation(api.characters.saveStep, step(characterId, { step: 8, hitDice }));
    await set({ d12: 20 });
    await expect(set({ d20: 1 })).rejects.toThrow('Dado');
    await expect(set({ d8: 21 })).rejects.toThrow('dados de golpe');
  });

  test('un conjuro propio ajeno no se puede añadir', async () => {
    const { makeUser, ana, characterId } = await draft();
    const beto = await makeUser('Beto');
    const betoSpell = await beto.as.mutation(api.spells.createCustom, {
      name: 'Secreto',
      level: 1,
      school: 'Evocación',
      time: '1 acción',
      range: '9 m',
      components: 'V',
      duration: 'Instantánea',
      concentration: false,
      resolution: 'none',
      description: 'x',
    });
    await expect(
      ana.as.mutation(
        api.characters.saveStep,
        step(characterId, {
          step: 6,
          slots: {},
          spells: [{ source: 'custom', id: betoSpell, prepared: true }],
        }),
      ),
    ).rejects.toThrow('Conjuro propio');
  });

  test('terminar exige al menos una clase', async () => {
    const { ana, characterId } = await draft();
    await expect(ana.as.mutation(api.characters.complete, { characterId })).rejects.toThrow(
      'clase',
    );
  });
});

describe('permisos: solo el dueño', () => {
  test('otro usuario no puede leer, editar, terminar, tokenizar ni borrar', async () => {
    const { t, makeUser, ana, characterId } = await draft();
    const beto = await makeUser('Beto');
    expect(await beto.as.query(api.characters.get, { characterId })).toBeNull();
    expect(await beto.as.query(api.characters.listMine, {})).toEqual([]);
    const denied = 'no es tuyo';
    await expect(
      beto.as.mutation(api.characters.saveStep, {
        characterId,
        data: { step: 7, features: 'x' },
      }),
    ).rejects.toThrow(denied);
    await expect(beto.as.mutation(api.characters.complete, { characterId })).rejects.toThrow(
      denied,
    );
    await expect(
      beto.as.mutation(api.characters.setToken, {
        characterId,
        token: { kind: 'pool', key: 'mage', color: 'azul' },
      }),
    ).rejects.toThrow(denied);
    await expect(beto.as.mutation(api.characters.remove, { characterId })).rejects.toThrow(denied);
    expect(await t.run((ctx) => ctx.db.get('characters', characterId))).not.toBeNull();
    // Sin sesión nada funciona.
    await expect(t.query(api.characters.get, { characterId })).rejects.toThrow('sesión');
    // El dueño sigue viéndolo.
    expect(await ana.as.query(api.characters.get, { characterId })).not.toBeNull();
  });
});

describe('tokens', () => {
  test('un jugador solo elige héroes y colores válidos', async () => {
    const { ana, characterId } = await draft();
    await ana.as.mutation(api.characters.setToken, {
      characterId,
      token: { kind: 'pool', key: 'paladin', color: 'ambar' },
    });
    expect((await ana.as.query(api.characters.get, { characterId }))?.token).toEqual({
      kind: 'pool',
      key: 'paladin',
      color: 'ambar',
    });
    for (const key of ['goblin', 'dragon', 'beast', 'nada']) {
      await expect(
        ana.as.mutation(api.characters.setToken, {
          characterId,
          token: { kind: 'pool', key, color: 'azul' },
        }),
      ).rejects.toThrow('héroe');
    }
    await expect(
      ana.as.mutation(api.characters.setToken, {
        characterId,
        token: { kind: 'pool', key: 'mage', color: 'fucsia' },
      }),
    ).rejects.toThrow('Color');
  });

  test('rechaza más de 5 MB y lo que no es imagen; acepta 5 MB', async () => {
    const { t, ana, characterId } = await draft();
    const big = await store(t, 5 * 1024 * 1024 + 1, 'image/webp');
    await expect(
      ana.as.mutation(api.characters.setToken, {
        characterId,
        token: { kind: 'upload', storageId: big },
      }),
    ).rejects.toThrow('más de 5 MB');
    const text = await store(t, 10, 'text/plain');
    await expect(
      ana.as.mutation(api.characters.setToken, {
        characterId,
        token: { kind: 'upload', storageId: text },
      }),
    ).rejects.toThrow('imagen');
    const ok = await store(t, 5 * 1024 * 1024, 'image/webp');
    await ana.as.mutation(api.characters.setToken, {
      characterId,
      token: { kind: 'upload', storageId: ok },
    });
    const token = (await ana.as.query(api.characters.get, { characterId }))?.token;
    expect(token?.kind).toBe('upload');
    expect(token?.kind === 'upload' && token.url).toBeTruthy();
  });

  test('cambiar el token borra el archivo anterior', async () => {
    const { t, ana, characterId } = await draft();
    const first = await store(t, 100, 'image/webp');
    const second = await store(t, 100, 'image/jpeg');
    await ana.as.mutation(api.characters.setToken, {
      characterId,
      token: { kind: 'upload', storageId: first },
    });
    await ana.as.mutation(api.characters.setToken, {
      characterId,
      token: { kind: 'upload', storageId: second },
    });
    expect(await t.run((ctx) => ctx.db.system.get('_storage', first))).toBeNull();
    expect(await t.run((ctx) => ctx.db.system.get('_storage', second))).not.toBeNull();
    // Pasar a un retrato de galería borra también el archivo subido.
    await ana.as.mutation(api.characters.setToken, {
      characterId,
      token: { kind: 'pool', key: 'mage', color: 'verde' },
    });
    expect(await t.run((ctx) => ctx.db.system.get('_storage', second))).toBeNull();
  });

  test('volver a elegir el mismo archivo no lo borra', async () => {
    const { t, ana, characterId } = await draft();
    const file = await store(t, 100, 'image/webp');
    const token = { kind: 'upload' as const, storageId: file };
    await ana.as.mutation(api.characters.setToken, { characterId, token });
    await ana.as.mutation(api.characters.setToken, { characterId, token });
    expect(await t.run((ctx) => ctx.db.system.get('_storage', file))).not.toBeNull();
  });

  test('generateUploadUrl exige sesión', async () => {
    const { t, ana } = await draft();
    await expect(t.mutation(api.characters.generateUploadUrl, {})).rejects.toThrow('sesión');
    expect(await ana.as.mutation(api.characters.generateUploadUrl, {})).toMatch(/^https?:/);
  });
});

describe('borrado', () => {
  test('borra ataques, conjuros, vínculos a campañas, combatientes y el archivo del token', async () => {
    const { t, makeUser, ana, characterId } = await draft();
    const master = await makeUser('Master');
    const campaignId = await master.as.mutation(api.campaigns.create, { name: 'Mesa' });
    await master.as.mutation(api.campaigns.addPlayer, { campaignId, userId: ana.userId });
    await ana.as.mutation(api.characters.saveStep, {
      characterId,
      data: { step: 1, name: 'Thorek', classes: [{ name: 'Guerrero', level: 1 }] },
    });
    await ana.as.mutation(api.characters.complete, { characterId });
    await ana.as.mutation(api.campaigns.linkCharacter, { campaignId, characterId });
    const encounterId = await master.as.mutation(api.encounters.create, {
      campaignId,
      name: 'Combate',
    });
    await master.as.mutation(api.encounters.addCombatant, {
      encounterId,
      kind: 'pc',
      characterId,
      initiative: 12,
    });
    const file = await store(t, 100, 'image/webp');
    await ana.as.mutation(api.characters.setToken, {
      characterId,
      token: { kind: 'upload', storageId: file },
    });
    await ana.as.mutation(api.characters.saveStep, {
      characterId,
      data: {
        step: 5,
        attacks: [{ name: 'Hacha', bonus: 5, damage: '1d8', damageType: 'cortante' }],
      },
    });
    const own = await ana.as.mutation(api.spells.createCustom, {
      name: 'Chispa',
      level: 0,
      school: 'Evocación',
      time: '1 acción',
      range: '9 m',
      components: 'V',
      duration: 'Instantánea',
      concentration: false,
      resolution: 'none',
      description: 'x',
    });
    await ana.as.mutation(api.characters.saveStep, {
      characterId,
      data: { step: 6, slots: {}, spells: [{ source: 'custom', id: own, prepared: true }] },
    });
    // Otro personaje de Ana no se toca.
    const other = await ana.as.mutation(api.characters.create, { name: 'Otro' });

    await ana.as.mutation(api.characters.remove, { characterId });

    const left = await t.run(async (ctx) => ({
      character: await ctx.db.get('characters', characterId),
      attacks: await ctx.db.query('characterAttacks').collect(),
      spells: await ctx.db.query('characterSpells').collect(),
      links: await ctx.db.query('campaignCharacters').collect(),
      combatants: await ctx.db.query('combatants').collect(),
      file: await ctx.db.system.get('_storage', file),
      customSpell: await ctx.db.get('spellsCustom', own),
      other: await ctx.db.get('characters', other),
    }));
    expect(left.character).toBeNull();
    expect(left.attacks).toHaveLength(0);
    expect(left.spells).toHaveLength(0);
    expect(left.links).toHaveLength(0);
    expect(left.combatants).toHaveLength(0);
    expect(left.file).toBeNull();
    // El conjuro propio sigue siendo suyo; el otro personaje no cambia.
    expect(left.customSpell).not.toBeNull();
    expect(left.other).not.toBeNull();
  });
});

describe('lectura robusta', () => {
  test('un id mal escrito o de otra tabla devuelve null, no un error', async () => {
    const { ana } = await draft();
    expect(await ana.as.query(api.characters.get, { characterId: 'no-es-un-id' })).toBeNull();
    expect(await ana.as.query(api.characters.get, { characterId: '' })).toBeNull();
  });
});
