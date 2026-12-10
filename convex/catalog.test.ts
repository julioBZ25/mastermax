import { describe, expect, test } from 'vitest';
import { api, internal } from './_generated/api';
import spells from '../data/srd/spells.json';
import monsters from '../data/srd/monsters.json';
import conditions from '../data/srd/conditions.json';
import { setupTest } from './test.setup';

const keys = [
  'fireball',
  'fire-bolt',
  'magic-mouth',
  'haste',
  'delayed-blast-fireball',
  'mage-hand',
];
const mkeys = [
  'ogre',
  'goblin-warrior',
  'goblin-boss',
  'aboleth',
  'wolf',
  'ancient-red-dragon',
  'zombie',
];

async function seeded() {
  const w = setupTest();
  const spellItems = spells
    .filter((s) => keys.includes(s.srdKey))
    .map(
      ({
        srdKey,
        nameEs,
        nameEn,
        level,
        school,
        castingTime,
        ritual,
        range,
        components,
        duration,
        concentration,
        classes,
        description,
        scaling,
        resolution,
        saveAbility,
        damage,
        damageType,
      }) => ({
        srdKey,
        nameEs,
        nameEn,
        level,
        school,
        castingTime,
        ritual,
        range,
        components,
        duration,
        concentration,
        classes,
        description,
        scaling,
        resolution,
        saveAbility,
        damage,
        damageType,
      }),
    );
  await w.t.mutation(internal.srd.upsertSpells, { items: spellItems });
  const monsterItems = monsters
    .filter((m) => mkeys.includes(m.srdKey))
    .map((m) => ({
      srdKey: m.srdKey,
      nameEs: m.nameEs,
      nameEn: m.nameEn,
      category: m.category,
      size: m.size,
      type: m.type,
      tags: m.tags ?? null,
      alignment: m.alignment,
      ac: m.ac,
      acNote: null,
      initiative: m.initiative,
      hp: m.hp,
      hpFormula: m.hpFormula ?? null,
      speed: m.speed,
      abilities: m.abilities,
      saves: m.saves as Record<string, number>,
      skills: m.skills ?? null,
      resist: m.resist,
      vuln: m.vuln,
      immune: m.immune,
      condImmune: m.condImmune,
      gear: m.gear ?? null,
      senses: m.senses,
      languages: m.languages ?? null,
      cr: m.cr,
      xp: m.xp,
      traits: m.traits,
      actions: m.actions,
      bonusActions: m.bonusActions,
      reactions: m.reactions,
      legendaryActions: m.legendaryActions,
    }));
  await w.t.mutation(internal.srd.upsertMonsters, { items: monsterItems });
  await w.t.mutation(internal.srd.upsertConditions, {
    items: conditions.map(({ srdKey, nameEs, nameEn, description, hasLevels }) => ({
      srdKey,
      nameEs,
      nameEn,
      description,
      hasLevels,
    })),
  });
  const ana = await w.makeUser('Ana');
  return { ...w, ana };
}

describe('catálogo: búsqueda', () => {
  test('sin sesión no se puede consultar', async () => {
    const { t } = await seeded();
    await expect(t.query(api.catalog.listSpells, {})).rejects.toThrow('iniciar sesión');
  });

  test('"bola de fuego", "BOLA DE FUEGO" y "fireball" encuentran la Bola de fuego', async () => {
    const { ana } = await seeded();
    for (const q of ['bola de fuego', 'BOLA DE FUEGO', 'fireball', 'Fíreball', 'bóla de fuégo']) {
      const r = await ana.as.query(api.catalog.listSpells, { search: q });
      expect(r.items.map((s) => s.nameEs)).toContain('Bola de fuego');
    }
    const only = await ana.as.query(api.catalog.listSpells, { search: 'explosión retardada' });
    expect(only.items.map((s) => s.nameEn)).toEqual(['Delayed Blast Fireball']);
  });

  test('ignora los acentos de los datos: "explosion" encuentra "explosión"', async () => {
    const { ana } = await seeded();
    const r = await ana.as.query(api.catalog.listSpells, { search: 'explosion' });
    expect(r.total).toBe(1);
  });

  test('filtros por nivel, escuela y clase', async () => {
    const { ana } = await seeded();
    expect(
      (await ana.as.query(api.catalog.listSpells, { level: 0 })).items.map((s) => s.nameEn).sort(),
    ).toEqual(['Fire Bolt', 'Mage Hand']);
    expect(
      (await ana.as.query(api.catalog.listSpells, { level: 3 })).items.map((s) => s.nameEn).sort(),
    ).toEqual(['Fireball', 'Haste']);
    expect((await ana.as.query(api.catalog.listSpells, { school: 'evocación' })).total).toBe(3);
    expect(
      (await ana.as.query(api.catalog.listSpells, { classKey: 'bardo' })).items
        .map((s) => s.nameEn)
        .sort(),
    ).toEqual(['Mage Hand', 'Magic Mouth']);
  });

  test('las listas son resúmenes: no llevan el texto', async () => {
    const { ana } = await seeded();
    const r = await ana.as.query(api.catalog.listSpells, {});
    expect(Object.keys(r.items[0]!)).not.toContain('description');
    const m = await ana.as.query(api.catalog.listMonsters, {});
    expect(Object.keys(m.items[0]!)).not.toContain('actions');
  });

  test('límite y total', async () => {
    const { ana } = await seeded();
    const r = await ana.as.query(api.catalog.listSpells, { limit: 2 });
    expect(r.items).toHaveLength(2);
    expect(r.total).toBe(keys.length);
  });

  test('el conjuro propio aparece junto a los del SRD, con su etiqueta de origen', async () => {
    const { ana } = await seeded();
    await ana.as.mutation(api.spells.createCustom, {
      name: 'Lluvia de chispas',
      level: 3,
      school: 'Evocación',
      time: 'Acción',
      range: '18 m',
      components: 'V, S',
      duration: 'Instantáneo',
      concentration: false,
      resolution: 'save',
      saveAbility: 'dex',
      damage: '4d6',
      damageType: 'fuego',
      description: 'Chispas.',
    });
    const r = await ana.as.query(api.catalog.listSpells, { level: 3 });
    expect(r.items.map((s) => `${s.source}:${s.nameEs}`)).toEqual([
      'srd:Acelerar',
      'srd:Bola de fuego',
      'custom:Lluvia de chispas',
    ]);
    const found = await ana.as.query(api.catalog.listSpells, { search: 'chispas' });
    expect(found.items).toMatchObject([{ source: 'custom', damage: '4d6', damageType: 'fuego' }]);
  });
});

describe('catálogo: monstruos y estados', () => {
  test('busca por nombre en español o inglés; filtra por tipo y por VD', async () => {
    const { ana } = await seeded();
    expect(
      (await ana.as.query(api.catalog.listMonsters, { search: 'goblin' })).items.map(
        (m) => m.nameEs,
      ),
    ).toEqual(['Guerrero goblin', 'Jefe goblin']);
    expect(
      (await ana.as.query(api.catalog.listMonsters, { search: 'ogre' })).items.map((m) => m.nameEs),
    ).toEqual(['Ogro']);
    expect(
      (await ana.as.query(api.catalog.listMonsters, { type: 'Bestia' })).items.map((m) => m.nameEs),
    ).toEqual(['Lobo']);
    const crs = (
      await ana.as.query(api.catalog.listMonsters, { crMin: '1/4', crMax: '2' })
    ).items.map((m) => m.cr);
    expect([...crs].sort()).toEqual(['1', '1/4', '1/4', '1/4', '2']);
    expect(
      (await ana.as.query(api.catalog.listMonsters, { crMin: '10' })).items
        .map((m) => m.nameEs)
        .sort(),
    ).toEqual(['Aboleth', 'Dragón rojo anciano']);
    const all = await ana.as.query(api.catalog.listMonsters, {});
    expect(all.types).toContain('Aberración');
  });

  test('el detalle del monstruo trae acciones y acciones legendarias', async () => {
    const { ana } = await seeded();
    const list = await ana.as.query(api.catalog.listMonsters, { search: 'aboleth' });
    const detail = await ana.as.query(api.catalog.getMonster, { id: list.items[0]!.id });
    expect(detail).toMatchObject({ nameEs: 'Aboleth', cr: '10', ac: 17, hp: 150 });
    expect(detail?.legendaryActions).toHaveLength(2);
    expect(await ana.as.query(api.catalog.getMonster, { id: 'no-es-un-id' })).toBeNull();
  });

  test('estados: lista ordenada, búsqueda y detalle', async () => {
    const { ana } = await seeded();
    const all = await ana.as.query(api.catalog.listConditions, {});
    expect(all).toHaveLength(15);
    expect(all[0]!.nameEs).toBe('Agarrado');
    const found = await ana.as.query(api.catalog.listConditions, { search: 'exhaus' });
    expect(found.map((c) => c.nameEs)).toEqual(['Cansancio']);
    const detail = await ana.as.query(api.catalog.getCondition, { id: found[0]!.id });
    expect(detail).toMatchObject({ srdKey: 'exhaustion', hasLevels: true });
    expect(detail?.description).toContain('Niveles de cansancio');
  });
});
