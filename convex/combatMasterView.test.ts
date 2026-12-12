import { afterEach, describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import { setTestRng } from './lib/combat/rng';
import {
  byName,
  combatWorld,
  conditionsOf,
  idOf,
  patchCombatant,
  privateTexts,
  publicTexts,
  snapshot,
  startRounds,
} from './test.combat';

afterEach(() => setTestRng(null));

describe('masterView para la pantalla del Master (T10)', () => {
  test('añade subtítulo, ataques, rasgos de daño y token a cada combatiente', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const goblin = await byName(w, 'Guerrero goblin A');
    expect(goblin.sub).toMatch(/VD/);
    expect(goblin.attacks.length).toBeGreaterThan(0);
    expect(goblin.attacks[0]).toMatchObject({
      name: expect.any(String),
      bonus: expect.any(Number),
    });
    expect(goblin.traits).toEqual({ resist: [], vuln: [], immune: [] });
    expect(goblin.tokenView).toMatchObject({ kind: 'pool' });

    const lyra = await byName(w, 'Lyra');
    expect(lyra.sub).toContain('Guerrero 3');
    expect(lyra.attacks).toEqual([]);
  });

  test('los ataques del PJ vienen de su hoja, en orden', async () => {
    const w = await combatWorld();
    await w.t.run(async (ctx) => {
      await ctx.db.insert('characterAttacks', {
        characterId: w.lyraId,
        name: 'Daga',
        bonus: 5,
        damage: '1d4+3',
        damageType: 'perforante',
        sort: 1,
      });
      await ctx.db.insert('characterAttacks', {
        characterId: w.lyraId,
        name: 'Bastón',
        bonus: 2,
        damage: 'raro',
        damageType: 'contundente',
        sort: 0,
      });
    });
    await startRounds(w);
    const lyra = await byName(w, 'Lyra');
    expect(lyra.attacks.map((a) => a.name)).toEqual(['Bastón', 'Daga']);
    // Una fórmula no válida no llega al diálogo de dados.
    expect(lyra.attacks[0]!.damage).toBeNull();
    expect(lyra.attacks[1]!.damage).toBe('1d4+3');
  });

  test('los rasgos de daño del monstruo llegan al Master y NO a los jugadores', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const goblin = await byName(w, 'Guerrero goblin A');
    await w.t.run((ctx) => ctx.db.patch('monsters', goblin.monsterId!, { resist: ['fuego'] }));
    expect((await byName(w, 'Guerrero goblin A')).traits.resist).toEqual(['fuego']);
    const pv = JSON.stringify(
      await w.ana.as.query(api.combat.playerView, { encounterId: w.encounterId }),
    );
    expect(pv).toContain('Guerrero goblin A');
    for (const secret of ['attacks', 'traits', 'resist', 'tokenView', 'sub']) {
      expect(pv).not.toContain(`"${secret}"`);
    }
  });

  test('el registro del Master lleva la ronda de cada evento', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const log = await w.master.as.query(api.combat.masterLog, { encounterId: w.encounterId });
    expect(log[0]!.round).toBe(1);
    expect(log.at(-1)!.round).toBe(0);
  });
});

describe('endConcentration (Romper)', () => {
  test('solo el Master; termina la concentración, marca los huérfanos y se deshace', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const goblin = await idOf(w, 'Guerrero goblin A');
    await patchCombatant(w, lyra, { concentration: 'Hechizar persona' });
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: goblin,
      conditionKey: 'charmed',
      sourceCombatantId: lyra,
      linkToConcentration: true,
    });

    await expect(
      w.ana.as.mutation(api.combat.endConcentration, { combatantId: lyra }),
    ).rejects.toThrow(/Master/);
    const before = await snapshot(w);
    await w.master.as.mutation(api.combat.endConcentration, { combatantId: lyra });
    expect((await byName(w, 'Lyra')).concentration).toBeUndefined();
    expect((await conditionsOf(w, goblin))[0]).toMatchObject({ orphaned: true });
    expect(await privateTexts(w)).toContain('Lyra deja de concentrarse en Hechizar persona.');
    expect(await publicTexts(w)).toContain('Lyra deja de concentrarse en Hechizar persona.');

    await w.master.as.mutation(api.combat.undo, { encounterId: w.encounterId });
    expect(await snapshot(w)).toEqual(before);
    await expect(
      w.master.as.mutation(api.combat.endConcentration, { combatantId: goblin }),
    ).rejects.toThrow(/no se está concentrando/);
  });
});

describe('encounters.get con la sesión abierta', () => {
  test('dice si hay sesión abierta para "Iniciar combate"', async () => {
    const w = await combatWorld();
    const open = await w.master.as.query(api.encounters.get, { encounterId: w.encounterId });
    expect(open!.openSession).not.toBeNull();
    await w.master.as.mutation(api.sessions.close, { sessionId: w.sessionId });
    const closed = await w.master.as.query(api.encounters.get, { encounterId: w.encounterId });
    expect(closed!.openSession).toBeNull();
    expect(closed!.encounter).toMatchObject({ status: 'prepared', round: 0 });
  });
});
