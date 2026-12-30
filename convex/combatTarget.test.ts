import { afterEach, describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import { setTestRng } from './lib/combat/rng';
import {
  combatWorld,
  idOf,
  patchCombatant,
  privateTexts,
  publicTexts,
  snapshot,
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

type Who = 'master' | 'ana';
const roll = (w: CombatWorld, as: Who, args: object) =>
  w[as].as.mutation(api.combat.roll, {
    encounterId: w.encounterId,
    kind: 'attack',
    source: 'physical',
    ...args,
  } as never);

const lastRoll = (w: CombatWorld) =>
  w.t.run(async (ctx) =>
    (await ctx.db.query('events').collect()).filter((e) => e.type === 'roll').at(-1)!,
  );

describe('ataque contra un objetivo (§4.7)', () => {
  test('acierta al igualar la CA, falla por debajo; 20 y 1 naturales mandan', async () => {
    const { w, lyra, goblin } = await world();
    const attack = (d20: number) =>
      roll(w, 'ana', {
        combatantId: lyra,
        targetCombatantId: goblin,
        label: 'Arco corto',
        labelEn: 'Shortbow',
        bonus: 2,
        physical: [d20],
      });
    await patchCombatant(w, goblin, { ac: 15 });
    expect(await attack(13)).toMatchObject({ total: 15, hit: true });
    expect(await publicTexts(w)).toContain(
      'Lyra: ataque con Arco corto contra Guerrero goblin A, 15 (dado físico). Acierta.',
    );
    expect(await attack(12)).toMatchObject({ total: 14, hit: false });
    expect(await publicTexts(w)).toContain(
      'Lyra: ataque con Arco corto contra Guerrero goblin A, 14 (dado físico). Falla.',
    );
    expect((await privateTexts(w))[0]).toMatch(/Falla\. \(CA 15\)$/);
    const en = await w.ana.as.query(api.combat.playerLog, { encounterId: w.encounterId });
    expect(en[0]!.textEn).toBe(
      'Lyra: attack with Shortbow against Goblin Warrior A, 14 (physical die). Misses.',
    );
    expect((await lastRoll(w)).payload).toMatchObject({ targetCombatantId: goblin, hit: false });
    expect((await lastRoll(w)).payload).not.toHaveProperty('ac');

    await patchCombatant(w, goblin, { ac: 40 });
    expect(await attack(20)).toMatchObject({ hit: true, critical: true });
    expect((await publicTexts(w))[0]).toContain('¡Crítico! Acierta.');
    await patchCombatant(w, goblin, { ac: 1 });
    expect(await attack(1)).toMatchObject({ hit: false, fumble: true });
    // La pifia no repite que falla.
    expect((await publicTexts(w))[0]).toMatch(/\(dado físico\)\. Pifia\.$/);
  });

  test('un monstruo ataca a un PJ: hay resultado y el registro público no lo cuenta', async () => {
    const { w, lyra, goblin } = await world();
    await patchCombatant(w, lyra, { ac: 16 });
    const before = await publicTexts(w);
    const r = await roll(w, 'master', {
      combatantId: goblin,
      targetCombatantId: lyra,
      bonus: 4,
      physical: [12],
    });
    expect(r).toMatchObject({ total: 16, hit: true });
    expect(r).not.toHaveProperty('ac');
    expect(await publicTexts(w)).toEqual(before);
    expect((await privateTexts(w))[0]).toContain('contra Lyra, 16');
    expect((await privateTexts(w))[0]).toContain('Acierta. (CA 16)');
  });

  test('para un jugador, un objetivo oculto no existe', async () => {
    const { w, lyra, ogre } = await world();
    await expect(
      roll(w, 'ana', { combatantId: lyra, targetCombatantId: ogre, physical: [10] }),
    ).rejects.toThrow(/Combatiente no encontrado/);
  });

  test('el Master contra un objetivo oculto: el texto público no lo nombra ni dice el resultado', async () => {
    const { w, lyra, ogre } = await world();
    const r = await roll(w, 'master', {
      combatantId: lyra,
      targetCombatantId: ogre,
      physical: [15],
    });
    expect(r).toHaveProperty('hit');
    const log = await w.ana.as.query(api.combat.playerLog, { encounterId: w.encounterId });
    expect(log[0]!.text).toBe('Lyra: ataque, 15 (dado físico).');
    expect(log[0]!.textEn).toBe('Lyra: attack, 15 (physical die).');
    expect((await privateTexts(w))[0]).toContain('contra Ogro A');
  });

  test('rechaza a sí mismo, derrotados, muertos, retirados y objetivos en otras tiradas', async () => {
    const { w, lyra, thorin, goblin } = await world();
    const at = (targetCombatantId: string, extra: object = {}) =>
      roll(w, 'ana', { combatantId: lyra, targetCombatantId, physical: [10], ...extra });
    await expect(at(lyra)).rejects.toThrow(/ti mismo/);
    await patchCombatant(w, goblin, { defeated: true });
    await expect(at(goblin)).rejects.toThrow(/derrotado/);
    await patchCombatant(w, thorin, { dead: true });
    await expect(at(thorin)).rejects.toThrow(/muerto/);
    await patchCombatant(w, thorin, { dead: undefined, retired: true });
    await expect(at(thorin)).rejects.toThrow(/retirado/);
    await patchCombatant(w, thorin, { retired: undefined });
    for (const kind of ['damage', 'save', 'check']) {
      await expect(at(thorin, { kind, formula: '1d6' })).rejects.toThrow(
        /Solo las tiradas de ataque/,
      );
    }
  });

  test('la respuesta y el registro del jugador no llevan la CA', async () => {
    const { w, lyra, goblin } = await world();
    await patchCombatant(w, goblin, { ac: 37 });
    const r = await roll(w, 'ana', {
      combatantId: lyra,
      targetCombatantId: goblin,
      physical: [10],
    });
    expect(JSON.stringify({ ...r, eventId: undefined })).not.toContain('37');
    expect(r).not.toHaveProperty('ac');
    const log = await w.ana.as.query(api.combat.playerLog, { encounterId: w.encounterId });
    expect(JSON.stringify(log.map((e) => [e.text, e.textEn]))).not.toMatch(/\bCA\b|\bAC\b|37/);
  });

  test('sin objetivo, los textos no cambian y no hay resultado', async () => {
    const { w, lyra } = await world();
    const r = await roll(w, 'ana', {
      combatantId: lyra,
      label: 'Arco corto',
      bonus: 2,
      physical: [10],
    });
    expect(r.hit).toBeUndefined();
    expect((await publicTexts(w))[0]).toBe('Lyra: ataque con Arco corto, 12 (dado físico).');
    expect((await privateTexts(w))[0]).toBe(
      'Lyra: ataque con Arco corto, 12 (d20 10 +2; dado físico).',
    );
  });

  test('deshacer un ataque con objetivo', async () => {
    const { w, lyra, goblin } = await world();
    const before = await snapshot(w);
    await roll(w, 'ana', { combatantId: lyra, targetCombatantId: goblin, physical: [10] });
    expect(await w.ana.as.mutation(api.combat.undo, { encounterId: w.encounterId })).toMatchObject({
      undone: true,
      type: 'roll',
    });
    expect(await snapshot(w)).toEqual(before);
    expect((await publicTexts(w)).join('\n')).not.toContain('contra Guerrero goblin A');
  });
});
