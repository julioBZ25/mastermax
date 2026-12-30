import { useState } from 'react';
import { includesIncapacitated } from '../../convex/rules/conditions';

/** Estado de la reacción de quien actúa (§6.11). */
export type ReactionState = { used: boolean; unable: boolean };

export function reactionStateOf(c: {
  reactionUsed?: boolean;
  hp?: number;
  conditions: readonly { conditionKey: string }[];
}): ReactionState {
  return {
    used: c.reactionUsed === true,
    unable: c.hp === 0 || c.conditions.some((x) => includesIncapacitated(x.conditionKey)),
  };
}

/**
 * La casilla "Usar reacción": marcada por defecto si puede reaccionar. Lo que la persona elige
 * se conserva aunque el estado cambie con el diálogo abierto. `send` es lo que va al servidor.
 */
export function useReactionChoice(state: ReactionState | undefined) {
  const [choice, setChoice] = useState<boolean | null>(null);
  const checked = choice ?? state?.unable !== true;
  const send = state !== undefined && !state.used && checked ? true : undefined;
  return { checked, setChecked: setChoice, send };
}
