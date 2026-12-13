import { afterEach, describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import { setTestRng } from './lib/combat/rng';
import { shortConditionText } from './rules/conditions';
import {
  byName,
  combatWorld,
  conditionsOf,
  idOf,
  pass,
  passUntil,
  publicTexts,
  snapshot,
  start,
  startRounds,
} from './test.combat';

afterEach(() => setTestRng(null));

describe('activeForSession: la entrada del jugador al combate (T11)', () => {
  test('solo hay combate cuando el encuentro está activo; antes y después no', async () => {
    const w = await combatWorld();
    const q = (u: 'ana' | 'master' | 'outsider') =>
      w[u].as.query(api.combat.activeForSession, { sessionId: w.sessionId });
    expect(await q('ana')).toBeNull();
    await start(w);
    expect(await q('ana')).toEqual({ encounterId: w.encounterId, name: 'Emboscada en la mina' });
    expect(await q('master')).toMatchObject({ encounterId: w.encounterId });
    await w.master.as.mutation(api.combat.endCombat, { encounterId: w.encounterId });
    expect(await q('ana')).toBeNull();
  });

  test('quien no es miembro de la campaña, o un id inválido, recibe null', async () => {
    const w = await combatWorld();
    await start(w);
    expect(
      await w.outsider.as.query(api.combat.activeForSession, { sessionId: w.sessionId }),
    ).toBeNull();
    expect(await w.ana.as.query(api.combat.activeForSession, { sessionId: 'nada' })).toBeNull();
  });
});

describe('playerView para la pantalla del jugador (T11)', () => {
  test('nextIsMine usa el orden completo: un monstruo oculto en medio cuenta', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const ogre = await idOf(w, 'Ogro A');
    // Orden: Lyra 19, Ogro A (oculto) 17, Thorin 16, goblins.
    await w.master.as.mutation(api.combat.setInitiative, { combatantId: ogre, initiative: 17 });
    const view = (u: 'ana' | 'bruno') =>
      w[u].as.query(api.combat.playerView, { encounterId: w.encounterId });
    // Turno de Lyra: lo siguiente es el ogro oculto. Thorin NO "va después".
    expect((await view('bruno'))!.encounter.nextIsMine).toBe(false);
    expect((await view('ana'))!.encounter.nextIsMine).toBe(false);
    await pass(w);
    // Turno del ogro (oculto): Thorin va después y se anuncia "Turno de los enemigos".
    const v = (await view('bruno'))!;
    expect(v.encounter).toMatchObject({
      currentCombatantId: null,
      enemyTurn: true,
      nextIsMine: true,
    });
    expect(JSON.stringify(v)).not.toContain('Ogro');
  });

  test('los estados llevan su descripción corta y el pendiente de un estado, su nombre', async () => {
    const w = await combatWorld();
    await w.t.run((ctx) =>
      ctx.db.insert('conditionsSrd', {
        srdKey: 'restrained',
        nameEs: 'Apresado',
        nameEn: 'Restrained',
        description:
          'Mientras tengas el estado de apresado, experimentarás los siguientes efectos:\nVelocidad 0. Tu velocidad es 0 y no puede aumentar.\nOtra cosa. Más texto.',
        hasLevels: false,
        searchText: 'apresado',
      }),
    );
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: lyra,
      conditionKey: 'restrained',
      duration: { kind: 'untilSave', ability: 'str', dc: 13 },
    });
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: lyra,
      conditionKey: 'custom',
      custom: { name: 'Bendecida', description: 'Suma 1d4 a sus tiradas.', color: '#ffd84a' },
    });
    await passUntil(w, 'Lyra');
    await pass(w);
    await passUntil(w, 'Lyra');
    const mine = (await w.ana.as.query(api.combat.playerView, { encounterId: w.encounterId }))!;
    const c = mine.combatants.find((x) => x.name === 'Lyra')!;
    expect(c.conditions.map((k) => k.description)).toEqual([
      'Velocidad 0.',
      'Suma 1d4 a sus tiradas.',
    ]);
    if (c.kind !== 'pc') throw new Error('Lyra es un PJ');
    expect(c.pending).toEqual([
      expect.objectContaining({ kind: 'condition', name: 'Apresado', ability: 'str', dc: 13 }),
    ]);
  });

  test('el retrato llega resuelto (portrait) y no cambia lo que un jugador ve de un monstruo', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const pv = (await w.ana.as.query(api.combat.playerView, { encounterId: w.encounterId }))!;
    for (const c of pv.combatants) expect(c).toHaveProperty('portrait');
    const g = pv.combatants.find((c) => c.name === 'Guerrero goblin A')!;
    expect(g.kind).toBe('monster');
    expect('hp' in g || 'hpMax' in g || 'ac' in g).toBe(false);
  });

  test('shortConditionText: primera frase del primer efecto', () => {
    expect(shortConditionText('Intro.\nNo puedes ver. Y además falla todo.\nOtro.')).toBe(
      'No puedes ver.',
    );
    expect(shortConditionText('Solo una línea sin punto')).toBe('Solo una línea sin punto');
    expect(shortConditionText('Intro\n' + 'a'.repeat(300), 20)).toHaveLength(20);
  });
});

describe('setSlotUsed: gemas de espacios (T11, §2, §6.8)', () => {
  const lvl1 = async (w: Awaited<ReturnType<typeof combatWorld>>) =>
    (await w.t.run((ctx) => ctx.db.get('characters', w.lyraId)))!.slots['1']!;

  test('el dueño gasta y recupera; no pasa de los límites; cada cambio es un evento que se deshace', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const set = (used: boolean, as: 'ana' | 'master' = 'ana') =>
      w[as].as.mutation(api.combat.setSlotUsed, { combatantId: lyra, level: 1, used });
    await expect(set(false)).rejects.toThrow(/todos los espacios/);
    const before = await snapshot(w);
    await set(true);
    expect(await lyra1(w)).toEqual({ total: 2, used: 1 });
    await set(true);
    await expect(set(true)).rejects.toThrow(/No quedan espacios de nivel 1/);
    await set(false, 'master');
    expect(await lyra1(w)).toEqual({ total: 2, used: 1 });
    expect(await publicTexts(w)).toContain('Lyra recupera un espacio de nivel 1.');
    // Si el Master actuó el último, Ana ya no puede deshacer; el Master sí, evento a evento.
    await expect(
      w.ana.as.mutation(api.combat.undo, { encounterId: w.encounterId }),
    ).rejects.toThrow(/tu último evento/);
    for (let i = 0; i < 3; i++) {
      await w.master.as.mutation(api.combat.undo, { encounterId: w.encounterId });
    }
    expect(await snapshot(w)).toStrictEqual(before);
    // Y el jugador deshace su propio gasto, si fue lo último.
    await set(true);
    await w.ana.as.mutation(api.combat.undo, { encounterId: w.encounterId });
    expect(await snapshot(w)).toStrictEqual(before);

    async function lyra1(world: typeof w) {
      return await lvl1(world);
    }
  });

  test('otro jugador no puede, el nivel debe existir y los monstruos no tienen espacios', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    await expect(
      w.bruno.as.mutation(api.combat.setSlotUsed, { combatantId: lyra, level: 1, used: true }),
    ).rejects.toThrow(/Solo puedes actuar con tu personaje/);
    await expect(
      w.ana.as.mutation(api.combat.setSlotUsed, { combatantId: lyra, level: 5, used: true }),
    ).rejects.toThrow(/No tienes espacios de nivel 5/);
    await expect(
      w.master.as.mutation(api.combat.setSlotUsed, {
        combatantId: await idOf(w, 'Guerrero goblin A'),
        level: 1,
        used: true,
      }),
    ).rejects.toThrow(/Solo los personajes/);
    // Un monstruo oculto no existe para un jugador.
    await expect(
      w.ana.as.mutation(api.combat.setSlotUsed, {
        combatantId: await idOf(w, 'Ogro A'),
        level: 1,
        used: true,
      }),
    ).rejects.toThrow(/no encontrado/);
    expect(await conditionsOf(w, lyra)).toEqual([]);
    expect((await byName(w, 'Lyra')).hp).toBeGreaterThan(0);
  });
});

describe('playerLog devuelve hasta N entradas visibles (T11)', () => {
  test('los eventos privados, ocultos y deshechos no recortan lo visible', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const ogre = await idOf(w, 'Ogro A');
    // Muchos eventos privados (ogro oculto) MÁS NUEVOS que los públicos.
    for (let i = 0; i < 250; i++) {
      await w.master.as.mutation(api.combat.setTempHp, { combatantId: ogre, amount: i + 1 });
    }
    const texts = await publicTexts(w);
    expect(texts.length).toBeGreaterThanOrEqual(4);
    expect(texts.join('\n')).toContain('Comienza el combate');
    expect(texts.join('\n')).not.toMatch(/Ogro/);
  });

  test('los textos de tiradas no repiten el tipo', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const roll = (kind: 'save' | 'check' | 'attack', label: string) =>
      w.ana.as.mutation(api.combat.roll, {
        encounterId: w.encounterId,
        combatantId: lyra,
        kind,
        label,
        bonus: 2,
        source: 'physical',
        physical: [10],
      });
    await roll('save', 'Salvación de Constitución');
    await roll('check', 'Atletismo');
    await roll('attack', 'Espada larga');
    const texts = await publicTexts(w);
    expect(texts).toContain('Lyra: salvación de Constitución, 12 (dado físico).');
    expect(texts).toContain('Lyra: prueba de Atletismo, 12 (dado físico).');
    expect(texts).toContain('Lyra: ataque con Espada larga, 12 (dado físico).');
  });
});
