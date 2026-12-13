/**
 * Estados y su duración (ESPECIFICACION §6.4, §6.10). Reglas puras.
 */
export const SRD_CONDITIONS = [
  { key: 'grappled', name: 'Agarrado' },
  { key: 'restrained', name: 'Apresado' },
  { key: 'frightened', name: 'Asustado' },
  { key: 'stunned', name: 'Aturdido' },
  { key: 'blinded', name: 'Cegado' },
  { key: 'prone', name: 'Derribado' },
  { key: 'deafened', name: 'Ensordecido' },
  { key: 'poisoned', name: 'Envenenado' },
  { key: 'charmed', name: 'Hechizado' },
  { key: 'incapacitated', name: 'Incapacitado' },
  { key: 'unconscious', name: 'Inconsciente' },
  { key: 'invisible', name: 'Invisible' },
  { key: 'paralyzed', name: 'Paralizado' },
  { key: 'petrified', name: 'Petrificado' },
  { key: 'exhaustion', name: 'Cansancio' },
] as const;

export const CUSTOM_CONDITION_KEY = 'custom';
export const EXHAUSTION_KEY = 'exhaustion';
export const UNCONSCIOUS_KEY = 'unconscious';
export const EXHAUSTION_MAX = 6;

export const isSrdCondition = (key: string) => SRD_CONDITIONS.some((c) => c.key === key);

export function conditionName(key: string, custom?: { name: string }): string {
  if (key === CUSTOM_CONDITION_KEY) return custom?.name ?? 'Estado';
  return SRD_CONDITIONS.find((c) => c.key === key)?.name ?? key;
}

/** Estados que incluyen Incapacitado: al recibirlos se rompe la concentración (§6.10). */
const INCAPACITATING = ['incapacitated', 'unconscious', 'paralyzed', 'petrified', 'stunned'];
export const breaksConcentration = (key: string) => INCAPACITATING.includes(key);

export type Duration =
  | { kind: 'none' }
  | { kind: 'rounds'; n: number }
  | { kind: 'untilStartOfTurn'; combatantId: string }
  | { kind: 'untilEndOfTurn'; combatantId: string }
  | { kind: 'untilSave'; ability: string; dc: number };

const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

/** `null` si es válida; si no, el mensaje. `knownCombatant` dice si el id existe en el encuentro. */
export function validateDuration(
  d: Duration,
  knownCombatant: (id: string) => boolean,
): string | null {
  switch (d.kind) {
    case 'none':
      return null;
    case 'rounds':
      return Number.isInteger(d.n) && d.n >= 1 && d.n <= 100
        ? null
        : 'Las rondas deben ser un entero entre 1 y 100.';
    case 'untilStartOfTurn':
    case 'untilEndOfTurn':
      return knownCombatant(d.combatantId) ? null : 'Ese combatiente no está en el encuentro.';
    case 'untilSave':
      if (!ABILITIES.includes(d.ability)) return 'La característica de la salvación no es válida.';
      return Number.isInteger(d.dc) && d.dc >= 1 && d.dc <= 30
        ? null
        : 'La CD debe ser un entero entre 1 y 30.';
  }
}

export type CondEntry = { id: string; combatantId: string; duration: Duration };

export type EndOfTurnEffects = {
  /** Estados que vencen y se quitan. */
  remove: string[];
  /** Estados de `rounds` que siguen, con las rondas que les quedan. */
  tick: { id: string; n: number }[];
  /** Estados "hasta que pase una salvación": hay que pedir la tirada. */
  saves: string[];
};

/**
 * Al FINAL del turno de `endingId` (§6.4, §6.10): resta una ronda a sus estados de
 * `rounds` (se quitan al llegar a 0), quita los "hasta el final del próximo turno de X"
 * cuando X es él y pide la salvación de los estados `untilSave` que tiene.
 */
export function endOfTurnEffects(conds: readonly CondEntry[], endingId: string): EndOfTurnEffects {
  const out: EndOfTurnEffects = { remove: [], tick: [], saves: [] };
  for (const c of conds) {
    const d = c.duration;
    if (d.kind === 'rounds' && c.combatantId === endingId) {
      if (d.n - 1 <= 0) out.remove.push(c.id);
      else out.tick.push({ id: c.id, n: d.n - 1 });
    } else if (d.kind === 'untilEndOfTurn' && d.combatantId === endingId) {
      out.remove.push(c.id);
    } else if (d.kind === 'untilSave' && c.combatantId === endingId) {
      out.saves.push(c.id);
    }
  }
  return out;
}

/** Al INICIO del turno de `startingId`: quita los "hasta el inicio del próximo turno de X". */
export function startOfTurnEffects(
  conds: readonly CondEntry[],
  startingId: string,
): { remove: string[] } {
  return {
    remove: conds
      .filter(
        (c) => c.duration.kind === 'untilStartOfTurn' && c.duration.combatantId === startingId,
      )
      .map((c) => c.id),
  };
}

/** Al terminar el combate se quitan todos los estados con duración (§6.10). */
export const clearsAtEndOfCombat = (d: Duration) => d.kind !== 'none';

/** Cansancio: añadirlo a quien ya lo tiene cambia el nivel; 1 a 6. */
export function validateExhaustionLevel(level: number | undefined): string | null {
  if (level === undefined) return null;
  return Number.isInteger(level) && level >= 1 && level <= EXHAUSTION_MAX
    ? null
    : `El nivel de Cansancio va de 1 a ${EXHAUSTION_MAX}.`;
}

/**
 * Descripción corta de un estado del SRD para la vista del jugador (T11): la primera frase del
 * primer efecto ("No puedes ver."). La introducción ("Mientras tengas el estado de…") se omite.
 */
export function shortConditionText(description: string, max = 110): string {
  const lines = description
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '');
  const body = lines.length > 1 ? lines[1]! : (lines[0] ?? '');
  const end = body.search(/[.!?](\s|$)/);
  const sentence = end >= 0 ? body.slice(0, end + 1) : body;
  return sentence.length > max ? `${sentence.slice(0, max - 1).trimEnd()}…` : sentence;
}
