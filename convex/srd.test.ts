import { describe, expect, test } from 'vitest';
import { internal } from './_generated/api';
import conditions from '../data/srd/conditions.json';
import spells from '../data/srd/spells.json';
import monsters from '../data/srd/monsters.json';
import spellsEn from '../data/srd/spells.en.json';
import monstersEn from '../data/srd/monsters.en.json';
import conditionsEn from '../data/srd/conditions.en.json';
import { setupTest } from './test.setup';

// Un subconjunto representativo del JSON real: Bola de fuego, un truco, un ritual y monstruos con legendarias.
const spellSample = spells.filter((s) =>
  ['fireball', 'fire-bolt', 'magic-mouth', 'haste', 'mage-hand'].includes(s.srdKey),
);
const monsterSample = monsters.filter((m) =>
  ['ogre', 'goblin-warrior', 'aboleth', 'ancient-red-dragon', 'wolf'].includes(m.srdKey),
);

function spellArg(s: (typeof spells)[number]) {
  const {
    nameEs,
    nameEn,
    srdKey,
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
  } = s;
  return {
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
  };
}

function monsterArg(m: (typeof monsters)[number]) {
  return {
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
    ...('legendaryIntro' in m ? { legendaryIntro: m.legendaryIntro as string } : {}),
  };
}

describe('importación del SRD (mutations internas)', () => {
  test('conjuros: inserta, es idempotente y reemplaza lo que cambia', async () => {
    const { t } = setupTest();
    const items = spellSample.map(spellArg);
    const first = await t.mutation(internal.srd.upsertSpells, { items });
    expect(first).toEqual({ inserted: items.length, updated: 0, unchanged: 0 });
    const second = await t.mutation(internal.srd.upsertSpells, { items });
    expect(second).toEqual({ inserted: 0, updated: 0, unchanged: items.length });
    expect(await t.run((ctx) => ctx.db.query('spellsSrd').collect())).toHaveLength(items.length);

    const changed = items.map((i) => (i.srdKey === 'fireball' ? { ...i, damage: '9d6' } : i));
    const third = await t.mutation(internal.srd.upsertSpells, { items: changed });
    expect(third).toEqual({ inserted: 0, updated: 1, unchanged: items.length - 1 });
    const fireball = await t.run((ctx) =>
      ctx.db
        .query('spellsSrd')
        .withIndex('by_srdKey', (q) => q.eq('srdKey', 'fireball'))
        .unique(),
    );
    expect(fireball).toMatchObject({
      nameEs: 'Bola de fuego',
      level: 3,
      damage: '9d6',
      saveAbility: 'dex',
      time: 'Acción',
    });
    expect(fireball?.searchText).toBe('bola de fuego fireball');
  });

  test('conjuros: los campos null no se guardan', async () => {
    const { t } = setupTest();
    await t.mutation(internal.srd.upsertSpells, { items: spellSample.map(spellArg) });
    const magicMouth = await t.run((ctx) =>
      ctx.db
        .query('spellsSrd')
        .withIndex('by_srdKey', (q) => q.eq('srdKey', 'magic-mouth'))
        .unique(),
    );
    expect(magicMouth?.ritual).toBe(true);
    expect('damage' in (magicMouth ?? {})).toBe(false);
  });

  test('monstruos: sin ownerId, idempotente, texto en description', async () => {
    const { t } = setupTest();
    const items = monsterSample.map(monsterArg);
    expect(await t.mutation(internal.srd.upsertMonsters, { items })).toEqual({
      inserted: items.length,
      updated: 0,
      unchanged: 0,
    });
    expect(await t.mutation(internal.srd.upsertMonsters, { items })).toEqual({
      inserted: 0,
      updated: 0,
      unchanged: items.length,
    });
    const rows = await t.run((ctx) => ctx.db.query('monsters').collect());
    expect(rows).toHaveLength(items.length);
    expect(rows.every((r) => r.source === 'srd' && r.ownerId === undefined)).toBe(true);
    const ogre = rows.find((r) => r.srdKey === 'ogre');
    expect(ogre).toMatchObject({
      name: 'Ogro',
      nameEn: 'Ogre',
      cr: '2',
      ac: 11,
      hp: 68,
      category: 'monster',
    });
    expect(ogre?.actions[0]?.description).toContain('Tirada de ataque');
    expect(rows.find((r) => r.srdKey === 'aboleth')?.legendaryActions).toHaveLength(2);
  });

  test('estados: se importan todos con su clave', async () => {
    const { t } = setupTest();
    const items = conditions.map(({ srdKey, nameEs, nameEn, description, hasLevels }) => ({
      srdKey,
      nameEs,
      nameEn,
      description,
      hasLevels,
    }));
    expect(await t.mutation(internal.srd.upsertConditions, { items })).toEqual({
      inserted: 15,
      updated: 0,
      unchanged: 0,
    });
    expect(await t.mutation(internal.srd.upsertConditions, { items })).toEqual({
      inserted: 0,
      updated: 0,
      unchanged: 15,
    });
    const rows = await t.run((ctx) => ctx.db.query('conditionsSrd').collect());
    expect(rows.find((r) => r.srdKey === 'exhaustion')).toMatchObject({
      nameEs: 'Cansancio',
      hasLevels: true,
      searchText: 'cansancio exhaustion',
    });
  });
});

describe('importación de los textos en inglés', () => {
  test('carga los tres tipos por lotes y repetir no duplica', async () => {
    const { t } = setupTest();
    const load = async () => [
      await t.mutation(internal.srd.upsertConditionTexts, { items: conditionsEn }),
      await t.mutation(internal.srd.upsertSpellTexts, { items: spellsEn.slice(0, 40) }),
      await t.mutation(internal.srd.upsertMonsterTexts, { items: monstersEn.slice(0, 40) }),
    ];
    expect(await load()).toMatchObject([
      { inserted: 15, unchanged: 0 },
      { inserted: 40, unchanged: 0 },
      { inserted: 40, unchanged: 0 },
    ]);
    expect(await load()).toMatchObject([
      { inserted: 0, updated: 0, unchanged: 15 },
      { inserted: 0, updated: 0, unchanged: 40 },
      { inserted: 0, updated: 0, unchanged: 40 },
    ]);
    const changed = { srdKey: 'prone', text: { description: 'Changed.' } };
    expect(await t.mutation(internal.srd.upsertConditionTexts, { items: [changed] })).toEqual({
      inserted: 0,
      updated: 1,
      unchanged: 0,
    });
    expect(await t.mutation(internal.srd.counts, {})).toMatchObject({
      spellTextsEn: 40,
      monsterTextsEn: 40,
      conditionTextsEn: 15,
    });
  });
});

describe('reparación de copias con los fallos antiguos del SRD', () => {
  test('arregla solo lo que sigue idéntico a la versión defectuosa, y es repetible', async () => {
    const { t, makeUser } = setupTest();
    const items = monsters.filter((m) => m.srdKey === 'adult-gold-dragon').map(monsterArg);
    await t.mutation(internal.srd.upsertMonsters, { items });
    const ana = await makeUser('Ana');

    const { copyId, fixed } = await t.run(async (ctx) => {
      const srd = (await ctx.db.query('monsters').collect())[0]!;
      const { _id, _creationTime, srdKey, ...rest } = srd;
      void [_id, _creationTime];
      const [multi, rend, breath, ...others] = rest.actions;
      const extra = rend!.extraDamage!.map((e) => ({ ...e, damageType: 'de' }));
      const copyId = await ctx.db.insert('monsters', {
        ...rest,
        source: 'custom',
        ownerId: ana.userId,
        basedOnSrdKey: srdKey,
        actions: [
          multi!,
          // Defectuosa y sin tocar.
          { ...rend!, extraDamage: extra },
          { ...breath!, description: `. ${breath!.description}` },
          ...others,
          // Defectuosa pero editada por el Master.
          { ...rend!, extraDamage: extra, bonus: 20 },
        ],
      });
      return { copyId, fixed: srd.actions };
    });

    const repair = () => t.mutation(internal.srd.repairCopies, { cursor: null });
    expect(await repair()).toMatchObject({ monsters: 1, features: 2, isDone: true });
    const copy = await t.run((ctx) => ctx.db.get('monsters', copyId));
    expect(copy?.actions.slice(0, fixed.length)).toEqual(fixed);
    expect(copy?.actions.at(-1)).toMatchObject({ bonus: 20, extraDamage: [{ damageType: 'de' }] });
    expect(await repair()).toMatchObject({ monsters: 0, features: 0 });
  });

  test('quita el título del apéndice de la copia del ogro zombi', async () => {
    const { t, makeUser } = setupTest();
    const items = monsters.filter((m) => m.srdKey === 'ogre-zombie').map(monsterArg);
    await t.mutation(internal.srd.upsertMonsters, { items });
    const ana = await makeUser('Ana');
    const { copyId, fixed } = await t.run(async (ctx) => {
      const srd = (await ctx.db.query('monsters').collect())[0]!;
      const { _id, _creationTime, srdKey, ...rest } = srd;
      void [_id, _creationTime];
      const copyId = await ctx.db.insert('monsters', {
        ...rest,
        source: 'custom',
        ownerId: ana.userId,
        basedOnSrdKey: srdKey,
        actions: rest.actions.map((a) => ({ ...a, description: `${a.description} Animales` })),
      });
      return { copyId, fixed: srd.actions };
    });
    expect(await t.mutation(internal.srd.repairCopies, { cursor: null })).toMatchObject({
      features: fixed.length,
    });
    expect((await t.run((ctx) => ctx.db.get('monsters', copyId)))?.actions).toEqual(fixed);
  });
});
