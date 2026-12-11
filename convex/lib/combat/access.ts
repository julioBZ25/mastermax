import type { Doc, Id } from '../../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../../_generated/server';
import { MSG, fail, requireEncounterMember } from '../access';

/** Quién actúa y sobre qué encuentro (ESPECIFICACION §2, §6.10). */
export type Actor = {
  userId: Id<'users'>;
  isMaster: boolean;
  encounter: Doc<'encounters'>;
  campaign: Doc<'campaigns'>;
};

export const MSG_NOT_ACTIVE = 'El combate no está en curso.';
export const MSG_MASTER_ONLY = 'Solo el Master puede hacer esto.';

/** Miembro de la campaña del encuentro. Un encuentro en preparación solo lo ve el Master. */
export async function loadActor(ctx: MutationCtx, encounterId: Id<'encounters'>): Promise<Actor> {
  const { userId, encounter, campaign, membership } = await requireEncounterMember(
    ctx,
    encounterId,
  );
  const isMaster = membership.role === 'master';
  if (!isMaster && encounter.status === 'prepared') return fail(MSG.encounterNotFound);
  return { userId, isMaster, encounter, campaign };
}

export const requireMasterActor = (actor: Actor) =>
  actor.isMaster ? undefined : fail(MSG_MASTER_ONLY);

export function requireActive(actor: Actor): void {
  if (actor.encounter.status !== 'active') fail(MSG_NOT_ACTIVE);
}

/**
 * El combatiente, dentro del encuentro. Para un jugador, un monstruo oculto "no existe"
 * (nunca se confirma que está).
 */
export async function loadCombatant(
  ctx: MutationCtx | QueryCtx,
  actor: Actor,
  combatantId: Id<'combatants'>,
): Promise<Doc<'combatants'>> {
  const c = await ctx.db.get('combatants', combatantId);
  if (c === null || c.encounterId !== actor.encounter._id) return fail(MSG.combatantNotFound);
  if (!actor.isMaster && c.hidden) return fail(MSG.combatantNotFound);
  return c;
}

/** ¿Es el PJ de este usuario? */
export async function ownsCombatant(
  ctx: MutationCtx | QueryCtx,
  combatant: Doc<'combatants'>,
  userId: Id<'users'>,
): Promise<boolean> {
  if (combatant.kind !== 'pc' || combatant.characterId === undefined) return false;
  const character = await ctx.db.get('characters', combatant.characterId);
  return character !== null && character.ownerId === userId;
}

/** El Master, o el dueño del PJ. Si no, rechaza. */
export async function requireMasterOrOwner(
  ctx: MutationCtx,
  actor: Actor,
  combatant: Doc<'combatants'>,
): Promise<void> {
  if (actor.isMaster) return;
  if (!(await ownsCombatant(ctx, combatant, actor.userId))) {
    fail('Solo puedes actuar con tu personaje.');
  }
}

export async function combatantsOf(
  ctx: MutationCtx | QueryCtx,
  encounterId: Id<'encounters'>,
): Promise<Doc<'combatants'>[]> {
  return await ctx.db
    .query('combatants')
    .withIndex('by_encounter', (q) => q.eq('encounterId', encounterId))
    .take(100);
}

/** Estados activos (no quitados) de un combatiente. */
export async function activeConditions(
  ctx: MutationCtx | QueryCtx,
  combatantId: Id<'combatants'>,
): Promise<Doc<'combatantConditions'>[]> {
  const all = await ctx.db
    .query('combatantConditions')
    .withIndex('by_combatant', (q) => q.eq('combatantId', combatantId))
    .collect();
  return all.filter((c) => c.removed !== true);
}

/** Estados activos de todos los combatientes dados. */
export async function allActiveConditions(
  ctx: MutationCtx | QueryCtx,
  combatants: readonly Doc<'combatants'>[],
): Promise<Doc<'combatantConditions'>[]> {
  const out: Doc<'combatantConditions'>[] = [];
  for (const c of combatants) out.push(...(await activeConditions(ctx, c._id)));
  return out;
}

/** El último evento que se puede deshacer: ni deshecho ni un "deshacer" (§6.9). */
export async function lastUndoable(
  ctx: MutationCtx | QueryCtx,
  encounterId: Id<'encounters'>,
): Promise<Doc<'events'> | null> {
  const events = ctx.db
    .query('events')
    .withIndex('by_encounter', (q) => q.eq('encounterId', encounterId))
    .order('desc');
  let seen = 0;
  for await (const e of events) {
    if (++seen > 500) break;
    if (e.type !== 'undo' && e.undoneBy === undefined) return e;
  }
  return null;
}
