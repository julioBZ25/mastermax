import type { FunctionReturnType } from 'convex/server';
import type { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';

/**
 * Contrato de los descansos (ESPECIFICACION §6.13) entre servidor y pantallas.
 * La forma de los datos es la de `api.rests.current`: no se copia a mano.
 *
 * Mutaciones: `start`, `spendDie`, `setPactSlots`, `setReady`, `finish`, `interrupt`,
 * `undoLast` (→ `{ skipped: string[] }`) y `stabilize`, en `convex/rests.ts`.
 * `api.characters.get` lleva además `exhaustion` (0 a 6, o ausente).
 */
export type RestView = NonNullable<FunctionReturnType<typeof api.rests.current>>;
export type MasterRestView = Extract<RestView, { role: 'master' }>;
export type PlayerRestView = Extract<RestView, { role: 'player' }>;
export type MyRest = NonNullable<PlayerRestView['open']>;
export type PartyRest = NonNullable<MasterRestView['open']>;
export type PartyMember = MasterRestView['party'][number];
export type RestResultRow = NonNullable<RestView['last']>['results'][number];
export type RestChange = RestResultRow['changes'][number];
export type RestKind = MyRest['kind'];

/** `PlayerRest.tsx`: pantalla del jugador con el descanso abierto. */
export type PlayerRestProps = { rest: MyRest };

/** `RestResult.tsx`: lo que se recuperó, hasta "Seguir". Con varias filas (Master), una por personaje. */
export type RestResultProps = {
  kind: RestKind;
  rows: readonly RestResultRow[];
  onContinue: () => void;
};

/** `useRestDismissed.ts`: recuerda en el dispositivo el último resultado cerrado con "Seguir". */
export type UseRestDismissed = (restId: Id<'rests'> | null) => {
  dismissed: boolean;
  dismiss: () => void;
};

/** `MasterRest.tsx`: pantalla del Master con el descanso abierto. `code`: el de la sesión, visible. */
export type MasterRestProps = { rest: PartyRest; code: string };

/** `RestSection.tsx`: recuadro "Descanso" del lobby del Master (en español, como el lobby). */
export type RestSectionProps = { sessionId: Id<'sessions'>; view: MasterRestView };
