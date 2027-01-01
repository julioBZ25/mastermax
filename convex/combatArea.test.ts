import { afterEach, describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { setTestRng } from './lib/combat/rng';
import {
  byName,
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

/** Todos los d20 salen 10 y todos los d6, 6: 8d6 = 48. */
const fixed = () => setTestRng((max) => Math.min(9, max - 1));

async function world() {
  const w = await combatWorld();
  await startRounds(w);
  await w.t.run((ctx) => ctx.db.patch('characters', w.lyraId, { spellAbility: 'cha' }));
  fixed();
  return {
    w,
    lyra: await idOf(w, 'Lyra'),
    thorin: await idOf(w, 'Thorin'),
    goblin: await idOf(w, 'Guerrero goblin A'),
    ogre: await idOf(w, 'Ogro A'),
  };
}

const fireball = (casterId: Id<'combatants'>, targetIds: Id<'combatants'>[]) => ({
  casterId,
  name: 'Bola de fuego',
  nameEn: 'Fireball',
  saveAbility: 'dex',
  dc: 10,
  formula: '8d6',
  damageType: 'fuego',
  onSave: 'half' as const,
  targetIds,
});

const events = (w: CombatWorld) => w.t.run((ctx) => ctx.db.query('events').collect());
const effects = (w: CombatWorld) => w.t.run((ctx) => ctx.db.query('areaEffects').collect());
const state = async (w: CombatWorld) => ({ ...(await snapshot(w)), effects: await effects(w) });
const undo = (w: CombatWorld) =>
  w.master.as.mutation(api.combat.undo, { encounterId: w.encounterId });
const playerArea = async (w: CombatWorld, u = w.ana) =>
  (await u.as.query(api.combat.playerView, { encounterId: w.encounterId }))!.area;
const masterArea = async (w: CombatWorld) =>
  (await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId })).area;

async function cast() {
  const s = await world();
  const { effectId } = await s.w.ana.as.mutation(
    api.combat.createArea,
    fireball(s.lyra, [s.goblin, s.thorin]),
  );
  const roll = () =>
    s.w.bruno.as.mutation(api.combat.rollAreaSave, {
      effectId,
      combatantId: s.thorin,
      source: 'physical',
      physical: [20],
    });
  const apply = (u = s.w.ana) => u.as.mutation(api.combat.applyArea, { effectId });
  return { ...s, effectId, roll, apply };
}

describe('efecto de área (§6.12)', () => {
  test('crear tira el daño y las salvaciones de los monstruos; el PJ queda pendiente', async () => {
    const s = await cast();
    const area = (await masterArea(s.w))!;
    expect(area).toMatchObject({ canManage: true, name: 'Bola de fuego', damage: { total: 48 } });
    // CD de la hoja de Lyra (8 + 3 + 3), no la del cliente.
    expect(area.dc).toBe(14);
    expect(area.targets.map((t) => t.status)).toEqual(['fail', 'pending']);
    expect((await playerArea(s.w, s.w.bruno))!.targets).toEqual([
      { combatantId: s.thorin, status: 'pending', isMine: true },
    ]);
  });

  test('aplicar: entero o la mitad, con un solo evento, y la segunda vez no hace nada', async () => {
    const s = await cast();
    await patchCombatant(s.w, s.goblin, { hp: 100, hpMax: 100 });
    await patchCombatant(s.w, s.thorin, { hp: 40, hpMax: 40, concentration: 'Bendecir' });
    await s.roll();
    const before = (await events(s.w)).length;
    const first = await s.apply();
    expect(first.applied).toEqual([
      { combatantId: s.goblin, success: false, dealt: null, skipped: false },
      { combatantId: s.thorin, success: true, dealt: 24, skipped: false },
    ]);
    const thorin = await byName(s.w, 'Thorin');
    expect(thorin.hp).toBe(16);
    expect(thorin.pending).toEqual([{ kind: 'concentration', dc: 12, spell: 'Bendecir' }]);
    expect((await byName(s.w, 'Guerrero goblin A')).hp).toBe(52);
    expect((await events(s.w)).length).toBe(before + 1);

    expect(await s.apply(s.w.master)).toMatchObject({ applied: [{ dealt: 48 }, { dealt: 24 }] });
    expect((await events(s.w)).length).toBe(before + 1);
    expect((await byName(s.w, 'Thorin')).hp).toBe(16);
    expect(await masterArea(s.w)).toBeNull();
    // Registro público: sin cuánto recibe el monstruo.
    expect((await publicTexts(s.w))[0]).toBe(
      'Bola de fuego. Guerrero goblin A recibe el daño. Thorin recibe 24 de daño de fuego. Debe superar una salvación de Constitución (CD 12) para mantener la concentración.',
    );
    expect((await privateTexts(s.w))[0]).toContain('Guerrero goblin A recibe 48 de daño de fuego.');
  });

  test('Deshacer crear, salvar y aplicar deja todo como estaba', async () => {
    const s = await world();
    await patchCombatant(s.w, s.thorin, { hp: 5, concentration: 'Bendecir' });
    const s0 = await state(s.w);
    const { effectId } = await s.w.ana.as.mutation(
      api.combat.createArea,
      fireball(s.lyra, [s.goblin, s.thorin]),
    );
    const s1 = await state(s.w);
    await s.w.bruno.as.mutation(api.combat.rollAreaSave, {
      effectId,
      combatantId: s.thorin,
      source: 'physical',
      physical: [1],
    });
    const s2 = await state(s.w);
    await s.w.ana.as.mutation(api.combat.applyArea, { effectId });
    await undo(s.w);
    expect(await state(s.w)).toEqual(s2);
    await undo(s.w);
    expect(await state(s.w)).toEqual(s1);
    await undo(s.w);
    expect(await state(s.w)).toEqual(s0);
    expect(await masterArea(s.w)).toBeNull();
  });

  test('cancelar no hace daño y se puede deshacer; terminar el combate también cancela', async () => {
    const s = await cast();
    const hp = (await byName(s.w, 'Guerrero goblin A')).hp;
    await s.w.ana.as.mutation(api.combat.cancelArea, { effectId: s.effectId });
    expect((await byName(s.w, 'Guerrero goblin A')).hp).toBe(hp);
    expect((await effects(s.w))[0]!.status).toBe('cancelled');
    await expect(s.apply()).rejects.toThrow();
    await undo(s.w);
    expect((await masterArea(s.w))?._id).toBe(s.effectId);

    await s.w.master.as.mutation(api.combat.endCombat, { encounterId: s.w.encounterId });
    expect((await effects(s.w))[0]!.status).toBe('cancelled');
    await undo(s.w);
    expect((await effects(s.w))[0]!.status).toBe('open');
  });

  test('a quien se retira antes de aplicar se le salta y no bloquea', async () => {
    const s = await cast();
    await s.w.master.as.mutation(api.combat.retireCombatant, {
      combatantId: s.thorin,
      retired: true,
    });
    expect((await masterArea(s.w))!.targets.map((t) => t.combatantId)).toEqual([s.goblin]);
    expect((await s.apply()).applied[1]).toMatchObject({ skipped: true, dealt: 0 });
  });

  test('acción de monstruo: el jugador no ve nombre, daño ni tiradas; el oculto no existe', async () => {
    const s = await world();
    await s.w.master.as.mutation(api.combat.createArea, {
      casterId: s.ogre,
      name: 'Aliento secreto',
      nameEn: 'Secret Breath',
      saveAbility: 'dex',
      dc: 13,
      formula: '8d6',
      damageType: 'fuego',
      onSave: 'half',
      targetIds: [s.lyra, s.thorin, s.goblin],
      useReaction: true,
    });
    expect((await byName(s.w, 'Ogro A')).reactionUsed).toBe(true);
    const view = await s.w.ana.as.query(api.combat.playerView, { encounterId: s.w.encounterId });
    expect(view!.area).toMatchObject({
      canManage: false,
      name: null,
      nameEn: null,
      casterId: null,
      damage: null,
      dc: 13,
      targets: [{ combatantId: s.lyra, status: 'pending', isMine: true }],
    });
    const all = JSON.stringify([view, await publicTexts(s.w)]);
    for (const secret of ['Aliento', 'Secret', 'Ogro', '8d6', '48', s.ogre]) {
      expect(all).not.toContain(secret);
    }
  });

  test('el jugador no puede apuntar a un oculto ni crear en nombre de un monstruo', async () => {
    const s = await world();
    await expect(
      s.w.ana.as.mutation(api.combat.createArea, fireball(s.lyra, [s.ogre])),
    ).rejects.toThrow('Combatiente no encontrado');
    await expect(
      s.w.ana.as.mutation(api.combat.createArea, fireball(s.goblin, [s.lyra])),
    ).rejects.toThrow();
    expect(await effects(s.w)).toEqual([]);
  });

  test('borrar la campaña borra sus efectos', async () => {
    const s = await cast();
    await s.w.master.as.mutation(api.combat.endCombat, { encounterId: s.w.encounterId });
    await s.w.master.as.mutation(api.campaigns.remove, { campaignId: s.w.campaignId });
    expect(await effects(s.w)).toEqual([]);
  });
});

describe('castSpell y la ficha del monstruo', () => {
  async function spellId(w: CombatWorld, level: number, name: string) {
    return await w.t.run((ctx) =>
      ctx.db.insert('spellsSrd', {
        nameEs: name,
        level,
        school: 'Evocación',
        time: '1 acción',
        range: '45 m',
        components: 'V',
        duration: 'Instantánea',
        concentration: false,
        resolution: 'save',
        saveAbility: 'dex',
        damage: '3d6',
        damageType: 'fuego',
        scaling: 'El daño aumenta en 1d6 por cada nivel por encima de 1 que tenga el espacio.',
        description: 'Sufrirán 3d6 de daño si la fallan o la mitad del daño si la superan.',
      }),
    );
  }

  test('devuelve los dados ya sumados, la CD y lo que se propone si supera', async () => {
    const s = await world();
    const id = await spellId(s.w, 1, 'Manos ardientes');
    const r = await s.w.ana.as.mutation(api.combat.castSpell, {
      combatantId: s.lyra,
      spellId: id,
      castLevel: 2,
    });
    expect(r).toMatchObject({
      damageFormula: '4d6',
      damageScaled: true,
      area: { dc: 14, saveAbility: 'dex', onSave: 'half' },
    });
  });

  test('con un efecto abierto que no ve, no gasta espacio, reacción ni concentración', async () => {
    const s = await world();
    const id = await spellId(s.w, 1, 'Manos ardientes');
    await s.w.t.run((ctx) => ctx.db.patch('spellsSrd', id, { concentration: true }));
    await patchCombatant(s.w, s.lyra, { concentration: 'Bendecir' });
    // Un monstruo oculto sobre un objetivo que Ana no ve: para ella no hay nada.
    await s.w.master.as.mutation(api.combat.createArea, { ...fireball(s.ogre, [s.goblin]) });
    expect(await playerArea(s.w)).toBeNull();
    const before = await state(s.w);
    const logged = (await events(s.w)).length;
    await expect(
      s.w.ana.as.mutation(api.combat.castSpell, {
        combatantId: s.lyra,
        spellId: id,
        useReaction: true,
        replaceConcentration: true,
      }),
    ).rejects.toThrow(
      'Hay otro efecto de área sin resolver. Espera a que se aplique o se cancele.',
    );
    expect(await state(s.w)).toEqual(before);
    expect((await events(s.w)).length).toBe(logged);
  });

  test('saveActions: solo las que se entienden, en la vista del Master', async () => {
    const s = await world();
    const goblin = await byName(s.w, 'Guerrero goblin A');
    expect(goblin.saveActions).toEqual([]);
    await s.w.t.run(async (ctx) => {
      const m = (await ctx.db.get('monsters', goblin.monsterId!))!;
      await ctx.db.patch('monsters', m._id, {
        actions: [
          ...m.actions,
          {
            name: 'Aliento ácido',
            description:
              'Tirada de salvación de Destreza: CD 11, una línea. Fallo: 22 (5d8) de daño de ácido. Éxito: la mitad del daño.',
          },
        ],
      });
    });
    expect((await byName(s.w, 'Guerrero goblin A')).saveActions).toEqual([
      {
        name: 'Aliento ácido',
        nameEn: null,
        ability: 'dex',
        dc: 11,
        formula: '5d8',
        damageType: 'ácido',
        onSave: 'half',
      },
    ]);
  });
});
