import { describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import { SESSION_ALPHABET, isSessionCode } from './rules/codes';
import { campaignOf, makeCharacter, nameUsers, setupTest } from './test.setup';

async function world() {
  const { t, makeUser } = setupTest();
  const master = await makeUser('Master');
  const ana = await makeUser('Ana');
  const beto = await makeUser('Beto');
  await nameUsers(master, ana, beto);
  const campaignId = await master.as.mutation(api.campaigns.create, { name: 'Mesa' });
  const invite = (await campaignOf(master, campaignId)).inviteCode!;
  return { t, makeUser, master, ana, beto, campaignId, invite };
}

async function openSession(w: Awaited<ReturnType<typeof world>>) {
  const sessionId = await w.master.as.mutation(api.sessions.open, { campaignId: w.campaignId });
  const lobby = await w.master.as.query(api.sessions.get, { sessionId });
  return { sessionId, code: lobby!.code! };
}

describe('abrir y cerrar', () => {
  test('el código tiene 6 caracteres sin 0/O/1/I y solo hay una sesión abierta', async () => {
    expect(SESSION_ALPHABET).toHaveLength(32);
    expect(SESSION_ALPHABET).not.toMatch(/[01OI]/);
    const w = await world();
    const { sessionId, code } = await openSession(w);
    expect(code).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);
    expect(isSessionCode(code)).toBe(true);
    // Abrir otra vez devuelve la misma.
    expect(await w.master.as.mutation(api.sessions.open, { campaignId: w.campaignId })).toBe(
      sessionId,
    );
    const open = await w.t.run((ctx) => ctx.db.query('sessions').collect());
    expect(open).toHaveLength(1);
  });

  test('códigos únicos entre sesiones abiertas de campañas distintas', async () => {
    const w = await world();
    const codes = new Set<string>();
    for (let i = 0; i < 30; i++) {
      const id = await w.master.as.mutation(api.campaigns.create, { name: `C${i}` });
      const sid = await w.master.as.mutation(api.sessions.open, { campaignId: id });
      codes.add((await w.master.as.query(api.sessions.get, { sessionId: sid }))!.code!);
    }
    expect(codes.size).toBe(30);
  });

  test('cerrar: estado closed y closedAt; luego se puede abrir otra y el código viejo ya no sirve', async () => {
    const w = await world();
    const { sessionId, code } = await openSession(w);
    await w.master.as.mutation(api.sessions.close, { sessionId });
    const doc = await w.t.run((ctx) => ctx.db.get('sessions', sessionId));
    expect(doc?.status).toBe('closed');
    expect(typeof doc?.closedAt).toBe('number');
    expect(await w.ana.as.query(api.sessions.previewByCode, { code })).toBeNull();
    const next = await w.master.as.mutation(api.sessions.open, { campaignId: w.campaignId });
    expect(next).not.toBe(sessionId);
  });

  test('un jugador o un ajeno no puede abrir ni cerrar', async () => {
    const w = await world();
    await w.ana.as.mutation(api.campaigns.joinByInvite, { code: w.invite });
    await expect(
      w.ana.as.mutation(api.sessions.open, { campaignId: w.campaignId }),
    ).rejects.toThrow(/Solo el Master/);
    await expect(
      w.beto.as.mutation(api.sessions.open, { campaignId: w.campaignId }),
    ).rejects.toThrow();
    const { sessionId } = await openSession(w);
    await expect(w.ana.as.mutation(api.sessions.close, { sessionId })).rejects.toThrow(
      /Solo el Master/,
    );
    await expect(w.beto.as.mutation(api.sessions.close, { sessionId })).rejects.toThrow();
    expect((await w.t.run((ctx) => ctx.db.get('sessions', sessionId)))?.status).toBe('open');
  });
});

describe('entrar a la sesión', () => {
  test('flujo completo: no miembro, se une a la campaña, vincula el personaje al elegirlo', async () => {
    const w = await world();
    const { sessionId, code } = await openSession(w);
    const characterId = await makeCharacter(w.ana, 'Thorek');

    const preview = await w.ana.as.query(api.sessions.previewByCode, { code: code.toLowerCase() });
    expect(preview).toMatchObject({
      sessionId,
      campaignName: 'Mesa',
      role: null,
      full: false,
      linkedCharacterIds: [],
    });
    // Sin ser miembro no puede entrar.
    await expect(w.ana.as.mutation(api.sessions.join, { code, characterId })).rejects.toThrow(
      /acceso/,
    );
    await w.ana.as.mutation(api.sessions.joinCampaign, { code });
    await w.ana.as.mutation(api.sessions.join, {
      code: ` ${code.slice(0, 3)}-${code.slice(3)} `,
      characterId,
    });

    // Se vinculó solo.
    const info = await campaignOf(w.ana, w.campaignId);
    expect(info.characters.map((c) => c._id)).toEqual([characterId]);
    const lobby = await w.master.as.query(api.sessions.get, { sessionId });
    expect(lobby?.players).toMatchObject([
      { characterName: 'Thorek', playerName: 'Ana', userId: w.ana.userId },
    ]);
    expect(typeof lobby?.players[0]?.lastSeen).toBe('number');
  });

  test('personajes borrador no entran; el de otro tampoco; el Master no entra como jugador', async () => {
    const w = await world();
    await w.ana.as.mutation(api.campaigns.joinByInvite, { code: w.invite });
    await w.beto.as.mutation(api.campaigns.joinByInvite, { code: w.invite });
    const { code } = await openSession(w);
    const draft = await makeCharacter(w.ana, 'Borrador', false);
    await expect(
      w.ana.as.mutation(api.sessions.join, { code, characterId: draft }),
    ).rejects.toThrow(/Termina el personaje/);
    const anaChar = await makeCharacter(w.ana, 'Thorek');
    await expect(
      w.beto.as.mutation(api.sessions.join, { code, characterId: anaChar }),
    ).rejects.toThrow(/no es tuyo/);
    const masterChar = await makeCharacter(w.master, 'PJ');
    await expect(
      w.master.as.mutation(api.sessions.join, { code, characterId: masterChar }),
    ).rejects.toThrow(/Eres el Master/);
    expect(await w.master.as.query(api.sessions.previewByCode, { code })).toMatchObject({
      role: 'master',
    });
  });

  test('un código inexistente o de una sesión cerrada se rechaza', async () => {
    const w = await world();
    await w.ana.as.mutation(api.campaigns.joinByInvite, { code: w.invite });
    const characterId = await makeCharacter(w.ana, 'Thorek');
    await expect(
      w.ana.as.mutation(api.sessions.join, { code: 'AAAAAA', characterId }),
    ).rejects.toThrow(/no existe o ya terminó/);
    const { sessionId, code } = await openSession(w);
    await w.master.as.mutation(api.sessions.close, { sessionId });
    await expect(w.ana.as.mutation(api.sessions.join, { code, characterId })).rejects.toThrow(
      /no existe o ya terminó/,
    );
    await expect(w.ana.as.mutation(api.sessions.joinCampaign, { code })).rejects.toThrow(
      /no existe o ya terminó/,
    );
  });

  test('un usuario ocupa un solo lugar y un personaje no lo usan dos usuarios', async () => {
    const w = await world();
    await w.ana.as.mutation(api.campaigns.joinByInvite, { code: w.invite });
    await w.beto.as.mutation(api.campaigns.joinByInvite, { code: w.invite });
    const { sessionId, code } = await openSession(w);
    const a1 = await makeCharacter(w.ana, 'Uno');
    const a2 = await makeCharacter(w.ana, 'Dos');
    await w.ana.as.mutation(api.sessions.join, { code, characterId: a1 });
    // Cambiar de personaje reemplaza la fila, no la duplica.
    await w.ana.as.mutation(api.sessions.join, { code, characterId: a2 });
    const lobby = await w.master.as.query(api.sessions.get, { sessionId });
    expect(lobby?.players.map((p) => p.characterName)).toEqual(['Dos']);

    // Otro usuario no puede usar un personaje que ya está en la sesión (aunque lo tenga a su nombre).
    await w.t.run(async (ctx) => {
      await ctx.db.patch('characters', a2, { ownerId: w.beto.userId });
    });
    await expect(w.beto.as.mutation(api.sessions.join, { code, characterId: a2 })).rejects.toThrow(
      /Otro jugador ya está usando/,
    );
    const preview = await w.beto.as.query(api.sessions.previewByCode, { code });
    expect(preview?.takenCharacterIds).toEqual([a2]);
  });

  test('salir de la sesión borra solo su fila; el jugador sigue en la campaña', async () => {
    const w = await world();
    await w.ana.as.mutation(api.campaigns.joinByInvite, { code: w.invite });
    await w.beto.as.mutation(api.campaigns.joinByInvite, { code: w.invite });
    const { sessionId, code } = await openSession(w);
    const a = await makeCharacter(w.ana, 'Ana PJ');
    const b = await makeCharacter(w.beto, 'Beto PJ');
    await w.ana.as.mutation(api.sessions.join, { code, characterId: a });
    await w.beto.as.mutation(api.sessions.join, { code, characterId: b });
    await w.ana.as.mutation(api.sessions.leave, { sessionId });
    const lobby = await w.ana.as.query(api.sessions.get, { sessionId });
    expect(lobby?.viewerInSession).toBe(false);
    expect(lobby?.players.map((p) => p.characterName)).toEqual(['Beto PJ']);
    expect((await campaignOf(w.ana, w.campaignId)).role).toBe('player');
  });

  test('desvincular el personaje saca al jugador de la sesión abierta', async () => {
    const w = await world();
    await w.ana.as.mutation(api.campaigns.joinByInvite, { code: w.invite });
    const { sessionId, code } = await openSession(w);
    const a = await makeCharacter(w.ana, 'Ana PJ');
    await w.ana.as.mutation(api.sessions.join, { code, characterId: a });
    await w.ana.as.mutation(api.campaigns.unlinkCharacter, {
      campaignId: w.campaignId,
      characterId: a,
    });
    expect((await w.master.as.query(api.sessions.get, { sessionId }))?.players).toHaveLength(0);
  });

  test('con 6 jugadores en la campaña, el 7.º no puede entrar ni por el código de sesión', async () => {
    const w = await world();
    const { code } = await openSession(w);
    for (let i = 1; i <= 6; i++) {
      const u = await w.makeUser(`J${i}`);
      await u.as.mutation(api.sessions.joinCampaign, { code });
      const c = await makeCharacter(u, `PJ${i}`);
      await u.as.mutation(api.sessions.join, { code, characterId: c });
    }
    const seventh = await w.makeUser('J7');
    expect(await seventh.as.query(api.sessions.previewByCode, { code })).toMatchObject({
      full: true,
    });
    await expect(seventh.as.mutation(api.sessions.joinCampaign, { code })).rejects.toThrow(
      /máximo de 6/,
    );
    const lobby = await w.master.as.query(api.sessions.get, {
      sessionId: (await openSession(w)).sessionId,
    });
    expect(lobby?.players).toHaveLength(6);
  });
});

describe('lobby y presencia', () => {
  test('el heartbeat actualiza lastSeen (jugador) y masterLastSeen (Master)', async () => {
    const w = await world();
    await w.ana.as.mutation(api.campaigns.joinByInvite, { code: w.invite });
    const { sessionId, code } = await openSession(w);
    const a = await makeCharacter(w.ana, 'Ana PJ');
    await w.ana.as.mutation(api.sessions.join, { code, characterId: a });
    await w.t.run(async (ctx) => {
      const row = await ctx.db.query('sessionPlayers').first();
      await ctx.db.patch('sessionPlayers', row!._id, { lastSeen: 1 });
      await ctx.db.patch('sessions', sessionId, { masterLastSeen: 1 });
    });
    await w.ana.as.mutation(api.sessions.heartbeat, { sessionId });
    let lobby = await w.ana.as.query(api.sessions.get, { sessionId });
    expect(lobby?.players[0]?.lastSeen).toBeGreaterThan(1_000_000);
    expect(lobby?.masterLastSeen).toBe(1);
    await w.master.as.mutation(api.sessions.heartbeat, { sessionId });
    lobby = await w.master.as.query(api.sessions.get, { sessionId });
    expect(lobby?.masterLastSeen).toBeGreaterThan(1_000_000);
  });

  test('el heartbeat de un ajeno falla y el de quien salió no crea filas', async () => {
    const w = await world();
    const outsider = await w.makeUser('Intruso');
    await w.ana.as.mutation(api.campaigns.joinByInvite, { code: w.invite });
    const { sessionId } = await openSession(w);
    await expect(outsider.as.mutation(api.sessions.heartbeat, { sessionId })).rejects.toThrow();
    await w.ana.as.mutation(api.sessions.heartbeat, { sessionId });
    expect(await w.t.run((ctx) => ctx.db.query('sessionPlayers').collect())).toHaveLength(0);
  });

  test('visibilidad del lobby: código solo para el Master, nada para un ajeno', async () => {
    const w = await world();
    const outsider = await w.makeUser('Intruso');
    await w.ana.as.mutation(api.campaigns.joinByInvite, { code: w.invite });
    const { sessionId, code } = await openSession(w);
    expect((await w.master.as.query(api.sessions.get, { sessionId }))?.code).toBe(code);
    const asPlayer = await w.ana.as.query(api.sessions.get, { sessionId });
    expect(asPlayer?.code).toBeNull();
    expect(asPlayer?.role).toBe('player');
    expect(await outsider.as.query(api.sessions.get, { sessionId })).toBeNull();
    expect(await w.ana.as.query(api.sessions.get, { sessionId: 'basura' })).toBeNull();
  });

  test('cerrada: el jugador la ve cerrada y el heartbeat no cambia nada', async () => {
    const w = await world();
    await w.ana.as.mutation(api.campaigns.joinByInvite, { code: w.invite });
    const { sessionId } = await openSession(w);
    await w.master.as.mutation(api.sessions.close, { sessionId });
    expect((await w.ana.as.query(api.sessions.get, { sessionId }))?.status).toBe('closed');
    await w.ana.as.mutation(api.sessions.heartbeat, { sessionId });
  });
});
