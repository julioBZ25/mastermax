import { afterEach, describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import { setTestRng } from './lib/combat/rng';
import {
  byName,
  combatWorld,
  idOf,
  pass,
  passUntil,
  privateTexts,
  publicTexts,
  startRounds,
  fixRng,
} from './test.combat';

afterEach(() => setTestRng(null));

const damage = (
  w: Awaited<ReturnType<typeof combatWorld>>,
  as: 'master' | 'ana' | 'bruno',
  args: object,
) => w[as].as.mutation(api.combat.applyDamage, args as never);

describe('información oculta en el registro (§7, §6.10)', () => {
  test('un evento escrito mientras el monstruo estaba oculto no aparece nunca, ni antes ni después de revelarlo', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const ogre = await idOf(w, 'Ogro A');
    // Todo esto ocurre con el Ogro oculto.
    await damage(w, 'master', { combatantId: ogre, amount: 12, damageType: 'fuego' });
    await w.master.as.mutation(api.combat.heal, { combatantId: ogre, amount: 3 });
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: ogre,
      conditionKey: 'prone',
    });
    fixRng([15]);
    await w.master.as.mutation(api.combat.roll, {
      encounterId: w.encounterId,
      combatantId: ogre,
      kind: 'attack',
      bonus: 6,
    });
    await w.master.as.mutation(api.combat.setTempHp, { combatantId: ogre, amount: 5 });
    await w.master.as.mutation(api.combat.setAcRevealed, { combatantId: ogre, revealed: true });

    // En la base, ninguno de esos eventos tiene texto público.
    const rows = await w.t.run((ctx) => ctx.db.query('events').collect());
    const ofOgre = rows.filter((e) => e.subjectCombatantId === ogre);
    expect(ofOgre.length).toBeGreaterThanOrEqual(6);
    expect(ofOgre.every((e) => e.publicText === undefined)).toBe(true);

    const before = await publicTexts(w);
    expect(before.join('\n')).not.toMatch(/Ogro|ogro/);
    // Se revela: aparece "Aparece Ogro A." y nada de lo anterior.
    await w.master.as.mutation(api.combat.setHidden, { combatantId: ogre, hidden: false });
    const after = await publicTexts(w);
    expect(after.filter((t) => t.includes('Ogro'))).toEqual(['Aparece Ogro A.']);
    // Y si vuelve a ocultarse, desaparece también eso.
    await w.master.as.mutation(api.combat.setHidden, { combatantId: ogre, hidden: true });
    expect((await publicTexts(w)).join('\n')).not.toMatch(/Ogro/);
    // El Master lo ve todo.
    expect((await privateTexts(w)).join('\n')).toContain('Ogro A recibe 12 de daño de fuego');
  });

  test('el daño de un monstruo oculto a un PJ aparece sin nombrar al monstruo; el de uno visible, con su nombre', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const ogre = await idOf(w, 'Ogro A');
    const goblin = await idOf(w, 'Guerrero goblin A');
    await damage(w, 'master', { combatantId: lyra, amount: 7, sourceCombatantId: ogre });
    await damage(w, 'master', { combatantId: lyra, amount: 3, sourceCombatantId: goblin });
    const pub = await publicTexts(w);
    expect(pub).toContain('Lyra recibe 7 de daño.');
    expect(pub).toContain('Guerrero goblin A hace 3 de daño a Lyra.');
    expect(pub.join('\n')).not.toContain('Ogro');
    const priv = await privateTexts(w);
    expect(priv.join('\n')).toContain('Ogro A hace 7 de daño a Lyra');
    // Un jugador no puede nombrar a un oculto como origen.
    await expect(
      damage(w, 'ana', {
        combatantId: await idOf(w, 'Thorin'),
        amount: 1,
        sourceCombatantId: ogre,
      }),
    ).rejects.toThrow(/no encontrado/);
  });

  test('un estado que vence en un monstruo oculto no sale en el registro público', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const ogre = await idOf(w, 'Ogro A');
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: ogre,
      conditionKey: 'poisoned',
      duration: { kind: 'rounds', n: 1 },
    });
    await passUntil(w, 'Ogro A');
    await pass(w);
    expect((await privateTexts(w)).join('\n')).toContain('Termina el estado Envenenado de Ogro A.');
    expect((await publicTexts(w)).join('\n')).not.toContain('Ogro');
  });

  test('la vista del jugador no tiene monstruos ocultos, PV exactos ni CA; las duraciones no llevan ids ajenos', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const ogre = await idOf(w, 'Ogro A');
    const goblin = await idOf(w, 'Guerrero goblin A');
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: goblin,
      conditionKey: 'restrained',
      duration: { kind: 'untilEndOfTurn', combatantId: ogre },
    });
    await damage(w, 'master', { combatantId: goblin, amount: 4 });
    const pv = await w.ana.as.query(api.combat.playerView, { encounterId: w.encounterId });
    const json = JSON.stringify(pv);
    expect(json).not.toContain('Ogro');
    expect(json).not.toContain(ogre);
    const g = pv!.combatants.find((c) => c.name === 'Guerrero goblin A')!;
    expect(g).toMatchObject({ kind: 'monster', hpStatus: 'herido', hpBarPct: 75 });
    expect(Object.keys(g).sort()).toEqual(
      [
        '_id',
        'conditions',
        'defeated',
        'hpBarPct',
        'hpStatus',
        'initiative',
        'kind',
        'name',
        'nameEn',
        'retired',
        'token',
        'portrait',
      ].sort(),
    );
    expect(g.conditions).toEqual([
      {
        conditionKey: 'restrained',
        custom: undefined,
        level: undefined,
        duration: { kind: 'untilEndOfTurn' },
        description:
          'Velocidad 0. Atacas con desventaja, te atacan con ventaja y tienes desventaja en salvaciones de DES.',
      },
    ]);
    // Ni PV ni CA de monstruos en ningún sitio de la vista.
    expect(json).not.toContain('"ac":15');
    expect(pv!.combatants.some((c) => c.kind === 'monster' && ('hp' in c || 'ac' in c))).toBe(
      false,
    );
  });

  test('los PJ muestran a todos sus PV y salvaciones contra muerte; lo pendiente, solo el dueño', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    await damage(w, 'master', { combatantId: lyra, amount: 30 });
    await w.master.as.mutation(api.combat.setDeathSaves, {
      combatantId: lyra,
      successes: 1,
      failures: 2,
    });
    await passUntil(w, 'Guerrero goblin A');
    await pass(w);
    await passUntil(w, 'Lyra');
    for (const [u, mine] of [
      [w.ana, true],
      [w.bruno, false],
    ] as const) {
      const pv = await u.as.query(api.combat.playerView, { encounterId: w.encounterId });
      const c = pv!.combatants.find((x) => x.name === 'Lyra')!;
      expect(c).toMatchObject({ kind: 'pc', hp: 0, hpMax: 30, isMine: mine });
      expect(c).toMatchObject({
        deathSaves: { successes: 1, failures: 2 },
        stable: false,
        dead: false,
      });
      expect('pending' in c).toBe(mine);
    }
    const pv = await w.bruno.as.query(api.combat.playerView, { encounterId: w.encounterId });
    expect(JSON.stringify(pv!.combatants.find((c) => c.name === 'Lyra'))).not.toContain('pending');
    expect((await byName(w, 'Lyra')).pending).toEqual([{ kind: 'death' }]);
  });

  test('un encuentro en preparación sigue invisible para los jugadores; los ajenos no entran', async () => {
    const w = await combatWorld();
    expect(await w.ana.as.query(api.combat.playerView, { encounterId: w.encounterId })).toBeNull();
    expect(await w.ana.as.query(api.combat.playerLog, { encounterId: w.encounterId })).toEqual([]);
    await expect(
      w.ana.as.mutation(api.combat.addCombatant, {
        encounterId: w.encounterId,
        kind: 'monster',
        name: 'Rata',
        hp: 1,
        ac: 1,
      }),
    ).rejects.toThrow();
    await startRounds(w);
    await expect(
      w.outsider.as.query(api.combat.playerView, { encounterId: w.encounterId }),
    ).rejects.toThrow();
    await expect(
      w.ana.as.query(api.combat.masterView, { encounterId: w.encounterId }),
    ).rejects.toThrow();
    await expect(
      w.ana.as.query(api.combat.masterLog, { encounterId: w.encounterId }),
    ).rejects.toThrow();
  });
});
