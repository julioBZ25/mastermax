import { api } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { setTestRng } from './lib/combat/rng';
import { facesRng } from './rules/random';
import { makeCharacter, nameUsers, seedSrdMonsters, setupTest, srdMonsterId } from './test.setup';

/**
 * Mundo de pruebas del combate (T08): Master, Ana (Lyra) y Bruno (Thorin) en una sesión
 * abierta, y el encuentro de T07: 4 guerreros goblin + Ogro A oculto.
 */
export async function combatWorld() {
  const w = setupTest();
  await seedSrdMonsters(w.t);
  const master = await w.makeUser('Master');
  const ana = await w.makeUser('Ana');
  const bruno = await w.makeUser('Bruno');
  const outsider = await w.makeUser('Intruso');
  await nameUsers(master, ana, bruno);
  const campaignId = await master.as.mutation(api.campaigns.create, { name: 'La Mina Perdida' });
  await master.as.mutation(api.campaigns.addPlayer, { campaignId, userId: ana.userId });
  await master.as.mutation(api.campaigns.addPlayer, { campaignId, userId: bruno.userId });

  const lyraId = await makeCharacter(ana, 'Lyra');
  const thorinId = await makeCharacter(bruno, 'Thorin');
  await w.t.run(async (ctx) => {
    await ctx.db.patch('characters', lyraId, {
      initMod: 2,
      level: 5,
      abilities: { str: 8, dex: 14, con: 14, int: 10, wis: 12, cha: 16 },
      saveProfs: ['con', 'cha'],
      slots: { '1': { total: 2, used: 0 }, '2': { total: 1, used: 0 } },
    });
    await ctx.db.patch('characters', thorinId, { initMod: 1 });
  });
  for (const [u, characterId] of [
    [ana, lyraId],
    [bruno, thorinId],
  ] as const) {
    await u.as.mutation(api.campaigns.linkCharacter, { campaignId, characterId });
  }
  const sessionId = await master.as.mutation(api.sessions.open, { campaignId });
  const code = (await master.as.query(api.sessions.get, { sessionId: sessionId }))!.code!;
  await ana.as.mutation(api.sessions.join, { code, characterId: lyraId });
  await bruno.as.mutation(api.sessions.join, { code, characterId: thorinId });

  const encounterId = await master.as.mutation(api.encounters.create, {
    campaignId,
    name: 'Emboscada en la mina',
  });
  const goblinSrd = await srdMonsterId(w.t, 'goblin-warrior');
  const ogreSrd = await srdMonsterId(w.t, 'ogre');
  await master.as.mutation(api.encounters.addMonsters, {
    encounterId,
    monsterId: goblinSrd,
    quantity: 4,
  });
  await master.as.mutation(api.encounters.addMonsters, {
    encounterId,
    monsterId: ogreSrd,
    quantity: 1,
    hidden: true,
  });
  return {
    ...w,
    master,
    ana,
    bruno,
    outsider,
    campaignId,
    lyraId,
    thorinId,
    sessionId,
    encounterId,
  };
}
export type CombatWorld = Awaited<ReturnType<typeof combatWorld>>;

/** Generador de relleno: una tirada media (d20 = 10) para todo lo que el test no fija. */
export const fillerRng = (max: number) => Math.min(9, max - 1);

export function fixRng(faces?: number[]) {
  setTestRng(faces === undefined ? fillerRng : facesRng(faces));
}

export async function combatants(w: CombatWorld, encounterId = w.encounterId) {
  const mv = await w.master.as.query(api.combat.masterView, { encounterId });
  return mv.combatants;
}

/** Combatiente por nombre (vista del Master). */
export async function byName(w: CombatWorld, name: string, encounterId = w.encounterId) {
  const c = (await combatants(w, encounterId)).find((x) => x.name === name);
  if (c === undefined) throw new Error(`no hay combatiente "${name}"`);
  return c;
}

export const idOf = async (w: CombatWorld, name: string) => (await byName(w, name))._id;

/** Inicia el combate: monstruos con d20 = 10, Lyra 19 de iniciativa, Thorin 16. Ronda 0. */
export async function start(w: CombatWorld) {
  fixRng();
  await w.master.as.mutation(api.combat.startCombat, { encounterId: w.encounterId });
  await w.ana.as.mutation(api.combat.rollInitiative, {
    combatantId: await idOf(w, 'Lyra'),
    source: 'physical',
    physical: [17],
  });
  await w.bruno.as.mutation(api.combat.rollInitiative, {
    combatantId: await idOf(w, 'Thorin'),
    source: 'physical',
    physical: [15],
  });
}

/** Inicia y empieza las rondas. Orden esperado: Lyra 19, Thorin 12, goblins (10 + mod.), Ogro A. */
export async function startRounds(w: CombatWorld) {
  await start(w);
  await w.master.as.mutation(api.combat.beginRounds, { encounterId: w.encounterId });
}

/** Foto del estado de la partida (sin la versión), para comprobar que Deshacer lo deja idéntico. */
export async function snapshot(w: CombatWorld) {
  return await w.t.run(async (ctx) => ({
    combatants: await ctx.db.query('combatants').collect(),
    conditions: await ctx.db.query('combatantConditions').collect(),
    characters: await ctx.db.query('characters').collect(),
    encounter: { ...(await ctx.db.get('encounters', w.encounterId))!, version: 0 },
  }));
}

export async function conditionsOf(w: CombatWorld, combatantId: Id<'combatants'>) {
  return await w.t.run(async (ctx) =>
    (
      await ctx.db
        .query('combatantConditions')
        .withIndex('by_combatant', (q) => q.eq('combatantId', combatantId))
        .collect()
    ).filter((c) => c.removed !== true),
  );
}

export async function patchCombatant(
  w: CombatWorld,
  id: Id<'combatants'>,
  patch: Partial<Doc<'combatants'>>,
) {
  await w.t.run((ctx) => ctx.db.patch('combatants', id, patch));
}

/** Pasa el turno del combatiente actual (como Master). */
export async function pass(w: CombatWorld) {
  const mv = await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId });
  return await w.master.as.mutation(api.combat.nextTurn, {
    encounterId: w.encounterId,
    expectedCombatantId: mv.encounter.currentCombatantId!,
  });
}

/** Pasa turnos hasta que le toque a `name`. */
export async function passUntil(w: CombatWorld, name: string) {
  const target = await idOf(w, name);
  for (let i = 0; i < 40; i++) {
    const mv = await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId });
    if (mv.encounter.currentCombatantId === target) return;
    await pass(w);
  }
  throw new Error(`no llegó el turno de ${name}`);
}

export const publicTexts = async (w: CombatWorld, u: CombatWorld['ana'] = w.ana) =>
  (await u.as.query(api.combat.playerLog, { encounterId: w.encounterId })).map((e) => e.text);
export const privateTexts = async (w: CombatWorld) =>
  (await w.master.as.query(api.combat.masterLog, { encounterId: w.encounterId })).map(
    (e) => e.text,
  );
