import { afterEach, describe, expect, test, vi } from 'vitest';
import { api } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { setTestRng } from './lib/combat/rng';
import { byName, combatWorld, idOf, startRounds, type CombatWorld } from './test.combat';
import { makeCharacter } from './test.setup';

/** §6.13 atacado desde fuera: secretos (§7), permisos, números, orden y borrados. */

afterEach(() => {
  setTestRng(null);
  vi.useRealTimers();
});

type User = CombatWorld['ana'];
type Sheet = Partial<Doc<'characters'>>;
type Die = 'd6' | 'd8' | 'd10' | 'd12';

const LYRA: Sheet = {
  classes: [{ name: 'Guerrero', level: 5 }],
  abilities: { str: 8, dex: 14, con: 14, int: 10, wis: 12, cha: 16 },
  hp: 10,
  hpMax: 40,
  hpTemp: 4,
  hitDice: { d10: { total: 3, used: 1 }, d6: { total: 2, used: 0 } },
  slots: { '1': { total: 4, used: 3 }, '2': { total: 2, used: 1 } },
};
// Números raros, para reconocerlos si se filtran.
const THORIN: Sheet = {
  classes: [{ name: 'Guerrero', level: 17 }],
  abilities: { str: 16, dex: 10, con: 20, int: 10, wis: 10, cha: 10 },
  hp: 613,
  hpMax: 937,
  hpTemp: 71,
  hitDice: { d12: { total: 83, used: 29 } },
  slots: { '7': { total: 97, used: 89 } },
};

async function world() {
  const w = await combatWorld();
  await patchSheet(w, w.lyraId, LYRA);
  await patchSheet(w, w.thorinId, THORIN);
  return w;
}

const patchSheet = (w: CombatWorld, id: Id<'characters'>, patch: Sheet) =>
  w.t.run((ctx) => ctx.db.patch('characters', id, patch));
const sheet = async (w: CombatWorld, id: Id<'characters'>) =>
  (await w.t.run((ctx) => ctx.db.get('characters', id)))!;
const sheets = (w: CombatWorld) => w.t.run((ctx) => ctx.db.query('characters').collect());
const restRows = (w: CombatWorld) => w.t.run((ctx) => ctx.db.query('rests').collect());

const start = (
  w: CombatWorld,
  kind: 'short' | 'long' = 'short',
  characterIds: Id<'characters'>[] = [w.lyraId, w.thorinId],
  u: User = w.master,
  sessionId = w.sessionId,
) => u.as.mutation(api.rests.start, { sessionId, kind, characterIds });
const spend = (u: User, restId: Id<'rests'>, die: Die, physical?: number) =>
  u.as.mutation(api.rests.spendDie, {
    restId,
    die,
    ...(physical === undefined
      ? { source: 'app' as const }
      : { source: 'physical' as const, physical }),
  });
const pact = (u: User, restId: Id<'rests'>, slots: Record<string, number>) =>
  u.as.mutation(api.rests.setPactSlots, { restId, slots });
const ready = (u: User, restId: Id<'rests'>, value = true) =>
  u.as.mutation(api.rests.setReady, { restId, ready: value });
const finish = (u: User, restId: Id<'rests'>) => u.as.mutation(api.rests.finish, { restId });
const interrupt = (u: User, restId: Id<'rests'>) => u.as.mutation(api.rests.interrupt, { restId });
const undoRest = (w: CombatWorld, u: User = w.master, sessionId = w.sessionId) =>
  u.as.mutation(api.rests.undoLast, { sessionId });
const stabilize = (w: CombatWorld, characterId: Id<'characters'>, u: User = w.master) =>
  u.as.mutation(api.rests.stabilize, { sessionId: w.sessionId, characterId });
const current = (w: CombatWorld, u: User, sessionId = w.sessionId) =>
  u.as.query(api.rests.current, { sessionId });

const mine = async (w: CombatWorld, u: User) => {
  const v = (await current(w, u))!;
  if (v.role !== 'player') throw new Error('no es jugador');
  return v;
};
const masterView = async (w: CombatWorld) => {
  const v = (await current(w, w.master))!;
  if (v.role !== 'master') throw new Error('no es Master');
  return v;
};

/** La vista entera sin ids ni retratos. */
const serial = async (w: CombatWorld, u: User) =>
  JSON.stringify(await current(w, u), (key, value: unknown) =>
    /^(_id|.*Id|token)$/.test(key) ? undefined : value,
  );
const SECRET = /\b(613|937|71|83|29|54|97|89)\b|d12/;

/** Thorin gasta un d12 físico (11 + 5 = 16). */
async function busyRest(w: CombatWorld, kind: 'short' | 'long' = 'short') {
  const restId = await start(w, kind);
  if (kind === 'short') await spend(w.bruno, restId, 'd12', 11);
  return restId;
}

async function member(w: CombatWorld, name: string) {
  const u = await w.makeUser(name);
  await u.as.mutation(api.profiles.setDisplayName, { displayName: name });
  await w.master.as.mutation(api.campaigns.addPlayer, {
    campaignId: w.campaignId,
    userId: u.userId,
  });
  return u;
}

async function otherCampaign(w: CombatWorld) {
  const campaignId = await w.outsider.as.mutation(api.campaigns.create, { name: 'Otra' });
  const sessionId = await w.outsider.as.mutation(api.sessions.open, { campaignId });
  return { campaignId, sessionId };
}

describe('información oculta (§6.13 flujo 3, §7)', () => {
  test('descanso abierto: de los demás solo nombre y si están listos', async () => {
    const w = await world();
    const restId = await busyRest(w);
    await ready(w.bruno, restId);
    // El Master sí lo ve: prueba de que las marcas existen.
    expect(await serial(w, w.master)).toMatch(SECRET);
    const view = await mine(w, w.ana);
    expect(view.open!.others).toEqual([{ name: 'Thorin', ready: true }]);
    expect(Object.keys(view).sort()).toEqual(['last', 'open', 'role']);
    expect(await serial(w, w.ana)).not.toMatch(SECRET);
    expect(await serial(w, w.ana)).not.toMatch(/"roll":11|"healed":16/);
  });

  test.each(['short', 'long'] as const)('resultado (%s): solo el propio', async (kind) => {
    const w = await world();
    const restId = await busyRest(w, kind);
    await finish(w.master, restId);
    const view = await mine(w, w.ana);
    expect(view.last!.results.map((r) => r.name)).toEqual(['Lyra']);
    expect(await serial(w, w.ana)).not.toMatch(SECRET);
    expect(await serial(w, w.ana)).not.toContain('Thorin');
  });

  test('miembro que no descansa, quien salió de la sesión y un extraño', async () => {
    const w = await world();
    const carla = await member(w, 'Carla');
    const restId = await busyRest(w);
    expect(await mine(w, carla)).toEqual({ role: 'player', open: null, last: null });
    await w.ana.as.mutation(api.sessions.leave, { sessionId: w.sessionId });
    expect(await serial(w, w.ana)).not.toMatch(SECRET);
    expect(await current(w, w.outsider)).toBeNull();
    await expect(w.t.query(api.rests.current, { sessionId: w.sessionId })).rejects.toThrow();
    await finish(w.master, restId);
    expect((await mine(w, carla)).last).toBeNull();
    expect(await current(w, w.outsider)).toBeNull();
    expect(await serial(w, w.ana)).not.toMatch(SECRET);
  });

  test('quien no participa no ve el descanso de otro', async () => {
    const w = await world();
    const restId = await start(w, 'short', [w.thorinId]);
    expect((await mine(w, w.ana)).open).toBeNull();
    expect(await serial(w, w.ana)).not.toMatch(SECRET);
    await finish(w.master, restId);
    expect((await mine(w, w.ana)).last).toBeNull();
  });

  test('jugador expulsado: nada', async () => {
    const w = await world();
    const restId = await busyRest(w);
    await w.master.as.mutation(api.campaigns.removeMember, {
      campaignId: w.campaignId,
      userId: w.ana.userId,
    });
    expect(await current(w, w.ana)).toBeNull();
    await expect(spend(w.ana, restId, 'd10', 5)).rejects.toThrow();
    await expect(ready(w.ana, restId)).rejects.toThrow();
  });
});

describe('permisos', () => {
  test('un jugador no anuncia, termina, interrumpe, deshace ni estabiliza', async () => {
    const w = await world();
    await expect(start(w, 'short', [w.lyraId], w.ana)).rejects.toThrow();
    const restId = await busyRest(w);
    for (const u of [w.ana, w.outsider]) {
      await expect(finish(u, restId)).rejects.toThrow();
      await expect(interrupt(u, restId)).rejects.toThrow();
    }
    await finish(w.master, restId);
    await expect(undoRest(w, w.ana)).rejects.toThrow();
    await expect(undoRest(w, w.outsider)).rejects.toThrow();
    await patchSheet(w, w.lyraId, { hp: 0 });
    await expect(stabilize(w, w.lyraId, w.ana)).rejects.toThrow();
    await expect(stabilize(w, w.lyraId, w.outsider)).rejects.toThrow();
    expect((await sheet(w, w.lyraId)).hp).toBe(0);
  });

  test('nadie gasta por otro: ni el Master, ni un extraño, ni quien no descansa', async () => {
    const w = await world();
    const restId = await start(w, 'short', [w.thorinId]);
    for (const u of [w.master, w.ana, w.outsider]) {
      await expect(spend(u, restId, 'd12', 5)).rejects.toThrow();
      await expect(ready(u, restId)).rejects.toThrow();
      await expect(pact(u, restId, {})).rejects.toThrow();
    }
    expect((await restRows(w))[0]!.participants[0]).toMatchObject({ ready: false, dice: [] });
  });

  test('personajes fuera de la sesión o de otra campaña', async () => {
    const w = await world();
    const extra = await makeCharacter(w.ana, 'Nim');
    await expect(start(w, 'short', [w.lyraId, extra])).rejects.toThrow();
    const foreign = await makeCharacter(w.outsider, 'Ajeno');
    await expect(start(w, 'short', [foreign])).rejects.toThrow();
    await patchSheet(w, extra, { hp: 0 });
    await expect(stabilize(w, extra)).rejects.toThrow();
    await expect(stabilize(w, foreign)).rejects.toThrow();
    await expect(start(w, 'short', [])).rejects.toThrow();
    expect(await restRows(w)).toEqual([]);
  });

  test('el Master de otra campaña no toca este descanso', async () => {
    const w = await world();
    const other = await otherCampaign(w);
    const restId = await busyRest(w);
    await expect(finish(w.outsider, restId)).rejects.toThrow();
    await expect(start(w, 'short', [w.lyraId], w.outsider, other.sessionId)).rejects.toThrow();
    await expect(
      w.master.as.mutation(api.rests.undoLast, { sessionId: other.sessionId }),
    ).rejects.toThrow();
  });

  test('sesión cerrada, dos descansos y combate activo', async () => {
    const w = await world();
    const restId = await busyRest(w);
    await expect(start(w, 'long')).rejects.toThrow();
    await interrupt(w.master, restId);
    await startRounds(w);
    await expect(start(w)).rejects.toThrow();
    await patchSheet(w, w.lyraId, { hp: 0 });
    await expect(stabilize(w, w.lyraId)).rejects.toThrow();
    await w.master.as.mutation(api.combat.endCombat, { encounterId: w.encounterId });
    await w.master.as.mutation(api.sessions.close, { sessionId: w.sessionId });
    await expect(start(w)).rejects.toThrow();
    await expect(stabilize(w, w.lyraId)).rejects.toThrow();
  });
});

describe('dados de golpe', () => {
  test('mínimo 1 PV por dado con CON negativa', async () => {
    const w = await world();
    await patchSheet(w, w.lyraId, { abilities: { ...LYRA.abilities!, con: 1 } });
    const restId = await start(w);
    expect(await spend(w.ana, restId, 'd10', 1)).toEqual({ roll: 1, healed: 1 });
    expect(await spend(w.ana, restId, 'd10', 6)).toEqual({ roll: 6, healed: 1 });
  });

  test.each([0, 11, -1, 2.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'valor físico %s en un d10: rechazado',
    async (value) => {
      const w = await world();
      const restId = await start(w);
      await expect(spend(w.ana, restId, 'd10', value)).rejects.toThrow();
      expect((await mine(w, w.ana)).open!.me.spent).toEqual([]);
    },
  );

  test('físico sin valor: rechazado; 1 y caras: valen', async () => {
    const w = await world();
    const restId = await start(w);
    await expect(
      w.ana.as.mutation(api.rests.spendDie, { restId, die: 'd10', source: 'physical' }),
    ).rejects.toThrow();
    expect(await spend(w.ana, restId, 'd10', 1)).toEqual({ roll: 1, healed: 3 });
    expect(await spend(w.ana, restId, 'd10', 10)).toEqual({ roll: 10, healed: 12 });
  });

  test('la tirada de la app la hace el servidor', async () => {
    const w = await world();
    const restId = await start(w);
    setTestRng((max) => max - 1);
    const out = await w.ana.as.mutation(api.rests.spendDie, {
      restId,
      die: 'd10',
      source: 'app',
      physical: 1,
    });
    expect(out).toEqual({ roll: 10, healed: 12 });
  });

  test('varios tipos: no más de los que quedan ni de un tipo ajeno', async () => {
    const w = await world();
    const restId = await start(w);
    await spend(w.ana, restId, 'd10', 2);
    await spend(w.ana, restId, 'd10', 2);
    await expect(spend(w.ana, restId, 'd10', 2)).rejects.toThrow();
    await expect(spend(w.ana, restId, 'd8', 2)).rejects.toThrow();
    await spend(w.ana, restId, 'd6', 2);
    await finish(w.master, restId);
    const s = await sheet(w, w.lyraId);
    expect(s.hitDice).toEqual({ d10: { total: 3, used: 3 }, d6: { total: 2, used: 1 } });
    expect(s.hp).toBe(22);
  });

  test('dos gastos a la vez del último dado: solo uno', async () => {
    const w = await world();
    const restId = await start(w);
    await spend(w.ana, restId, 'd6', 1);
    const out = await Promise.allSettled([
      spend(w.ana, restId, 'd6', 1),
      spend(w.ana, restId, 'd6', 1),
    ]);
    expect(out.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });

  test('tope en PV máximos y no se sigue tirando al llegar', async () => {
    const w = await world();
    await patchSheet(w, w.lyraId, { hp: 35 });
    const restId = await start(w);
    await spend(w.ana, restId, 'd10', 9);
    await expect(spend(w.ana, restId, 'd10', 9)).rejects.toThrow();
    await expect(spend(w.ana, restId, 'd6', 1)).rejects.toThrow();
    await finish(w.master, restId);
    expect((await sheet(w, w.lyraId)).hp).toBe(40);
  });

  test('listo bloquea; se puede volver atrás; en el largo no se tira', async () => {
    const w = await world();
    const restId = await start(w);
    await ready(w.ana, restId);
    await expect(spend(w.ana, restId, 'd10', 2)).rejects.toThrow();
    await ready(w.ana, restId, false);
    await spend(w.ana, restId, 'd10', 2);
    await interrupt(w.master, restId);
    const long = await start(w, 'long');
    await expect(spend(w.ana, long, 'd10', 2)).rejects.toThrow();
  });
});

describe('descanso largo y brujo', () => {
  test.each([
    [3, 2],
    [1, 0],
    [0, 0],
    [6, 5],
    [undefined, undefined],
  ])('Cansancio %s queda en %s; recupera todo', async (before, after) => {
    const w = await world();
    await patchSheet(w, w.lyraId, { exhaustion: before });
    await finish(w.master, await start(w, 'long'));
    const s = await sheet(w, w.lyraId);
    expect(s).toMatchObject({ hp: 40, hpTemp: 0 });
    expect(s.hitDice).toEqual({ d10: { total: 3, used: 0 }, d6: { total: 2, used: 0 } });
    expect(Object.values(s.slots).map((x) => x.used)).toEqual([0, 0]);
    expect(s.exhaustion ?? 0).toBe(after ?? 0);
  });

  test('descanso corto no baja Cansancio ni quita PV temporales', async () => {
    const w = await world();
    await patchSheet(w, w.lyraId, { exhaustion: 2 });
    await finish(w.master, await start(w));
    const s = await sheet(w, w.lyraId);
    expect(s).toMatchObject({ hp: 10, hpTemp: 4, exhaustion: 2, slots: LYRA.slots });
  });

  test.each(['Brujo', 'BRUJO', ' brújo ', 'Warlock', 'wárlock'])(
    'solo "%s": recupera todo y no elige',
    async (name) => {
      const w = await world();
      await patchSheet(w, w.lyraId, { classes: [{ name, level: 5 }] });
      const restId = await start(w);
      await expect(pact(w.ana, restId, { '1': 1 })).rejects.toThrow();
      await finish(w.master, restId);
      expect(Object.values((await sheet(w, w.lyraId)).slots).map((x) => x.used)).toEqual([0, 0]);
    },
  );

  test('multiclase: solo lo elegido, hasta lo gastado', async () => {
    const w = await world();
    await patchSheet(w, w.lyraId, {
      classes: [
        { name: 'Bardo', level: 3 },
        { name: 'brujo', level: 2 },
      ],
    });
    const restId = await start(w);
    const bad: Record<string, number>[] = [
      { '1': 4 },
      { '1': -1 },
      { '1': 1.5 },
      { '2': 2 },
      { '9': 1 },
    ];
    for (const slots of bad) await expect(pact(w.ana, restId, slots)).rejects.toThrow();
    await pact(w.ana, restId, { '1': 2, '2': 0 });
    await finish(w.master, restId);
    expect((await sheet(w, w.lyraId)).slots).toEqual({
      '1': { total: 4, used: 1 },
      '2': { total: 2, used: 1 },
    });
  });

  test('multiclase: si la hoja gasta menos antes de terminar, nunca queda negativo', async () => {
    const w = await world();
    await patchSheet(w, w.lyraId, {
      classes: [
        { name: 'Bardo', level: 3 },
        { name: 'Brujo', level: 2 },
      ],
    });
    const restId = await start(w);
    await pact(w.ana, restId, { '1': 3 });
    await patchSheet(w, w.lyraId, {
      slots: { '1': { total: 4, used: 1 }, '2': { total: 2, used: 0 } },
    });
    await finish(w.master, restId);
    expect((await sheet(w, w.lyraId)).slots['1']).toEqual({ total: 4, used: 0 });
  });

  test('no brujo: no elige espacios', async () => {
    const w = await world();
    await expect(pact(w.ana, await start(w), { '1': 1 })).rejects.toThrow();
  });
});

describe('orden: nada cambia hasta terminar', () => {
  test('gastar, elegir y estar listo no tocan las hojas; interrumpir no pierde nada', async () => {
    const w = await world();
    const before = await sheets(w);
    const restId = await busyRest(w);
    await spend(w.ana, restId, 'd10', 7);
    await ready(w.ana, restId);
    expect(await sheets(w)).toEqual(before);
    await interrupt(w.master, restId);
    await interrupt(w.master, restId);
    expect(await sheets(w)).toEqual(before);
    await expect(finish(w.master, restId)).rejects.toThrow();
    await expect(spend(w.ana, restId, 'd10', 2)).rejects.toThrow();
    await expect(undoRest(w)).rejects.toThrow();
    expect((await mine(w, w.ana)).last).toBeNull();
  });

  test('terminar dos veces, seguidas o a la vez, aplica una sola', async () => {
    const w = await world();
    const restId = await busyRest(w);
    await spend(w.ana, restId, 'd10', 3);
    await Promise.all([finish(w.master, restId), finish(w.master, restId)]);
    const after = await sheets(w);
    await finish(w.master, restId);
    expect(await sheets(w)).toEqual(after);
    expect((await sheet(w, w.lyraId)).hp).toBe(15);
    await expect(interrupt(w.master, restId)).rejects.toThrow();
    await expect(spend(w.ana, restId, 'd10', 2)).rejects.toThrow();
  });

  test('hoja editada a medias: menos dados y menos PV máximos', async () => {
    const w = await world();
    const restId = await start(w);
    await spend(w.ana, restId, 'd10', 5);
    await spend(w.ana, restId, 'd10', 5);
    await patchSheet(w, w.lyraId, {
      hp: 8,
      hpMax: 12,
      hitDice: { d10: { total: 2, used: 1 } },
    });
    await finish(w.master, restId);
    const s = await sheet(w, w.lyraId);
    expect(s.hp).toBe(12);
    expect(s.hitDice).toEqual({ d10: { total: 2, used: 2 } });
  });

  test('PV a 0 a medias: no recupera ni gasta', async () => {
    const w = await world();
    const restId = await start(w);
    await spend(w.ana, restId, 'd10', 5);
    await patchSheet(w, w.lyraId, { hp: 0 });
    await expect(spend(w.ana, restId, 'd10', 5)).rejects.toThrow();
    const before = await sheet(w, w.lyraId);
    await finish(w.master, restId);
    expect(await sheet(w, w.lyraId)).toEqual(before);
  });

  test.each(['borrado', 'desvinculado'])('personaje %s a medias', async (how) => {
    const w = await world();
    const restId = await busyRest(w);
    await spend(w.ana, restId, 'd10', 5);
    if (how === 'borrado') {
      await w.ana.as.mutation(api.characters.remove, { characterId: w.lyraId });
    } else {
      await w.ana.as.mutation(api.campaigns.unlinkCharacter, {
        campaignId: w.campaignId,
        characterId: w.lyraId,
      });
    }
    await expect(spend(w.ana, restId, 'd10', 5)).rejects.toThrow();
    expect((await mine(w, w.ana)).open).toBeNull();
    expect((await masterView(w)).open!.participants.map((p) => p.name)).toEqual(['Thorin']);
    await finish(w.master, restId);
    expect((await sheet(w, w.thorinId)).hp).toBe(629);
    if (how === 'desvinculado') expect((await sheet(w, w.lyraId)).hp).toBe(10);
    await undoRest(w);
    expect((await sheet(w, w.thorinId)).hp).toBe(613);
  });

  test('empezar un combate o cerrar la sesión interrumpe', async () => {
    const w = await world();
    const restId = await busyRest(w);
    const before = await sheets(w);
    await startRounds(w);
    expect((await restRows(w))[0]!.status).toBe('cancelled');
    await expect(finish(w.master, restId)).rejects.toThrow();
    await w.master.as.mutation(api.combat.endCombat, { encounterId: w.encounterId });
    const second = await start(w, 'long');
    await w.master.as.mutation(api.sessions.close, { sessionId: w.sessionId });
    expect((await restRows(w))[1]!.status).toBe('cancelled');
    await expect(finish(w.master, second)).rejects.toThrow();
    expect((await sheet(w, w.lyraId)).hitDice).toEqual(
      before.find((c) => c._id === w.lyraId)!.hitDice,
    );
  });
});

describe('deshacer', () => {
  test('exacto, incluido Cansancio ausente; solo una vez', async () => {
    const w = await world();
    await patchSheet(w, w.thorinId, { exhaustion: 2 });
    const before = await sheets(w);
    await finish(w.master, await start(w, 'long'));
    expect(await undoRest(w)).toEqual({ skipped: [] });
    expect(await sheets(w)).toEqual(before);
    expect((await mine(w, w.ana)).last).toBeNull();
    await expect(undoRest(w)).rejects.toThrow();
  });

  test('deshacer el último no deja deshacer el anterior', async () => {
    const w = await world();
    await finish(w.master, await start(w, 'long'));
    await finish(w.master, await start(w, 'long'));
    await undoRest(w);
    await expect(undoRest(w)).rejects.toThrow();
  });

  test('quien cambió su hoja no se toca y se dice quién es', async () => {
    const w = await world();
    await finish(w.master, await start(w, 'long'));
    await patchSheet(w, w.lyraId, { hp: 33 });
    expect(await undoRest(w)).toEqual({ skipped: ['Lyra'] });
    expect((await sheet(w, w.lyraId)).hp).toBe(33);
    expect((await sheet(w, w.thorinId)).hp).toBe(613);
  });

  test.each(['otro descanso', 'un combate'])('no tras %s', async (what) => {
    const w = await world();
    await finish(w.master, await start(w, 'long'));
    if (what === 'otro descanso') {
      await interrupt(w.master, await start(w));
    } else {
      await startRounds(w);
      await w.master.as.mutation(api.combat.endCombat, { encounterId: w.encounterId });
    }
    const before = await sheets(w);
    await expect(undoRest(w)).rejects.toThrow();
    expect(await sheets(w)).toEqual(before);
  });

  test.each(['otro descanso', 'un combate'])('no tras %s en una sesión nueva', async (what) => {
    const w = await world();
    await finish(w.master, await start(w, 'long', [w.thorinId]));
    await w.master.as.mutation(api.sessions.close, { sessionId: w.sessionId });
    const sessionId = await w.master.as.mutation(api.sessions.open, { campaignId: w.campaignId });
    const code = (await w.master.as.query(api.sessions.get, { sessionId }))!.code!;
    await w.ana.as.mutation(api.sessions.join, { code, characterId: w.lyraId });
    if (what === 'otro descanso') {
      await start(w, 'short', [w.lyraId], w.master, sessionId);
    } else {
      // Thorin no entra en este combate: su hoja no cambia.
      await w.master.as.mutation(api.combat.startCombat, { encounterId: w.encounterId });
      await w.master.as.mutation(api.combat.endCombat, { encounterId: w.encounterId });
    }
    await expect(undoRest(w)).rejects.toThrow();
    expect((await sheet(w, w.thorinId)).hp).toBe(937);
  });
});

describe('a 0 PV y muertos', () => {
  test('estabilizar: solo a 0 PV y vivo; reinicia salvaciones', async () => {
    const w = await world();
    await expect(stabilize(w, w.lyraId)).rejects.toThrow();
    await patchSheet(w, w.lyraId, { hp: 0, deathSaves: { successes: 2, failures: 2 } });
    await expect(start(w, 'short', [w.lyraId])).rejects.toThrow();
    await stabilize(w, w.lyraId);
    expect(await sheet(w, w.lyraId)).toMatchObject({
      hp: 1,
      deathSaves: { successes: 0, failures: 0 },
    });
    await expect(stabilize(w, w.lyraId)).rejects.toThrow();
    await start(w, 'short', [w.lyraId]);
  });

  test('un muerto no descansa ni se estabiliza', async () => {
    const w = await world();
    await patchSheet(w, w.lyraId, { hp: 0, deathSaves: { successes: 0, failures: 3 } });
    for (const kind of ['short', 'long'] as const) {
      await expect(start(w, kind, [w.lyraId])).rejects.toThrow();
    }
    await expect(stabilize(w, w.lyraId)).rejects.toThrow();
    expect((await masterView(w)).party.find((p) => p.name === 'Lyra')).toMatchObject({
      canRest: false,
      canStabilize: false,
      dead: true,
    });
  });

  test('muere con el descanso abierto: no recupera', async () => {
    const w = await world();
    const restId = await start(w, 'long');
    await patchSheet(w, w.lyraId, { hp: 0, deathSaves: { successes: 0, failures: 3 } });
    await finish(w.master, restId);
    expect((await sheet(w, w.lyraId)).hp).toBe(0);
  });
});

describe('Cansancio entre combates', () => {
  const levels = async (w: CombatWorld, combatantId: Id<'combatants'>) =>
    (await w.t.run((ctx) => ctx.db.query('combatantConditions').collect()))
      .filter((c) => c.combatantId === combatantId && c.conditionKey === 'exhaustion' && !c.removed)
      .map((c) => c.level);
  const end = (w: CombatWorld, encounterId = w.encounterId) =>
    w.master.as.mutation(api.combat.endCombat, { encounterId });
  async function nextCombat(w: CombatWorld) {
    const encounterId = await w.master.as.mutation(api.encounters.create, {
      campaignId: w.campaignId,
      name: 'Otro',
    });
    await w.master.as.mutation(api.combat.startCombat, { encounterId });
    return encounterId;
  }
  const lyraIn = async (w: CombatWorld, encounterId: Id<'encounters'>) =>
    (await byName(w, 'Lyra', encounterId))._id;

  test('ida y vuelta: combate, hoja, siguiente combate, descanso, cero', async () => {
    const w = await world();
    await startRounds(w);
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: await idOf(w, 'Lyra'),
      conditionKey: 'exhaustion',
      level: 2,
    });
    await end(w);
    expect((await sheet(w, w.lyraId)).exhaustion).toBe(2);
    for (const level of [2, 1]) {
      const id = await nextCombat(w);
      expect(await levels(w, await lyraIn(w, id))).toEqual([level]);
      await end(w, id);
      await finish(w.master, await start(w, 'long', [w.lyraId]));
    }
    const id = await nextCombat(w);
    expect(await levels(w, await lyraIn(w, id))).toEqual([]);
    await end(w, id);
    expect((await sheet(w, w.lyraId)).exhaustion ?? 0).toBe(0);
  });

  test('deshacer el fin del combate restaura; repetirlo no duplica', async () => {
    const w = await world();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: lyra,
      conditionKey: 'exhaustion',
      level: 3,
    });
    const before = (await sheet(w, w.lyraId)).exhaustion;
    await end(w);
    const open = await start(w, 'long', [w.thorinId]);
    await w.master.as.mutation(api.combat.undo, { encounterId: w.encounterId });
    expect((await sheet(w, w.lyraId)).exhaustion).toBe(before);
    expect((await restRows(w)).find((r) => r._id === open)!.status).toBe('cancelled');
    expect(await levels(w, lyra)).toEqual([3]);
    await end(w);
    expect((await sheet(w, w.lyraId)).exhaustion).toBe(3);
  });

  test('con un descanso terminado después no se reabre el combate; deshecho, sí', async () => {
    const w = await world();
    await startRounds(w);
    await end(w);
    await finish(w.master, await start(w, 'long', [w.thorinId]));
    const reopen = () => w.master.as.mutation(api.combat.undo, { encounterId: w.encounterId });
    const before = await sheets(w);
    await expect(reopen()).rejects.toThrow('Deshaz primero el descanso');
    expect(await sheets(w)).toEqual(before);
    await undoRest(w);
    await reopen();
  });

  test('un personaje añadido a mitad del combate lo trae', async () => {
    const w = await world();
    await patchSheet(w, w.lyraId, { exhaustion: 4 });
    await w.master.as.mutation(api.combat.startCombat, {
      encounterId: w.encounterId,
      characterIds: [w.thorinId],
    });
    await w.master.as.mutation(api.combat.addCombatant, {
      encounterId: w.encounterId,
      kind: 'pc',
      characterId: w.lyraId,
    });
    expect(await levels(w, await idOf(w, 'Lyra'))).toEqual([4]);
    await end(w);
    expect((await sheet(w, w.lyraId)).exhaustion).toBe(4);
  });
});

describe('borrados', () => {
  const ids = async (w: CombatWorld) =>
    JSON.stringify((await restRows(w)).map((r) => r.participants));

  async function twoRests(w: CombatWorld) {
    await finish(w.master, await busyRest(w));
    await start(w, 'long');
  }

  test('borrar la campaña no deja descansos', async () => {
    const w = await world();
    await twoRests(w);
    await w.master.as.mutation(api.campaigns.remove, { campaignId: w.campaignId });
    expect(await restRows(w)).toEqual([]);
    expect(await current(w, w.ana)).toBeNull();
  });

  test('borrar la cuenta del Master no deja descansos', async () => {
    const w = await world();
    await twoRests(w);
    await w.master.as.mutation(api.account.deleteMyAccount, { confirmation: 'BORRAR' });
    expect(await restRows(w)).toEqual([]);
    expect(await current(w, w.bruno)).toBeNull();
  });

  test.each(['en la campaña', 'desvinculado antes', 'expulsado antes'])(
    'borrar la cuenta del jugador (%s) no deja rastro en los descansos',
    async (how) => {
      const w = await world();
      await twoRests(w);
      const args = { campaignId: w.campaignId };
      if (how === 'desvinculado antes') {
        await w.ana.as.mutation(api.campaigns.unlinkCharacter, {
          ...args,
          characterId: w.lyraId,
        });
      }
      if (how === 'expulsado antes') {
        await w.master.as.mutation(api.campaigns.removeMember, { ...args, userId: w.ana.userId });
      }
      await w.ana.as.mutation(api.account.deleteMyAccount, { confirmation: 'BORRAR' });
      expect((await masterView(w)).open!.participants.map((p) => p.name)).toEqual(['Thorin']);
      expect((await mine(w, w.bruno)).open!.others).toEqual([]);
      expect(await ids(w)).not.toContain(w.lyraId);
      expect(await ids(w)).not.toContain(w.ana.userId);
    },
  );
});
