import { describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import { setupTest } from './test.setup';

const base = {
  name: 'Lanza de brasas',
  level: 2,
  school: 'Evocación',
  time: 'Acción',
  range: '18 m',
  components: 'V, S',
  duration: 'Instantáneo',
  concentration: false,
  resolution: 'attack',
  damage: '2d6',
  damageType: 'fuego',
  scaling: '+1d6 por nivel superior',
  description: 'Lanzas una brasa ardiente.',
};

describe('conjuros propios (§9.2)', () => {
  test('crear con dados y tipo de daño; solo el autor lo ve en el catálogo', async () => {
    const { makeUser } = setupTest();
    const ana = await makeUser('Ana');
    const beto = await makeUser('Beto');
    const id = await ana.as.mutation(api.spells.createCustom, base);
    const mine = await ana.as.query(api.catalog.getSpell, { source: 'custom', id });
    expect(mine).toMatchObject({
      nameEs: 'Lanza de brasas',
      damage: '2d6',
      damageType: 'fuego',
      resolution: 'attack',
      mine: true,
      school: 'Evocación',
    });
    expect(await beto.as.query(api.catalog.getSpell, { source: 'custom', id })).toBeNull();
    expect((await beto.as.query(api.catalog.listSpells, {})).items).toHaveLength(0);
    expect((await ana.as.query(api.catalog.listSpells, {})).items.map((s) => s.source)).toEqual([
      'custom',
    ]);
  });

  test('valida nivel, nombre, resolución, dados y salvación', async () => {
    const { makeUser } = setupTest();
    const { as } = await makeUser('Ana');
    await expect(as.mutation(api.spells.createCustom, { ...base, name: '   ' })).rejects.toThrow(
      'nombre',
    );
    await expect(as.mutation(api.spells.createCustom, { ...base, level: 10 })).rejects.toThrow(
      'nivel',
    );
    await expect(as.mutation(api.spells.createCustom, { ...base, level: -1 })).rejects.toThrow(
      'nivel',
    );
    await expect(as.mutation(api.spells.createCustom, { ...base, level: 1.5 })).rejects.toThrow(
      'nivel',
    );
    await expect(
      as.mutation(api.spells.createCustom, { ...base, resolution: 'magia' }),
    ).rejects.toThrow('resuelve');
    await expect(as.mutation(api.spells.createCustom, { ...base, damage: '2d' })).rejects.toThrow(
      'formato',
    );
    await expect(
      as.mutation(api.spells.createCustom, { ...base, damage: 'dos dados' }),
    ).rejects.toThrow('formato');
    await expect(
      as.mutation(api.spells.createCustom, { ...base, school: 'Pirotecnia' }),
    ).rejects.toThrow('escuela');
    await expect(
      as.mutation(api.spells.createCustom, { ...base, resolution: 'save' }),
    ).rejects.toThrow('salvación');
    await expect(
      as.mutation(api.spells.createCustom, { ...base, damage: undefined }),
    ).rejects.toThrow('dados');
  });

  test('acepta 1d10+3, espacios y mayúsculas; salvación con característica', async () => {
    const { makeUser } = setupTest();
    const { as } = await makeUser('Ana');
    const id = await as.mutation(api.spells.createCustom, {
      ...base,
      damage: ' 1D10 + 3 ',
      resolution: 'save',
      saveAbility: 'dex',
      level: 0,
    });
    expect(await as.query(api.catalog.getSpell, { source: 'custom', id })).toMatchObject({
      damage: '1d10+3',
      saveAbility: 'dex',
      level: 0,
    });
    const noDamage = await as.mutation(api.spells.createCustom, {
      ...base,
      name: 'Susurro',
      resolution: 'none',
      damage: undefined,
      damageType: undefined,
    });
    expect(await as.query(api.catalog.getSpell, { source: 'custom', id: noDamage })).toMatchObject({
      damage: null,
      resolution: 'none',
    });
  });

  test('solo el autor edita y borra; sin sesión no se puede nada', async () => {
    const { t, makeUser } = setupTest();
    const ana = await makeUser('Ana');
    const beto = await makeUser('Beto');
    const spellId = await ana.as.mutation(api.spells.createCustom, base);
    await expect(
      beto.as.mutation(api.spells.updateCustom, { spellId, ...base, name: 'Robado' }),
    ).rejects.toThrow('no es tuyo');
    await expect(beto.as.mutation(api.spells.deleteCustom, { spellId })).rejects.toThrow(
      'no es tuyo',
    );
    await expect(t.mutation(api.spells.createCustom, base)).rejects.toThrow('iniciar sesión');
    await ana.as.mutation(api.spells.updateCustom, {
      spellId,
      ...base,
      name: 'Lanza de ascuas',
      damage: undefined,
      damageType: undefined,
      resolution: 'none',
    });
    expect(
      await ana.as.query(api.catalog.getSpell, { source: 'custom', id: spellId }),
    ).toMatchObject({ nameEs: 'Lanza de ascuas', damage: null, damageType: null });
    await ana.as.mutation(api.spells.deleteCustom, { spellId });
    expect(await ana.as.query(api.catalog.getSpell, { source: 'custom', id: spellId })).toBeNull();
  });

  test('borrar un conjuro propio quita su vínculo en los personajes', async () => {
    const { t, makeUser } = setupTest();
    const ana = await makeUser('Ana');
    const spellId = await ana.as.mutation(api.spells.createCustom, base);
    const characterId = await ana.as.mutation(api.characters.create, {
      name: 'Ana',
      hpMax: 10,
      ac: 12,
    });
    await t.run((ctx) =>
      ctx.db.insert('characterSpells', { characterId, customSpellId: spellId, prepared: true }),
    );
    await ana.as.mutation(api.spells.deleteCustom, { spellId });
    expect(await t.run((ctx) => ctx.db.query('characterSpells').collect())).toHaveLength(0);
  });
});

describe('nombre en inglés de un conjuro propio (§9.3)', () => {
  const names = async (
    as: Awaited<ReturnType<ReturnType<typeof setupTest>['makeUser']>>['as'],
    search: string,
  ) => (await as.query(api.catalog.listSpells, { search })).items.map((s) => s.nameEs);

  test('es opcional, se busca por él y llega a la hoja del personaje', async () => {
    const { t, makeUser } = setupTest();
    const { as } = await makeUser('Ana');
    const plain = await as.mutation(api.spells.createCustom, base);
    expect(await as.query(api.catalog.getSpell, { source: 'custom', id: plain })).toMatchObject({
      nameEn: null,
    });
    const id = await as.mutation(api.spells.createCustom, {
      ...base,
      name: 'Aguja',
      nameEn: '  Frost Needle ',
    });
    expect(await names(as, 'needle')).toEqual(['Aguja']);
    const characterId = await as.mutation(api.characters.create, { name: 'Lía' });
    await t.run((ctx) =>
      ctx.db.insert('characterSpells', { characterId, customSpellId: id, prepared: true }),
    );
    const sheet = await as.query(api.characters.get, { characterId });
    expect(sheet!.spells[0]).toMatchObject({ nameEs: 'Aguja', nameEn: 'Frost Needle' });
  });

  test('un cliente anterior lo conserva al editar; vacío lo borra de verdad', async () => {
    const { t, makeUser } = setupTest();
    const { as } = await makeUser('Ana');
    const spellId = await as.mutation(api.spells.createCustom, {
      ...base,
      nameEn: 'Ember Lance',
    });
    await as.mutation(api.spells.updateCustom, { spellId, ...base, name: 'Otra lanza' });
    expect((await t.run((ctx) => ctx.db.get('spellsCustom', spellId)))!.nameEn).toBe('Ember Lance');
    expect(await names(as, 'ember')).toEqual(['Otra lanza']);
    await as.mutation(api.spells.updateCustom, { spellId, ...base, nameEn: '' });
    expect(await t.run((ctx) => ctx.db.get('spellsCustom', spellId))).not.toHaveProperty('nameEn');
    expect(await names(as, 'ember')).toEqual([]);
  });

  test('tiene el mismo límite que el nombre y la lista se ordena antes de recortar', async () => {
    const { makeUser } = setupTest();
    const { as } = await makeUser('Ana');
    await expect(
      as.mutation(api.spells.createCustom, { ...base, nameEn: 'x'.repeat(121) }),
    ).rejects.toThrow('nombre en inglés');
    await as.mutation(api.spells.createCustom, { ...base, name: 'Alfa', nameEn: 'Zulu' });
    await as.mutation(api.spells.createCustom, { ...base, name: 'Zeta', nameEn: 'Alpha' });
    const first = async (lang?: 'en') =>
      (await as.query(api.catalog.listSpells, { limit: 1, lang })).items[0]!.nameEs;
    expect(await first()).toBe('Alfa');
    expect(await first('en')).toBe('Zeta');
  });
});
