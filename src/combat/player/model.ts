import type { FunctionReturnType } from 'convex/server';
import type { api } from '../../../convex/_generated/api';
import { COMBAT_PHRASES } from '../../content/phrases/combat';
import { ES_TERMS, type Terms } from '../../content/terms';
import type { DiceTarget } from '../DiceModal';
import { primaryName } from '../names';

/** Lo que `combat.playerView` entrega a un jugador (ESPECIFICACION §7, §10.3). */
export type PlayerView = NonNullable<FunctionReturnType<typeof api.combat.playerView>>;
export type PCombatant = PlayerView['combatants'][number];
export type PlayerLogEntry = FunctionReturnType<typeof api.combat.playerLog>[number];
export type Sheet = NonNullable<FunctionReturnType<typeof api.characters.get>>;
export type SheetSpell = Sheet['spells'][number];
export type PCond = PCombatant['conditions'][number];

export type PendingItem = {
  kind: 'concentration' | 'death' | 'condition';
  dc?: number;
  spell?: string;
  spellEn?: string | null;
  conditionId?: string;
  ability?: string;
  name?: string;
  nameEn?: string;
};

/** Lo pendiente de MI personaje (el servidor solo lo entrega al dueño). */
export function pendingOf(c: PCombatant | undefined): PendingItem[] {
  if (c === undefined || !('pending' in c)) return [];
  return c.pending as PendingItem[];
}

export type Me = Extract<PCombatant, { kind: 'pc' }>;

/** Mi combatiente: el PJ del jugador en este encuentro. */
export const findMe = (view: PlayerView): Me | undefined =>
  view.combatants.find((c): c is Me => c.kind === 'pc' && c.isMine);

/** Derrotados, muertos y retirados no tienen turno (§6.3). */
export const isOut = (c: PCombatant) =>
  c.retired || c.defeated || (c.kind === 'pc' && c.dead === true);

/** Palabra de estado de un monstruo (§7): nunca PV exactos. */
export function monsterStatus(c: PCombatant, terms: Terms = ES_TERMS): string | null {
  return c.kind === 'monster' ? COMBAT_PHRASES[terms.lang].monsterStatus[c.hpStatus] : null;
}

export type TurnState = 'mine' | 'next' | 'enemies' | 'other' | 'passing' | 'setup';

/** Estado de la cinta de turno (DISENO §8.2). */
export function turnState(view: PlayerView, me: Me | undefined): TurnState {
  const e = view.encounter;
  if (e.round < 1) return 'setup';
  if (me !== undefined && e.currentCombatantId === me._id) return 'mine';
  if (e.nextIsMine) return 'next';
  if (e.enemyTurn) return 'enemies';
  if (e.currentCombatantId === null) return 'passing';
  return 'other';
}

/**
 * Vista tras pasar mi turno, para la actualización optimista (§10.3). No se adivina quién
 * sigue (podría ser un monstruo oculto): la cinta queda neutra hasta que responde el servidor.
 */
export function afterEndTurn(view: PlayerView): PlayerView {
  return {
    ...view,
    encounter: { ...view.encounter, currentCombatantId: null, enemyTurn: false, nextIsMine: false },
  };
}

/** Objetivos del diálogo de tiradas: solo visibles, con la palabra de estado de los monstruos. */
export function diceTargets(view: PlayerView, terms: Terms = ES_TERMS): DiceTarget[] {
  return view.combatants.map((c) => ({
    id: c._id,
    name: primaryName(terms, c),
    kind: c.kind,
    defeated: isOut(c),
    status: monsterStatus(c, terms) ?? undefined,
    token: c.portrait,
  }));
}

export const classLine = (s: Sheet, terms: Terms = ES_TERMS) =>
  [
    s.species === null ? null : terms.species(s.species),
    s.classes.map((k) => `${terms.className(k.name)} ${k.level}`).join(' / '),
  ]
    .filter((x) => x !== null && x !== '')
    .join(' · ');

/** Icono de un conjuro por su tipo de daño o su nombre (DISENO §6). */
export function spellIcon(s: { nameEs: string; damageType: string | null }) {
  const type = (s.damageType ?? '').toLowerCase();
  if (type.startsWith('fuego')) return 'flame' as const;
  if (type.startsWith('frío') || type.startsWith('frio')) return 'snowflake' as const;
  if (type.startsWith('fuerza')) return 'star4' as const;
  if (/escudo/i.test(s.nameEs)) return 'ward' as const;
  if (/telara/i.test(s.nameEs)) return 'web' as const;
  return 'star4' as const;
}
