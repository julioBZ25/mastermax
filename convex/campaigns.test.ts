import { describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { INVITE_ALPHABET, isInviteCode, normalizeCode } from './rules/codes';
import { campaignOf, makeCharacter, nameUsers, setupTest } from './test.setup';

type Setup = ReturnType<typeof setupTest>;

async function world() {
  const { t, makeUser } = setupTest();
  const master = await makeUser('Master');
  const ana = await makeUser('Ana');
  const beto = await makeUser('Beto');
  const outsider = await makeUser('Intruso');
  await nameUsers(master, ana, beto, outsider);
  const campaignId = await master.as.mutation(api.campaigns.create, { name: '  Mesa  ' });
  const info = await campaignOf(master, campaignId);
  return { t, makeUser, master, ana, beto, outsider, campaignId, code: info.inviteCode! };
}

async function storeImage(t: Setup['t'], bytes = 100, type = 'image/webp') {
  return (await t.run((ctx) =>
    ctx.storage.store(new Blob([new Uint8Array(bytes)], { type })),
  )) as Id<'_storage'>;
}

describe('crear, renombrar y borrar', () => {
  test('crea con nombre recortado, imagen opcional y código de invitación', async () => {
    const { t, master, campaignId } = await world();
    const info = await campaignOf(master, campaignId);
    expect(info).toMatchObject({ name: 'Mesa', role: 'master', showMonsterAc: false });
    expect(info.imageUrl).toBeNull();
    expect(isInviteCode(info.inviteCode!)).toBe(true);

    const image = await storeImage(t);
    const withImage = await master.as.mutation(api.campaigns.create, { name: 'Con imagen', image });
    const got = await campaignOf(master, withImage);
    expect(got.imageUrl).toMatch(/^https?:/);
  });

  test('valida nombre (1 a 60) e imagen (tipo y peso)', async () => {
    const { t, master } = await world();
    await expect(master.as.mutation(api.campaigns.create, { name: '   ' })).rejects.toThrow(
      /entre 1 y 60/,
    );
    await expect(
      master.as.mutation(api.campaigns.create, { name: 'x'.repeat(61) }),
    ).rejects.toThrow(/entre 1 y 60/);
    await master.as.mutation(api.campaigns.create, { name: 'x'.repeat(60) });
    const pdf = await storeImage(t, 100, 'application/pdf');
    await expect(
      master.as.mutation(api.campaigns.create, { name: 'A', image: pdf }),
    ).rejects.toThrow(/imagen/);
    const big = await storeImage(t, 5 * 1024 * 1024 + 1);
    await expect(
      master.as.mutation(api.campaigns.create, { name: 'A', image: big }),
    ).rejects.toThrow(/5 MB/);
  });

  test('el Master renombra, cambia y quita la imagen (el archivo anterior se borra)', async () => {
    const { t, master, campaignId } = await world();
    await master.as.mutation(api.campaigns.rename, { campaignId, name: ' Nueva ' });
    const first = await storeImage(t);
    await master.as.mutation(api.campaigns.setImage, { campaignId, image: first });
    const second = await storeImage(t);
    await master.as.mutation(api.campaigns.setImage, { campaignId, image: second });
    expect(await t.run((ctx) => ctx.db.system.get('_storage', first))).toBeNull();
    const info = await campaignOf(master, campaignId);
    expect(info.name).toBe('Nueva');
    expect(info.imageUrl).not.toBeNull();
    await master.as.mutation(api.campaigns.setImage, { campaignId, image: null });
    expect(await t.run((ctx) => ctx.db.system.get('_storage', second))).toBeNull();
    expect((await campaignOf(master, campaignId)).imageUrl).toBeNull();
  });

  test('borrar la campaña lo borra todo menos los personajes de los jugadores', async () => {
    const { t, master, ana, campaignId, code } = await world();
    const image = await storeImage(t);
    await master.as.mutation(api.campaigns.setImage, { campaignId, image });
    await ana.as.mutation(api.campaigns.joinByInvite, { code });
    const characterId = await makeCharacter(ana, 'Thorek');
    await ana.as.mutation(api.campaigns.linkCharacter, { campaignId, characterId });
    const sessionId = await master.as.mutation(api.sessions.open, { campaignId });
    const sessionCode = (await master.as.query(api.sessions.get, { sessionId: sessionId }))!.code!;
    await ana.as.mutation(api.sessions.join, { code: sessionCode, characterId });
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

    await expect(ana.as.mutation(api.campaigns.remove, { campaignId })).rejects.toThrow(
      /Solo el Master/,
    );
    expect(await master.as.mutation(api.campaigns.remove, { campaignId })).toEqual({ done: true });

    const left = await t.run(async (ctx) => ({
      campaigns: await ctx.db.query('campaigns').collect(),
      members: await ctx.db.query('campaignMembers').collect(),
      links: await ctx.db.query('campaignCharacters').collect(),
      sessions: await ctx.db.query('sessions').collect(),
      rows: await ctx.db.query('sessionPlayers').collect(),
      encounters: await ctx.db.query('encounters').collect(),
      combatants: await ctx.db.query('combatants').collect(),
      character: await ctx.db.get('characters', characterId),
      image: await ctx.db.system.get('_storage', image),
    }));
    expect(left.campaigns).toHaveLength(0);
    expect(left.members).toHaveLength(0);
    expect(left.links).toHaveLength(0);
    expect(left.sessions).toHaveLength(0);
    expect(left.rows).toHaveLength(0);
    expect(left.encounters).toHaveLength(0);
    expect(left.combatants).toHaveLength(0);
    expect(left.image).toBeNull();
    expect(left.character).not.toBeNull();
  });

  test('ajustes solo del Master', async () => {
    const { ana, outsider, master, campaignId, code } = await world();
    await ana.as.mutation(api.campaigns.joinByInvite, { code });
    for (const who of [ana, outsider]) {
      await expect(
        who.as.mutation(api.campaigns.rename, { campaignId, name: 'X' }),
      ).rejects.toThrow();
      await expect(
        who.as.mutation(api.campaigns.setShowMonsterAc, { campaignId, value: true }),
      ).rejects.toThrow();
      await expect(
        who.as.mutation(api.campaigns.regenerateInviteCode, { campaignId }),
      ).rejects.toThrow();
      await expect(
        who.as.mutation(api.campaigns.setImage, { campaignId, image: null }),
      ).rejects.toThrow();
    }
    await master.as.mutation(api.campaigns.setShowMonsterAc, { campaignId, value: true });
    expect((await campaignOf(ana, campaignId)).showMonsterAc).toBe(true);
  });
});

describe('código de invitación', () => {
  test('8 caracteres sin 0/O/1/I/L y único', async () => {
    expect(INVITE_ALPHABET).toHaveLength(31);
    expect(INVITE_ALPHABET).not.toMatch(/[01OIL]/);
    const { master } = await world();
    const codes = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const id = await master.as.mutation(api.campaigns.create, { name: `C${i}` });
      const code = (await campaignOf(master, id)).inviteCode!;
      expect(code).toMatch(/^[2-9A-HJKMNP-Z]{8}$/);
      codes.add(code);
    }
    expect(codes.size).toBe(40);
  });

  test('regenerar invalida el código anterior', async () => {
    const { master, ana, campaignId, code } = await world();
    const next = await master.as.mutation(api.campaigns.regenerateInviteCode, { campaignId });
    expect(next).not.toBe(code);
    expect(isInviteCode(next)).toBe(true);
    await expect(ana.as.mutation(api.campaigns.joinByInvite, { code })).rejects.toThrow(
      /no existe/,
    );
    expect(await ana.as.query(api.campaigns.previewInvite, { code })).toBeNull();
    await ana.as.mutation(api.campaigns.joinByInvite, { code: next });
  });

  test('el código se acepta en minúsculas, con espacios o guiones', async () => {
    const { ana, code, campaignId } = await world();
    expect(normalizeCode(' ab-cd ef ')).toBe('ABCDEF');
    const messy = `${code.slice(0, 4).toLowerCase()}-${code.slice(4)}`;
    const preview = await ana.as.query(api.campaigns.previewInvite, { code: messy });
    expect(preview).toMatchObject({ campaignId, name: 'Mesa', state: 'ok' });
  });

  test('solo el Master ve el código; el jugador no', async () => {
    const { ana, code, campaignId } = await world();
    await ana.as.mutation(api.campaigns.joinByInvite, { code });
    expect((await campaignOf(ana, campaignId)).inviteCode).toBeNull();
  });
});

describe('unirse, salir y quitar', () => {
  test('reglas: el Master no, duplicado no, el 7.º jugador no', async () => {
    const { master, ana, makeUser, campaignId, code } = await world();
    expect(await master.as.query(api.campaigns.previewInvite, { code })).toMatchObject({
      state: 'master',
    });
    await expect(master.as.mutation(api.campaigns.joinByInvite, { code })).rejects.toThrow(
      /eres el Master/i,
    );
    await ana.as.mutation(api.campaigns.joinByInvite, { code });
    await expect(ana.as.mutation(api.campaigns.joinByInvite, { code })).rejects.toThrow(/Ya estás/);
    expect(await ana.as.query(api.campaigns.previewInvite, { code })).toMatchObject({
      state: 'member',
    });
    for (let i = 2; i <= 6; i++) {
      const u = await makeUser(`J${i}`);
      await u.as.mutation(api.campaigns.joinByInvite, { code });
    }
    const seventh = await makeUser('J7');
    expect(await seventh.as.query(api.campaigns.previewInvite, { code })).toMatchObject({
      state: 'full',
    });
    await expect(seventh.as.mutation(api.campaigns.joinByInvite, { code })).rejects.toThrow(
      /máximo de 6/,
    );
    const info = await campaignOf(master, campaignId);
    expect(info.members.filter((m) => m.role === 'player')).toHaveLength(6);
  });

  test('sin sesión o con un código inexistente se rechaza', async () => {
    const { t, ana } = await world();
    await expect(t.mutation(api.campaigns.joinByInvite, { code: 'AAAAAAAA' })).rejects.toThrow(
      /iniciar sesión/,
    );
    await expect(ana.as.mutation(api.campaigns.joinByInvite, { code: 'AAAAAAAA' })).rejects.toThrow(
      /no existe/,
    );
    await expect(ana.as.mutation(api.campaigns.joinByInvite, { code: 'ABC' })).rejects.toThrow(
      /no existe/,
    );
  });

  test('un no miembro no puede leer la campaña', async () => {
    const { outsider, campaignId } = await world();
    expect(await outsider.as.query(api.campaigns.get, { campaignId })).toBeNull();
    expect(await outsider.as.query(api.campaigns.get, { campaignId: 'basura' })).toBeNull();
  });

  test('el jugador sale de la campaña: pierde vínculos y su fila en la sesión abierta', async () => {
    const { t, master, ana, campaignId, code } = await world();
    await ana.as.mutation(api.campaigns.joinByInvite, { code });
    const characterId = await makeCharacter(ana, 'Thorek');
    await ana.as.mutation(api.campaigns.linkCharacter, { campaignId, characterId });
    const sessionId = await master.as.mutation(api.sessions.open, { campaignId });
    const sessionCode = (await master.as.query(api.sessions.get, { sessionId }))!.code!;
    await ana.as.mutation(api.sessions.join, { code: sessionCode, characterId });

    await expect(master.as.mutation(api.campaigns.leave, { campaignId })).rejects.toThrow(
      /Master no puede salir/,
    );
    await ana.as.mutation(api.campaigns.leave, { campaignId });
    const left = await t.run(async (ctx) => ({
      links: await ctx.db.query('campaignCharacters').collect(),
      rows: await ctx.db.query('sessionPlayers').collect(),
      character: await ctx.db.get('characters', characterId),
    }));
    expect(left.links).toHaveLength(0);
    expect(left.rows).toHaveLength(0);
    expect(left.character).not.toBeNull();
    expect(await ana.as.query(api.campaigns.get, { campaignId })).toBeNull();
  });

  test('quitar a un miembro: solo el Master, y borra vínculos y filas de sesión', async () => {
    const { t, master, ana, beto, campaignId, code } = await world();
    await ana.as.mutation(api.campaigns.joinByInvite, { code });
    await beto.as.mutation(api.campaigns.joinByInvite, { code });
    const anaChar = await makeCharacter(ana, 'Thorek');
    const betoChar = await makeCharacter(beto, 'Lía');
    await ana.as.mutation(api.campaigns.linkCharacter, { campaignId, characterId: anaChar });
    await beto.as.mutation(api.campaigns.linkCharacter, { campaignId, characterId: betoChar });
    const sessionId = await master.as.mutation(api.sessions.open, { campaignId });
    const sessionCode = (await master.as.query(api.sessions.get, { sessionId }))!.code!;
    await ana.as.mutation(api.sessions.join, { code: sessionCode, characterId: anaChar });
    await beto.as.mutation(api.sessions.join, { code: sessionCode, characterId: betoChar });

    await expect(
      beto.as.mutation(api.campaigns.removeMember, { campaignId, userId: ana.userId }),
    ).rejects.toThrow(/Solo el Master/);
    await expect(
      master.as.mutation(api.campaigns.removeMember, { campaignId, userId: master.userId }),
    ).rejects.toThrow(/No puedes quitar al Master/);
    await master.as.mutation(api.campaigns.removeMember, { campaignId, userId: ana.userId });

    const left = await t.run(async (ctx) => ({
      members: await ctx.db.query('campaignMembers').collect(),
      links: await ctx.db.query('campaignCharacters').collect(),
      rows: await ctx.db.query('sessionPlayers').collect(),
    }));
    expect(left.members.map((m) => m.userId).sort()).toEqual([master.userId, beto.userId].sort());
    expect(left.links.map((l) => l.characterId)).toEqual([betoChar]);
    expect(left.rows.map((r) => r.userId)).toEqual([beto.userId]);
    expect(await ana.as.query(api.campaigns.get, { campaignId })).toBeNull();
  });
});

describe('vincular personajes y visibilidad', () => {
  test('solo personajes completos y propios; el Master no vincula', async () => {
    const { master, ana, beto, outsider, campaignId, code } = await world();
    await ana.as.mutation(api.campaigns.joinByInvite, { code });
    await beto.as.mutation(api.campaigns.joinByInvite, { code });
    const draft = await makeCharacter(ana, 'Borrador', false);
    const done = await makeCharacter(ana, 'Terminado');
    await expect(
      ana.as.mutation(api.campaigns.linkCharacter, { campaignId, characterId: draft }),
    ).rejects.toThrow(/Termina el personaje/);
    await expect(
      beto.as.mutation(api.campaigns.linkCharacter, { campaignId, characterId: done }),
    ).rejects.toThrow(/no es tuyo/);
    await expect(
      outsider.as.mutation(api.campaigns.linkCharacter, { campaignId, characterId: done }),
    ).rejects.toThrow();
    const masterChar = await makeCharacter(master, 'PJ del Master');
    await expect(
      master.as.mutation(api.campaigns.linkCharacter, { campaignId, characterId: masterChar }),
    ).rejects.toThrow(/Master no puede vincular/);

    const a = await ana.as.mutation(api.campaigns.linkCharacter, { campaignId, characterId: done });
    const b = await ana.as.mutation(api.campaigns.linkCharacter, { campaignId, characterId: done });
    expect(b).toBe(a);
    // Varios personajes a la vez.
    const second = await makeCharacter(ana, 'Segundo');
    await ana.as.mutation(api.campaigns.linkCharacter, { campaignId, characterId: second });
    const info = await campaignOf(ana, campaignId);
    expect(info.characters.map((c) => c.name).sort()).toEqual(['Segundo', 'Terminado']);

    await ana.as.mutation(api.campaigns.unlinkCharacter, { campaignId, characterId: done });
    await expect(
      beto.as.mutation(api.campaigns.unlinkCharacter, { campaignId, characterId: second }),
    ).rejects.toThrow(/no es tuyo/);
    expect((await campaignOf(ana, campaignId)).characters.map((c) => c.name)).toEqual(['Segundo']);
  });

  test('el Master ve la hoja completa; otro jugador solo la información pública; un ajeno nada', async () => {
    const { master, ana, beto, outsider, campaignId, code } = await world();
    await ana.as.mutation(api.campaigns.joinByInvite, { code });
    await beto.as.mutation(api.campaigns.joinByInvite, { code });
    const characterId = await makeCharacter(ana, 'Thorek');
    const unlinked = await makeCharacter(ana, 'Sin vincular');
    await ana.as.mutation(api.campaigns.linkCharacter, { campaignId, characterId });

    // Master: hoja completa, sin ser el dueño.
    const full = await master.as.query(api.characters.get, { characterId });
    expect(full).toMatchObject({ name: 'Thorek', isOwner: false, hpMax: 30, ac: 16 });
    // Dueño: igual, con isOwner.
    expect(await ana.as.query(api.characters.get, { characterId })).toMatchObject({
      isOwner: true,
    });
    // Personaje sin vincular: el Master no lo ve.
    expect(await master.as.query(api.characters.get, { characterId: unlinked })).toBeNull();
    // Otro jugador y un ajeno: nada de la hoja.
    expect(await beto.as.query(api.characters.get, { characterId })).toBeNull();
    expect(await outsider.as.query(api.characters.get, { characterId })).toBeNull();

    // Información pública para el co-jugador: sin PV, CA ni hoja.
    const info = await campaignOf(beto, campaignId);
    expect(info.characters).toHaveLength(1);
    const json = JSON.stringify(info.characters[0]);
    expect(info.characters[0]).toMatchObject({
      name: 'Thorek',
      species: 'Enano',
      level: 3,
      ownerName: 'Ana',
      isMine: false,
    });
    for (const key of ['"hp"', '"hpMax"', '"ac"', 'abilities', 'features', 'attacks']) {
      expect(json).not.toContain(key);
    }
    expect(await outsider.as.query(api.campaigns.get, { campaignId })).toBeNull();
  });

  test('un Master de otra campaña no ve personajes que no están en la suya', async () => {
    const { makeUser, ana, campaignId, code } = await world();
    const otherMaster = await makeUser('Otro Master');
    await otherMaster.as.mutation(api.campaigns.create, { name: 'Otra' });
    await ana.as.mutation(api.campaigns.joinByInvite, { code });
    const characterId = await makeCharacter(ana, 'Thorek');
    await ana.as.mutation(api.campaigns.linkCharacter, { campaignId, characterId });
    expect(await otherMaster.as.query(api.characters.get, { characterId })).toBeNull();
  });

  test('listMine muestra rol, imagen y sesión abierta', async () => {
    const { t, master, ana, campaignId, code } = await world();
    await ana.as.mutation(api.campaigns.joinByInvite, { code });
    expect(await ana.as.query(api.campaigns.listMine, {})).toMatchObject([
      { role: 'player', hasOpenSession: false, imageUrl: null },
    ]);
    const image = await storeImage(t);
    await master.as.mutation(api.campaigns.setImage, { campaignId, image });
    await master.as.mutation(api.sessions.open, { campaignId });
    const mine = await ana.as.query(api.campaigns.listMine, {});
    expect(mine[0]?.hasOpenSession).toBe(true);
    expect(mine[0]?.imageUrl).toMatch(/^https?:/);
  });
});
