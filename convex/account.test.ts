import { describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import type { Id, TableNames } from './_generated/dataModel';
import { purgeUserData } from './lib/purge';
import { setupTest } from './test.setup';

/** Master con campaña, encuentro, combatientes, estados y eventos, más un jugador con personaje vinculado. */
async function world() {
  const { t, makeUser } = setupTest();
  const master = await makeUser('Master');
  const player = await makeUser('Ana');
  const bystander = await makeUser('Ajeno');

  const campaignId = await master.as.mutation(api.campaigns.create, { name: 'Mesa' });
  await master.as.mutation(api.campaigns.addPlayer, { campaignId, userId: player.userId });
  const characterId = await player.as.mutation(api.characters.create, {
    name: 'Ana la Bardo',
    classes: [{ name: 'Bardo', level: 1 }],
    hpMax: 20,
    ac: 14,
  });
  await player.as.mutation(api.characters.complete, { characterId });
  await player.as.mutation(api.campaigns.linkCharacter, { campaignId, characterId });

  const encounterId = await master.as.mutation(api.encounters.create, {
    campaignId,
    name: 'Emboscada',
  });
  // Preparar no escribe eventos (T07): se simula un combate en marcha para tenerlos.
  await t.run((ctx) => ctx.db.patch('encounters', encounterId, { status: 'active' }));
  const pcCombatantId = await master.as.mutation(api.encounters.addCombatant, {
    encounterId,
    kind: 'pc',
    characterId,
    initiative: 15,
  });
  const orcId = await master.as.mutation(api.encounters.addCombatant, {
    encounterId,
    kind: 'monster',
    name: 'Orco',
    hp: 30,
    ac: 13,
    initiative: 10,
  });
  await master.as.mutation(api.encounters.setHidden, {
    combatantId: orcId,
    hidden: true,
  });

  // Datos que no tienen mutation en T02: sesión, estado, conjuro y monstruo propios, ataque.
  const extra = await t.run(async (ctx) => {
    const sessionId = await ctx.db.insert('sessions', {
      campaignId,
      code: 'ABC123',
      status: 'open',
      openedAt: Date.now(),
    });
    await ctx.db.insert('sessionPlayers', {
      sessionId,
      userId: player.userId,
      characterId,
      lastSeen: Date.now(),
    });
    await ctx.db.insert('combatantConditions', {
      combatantId: orcId,
      conditionKey: 'prone',
      duration: { kind: 'manual' },
    });
    await ctx.db.insert('combatantConditions', {
      combatantId: pcCombatantId,
      conditionKey: 'poisoned',
      duration: { kind: 'manual' },
    });
    await ctx.db.insert('characterAttacks', {
      characterId,
      name: 'Estoque',
      bonus: 5,
      damage: '1d8+3',
      damageType: 'perforante',
      sort: 0,
    });
    await ctx.db.insert('spellsCustom', {
      ownerId: master.userId,
      nameEs: 'Rayo raro',
      level: 1,
      school: 'evocación',
      time: '1 acción',
      range: '18 m',
      components: 'V',
      duration: 'Instantánea',
      concentration: false,
      resolution: 'ataque',
      description: 'Un rayo.',
    });
    return { sessionId };
  });
  await master.as.mutation(api.monsters.create, {
    name: 'Gólem propio',
    type: 'constructo',
    cr: '5',
    ac: 17,
    hp: 100,
  });
  return { t, master, player, bystander, campaignId, characterId, encounterId, ...extra };
}

type World = Awaited<ReturnType<typeof world>>;

async function count(w: World, table: TableNames): Promise<number> {
  return await w.t.run(async (ctx) => (await ctx.db.query(table).collect()).length);
}

const CAMPAIGN_TABLES: TableNames[] = [
  'campaigns',
  'campaignMembers',
  'campaignCharacters',
  'sessions',
  'sessionPlayers',
  'encounters',
  'combatants',
  'combatantConditions',
  'events',
];

describe('borrar cuenta (§12)', () => {
  test('exige escribir BORRAR también en el servidor', async () => {
    const w = await world();
    await expect(
      w.master.as.mutation(api.account.deleteMyAccount, { confirmation: 'borrar' }),
    ).rejects.toThrow(/BORRAR/);
    expect(await count(w, 'campaigns')).toBe(1);
  });

  test('sin sesión no se puede borrar nada', async () => {
    const w = await world();
    await expect(
      w.t.mutation(api.account.deleteMyAccount, { confirmation: 'BORRAR' }),
    ).rejects.toThrow(/iniciar sesión/);
  });

  test('borrar al Master elimina su campaña entera y deja intacto el personaje del jugador', async () => {
    const w = await world();
    for (const table of CAMPAIGN_TABLES) expect(await count(w, table), table).toBeGreaterThan(0);

    const result = await w.master.as.mutation(api.account.deleteMyAccount, {
      confirmation: 'BORRAR',
    });
    expect(result).toEqual({ done: true });

    for (const table of CAMPAIGN_TABLES) expect(await count(w, table), table).toBe(0);
    expect(await count(w, 'spellsCustom')).toBe(0);
    expect(await count(w, 'monsters')).toBe(0);

    const survivors = await w.t.run(async (ctx) => ({
      master: await ctx.db.get('users', w.master.userId),
      masterProfile: await ctx.db
        .query('profiles')
        .withIndex('by_user', (q) => q.eq('userId', w.master.userId))
        .collect(),
      player: await ctx.db.get('users', w.player.userId),
      character: await ctx.db.get('characters', w.characterId),
      attacks: await ctx.db.query('characterAttacks').collect(),
      links: await ctx.db.query('campaignCharacters').collect(),
    }));
    expect(survivors.master).toBeNull();
    expect(survivors.masterProfile).toHaveLength(0);
    expect(survivors.player).not.toBeNull();
    expect(survivors.character?.name).toBe('Ana la Bardo');
    expect(survivors.attacks).toHaveLength(1);
    expect(survivors.links).toHaveLength(0); // solo desaparece el vínculo

    // La jugadora ya no ve campañas.
    expect(await w.player.as.query(api.campaigns.listMine, {})).toEqual([]);
    expect(await w.player.as.query(api.characters.listMine, {})).toHaveLength(1);
  });

  test('borrar a un jugador elimina lo suyo y deja la campaña intacta', async () => {
    const w = await world();
    await w.player.as.mutation(api.account.deleteMyAccount, { confirmation: 'BORRAR' });

    const after = await w.t.run(async (ctx) => ({
      player: await ctx.db.get('users', w.player.userId),
      characters: await ctx.db.query('characters').collect(),
      attacks: await ctx.db.query('characterAttacks').collect(),
      campaign: await ctx.db.get('campaigns', w.campaignId),
      members: await ctx.db.query('campaignMembers').collect(),
      links: await ctx.db.query('campaignCharacters').collect(),
      sessionPlayers: await ctx.db.query('sessionPlayers').collect(),
      combatants: await ctx.db.query('combatants').collect(),
      conditions: await ctx.db.query('combatantConditions').collect(),
      encounter: await ctx.db.get('encounters', w.encounterId),
      events: await ctx.db.query('events').collect(),
      sessions: await ctx.db.query('sessions').collect(),
    }));
    expect(after.player).toBeNull();
    expect(after.characters).toHaveLength(0);
    expect(after.attacks).toHaveLength(0);
    expect(after.links).toHaveLength(0);
    expect(after.sessionPlayers).toHaveLength(0);
    // El combatiente de su personaje desaparece; el monstruo y su estado se quedan.
    expect(after.combatants.map((c) => c.name)).toEqual(['Orco']);
    expect(after.conditions.map((c) => c.conditionKey)).toEqual(['prone']);
    // La campaña, el encuentro, la sesión, los eventos y al Master siguen ahí.
    expect(after.campaign).not.toBeNull();
    expect(after.encounter).not.toBeNull();
    expect(after.sessions).toHaveLength(1);
    expect(after.events.length).toBeGreaterThan(0);
    expect(after.members.map((m) => m.role)).toEqual(['master']);
    // El Master sigue pudiendo abrir su vista.
    const view = await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId });
    expect(view.combatants).toHaveLength(1);
  });

  test('el combatiente en turno se limpia del encuentro al borrar su personaje', async () => {
    const w = await world();
    await w.t.run(async (ctx) => {
      const pc = await ctx.db
        .query('combatants')
        .withIndex('by_character', (q) => q.eq('characterId', w.characterId))
        .unique();
      await ctx.db.patch('encounters', w.encounterId, { currentCombatantId: pc!._id });
    });
    await w.player.as.mutation(api.account.deleteMyAccount, { confirmation: 'BORRAR' });
    const encounter = await w.t.run((ctx) => ctx.db.get('encounters', w.encounterId));
    expect(encounter?.currentCombatantId).toBeUndefined();
  });

  test('borrar a A no toca nada de B, que sigue operando', async () => {
    const w = await world();
    // B: otro Master con su propia campaña, personaje, monstruo y conjuro.
    const { makeUser } = {
      makeUser: async (name: string) => {
        const userId: Id<'users'> = await w.t.run((ctx) => ctx.db.insert('users', { name }));
        return { userId, as: w.t.withIdentity({ subject: `${userId}|s-b` }) };
      },
    };
    const b = await makeUser('B');
    const bCampaign = await b.as.mutation(api.campaigns.create, { name: 'Mesa de B' });
    const bCharacter = await b.as.mutation(api.characters.create, {
      name: 'Bruno',
      hpMax: 10,
      ac: 12,
    });
    await b.as.mutation(api.monsters.create, {
      name: 'Lobo de B',
      type: 'bestia',
      cr: '1/4',
      ac: 13,
      hp: 11,
    });
    const bEncounter = await b.as.mutation(api.encounters.create, {
      campaignId: bCampaign,
      name: 'Lobos',
    });
    await b.as.mutation(api.encounters.addCombatant, {
      encounterId: bEncounter,
      kind: 'monster',
      name: 'Lobo',
      hp: 11,
      ac: 13,
      initiative: 12,
    });
    await w.t.run(async (ctx) => {
      await ctx.db.insert('profiles', { userId: b.userId, displayName: 'B' });
    });
    const snapshot = async () =>
      await w.t.run(async (ctx) => ({
        user: await ctx.db.get('users', b.userId),
        profile: await ctx.db
          .query('profiles')
          .withIndex('by_user', (q) => q.eq('userId', b.userId))
          .collect(),
        campaign: await ctx.db.get('campaigns', bCampaign),
        members: await ctx.db
          .query('campaignMembers')
          .withIndex('by_campaign', (q) => q.eq('campaignId', bCampaign))
          .collect(),
        character: await ctx.db.get('characters', bCharacter),
        monsters: await ctx.db
          .query('monsters')
          .withIndex('by_owner', (q) => q.eq('ownerId', b.userId))
          .collect(),
        encounter: await ctx.db.get('encounters', bEncounter),
        combatants: await ctx.db
          .query('combatants')
          .withIndex('by_encounter', (q) => q.eq('encounterId', bEncounter))
          .collect(),
        events: await ctx.db
          .query('events')
          .withIndex('by_encounter', (q) => q.eq('encounterId', bEncounter))
          .collect(),
      }));
    const before = await snapshot();

    await w.master.as.mutation(api.account.deleteMyAccount, { confirmation: 'BORRAR' });
    await w.player.as.mutation(api.account.deleteMyAccount, { confirmation: 'BORRAR' });

    expect(await snapshot()).toEqual(before);
    expect(await b.as.query(api.campaigns.listMine, {})).toHaveLength(1);
    // B no puede, ni queriendo, tocar lo de A: el id ya no existe.
    await expect(
      b.as.mutation(api.encounters.create, { campaignId: w.campaignId, name: 'X' }),
    ).rejects.toThrow();
  });

  test('por lotes: con un presupuesto pequeño termina tras varias llamadas', async () => {
    const w = await world();
    const total = (await Promise.all(CAMPAIGN_TABLES.map((tb) => count(w, tb)))).reduce(
      (a, b) => a + b,
      0,
    );
    let batches = 0;
    let done = false;
    while (!done) {
      done = await w.t.run((ctx) => purgeUserData(ctx, w.master.userId, { left: 4 }));
      batches += 1;
      expect(batches).toBeLessThan(total + 20);
    }
    expect(batches).toBeGreaterThan(2);
    for (const table of CAMPAIGN_TABLES) expect(await count(w, table), table).toBe(0);
    expect(await w.t.run((ctx) => ctx.db.get('users', w.master.userId))).toBeNull();
    // El personaje de la jugadora sigue.
    expect(await w.t.run((ctx) => ctx.db.get('characters', w.characterId))).not.toBeNull();
  });

  test('borra los archivos subidos de tokens y de la imagen de campaña, no los ajenos', async () => {
    const w = await world();
    const files = await w.t.run(async (ctx) => {
      const mk = async () => await ctx.storage.store(new Blob(['x'], { type: 'image/png' }));
      const own = await mk();
      const campaignImage = await mk();
      const playersOwn = await mk();
      await ctx.db.patch('characters', w.characterId, {
        token: { kind: 'upload', storageId: playersOwn },
      });
      await ctx.db.patch('campaigns', w.campaignId, { image: campaignImage });
      await ctx.db.insert('monsters', {
        ownerId: w.master.userId,
        source: 'custom',
        name: 'Con token',
        type: 'x',
        cr: '1',
        ac: 10,
        hp: 5,
        speed: '9 m',
        abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
        resist: [],
        vuln: [],
        immune: [],
        condImmune: [],
        actions: [],
        token: { kind: 'upload', storageId: own },
      });
      return { own, campaignImage, playersOwn };
    });
    await w.master.as.mutation(api.account.deleteMyAccount, { confirmation: 'BORRAR' });
    const exists = async (id: Id<'_storage'>) =>
      (await w.t.run((ctx) => ctx.db.system.get('_storage', id))) !== null;
    expect(await exists(files.own)).toBe(false);
    expect(await exists(files.campaignImage)).toBe(false);
    expect(await exists(files.playersOwn)).toBe(true);
  });
});
