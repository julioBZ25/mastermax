import type { Id } from '../../../convex/_generated/dataModel';
import type { DiceTarget } from '../DiceModal';
import type { ReactionState } from '../reaction';

/**
 * Contrato de los efectos de área (ESPECIFICACION §6.12) entre servidor y pantallas.
 *
 * Mutaciones de `convex/combat.ts`:
 * - `createArea(CreateAreaArgs) → { effectId }`
 * - `rollAreaSave({ effectId, combatantId, bonus?, ...d20Args }) → AreaSaveResult`
 *   (dueño del personaje o Master; `bonus` solo Master; `d20Args` como en `resolvePending`)
 * - `setAreaSave({ effectId, combatantId, success }) → null` (solo Master)
 * - `applyArea({ effectId }) → { applied: AreaApplied[] }` (quien lanzó o Master)
 * - `cancelArea({ effectId }) → null` (quien lanzó o Master)
 *
 * Consultas: `playerView` y `masterView` llevan `area: AreaEffect | null` (el efecto abierto).
 * `castSpell` devuelve además `area: CastArea | null` y `damageFormula` / `damageScaled`.
 * En `masterView`, cada combatiente lleva `saveActions: SaveActionView[]`.
 */

export type OnSave = 'half' | 'none';
export type AreaSource = 'app' | 'physical';

export type CreateAreaArgs = {
  casterId: Id<'combatants'>;
  /** Etiqueta para el registro; en inglés si se conoce. */
  name: string;
  nameEn?: string;
  saveAbility: string;
  /** Para un personaje el servidor usa la CD de su hoja; esta vale para el Master. */
  dc: number;
  formula: string;
  damageType?: string;
  onSave: OnSave;
  targetIds: Id<'combatants'>[];
  /** Sin valor, tira la app; con valor, la suma SOLO de los dados: el servidor añade el modificador. */
  physicalTotal?: number;
  /** Solo acciones de monstruo: en un conjuro la reacción ya se gastó al lanzarlo. */
  useReaction?: boolean;
};

export type AreaTarget = {
  combatantId: Id<'combatants'>;
  status: 'pending' | 'success' | 'fail';
  /** Es un personaje de quien mira. En la vista del Master siempre `false`. */
  isMine: boolean;
  /** Solo para el Master, y para un jugador solo en SUS personajes. La clave no existe si no. */
  roll?: { d20?: number; bonus?: number; total?: number; autoFail: boolean };
};

export type AreaEffect = {
  _id: Id<'areaEffects'>;
  /** Quien mira lo lanzó o es el Master: puede verlo entero, aplicarlo y cancelarlo. */
  canManage: boolean;
  /** `null` para un jugador si lo provoca un monstruo (§6.12) o si quien lanza está oculto. */
  name: string | null;
  nameEn: string | null;
  casterId: Id<'combatants'> | null;
  saveAbility: string;
  /** Misma regla que las salvaciones pendientes: la CD que ve quien tiene que tirar. */
  dc: number | null;
  /** Solo si `canManage`; si no, `null`. */
  damage: { formula: string; total: number; damageType: string | null; onSave: OnSave } | null;
  /** Sin ocultos para un jugador. Un jugador sin `canManage` recibe solo SUS personajes. */
  targets: AreaTarget[];
};

/**
 * `dealt`: daño que recibió. Para un jugador es `null` en los monstruos (delataría sus
 * resistencias); la pantalla dice entonces "Recibe el daño" o "Recibe la mitad".
 */
export type AreaApplied = {
  combatantId: Id<'combatants'>;
  success: boolean;
  dealt: number | null;
  skipped: boolean;
};

export type AreaSaveResult = {
  success: boolean;
  kept: number;
  bonus: number;
  total: number;
  dc: number;
  /** Falla sin tirar por un estado: no hay dado que enseñar (`kept`, `bonus` y `total` son 0). */
  autoFail?: boolean;
};

/** Solo en conjuros con salvación y daño. */
export type CastArea = { dc: number | null; saveAbility: string; onSave: OnSave };

export type SaveActionView = {
  name: string;
  nameEn: string | null;
  ability: string;
  dc: number;
  formula: string;
  damageType: string;
  onSave: OnSave;
};

/* ------------------------------ piezas de src/combat/area ------------------------------ */

/** Lo que se va a resolver, antes de crear el efecto. */
export type AreaDraft = {
  casterId: Id<'combatants'>;
  casterName: string;
  name: string;
  nameEn?: string;
  /** Lo que se lee en pantalla. */
  displayName: string;
  saveAbility: string;
  dc: number;
  formula: string;
  /** `null`: el texto del nivel superior no se entendió; se enseña `scalingNote`. */
  scaled: boolean | null;
  scalingNote?: string | null;
  damageType?: string;
  onSave: OnSave;
};

/** `AreaDialog.tsx`: con `draft` empieza en los objetivos; sin él, enseña el efecto abierto. */
export type AreaDialogProps = {
  encounterId: Id<'encounters'>;
  draft: AreaDraft | null;
  /** El efecto abierto, siempre el de la consulta: el diálogo no guarda copia. */
  effect: AreaEffect | null;
  /** Todos los combatientes que ve quien mira, incluido quien lanza. */
  targets: DiceTarget[];
  master?: boolean;
  /** Solo acciones de monstruo fuera de su turno. */
  reaction?: ReactionState;
  /** Tirar la salvación de un personaje: abre DiceModal con `areaSave`. */
  onRollSave: (combatantId: Id<'combatants'>) => void;
  onClose: () => void;
};

/** `AreaCard.tsx`: tarjeta "Bola de fuego: faltan 2 salvaciones" con "Ver". */
export type AreaCardProps = { effect: AreaEffect; onOpen: () => void };

/** `AreaSaveCard.tsx`: "Tira una salvación de Destreza", una por personaje propio pendiente. */
export type AreaSaveCardProps = { effect: AreaEffect; characterName: string; onRoll: () => void };

/** Petición nueva de `DiceRequest` en DiceModal.tsx (la añade el agente del jugador). */
export type AreaSaveRequest = {
  type: 'areaSave';
  actor: { id: Id<'combatants'>; name: string };
  title: string;
  displayTitle?: string;
  effectId: Id<'areaEffects'>;
  ability: string;
  dc?: number;
};
