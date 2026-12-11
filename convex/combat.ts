import { v } from 'convex/values';
import type { Doc } from './_generated/dataModel';
import { query, type QueryCtx } from './_generated/server';
import { requireEncounterMaster, requireEncounterMember } from './lib/access';

/**
 * Vistas de combate por rol (ESPECIFICACION §7, §10.3).
 * Las respuestas para jugadores se construyen CAMPO A CAMPO: nunca se devuelve
 * ni se expande (`...doc`) un documento crudo de la base de datos.
 */

const PLAYER_LOG_LIMIT = 200;

type HpBand = 'ileso' | 'herido' | 'ensangrentado' | 'derrotado';

/** Estado cualitativo de un monstruo (§7). Con la barra cuantizada a 4 niveles. */
export function monsterHpBand(hp: number, hpMax: number, defeated: boolean) {
  let band: HpBand;
  if (defeated || hp <= 0) band = 'derrotado';
  else if (hp >= hpMax) band = 'ileso';
  else if (hp * 2 > hpMax) band = 'herido';
  else band = 'ensangrentado';
  const barPct = { ileso: 100, herido: 75, ensangrentado: 25, derrotado: 0 }[band];
  return { band, barPct };
}

function publicToken(token: Doc<'combatants'>['token']) {
  if (token === undefined) return undefined;
  if (token.kind === 'pool') return { kind: 'pool' as const, key: token.key, color: token.color };
  return { kind: 'upload' as const, storageId: token.storageId };
}

async function publicConditions(ctx: QueryCtx, combatant: Doc<'combatants'>) {
  const conditions = await ctx.db
    .query('combatantConditions')
    .withIndex('by_combatant', (q) => q.eq('combatantId', combatant._id))
    .collect();
  return conditions.map((c) => ({
    conditionKey: c.conditionKey,
    custom:
      c.custom === undefined
        ? undefined
        : { name: c.custom.name, description: c.custom.description, color: c.custom.color },
    level: c.level,
    duration: { kind: c.duration.kind, rounds: c.duration.rounds },
  }));
}

/** Vista completa del Master. */
export const masterView = query({
  args: { encounterId: v.id('encounters') },
  handler: async (ctx, { encounterId }) => {
    const { encounter, campaign } = await requireEncounterMaster(ctx, encounterId);
    const combatants = await ctx.db
      .query('combatants')
      .withIndex('by_encounter', (q) => q.eq('encounterId', encounterId))
      .collect();
    const full = await Promise.all(
      combatants.map(async (c) => ({
        ...c,
        conditions: await ctx.db
          .query('combatantConditions')
          .withIndex('by_combatant', (q) => q.eq('combatantId', c._id))
          .collect(),
      })),
    );
    full.sort((a, b) => b.initiative - a.initiative || a._creationTime - b._creationTime);
    return {
      encounter,
      campaign: { _id: campaign._id, name: campaign.name, showMonsterAc: campaign.showMonsterAc },
      combatants: full,
    };
  },
});

/** Vista del jugador: sin ocultos, sin PV exactos de monstruos, CA solo si se permite. */
export const playerView = query({
  args: { encounterId: v.id('encounters') },
  handler: async (ctx, { encounterId }) => {
    const { encounter, campaign, userId } = await requireEncounterMember(ctx, encounterId);
    // Un encuentro en preparación es cosa del Master: para los jugadores "no hay combate" (§7).
    if (encounter.status === 'prepared') return null;
    const all = await ctx.db
      .query('combatants')
      .withIndex('by_encounter', (q) => q.eq('encounterId', encounterId))
      .collect();
    all.sort((a, b) => b.initiative - a.initiative || a._creationTime - b._creationTime);

    const current = all.find((c) => c._id === encounter.currentCombatantId);
    // El turno de un monstruo oculto se muestra como "Turno de los enemigos" (§7).
    const enemyTurn = current !== undefined && current.hidden;

    const combatants = [];
    for (const c of all) {
      if (c.hidden) continue;
      const conditions = await publicConditions(ctx, c);
      if (c.kind === 'pc') {
        const character =
          c.characterId === undefined ? null : await ctx.db.get('characters', c.characterId);
        combatants.push({
          _id: c._id,
          kind: 'pc' as const,
          name: c.name,
          initiative: c.initiative,
          defeated: c.defeated,
          token: publicToken(c.token),
          conditions,
          characterId: c.characterId,
          isMine: character !== null && character.ownerId === userId,
          hp: c.hp,
          hpMax: c.hpMax,
          hpTemp: c.hpTemp,
          ac: c.ac,
          deathSaves: { successes: c.deathSaves.successes, failures: c.deathSaves.failures },
          concentration: c.concentration,
        });
        continue;
      }
      const { band, barPct } = monsterHpBand(c.hp, c.hpMax, c.defeated);
      const base = {
        _id: c._id,
        kind: 'monster' as const,
        name: c.name,
        initiative: c.initiative,
        defeated: c.defeated,
        token: publicToken(c.token),
        conditions,
        hpStatus: band,
        hpBarPct: barPct,
      };
      // La clave `ac` solo existe si el ajuste de campaña o la revelación individual lo permiten.
      combatants.push(campaign.showMonsterAc || c.acRevealed ? { ...base, ac: c.ac } : base);
    }

    return {
      encounter: {
        _id: encounter._id,
        name: encounter.name,
        status: encounter.status,
        round: encounter.round,
        version: encounter.version,
        currentCombatantId: current !== undefined && !current.hidden ? current._id : null,
        enemyTurn,
      },
      combatants,
    };
  },
});

/** Registro público: solo `publicText`, sin eventos de combatientes ocultos. */
export const playerLog = query({
  args: { encounterId: v.id('encounters') },
  handler: async (ctx, { encounterId }) => {
    const { encounter } = await requireEncounterMember(ctx, encounterId);
    if (encounter.status === 'prepared') return [];
    const events = await ctx.db
      .query('events')
      .withIndex('by_encounter', (q) => q.eq('encounterId', encounterId))
      .order('desc')
      .take(PLAYER_LOG_LIMIT);

    const hiddenCache = new Map<string, boolean>();
    const entries: { version: number; text: string; at: number }[] = [];
    for (const e of events) {
      if (e.publicText === undefined || e.undoneBy !== undefined) continue;
      if (e.subjectCombatantId !== undefined) {
        let hidden = hiddenCache.get(e.subjectCombatantId);
        if (hidden === undefined) {
          const subject = await ctx.db.get('combatants', e.subjectCombatantId);
          // Si el combatiente ya no existe, por prudencia no se muestra.
          hidden = subject === null || subject.hidden;
          hiddenCache.set(e.subjectCombatantId, hidden);
        }
        if (hidden) continue;
      }
      entries.push({ version: e.version, text: e.publicText, at: e._creationTime });
    }
    return entries;
  },
});
