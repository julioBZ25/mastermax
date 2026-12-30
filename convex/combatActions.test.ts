import { afterEach, describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import { setTestRng } from './lib/combat/rng';
import {
  byName,
  combatWorld,
  conditionsOf,
  idOf,
  pass,
  passUntil,
  patchCombatant,
  privateTexts,
  publicTexts,
  startRounds,
  fixRng,
  type CombatWorld,
} from './test.combat';

afterEach(() => setTestRng(null));

async function addSpell(w: CombatWorld, nameEs: string, level: number, concentration = false) {
  return await w.t.run((ctx) =>
    ctx.db.insert('spellsSrd', {
      nameEs,
      level,
      school: 'Evocación',
      time: '1 acción',
      range: '18 m',
      components: 'V, S',
      duration: concentration ? 'Concentración, 1 minuto' : 'Instantánea',
      concentration,
      description: '-',
      damage: '8d6',
      damageType: 'fuego',
      scaling: 'Con un espacio de nivel superior, +1d6 por nivel.',
    }),
  );
}

const damage = (w: CombatWorld, as: 'master' | 'ana' | 'bruno', args: object) =>
  w[as].as.mutation(api.combat.applyDamage, args as never);

describe('daño y curación (§6.5)', () => {
  test('aplica la resistencia, vulnerabilidad e inmunidad de la ficha, con opción de anularla', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const goblin = await byName(w, 'Guerrero goblin A');
    await w.t.run((ctx) =>
      ctx.db.patch('monsters', goblin.monsterId!, {
        resist: ['fuego'],
        vuln: ['frío'],
        immune: ['veneno'],
      }),
    );
    const hit = async (damageType: string, extra: object = {}) =>
      damage(w, 'master', { combatantId: goblin._id, amount: 3, damageType, ...extra });
    expect(await hit('fuego')).toMatchObject({ adjusted: 1, effect: 'resist' });
    expect(await hit('frío')).toMatchObject({ adjusted: 6, effect: 'vuln' });
    expect(await hit('veneno')).toMatchObject({ adjusted: 0, effect: 'immune' });
    expect(await hit('veneno', { ignoreTraits: true })).toMatchObject({ adjusted: 3 });
    expect((await byName(w, 'Guerrero goblin A')).hp).toBe(0);
  });

  test('PV temporales primero; no se acumulan; la curación no los restaura', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    await w.ana.as.mutation(api.combat.setTempHp, { combatantId: lyra, amount: 5 });
    await w.ana.as.mutation(api.combat.setTempHp, { combatantId: lyra, amount: 3 });
    expect((await byName(w, 'Lyra')).hpTemp).toBe(5);
    await expect(
      w.ana.as.mutation(api.combat.setTempHp, { combatantId: lyra, amount: 0, replace: true }),
    ).rejects.toThrow(/Master/);
    await damage(w, 'master', { combatantId: lyra, amount: 8 });
    expect(await byName(w, 'Lyra')).toMatchObject({ hp: 27, hpTemp: 0 });
    await w.master.as.mutation(api.combat.heal, { combatantId: lyra, amount: 50 });
    expect(await byName(w, 'Lyra')).toMatchObject({ hp: 30, hpTemp: 0 });
    await w.master.as.mutation(api.combat.setTempHp, {
      combatantId: lyra,
      amount: 2,
      replace: true,
    });
    expect((await byName(w, 'Lyra')).hpTemp).toBe(2);
    await expect(damage(w, 'master', { combatantId: lyra, amount: 0 })).rejects.toThrow(/entero/);
    await expect(damage(w, 'master', { combatantId: lyra })).rejects.toThrow(/Falta/);
  });

  test('un monstruo a 0 PV queda derrotado y se salta; curarlo lo levanta', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const a = await idOf(w, 'Guerrero goblin A');
    const r = await damage(w, 'master', { combatantId: a, amount: 99 });
    expect(r).toMatchObject({ defeated: true, hp: 0 });
    expect(await publicTexts(w)).toContain('Guerrero goblin A recibe 99 de daño. Queda derrotado.');
    await expect(damage(w, 'master', { combatantId: a, amount: 1 })).rejects.toThrow(/derrotado/);
    await passUntil(w, 'Guerrero goblin B');
    // Al volver a empezar la ronda no pasa por A.
    const order: string[] = [];
    for (let i = 0; i < 7; i++) {
      await pass(w);
      const mv = await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId });
      order.push(mv.combatants.find((c) => c._id === mv.encounter.currentCombatantId)!.name);
    }
    expect(order).not.toContain('Guerrero goblin A');
    await w.master.as.mutation(api.combat.heal, { combatantId: a, amount: 4 });
    expect(await byName(w, 'Guerrero goblin A')).toMatchObject({ hp: 4, defeated: false });
  });

  test('un PJ a 0 PV queda Inconsciente; con 0 PV, el daño da un fallo (dos si es crítico); muerte instantánea', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const r = await damage(w, 'master', { combatantId: lyra, amount: 30 });
    expect(r).toMatchObject({ hp: 0, droppedToZero: true, dead: false });
    expect((await conditionsOf(w, lyra)).map((c) => c.conditionKey)).toEqual(['unconscious']);
    expect(await publicTexts(w)).toContain('Lyra recibe 30 de daño. Cae a 0 PV.');
    await damage(w, 'master', { combatantId: lyra, amount: 2 });
    expect((await byName(w, 'Lyra')).deathSaves).toEqual({ successes: 0, failures: 1 });
    await damage(w, 'master', { combatantId: lyra, amount: 2, critical: true });
    expect(await byName(w, 'Lyra')).toMatchObject({
      deathSaves: { successes: 0, failures: 3 },
      dead: true,
    });
    expect(await publicTexts(w)).toContain('Lyra recibe 2 de daño. Muere.');

    // Muerte instantánea: lo que sobra después de llegar a 0 es igual o mayor que sus PV máximos.
    const thorin = await idOf(w, 'Thorin');
    await damage(w, 'master', { combatantId: thorin, amount: 59 });
    expect((await byName(w, 'Thorin')).dead).toBeUndefined();
    await w.master.as.mutation(api.combat.heal, { combatantId: thorin, amount: 30 });
    await damage(w, 'master', { combatantId: thorin, amount: 60 });
    expect(await byName(w, 'Thorin')).toMatchObject({ hp: 0, dead: true });
    expect(await publicTexts(w)).toContain('Thorin recibe 60 de daño. Muere al instante.');
    // Los muertos no reciben curación ni se pueden dañar más; el Master puede revertirlo.
    await expect(
      w.master.as.mutation(api.combat.heal, { combatantId: lyra, amount: 3 }),
    ).rejects.toThrow(/muerto/);
    await expect(damage(w, 'master', { combatantId: lyra, amount: 1 })).rejects.toThrow(/muerto/);
    await w.master.as.mutation(api.combat.setDeathSaves, {
      combatantId: lyra,
      failures: 2,
      dead: false,
    });
    expect(await byName(w, 'Lyra')).toMatchObject({ deathSaves: { successes: 0, failures: 2 } });
    expect((await byName(w, 'Lyra')).dead).toBeUndefined();
  });

  test('curar a un PJ con 0 PV le quita Inconsciente y reinicia las salvaciones', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    await damage(w, 'master', { combatantId: lyra, amount: 30 });
    await damage(w, 'master', { combatantId: lyra, amount: 1 });
    const r = await w.ana.as.mutation(api.combat.heal, { combatantId: lyra, amount: 4 });
    expect(r).toMatchObject({ gained: 4, revived: true, hp: 4 });
    expect(await byName(w, 'Lyra')).toMatchObject({
      hp: 4,
      deathSaves: { successes: 0, failures: 0 },
    });
    expect(await conditionsOf(w, lyra)).toHaveLength(0);
  });

  test.each([
    ['cortante', 'daño con Cimitarra, 8 de daño cortante (1d8+3; '],
    ['fuego', 'daño con Cimitarra, 8 de daño de fuego (1d8+3; '],
    [undefined, 'daño con Cimitarra, 8 (1d8+3; '],
  ])('el registro de una tirada de daño (%s) se lee bien', async (damageType, text) => {
    const w = await combatWorld();
    await startRounds(w);
    fixRng([5]);
    await w.ana.as.mutation(api.combat.roll, {
      encounterId: w.encounterId,
      combatantId: await idOf(w, 'Lyra'),
      kind: 'damage',
      label: 'Cimitarra',
      formula: '1d8+3',
      damageType,
    });
    expect((await privateTexts(w)).join('\n')).toContain(text);
  });

  test('permisos: el jugador daña/cura a PJ (propio u otro), a un monstruo solo con una tirada suya', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const thorin = await idOf(w, 'Thorin');
    const goblinA = await idOf(w, 'Guerrero goblin A');
    const goblinB = await idOf(w, 'Guerrero goblin B');
    const ogre = await idOf(w, 'Ogro A');
    // A un PJ ajeno (§6.10) y a sí mismo.
    await damage(w, 'ana', { combatantId: thorin, amount: 3 });
    await w.ana.as.mutation(api.combat.heal, { combatantId: thorin, amount: 3 });
    await damage(w, 'ana', { combatantId: lyra, amount: 1 });
    // A un monstruo: sin tirada, no.
    await expect(damage(w, 'ana', { combatantId: goblinA, amount: 3 })).rejects.toThrow(/tirada/);
    await expect(
      w.ana.as.mutation(api.combat.heal, { combatantId: goblinA, amount: 3 }),
    ).rejects.toThrow(/Master/);
    await expect(
      w.ana.as.mutation(api.combat.setTempHp, { combatantId: goblinA, amount: 3 }),
    ).rejects.toThrow(/Master/);
    await expect(w.ana.as.mutation(api.combat.setHp, { combatantId: lyra, hp: 1 })).rejects.toThrow(
      /Master/,
    );
    // Con una tirada de daño propia sí, una vez por objetivo; no con la de otro.
    fixRng([5]);
    const rolled = await w.ana.as.mutation(api.combat.roll, {
      encounterId: w.encounterId,
      combatantId: lyra,
      kind: 'damage',
      formula: '1d8+3',
      damageType: 'cortante',
    });
    expect(rolled.total).toBe(8);
    const hit = await damage(w, 'ana', { combatantId: goblinA, rollEventId: rolled.eventId });
    expect(hit).toMatchObject({ adjusted: 8, defeated: false });
    // La respuesta no revela los PV exactos del monstruo.
    expect(hit).not.toHaveProperty('hp');
    expect((await byName(w, 'Guerrero goblin A')).hp).toBe(2);
    await expect(
      damage(w, 'ana', { combatantId: goblinA, rollEventId: rolled.eventId }),
    ).rejects.toThrow(/ya se aplicó/);
    await damage(w, 'ana', { combatantId: goblinB, rollEventId: rolled.eventId });
    await expect(
      damage(w, 'bruno', { combatantId: goblinB, rollEventId: rolled.eventId }),
    ).rejects.toThrow(/no es válida/);
    await expect(
      damage(w, 'ana', { combatantId: goblinB, rollEventId: rolled.eventId, amount: 9 }),
    ).rejects.toThrow();
    // Un monstruo oculto no existe para el jugador, ni con tirada.
    await expect(
      damage(w, 'ana', { combatantId: ogre, rollEventId: rolled.eventId }),
    ).rejects.toThrow(/no encontrado/);
    await expect(damage(w, 'ana', { combatantId: ogre, amount: 3 })).rejects.toThrow(
      /no encontrado/,
    );
    // Un intruso no puede nada; el Master, sí a todo.
    await expect(damage(w, 'master', { combatantId: ogre, amount: 4 })).resolves.toBeTruthy();
    const outsider = w.outsider.as.mutation(api.combat.applyDamage, {
      combatantId: lyra,
      amount: 1,
    });
    await expect(outsider).rejects.toThrow();
  });
});

/** Termina el turno actual y avanza hasta el siguiente turno de `name`. */
async function nextTurnOf(w: CombatWorld, name: string) {
  await pass(w);
  await passUntil(w, name);
}

describe('salvaciones contra muerte (§6.6)', () => {
  async function dying(w: CombatWorld) {
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    await damage(w, 'master', { combatantId: lyra, amount: 30 });
    await passUntil(w, 'Guerrero goblin A');
    await passUntil(w, 'Lyra'); // ronda 2: al empezar su turno, salvación pendiente
    return lyra;
  }
  const save = (w: CombatWorld, lyra: Doc<'combatants'>['_id'], d20: number) =>
    w.ana.as.mutation(api.combat.resolvePending, {
      combatantId: lyra,
      kind: 'death',
      source: 'physical',
      physical: [d20],
    });

  test('al inicio del turno se abre la salvación; mientras esté pendiente no puede hacer otra cosa', async () => {
    const w = await combatWorld();
    const lyra = await dying(w);
    expect((await byName(w, 'Lyra')).pending).toEqual([{ kind: 'death' }]);
    expect(await publicTexts(w)).toContain(
      'Ronda 2. Turno de Lyra. Lyra debe tirar una salvación contra muerte.',
    );
    const view = await w.ana.as.query(api.combat.playerView, { encounterId: w.encounterId });
    expect(view?.combatants.find((c) => c.name === 'Lyra')).toMatchObject({
      pending: [{ kind: 'death' }],
    });
    await expect(
      w.ana.as.mutation(api.combat.nextTurn, {
        encounterId: w.encounterId,
        expectedCombatantId: lyra,
      }),
    ).rejects.toThrow(/salvación contra muerte/);
    await expect(
      w.ana.as.mutation(api.combat.roll, {
        encounterId: w.encounterId,
        combatantId: lyra,
        kind: 'check',
      }),
    ).rejects.toThrow(/salvación contra muerte/);
    // Otro jugador no la resuelve por ella.
    await expect(
      w.bruno.as.mutation(api.combat.resolvePending, {
        combatantId: lyra,
        kind: 'death',
        source: 'physical',
        physical: [15],
      }),
    ).rejects.toThrow(/tu personaje/);
    const r = await save(w, lyra, 14);
    expect(r).toMatchObject({ outcome: 'success', deathSaves: { successes: 1, failures: 0 } });
    expect((await byName(w, 'Lyra')).pending).toBeUndefined();
    await expect(save(w, lyra, 14)).rejects.toThrow(/No hay ninguna tirada pendiente/);
    // Ya resuelta, puede pasar el turno.
    await w.ana.as.mutation(api.combat.nextTurn, {
      encounterId: w.encounterId,
      expectedCombatantId: lyra,
    });
  });

  test('10+ éxito, 9- fallo, 1 natural dos fallos, 20 natural revive, 3 éxitos estable, 3 fallos muerte', async () => {
    const w = await combatWorld();
    const lyra = await dying(w);
    expect(await save(w, lyra, 9)).toMatchObject({ outcome: 'failure' });
    expect(await publicTexts(w)).toContain(
      'Lyra falla la salvación contra muerte (0 éxitos, 1 fallo).',
    );
    await nextTurnOf(w, 'Lyra');
    expect(await save(w, lyra, 1)).toMatchObject({
      outcome: 'criticalFailure',
      deathSaves: { successes: 0, failures: 3 },
      dead: true,
    });
    expect(await byName(w, 'Lyra')).toMatchObject({ dead: true });
    expect((await byName(w, 'Lyra')).pending).toBeUndefined();
    expect(await publicTexts(w)).toContain(
      'Lyra falla de forma crítica (1 natural, dos fallos) la salvación contra muerte (0 éxitos, 3 fallos). Muere.',
    );
    // El Master revierte la muerte: vuelve a luchar por su vida.
    await w.master.as.mutation(api.combat.setDeathSaves, {
      combatantId: lyra,
      failures: 1,
      dead: false,
    });
    await nextTurnOf(w, 'Lyra');
    expect(await save(w, lyra, 20)).toMatchObject({ outcome: 'revive', revived: true });
    expect(await byName(w, 'Lyra')).toMatchObject({
      hp: 1,
      deathSaves: { successes: 0, failures: 0 },
    });
    expect(await conditionsOf(w, lyra)).toHaveLength(0);
    // Tres éxitos: estable, sin pendientes en los turnos siguientes.
    await damage(w, 'master', { combatantId: lyra, amount: 5 });
    for (let i = 0; i < 3; i++) {
      await nextTurnOf(w, 'Lyra');
      const r = await save(w, lyra, 12);
      if (i === 2) expect(r).toMatchObject({ stable: true });
    }
    expect(await byName(w, 'Lyra')).toMatchObject({ stable: true, hp: 0 });
    await nextTurnOf(w, 'Lyra');
    expect((await byName(w, 'Lyra')).pending).toBeUndefined();
    // Daño a un estable: deja de estarlo y suma un fallo.
    await damage(w, 'master', { combatantId: lyra, amount: 1 });
    expect(await byName(w, 'Lyra')).toMatchObject({ deathSaves: { successes: 0, failures: 1 } });
    expect((await byName(w, 'Lyra')).stable).toBeUndefined();
  });

  test('el Master puede pasar el turno de un PJ moribundo: la salvación no tirada se descarta', async () => {
    const w = await combatWorld();
    await dying(w);
    await pass(w);
    expect((await byName(w, 'Lyra')).pending).toBeUndefined();
    expect((await byName(w, 'Lyra')).deathSaves).toEqual({ successes: 0, failures: 0 });
  });

  test('con la app tira el servidor (y un 20 de verdad cuenta)', async () => {
    const w = await combatWorld();
    const lyra = await dying(w);
    fixRng([20]);
    const r = await w.ana.as.mutation(api.combat.resolvePending, {
      combatantId: lyra,
      kind: 'death',
    });
    expect(r).toMatchObject({ kept: 20, revived: true });
  });
});

describe('concentración (§6.7) y conjuros (§6.8)', () => {
  test('lanzar gasta el espacio del personaje; a nivel superior gasta el elegido; los trucos son gratis', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const bolt = await addSpell(w, 'Rayo de fuego', 0);
    const missile = await addSpell(w, 'Proyectil mágico', 1);
    const slots = async () => (await w.t.run((ctx) => ctx.db.get('characters', w.lyraId)))!.slots;
    await w.ana.as.mutation(api.combat.castSpell, { combatantId: lyra, spellId: bolt });
    expect(await slots()).toEqual({ '1': { total: 2, used: 0 }, '2': { total: 1, used: 0 } });
    const r = await w.ana.as.mutation(api.combat.castSpell, {
      combatantId: lyra,
      spellId: missile,
    });
    expect(r).toMatchObject({ castLevel: 1, slotSpent: 1, concentration: false });
    expect(r.spell.scaling).toMatch(/nivel superior/);
    await w.ana.as.mutation(api.combat.castSpell, {
      combatantId: lyra,
      spellId: missile,
      castLevel: 2,
    });
    expect(await slots()).toEqual({ '1': { total: 2, used: 1 }, '2': { total: 1, used: 1 } });
    expect(await publicTexts(w)).toContain(
      'Lyra lanza Proyectil mágico con un espacio de nivel 2.',
    );
    await w.ana.as.mutation(api.combat.castSpell, { combatantId: lyra, spellId: missile });
    await expect(
      w.ana.as.mutation(api.combat.castSpell, { combatantId: lyra, spellId: missile }),
    ).rejects.toThrow(/No quedan espacios de conjuro de nivel 1/);
    await expect(
      w.ana.as.mutation(api.combat.castSpell, {
        combatantId: lyra,
        spellId: missile,
        castLevel: 0,
      }),
    ).rejects.toThrow(/nivel/);
    // Otro jugador no lanza por ella; el Master lanza por un monstruo sin gastar nada.
    await expect(
      w.bruno.as.mutation(api.combat.castSpell, { combatantId: lyra, spellId: bolt }),
    ).rejects.toThrow(/tu personaje/);
    await w.master.as.mutation(api.combat.castSpell, {
      combatantId: await idOf(w, 'Guerrero goblin A'),
      spellId: missile,
    });
    await expect(w.ana.as.mutation(api.combat.castSpell, { combatantId: lyra })).rejects.toThrow(
      /Indica un conjuro/,
    );
  });

  test('un solo conjuro de concentración: el segundo pide confirmar y termina el anterior', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const bless = await addSpell(w, 'Bendición', 1, true);
    const hold = await addSpell(w, 'Sujetar persona', 2, true);
    await w.ana.as.mutation(api.combat.castSpell, { combatantId: lyra, spellId: bless });
    expect((await byName(w, 'Lyra')).concentration).toBe('Bendición');
    const err = await w.ana.as
      .mutation(api.combat.castSpell, { combatantId: lyra, spellId: hold })
      .catch((e: unknown) => e as { data?: { code?: string; current?: string } });
    expect((err as { data: { code: string; current: string } }).data).toMatchObject({
      code: 'replaceConcentration',
      current: 'Bendición',
    });
    // No gastó el espacio al rechazarlo.
    expect((await w.t.run((ctx) => ctx.db.get('characters', w.lyraId)))!.slots['2']).toEqual({
      total: 1,
      used: 0,
    });
    await w.ana.as.mutation(api.combat.castSpell, {
      combatantId: lyra,
      spellId: hold,
      replaceConcentration: true,
    });
    expect((await byName(w, 'Lyra')).concentration).toBe('Sujetar persona');
    expect(await publicTexts(w)).toContain(
      'Lyra lanza Sujetar persona. Deja de concentrarse en Bendición.',
    );
  });

  test('el daño pide una salvación de CON con CD máx(10, mitad del daño); fallarla termina la concentración', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const goblin = await idOf(w, 'Guerrero goblin A');
    const bless = await addSpell(w, 'Bendición', 1, true);
    await w.ana.as.mutation(api.combat.castSpell, { combatantId: lyra, spellId: bless });
    // El hechizo ligó un estado en un enemigo: si la concentración termina, el Master decide.
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: goblin,
      conditionKey: 'restrained',
      sourceCombatantId: lyra,
      linkToConcentration: true,
    });
    await damage(w, 'master', { combatantId: lyra, amount: 9 });
    expect((await byName(w, 'Lyra')).pending).toEqual([
      { kind: 'concentration', dc: 10, spell: 'Bendición' },
    ]);
    // Más daño antes de resolverla: se queda la CD más alta (22 / 2 = 11).
    await damage(w, 'master', { combatantId: lyra, amount: 12 });
    expect((await byName(w, 'Lyra')).pending).toEqual([
      { kind: 'concentration', dc: 10, spell: 'Bendición' },
    ]);
    await damage(w, 'master', { combatantId: lyra, amount: 2 });
    // Salvación de CON de Lyra: +2 (CON 14) +3 (competencia) = +5. d20 4 -> 9 < 10: falla.
    const r = await w.ana.as.mutation(api.combat.resolvePending, {
      combatantId: lyra,
      kind: 'concentration',
      source: 'physical',
      physical: [4],
    });
    expect(r).toMatchObject({ total: 9, dc: 10, success: false });
    expect((await byName(w, 'Lyra')).concentration).toBeUndefined();
    expect((await byName(w, 'Lyra')).pending).toBeUndefined();
    expect(await publicTexts(w)).toContain('Lyra pierde la concentración en Bendición.');
    const dependent = (await conditionsOf(w, goblin))[0]!;
    expect(dependent.orphaned).toBe(true);
    // El Master decide: lo quita.
    await w.master.as.mutation(api.combat.removeCondition, { conditionId: dependent._id });
    expect(await conditionsOf(w, goblin)).toHaveLength(0);
  });

  test('con 30+ de daño la CD llega a 15; superarla la mantiene; el tope es 30', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    await w.master.as.mutation(api.combat.setHp, { combatantId: lyra, hp: 30, hpMax: 999 });
    await patchCombatant(w, lyra, { hp: 999, hpMax: 999, concentration: 'Bendición' });
    await damage(w, 'master', { combatantId: lyra, amount: 31 });
    expect((await byName(w, 'Lyra')).pending).toEqual([
      { kind: 'concentration', dc: 15, spell: 'Bendición' },
    ]);
    const ok = await w.ana.as.mutation(api.combat.resolvePending, {
      combatantId: lyra,
      kind: 'concentration',
      source: 'physical',
      physical: [10],
    });
    expect(ok).toMatchObject({ total: 15, success: true });
    expect((await byName(w, 'Lyra')).concentration).toBe('Bendición');
    await damage(w, 'master', { combatantId: lyra, amount: 100 });
    expect((await byName(w, 'Lyra')).pending).toEqual([
      { kind: 'concentration', dc: 30, spell: 'Bendición' },
    ]);
  });

  test('caer a 0 PV o recibir un estado incapacitante termina la concentración sin tirada', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const thorin = await idOf(w, 'Thorin');
    await patchCombatant(w, lyra, { concentration: 'Bendición' });
    await patchCombatant(w, thorin, { concentration: 'Escudo de fe' });
    await damage(w, 'master', { combatantId: lyra, amount: 30 });
    expect(await byName(w, 'Lyra')).toMatchObject({ hp: 0 });
    expect((await byName(w, 'Lyra')).concentration).toBeUndefined();
    expect((await byName(w, 'Lyra')).pending).toBeUndefined();
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: thorin,
      conditionKey: 'stunned',
    });
    expect((await byName(w, 'Thorin')).concentration).toBeUndefined();
    expect(await publicTexts(w)).toContain(
      'Thorin queda con el estado Aturdido. Pierde la concentración en Escudo de fe.',
    );
  });
});

describe('tiradas (§4.7, §6.1, §10.4)', () => {
  const roll = (w: CombatWorld, as: 'master' | 'ana' | 'bruno', args: object) =>
    w[as].as.mutation(api.combat.roll, { encounterId: w.encounterId, ...args } as never);

  test('ataque con la app, ventaja y desventaja; el servidor genera los dados', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    fixRng([3, 19]);
    const adv = await roll(w, 'ana', {
      combatantId: lyra,
      kind: 'attack',
      bonus: 5,
      mode: 'advantage',
    });
    expect(adv).toMatchObject({
      rolls: [3, 19],
      kept: 19,
      total: 24,
      critical: false,
      fumble: false,
    });
    fixRng([3, 19]);
    const dis = await roll(w, 'ana', {
      combatantId: lyra,
      kind: 'attack',
      bonus: 5,
      mode: 'disadvantage',
    });
    expect(dis).toMatchObject({ kept: 3, total: 8 });
    fixRng([20]);
    expect(await roll(w, 'ana', { combatantId: lyra, kind: 'attack', bonus: 5 })).toMatchObject({
      critical: true,
      fumble: false,
    });
    fixRng([1]);
    expect(await roll(w, 'ana', { combatantId: lyra, kind: 'attack', bonus: 5 })).toMatchObject({
      critical: false,
      fumble: true,
    });
    expect(await publicTexts(w)).toContain('Lyra: ataque, 24 (dado de la app).');
    expect(await publicTexts(w)).toContain('Lyra: ataque, 6 (dado de la app). Pifia.');
    expect((await privateTexts(w)).join('\n')).toContain('Pifia: falla automáticamente.');
  });

  test('dado físico: se valida el rango y se registra el origen', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const attack = (physical: number[], mode?: 'advantage') =>
      roll(w, 'ana', {
        combatantId: lyra,
        kind: 'attack',
        bonus: 4,
        source: 'physical',
        physical,
        mode,
      });
    await expect(attack([0])).rejects.toThrow(/entre 1 y 20/);
    await expect(attack([21])).rejects.toThrow(/entre 1 y 20/);
    await expect(attack([7], 'advantage')).rejects.toThrow(/dos d20/);
    const r = await attack([20]);
    expect(r).toMatchObject({
      kept: 20,
      total: 24,
      critical: true,
      hint: 'Tira el doble de dados.',
    });
    expect(await attack([6, 13], 'advantage')).toMatchObject({ kept: 13, total: 17 });
    expect(await publicTexts(w)).toContain('Lyra: ataque, 24 (dado físico). ¡Crítico!');

    const dmg = (physicalDice: number, critical = false) =>
      roll(w, 'ana', {
        combatantId: lyra,
        kind: 'damage',
        formula: '2d6+3',
        source: 'physical',
        physicalDice,
        critical,
      });
    await expect(dmg(1)).rejects.toThrow(/entre 2 y 12/);
    await expect(dmg(13)).rejects.toThrow(/entre 2 y 12/);
    expect(await dmg(9)).toMatchObject({ total: 12, critical: false });
    // Con crítico, los dados se duplican (4d6): hasta 24.
    expect(await dmg(20, true)).toMatchObject({
      total: 23,
      formula: '4d6+3',
      hint: 'Tira el doble de dados.',
    });
    await expect(dmg(25, true)).rejects.toThrow(/entre 4 y 24/);
  });

  test('daño con la app: el crítico duplica los dados y no el modificador', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    fixRng([4, 6]);
    const r = await roll(w, 'ana', {
      combatantId: lyra,
      kind: 'damage',
      formula: '1d8+3',
      critical: true,
      damageType: 'cortante',
    });
    expect(r).toMatchObject({ total: 13, diceTotal: 10, formula: '2d8+3', critical: true });
    await expect(
      roll(w, 'ana', { combatantId: lyra, kind: 'damage', formula: 'mucho' }),
    ).rejects.toThrow(/fórmula/);
  });

  test('salvaciones y pruebas contra una CD', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const r = await roll(w, 'ana', {
      combatantId: lyra,
      kind: 'save',
      bonus: 3,
      dc: 14,
      source: 'physical',
      physical: [11],
    });
    expect(r).toMatchObject({ total: 14, success: true });
    expect(
      await roll(w, 'ana', {
        combatantId: lyra,
        kind: 'check',
        bonus: -2,
        dc: 14,
        source: 'physical',
        physical: [11],
      }),
    ).toMatchObject({
      success: false,
    });
    await expect(roll(w, 'ana', { combatantId: lyra, kind: 'check', bonus: 100 })).rejects.toThrow(
      /modificador/,
    );
  });

  test('permisos: solo con su PJ; las tiradas de monstruos son privadas', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const goblin = await idOf(w, 'Guerrero goblin A');
    await expect(roll(w, 'bruno', { combatantId: lyra, kind: 'check' })).rejects.toThrow(
      /tu personaje/,
    );
    await expect(roll(w, 'ana', { combatantId: goblin, kind: 'check' })).rejects.toThrow(
      /tu personaje/,
    );
    await expect(
      w.outsider.as.mutation(api.combat.roll, {
        encounterId: w.encounterId,
        combatantId: lyra,
        kind: 'check',
      }),
    ).rejects.toThrow();
    fixRng([12]);
    await roll(w, 'master', { combatantId: goblin, kind: 'attack', bonus: 4, label: 'Cimitarra' });
    expect((await publicTexts(w)).join('\n')).not.toContain('Cimitarra');
    expect((await privateTexts(w)).join('\n')).toContain(
      'Guerrero goblin A: ataque con Cimitarra, 16',
    );
  });
});

describe('ajustes manuales del Master (§6.10)', () => {
  test('fijar PV, PV máximos, salvaciones contra muerte y estable', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const goblin = await idOf(w, 'Guerrero goblin A');
    await w.master.as.mutation(api.combat.setHp, { combatantId: lyra, hp: 0 });
    expect(await byName(w, 'Lyra')).toMatchObject({ hp: 0 });
    expect((await conditionsOf(w, lyra)).map((c) => c.conditionKey)).toEqual(['unconscious']);
    await w.master.as.mutation(api.combat.setDeathSaves, {
      combatantId: lyra,
      successes: 2,
      failures: 1,
    });
    expect((await byName(w, 'Lyra')).deathSaves).toEqual({ successes: 2, failures: 1 });
    await w.master.as.mutation(api.combat.setDeathSaves, { combatantId: lyra, stable: true });
    expect((await byName(w, 'Lyra')).stable).toBe(true);
    await w.master.as.mutation(api.combat.setHp, { combatantId: lyra, hp: 12, hpTemp: 3 });
    expect(await byName(w, 'Lyra')).toMatchObject({
      hp: 12,
      hpTemp: 3,
      deathSaves: { successes: 0, failures: 0 },
    });
    expect(await conditionsOf(w, lyra)).toHaveLength(0);
    // Los monstruos: a 0 quedan derrotados; sin texto público con PV.
    await w.master.as.mutation(api.combat.setHp, { combatantId: goblin, hp: 0 });
    expect(await byName(w, 'Guerrero goblin A')).toMatchObject({ defeated: true });
    expect((await publicTexts(w)).join('\n')).not.toContain('Guerrero goblin A fijó');
    await expect(
      w.master.as.mutation(api.combat.setDeathSaves, { combatantId: goblin, failures: 1 }),
    ).rejects.toThrow(/personajes/);
    await expect(
      w.master.as.mutation(api.combat.setDeathSaves, { combatantId: lyra, failures: 4 }),
    ).rejects.toThrow(/0 a 3/);
    await expect(
      w.master.as.mutation(api.combat.setHp, { combatantId: lyra, hp: -1 }),
    ).rejects.toThrow(/entero/);
    await expect(
      w.ana.as.mutation(api.combat.setDeathSaves, { combatantId: lyra, failures: 0 }),
    ).rejects.toThrow(/Master/);
  });

  test('retirar a quien tiene el turno pasa el turno; volver lo reincorpora', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    const r = await w.master.as.mutation(api.combat.retireCombatant, {
      combatantId: lyra,
      retired: true,
    });
    expect(r.changed).toBe(true);
    const mv = await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId });
    expect(mv.encounter.currentCombatantId).toBe(await idOf(w, 'Thorin'));
    expect(await publicTexts(w)).toContain('Lyra abandona el combate. Turno de Thorin.');
    expect(
      await w.master.as.mutation(api.combat.retireCombatant, { combatantId: lyra, retired: true }),
    ).toEqual({ changed: false });
    await w.master.as.mutation(api.combat.retireCombatant, { combatantId: lyra, retired: false });
    await passUntil(w, 'Ogro A');
    await pass(w);
    expect(
      (await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId })).encounter
        .currentCombatantId,
    ).toBe(lyra);
  });

  test('ocultar, revelar y revelar la CA escriben su evento ("Aparece Ogro A")', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const ogre = await idOf(w, 'Ogro A');
    const goblin = await idOf(w, 'Guerrero goblin A');
    await w.master.as.mutation(api.combat.setHidden, { combatantId: ogre, hidden: false });
    expect(await publicTexts(w)).toContain('Aparece Ogro A.');
    const view = await w.ana.as.query(api.combat.playerView, { encounterId: w.encounterId });
    const shown = view?.combatants.find((c) => c.name === 'Ogro A');
    expect(shown).toMatchObject({ hpStatus: 'ileso', hpBarPct: 100 });
    expect(shown).not.toHaveProperty('hp');
    expect(shown).not.toHaveProperty('ac');
    await w.master.as.mutation(api.combat.setAcRevealed, { combatantId: ogre, revealed: true });
    const view2 = await w.ana.as.query(api.combat.playerView, { encounterId: w.encounterId });
    expect(view2?.combatants.find((c) => c.name === 'Ogro A')).toMatchObject({ ac: 11 });
    await w.master.as.mutation(api.combat.setHidden, { combatantId: ogre, hidden: true });
    expect((await publicTexts(w)).join('\n')).not.toContain('Ogro');
    await expect(
      w.master.as.mutation(api.combat.setHidden, {
        combatantId: await idOf(w, 'Lyra'),
        hidden: true,
      }),
    ).rejects.toThrow(/monstruos/);
    await expect(
      w.ana.as.mutation(api.combat.setHidden, { combatantId: goblin, hidden: true }),
    ).rejects.toThrow(/Master/);
    await expect(
      w.ana.as.mutation(api.combat.setAcRevealed, { combatantId: goblin, revealed: true }),
    ).rejects.toThrow(/Master/);
    // La API de preparación sigue funcionando con el combate activo (misma acción).
    await w.master.as.mutation(api.encounters.setHidden, { combatantId: ogre, hidden: false });
    expect(await publicTexts(w)).toContain('Aparece Ogro A.');
  });

  test('añadir a mitad de combate: respeta el límite y no repite personajes', async () => {
    const w = await combatWorld();
    await startRounds(w);
    await expect(
      w.master.as.mutation(api.combat.addCombatant, {
        encounterId: w.encounterId,
        kind: 'pc',
        characterId: w.lyraId,
      }),
    ).rejects.toThrow(/ya está en el combate/);
    await expect(
      w.ana.as.mutation(api.combat.addCombatant, {
        encounterId: w.encounterId,
        kind: 'monster',
        name: 'Rata',
        hp: 1,
        ac: 10,
      }),
    ).rejects.toThrow(/Master/);
    for (let i = 0; i < 18; i++) {
      await w.master.as.mutation(api.combat.addCombatant, {
        encounterId: w.encounterId,
        kind: 'monster',
        name: `Rata ${i}`,
        hp: 1,
        ac: 10,
        initiative: 5,
      });
    }
    await expect(
      w.master.as.mutation(api.combat.addCombatant, {
        encounterId: w.encounterId,
        kind: 'monster',
        name: 'Una más',
        hp: 1,
        ac: 10,
      }),
    ).rejects.toThrow(/máximo de 25/);
  });

  test('fuera de combate activo nada de esto funciona', async () => {
    const w = await combatWorld();
    await expect(
      w.master.as.mutation(api.combat.setHp, { combatantId: await idOf(w, 'Ogro A'), hp: 1 }),
    ).rejects.toThrow(/no está en curso/);
    await startRounds(w);
    await w.master.as.mutation(api.combat.endCombat, { encounterId: w.encounterId });
    await expect(
      w.master.as.mutation(api.combat.nextTurn, {
        encounterId: w.encounterId,
        expectedCombatantId: await idOf(w, 'Lyra'),
      }),
    ).rejects.toThrow(/no está en curso/);
    await expect(
      damage(w, 'ana', { combatantId: await idOf(w, 'Thorin'), amount: 1 }),
    ).rejects.toThrow(/no está en curso/);
  });
});

describe('terminar el combate (§4.6, §6.10)', () => {
  test('quita estados con duración, limpia lo pendiente y el personaje guarda sus PV', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const lyra = await idOf(w, 'Lyra');
    await damage(w, 'master', { combatantId: lyra, amount: 11 });
    await w.master.as.mutation(api.combat.setTempHp, { combatantId: lyra, amount: 4 });
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: lyra,
      conditionKey: 'poisoned',
      duration: { kind: 'rounds', n: 5 },
    });
    await w.master.as.mutation(api.combat.addCondition, {
      combatantId: lyra,
      conditionKey: 'exhaustion',
      level: 1,
    });
    await w.ana.as.mutation(api.combat.castSpell, {
      combatantId: lyra,
      spellId: await addSpell(w, 'Armadura de mago', 1),
    });
    await w.master.as.mutation(api.combat.endCombat, { encounterId: w.encounterId });
    const ch = (await w.t.run((ctx) => ctx.db.get('characters', w.lyraId)))!;
    expect(ch).toMatchObject({ hp: 19, hpTemp: 4 });
    expect(ch.slots['1']).toEqual({ total: 2, used: 1 });
    expect((await conditionsOf(w, lyra)).map((c) => c.conditionKey)).toEqual(['exhaustion']);
    const mv = await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId });
    expect(mv.encounter.status).toBe('ended');
    expect(mv.encounter.currentCombatantId).toBeUndefined();
    expect(await publicTexts(w)).toContain('Termina el combate.');
    await expect(
      w.ana.as.mutation(api.combat.endCombat, { encounterId: w.encounterId }),
    ).rejects.toThrow(/Master/);
  });
});
