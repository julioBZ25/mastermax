/**
 * Puntos de golpe (ESPECIFICACION §6.5). Reglas puras.
 */
import { concentrationDc } from './concentration';
import { addFailures, NO_DEATH_SAVES, type DeathSaves } from './deathSaves';

export type HpState = {
  kind: 'pc' | 'monster';
  hp: number;
  hpMax: number;
  hpTemp: number;
  deathSaves: DeathSaves;
  stable: boolean;
  dead: boolean;
  defeated: boolean;
  concentrating: boolean;
};

export type DamageTraits = { resist: string[]; vuln: string[]; immune: string[] };
export const NO_TRAITS: DamageTraits = { resist: [], vuln: [], immune: [] };

export type DamageEffect = 'none' | 'immune' | 'resist' | 'vuln' | 'resistVuln';

/** Minúsculas y sin acentos: "Frío" y "frio" son el mismo tipo. */
export const normalizeDamageType = (s: string) =>
  s.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const hasType = (list: readonly string[], type: string) =>
  list.some((t) => normalizeDamageType(t) === type);

/**
 * Inmunidad: 0. Resistencia: ×½ hacia abajo. Vulnerabilidad: ×2. Con ambas, primero la
 * resistencia y luego la vulnerabilidad (SRD 5.2.1). `ignoreTraits` es la anulación manual.
 */
export function adjustDamage(
  amount: number,
  damageType: string | undefined,
  traits: DamageTraits,
  ignoreTraits = false,
): { amount: number; effect: DamageEffect } {
  if (ignoreTraits || damageType === undefined || damageType.trim() === '') {
    return { amount, effect: 'none' };
  }
  const type = normalizeDamageType(damageType);
  if (hasType(traits.immune, type)) return { amount: 0, effect: 'immune' };
  const resist = hasType(traits.resist, type);
  const vuln = hasType(traits.vuln, type);
  let out = amount;
  if (resist) out = Math.floor(out / 2);
  if (vuln) out *= 2;
  const effect: DamageEffect =
    resist && vuln ? 'resistVuln' : resist ? 'resist' : vuln ? 'vuln' : 'none';
  return { amount: out, effect };
}

export type DamageResult = {
  /** Daño tras resistencias/vulnerabilidades/inmunidad. */
  adjusted: number;
  effect: DamageEffect;
  tempAbsorbed: number;
  hpLost: number;
  hp: number;
  hpTemp: number;
  deathSaves: DeathSaves;
  stable: boolean;
  dead: boolean;
  defeated: boolean;
  /** Pasó de más de 0 PV a 0. */
  droppedToZero: boolean;
  instantDeath: boolean;
  /** Fallos de salvación contra muerte que se añaden por daño con 0 PV. */
  failuresAdded: number;
  /** La concentración termina sin tirada (0 PV, derrotado o muerto). */
  concentrationEnds: boolean;
  /** CD de la salvación de concentración que hay que pedir; `null` si no hace falta. */
  concentrationDc: number | null;
};

/** Aplica daño (§6.5): primero PV temporales, luego PV; muerte instantánea y fallos con 0 PV. */
export function applyDamage(
  state: HpState,
  input: {
    amount: number;
    damageType?: string;
    traits?: DamageTraits;
    ignoreTraits?: boolean;
    critical?: boolean;
  },
): DamageResult {
  const { amount: adjusted, effect } = adjustDamage(
    input.amount,
    input.damageType,
    input.traits ?? NO_TRAITS,
    input.ignoreTraits,
  );
  let remaining = adjusted;
  const tempAbsorbed = Math.min(state.hpTemp, remaining);
  remaining -= tempAbsorbed;
  const hpLost = Math.min(state.hp, remaining);
  remaining -= hpLost;
  // `remaining` es ahora el daño que sobra después de llegar a 0.
  const hp = state.hp - hpLost;
  const hpTemp = state.hpTemp - tempAbsorbed;
  const droppedToZero = state.hp > 0 && hp === 0;

  let deathSaves = state.deathSaves;
  let stable = state.stable;
  let dead = state.dead;
  let defeated = state.defeated;
  let instantDeath = false;
  let failuresAdded = 0;

  if (state.kind === 'monster') {
    if (hp === 0) defeated = true;
  } else if (droppedToZero) {
    deathSaves = { ...NO_DEATH_SAVES };
    stable = false;
    if (remaining >= state.hpMax) {
      instantDeath = true;
      dead = true;
    }
  } else if (state.hp === 0 && adjusted - tempAbsorbed > 0) {
    // Ya estaba a 0 PV y el daño llegó a sus PV: 1 fallo, o 2 si es crítico.
    if (remaining >= state.hpMax) {
      instantDeath = true;
      dead = true;
    }
    failuresAdded = input.critical === true ? 2 : 1;
    const r = addFailures(
      stable ? { successes: 0, failures: deathSaves.failures } : deathSaves,
      failuresAdded,
    );
    deathSaves = r.saves;
    stable = false;
    if (r.dead) dead = true;
  }

  const concentrationEnds =
    state.concentrating && (droppedToZero || dead || (state.kind === 'monster' && defeated));
  const concentrationCheck =
    state.concentrating && !concentrationEnds && adjusted > 0 ? concentrationDc(adjusted) : null;

  return {
    adjusted,
    effect,
    tempAbsorbed,
    hpLost,
    hp,
    hpTemp,
    deathSaves,
    stable,
    dead,
    defeated,
    droppedToZero,
    instantDeath,
    failuresAdded,
    concentrationEnds,
    concentrationDc: concentrationCheck,
  };
}

export type HealResult = {
  hp: number;
  /** Estaba a 0 PV y ahora tiene más: se quita Inconsciente y se reinician las salvaciones. */
  revived: boolean;
  deathSaves: DeathSaves;
  stable: boolean;
  defeated: boolean;
};

/** Curación (§6.5): suma hasta los PV máximos y no restaura PV temporales. */
export function applyHeal(state: HpState, amount: number): HealResult {
  const hp = Math.min(state.hpMax, state.hp + amount);
  const revived = state.hp === 0 && hp > 0;
  return {
    hp,
    revived,
    deathSaves: revived ? { ...NO_DEATH_SAVES } : state.deathSaves,
    stable: revived ? false : state.stable,
    defeated: hp > 0 ? false : state.defeated,
  };
}

/** PV temporales (§6.5): no se acumulan, se queda el mayor. */
export const applyTempHp = (current: number, incoming: number) => Math.max(current, incoming);
