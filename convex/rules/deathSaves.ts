/**
 * Salvaciones contra muerte (ESPECIFICACION §6.6). Reglas puras.
 */
export type DeathSaves = { successes: number; failures: number };

export const DEATH_SAVE_LIMIT = 3;
export const NO_DEATH_SAVES: DeathSaves = { successes: 0, failures: 0 };

export type DeathSaveOutcome = 'success' | 'failure' | 'criticalFailure' | 'revive';

export type DeathSaveResult = {
  outcome: DeathSaveOutcome;
  saves: DeathSaves;
  /** 3 éxitos: estable con 0 PV. */
  stable: boolean;
  /** 3 fallos. El Master puede revertirlo. */
  dead: boolean;
  /** 20 natural: recupera 1 PV y queda consciente. */
  revived: boolean;
};

/** Resuelve un d20 de salvación contra muerte (sin modificador). */
export function resolveDeathSave(saves: DeathSaves, d20: number): DeathSaveResult {
  if (d20 === 20) {
    return {
      outcome: 'revive',
      saves: { ...NO_DEATH_SAVES },
      stable: false,
      dead: false,
      revived: true,
    };
  }
  let { successes, failures } = saves;
  let outcome: DeathSaveOutcome;
  if (d20 === 1) {
    failures += 2;
    outcome = 'criticalFailure';
  } else if (d20 >= 10) {
    successes += 1;
    outcome = 'success';
  } else {
    failures += 1;
    outcome = 'failure';
  }
  successes = Math.min(successes, DEATH_SAVE_LIMIT);
  failures = Math.min(failures, DEATH_SAVE_LIMIT);
  const dead = failures >= DEATH_SAVE_LIMIT;
  const stable = !dead && successes >= DEATH_SAVE_LIMIT;
  return { outcome, saves: { successes, failures }, stable, dead, revived: false };
}

/** Fallos por daño con 0 PV: 1, o 2 si es crítico. */
export function addFailures(
  saves: DeathSaves,
  count: number,
): { saves: DeathSaves; dead: boolean } {
  const failures = Math.min(DEATH_SAVE_LIMIT, saves.failures + count);
  return { saves: { successes: saves.successes, failures }, dead: failures >= DEATH_SAVE_LIMIT };
}
