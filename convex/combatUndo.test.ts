import { afterEach, describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { setTestRng } from './lib/combat/rng';
import {
  byName,
  combatWorld,
  conditionsOf,
  idOf,
  pass,
  passUntil,
  privateTexts,
  publicTexts,
  snapshot,
  start,
  startRounds,
  fixRng,
  type CombatWorld,
} from './test.combat';

afterEach(() => setTestRng(null));

/** Ejecuta `act`, deshace como Master y comprueba que el estado queda idéntico al anterior. */
async function expectUndo(w: CombatWorld, act: () => Promise<unknown>, changes = true) {
  const before = await snapshot(w);
  await act();
  if (changes) expect(await snapshot(w)).not.toStrictEqual(before);
  const r = await w.master.as.mutation(api.combat.undo, { encounterId: w.encounterId });
  expect(r.undone).toBe(true);
  expect(await snapshot(w)).toStrictEqual(before);
}

async function addSpell(w: CombatWorld, nameEs: string, level: number, concentration: boolean) {
  return await w.t.run((ctx) =>
    ctx.db.insert('spellsSrd', {
      nameEs,
      level,
      school: 'Evocación',
      time: '1 acción',
      range: '18 m',
      components: 'V, S',
      duration: 'Instantánea',
      concentration,
      description: '-',
    }),
  );
}

describe('deshacer cada tipo de evento (§6.9)', () => {
  test('iniciar el combate, tirar y fijar iniciativa, empezar las rondas', async () => {
    const w = await combatWorld();
    fixRng();
    await expectUndo(w, () =>
      w.master.as.mutation(api.combat.startCombat, { encounterId: w.encounterId }),
    );
    // El encuentro vuelve a "preparado" y los jugadores no ven nada.
    expect(await w.ana.as.query(api.combat.playerView, { encounterId: w.encounterId })).toBeNull();
    await w.master.as.mutation(api.combat.startCombat, { encounterId: w.encounterId });
    const lyra = await idOf(w, 'Lyra');
    await expectUndo(w, () => w.ana.as.mutation(api.combat.rollInitiative, { combatantId: lyra }));
    await expectUndo(w, () =>
      w.master.as.mutation(api.combat.setInitiative, { combatantId: lyra, initiative: 25 }),
    );
    await w.ana.as.mutation(api.combat.rollInitiative, { combatantId: lyra });
    await w.bruno.as.mutation(api.combat.rollInitiative, { combatantId: await idOf(w, 'Thorin') });
    await expectUndo(w, () =>
      w.master.as.mutation(api.combat.beginRounds, { encounterId: w.encounterId }),
    );
  });

  test('pasar el turno, con estados que vencen, salvaciones pedidas y salvación contra muerte descartada', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: lyra,
      conditionKey: 'poisoned',
      duration: { kind: 'rounds', n: 1 },
    });
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: lyra,
      conditionKey: 'charmed',
      duration: { kind: 'untilSave', ability: 'wis', dc: 12 },
    });
    await expectUndo(w, () => pass(w)); // vence Envenenado y se pide la salvación: un solo evento
    expect(await conditionsOf(w, lyra)).toHaveLength(2);
    // Llegar al final de la ronda (da la vuelta) también se deshace.
    await passUntil(w, 'Ogro A');
    await expectUndo(w, () => pass(w));
    expect(
      (await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId })).encounter
        .round,
    ).toBe(1);
  });

  test('tirada, daño (resistencia, 0 PV, concentración), curación y PV temporales', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const thorin = await idOf(w, 'Thorin');
    const goblin = await byName(w, 'Guerrero goblin A');
    await w.t.run((ctx) => ctx.db.patch('monsters', goblin.monsterId!, { resist: ['fuego'] }));
    await expectUndo(
      w,
      () =>
        w.ana.as.mutation(api.combat.roll, {
          encounterId: w.encounterId,
          combatantId: lyra,
          kind: 'check',
        }),
      false,
    );
    await expectUndo(w, () =>
      w.master.as.mutation(api.combat.applyDamage, {
        combatantId: goblin._id,
        amount: 20,
        damageType: 'fuego',
      }),
    );
    await expectUndo(w, () =>
      w.master.as.mutation(api.combat.applyDamage, { combatantId: goblin._id, amount: 99 }),
    );
    await w.master.as.mutation(api.combat.setTempHp, { combatantId: lyra, amount: 6 });
    await t_setConcentration(w, lyra);
    await expectUndo(w, () =>
      w.master.as.mutation(api.combat.applyDamage, { combatantId: lyra, amount: 9 }),
    );
    await expectUndo(w, () =>
      w.master.as.mutation(api.combat.applyDamage, { combatantId: lyra, amount: 36 }),
    );
    await expectUndo(w, () =>
      w.master.as.mutation(api.combat.applyDamage, { combatantId: lyra, amount: 200 }),
    );
    await w.master.as.mutation(api.combat.applyDamage, { combatantId: thorin, amount: 30 });
    await expectUndo(w, () =>
      w.master.as.mutation(api.combat.heal, { combatantId: thorin, amount: 5 }),
    );
    await expectUndo(w, () =>
      w.ana.as.mutation(api.combat.setTempHp, { combatantId: lyra, amount: 9 }),
    );
  });

  test('estados: añadir, subir Cansancio, quitar', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    await expectUndo(w, () =>
      w.master.as.mutation(api.combat.addCondition, {
        combatantId: lyra,
        conditionKey: 'exhaustion',
        level: 2,
        duration: { kind: 'rounds', n: 3 },
      }),
    );
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: lyra,
      conditionKey: 'exhaustion',
      level: 2,
    });
    await expectUndo(w, () =>
      w.master.as.mutation(api.combat.addCondition, {
        combatantId: lyra,
        conditionKey: 'exhaustion',
      }),
    );
    const [cond] = await conditionsOf(w, lyra);
    await expectUndo(w, () =>
      w.master.as.mutation(api.combat.removeCondition, { conditionId: cond!._id }),
    );
    // Un estado que incapacita rompe la concentración, y Deshacer la devuelve.
    await t_setConcentration(w, lyra);
    await expectUndo(w, () =>
      w.master.as.mutation(api.combat.addCondition, {
        combatantId: lyra,
        conditionKey: 'paralyzed',
      }),
    );
  });

  test('conjuros (espacio y concentración sustituida) y tiradas pendientes', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const bless = await addSpell(w, 'Bendición', 1, true);
    const hold = await addSpell(w, 'Sujetar persona', 2, true);
    await expectUndo(w, () =>
      w.ana.as.mutation(api.combat.castSpell, { combatantId: lyra, spellId: bless }),
    );
    await w.ana.as.mutation(api.combat.castSpell, { combatantId: lyra, spellId: bless });
    await expectUndo(w, () =>
      w.ana.as.mutation(api.combat.castSpell, {
        combatantId: lyra,
        spellId: hold,
        replaceConcentration: true,
      }),
    );
    // Concentración: pendiente tras el daño; resolverla (fallo) se deshace.
    await w.master.as.mutation(api.combat.applyDamage, { combatantId: lyra, amount: 4 });
    await expectUndo(w, () =>
      w.ana.as.mutation(api.combat.resolvePending, {
        combatantId: lyra,
        kind: 'concentration',
        source: 'physical',
        physical: [1],
      }),
    );
    // Salvación contra muerte: éxito, y un 20 que revive.
    await w.master.as.mutation(api.combat.applyDamage, { combatantId: lyra, amount: 30 });
    await passUntil(w, 'Guerrero goblin A');
    await passUntil(w, 'Lyra');
    for (const d20 of [12, 5, 1, 20]) {
      await expectUndo(w, () =>
        w.ana.as.mutation(api.combat.resolvePending, {
          combatantId: lyra,
          kind: 'death',
          source: 'physical',
          physical: [d20],
        }),
      );
    }
  });

  test('ajustes del Master: PV, salvaciones, orden, añadir, retirar, ocultar, CA', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const thorin = await idOf(w, 'Thorin');
    const ogre = await idOf(w, 'Ogro A');
    const m = w.master.as;
    await expectUndo(w, () => m.mutation(api.combat.setHp, { combatantId: lyra, hp: 0 }));
    await expectUndo(w, () =>
      m.mutation(api.combat.setHp, { combatantId: lyra, hp: 12, hpMax: 40, hpTemp: 2 }),
    );
    await expectUndo(w, () =>
      m.mutation(api.combat.setDeathSaves, { combatantId: lyra, failures: 2, dead: true }),
    );
    await expectUndo(w, () =>
      m.mutation(api.combat.setHidden, { combatantId: ogre, hidden: false }),
    );
    await expectUndo(w, () =>
      m.mutation(api.combat.setAcRevealed, { combatantId: ogre, revealed: true }),
    );
    const order = (
      await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId })
    ).combatants.map((c) => c._id);
    await expectUndo(w, () =>
      m.mutation(api.combat.reorder, { encounterId: w.encounterId, order: [...order].reverse() }),
    );
    await expectUndo(w, () =>
      m.mutation(api.combat.addCombatant, {
        encounterId: w.encounterId,
        kind: 'monster',
        name: 'Lobo',
        hp: 11,
        ac: 13,
      }),
    );
    // Con un orden manual fijado, añadir reasigna posiciones y Deshacer las devuelve.
    await m.mutation(api.combat.reorder, {
      encounterId: w.encounterId,
      order: [...order].reverse(),
    });
    await expectUndo(w, () =>
      m.mutation(api.combat.addCombatant, {
        encounterId: w.encounterId,
        kind: 'monster',
        name: 'Lobo',
        hp: 11,
        ac: 13,
      }),
    );
    await expectUndo(w, () =>
      m.mutation(api.combat.setInitiative, { combatantId: thorin, initiative: 3 }),
    );
    await expectUndo(w, () =>
      m.mutation(api.combat.retireCombatant, { combatantId: thorin, retired: true }),
    );
    // Retirar a quien tiene el turno también devuelve el turno.
    await expectUndo(w, () =>
      m.mutation(api.combat.retireCombatant, { combatantId: ogre, retired: true }),
    );
    await passUntil(w, 'Lyra');
    await expectUndo(w, () =>
      m.mutation(api.combat.retireCombatant, { combatantId: lyra, retired: true }),
    );
  });

  test('terminar el combate: los PV vuelven al personaje y el combate sigue activo', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    await w.master.as.mutation(api.combat.applyDamage, { combatantId: lyra, amount: 12 });
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: lyra,
      conditionKey: 'prone',
      duration: { kind: 'rounds', n: 3 },
    });
    await expectUndo(w, () =>
      w.master.as.mutation(api.combat.endCombat, { encounterId: w.encounterId }),
    );
    expect((await w.t.run((ctx) => ctx.db.get('characters', w.lyraId)))!.hp).toBe(30);
    expect(
      (await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId })).encounter
        .status,
    ).toBe('active');
    // Con el combate terminado solo se puede deshacer el cierre; después, el siguiente evento.
    await w.master.as.mutation(api.combat.endCombat, { encounterId: w.encounterId });
    expect(
      (await w.master.as.mutation(api.combat.undo, { encounterId: w.encounterId })).undone,
    ).toBe(true);
    expect((await byName(w, 'Lyra')).hp).toBe(18);
    expect(
      (await w.master.as.mutation(api.combat.undo, { encounterId: w.encounterId })).undone,
    ).toBe(true);
    expect(await conditionsOf(w, lyra)).toHaveLength(0);
  });
});

async function t_setConcentration(w: CombatWorld, id: Id<'combatants'>) {
  await w.t.run((ctx) => ctx.db.patch('combatants', id, { concentration: 'Bendición' }));
}

describe('permisos y orden de Deshacer (§2, §6.9)', () => {
  test('el jugador solo deshace su último evento si nadie actuó después; el Master, el último de todos', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const thorin = await idOf(w, 'Thorin');
    const before = await snapshot(w);
    await w.ana.as.mutation(api.combat.applyDamage, { combatantId: thorin, amount: 5 });
    // Bruno no puede deshacer el evento de Ana; un intruso, tampoco.
    await expect(
      w.bruno.as.mutation(api.combat.undo, { encounterId: w.encounterId }),
    ).rejects.toThrow(/tu último evento/);
    await expect(
      w.outsider.as.mutation(api.combat.undo, { encounterId: w.encounterId }),
    ).rejects.toThrow();
    const view = await w.ana.as.query(api.combat.playerView, { encounterId: w.encounterId });
    expect(view?.canUndo).toBe(true);
    expect(
      (await w.bruno.as.query(api.combat.playerView, { encounterId: w.encounterId }))?.canUndo,
    ).toBe(false);
    // El Master actúa después: Ana ya no puede.
    await w.master.as.mutation(api.combat.heal, { combatantId: thorin, amount: 1 });
    expect(
      (await w.ana.as.query(api.combat.playerView, { encounterId: w.encounterId }))?.canUndo,
    ).toBe(false);
    await expect(
      w.ana.as.mutation(api.combat.undo, { encounterId: w.encounterId }),
    ).rejects.toThrow(/tu último evento/);
    // El Master deshace el suyo; ahora el último es de Ana y sí puede.
    expect(
      (await w.master.as.mutation(api.combat.undo, { encounterId: w.encounterId })).undone,
    ).toBe(true);
    expect((await w.ana.as.mutation(api.combat.undo, { encounterId: w.encounterId })).undone).toBe(
      true,
    );
    expect(await snapshot(w)).toStrictEqual(before);
  });

  test('deshacer no se deshace: repetir va más atrás; con un eventId viejo no hace nada', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const m = w.master.as;
    const before = await snapshot(w);
    await m.mutation(api.combat.applyDamage, { combatantId: lyra, amount: 4 });
    await m.mutation(api.combat.setTempHp, { combatantId: lyra, amount: 3 });
    const mv = await m.query(api.combat.masterView, { encounterId: w.encounterId });
    expect(mv.lastUndoable).toMatchObject({ type: 'temp_hp' });
    const stale = mv.lastUndoable!.eventId;
    await m.mutation(api.combat.undo, { encounterId: w.encounterId, eventId: stale });
    // Un segundo toque con el mismo evento ya no hace nada (otro habría deshecho el daño).
    expect(
      await m.mutation(api.combat.undo, { encounterId: w.encounterId, eventId: stale }),
    ).toEqual({ undone: false });
    expect((await byName(w, 'Lyra')).hp).toBe(26);
    await m.mutation(api.combat.undo, { encounterId: w.encounterId });
    expect(await snapshot(w)).toStrictEqual(before);
    // El inicio del combate también es un evento: ahora el último es "rounds_begin".
    expect(
      (await m.query(api.combat.masterView, { encounterId: w.encounterId })).lastUndoable,
    ).toMatchObject({ type: 'rounds_begin' });
    const log = await w.master.as.query(api.combat.masterLog, { encounterId: w.encounterId });
    expect(log.filter((e) => e.type === 'undo')).toHaveLength(2);
    expect(log.filter((e) => e.undone)).toHaveLength(2);
  });

  test('registra "deshecho por X" y el registro público omite lo deshecho', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    await w.ana.as.mutation(api.combat.applyDamage, { combatantId: lyra, amount: 4 });
    expect(await publicTexts(w)).toContain('Lyra recibe 4 de daño.');
    await w.ana.as.mutation(api.combat.undo, { encounterId: w.encounterId });
    const pub = await publicTexts(w);
    expect(pub).not.toContain('Lyra recibe 4 de daño.');
    expect(pub).toContain('Acción deshecha por Ana.');
    expect((await privateTexts(w))[0]).toBe(
      'Deshecho por Ana: Lyra recibe 4 de daño. PV 30+0 → 26+0.',
    );
  });

  test('deshacer algo de un monstruo oculto no deja rastro público', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const ogre = await idOf(w, 'Ogro A');
    await w.master.as.mutation(api.combat.applyDamage, { combatantId: ogre, amount: 8 });
    await w.master.as.mutation(api.combat.undo, { encounterId: w.encounterId });
    expect((await publicTexts(w)).join('\n')).not.toMatch(/deshecha|Ogro/);
    // Un encuentro sin empezar no se puede deshacer.
    const other = await w.master.as.mutation(api.encounters.create, {
      campaignId: w.campaignId,
      name: 'Otro',
    });
    await expect(w.master.as.mutation(api.combat.undo, { encounterId: other })).rejects.toThrow(
      /aún no empezó/,
    );
  });

  test('antes de empezar a tirar nada se deshace el inicio sin dejar jugadores en el encuentro', async () => {
    const w = await combatWorld();
    await start(w);
    expect(
      await w.master.as.mutation(api.combat.undo, { encounterId: w.encounterId }),
    ).toMatchObject({ undone: true });
  });
});
