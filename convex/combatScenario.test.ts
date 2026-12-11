import { afterEach, expect, test } from 'vitest';
import { api } from './_generated/api';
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
  startRounds,
  fixRng,
} from './test.combat';

afterEach(() => setTestRng(null));

/**
 * Escenario integrado (T08): el encuentro de T07 (4 goblins + Ogro A oculto) con 2 PJ,
 * iniciativa, dos rondas con daño, un estado de 1 ronda que vence, un PJ que cae a 0 y
 * hace salvaciones, revelar al ogro, deshacer y terminar el combate.
 */
test('un combate corto de principio a fin', async () => {
  const w = await combatWorld();
  const { master, ana, bruno } = w;
  await startRounds(w);
  const lyra = await idOf(w, 'Lyra');
  const thorin = await idOf(w, 'Thorin');
  const goblinA = await idOf(w, 'Guerrero goblin A');
  const ogre = await idOf(w, 'Ogro A');
  const view = () => master.as.query(api.combat.masterView, { encounterId: w.encounterId });
  expect((await view()).encounter).toMatchObject({ round: 1, currentCombatantId: lyra });

  // --- Ronda 1 -------------------------------------------------------------------------
  // Lyra ataca con el dado de la app y daña a un goblin con una tirada propia.
  fixRng([14]);
  await ana.as.mutation(api.combat.roll, {
    encounterId: w.encounterId,
    combatantId: lyra,
    kind: 'attack',
    bonus: 5,
    label: 'Estoque',
  });
  fixRng([5]);
  const dmg = await ana.as.mutation(api.combat.roll, {
    encounterId: w.encounterId,
    combatantId: lyra,
    kind: 'damage',
    formula: '1d8+3',
    damageType: 'perforante',
  });
  await ana.as.mutation(api.combat.applyDamage, { combatantId: goblinA, rollEventId: dmg.eventId });
  expect((await byName(w, 'Guerrero goblin A')).hp).toBe(2);
  // El Master deja a Thorin Derribado por 1 ronda y Lyra pasa el turno.
  await master.as.mutation(api.combat.addCondition, {
    combatantId: thorin,
    conditionKey: 'prone',
    duration: { kind: 'rounds', n: 1 },
  });
  await ana.as.mutation(api.combat.nextTurn, {
    encounterId: w.encounterId,
    expectedCombatantId: lyra,
  });
  // Thorin termina su turno: el estado de 1 ronda vence.
  expect(await conditionsOf(w, thorin)).toHaveLength(1);
  await bruno.as.mutation(api.combat.nextTurn, {
    encounterId: w.encounterId,
    expectedCombatantId: thorin,
  });
  expect(await conditionsOf(w, thorin)).toHaveLength(0);
  expect((await publicTexts(w)).join('\n')).toContain('Termina el estado Derribado de Thorin.');

  // Turnos de los goblins: A (con 2 PV) golpea a Lyra.
  await master.as.mutation(api.combat.applyDamage, {
    combatantId: lyra,
    amount: 10,
    sourceCombatantId: goblinA,
  });
  await passUntil(w, 'Ogro A');
  // Turno del Ogro (oculto): deja a Lyra a 0 PV. Para los jugadores: "Turno de los enemigos".
  const pv = await ana.as.query(api.combat.playerView, { encounterId: w.encounterId });
  expect(pv?.encounter).toMatchObject({ enemyTurn: true, currentCombatantId: null });
  await master.as.mutation(api.combat.applyDamage, {
    combatantId: lyra,
    amount: 25,
    sourceCombatantId: ogre,
  });
  expect(await byName(w, 'Lyra')).toMatchObject({
    hp: 0,
    deathSaves: { successes: 0, failures: 0 },
  });
  expect((await conditionsOf(w, lyra)).map((c) => c.conditionKey)).toEqual(['unconscious']);
  const log1 = await publicTexts(w);
  expect(log1).toContain('Lyra recibe 25 de daño. Cae a 0 PV.');
  expect(log1.join('\n')).not.toContain('Ogro');

  // --- Ronda 2 -------------------------------------------------------------------------
  await pass(w);
  expect((await view()).encounter).toMatchObject({ round: 2, currentCombatantId: lyra });
  expect((await byName(w, 'Lyra')).pending).toEqual([{ kind: 'death' }]);
  // Falla una salvación contra muerte y sigue; el turno de Thorin: otro golpe a Lyra (fallo).
  await ana.as.mutation(api.combat.resolvePending, {
    combatantId: lyra,
    kind: 'death',
    source: 'physical',
    physical: [6],
  });
  await ana.as.mutation(api.combat.nextTurn, {
    encounterId: w.encounterId,
    expectedCombatantId: lyra,
  });
  expect((await byName(w, 'Lyra')).deathSaves).toEqual({ successes: 0, failures: 1 });
  // Dos tiradas más en rondas siguientes: éxito y éxito.
  await passUntil(w, 'Ogro A');
  await pass(w);
  await ana.as.mutation(api.combat.resolvePending, {
    combatantId: lyra,
    kind: 'death',
    source: 'physical',
    physical: [15],
  });
  expect((await byName(w, 'Lyra')).deathSaves).toEqual({ successes: 1, failures: 1 });
  await pass(w);
  // Thorin recibe daño en la ronda 3.
  await bruno.as.mutation(api.combat.applyDamage, { combatantId: thorin, amount: 7 });

  // --- Revelar al ogro y deshacer ------------------------------------------------------
  await master.as.mutation(api.combat.setHidden, { combatantId: ogre, hidden: false });
  const afterReveal = await publicTexts(w);
  expect(afterReveal.filter((t) => t.includes('Ogro'))).toEqual(['Aparece Ogro A.']);
  expect(
    (await ana.as.query(api.combat.playerView, { encounterId: w.encounterId }))?.combatants.map(
      (c) => c.name,
    ),
  ).toContain('Ogro A');
  // Deshacer (Master): el ogro vuelve a estar oculto y desaparece de la vista y del registro.
  const undone = await master.as.mutation(api.combat.undo, { encounterId: w.encounterId });
  expect(undone).toMatchObject({ undone: true, type: 'combatant_revealed' });
  expect((await byName(w, 'Ogro A')).hidden).toBe(true);
  expect(
    JSON.stringify(await ana.as.query(api.combat.playerView, { encounterId: w.encounterId })),
  ).not.toContain('Ogro');
  expect((await publicTexts(w)).join('\n')).not.toContain('Ogro');
  // Tras eso, el último evento es el daño de Bruno: él mismo puede deshacerlo (nadie actuó después).
  expect((await ana.as.query(api.combat.playerView, { encounterId: w.encounterId }))?.canUndo).toBe(
    false,
  );
  await expect(ana.as.mutation(api.combat.undo, { encounterId: w.encounterId })).rejects.toThrow(
    /último evento/,
  );
  await bruno.as.mutation(api.combat.undo, { encounterId: w.encounterId });
  expect((await byName(w, 'Thorin')).hp).toBe(30);
  await bruno.as.mutation(api.combat.applyDamage, { combatantId: thorin, amount: 7 });

  // --- Terminar el combate -------------------------------------------------------------
  await master.as.mutation(api.combat.endCombat, { encounterId: w.encounterId });
  expect((await view()).encounter.status).toBe('ended');
  const lyraSheet = (await w.t.run((ctx) => ctx.db.get('characters', w.lyraId)))!;
  const thorinSheet = (await w.t.run((ctx) => ctx.db.get('characters', w.thorinId)))!;
  expect(lyraSheet).toMatchObject({ hp: 0, deathSaves: { successes: 1, failures: 1 } });
  expect(thorinSheet).toMatchObject({ hp: 23, hpMax: 30 });
  expect((await privateTexts(w))[0]).toContain('Termina el combate en la ronda');
  // Con el combate terminado ya no se puede jugar.
  await expect(
    master.as.mutation(api.combat.applyDamage, { combatantId: thorin, amount: 1 }),
  ).rejects.toThrow(/no está en curso/);
});
