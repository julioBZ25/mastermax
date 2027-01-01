import { afterEach, describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { setTestRng } from './lib/combat/rng';
import { conditionsOf, combatWorld, fixRng, idOf, start, type CombatWorld } from './test.combat';

afterEach(() => setTestRng(null));

type CharacterPatch = Partial<Doc<'characters'>>;

const patch = (w: CombatWorld, id: Id<'characters'>, value: CharacterPatch) =>
  w.t.run((ctx) => ctx.db.patch('characters', id, value));

const sheet = async (w: CombatWorld, id: Id<'characters'>) =>
  (await w.t.run((ctx) => ctx.db.get('characters', id)))!;

const restDocs = (w: CombatWorld) => w.t.run((ctx) => ctx.db.query('rests').collect());

/** Lyra (CON +2) herida, con dados y espacios gastados; Thorin (CON +0) igual. */
async function world() {
  const w = await combatWorld();
  await patch(w, w.lyraId, {
    hp: 10,
    hpTemp: 4,
    hitDice: { d10: { total: 3, used: 1 } },
    slots: { '1': { total: 2, used: 2 }, '2': { total: 1, used: 1 } },
  });
  await patch(w, w.thorinId, { hp: 13, hitDice: { d12: { total: 5, used: 2 } } });
  return w;
}

const startRest = (w: CombatWorld, kind: 'short' | 'long' = 'short', ids?: Id<'characters'>[]) =>
  w.master.as.mutation(api.rests.start, {
    sessionId: w.sessionId,
    kind,
    characterIds: ids ?? [w.lyraId, w.thorinId],
  });

const view = (w: CombatWorld, u: CombatWorld['ana']) =>
  u.as.query(api.rests.current, { sessionId: w.sessionId });

async function masterView(w: CombatWorld) {
  const v = await view(w, w.master);
  if (v?.role !== 'master') throw new Error('sin vista de Master');
  return v;
}

async function playerView(w: CombatWorld, u = w.ana) {
  const v = await view(w, u);
  if (v?.role !== 'player') throw new Error('sin vista de jugador');
  return v;
}

const finish = (w: CombatWorld, restId: Id<'rests'>) =>
  w.master.as.mutation(api.rests.finish, { restId });
const undo = (w: CombatWorld) =>
  w.master.as.mutation(api.rests.undoLast, { sessionId: w.sessionId });
const spend = (w: CombatWorld, restId: Id<'rests'>, u = w.ana, die: 'd8' | 'd10' | 'd12' = 'd10') =>
  u.as.mutation(api.rests.spendDie, { restId, die, source: 'app' });

describe('anunciar (§6.13)', () => {
  test('solo el Master, con personajes de la sesión que puedan descansar', async () => {
    const w = await world();
    for (const u of [w.ana, w.outsider]) {
      await expect(
        u.as.mutation(api.rests.start, {
          sessionId: w.sessionId,
          kind: 'short',
          characterIds: [w.lyraId],
        }),
      ).rejects.toThrow();
    }
    await expect(startRest(w, 'short', [])).rejects.toThrow('Marca al menos');
    await w.bruno.as.mutation(api.sessions.leave, { sessionId: w.sessionId });
    await expect(startRest(w)).rejects.toThrow('no está en la sesión');
    await patch(w, w.lyraId, { hp: 0 });
    await expect(startRest(w, 'short', [w.lyraId])).rejects.toThrow('0 PV');
    await patch(w, w.lyraId, { hp: 5, deathSaves: { successes: 0, failures: 3 } });
    await expect(startRest(w, 'short', [w.lyraId])).rejects.toThrow('muerto');
    expect(await restDocs(w)).toHaveLength(0);
  });

  test('ni con otro abierto, ni en combate, ni con la sesión cerrada', async () => {
    const w = await world();
    await startRest(w);
    await expect(startRest(w, 'long')).rejects.toThrow('abierto');
    await start(w);
    await expect(startRest(w)).rejects.toThrow('combate');
    await w.master.as.mutation(api.sessions.close, { sessionId: w.sessionId });
    await expect(startRest(w)).rejects.toThrow();
  });
});

describe('dados de golpe', () => {
  test('tirada de la app y física, sin tocar la hoja hasta terminar', async () => {
    const w = await world();
    const restId = await startRest(w);
    fixRng([7]);
    expect(await spend(w, restId)).toEqual({ roll: 7, healed: 9 });
    expect(
      await w.ana.as.mutation(api.rests.spendDie, {
        restId,
        die: 'd10',
        source: 'physical',
        physical: 1,
      }),
    ).toEqual({ roll: 1, healed: 3 });
    await expect(spend(w, restId)).rejects.toThrow('No te quedan');
    expect((await sheet(w, w.lyraId)).hp).toBe(10);
    const me = (await playerView(w)).open!.me;
    expect(me).toMatchObject({ hp: 10, projected: 22, hpMax: 30, conMod: 2, ready: false });
    expect(me.dice).toEqual([{ die: 'd10', total: 3, left: 0, canSpend: false }]);
    expect(me.spent.map((d) => d.source)).toEqual(['app', 'physical']);
  });

  test('validaciones y permisos', async () => {
    const w = await world();
    const restId = await startRest(w, 'short', [w.lyraId]);
    // Ni el Master ni quien no descansa pueden gastar.
    await expect(spend(w, restId, w.master)).rejects.toThrow('tu personaje');
    await expect(spend(w, restId, w.bruno, 'd12')).rejects.toThrow('tu personaje');
    await expect(spend(w, restId, w.outsider)).rejects.toThrow('tu personaje');
    await expect(spend(w, restId, w.ana, 'd8')).rejects.toThrow('No te quedan');
    for (const physical of [0, 11, 2.5, undefined]) {
      await expect(
        w.ana.as.mutation(api.rests.spendDie, { restId, die: 'd10', source: 'physical', physical }),
      ).rejects.toThrow('entre 1 y 10');
    }
    await w.ana.as.mutation(api.rests.setReady, { restId, ready: true });
    await expect(spend(w, restId)).rejects.toThrow('listo');
    await w.ana.as.mutation(api.rests.setReady, { restId, ready: false });
    await patch(w, w.lyraId, { hp: 30 });
    await expect(spend(w, restId)).rejects.toThrow('máximos');
    for (const u of [w.ana, w.outsider]) {
      await expect(u.as.mutation(api.rests.finish, { restId })).rejects.toThrow();
      await expect(u.as.mutation(api.rests.interrupt, { restId })).rejects.toThrow();
      await expect(u.as.mutation(api.rests.undoLast, { sessionId: w.sessionId })).rejects.toThrow();
    }
  });

  test('en un descanso largo no se tiran dados', async () => {
    const w = await world();
    const restId = await startRest(w, 'long');
    await expect(spend(w, restId)).rejects.toThrow('largo');
  });
});

describe('visibilidad', () => {
  test('el jugador no recibe PV, dados ni tiradas de otros', async () => {
    const w = await world();
    await patch(w, w.thorinId, { hp: 713, hpMax: 997, hitDice: { d12: { total: 19, used: 2 } } });
    const restId = await startRest(w);
    fixRng([11]);
    await spend(w, restId, w.bruno, 'd12');
    await w.bruno.as.mutation(api.rests.setReady, { restId, ready: true });
    const open = await playerView(w);
    expect(open.open!.others).toStrictEqual([{ name: 'Thorin', ready: true }]);
    const check = (v: unknown) => {
      const json = JSON.stringify(v);
      for (const secret of ['713', '997', '724', 'd12', w.thorinId, w.bruno.userId]) {
        expect(json).not.toContain(secret);
      }
    };
    check(open);
    await finish(w, restId);
    const done = await playerView(w);
    expect(done.last!.results.map((r) => r.name)).toEqual(['Lyra']);
    check(done);
    expect((await masterView(w)).last!.results.map((r) => r.name)).toEqual(['Lyra', 'Thorin']);
  });

  test('quien no descansa no ve el descanso, y un intruso, nada', async () => {
    const w = await world();
    const restId = await startRest(w, 'short', [w.lyraId]);
    expect(await playerView(w, w.bruno)).toStrictEqual({ role: 'player', open: null, last: null });
    expect(await view(w, w.outsider)).toBeNull();
    await finish(w, restId);
    expect((await playerView(w, w.bruno)).last).toBeNull();
  });
});

describe('terminar', () => {
  test('recalcula sobre la hoja de ahora, y una sola vez', async () => {
    const w = await world();
    const restId = await startRest(w);
    fixRng([8]);
    await spend(w, restId);
    // La hoja cambió mientras tanto.
    await patch(w, w.lyraId, { hp: 25 });
    await finish(w, restId);
    expect(await sheet(w, w.lyraId)).toMatchObject({
      hp: 30,
      hpTemp: 4,
      hitDice: { d10: { total: 3, used: 2 } },
      slots: { '1': { total: 2, used: 2 } },
    });
    await patch(w, w.lyraId, { hp: 3 });
    await finish(w, restId);
    expect((await sheet(w, w.lyraId)).hp).toBe(3);
    const m = await masterView(w);
    expect(m.open).toBeNull();
    expect(m.last).toMatchObject({ restId, kind: 'short', canUndo: true });
    expect(m.last!.results[0]!.changes).toEqual([
      { kind: 'hp', from: 25, to: 30 },
      { kind: 'diceSpent', die: 'd10', n: 1 },
    ]);
  });

  test('largo: recupera todo y baja el Cansancio', async () => {
    const w = await world();
    await patch(w, w.lyraId, { exhaustion: 2 });
    await finish(w, await startRest(w, 'long'));
    expect(await sheet(w, w.lyraId)).toMatchObject({
      hp: 30,
      hpTemp: 0,
      exhaustion: 1,
      hitDice: { d10: { total: 3, used: 0 } },
      slots: { '1': { total: 2, used: 0 }, '2': { total: 1, used: 0 } },
    });
    expect((await sheet(w, w.thorinId)).exhaustion).toBeUndefined();
    const v = await w.ana.as.query(api.characters.get, { characterId: w.lyraId });
    expect(v!.exhaustion).toBe(1);
  });

  test('salta a quien se borró y no toca a quien quedó a 0 PV', async () => {
    const w = await world();
    const restId = await startRest(w, 'long');
    await w.bruno.as.mutation(api.characters.remove, { characterId: w.thorinId });
    await patch(w, w.lyraId, { hp: 0 });
    await finish(w, restId);
    expect((await sheet(w, w.lyraId)).hp).toBe(0);
    expect((await masterView(w)).last!.results).toEqual([
      { name: 'Lyra', skipped: true, atMax: false, changes: [] },
    ]);
  });

  test('Brujo: solo recupera todo; con otra clase, lo que elija', async () => {
    const w = await world();
    await patch(w, w.lyraId, { classes: [{ name: 'brujo', level: 3 }] });
    await patch(w, w.thorinId, {
      classes: [
        { name: 'Warlock', level: 2 },
        { name: 'Bardo', level: 2 },
      ],
      slots: { '1': { total: 4, used: 3 } },
    });
    const restId = await startRest(w);
    await expect(
      w.bruno.as.mutation(api.rests.setPactSlots, { restId, slots: { '1': 4 } }),
    ).rejects.toThrow('más espacios');
    await expect(
      w.ana.as.mutation(api.rests.setPactSlots, { restId, slots: { '1': 1 } }),
    ).rejects.toThrow('no hay espacios');
    await w.bruno.as.mutation(api.rests.setPactSlots, { restId, slots: { '1': 2 } });
    expect((await playerView(w, w.bruno)).open!.me.pactSlots).toEqual([
      { level: 1, used: 3, chosen: 2 },
    ]);
    await finish(w, restId);
    expect((await sheet(w, w.lyraId)).slots['1']).toEqual({ total: 2, used: 0 });
    expect((await sheet(w, w.thorinId)).slots['1']).toEqual({ total: 4, used: 1 });
  });
});

describe('interrumpir', () => {
  test('nadie recupera ni gasta nada', async () => {
    const w = await world();
    const restId = await startRest(w);
    await spend(w, restId);
    const before = await sheet(w, w.lyraId);
    await w.master.as.mutation(api.rests.interrupt, { restId });
    await w.master.as.mutation(api.rests.interrupt, { restId });
    expect(await sheet(w, w.lyraId)).toStrictEqual(before);
    await expect(finish(w, restId)).rejects.toThrow('ya no está abierto');
    await expect(spend(w, restId)).rejects.toThrow('ya no está abierto');
    expect((await playerView(w)).last).toBeNull();
    await expect(undo(w)).rejects.toThrow('deshacer');
  });

  test('empezar un combate o cerrar la sesión lo interrumpe', async () => {
    const w = await world();
    const restId = await startRest(w);
    await start(w);
    expect((await restDocs(w))[0]!.status).toBe('cancelled');
    await expect(finish(w, restId)).rejects.toThrow();

    const other = await world();
    await startRest(other);
    await other.master.as.mutation(api.sessions.close, { sessionId: other.sessionId });
    expect((await restDocs(other))[0]!.status).toBe('cancelled');
  });
});

describe('deshacer el último descanso', () => {
  test('devuelve los valores anteriores y no toca las hojas cambiadas', async () => {
    const w = await world();
    const lyra = await sheet(w, w.lyraId);
    await finish(w, await startRest(w, 'long'));
    await patch(w, w.thorinId, { hp: 1 });
    expect(await undo(w)).toEqual({ skipped: ['Thorin'] });
    expect(await sheet(w, w.lyraId)).toStrictEqual(lyra);
    expect((await sheet(w, w.thorinId)).hp).toBe(1);
    // Deshecho: sin resultado y sin segunda vez.
    expect((await playerView(w)).last).toBeNull();
    expect((await masterView(w)).last).toBeNull();
    await expect(undo(w)).rejects.toThrow('deshacer');
  });

  test('restaura el Cansancio, también si no existía', async () => {
    const w = await world();
    await patch(w, w.lyraId, { exhaustion: 3 });
    await finish(w, await startRest(w, 'long'));
    await undo(w);
    expect((await sheet(w, w.lyraId)).exhaustion).toBe(3);
    expect((await sheet(w, w.thorinId)).exhaustion).toBeUndefined();
  });

  test('ya no se puede tras otro descanso o un combate', async () => {
    const w = await world();
    await finish(w, await startRest(w, 'long'));
    const second = await startRest(w);
    await w.master.as.mutation(api.rests.interrupt, { restId: second });
    await expect(undo(w)).rejects.toThrow('deshacer');

    const other = await world();
    await finish(other, await startRest(other, 'long'));
    await start(other);
    await expect(undo(other)).rejects.toThrow('deshacer');
    // Tampoco al deshacer el inicio del combate, y el resultado ya no se enseña.
    await other.master.as.mutation(api.combat.endCombat, { encounterId: other.encounterId });
    await expect(undo(other)).rejects.toThrow('deshacer');
    expect((await playerView(other)).last).toBeNull();
  });

  test('deshacer el fin del combate interrumpe el descanso abierto', async () => {
    const w = await world();
    await start(w);
    await w.master.as.mutation(api.combat.endCombat, { encounterId: w.encounterId });
    await startRest(w);
    await w.master.as.mutation(api.combat.undo, { encounterId: w.encounterId });
    expect((await restDocs(w))[0]!.status).toBe('cancelled');
  });
});

describe('deshacer el fin del combate con un descanso posterior', () => {
  async function restAfterCombat() {
    const w = await world();
    await start(w);
    await w.master.as.mutation(api.combat.endCombat, { encounterId: w.encounterId });
    await finish(w, await startRest(w, 'long'));
    return w;
  }
  const undoEnd = (w: CombatWorld) =>
    w.master.as.mutation(api.combat.undo, { encounterId: w.encounterId });

  test('se rechaza mientras el descanso no se deshaga, sin tocar las hojas', async () => {
    const w = await restAfterCombat();
    const rested = await sheet(w, w.lyraId);
    await expect(undoEnd(w)).rejects.toThrow('Deshaz primero el descanso.');
    expect(await sheet(w, w.lyraId)).toStrictEqual(rested);
  });

  test('tras deshacer el descanso, se puede', async () => {
    const w = await restAfterCombat();
    await undo(w);
    expect((await undoEnd(w)).undone).toBe(true);
  });

  test('si el descanso ya no se puede deshacer, no se reabre', async () => {
    const w = await restAfterCombat();
    const second = await startRest(w);
    await w.master.as.mutation(api.rests.interrupt, { restId: second });
    await expect(undoEnd(w)).rejects.toThrow('no se puede reabrir');

    const closed = await restAfterCombat();
    await closed.master.as.mutation(api.sessions.close, { sessionId: closed.sessionId });
    await expect(undoEnd(closed)).rejects.toThrow('no se puede reabrir');
  });
});

describe('dejar con 1 PV', () => {
  test('al momento, reinicia las salvaciones y deja descansar', async () => {
    const w = await world();
    const stabilize = (u = w.master) =>
      u.as.mutation(api.rests.stabilize, { sessionId: w.sessionId, characterId: w.lyraId });
    await expect(stabilize()).rejects.toThrow('0 PV');
    await patch(w, w.lyraId, { hp: 0, deathSaves: { successes: 1, failures: 2 } });
    await expect(stabilize(w.ana)).rejects.toThrow();
    expect((await masterView(w)).party[0]).toMatchObject({ canRest: false, canStabilize: true });
    await stabilize();
    expect(await sheet(w, w.lyraId)).toMatchObject({
      hp: 1,
      deathSaves: { successes: 0, failures: 0 },
    });
    await startRest(w);
    await patch(w, w.lyraId, { hp: 0, deathSaves: { successes: 0, failures: 3 } });
    await expect(stabilize()).rejects.toThrow('vivo');
    await start(w);
    await expect(stabilize()).rejects.toThrow('combate');
  });
});

describe('Cansancio entre combates', () => {
  async function secondEncounter(w: CombatWorld) {
    const encounterId = await w.master.as.mutation(api.encounters.create, {
      campaignId: w.campaignId,
      name: 'Otro',
    });
    await w.master.as.mutation(api.encounters.addCombatant, {
      encounterId,
      kind: 'monster',
      name: 'Rata',
      hp: 3,
      ac: 10,
    });
    return encounterId;
  }

  const pcIn = async (w: CombatWorld, encounterId: Id<'encounters'>, characterId: string) => {
    const mv = await w.master.as.query(api.combat.masterView, { encounterId });
    return mv.combatants.find((c) => c.characterId === characterId)!;
  };

  const exhaustionOf = async (w: CombatWorld, id: Id<'combatants'>) =>
    (await conditionsOf(w, id)).filter((c) => c.conditionKey === 'exhaustion');

  test('se guarda al terminar, vuelve a entrar y un descanso largo lo baja', async () => {
    const w = await world();
    await start(w);
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: await idOf(w, 'Lyra'),
      conditionKey: 'exhaustion',
      level: 3,
    });
    await w.master.as.mutation(api.combat.endCombat, { encounterId: w.encounterId });
    expect((await sheet(w, w.lyraId)).exhaustion).toBe(3);
    expect((await sheet(w, w.thorinId)).exhaustion).toBe(0);
    // Deshacer el fin lo devuelve.
    await w.master.as.mutation(api.combat.undo, { encounterId: w.encounterId });
    expect((await sheet(w, w.lyraId)).exhaustion).toBeUndefined();
    await w.master.as.mutation(api.combat.endCombat, { encounterId: w.encounterId });

    await finish(w, await startRest(w, 'long'));
    expect((await sheet(w, w.lyraId)).exhaustion).toBe(2);

    const second = await secondEncounter(w);
    // Lyra ya preparada (se refresca, sin duplicar); Thorin se añade después.
    await w.master.as.mutation(api.encounters.addCombatant, {
      encounterId: second,
      kind: 'pc',
      characterId: w.lyraId,
    });
    await patch(w, w.thorinId, { exhaustion: 1 });
    await w.master.as.mutation(api.combat.startCombat, {
      encounterId: second,
      characterIds: [w.lyraId],
    });
    const lyra = await pcIn(w, second, w.lyraId);
    expect(await exhaustionOf(w, lyra._id)).toMatchObject([
      { level: 2, duration: { kind: 'none' } },
    ]);
    await w.master.as.mutation(api.combat.addCombatant, {
      encounterId: second,
      kind: 'pc',
      characterId: w.thorinId,
    });
    const thorin = await pcIn(w, second, w.thorinId);
    expect(await exhaustionOf(w, thorin._id)).toMatchObject([{ level: 1 }]);
    await w.master.as.mutation(api.combat.endCombat, { encounterId: second });
    expect((await sheet(w, w.lyraId)).exhaustion).toBe(2);
    expect((await sheet(w, w.thorinId)).exhaustion).toBe(1);
  });

  test('un PJ preparado que no se elige también entra con él y no lo pierde', async () => {
    const w = await world();
    await patch(w, w.thorinId, { exhaustion: 4 });
    const encounterId = await secondEncounter(w);
    await w.master.as.mutation(api.encounters.addCombatant, {
      encounterId,
      kind: 'pc',
      characterId: w.thorinId,
    });
    await w.master.as.mutation(api.combat.startCombat, { encounterId, characterIds: [w.lyraId] });
    await w.master.as.mutation(api.combat.endCombat, { encounterId });
    expect((await sheet(w, w.thorinId)).exhaustion).toBe(4);
  });

  test('deshacer el inicio del combate quita el estado recreado', async () => {
    const w = await world();
    await patch(w, w.lyraId, { exhaustion: 2 });
    await start(w);
    const lyra = await idOf(w, 'Lyra');
    expect(await exhaustionOf(w, lyra)).toMatchObject([{ level: 2 }]);
    const count = () => w.t.run((ctx) => ctx.db.query('combatantConditions').collect());
    // Se deshacen las dos iniciativas y el inicio.
    for (let i = 0; i < 3; i++) {
      await w.master.as.mutation(api.combat.undo, { encounterId: w.encounterId });
    }
    expect(await count()).toHaveLength(0);
    expect((await sheet(w, w.lyraId)).exhaustion).toBe(2);
  });

  test('una muerte instantánea queda como tres fallos en la hoja', async () => {
    const w = await world();
    await start(w);
    const lyra = await idOf(w, 'Lyra');
    await w.t.run((ctx) => ctx.db.patch('combatants', lyra, { hp: 0, dead: true }));
    await w.master.as.mutation(api.combat.endCombat, { encounterId: w.encounterId });
    expect((await sheet(w, w.lyraId)).deathSaves.failures).toBe(3);
    expect((await masterView(w)).party[0]).toMatchObject({ dead: true, canStabilize: false });
  });
});

describe('borrado', () => {
  test('borrar un personaje lo quita de los descansos; borrar la campaña los borra', async () => {
    const w = await world();
    await finish(w, await startRest(w, 'long'));
    await w.bruno.as.mutation(api.characters.remove, { characterId: w.thorinId });
    expect((await restDocs(w))[0]!.participants.map((p) => p.characterId)).toEqual([w.lyraId]);
    await w.master.as.mutation(api.campaigns.remove, { campaignId: w.campaignId });
    expect(await restDocs(w)).toHaveLength(0);
  });
});
