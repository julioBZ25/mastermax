import type { Doc, Id } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import { usedAfter, type Counter } from '../rules/counters';
import { fail } from './access';

/** Lo que comparten gastar dentro y fuera de combate (ESPECIFICACION §6.14). */
export const MSG_COUNTER_COMBAT =
  'Tu personaje está en un combate: gasta o devuelve los usos desde la pestaña «Hoja» del combate.';

export async function inActiveCombat(ctx: QueryCtx, characterId: Id<'characters'>) {
  const rows = await ctx.db
    .query('combatants')
    .withIndex('by_character', (q) => q.eq('characterId', characterId))
    .order('desc')
    .take(200);
  for (const row of rows) {
    const encounter = await ctx.db.get('encounters', row.encounterId);
    if (encounter?.status === 'active') return true;
  }
  return false;
}

/** La lista con ese contador gastado o devuelto. Rechaza lo que no cabe. */
export function spendOrReturn(
  character: Doc<'characters'>,
  counterId: string,
  delta: number,
): { counters: Counter[]; counter: Counter } {
  const old = character.counters?.find((c) => c.id === counterId);
  if (old === undefined) return fail('Ese contador ya no existe.');
  const used = usedAfter(old, delta);
  if (used === null) {
    return fail(
      delta > 0 ? 'No quedan tantos usos.' : 'No puedes devolver más usos de los gastados.',
    );
  }
  const counter = { ...old, used };
  return { counter, counters: character.counters!.map((c) => (c.id === counterId ? counter : c)) };
}
