import type { Doc, Id } from '../../_generated/dataModel';
import type { MutationCtx } from '../../_generated/server';
import { fieldsBefore, type Change, type Inverse } from '../../rules/inverse';
import { logEvent } from '../events';
import type { Bi } from './text';

/** Tablas que una acción de combate puede cambiar (y que Deshacer sabe revertir). */
export type TrackedTable =
  'combatants' | 'combatantConditions' | 'encounters' | 'characters' | 'areaEffects';

/**
 * Una acción de combate en curso (ESPECIFICACION §6.9, §10.3). Todo cambio pasa por
 * `patch` / `insert`, que apuntan los valores anteriores; `log` escribe el ÚNICO evento
 * de la acción con el inverso completo y sube `encounter.version`, en la misma transacción.
 */
export class CombatTx {
  readonly changes: Change[] = [];
  encounter: Doc<'encounters'>;

  constructor(
    readonly ctx: MutationCtx,
    encounter: Doc<'encounters'>,
    readonly userId: Id<'users'>,
  ) {
    this.encounter = encounter;
  }

  /** Cambia campos de un documento (`undefined` quita el campo). Sin cambios reales, no hace nada. */
  async patch<T extends TrackedTable>(table: T, id: Id<T>, patch: Partial<Doc<T>>): Promise<void> {
    const doc = await this.ctx.db.get(table, id);
    if (doc === null) throw new Error(`Documento inexistente en ${table}.`);
    const before = fieldsBefore(doc as Record<string, unknown>, patch as Record<string, unknown>);
    if (before === null) return;
    this.changes.push({ op: 'patch', table, id, before });
    await this.ctx.db.patch(table, id, patch as never);
    if (table === 'encounters') {
      this.encounter = (await this.ctx.db.get('encounters', this.encounter._id))!;
    }
  }

  async insert<T extends 'combatants' | 'combatantConditions' | 'areaEffects'>(
    table: T,
    value: Omit<Doc<T>, '_id' | '_creationTime'>,
  ): Promise<Id<T>> {
    const id = await this.ctx.db.insert(table, value as never);
    this.changes.push({ op: 'insert', table, id });
    return id as Id<T>;
  }

  /** Gasta o devuelve usos de un rasgo (§6.14). */
  async counter(
    character: Doc<'characters'>,
    counterId: string,
    delta: number,
    counters: NonNullable<Doc<'characters'>['counters']>,
  ): Promise<void> {
    this.changes.push({ op: 'counter', table: 'characters', id: character._id, counterId, delta });
    await this.ctx.db.patch('characters', character._id, { counters });
  }

  /** Escribe el evento de la acción (con su inverso) y sube la versión. */
  async log(event: {
    type: string;
    subjectCombatantId?: Id<'combatants'>;
    payload?: unknown;
    publicText?: Bi;
    privateText: Bi;
    owner?: { userId: Id<'users'>; text: Bi };
  }): Promise<Id<'events'>> {
    const inverse: Inverse = { v: 1, changes: this.changes };
    return await logEvent(this.ctx, this.encounter, this.userId, { ...event, inverse });
  }
}
