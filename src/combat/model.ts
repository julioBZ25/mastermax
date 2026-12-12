import type { FunctionReturnType } from 'convex/server';
import type { api } from '../../convex/_generated/api';
import { conditionName } from '../../convex/rules/conditions';

/** Lo que `combat.masterView` entrega al Master (ESPECIFICACION §10.3). */
export type MasterView = FunctionReturnType<typeof api.combat.masterView>;
export type Combatant = MasterView['combatants'][number];
export type Cond = Combatant['conditions'][number];
export type Attack = Combatant['attacks'][number];
export type CombatantId = Combatant['_id'];

/** Derrotados, muertos y retirados no tienen turno (§6.3). */
export const isOut = (c: Pick<Combatant, 'defeated' | 'dead' | 'retired'>) =>
  c.defeated || c.dead === true || c.retired === true;

export const hpPercent = (c: Pick<Combatant, 'hp' | 'hpMax'>) =>
  c.hpMax > 0 ? Math.min(100, Math.max(0, Math.round((c.hp / c.hpMax) * 100))) : 0;

/** Primer nombre para la franja ("Guerrero goblin A" -> "Guerrero"). */
export const firstName = (name: string) => name.split(' ')[0] ?? name;

/**
 * Nombre corto para listas compactas: primera palabra + letra de instancia
 * ("Guerrero goblin A" -> "Guerrero A"). Devuelve la parte recortable y la letra fija.
 */
export function shortName(name: string): { head: string; tag: string } {
  const words = name.trim().split(/\s+/);
  const last = words.length > 1 ? words[words.length - 1]! : '';
  const tag = /^[A-Z]$/.test(last) || /^\d{1,2}$/.test(last) ? last : '';
  return { head: words[0] ?? name, tag };
}

/** Quién tiene el turno después de `currentId` (salta derrotados, muertos y retirados). */
export function nextOf(
  combatants: readonly Combatant[],
  currentId: string | undefined,
): { next: Combatant; wrapped: boolean } | null {
  const start = combatants.findIndex((c) => c._id === currentId);
  if (start < 0) return null;
  for (let step = 1; step <= combatants.length; step++) {
    const i = (start + step) % combatants.length;
    const c = combatants[i]!;
    if (!isOut(c)) return { next: c, wrapped: i <= start };
  }
  return null;
}

/**
 * Vista tras pasar el turno, para la actualización optimista. Solo mueve el turno y la
 * ronda; los estados que vencen los resuelve el servidor y su respuesta reemplaza esto.
 */
export function afterNextTurn(view: MasterView): MasterView {
  const step = nextOf(view.combatants, view.encounter.currentCombatantId);
  if (step === null) return view;
  return {
    ...view,
    encounter: {
      ...view.encounter,
      currentCombatantId: step.next._id,
      round: view.encounter.round + (step.wrapped ? 1 : 0),
    },
  };
}

/** Mueve `id` a la posición `to` (se limita al rango). */
export function moveTo<T>(ids: readonly T[], id: T, to: number): T[] {
  const from = ids.indexOf(id);
  if (from < 0) return [...ids];
  const out = ids.filter((x) => x !== id);
  out.splice(Math.min(Math.max(to, 0), out.length), 0, id);
  return out;
}

/** Un lugar antes (-1) o después (+1). */
export const moveBy = <T>(ids: readonly T[], id: T, delta: -1 | 1): T[] =>
  moveTo(ids, id, ids.indexOf(id) + delta);

export const sameOrder = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

export const ABILITY_SHORT: Record<string, string> = {
  str: 'FUE',
  dex: 'DES',
  con: 'CON',
  int: 'INT',
  wis: 'SAB',
  cha: 'CAR',
};
export const ABILITY_NAME: Record<string, string> = {
  str: 'Fuerza',
  dex: 'Destreza',
  con: 'Constitución',
  int: 'Inteligencia',
  wis: 'Sabiduría',
  cha: 'Carisma',
};

export const roundsText = (n: number) => `${n} ${n === 1 ? 'ronda' : 'rondas'}`;

/** Cuándo termina un estado, en una frase corta (§6.4). Vacío si no tiene límite. */
export function durationText(d: Cond['duration'], nameOf: (id: string) => string): string {
  switch (d.kind) {
    case 'none':
      return '';
    case 'rounds':
      return roundsText(d.n);
    case 'untilStartOfTurn':
      return `hasta el inicio del turno de ${nameOf(d.combatantId)}`;
    case 'untilEndOfTurn':
      return `hasta el final del turno de ${nameOf(d.combatantId)}`;
    case 'untilSave':
      return `hasta superar salvación de ${ABILITY_SHORT[d.ability] ?? d.ability} CD ${d.dc}`;
  }
}

export const condLabel = (c: Cond) =>
  conditionName(c.conditionKey, c.custom) + (c.level !== undefined ? ` ${c.level}` : '');

/** Estado de un combatiente para la franja y el panel. */
export function statusOf(c: Combatant): 'dead' | 'defeated' | 'retired' | 'stable' | 'down' | null {
  if (c.dead === true) return 'dead';
  if (c.retired === true) return 'retired';
  if (c.defeated && c.kind === 'monster') return 'defeated';
  if (c.kind === 'pc' && c.hp === 0) return c.stable === true ? 'stable' : 'down';
  return null;
}

/** Icono del ataque según su nombre (DISENO §6). */
export function attackIcon(name: string): 'bow' | 'dagger' | 'axe' | 'club' | 'claw' | 'sword' {
  const n = name.toLowerCase();
  if (/arco/.test(n)) return 'bow';
  if (/daga|estoque/.test(n)) return 'dagger';
  if (/hacha/.test(n)) return 'axe';
  if (/clava|maza/.test(n)) return 'club';
  if (/mordisco|garra|zarpa/.test(n)) return 'claw';
  return 'sword';
}

export const signed = (n: number) => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);
