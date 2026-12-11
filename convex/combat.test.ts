import { afterEach, describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import { setTestRng } from './lib/combat/rng';
import {
  byName,
  combatWorld,
  combatants,
  conditionsOf,
  idOf,
  pass,
  passUntil,
  patchCombatant,
  privateTexts,
  publicTexts,
  start,
  startRounds,
  fixRng,
} from './test.combat';
import { srdMonsterId } from './test.setup';

afterEach(() => setTestRng(null));

const names = async (w: Awaited<ReturnType<typeof combatWorld>>) =>
  (await combatants(w)).map((c) => c.name);

describe('iniciar el combate (§6.10)', () => {
  test('pasa a activo con ronda 0, copia a los PJ conectados y los monstruos tiran solos', async () => {
    const w = await combatWorld();
    fixRng();
    await w.master.as.mutation(api.combat.startCombat, { encounterId: w.encounterId });
    const mv = await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId });
    expect(mv.encounter).toMatchObject({ status: 'active', round: 0, sessionId: w.sessionId });
    expect(mv.encounter.currentCombatantId).toBeUndefined();
    expect(mv.encounter.version).toBe(1);
    const lyra = await byName(w, 'Lyra');
    expect(lyra).toMatchObject({
      kind: 'pc',
      hp: 30,
      hpMax: 30,
      ac: 16,
      initMod: 2,
      deathSaves: { successes: 0, failures: 0 },
    });
    expect(lyra.initiative).toBeUndefined();
    expect((await byName(w, 'Guerrero goblin A')).initiative).toBe(12);
    expect((await byName(w, 'Ogro A')).initiative).toBe(9);
    expect(await publicTexts(w)).toEqual(['Comienza el combate. Tira tu iniciativa.']);
  });

  test('con groupMonsters una sola tirada por monstruo del bestiario', async () => {
    const w = await combatWorld();
    // d20 del grupo de goblins = 15; el Ogro tira otro 4.
    fixRng([15, 4]);
    await w.master.as.mutation(api.combat.startCombat, {
      encounterId: w.encounterId,
      groupMonsters: true,
    });
    for (const n of ['A', 'B', 'C', 'D']) {
      expect((await byName(w, `Guerrero goblin ${n}`)).initiative).toBe(17);
    }
    expect((await byName(w, 'Ogro A')).initiative).toBe(3);
  });

  test('solo entran los PJ conectados (latido de hace menos de 45 s), o los que elija el Master', async () => {
    const w = await combatWorld();
    await w.t.run(async (ctx) => {
      const row = (await ctx.db.query('sessionPlayers').collect()).find(
        (r) => r.userId === w.bruno.userId,
      )!;
      await ctx.db.patch('sessionPlayers', row._id, { lastSeen: Date.now() - 60_000 });
    });
    fixRng();
    await w.master.as.mutation(api.combat.startCombat, { encounterId: w.encounterId });
    expect(await names(w)).toContain('Lyra');
    expect(await names(w)).not.toContain('Thorin');
    // El Master puede añadirlo después (a mitad de combate).
    await w.master.as.mutation(api.combat.addCombatant, {
      encounterId: w.encounterId,
      kind: 'pc',
      characterId: w.thorinId,
    });
    expect(await names(w)).toContain('Thorin');
  });

  test('el Master puede elegir los personajes', async () => {
    const w = await combatWorld();
    fixRng();
    await w.master.as.mutation(api.combat.startCombat, {
      encounterId: w.encounterId,
      characterIds: [w.thorinId],
    });
    expect(await names(w)).toContain('Thorin');
    expect(await names(w)).not.toContain('Lyra');
  });

  test('exige una sesión abierta, un solo combate activo por campaña y ser el Master', async () => {
    const w = await combatWorld();
    await expect(
      w.ana.as.mutation(api.combat.startCombat, { encounterId: w.encounterId }),
    ).rejects.toThrow(/prepared|no existe|Encuentro no encontrado|Solo el Master/);
    await w.master.as.mutation(api.sessions.close, { sessionId: w.sessionId });
    await expect(
      w.master.as.mutation(api.combat.startCombat, { encounterId: w.encounterId }),
    ).rejects.toThrow(/sesión/);
    const sessionId = await w.master.as.mutation(api.sessions.open, { campaignId: w.campaignId });
    expect(sessionId).not.toBe(w.sessionId);

    fixRng();
    await w.master.as.mutation(api.combat.startCombat, { encounterId: w.encounterId });
    await expect(
      w.master.as.mutation(api.combat.startCombat, { encounterId: w.encounterId }),
    ).rejects.toThrow(/ya empezó/);
    const other = await w.master.as.mutation(api.encounters.create, {
      campaignId: w.campaignId,
      name: 'Otro',
    });
    await expect(
      w.master.as.mutation(api.combat.startCombat, { encounterId: other }),
    ).rejects.toThrow(/combate en curso/);
    await expect(
      w.outsider.as.mutation(api.combat.startCombat, { encounterId: other }),
    ).rejects.toThrow();
  });

  test('respeta el máximo de 25 combatientes', async () => {
    const w = await combatWorld();
    await w.master.as.mutation(api.encounters.addMonsters, {
      encounterId: w.encounterId,
      monsterId: await srdMonsterId(w.t, 'goblin-warrior'),
      quantity: 19,
    });
    fixRng();
    // 5 + 19 = 24 monstruos + 2 PJ = 26.
    await expect(
      w.master.as.mutation(api.combat.startCombat, { encounterId: w.encounterId }),
    ).rejects.toThrow(/25/);
  });
});

describe('iniciativa y orden (§6.2, §6.3)', () => {
  test('el jugador tira la suya (app o físico), no la de otro y no dos veces; el d20 se valida', async () => {
    const w = await combatWorld();
    fixRng();
    await w.master.as.mutation(api.combat.startCombat, { encounterId: w.encounterId });
    const lyra = await idOf(w, 'Lyra');
    const thorin = await idOf(w, 'Thorin');
    await expect(
      w.ana.as.mutation(api.combat.rollInitiative, { combatantId: thorin }),
    ).rejects.toThrow(/tu personaje/);
    await expect(
      w.ana.as.mutation(api.combat.rollInitiative, {
        combatantId: lyra,
        source: 'physical',
        physical: [21],
      }),
    ).rejects.toThrow(/entre 1 y 20/);
    await expect(
      w.ana.as.mutation(api.combat.rollInitiative, { combatantId: lyra, source: 'physical' }),
    ).rejects.toThrow(/d20/);
    fixRng([14]);
    const r = await w.ana.as.mutation(api.combat.rollInitiative, { combatantId: lyra });
    expect(r).toMatchObject({ kept: 14, total: 16 });
    await expect(
      w.ana.as.mutation(api.combat.rollInitiative, { combatantId: lyra }),
    ).rejects.toThrow(/Ya tiraste/);
    // El Master sí puede repetirla; con ventaja se quedan el mayor de dos.
    fixRng([2, 18]);
    const again = await w.master.as.mutation(api.combat.rollInitiative, {
      combatantId: lyra,
      mode: 'advantage',
    });
    expect(again).toMatchObject({ kept: 18, total: 20 });
    expect(await publicTexts(w)).toContain('Lyra saca 20 de iniciativa.');
    // Los monstruos tiran con la app; el texto público de un oculto no existe.
    expect((await publicTexts(w)).join('\n')).not.toContain('Ogro');
  });

  test('beginRounds exige la iniciativa de todos y deja la ronda 1 con el primero', async () => {
    const w = await combatWorld();
    fixRng();
    await w.master.as.mutation(api.combat.startCombat, { encounterId: w.encounterId });
    await expect(
      w.master.as.mutation(api.combat.beginRounds, { encounterId: w.encounterId }),
    ).rejects.toThrow(/Falta la iniciativa de: Lyra, Thorin/);
    await expect(
      w.ana.as.mutation(api.combat.beginRounds, { encounterId: w.encounterId }),
    ).rejects.toThrow(/Master/);
    await start(w).catch(() => undefined);
  });

  test('orden de mayor a menor con desempates (mod., PJ antes que monstruos)', async () => {
    const w = await combatWorld();
    fixRng();
    await w.master.as.mutation(api.combat.startCombat, { encounterId: w.encounterId });
    const set = async (name: string, initiative: number) =>
      w.master.as.mutation(api.combat.setInitiative, {
        combatantId: await idOf(w, name),
        initiative,
      });
    await set('Lyra', 12); // mod +2
    await set('Thorin', 12); // mod +1
    // Los goblins (mod +2, monstruos) también sacan 12.
    await w.master.as.mutation(api.combat.beginRounds, { encounterId: w.encounterId });
    // Lyra (12, +2, PJ) antes que los goblins (12, +2, monstruo), luego Thorin (12, +1).
    expect(await names(w)).toEqual([
      'Lyra',
      'Guerrero goblin A',
      'Guerrero goblin B',
      'Guerrero goblin C',
      'Guerrero goblin D',
      'Thorin',
      'Ogro A',
    ]);
    await expect(
      w.master.as.mutation(api.combat.setInitiative, {
        combatantId: await idOf(w, 'Lyra'),
        initiative: 500,
      }),
    ).rejects.toThrow(/entre/);
  });

  test('beginRounds pone la ronda 1 y el turno del primero; el jugador ve su iniciativa', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const mv = await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId });
    expect(mv.encounter.round).toBe(1);
    expect(mv.encounter.currentCombatantId).toBe(await idOf(w, 'Lyra'));
    expect(await names(w)).toEqual([
      'Lyra',
      'Thorin',
      'Guerrero goblin A',
      'Guerrero goblin B',
      'Guerrero goblin C',
      'Guerrero goblin D',
      'Ogro A',
    ]);
    await expect(
      w.master.as.mutation(api.combat.beginRounds, { encounterId: w.encounterId }),
    ).rejects.toThrow(/ya empezaron/);
    await expect(
      w.master.as.mutation(api.combat.rollInitiative, { combatantId: await idOf(w, 'Lyra') }),
    ).rejects.toThrow(/antes de empezar/);
    const pv = await w.bruno.as.query(api.combat.playerView, { encounterId: w.encounterId });
    expect(pv?.combatants.find((c) => c.name === 'Lyra')).toMatchObject({ initiative: 19 });
  });

  test('reorder: el orden manual manda y el recién llegado entra según su total', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const order = (await combatants(w)).map((c) => c._id);
    const reversed = [...order].reverse();
    await w.master.as.mutation(api.combat.reorder, { encounterId: w.encounterId, order: reversed });
    expect((await names(w))[0]).toBe('Ogro A');
    expect((await names(w)).at(-1)).toBe('Lyra');
    await expect(
      w.master.as.mutation(api.combat.reorder, {
        encounterId: w.encounterId,
        order: order.slice(1),
      }),
    ).rejects.toThrow(/todos los combatientes/);
    await expect(
      w.ana.as.mutation(api.combat.reorder, { encounterId: w.encounterId, order }),
    ).rejects.toThrow(/Master/);
    // Entra un monstruo con 14: queda entre los de 12 y los de 16... en el orden manual, delante del primero al que gana.
    await w.master.as.mutation(api.combat.addCombatant, {
      encounterId: w.encounterId,
      kind: 'monster',
      name: 'Lobo',
      hp: 11,
      ac: 13,
      initiative: 14,
    });
    const after = await names(w);
    expect(after.indexOf('Lobo')).toBeLessThan(after.indexOf('Lyra'));
    // En un orden manual entra delante del primero al que le gana (aquí, el de 9 del Ogro).
    expect(after.indexOf('Lobo')).toBe(0);
    // Tirar de nuevo una iniciativa vuelve al orden natural.
    await w.master.as.mutation(api.combat.setInitiative, {
      combatantId: await idOf(w, 'Lobo'),
      initiative: 30,
    });
    expect((await names(w))[0]).toBe('Lobo');
  });

  test('a mitad de combate: tira al entrar y, si queda antes del turno actual, actúa en la siguiente ronda', async () => {
    const w = await combatWorld();
    await startRounds(w);
    await passUntil(w, 'Guerrero goblin B');
    fixRng([18]); // d20 = 18 + mod. 0
    const r = await w.master.as.mutation(api.combat.addCombatant, {
      encounterId: w.encounterId,
      kind: 'monster',
      name: 'Refuerzo',
      hp: 7,
      ac: 12,
    });
    expect(r.initiative).toBe(18);
    // Su lugar (18) queda antes del turno actual (goblin B): no le toca hasta la ronda 2.
    await passUntil(w, 'Ogro A');
    await pass(w);
    const mv = await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId });
    expect(mv.encounter.round).toBe(2);
    expect(mv.encounter.currentCombatantId).toBe(await idOf(w, 'Lyra'));
    await pass(w);
    expect(
      (await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId })).encounter
        .currentCombatantId,
    ).toBe(await idOf(w, 'Refuerzo'));
  });
});

describe('nextTurn (§6.3, §10.3)', () => {
  test('avanza, da la vuelta subiendo la ronda y salta derrotados y retirados', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const goblinB = await idOf(w, 'Guerrero goblin B');
    await patchCombatant(w, goblinB, { hp: 0, defeated: true });
    await w.master.as.mutation(api.combat.retireCombatant, {
      combatantId: await idOf(w, 'Guerrero goblin C'),
      retired: true,
    });
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      await pass(w);
      const mv = await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId });
      seen.push(
        `${mv.encounter.round}:${mv.combatants.find((c) => c._id === mv.encounter.currentCombatantId)!.name}`,
      );
    }
    expect(seen).toEqual([
      '1:Thorin',
      '1:Guerrero goblin A',
      '1:Guerrero goblin D',
      '1:Ogro A',
      '2:Lyra',
      '2:Thorin',
    ]);
  });

  test('doble toque: si ya no es el turno esperado, no hace nada y lo devuelve así', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const first = await w.ana.as.mutation(api.combat.nextTurn, {
      encounterId: w.encounterId,
      expectedCombatantId: lyra,
    });
    expect(first).toMatchObject({ changed: true, round: 1 });
    const versionAfter = (
      await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId })
    ).encounter.version;
    const second = await w.ana.as.mutation(api.combat.nextTurn, {
      encounterId: w.encounterId,
      expectedCombatantId: lyra,
    });
    expect(second).toEqual({ changed: false, currentCombatantId: await idOf(w, 'Thorin') });
    const mv = await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId });
    expect(mv.encounter.version).toBe(versionAfter);
    expect(mv.encounter.currentCombatantId).toBe(await idOf(w, 'Thorin'));
  });

  test('permisos: el jugador solo pasa el turno de su PJ y solo en su turno; el Master siempre', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const thorin = await idOf(w, 'Thorin');
    // Bruno intenta pasar el turno de Lyra (no es su PJ).
    await expect(
      w.bruno.as.mutation(api.combat.nextTurn, {
        encounterId: w.encounterId,
        expectedCombatantId: lyra,
      }),
    ).rejects.toThrow(/tu personaje/);
    // Bruno toca "pasar" fuera de su turno: no hace nada.
    const out = await w.bruno.as.mutation(api.combat.nextTurn, {
      encounterId: w.encounterId,
      expectedCombatantId: thorin,
    });
    expect(out).toMatchObject({ changed: false, currentCombatantId: lyra });
    await expect(
      w.outsider.as.mutation(api.combat.nextTurn, {
        encounterId: w.encounterId,
        expectedCombatantId: lyra,
      }),
    ).rejects.toThrow();
    // El Master pasa el turno de cualquiera.
    await pass(w);
    expect(
      (await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId })).encounter
        .currentCombatantId,
    ).toBe(thorin);
  });

  test('no se puede pasar el turno antes de la ronda 1', async () => {
    const w = await combatWorld();
    await start(w);
    await expect(
      w.master.as.mutation(api.combat.nextTurn, {
        encounterId: w.encounterId,
        expectedCombatantId: await idOf(w, 'Lyra'),
      }),
    ).rejects.toThrow(/primera ronda/);
  });

  test('el turno de un monstruo oculto se anuncia como "Turno de los enemigos"', async () => {
    const w = await combatWorld();
    await startRounds(w);
    await passUntil(w, 'Ogro A');
    const log = await publicTexts(w);
    expect(log).toContain('Turno de los enemigos.');
    expect(log.join('\n')).not.toContain('Ogro');
    expect((await privateTexts(w)).join('\n')).toContain('Ogro A (oculto)');
    const pv = await w.ana.as.query(api.combat.playerView, { encounterId: w.encounterId });
    expect(pv?.encounter).toMatchObject({ enemyTurn: true, currentCombatantId: null });
    // Un jugador que pasa el turno cuando le toca a un oculto no recibe su id.
    const out = await w.ana.as.mutation(api.combat.nextTurn, {
      encounterId: w.encounterId,
      expectedCombatantId: await idOf(w, 'Lyra'),
    });
    expect(out).toEqual({ changed: false, currentCombatantId: null });
  });
});

describe('estados y duración (§6.4, §6.10)', () => {
  test('N rondas: se restan al final del turno del afectado y vencen solos, con registro', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const goblinA = await idOf(w, 'Guerrero goblin A');
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: goblinA,
      conditionKey: 'prone',
      duration: { kind: 'rounds', n: 2 },
    });
    expect(await conditionsOf(w, goblinA)).toHaveLength(1);
    await passUntil(w, 'Guerrero goblin A');
    await pass(w); // fin del turno de A: quedan 1 ronda
    expect((await conditionsOf(w, goblinA))[0]!.duration).toEqual({ kind: 'rounds', n: 1 });
    await passUntil(w, 'Guerrero goblin A');
    await pass(w); // segundo fin: vence
    expect(await conditionsOf(w, goblinA)).toHaveLength(0);
    expect((await publicTexts(w)).join('\n')).toContain(
      'Termina el estado Derribado de Guerrero goblin A.',
    );
  });

  test('un estado de 1 ronda aplicado a un PJ vence al final de su turno', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: lyra,
      conditionKey: 'poisoned',
      duration: { kind: 'rounds', n: 1 },
    });
    await pass(w);
    expect(await conditionsOf(w, lyra)).toHaveLength(0);
  });

  test('hasta el final / el inicio del próximo turno de X', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const goblinA = await idOf(w, 'Guerrero goblin A');
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: goblinA,
      conditionKey: 'restrained',
      duration: { kind: 'untilEndOfTurn', combatantId: lyra },
      sourceCombatantId: lyra,
    });
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: goblinA,
      conditionKey: 'frightened',
      duration: { kind: 'untilStartOfTurn', combatantId: lyra },
    });
    // Turno de Lyra: al terminarlo, vence "hasta el final del turno de Lyra".
    await pass(w);
    expect((await conditionsOf(w, goblinA)).map((c) => c.conditionKey)).toEqual(['frightened']);
    // "Hasta el inicio del próximo turno de Lyra": sigue durante el resto de la ronda 1.
    await passUntil(w, 'Ogro A');
    expect((await conditionsOf(w, goblinA)).map((c) => c.conditionKey)).toEqual(['frightened']);
    await pass(w);
    expect(await conditionsOf(w, goblinA)).toHaveLength(0);
  });

  test('hasta que pase una salvación: se pide al final del turno y se resuelve con una tirada', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: lyra,
      conditionKey: 'charmed',
      duration: { kind: 'untilSave', ability: 'wis', dc: 13 },
    });
    await w.ana.as.mutation(api.combat.nextTurn, {
      encounterId: w.encounterId,
      expectedCombatantId: lyra,
    });
    const pending = (await byName(w, 'Lyra')).pending!;
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ kind: 'condition', ability: 'wis', dc: 13 });
    const first = pending[0];
    if (first?.kind !== 'condition') throw new Error('se esperaba una salvación de estado');
    const conditionId = first.conditionId;
    // La ve el propio jugador, no el otro.
    const mine = await w.ana.as.query(api.combat.playerView, { encounterId: w.encounterId });
    expect(mine?.combatants.find((c) => c.name === 'Lyra')).toHaveProperty('pending');
    const theirs = await w.bruno.as.query(api.combat.playerView, { encounterId: w.encounterId });
    expect(theirs?.combatants.find((c) => c.name === 'Lyra')).not.toHaveProperty('pending');
    // Falla (SAB 12 = +1: d20 6 + 1 = 7 < 13): sigue hechizada, sin pendiente.
    await expect(
      w.bruno.as.mutation(api.combat.resolvePending, {
        combatantId: lyra,
        kind: 'condition',
        conditionId,
        source: 'physical',
        physical: [6],
      }),
    ).rejects.toThrow(/tu personaje/);
    await w.ana.as.mutation(api.combat.resolvePending, {
      combatantId: lyra,
      kind: 'condition',
      conditionId,
      source: 'physical',
      physical: [6],
    });
    expect((await byName(w, 'Lyra')).pending).toBeUndefined();
    expect(await conditionsOf(w, lyra)).toHaveLength(1);
    // La siguiente vuelta la supera (d20 14 + 1 = 15 >= 13) y se libra.
    await passUntil(w, 'Lyra');
    await w.ana.as.mutation(api.combat.nextTurn, {
      encounterId: w.encounterId,
      expectedCombatantId: lyra,
    });
    const again = (await byName(w, 'Lyra')).pending![0];
    if (again?.kind !== 'condition') throw new Error('se esperaba una salvación de estado');
    const res = await w.ana.as.mutation(api.combat.resolvePending, {
      combatantId: lyra,
      kind: 'condition',
      conditionId: again.conditionId,
      source: 'physical',
      physical: [14],
    });
    expect(res).toMatchObject({ success: true, total: 15 });
    expect(await conditionsOf(w, lyra)).toHaveLength(0);
    expect(await publicTexts(w)).toContain('Lyra supera la salvación y se libra de Hechizado.');
  });

  test('Cansancio cambia de nivel en lugar de duplicarse; los estados repetidos no se duplican', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const add = (key: string, extra: object = {}) =>
      w.master.as.mutation(api.combat.addCondition, {
        combatantId: lyra,
        conditionKey: key,
        ...extra,
      });
    await add('exhaustion', { level: 2 });
    await add('exhaustion');
    await add('exhaustion', { level: 5 });
    const ex = (await conditionsOf(w, lyra)).filter((c) => c.conditionKey === 'exhaustion');
    expect(ex).toHaveLength(1);
    expect(ex[0]!.level).toBe(5);
    await expect(add('exhaustion', { level: 7 })).rejects.toThrow(/1 a 6/);
    await expect(add('prone', { level: 2 })).rejects.toThrow(/Cansancio/);
    await add('prone');
    await add('prone', { duration: { kind: 'rounds', n: 3 } });
    expect((await conditionsOf(w, lyra)).filter((c) => c.conditionKey === 'prone')).toHaveLength(1);
    await add('custom', { custom: { name: 'Bendecido', description: '+1d4', color: 'oro' } });
    expect((await conditionsOf(w, lyra)).map((c) => c.conditionKey)).toContain('custom');
    await expect(add('custom')).rejects.toThrow(/personalizado/);
    await expect(add('volando')).rejects.toThrow(/no existe/);
    await expect(add('prone', { duration: { kind: 'rounds', n: 0 } })).rejects.toThrow(/rondas/);
  });

  test('solo el Master toca los estados', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    await expect(
      w.ana.as.mutation(api.combat.addCondition, { combatantId: lyra, conditionKey: 'prone' }),
    ).rejects.toThrow(/Master/);
    const { conditionId } = await w.master.as.mutation(api.combat.addCondition, {
      combatantId: lyra,
      conditionKey: 'prone',
    });
    await expect(w.ana.as.mutation(api.combat.removeCondition, { conditionId })).rejects.toThrow(
      /Master/,
    );
    await expect(w.bruno.as.mutation(api.combat.removeCondition, { conditionId })).rejects.toThrow(
      /Master/,
    );
    await w.master.as.mutation(api.combat.removeCondition, { conditionId });
    expect(await conditionsOf(w, lyra)).toHaveLength(0);
    await expect(w.master.as.mutation(api.combat.removeCondition, { conditionId })).rejects.toThrow(
      /ya no está/,
    );
  });
});
