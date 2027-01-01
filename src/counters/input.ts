import type { Counter, CounterInput } from '../../convex/rules/counters';

export type CounterDraft = CounterInput;

/** Lo que se manda a guardar: sin los gastados, que solo los lleva el servidor. */
export const toInput = (c: Counter): CounterDraft => ({
  id: c.id,
  name: c.name,
  ...(c.key === undefined ? {} : { key: c.key }),
  total: c.total,
  recharge: c.recharge,
});
