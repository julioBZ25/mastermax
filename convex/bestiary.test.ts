import { describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { parseMonsterInput } from './lib/monster';
import { defaultMonsterToken } from './rules/monsterToken';
import srdMonsters from '../data/srd/monsters.json';
import { seedSrdMonsters, setupTest, srdMonsterId } from './test.setup';

async function world() {
  const w = setupTest();
  await seedSrdMonsters(w.t);
  const ana = await w.makeUser('Ana');
  const beto = await w.makeUser('Beto');
  return { ...w, ana, beto };
}

const base = { name: 'Gárgola menor', ac: 14, hp: 30 };

describe('bestiario propio (T07)', () => {
  test('crea, edita, duplica y borra un monstruo propio', async () => {
    const { ana } = await world();
    const id = await ana.as.mutation(api.monsters.create, {
      ...base,
      type: 'Monstruosidad',
      cr: '1/2',
      hpFormula: '4d8+8',
      abilities: { str: 15, dex: 12, con: 14, int: 6, wis: 11, cha: 7 },
      actions: [
        {
          name: 'Garras',
          description: 'Ataque cuerpo a cuerpo.',
          bonus: 4,
          damage: '1D6 + 2',
          damageType: 'cortante',
        },
      ],
    });
    const got = await ana.as.query(api.bestiary.get, { id });
    expect(got).toMatchObject({ name: 'Gárgola menor', cr: '1/2', hpFormula: '4d8+8' });
    // El dado se normaliza.
    expect(got?.actions[0]?.damage).toBe('1d6+2');

    await ana.as.mutation(api.monsters.update, {
      monsterId: id,
      ...base,
      name: 'Gárgola mayor',
      hp: 60,
      ac: 16,
    });
    expect(await ana.as.query(api.bestiary.get, { id })).toMatchObject({
      name: 'Gárgola mayor',
      hp: 60,
      ac: 16,
    });

    const copyId = await ana.as.mutation(api.monsters.duplicate, { monsterId: id });
    const copy = await ana.as.query(api.bestiary.get, { id: copyId });
    expect(copy?.name).toBe('Gárgola mayor (copia)');
    expect((await ana.as.query(api.bestiary.list, {})).total).toBe(2);

    await ana.as.mutation(api.monsters.remove, { monsterId: id });
    expect((await ana.as.query(api.bestiary.list, {})).items.map((m) => m.name)).toEqual([
      'Gárgola mayor (copia)',
    ]);
  });

  test('valida nombre, CA, PV, características y dados en el servidor', async () => {
    const { ana } = await world();
    const bad = async (patch: Record<string, unknown>, msg: RegExp) =>
      await expect(ana.as.mutation(api.monsters.create, { ...base, ...patch })).rejects.toThrow(
        msg,
      );
    await bad({ name: '   ' }, /nombre/);
    await bad({ name: 'x'.repeat(61) }, /60/);
    await bad({ ac: 0 }, /CA/);
    await bad({ ac: 31 }, /CA/);
    await bad({ ac: 10.5 }, /CA/);
    await bad({ hp: 0 }, /PV/);
    await bad({ hp: 1000 }, /PV/);
    await bad(
      { abilities: { str: 0, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } },
      /característica/,
    );
    await bad(
      { abilities: { str: 31, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } },
      /característica/,
    );
    await bad({ hpFormula: 'mucho' }, /PV/);
    await bad({ cr: '31' }, /VD/);
    await bad({ actions: [{ name: 'Golpe', description: '', damage: 'fuerte' }] }, /dados/);
    await bad({ actions: [{ name: '', description: '' }] }, /nombre/);
    // Los límites exactos sí valen.
    await ana.as.mutation(api.monsters.create, { name: 'x'.repeat(60), ac: 30, hp: 999 });
    await ana.as.mutation(api.monsters.create, { name: 'Mínimo', ac: 1, hp: 1 });
  });

  test('sin token elegido se usa el del tipo, en rojo; un token elegido se respeta', async () => {
    const { ana } = await world();
    const dragon = await ana.as.mutation(api.monsters.create, { ...base, type: 'Dragón' });
    expect((await ana.as.query(api.bestiary.get, { id: dragon }))?.token).toEqual({
      kind: 'pool',
      key: 'dragon',
      color: 'rojo',
    });
    const chosen = await ana.as.mutation(api.monsters.create, {
      ...base,
      token: { kind: 'pool', key: 'mage', color: 'azul' },
    });
    expect((await ana.as.query(api.bestiary.get, { id: chosen }))?.token).toEqual({
      kind: 'pool',
      key: 'mage',
      color: 'azul',
    });
    await expect(
      ana.as.mutation(api.monsters.create, {
        ...base,
        token: { kind: 'pool', key: 'zzz', color: 'rojo' },
      }),
    ).rejects.toThrow(/Retrato/);
    await expect(
      ana.as.mutation(api.monsters.create, {
        ...base,
        token: { kind: 'pool', key: 'ogre', color: 'neon' },
      }),
    ).rejects.toThrow(/Color/);
  });

  test('la función del token por defecto sigue el tipo y el nombre', () => {
    const key = (type: string, name = '') => defaultMonsterToken(type, name).key;
    expect(key('Dragón')).toBe('dragon');
    expect(key('Bestia', 'Oso pardo')).toBe('beast');
    expect(key('Bestia', 'Lobo')).toBe('wolf');
    expect(key('Bestia', 'Araña gigante')).toBe('spider');
    expect(key('Muerto viviente', 'Zombi')).toBe('skull');
    expect(key('Aberración')).toBe('beast');
    expect(key('Monstruosidad')).toBe('beast');
    expect(key('Gigante', 'Ogro')).toBe('ogre');
    expect(key('Humanoide', 'Bandido')).toBe('orc');
    expect(key('Humanoide (goblinoide)', 'Capitán')).toBe('goblin');
    expect(key('Feérico', 'Guerrero goblin')).toBe('goblin');
    expect(key('Celestial', 'Ángel')).toBe('skull');
    expect(key('', '')).toBe('skull');
    expect(defaultMonsterToken('Dragón').color).toBe('rojo');
  });

  test('copia del SRD: basedOnSrdKey, editable, repetible y cuenta para el límite', async () => {
    const { ana, t } = await world();
    const srdId = await srdMonsterId(t, 'goblin-warrior');
    const first = await ana.as.mutation(api.monsters.importSrd, { monsterId: srdId });
    const listed = await ana.as.query(api.bestiary.srdList, { search: 'goblin' });
    expect(listed.items.find((i) => i.id === srdId)).toMatchObject({ copies: 1, copyId: first });
    const second = await ana.as.mutation(api.monsters.importSrd, { monsterId: srdId });
    expect(second).not.toBe(first);
    expect((await ana.as.query(api.bestiary.list, {})).total).toBe(2);

    const doc = await t.run((ctx) => ctx.db.get('monsters', first));
    expect(doc).toMatchObject({
      source: 'custom',
      basedOnSrdKey: 'goblin-warrior',
      name: 'Guerrero goblin',
      hpFormula: '3d6',
    });
    expect(doc?.srdKey).toBeUndefined();
    const full = await ana.as.query(api.bestiary.get, { id: first });
    expect(full?.basedOnSrd).toBe(true);
    // Editable por completo.
    await ana.as.mutation(api.monsters.update, {
      monsterId: first,
      name: 'Goblin veterano',
      ac: 17,
      hp: 20,
      hpFormula: '4d6+4',
      type: 'Feérico',
    });
    expect(await ana.as.query(api.bestiary.get, { id: first })).toMatchObject({
      name: 'Goblin veterano',
      ac: 17,
      basedOnSrd: true,
    });
    // El monstruo del SRD sigue intacto.
    expect((await t.run((ctx) => ctx.db.get('monsters', srdId)))?.name).toBe('Guerrero goblin');
    // Un monstruo del SRD no se puede editar, duplicar ni borrar.
    await expect(
      ana.as.mutation(api.monsters.update, { monsterId: srdId, ...base }),
    ).rejects.toThrow(/no es tuyo/);
    await expect(ana.as.mutation(api.monsters.remove, { monsterId: srdId })).rejects.toThrow(
      /no es tuyo/,
    );
    // Una copia no se puede "importar" (solo el SRD).
    await expect(ana.as.mutation(api.monsters.importSrd, { monsterId: first })).rejects.toThrow(
      /SRD/,
    );
  });

  test('límite de 200: el 201.º se rechaza, también al importar y al duplicar', async () => {
    const { ana, t } = await world();
    await t.run(async (ctx) => {
      for (let i = 0; i < 200; i++) {
        await ctx.db.insert('monsters', {
          ownerId: ana.userId,
          source: 'custom',
          name: `M${i}`,
          type: 'Bestia',
          cr: '0',
          ac: 10,
          hp: 5,
          speed: '9 m',
          abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
          resist: [],
          vuln: [],
          immune: [],
          condImmune: [],
          actions: [],
        });
      }
    });
    await expect(
      ana.as.mutation(api.monsters.create, { name: 'Extra', ac: 10, hp: 5 }),
    ).rejects.toThrow(/máximo de 200/);
    const srdId = await srdMonsterId(t, 'ogre');
    await expect(ana.as.mutation(api.monsters.importSrd, { monsterId: srdId })).rejects.toThrow(
      /máximo de 200/,
    );
    const first = (await ana.as.query(api.bestiary.list, {})).items[0]!;
    await expect(
      ana.as.mutation(api.monsters.duplicate, { monsterId: first.id as Id<'monsters'> }),
    ).rejects.toThrow(/máximo de 200/);
    expect((await ana.as.query(api.bestiary.count, {})).total).toBe(200);
  });

  test('es solo del dueño: otro usuario ni lo lee, ni lo edita, ni lo borra', async () => {
    const { ana, beto } = await world();
    const id = await ana.as.mutation(api.monsters.create, base);
    expect(await beto.as.query(api.bestiary.get, { id })).toBeNull();
    expect(await beto.as.query(api.catalog.getMonster, { id })).toBeNull();
    expect((await beto.as.query(api.bestiary.list, {})).items).toEqual([]);
    expect((await beto.as.query(api.bestiary.picker, {})).items.map((i) => i.name)).not.toContain(
      'Gárgola menor',
    );
    await expect(beto.as.mutation(api.monsters.update, { monsterId: id, ...base })).rejects.toThrow(
      /no es tuyo/,
    );
    await expect(beto.as.mutation(api.monsters.duplicate, { monsterId: id })).rejects.toThrow(
      /no es tuyo/,
    );
    await expect(beto.as.mutation(api.monsters.remove, { monsterId: id })).rejects.toThrow(
      /no es tuyo/,
    );
    expect((await ana.as.query(api.bestiary.list, {})).total).toBe(1);
  });

  test('los jugadores de la campaña no leen el bestiario del Master', async () => {
    const { ana: master, beto: player } = await world();
    const campaignId = await master.as.mutation(api.campaigns.create, { name: 'Mesa' });
    await master.as.mutation(api.campaigns.addPlayer, { campaignId, userId: player.userId });
    const id = await master.as.mutation(api.monsters.create, { ...base, name: 'Secreto' });
    expect(await player.as.query(api.bestiary.get, { id })).toBeNull();
    expect(JSON.stringify(await player.as.query(api.bestiary.list, {}))).not.toContain('Secreto');
    expect(
      JSON.stringify(await player.as.query(api.bestiary.picker, { search: 'secreto' })),
    ).not.toContain('Secreto');
    // Y las funciones de encuentros del Master les rechazan.
    await expect(player.as.query(api.encounters.listForCampaign, { campaignId })).rejects.toThrow(
      /Master/,
    );
  });

  test('sin sesión no se puede leer ni escribir', async () => {
    const { t } = await world();
    await expect(t.query(api.bestiary.list, {})).rejects.toThrow(/iniciar sesión/);
    await expect(t.mutation(api.monsters.create, base)).rejects.toThrow(/iniciar sesión/);
  });

  test('búsqueda sin acentos y filtros por tipo y VD', async () => {
    const { ana } = await world();
    await ana.as.mutation(api.monsters.create, {
      ...base,
      name: 'Águila gigante',
      type: 'Bestia',
      cr: '1',
    });
    await ana.as.mutation(api.monsters.create, {
      ...base,
      name: 'Dragón joven',
      type: 'Dragón',
      cr: '8',
    });
    await ana.as.mutation(api.monsters.create, { ...base, name: 'Rata', type: 'Bestia', cr: '0' });
    const names = async (args: Record<string, string>) =>
      (await ana.as.query(api.bestiary.list, args)).items.map((m) => m.name);
    expect(await names({ search: 'aguila' })).toEqual(['Águila gigante']);
    expect(await names({ search: 'DRAGON' })).toEqual(['Dragón joven']);
    expect(await names({ type: 'Bestia' })).toEqual(['Águila gigante', 'Rata']);
    expect(await names({ crMin: '1', crMax: '5' })).toEqual(['Águila gigante']);
    expect(await names({ crMin: '5' })).toEqual(['Dragón joven']);
  });

  test('el selector junta bestiario y SRD, propios primero, y marca los ya importados', async () => {
    const { ana, t } = await world();
    const own = await ana.as.mutation(api.monsters.create, { ...base, name: 'Ogro doméstico' });
    await ana.as.mutation(api.monsters.importSrd, { monsterId: await srdMonsterId(t, 'ogre') });
    const r = await ana.as.query(api.bestiary.picker, { search: 'ogro' });
    expect(r.items.map((i) => [i.source, i.name])).toEqual([
      ['own', 'Ogro'],
      ['own', 'Ogro doméstico'],
      ['srd', 'Ogro'],
    ]);
    expect(r.items.find((i) => i.id === own)?.source).toBe('own');
    expect(r.items.find((i) => i.source === 'srd')?.inBestiary).toBe(true);
    const onlyOwn = await ana.as.query(api.bestiary.picker, { ownOnly: true, limit: 6 });
    expect(onlyOwn.items.every((i) => i.source === 'own')).toBe(true);
    expect(onlyOwn.srdTotal).toBe(5);
    const gob = await ana.as.query(api.bestiary.picker, { search: 'goblin' });
    expect(gob.items.map((i) => [i.source, i.inBestiary])).toEqual([['srd', false]]);
  });

  test('imagen subida: se valida, se reemplaza y el archivo anterior se borra', async () => {
    const { ana, t } = await world();
    const store = (type: string, size = 1) =>
      t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(size)], { type })));
    const f1 = await store('image/png');
    const id = await ana.as.mutation(api.monsters.create, {
      ...base,
      token: { kind: 'upload', storageId: f1 },
    });
    const view = (await ana.as.query(api.bestiary.get, { id }))?.token;
    expect(view?.kind).toBe('upload');
    const notImage = await store('text/plain');
    await expect(
      ana.as.mutation(api.monsters.update, {
        monsterId: id,
        ...base,
        token: { kind: 'upload', storageId: notImage },
      }),
    ).rejects.toThrow(/imagen/);
    const tooBig = await store('image/png', 5 * 1024 * 1024 + 1);
    await expect(
      ana.as.mutation(api.monsters.update, {
        monsterId: id,
        ...base,
        token: { kind: 'upload', storageId: tooBig },
      }),
    ).rejects.toThrow(/5 MB/);
    const f2 = await store('image/webp');
    await ana.as.mutation(api.monsters.update, {
      monsterId: id,
      ...base,
      token: { kind: 'upload', storageId: f2 },
    });
    expect(await t.run((ctx) => ctx.db.system.get('_storage', f1))).toBeNull();
    expect(await t.run((ctx) => ctx.db.system.get('_storage', f2))).not.toBeNull();
    // Sin `token` en el envío, el token no cambia.
    await ana.as.mutation(api.monsters.update, { monsterId: id, ...base, name: 'Otro' });
    expect((await t.run((ctx) => ctx.db.get('monsters', id)))?.token).toEqual({
      kind: 'upload',
      storageId: f2,
    });
    // Un duplicado comparte el archivo: borrar el original no lo borra.
    const copy = await ana.as.mutation(api.monsters.duplicate, { monsterId: id });
    await ana.as.mutation(api.monsters.remove, { monsterId: id });
    expect(await t.run((ctx) => ctx.db.system.get('_storage', f2))).not.toBeNull();
    await ana.as.mutation(api.monsters.remove, { monsterId: copy });
    expect(await t.run((ctx) => ctx.db.system.get('_storage', f2))).toBeNull();
  });
});

describe('contenido del SRD frente a la validación', () => {
  test('todos los monstruos del SRD pasan la validación del editor (se pueden editar y guardar)', () => {
    const feat = (f: { name: string; text: string } & Record<string, unknown>) => ({
      name: f.name,
      description: f.text,
      attackType: f.attackType as string | undefined,
      bonus: f.bonus as number | undefined,
      damage: f.damage as string | undefined,
      damageType: f.damageType as string | undefined,
      extraDamage: f.extraDamage as { damage: string; damageType: string }[] | undefined,
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- el JSON del SRD no tiene tipo uniforme
    for (const m of srdMonsters as unknown as Record<string, any>[]) {
      expect(
        () =>
          parseMonsterInput({
            name: m.nameEs,
            ac: m.ac,
            hp: m.hp,
            hpFormula: m.hpFormula ?? undefined,
            type: m.type,
            size: m.size,
            alignment: m.alignment,
            speed: m.speed,
            cr: m.cr,
            xp: m.xp,
            abilities: m.abilities,
            saves: m.saves,
            skills: m.skills ?? undefined,
            resist: m.resist,
            vuln: m.vuln,
            immune: m.immune,
            condImmune: m.condImmune,
            senses: m.senses,
            languages: m.languages ?? undefined,
            traits: m.traits.map(feat),
            actions: m.actions.map(feat),
            bonusActions: m.bonusActions.map(feat),
            reactions: m.reactions.map(feat),
            legendaryActions: m.legendaryActions.map(feat),
          }),
        m.srdKey,
      ).not.toThrow();
    }
  });
});

describe('nombre en inglés de los monstruos (§9.3)', () => {
  test('una copia del SRD lo conserva; renombrada, manda el nombre escrito y ordena por él', async () => {
    const { ana, t } = await world();
    const srdId = await srdMonsterId(t, 'goblin-warrior');
    const id = await ana.as.mutation(api.monsters.importSrd, { monsterId: srdId });
    const row = async () => (await ana.as.query(api.bestiary.list, {})).items[0]!;
    expect(await row()).toMatchObject({ nameEn: 'Goblin Warrior', renamed: false });
    await ana.as.mutation(api.monsters.update, { monsterId: id, name: 'Zarpa', ac: 15, hp: 10 });
    expect(await row()).toMatchObject({ name: 'Zarpa', renamed: true });
    expect(await ana.as.query(api.catalog.getMonster, { id })).toMatchObject({ renamed: true });
    const picked = await ana.as.query(api.bestiary.picker, { ownOnly: true, lang: 'en' });
    expect(picked.items[0]).toMatchObject({ name: 'Zarpa', renamed: true });
  });

  test('con lang "en" las listas recortadas ordenan por el inglés; sin él, como antes', async () => {
    const { ana } = await world();
    const english = (
      await ana.as.query(api.bestiary.srdList, { lang: 'en', limit: 400 })
    ).items.map((m) => m.nameEn!);
    expect(english).toEqual([...english].sort((a, b) => a.localeCompare(b, 'en')));
    const catalog = await ana.as.query(api.catalog.listMonsters, { lang: 'en', limit: 1 });
    expect(catalog.items[0]!.nameEn).toBe(english[0]);
    const spanish = (await ana.as.query(api.bestiary.srdList, { limit: 400 })).items.map(
      (m) => m.name,
    );
    expect(spanish).toEqual([...spanish].sort((a, b) => a.localeCompare(b, 'es')));
  });
});
