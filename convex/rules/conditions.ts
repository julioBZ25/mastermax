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
export const includesIncapacitated = (key: string) => INCAPACITATING.includes(key);
export const breaksConcentration = includesIncapacitated;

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
 * Resumen de cada estado del SRD para la vista del jugador (T11). La primera frase del texto
 * completo es solo el título del efecto ("Inerte."), así que no sirve de resumen.
 */
export const CONDITION_SUMMARIES: Readonly<Record<string, string>> = {
  blinded: 'No ves. Atacas con desventaja y te atacan con ventaja.',
  charmed: 'No puedes atacar ni dañar a quien te hechizó, que tiene ventaja social contigo.',
  deafened: 'No oyes y fallas las pruebas que dependan del oído.',
  exhaustion: 'Por cada nivel: −2 a las pruebas con d20 y −1,5 m de velocidad. Con nivel 6 mueres.',
  frightened:
    'Desventaja en ataques y pruebas si ves la fuente de tu miedo; no puedes acercarte a ella.',
  grappled: 'Velocidad 0. Desventaja al atacar a quien no sea el que te agarra.',
  incapacitated:
    'Sin acciones, acciones adicionales ni reacciones. No puedes hablar ni concentrarte.',
  invisible: 'No te ven. Atacas con ventaja y te atacan con desventaja.',
  paralyzed:
    'Incapacitado y con velocidad 0. Fallas salvaciones de FUE y DES; te atacan con ventaja y de cerca es crítico.',
  petrified:
    'Eres de piedra: incapacitado y con velocidad 0. Fallas salvaciones de FUE y DES; resistes todo el daño.',
  poisoned: 'Desventaja en ataques y pruebas de característica.',
  prone:
    'Solo te arrastras; levantarte cuesta media velocidad. Atacas con desventaja y de cerca te atacan con ventaja.',
  restrained:
    'Velocidad 0. Atacas con desventaja, te atacan con ventaja y tienes desventaja en salvaciones de DES.',
  stunned: 'Incapacitado. Fallas salvaciones de FUE y DES, y te atacan con ventaja.',
  unconscious:
    'Incapacitado, derribado y con velocidad 0. Fallas salvaciones de FUE y DES; de cerca, los golpes son críticos.',
};
