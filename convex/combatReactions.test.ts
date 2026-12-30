import { afterEach, describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import { setTestRng } from './lib/combat/rng';
import {
  byName,
  combatWorld,
  fixRng,
  idOf,
  pass,
  passUntil,
  privateTexts,
  publicTexts,
  snapshot,
  start,
  startRounds,
  type CombatWorld,
} from './test.combat';

afterEach(() => setTestRng(null));

async function world() {
  const w = await combatWorld();
  await startRounds(w);
  return {
    w,
    lyra: await idOf(w, 'Lyra'),
    thorin: await idOf(w, 'Thorin'),
    goblin: await idOf(w, 'Guerrero goblin A'),
    ogre: await idOf(w, 'Ogro A'),
  };
}

const spent = async (w: CombatWorld, name: string) => (await byName(w, name)).reactionUsed;

const attack = (w: CombatWorld, who: 'master' | 'ana' | 'bruno', args: object) =>
  w[who].as.mutation(api.combat.roll, {
    encounterId: w.encounterId,
    kind: 'attack',
    source: 'physical',
    physical: [10],
    useReaction: true,
    ...args,
  } as never);

const react = (w: CombatWorld, who: 'master' | 'ana' | 'bruno', args: object) =>
  w[who].as.mutation(api.combat.setReaction, args as never);

const undo = (w: CombatWorld) =>
  w.master.as.mutation(api.combat.undo, { encounterId: w.encounterId });

const spellId = (w: CombatWorld) =>
  w.t.run(async (ctx) =>
    ctx.db.insert('spellsCustom', {
      ownerId: w.ana.userId,
      nameEs: 'Escudo rúnico',
      level: 1,
      school: 'Abjuración',
      time: 'Reacción',
      range: 'Personal',
      components: 'V',
      duration: '1 asalto',
      concentration: false,
      ritual: false,
      resolution: 'none',
      description: 'x',
    } as never),
  );

describe('reacciones (§6.11)', () => {
  test('empieza disponible; atacar fuera de turno la gasta, acierte o falle, sin mover el turno', async () => {
    const { w, lyra, thorin, goblin } = await world();
    expect(await spent(w, 'Thorin')).toBe(false);
    const before = (await snapshot(w)).encounter.currentCombatantId;
    expect(before).toBe(lyra);

    const hit = await attack(w, 'bruno', {
      combatantId: thorin,
      targetCombatantId: goblin,
      physical: [20],
    });
    expect(hit).toMatchObject({ hit: true });
    expect(await spent(w, 'Thorin')).toBe(true);
    expect((await publicTexts(w))[0]).toContain('Usa su reacción.');
    const en = await w.ana.as.query(api.combat.playerLog, { encounterId: w.encounterId });
    expect(en[0]!.textEn).toContain('Uses its Reaction.');
    expect((await snapshot(w)).encounter.currentCombatantId).toBe(before);

    const miss = await attack(w, 'master', {
      combatantId: goblin,
      targetCombatantId: lyra,
      physical: [1],
    });
    expect(miss).toMatchObject({ hit: false });
    expect(await spent(w, 'Guerrero goblin A')).toBe(true);
    expect((await privateTexts(w))[0]).toContain('Usa su reacción.');
  });

  test('ya gastada: la tirada no falla y no añade texto', async () => {
    const { w, thorin } = await world();
    await attack(w, 'bruno', { combatantId: thorin });
    await attack(w, 'bruno', { combatantId: thorin });
    expect((await privateTexts(w))[0]).not.toContain('reacción');
    expect(await spent(w, 'Thorin')).toBe(true);
  });

  test('vuelve al empezar su turno, no en los ajenos; deshacer el paso la deja gastada', async () => {
    const { w, goblin, thorin } = await world();
    await react(w, 'master', { combatantId: goblin, used: true });
    await passUntil(w, 'Thorin');
    expect(await spent(w, 'Guerrero goblin A')).toBe(true);
    await passUntil(w, 'Guerrero goblin A');
    expect(await spent(w, 'Guerrero goblin A')).toBe(false);
    await undo(w);
    expect(await spent(w, 'Guerrero goblin A')).toBe(true);

    await react(w, 'master', { combatantId: thorin, used: true });
    await pass(w);
    expect(await spent(w, 'Thorin')).toBe(true);
  });

  test('deshacer el ataque o el conjuro devuelve la reacción', async () => {
    const { w, lyra, thorin } = await world();
    const before = await snapshot(w);
    await attack(w, 'bruno', { combatantId: thorin });
    await undo(w);
    expect(await snapshot(w)).toEqual(before);

    await w.ana.as.mutation(api.combat.castSpell, {
      combatantId: lyra,
      customSpellId: await spellId(w),
      useReaction: true,
    });
    expect(await spent(w, 'Lyra')).toBe(true);
    expect((await publicTexts(w))[0]).toContain('Usa su reacción.');
    await undo(w);
    expect(await snapshot(w)).toEqual(before);
  });

  test('no se gasta con daño, salvación o prueba, ni antes de las rondas', async () => {
    const { w, thorin } = await world();
    for (const kind of ['damage', 'save', 'check']) {
      await expect(
        attack(w, 'bruno', { combatantId: thorin, kind, formula: '1d6', physical: [3] }),
      ).rejects.toThrow('Solo un ataque');
    }
    expect(await spent(w, 'Thorin')).toBe(false);
  });

  test('en la fase de iniciativa se rechaza', async () => {
    const w = await combatWorld();
    await start(w);
    fixRng();
    const thorin = await idOf(w, 'Thorin');
    await expect(attack(w, 'bruno', { combatantId: thorin })).rejects.toThrow('rondas');
    await expect(react(w, 'bruno', { combatantId: thorin, used: true })).rejects.toThrow('rondas');
  });

  test('setReaction: cada jugador solo gasta la suya; el Master gasta y devuelve', async () => {
    const { w, lyra, thorin, goblin, ogre } = await world();
    await expect(react(w, 'ana', { combatantId: thorin, used: true })).rejects.toThrow(
      'tu personaje',
    );
    await expect(react(w, 'ana', { combatantId: goblin, used: true })).rejects.toThrow();
    await expect(react(w, 'ana', { combatantId: ogre, used: true })).rejects.toThrow('Combatiente');
    await expect(react(w, 'ana', { combatantId: lyra, used: true, label: 'x' })).rejects.toThrow(
      'Solo el Master',
    );
    await react(w, 'ana', { combatantId: lyra, used: true });
    expect((await publicTexts(w))[0]).toBe('Lyra usa su reacción.');
    expect(await react(w, 'ana', { combatantId: lyra, used: true })).toEqual({ changed: false });
    await expect(react(w, 'ana', { combatantId: lyra, used: false })).rejects.toThrow(
      'Solo el Master puede devolver',
    );
    await react(w, 'master', { combatantId: lyra, used: false });
    expect(await spent(w, 'Lyra')).toBe(false);
    expect((await publicTexts(w))[0]).toBe('El Master devuelve la reacción a Lyra.');
  });

  test('monstruos: ni estado ni nombre de la reacción llegan a los jugadores', async () => {
    const { w, goblin, ogre } = await world();
    const before = await publicTexts(w);
    const label = `Parada ${'x'.repeat(80)}`;
    await react(w, 'master', { combatantId: goblin, used: true, label, labelEn: 'Parry' });
    expect((await privateTexts(w))[0]).toBe(
      `Guerrero goblin A usa su reacción: ${label.slice(0, 60)}.`,
    );
    // Un segundo "Usar" queda anotado.
    await react(w, 'master', { combatantId: goblin, used: true, label: 'Parada' });
    expect((await privateTexts(w))[0]).toBe('Guerrero goblin A usa su reacción: Parada.');
    await react(w, 'master', { combatantId: ogre, used: true });
    expect(await publicTexts(w)).toEqual(before);

    const pv = await w.ana.as.query(api.combat.playerView, { encounterId: w.encounterId });
    for (const c of pv!.combatants) {
      if (c.kind === 'monster') expect(c).not.toHaveProperty('reactionUsed');
      else expect(c.reactionUsed).toBe(false);
      expect(c).not.toHaveProperty('reactions');
    }
  });

  test('masterView entrega las reacciones de la ficha', async () => {
    const { w } = await world();
    expect((await byName(w, 'Guerrero goblin A')).reactions).toEqual([]);
    const c = await byName(w, 'Guerrero goblin A');
    await w.t.run((ctx) =>
      ctx.db.patch('monsters', c.monsterId!, {
        reactions: [{ name: 'Parada', description: 'Suma 2 a su CA.' }],
      }),
    );
    expect((await byName(w, 'Guerrero goblin A')).reactions).toEqual([
      { name: 'Parada', text: 'Suma 2 a su CA.' },
    ]);
  });
});
