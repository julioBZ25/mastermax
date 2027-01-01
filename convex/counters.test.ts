import { afterEach, describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { setTestRng } from './lib/combat/rng';
import { combatWorld, idOf, start, startRounds, type CombatWorld } from './test.combat';
import { nameUsers } from './test.setup';

afterEach(() => setTestRng(null));

type Counter = NonNullable<Doc<'characters'>['counters']>[number];

const SECRET = 'Varita secreta';
const LIST: Counter[] = [
  {
    id: 'wind',
    name: 'Tomar aliento',
    key: 'second-wind',
    total: 2,
    used: 0,
    recharge: 'shortOne',
  },
  { id: 'wand', name: SECRET, total: 30, used: 0, recharge: 'long' },
];

const sheet = async (w: CombatWorld, id: Id<'characters'> = w.lyraId) =>
  (await w.t.run((ctx) => ctx.db.get('characters', id)))!;
const used = async (w: CombatWorld) => (await sheet(w)).counters?.map((c) => c.used);
const setList = (w: CombatWorld, counters: Counter[] | undefined, id = w.lyraId) =>
  w.t.run((ctx) => ctx.db.patch('characters', id, { counters }));

async function world() {
  const w = await combatWorld();
  await setList(w, LIST);
  return w;
}

const save = (w: CombatWorld, counters: object[], u = w.ana, characterId = w.lyraId) =>
  u.as.mutation(api.characters.saveCounters, { characterId, counters: counters as never });
const change = (w: CombatWorld, counterId: string, delta: number, u = w.ana) =>
  u.as.mutation(api.characters.changeCounter, { characterId: w.lyraId, counterId, delta });
const inCombat = async (w: CombatWorld, counterId: string, delta: number, u = w.ana) =>
  u.as.mutation(api.combat.changeCounter, {
    combatantId: await idOf(w, 'Lyra'),
    counterId,
    delta,
  });
const undoCombat = (w: CombatWorld, u = w.ana) =>
  u.as.mutation(api.combat.undo, { encounterId: w.encounterId });

describe('editor y fuera de combate', () => {
  test('solo el dueño guarda y gasta; con validaciones', async () => {
    const w = await world();
    for (const u of [w.bruno, w.master, w.outsider]) {
      await expect(save(w, [], u)).rejects.toThrow();
      await expect(change(w, 'wind', 1, u)).rejects.toThrow();
    }
    await expect(change(w, 'wind', 3)).rejects.toThrow('No quedan');
    await expect(change(w, 'wind', -1)).rejects.toThrow('devolver');
    await expect(change(w, 'nada', 1)).rejects.toThrow('no existe');
    await expect(save(w, [{ name: '', total: 1, recharge: 'long' }])).rejects.toThrow('nombre');
    await change(w, 'wand', 12);
    await change(w, 'wand', -2);
    expect(await used(w)).toEqual([0, 10]);
  });

  test('editar: bajar el total recorta los gastados; ids estables; lista vacía quita el campo', async () => {
    const w = await world();
    await change(w, 'wand', 12);
    await save(w, [{ id: 'wand', name: SECRET, total: 5, recharge: 'long' }]);
    expect((await sheet(w)).counters).toEqual([
      { id: 'wand', name: SECRET, total: 5, used: 5, recharge: 'long' },
    ]);
    await save(w, []);
    expect(await sheet(w)).not.toHaveProperty('counters');
    // Un personaje sin el campo se lee como lista vacía.
    const get = await w.bruno.as.query(api.characters.get, { characterId: w.thorinId });
    expect(get).toMatchObject({ counters: [], inCombat: false });
  });

  test('con un combate activo la ficha no deja; al terminar, sí', async () => {
    const w = await world();
    await start(w);
    await expect(change(w, 'wind', 1)).rejects.toThrow('pestaña «Hoja»');
    const get = await w.ana.as.query(api.characters.get, { characterId: w.lyraId });
    expect(get?.inCombat).toBe(true);
    await w.master.as.mutation(api.combat.endCombat, { encounterId: w.encounterId });
    await change(w, 'wind', 1);
    expect(await used(w)).toEqual([1, 0]);
  });
});

describe('en combate', () => {
  test('el dueño en cualquier turno o el Master; nadie más', async () => {
    const w = await world();
    await startRounds(w);
    await inCombat(w, 'wind', 1);
    await inCombat(w, 'wand', 4, w.master);
    for (const u of [w.bruno, w.outsider])
      await expect(inCombat(w, 'wind', 1, u)).rejects.toThrow();
    expect(await used(w)).toEqual([1, 4]);
    await expect(inCombat(w, 'wind', 5)).rejects.toThrow('No quedan');
  });

  test('registro solo para el Master, y deshacer devuelve solo el contador', async () => {
    const w = await world();
    await startRounds(w);
    await inCombat(w, 'wand', 4);
    const log = await w.master.as.query(api.combat.masterLog, { encounterId: w.encounterId });
    expect(log[0]).toMatchObject({
      type: 'counter_changed',
      text: `Lyra usa ${SECRET} (4 usos). Quedan 26 de 30.`,
    });
    // Mientras tanto la ficha cambia: se quita otro contador y se renombra este.
    await save(w, [{ id: 'wand', name: 'Otro nombre', total: 30, recharge: 'long' }]);
    await undoCombat(w);
    expect((await sheet(w)).counters).toEqual([
      { id: 'wand', name: 'Otro nombre', total: 30, used: 0, recharge: 'long' },
    ]);
  });

  test('si el contador se quitó, deshacer no lo resucita y lo dice', async () => {
    const w = await world();
    await startRounds(w);
    await inCombat(w, 'wind', 1);
    await save(w, [{ id: 'wand', name: SECRET, total: 30, recharge: 'long' }]);
    expect(await undoCombat(w)).toMatchObject({ undone: true, counterGone: true });
    expect((await sheet(w)).counters).toHaveLength(1);
    const log = await w.master.as.query(api.combat.masterLog, { encounterId: w.encounterId });
    expect(log[0]!.text).toContain('ya no está en la hoja');
  });

  test('un jugador no deshace lo que gastó el Master', async () => {
    const w = await world();
    await startRounds(w);
    await inCombat(w, 'wind', 1, w.master);
    await expect(undoCombat(w)).rejects.toThrow('tu último evento');
    await undoCombat(w, w.master);
    expect(await used(w)).toEqual([0, 0]);
  });
});

describe('secreto (§7)', () => {
  test('el registro lo leen el dueño y el Master, nadie más', async () => {
    const w = await world();
    const spectator = await w.makeUser('Mirón');
    await nameUsers(spectator);
    await w.master.as.mutation(api.campaigns.addPlayer, {
      campaignId: w.campaignId,
      userId: spectator.userId,
    });
    await startRounds(w);
    await inCombat(w, 'wand', 2);
    // Gasta el Master: el dueño sigue siendo quien lo lee.
    await inCombat(w, 'wind', 1, w.master);
    const args = { encounterId: w.encounterId };
    const logOf = (u: CombatWorld['ana']) => u.as.query(api.combat.playerLog, args);
    const mine = (await logOf(w.ana)).filter((e) => e.text.includes(' usa '));
    expect(mine.map((e) => e.text)).toEqual([
      'Lyra usa Tomar aliento. Quedan 1 de 2.',
      `Lyra usa ${SECRET} (2 usos). Quedan 28 de 30.`,
    ]);
    expect(mine[0]!.textEn).toBe('Lyra uses Second Wind. 1 of 2 left.');
    expect(Object.keys(mine[0]!).sort()).toEqual(['at', 'text', 'textEn', 'version']);
    for (const u of [w.bruno, spectator]) {
      const text = JSON.stringify([await logOf(u), await u.as.query(api.combat.playerView, args)]);
      for (const name of [SECRET, 'Tomar aliento', 'Second Wind', 'ownerText', 'ownerUserId']) {
        expect(text).not.toContain(name);
      }
      expect(await logOf(u)).toHaveLength((await logOf(w.ana)).length - 2);
    }
    const master = await w.master.as.query(api.combat.masterLog, args);
    expect(master.filter((e) => e.text.includes(SECRET))).toHaveLength(1);
    expect(JSON.stringify(await logOf(w.master))).not.toContain(SECRET);

    // Deshecho, desaparece del registro del dueño.
    await undoCombat(w, w.master);
    const after = JSON.stringify(await logOf(w.ana));
    expect(after).not.toContain('Tomar aliento');
    expect(after).toContain(SECRET);
  });

  test('borrar el personaje suelta al dueño de sus sucesos', async () => {
    const w = await world();
    await startRounds(w);
    await inCombat(w, 'wind', 1);
    await w.ana.as.mutation(api.characters.remove, { characterId: w.lyraId });
    const events = await w.t.run((ctx) => ctx.db.query('events').collect());
    for (const e of events) {
      expect(e).not.toHaveProperty('ownerUserId');
      expect(e).not.toHaveProperty('ownerText');
    }
  });

  test('otro jugador no recibe ningún nombre de contador', async () => {
    const w = await world();
    const restId = await w.master.as.mutation(api.rests.start, {
      sessionId: w.sessionId,
      kind: 'long',
      characterIds: [w.lyraId, w.thorinId],
    });
    await change(w, 'wand', 3);
    await change(w, 'wind', 1);
    const seen: unknown[] = [];
    const look = async () => {
      seen.push(
        await w.bruno.as.query(api.rests.current, { sessionId: w.sessionId }),
        await w.bruno.as.query(api.characters.get, { characterId: w.lyraId }),
        await w.bruno.as.query(api.campaigns.get, { campaignId: w.campaignId }),
        await w.bruno.as.query(api.sessions.get, { sessionId: w.sessionId }),
      );
    };
    await look();
    await w.master.as.mutation(api.rests.finish, { restId });
    await look();
    await startRounds(w);
    await inCombat(w, 'wand', 2);
    await inCombat(w, 'wind', 1, w.master);
    await look();
    seen.push(
      await w.bruno.as.query(api.combat.playerView, { encounterId: w.encounterId }),
      await w.bruno.as.query(api.combat.playerLog, { encounterId: w.encounterId }),
    );
    await undoCombat(w, w.master);
    seen.push(await w.bruno.as.query(api.combat.playerLog, { encounterId: w.encounterId }));
    const text = JSON.stringify(seen);
    for (const name of [SECRET, 'Tomar aliento', 'Second Wind', 'second-wind', 'counter_']) {
      expect(text).not.toContain(name);
    }
    // El Master sí lo tiene en su vista.
    const mv = await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId });
    expect(JSON.stringify(mv)).toContain(SECRET);
  });
});

describe('descansos', () => {
  const rest = async (w: CombatWorld, kind: 'short' | 'long') => {
    const restId = await w.master.as.mutation(api.rests.start, {
      sessionId: w.sessionId,
      kind,
      characterIds: [w.lyraId],
    });
    const view = await w.ana.as.query(api.rests.current, { sessionId: w.sessionId });
    if (view?.role !== 'player') throw new Error('sin vista');
    const preview = view.open!.me.preview;
    await w.master.as.mutation(api.rests.finish, { restId });
    return preview;
  };
  const undo = (w: CombatWorld) =>
    w.master.as.mutation(api.rests.undoLast, { sessionId: w.sessionId });
  const results = async (w: CombatWorld) => {
    const view = await w.ana.as.query(api.rests.current, { sessionId: w.sessionId });
    return view!.last!.results[0]!.changes;
  };

  test('el corto y el largo recargan según el modo, lo anuncian y se deshacen', async () => {
    const w = await world();
    await setList(w, [
      { ...LIST[0]!, used: 2 },
      { ...LIST[1]!, used: 5 },
    ]);
    const short = await rest(w, 'short');
    expect(short).toEqual([
      {
        kind: 'counter',
        name: 'Tomar aliento',
        key: 'second-wind',
        withClass: false,
        n: 1,
      },
    ]);
    expect(await used(w)).toEqual([1, 5]);
    expect(await results(w)).toEqual(short);
    expect(await undo(w)).toEqual({ skipped: [] });
    expect(await used(w)).toEqual([2, 5]);
    const long = await rest(w, 'long');
    expect(long.filter((c) => c.kind === 'counter').map((c) => 'n' in c && c.n)).toEqual([2, 5]);
    expect(await used(w)).toEqual([0, 0]);
    await undo(w);
    expect(await used(w)).toEqual([2, 5]);
  });

  test('renombrar o añadir después no impide deshacer; gastar uno recargado sí', async () => {
    const w = await world();
    await setList(w, [{ ...LIST[0]!, used: 2 }]);
    await rest(w, 'long');
    await save(w, [
      { id: 'wind', name: 'Aliento propio', total: 1, recharge: 'long' },
      { name: 'Nuevo', total: 2, recharge: 'long' },
    ]);
    expect(await undo(w)).toEqual({ skipped: [] });
    expect((await sheet(w)).counters).toMatchObject([
      { name: 'Aliento propio', used: 1, total: 1 },
      { name: 'Nuevo', used: 0 },
    ]);
    await rest(w, 'long');
    await change(w, 'wind', 1);
    expect(await undo(w)).toEqual({ skipped: ['Lyra'] });
    expect((await sheet(w)).counters![0]!.used).toBe(1);
  });

  test('un descanso guardado sin contadores se sigue pudiendo deshacer', async () => {
    const w = await world();
    await setList(w, undefined);
    await w.t.run((ctx) => ctx.db.patch('characters', w.lyraId, { hp: 10 }));
    await rest(w, 'long');
    const docs = await w.t.run((ctx) => ctx.db.query('rests').collect());
    expect(docs[0]!.participants[0]!.after).not.toHaveProperty('counters');
    expect(docs[0]!.participants[0]!.before).not.toHaveProperty('counters');
    // Contadores creados (y gastados) después del descanso.
    await setList(w, [{ ...LIST[1]!, used: 3 }]);
    expect(await undo(w)).toEqual({ skipped: [] });
    expect((await sheet(w)).hp).toBe(10);
    expect(await used(w)).toEqual([3]);
  });
});
