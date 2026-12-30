import { describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { setupTest } from './test.setup';

async function world() {
  const { t, makeUser } = setupTest();
  const master = await makeUser('Master');
  const p1 = await makeUser('Ana');
  const p2 = await makeUser('Beto');
  const outsider = await makeUser('Intruso');

  const campaignId = await master.as.mutation(api.campaigns.create, { name: 'Mesa' });
  await master.as.mutation(api.campaigns.addPlayer, { campaignId, userId: p1.userId });
  await master.as.mutation(api.campaigns.addPlayer, { campaignId, userId: p2.userId });

  const characterId = await p1.as.mutation(api.characters.create, {
    name: 'Ana la Bardo',
    classes: [{ name: 'Bardo', level: 1 }],
    hpMax: 20,
    ac: 14,
  });
  await p1.as.mutation(api.characters.complete, { characterId });
  await p1.as.mutation(api.campaigns.linkCharacter, { campaignId, characterId });

  const encounterId = await master.as.mutation(api.encounters.create, {
    campaignId,
    name: 'Emboscada',
  });
  // Un encuentro "preparado" no se ve desde la vista de jugador (T07): estas pruebas simulan combate.
  await t.run((ctx) => ctx.db.patch('encounters', encounterId, { status: 'active' }));
  await master.as.mutation(api.encounters.addCombatant, {
    encounterId,
    kind: 'pc',
    characterId,
    initiative: 15,
  });
  return { t, master, p1, p2, outsider, campaignId, characterId, encounterId };
}

async function addMonster(
  w: Awaited<ReturnType<typeof world>>,
  name: string,
  opts: { hidden?: boolean; hp?: number } = {},
) {
  return await w.master.as.mutation(api.encounters.addCombatant, {
    encounterId: w.encounterId,
    kind: 'monster',
    name,
    hp: opts.hp ?? 30,
    ac: 17,
    initiative: 10,
    hidden: opts.hidden,
  });
}

describe('información oculta (§7)', () => {
  test('un jugador no recibe monstruos ocultos ni en la vista ni en el registro', async () => {
    const w = await world();
    await addMonster(w, 'Orco visible');
    await addMonster(w, 'Asesino oculto', { hidden: true });

    const view = await w.p2.as.query(api.combat.playerView, { encounterId: w.encounterId });

    if (view === null) throw new Error('la vista de jugador no debería ser nula');
    const names = view.combatants.map((c) => c.name);
    expect(names).toContain('Orco visible');
    expect(names).not.toContain('Asesino oculto');

    const log = await w.p2.as.query(api.combat.playerLog, { encounterId: w.encounterId });
    const texts = log.map((e) => e.text).join('\n');
    expect(texts).toContain('Orco visible');
    expect(texts).not.toContain('Asesino oculto');

    // El Master sí lo ve.
    const mv = await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId });
    expect(mv.combatants.map((c) => c.name)).toContain('Asesino oculto');
  });

  test('un monstruo que se oculta de nuevo desaparece también de los eventos públicos', async () => {
    const w = await world();
    const id = await addMonster(w, 'Sombra');
    await w.master.as.mutation(api.encounters.setHidden, { combatantId: id, hidden: true });
    const log = await w.p1.as.query(api.combat.playerLog, { encounterId: w.encounterId });
    expect(log.map((e) => e.text).join('\n')).not.toContain('Sombra');
    await w.master.as.mutation(api.encounters.setHidden, { combatantId: id, hidden: false });
    const log2 = await w.p1.as.query(api.combat.playerLog, { encounterId: w.encounterId });
    expect(log2.map((e) => e.text).join('\n')).toContain('Aparece Sombra.');
  });

  test('el jugador ve el estado cualitativo del monstruo, nunca los PV exactos', async () => {
    const w = await world();
    const full = await addMonster(w, 'Ileso', { hp: 30 });
    const hurt = await addMonster(w, 'Herido', { hp: 30 });
    const bloody = await addMonster(w, 'Sangrando', { hp: 30 });
    const dead = await addMonster(w, 'Muerto', { hp: 30 });
    await w.t.run(async (ctx) => {
      await ctx.db.patch('combatants', hurt, { hp: 16 });
      await ctx.db.patch('combatants', bloody, { hp: 15 });
      await ctx.db.patch('combatants', dead, { hp: 0, defeated: true });
    });
    void full;
    const view = await w.p2.as.query(api.combat.playerView, { encounterId: w.encounterId });
    if (view === null) throw new Error('la vista de jugador no debería ser nula');
    const byName = Object.fromEntries(view.combatants.map((c) => [c.name, c]));
    expect(byName['Ileso']).toMatchObject({ hpStatus: 'ileso', hpBarPct: 100 });
    expect(byName['Herido']).toMatchObject({ hpStatus: 'herido', hpBarPct: 75 });
    expect(byName['Sangrando']).toMatchObject({ hpStatus: 'ensangrentado', hpBarPct: 25 });
    expect(byName['Muerto']).toMatchObject({ hpStatus: 'derrotado', hpBarPct: 0 });
    for (const name of ['Ileso', 'Herido', 'Sangrando', 'Muerto']) {
      const m = byName[name] as Record<string, unknown>;
      expect(m).not.toHaveProperty('hp');
      expect(m).not.toHaveProperty('hpMax');
      expect(m).not.toHaveProperty('hpTemp');
    }
  });

  test('CA de monstruo: oculta por defecto, visible por ajuste de campaña o por revelación individual', async () => {
    const w = await world();
    const a = await addMonster(w, 'A');
    await addMonster(w, 'B');
    const acOf = async (name: string) => {
      const view = await w.p2.as.query(api.combat.playerView, { encounterId: w.encounterId });
      if (view === null) throw new Error('la vista de jugador no debería ser nula');
      const c = view.combatants.find((x) => x.name === name) as Record<string, unknown>;
      return 'ac' in c ? c.ac : undefined;
    };

    // 1. Por defecto: oculta.
    expect(await acOf('A')).toBeUndefined();
    expect(await acOf('B')).toBeUndefined();

    // 2. Revelación individual: solo el monstruo revelado.
    await w.master.as.mutation(api.encounters.revealAc, { combatantId: a, revealed: true });
    expect(await acOf('A')).toBe(17);
    expect(await acOf('B')).toBeUndefined();

    // 3. Ajuste de campaña: todos.
    await w.master.as.mutation(api.campaigns.setShowMonsterAc, {
      campaignId: w.campaignId,
      value: true,
    });
    expect(await acOf('B')).toBe(17);
  });

  test('el JSON de playerView de un monstruo con CA oculta no contiene claves hp/hpMax/ac', async () => {
    const w = await world();
    // Encuentro aparte, solo con un monstruo (los PJ sí llevan hp/ac, §7).
    const encounterId = await w.master.as.mutation(api.encounters.create, {
      campaignId: w.campaignId,
      name: 'Solo monstruo',
    });
    await w.t.run((ctx) => ctx.db.patch('encounters', encounterId, { status: 'active' }));
    await w.master.as.mutation(api.encounters.addCombatant, {
      encounterId,
      kind: 'monster',
      name: 'Trasgo',
      hp: 7,
      ac: 15,
    });
    await w.master.as.mutation(api.encounters.addCombatant, {
      encounterId,
      kind: 'monster',
      name: 'Acechador',
      hp: 40,
      ac: 18,
      hidden: true,
    });
    const view = await w.p1.as.query(api.combat.playerView, { encounterId });
    if (view === null) throw new Error('la vista de jugador no debería ser nula');
    const keys = new Set<string>();
    JSON.stringify(view, (k, val) => {
      keys.add(k);
      return val;
    });
    for (const forbidden of ['hp', 'hpMax', 'hpTemp', 'ac', 'acRevealed', 'hidden']) {
      expect(keys.has(forbidden)).toBe(false);
    }
    const json = JSON.stringify(view);
    expect(json).not.toContain('Acechador');
    expect(json).not.toContain('"privateText"');
  });

  test('el registro del jugador solo trae texto público', async () => {
    const w = await world();
    await addMonster(w, 'Orco');
    const log = await w.p1.as.query(api.combat.playerLog, { encounterId: w.encounterId });
    expect(log.length).toBeGreaterThan(0);
    for (const entry of log) {
      expect(Object.keys(entry).sort()).toEqual(['at', 'text', 'textEn', 'version']);
    }
  });

  test('el turno de un monstruo oculto no revela su identidad', async () => {
    const w = await world();
    const id = await addMonster(w, 'Oculto', { hidden: true });
    await w.t.run((ctx) => ctx.db.patch('encounters', w.encounterId, { currentCombatantId: id }));
    const view = await w.p1.as.query(api.combat.playerView, { encounterId: w.encounterId });
    if (view === null) throw new Error('la vista de jugador no debería ser nula');
    expect(view.encounter.currentCombatantId).toBeNull();
    expect(view.encounter.enemyTurn).toBe(true);
  });

  test('los PJ muestran sus PV exactos a todos los jugadores', async () => {
    const w = await world();
    const view = await w.p2.as.query(api.combat.playerView, { encounterId: w.encounterId });
    if (view === null) throw new Error('la vista de jugador no debería ser nula');
    const pc = view.combatants.find((c) => c.kind === 'pc')!;
    expect(pc).toMatchObject({ hp: 20, hpMax: 20, ac: 14, isMine: false });
    const mine = await w.p1.as.query(api.combat.playerView, { encounterId: w.encounterId });
    if (mine === null) throw new Error('la vista de jugador no debería ser nula');
    expect(mine.combatants.find((c) => c.kind === 'pc')).toMatchObject({ isMine: true });
  });
});

describe('permisos (§2)', () => {
  test('quien no es miembro no puede leer el encuentro de una campaña (ambas vistas y el registro)', async () => {
    const w = await world();
    const args = { encounterId: w.encounterId };
    await expect(w.outsider.as.query(api.combat.playerView, args)).rejects.toThrow(
      'No tienes acceso',
    );
    await expect(w.outsider.as.query(api.combat.masterView, args)).rejects.toThrow();
    await expect(w.outsider.as.query(api.combat.playerLog, args)).rejects.toThrow(
      'No tienes acceso',
    );
    // T06: la campaña ajena se ve como "no encontrada" (null), sin revelar que existe.
    expect(await w.outsider.as.query(api.campaigns.get, { campaignId: w.campaignId })).toBeNull();
  });

  test('sin sesión se rechaza', async () => {
    const w = await world();
    await expect(w.t.query(api.combat.playerView, { encounterId: w.encounterId })).rejects.toThrow(
      'Debes iniciar sesión',
    );
  });

  test('un jugador no puede llamar a masterView ni a mutations del Master', async () => {
    const w = await world();
    const monster = await addMonster(w, 'Orco');
    await expect(
      w.p1.as.query(api.combat.masterView, { encounterId: w.encounterId }),
    ).rejects.toThrow('Solo el Master');
    await expect(
      w.p1.as.mutation(api.encounters.addCombatant, {
        encounterId: w.encounterId,
        kind: 'monster',
        name: 'Trampa',
        hp: 1,
        ac: 1,
      }),
    ).rejects.toThrow('Solo el Master');
    await expect(
      w.p1.as.mutation(api.encounters.setHidden, { combatantId: monster, hidden: true }),
    ).rejects.toThrow('Solo el Master');
    await expect(
      w.p1.as.mutation(api.encounters.revealAc, { combatantId: monster, revealed: true }),
    ).rejects.toThrow('Solo el Master');
    await expect(
      w.p1.as.mutation(api.campaigns.setShowMonsterAc, { campaignId: w.campaignId, value: true }),
    ).rejects.toThrow('Solo el Master');
    await expect(
      w.p1.as.mutation(api.campaigns.addPlayer, {
        campaignId: w.campaignId,
        userId: w.outsider.userId,
      }),
    ).rejects.toThrow('Solo el Master');
    await expect(
      w.p1.as.mutation(api.encounters.create, { campaignId: w.campaignId, name: 'X' }),
    ).rejects.toThrow('Solo el Master');
  });

  test('un usuario no puede modificar el personaje de otro', async () => {
    const w = await world();
    await expect(
      w.p2.as.mutation(api.characters.update, {
        characterId: w.characterId,
        name: 'Robado',
        hp: 1,
      }),
    ).rejects.toThrow('no es tuyo');
    await expect(
      w.master.as.mutation(api.characters.update, { characterId: w.characterId, hp: 1 }),
    ).rejects.toThrow('no es tuyo');
    await expect(
      w.p2.as.mutation(api.campaigns.linkCharacter, {
        campaignId: w.campaignId,
        characterId: w.characterId,
      }),
    ).rejects.toThrow('no es tuyo');
    const ch = await w.t.run((ctx) => ctx.db.get('characters', w.characterId));
    expect(ch).toMatchObject({ name: 'Ana la Bardo', hp: 20 });
    // El dueño sí puede.
    await w.p1.as.mutation(api.characters.update, { characterId: w.characterId, hp: 5 });
    expect((await w.t.run((ctx) => ctx.db.get('characters', w.characterId)))?.hp).toBe(5);
  });
});

describe('límites (§15)', () => {
  test('el 7.º jugador se rechaza en el servidor', async () => {
    const { makeUser } = setupTest();
    const master = await makeUser('Master');
    const campaignId = await master.as.mutation(api.campaigns.create, { name: 'Llena' });
    for (let i = 1; i <= 6; i++) {
      const u = await makeUser(`J${i}`);
      await master.as.mutation(api.campaigns.addPlayer, { campaignId, userId: u.userId });
    }
    const seventh = await makeUser('J7');
    await expect(
      master.as.mutation(api.campaigns.addPlayer, { campaignId, userId: seventh.userId }),
    ).rejects.toThrow('máximo de 6 jugadores');
  });

  test('el combatiente 26 se rechaza en el servidor', async () => {
    const w = await world(); // ya hay 1 PJ
    for (let i = 2; i <= 25; i++) await addMonster(w, `Esbirro ${i}`);
    await expect(addMonster(w, 'Esbirro 26')).rejects.toThrow('máximo de 25 combatientes');
    const mv = await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId });
    expect(mv.combatants).toHaveLength(25);
  });

  test('el monstruo 201 del bestiario se rechaza en el servidor', async () => {
    const { t, makeUser } = setupTest();
    const owner = await makeUser('Dueño');
    await t.run(async (ctx) => {
      for (let i = 0; i < 200; i++) {
        await ctx.db.insert('monsters', {
          ownerId: owner.userId,
          source: 'custom',
          name: `M${i}`,
          type: 'x',
          cr: '0',
          ac: 10,
          hp: 1,
          speed: '30',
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
      owner.as.mutation(api.monsters.create, { name: 'M200', ac: 10, hp: 5 }),
    ).rejects.toThrow('máximo de 200 monstruos');
    // Otro usuario no se ve afectado.
    const other = await makeUser('Otro');
    await expect(
      other.as.mutation(api.monsters.create, { name: 'Libre', ac: 10, hp: 5 }),
    ).resolves.toBeTruthy();
  });

  test('un token subido de más de 5 MB se rechaza; uno de 5 MB o menos se acepta', async () => {
    const { t, makeUser } = setupTest();
    const owner = await makeUser('Dueño');
    const characterId = await owner.as.mutation(api.characters.create, {
      name: 'Pj',
      hpMax: 10,
      ac: 10,
    });
    const big: Id<'_storage'> = await t.run((ctx) =>
      ctx.storage.store(new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: 'image/png' })),
    );
    await expect(
      owner.as.mutation(api.characters.setToken, {
        characterId,
        token: { kind: 'upload', storageId: big },
      }),
    ).rejects.toThrow('más de 5 MB');
    expect((await t.run((ctx) => ctx.db.get('characters', characterId)))?.token).toBeUndefined();

    const ok: Id<'_storage'> = await t.run((ctx) =>
      ctx.storage.store(new Blob([new Uint8Array(5 * 1024 * 1024)], { type: 'image/png' })),
    );
    await owner.as.mutation(api.characters.setToken, {
      characterId,
      token: { kind: 'upload', storageId: ok },
    });
    expect((await t.run((ctx) => ctx.db.get('characters', characterId)))?.token).toEqual({
      kind: 'upload',
      storageId: ok,
    });

    const notImage: Id<'_storage'> = await t.run((ctx) =>
      ctx.storage.store(new Blob(['hola'], { type: 'text/plain' })),
    );
    await expect(
      owner.as.mutation(api.characters.setToken, {
        characterId,
        token: { kind: 'upload', storageId: notImage },
      }),
    ).rejects.toThrow('imagen');
  });
});
