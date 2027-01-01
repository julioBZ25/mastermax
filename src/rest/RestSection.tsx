import { useMutation } from 'convex/react';
import { useId, useRef, useState } from 'react';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { errorMessage } from '../pages/personajes/shared';
import { Token } from '../tokens/Token';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import ui from '../ui/ui.module.css';
import type { PartyMember, RestKind, RestSectionProps } from './contract';
import styles from './masterRest.module.css';

const NAMES: Record<RestKind, string> = { short: 'corto', long: 'largo' };

const joined = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`;

const cannotRest = (m: PartyMember) => {
  if (m.dead) return 'Ha muerto: no descansa.';
  return m.hp <= 0 ? 'A 0 PV: no puede descansar.' : 'No puede descansar.';
};

/** Recuadro "Descanso" del lobby del Master (§6.13, DISENO §10.2). */
export function RestSection({ sessionId, view }: RestSectionProps) {
  const titleId = useId();
  const start = useMutation(api.rests.start);
  const stabilize = useMutation(api.rests.stabilize);
  const undoLast = useMutation(api.rests.undoLast);
  const [kind, setKind] = useState<RestKind | null>(null);
  // Se guardan los desmarcados: así quien pasa a poder descansar entra marcado.
  const [excluded, setExcluded] = useState<ReadonlySet<Id<'characters'>>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const sending = useRef(false);

  if (view.combatActive) return null;

  const { party, last } = view;
  const chosen = party.filter((m) => m.canRest && !excluded.has(m.characterId));

  async function run(action: () => Promise<void>) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  function choose(next: RestKind | null) {
    setKind(next);
    setExcluded(new Set());
    setError(null);
    setNotice(null);
  }

  function toggle(id: Id<'characters'>) {
    setExcluded((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  const begin = () =>
    run(async () => {
      await start({ sessionId, kind: kind!, characterIds: chosen.map((m) => m.characterId) });
      setKind(null);
    });

  const undo = () =>
    run(async () => {
      const { skipped } = await undoLast({ sessionId });
      setUndoing(false);
      setNotice(
        skipped.length === 0
          ? 'Descanso deshecho.'
          : `Descanso deshecho. No se tocó la ficha de ${joined(skipped)}: cambió después del descanso.`,
      );
    });

  return (
    <section className={`${ui.frame} ${ui.stack}`} aria-labelledby={titleId}>
      <h2 id={titleId} className={ui.sectionTitle} style={{ margin: 0 }}>
        Descanso
      </h2>

      {party.length === 0 ? (
        <p className={ui.text}>No hay jugadores que puedan descansar todavía.</p>
      ) : kind === null ? (
        <div className={styles.pair}>
          <button type="button" className={ui.btn} onClick={() => choose('short')}>
            Descanso corto
          </button>
          <button type="button" className={ui.btn} onClick={() => choose('long')}>
            Descanso largo
          </button>
        </div>
      ) : (
        <>
          <fieldset className={styles.choices}>
            <legend className={ui.text}>¿Quién hace el descanso {NAMES[kind]}?</legend>
            <ul className={styles.list}>
              {party.map((m) => (
                <li key={m.characterId} className={styles.choice}>
                  <label className={styles.check}>
                    <input
                      type="checkbox"
                      checked={m.canRest && !excluded.has(m.characterId)}
                      disabled={!m.canRest || busy}
                      onChange={() => toggle(m.characterId)}
                    />
                    <Token token={m.token} size={32} />
                    <span className={styles.info}>
                      <span className={styles.name}>{m.name}</span>
                      <span className={ui.meta}>
                        {m.canRest ? `PV ${m.hp} / ${m.hpMax}` : cannotRest(m)}
                      </span>
                    </span>
                  </label>
                  {m.canStabilize ? (
                    <button
                      type="button"
                      className={ui.btn}
                      aria-label={`Dejar con 1 PV a ${m.name}`}
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await stabilize({ sessionId, characterId: m.characterId });
                        })
                      }
                    >
                      Dejar con 1 PV
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </fieldset>
          <button
            type="button"
            className={`${ui.btn} ${ui.primary} ${ui.block}`}
            disabled={busy || chosen.length === 0}
            onClick={() => void begin()}
          >
            Empezar descanso {NAMES[kind]}
          </button>
          <button type="button" className={ui.btn} disabled={busy} onClick={() => choose(null)}>
            Cancelar
          </button>
        </>
      )}

      {last !== null && kind === null ? (
        <div className={`${ui.row} ${ui.spread}`}>
          <p className={ui.text}>Último descanso: {NAMES[last.kind]}</p>
          {last.canUndo ? (
            <button
              type="button"
              className={ui.btn}
              disabled={busy}
              onClick={() => {
                setError(null);
                setNotice(null);
                setUndoing(true);
              }}
            >
              Deshacer
            </button>
          ) : null}
        </div>
      ) : null}
      {notice ? (
        <p role="status" className={ui.hint}>
          {notice}
        </p>
      ) : null}
      {error && !undoing ? (
        <p role="alert" className={ui.error}>
          {error}
        </p>
      ) : null}

      {undoing ? (
        <ConfirmDialog
          title="¿Deshacer el último descanso?"
          text="Cada personaje vuelve a los valores que tenía antes. Si su ficha cambió después, no se toca."
          confirmLabel="Deshacer"
          busyLabel="Deshaciendo…"
          error={error}
          onConfirm={undo}
          onCancel={() => {
            setUndoing(false);
            setError(null);
          }}
        />
      ) : null}
    </section>
  );
}
