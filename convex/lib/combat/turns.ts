import { v, type ObjectType } from 'convex/values';
import type { Doc, Id } from '../../_generated/dataModel';
import type { MutationCtx } from '../../_generated/server';
import { conditionName, endOfTurnEffects, startOfTurnEffects } from '../../rules/conditions';
import { nextInOrder } from '../../rules/turns';
import { MSG, fail } from '../access';
import {
  allActiveConditions,
  combatantsOf,
  loadActor,
  ownsCombatant,
  requireActive,
} from './access';
import {
  hasPending,
  orderOf,
  pendingWith,
  pendingWithout,
  removeCondition,
  toCondEntry,
  turnEntries,
  type Combatant,
} from './state';
import { CombatTx } from './tx';

export type TurnLog = { publicParts: string[]; privateParts: string[] };

/**
 * Inicio del turno de `c` (§6.10): quita los "hasta el inicio del próximo turno de c" y, si es
 * un PJ con 0 PV, ni estable ni muerto, deja pendiente su salvación contra muerte.
 */
export async function startTurn(
  tx: CombatTx,
  all: readonly Combatant[],
  c: Combatant,
  log: TurnLog,
): Promise<void> {
  const conds = await allActiveConditions(tx.ctx, all);
  const { remove } = startOfTurnEffects(conds.map(toCondEntry), c._id);
  for (const id of remove) {
    const cond = conds.find((x) => x._id === id)!;
    await removeCondition(tx, cond);
    describeExpiry(all, cond, log);
  }
  const fresh = (await tx.ctx.db.get('combatants', c._id))!;
  if (
    fresh.kind === 'pc' &&
    fresh.hp === 0 &&
    fresh.stable !== true &&
    fresh.dead !== true &&
    !hasPending(fresh, 'death')
  ) {
    await tx.patch('combatants', c._id, {
      pending: pendingWith(fresh.pending, { kind: 'death' }),
    });
    log.publicParts.push(
      fresh.hidden ? '' : `${fresh.name} debe tirar una salvación contra muerte.`,
    );
    log.privateParts.push(`${fresh.name} debe tirar una salvación contra muerte.`);
  }
}

function describeExpiry(all: readonly Combatant[], cond: Doc<'combatantConditions'>, log: TurnLog) {
  const owner = all.find((x) => x._id === cond.combatantId);
  if (owner === undefined) return;
  const text = `Termina el estado ${conditionName(cond.conditionKey, cond.custom)} de ${owner.name}.`;
  log.privateParts.push(text);
  if (!owner.hidden) log.publicParts.push(text);
}

/**
 * Fin del turno de `c`: resta rondas, quita lo que vence, pide las salvaciones de los estados
 * "hasta que pase una salvación" y descarta una salvación contra muerte que no se tiró.
 */
async function endTurn(
  tx: CombatTx,
  all: readonly Combatant[],
  c: Combatant,
  log: TurnLog,
): Promise<void> {
  const conds = await allActiveConditions(tx.ctx, all);
  const effects = endOfTurnEffects(conds.map(toCondEntry), c._id);
  for (const id of effects.remove) {
    const cond = conds.find((x) => x._id === id)!;
    await removeCondition(tx, cond);
    describeExpiry(all, cond, log);
  }
  for (const t of effects.tick) {
    await tx.patch('combatantConditions', t.id as Id<'combatantConditions'>, {
      duration: { kind: 'rounds', n: t.n },
    });
  }
  let pending = pendingWithout(c.pending, (p) => p.kind === 'death');
  for (const id of effects.saves) {
    const cond = conds.find((x) => x._id === id)!;
    if (cond.duration.kind !== 'untilSave') continue;
    pending = pendingWith(pending, {
      kind: 'condition',
      conditionId: cond._id,
      ability: cond.duration.ability,
      dc: cond.duration.dc,
    });
    const text = `${c.name} debe tirar la salvación para quitarse ${conditionName(cond.conditionKey, cond.custom)} (CD ${cond.duration.dc}).`;
    log.privateParts.push(text);
    if (!c.hidden) log.publicParts.push(text);
  }
  await tx.patch('combatants', c._id, { pending });
}

/**
 * Pasa el turno: termina el del actual (si `endCurrent`), busca al siguiente activo (saltando
 * derrotados, muertos y retirados), cambia la ronda si da la vuelta y empieza su turno.
 */
export async function passTurn(
  tx: CombatTx,
  all: Combatant[],
  currentId: Id<'combatants'> | undefined,
  endCurrent: boolean,
  log: TurnLog,
): Promise<{ next: Combatant; wrapped: boolean }> {
  const current = currentId === undefined ? undefined : all.find((c) => c._id === currentId);
  if (endCurrent && current !== undefined) await endTurn(tx, all, current, log);
  const fresh = await combatantsOf(tx.ctx, tx.encounter._id);
  const order = orderOf(fresh);
  const found = nextInOrder(turnEntries(order), currentId);
  if (found === null) return fail('No queda nadie con turno.');
  const next = order.find((c) => c._id === found.id)!;
  const round = found.wrapped ? tx.encounter.round + 1 : tx.encounter.round;
  await tx.patch('encounters', tx.encounter._id, { round, currentCombatantId: next._id });
  await startTurn(tx, fresh, next, log);
  return { next, wrapped: found.wrapped };
}

export function turnTexts(next: Combatant, round: number, wrapped: boolean, log: TurnLog) {
  const head = (name: string) => `${wrapped ? `Ronda ${round}. ` : ''}Turno de ${name}.`;
  return {
    publicText: [
      head(next.hidden ? 'los enemigos' : next.name),
      ...log.publicParts.filter((p) => p !== ''),
    ].join(' '),
    privateText: [
      head(next.hidden ? `${next.name} (oculto)` : next.name),
      ...log.privateParts,
    ].join(' '),
  };
}

export const nextTurnArgs = {
  encounterId: v.id('encounters'),
  // El combatiente que el cliente cree que está en turno (§10.3): evita el doble toque.
  expectedCombatantId: v.id('combatants'),
};

export async function nextTurnAction(ctx: MutationCtx, args: ObjectType<typeof nextTurnArgs>) {
  const actor = await loadActor(ctx, args.encounterId);
  requireActive(actor);
  if (actor.encounter.round < 1) return fail('Aún no ha empezado la primera ronda.');
  const expected = await ctx.db.get('combatants', args.expectedCombatantId);
  if (expected === null || expected.encounterId !== args.encounterId) {
    return fail(MSG.combatantNotFound);
  }
  if (!actor.isMaster) {
    if (!(await ownsCombatant(ctx, expected, actor.userId))) {
      return fail('Solo puedes pasar el turno de tu personaje.');
    }
  }
  const currentId = actor.encounter.currentCombatantId;
  if (currentId !== expected._id) {
    const current = currentId === undefined ? null : await ctx.db.get('combatants', currentId);
    const visible = current !== null && (actor.isMaster || !current.hidden);
    return { changed: false as const, currentCombatantId: visible ? current._id : null };
  }
  if (!actor.isMaster && hasPending(expected, 'death')) {
    return fail('Antes de pasar el turno debes tirar la salvación contra muerte.');
  }

  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  const all = await combatantsOf(ctx, args.encounterId);
  const log: TurnLog = { publicParts: [], privateParts: [] };
  const { next, wrapped } = await passTurn(tx, all, currentId, true, log);
  const round = tx.encounter.round;
  const texts = turnTexts(next, round, wrapped, log);
  const eventId = await tx.log({
    type: 'next_turn',
    payload: { from: currentId, to: next._id, round },
    ...texts,
  });
  return {
    changed: true as const,
    eventId,
    round,
    currentCombatantId: next.hidden && !actor.isMaster ? null : next._id,
  };
}
