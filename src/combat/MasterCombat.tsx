import { useMutation, useQuery } from 'convex/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { useTerms } from '../content/terms';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Scene } from '../ui/Scene';
import { ToastProvider } from '../ui/Toast';
import ui from '../ui/ui.module.css';
import { errorMessage } from '../pages/personajes/shared';
import { Bestiary } from './Bestiary';
import { CombatLog } from './CombatLog';
import { DiceModal, type DiceRequest, type DiceTarget } from './DiceModal';
import { Inspect } from './Inspect';
import { InitiativePhase } from './InitiativePhase';
import { TurnBar } from './TurnBar';
import { afterNextTurn, moveBy, type Combatant, type MasterView } from './model';
import { useGameAction } from './useGameAction';
import styles from './combat.module.css';

/** Atajos del Master: se documentan en el `title` del encabezado. */
export const SHORTCUTS_TITLE =
  'Atajos: N = siguiente turno · Ctrl/Cmd + Z = deshacer · Alt + flechas sobre un retrato = reordenar';

const isTyping = (el: EventTarget | null) => {
  const t = el as HTMLElement | null;
  return (
    t !== null &&
    (t.tagName === 'INPUT' ||
      t.tagName === 'TEXTAREA' ||
      t.tagName === 'SELECT' ||
      t.isContentEditable)
  );
};

/**
 * /campanas/:campaignId/encuentros/:encounterId/combate: la pantalla de combate del Master
 * (§13 6). Solo el Master: `encounters.get` devuelve `null` a quien no lo es.
 */
export function MasterCombat() {
  const { campaignId = '', encounterId = '' } = useParams();
  const info = useQuery(api.encounters.get, { encounterId: encounterId as Id<'encounters'> });
  const back = `/campanas/${campaignId}/encuentros/${encounterId}`;

  if (info === undefined) {
    return (
      <main className={styles.page}>
        <p role="status" className={ui.text}>
          Cargando…
        </p>
      </main>
    );
  }
  if (info === null) {
    return (
      <main className={styles.page}>
        <div className={styles.notice}>
          <p role="alert" className={ui.error}>
            No encontramos este combate, o no eres el Master de esta campaña.
          </p>
          <Link to={`/campanas/${campaignId}`} className={ui.btn}>
            Volver a la campaña
          </Link>
        </div>
      </main>
    );
  }
  if (info.encounter.status === 'prepared') return <Navigate to={back} replace />;
  if (info.encounter.status === 'ended') {
    return (
      <main className={styles.page}>
        <div className={styles.notice}>
          <h1 className={styles.h2}>El combate terminó</h1>
          <Link to={back} className={`${ui.btn} ${ui.primary}`}>
            Volver al encuentro
          </Link>
        </div>
      </main>
    );
  }
  return (
    <ToastProvider>
      <Loaded encounterId={info.encounter._id} campaignName={info.campaign.name} backTo={back} />
    </ToastProvider>
  );
}

function Loaded({
  encounterId,
  campaignName,
  backTo,
}: {
  encounterId: Id<'encounters'>;
  campaignName: string;
  backTo: string;
}) {
  const view = useQuery(api.combat.masterView, { encounterId });
  if (view === undefined) {
    return (
      <main className={styles.page}>
        <p role="status" className={ui.text}>
          Cargando el combate…
        </p>
      </main>
    );
  }
  return <Screen view={view} campaignName={campaignName} backTo={backTo} />;
}

function Screen({
  view,
  campaignName,
  backTo,
}: {
  view: MasterView;
  campaignName: string;
  backTo: string;
}) {
  const navigate = useNavigate();
  const encounterId = view.encounter._id;
  const { combatants } = view;
  const currentId = view.encounter.currentCombatantId;
  const inRounds = view.encounter.round >= 1;

  const nextTurn = useMutation(api.combat.nextTurn).withOptimisticUpdate((store, args) => {
    // Interfaz optimista (§10.3): solo la acción propia del Master; el servidor corrige lo demás.
    const cur = store.getQuery(api.combat.masterView, { encounterId: args.encounterId });
    if (cur !== undefined) {
      store.setQuery(api.combat.masterView, { encounterId: args.encounterId }, afterNextTurn(cur));
    }
  });
  const undo = useMutation(api.combat.undo);
  const reorder = useMutation(api.combat.reorder);
  const endCombat = useMutation(api.combat.endCombat);
  const { run, dialog } = useGameAction();
  const terms = useTerms();

  // La selección sigue al turno: al cambiar de turno se inspecciona a quien actúa.
  const [selection, setSelection] = useState<{ turn: string | undefined; id: string }>({
    turn: undefined,
    id: '',
  });
  const selected: Combatant | undefined =
    (selection.turn === currentId ? combatants.find((c) => c._id === selection.id) : undefined) ??
    combatants.find((c) => c._id === currentId) ??
    combatants[0];

  const [dice, setDice] = useState<DiceRequest | null>(null);
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState<string | null>(null);

  const onNext = useCallback(() => {
    if (currentId === undefined) return;
    void run(() => nextTurn({ encounterId, expectedCombatantId: currentId }));
  }, [run, nextTurn, encounterId, currentId]);

  const undoEventId = view.lastUndoable?.eventId;
  const onUndo = useCallback(() => {
    if (undoEventId === undefined) return;
    void run(() => undo({ encounterId, eventId: undoEventId }));
  }, [run, undo, encounterId, undoEventId]);

  const onReorder = useCallback(
    (order: Combatant['_id'][]) => run(() => reorder({ encounterId, order })),
    [run, reorder, encounterId],
  );
  const onMove = useCallback(
    (id: Combatant['_id'], delta: -1 | 1) => {
      void onReorder(
        moveBy(
          combatants.map((c) => c._id),
          id,
          delta,
        ),
      );
    },
    [onReorder, combatants],
  );

  // Atajos: N siguiente turno, Ctrl/Cmd+Z deshacer. No dentro de campos ni con un diálogo abierto.
  useEffect(() => {
    if (!inRounds) return;
    const onKey = (e: KeyboardEvent) => {
      if (dice !== null || ending || isTyping(e.target)) return;
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === 'z' && !e.shiftKey && !e.altKey) {
          e.preventDefault();
          onUndo();
        }
        return;
      }
      if (e.altKey || e.shiftKey) return;
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        onNext();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inRounds, dice, ending, onNext, onUndo]);

  const targets: DiceTarget[] = useMemo(
    () =>
      combatants.map((c) => ({
        id: c._id,
        name: c.name,
        kind: c.kind,
        hidden: c.hidden,
        defeated: c.defeated || c.dead === true || c.retired === true,
      })),
    [combatants],
  );

  async function onEnd() {
    setEndError(null);
    try {
      await endCombat({ encounterId });
      navigate(backTo, { replace: true });
    } catch (e) {
      setEndError(errorMessage(e));
    }
  }

  if (view.encounter.status === 'ended') return <Navigate to={backTo} replace />;

  return (
    <main className={styles.page}>
      <Scene />
      <div className={styles.master}>
        <header className={styles.head}>
          <div className={styles.headText}>
            <Link to={backTo} className={styles.backLink}>
              ← {campaignName}
            </Link>
            <h1 className={styles.h1}>{view.encounter.name}</h1>
          </div>
          <span className={styles.shortcuts} tabIndex={0} title={SHORTCUTS_TITLE}>
            Atajos de teclado
          </span>
          <button
            type="button"
            className={`${ui.btn} ${ui.danger}`}
            onClick={() => setEnding(true)}
          >
            Terminar combate
          </button>
        </header>

        {inRounds ? (
          <TurnBar
            view={view}
            selectedId={selected?._id ?? ''}
            onSelect={(id) => setSelection({ turn: currentId, id })}
            onNext={onNext}
            onUndo={onUndo}
            onReorder={onReorder}
          />
        ) : null}

        <div className={styles.mgrid}>
          {inRounds ? (
            selected !== undefined ? (
              <Inspect
                key={selected._id}
                view={view}
                combatant={selected}
                onDice={setDice}
                onMove={onMove}
              />
            ) : null
          ) : (
            <InitiativePhase view={view} />
          )}
          <div className={styles.rcol}>
            <Bestiary encounterId={encounterId} />
            <CombatLog encounterId={encounterId} />
          </div>
        </div>
      </div>

      {dice !== null ? (
        <DiceModal
          key={`${dice.actor.id}-${dice.title}`}
          encounterId={encounterId}
          request={dice}
          targets={targets}
          onClose={() => setDice(null)}
        />
      ) : null}
      {ending ? (
        <ConfirmDialog
          title="Terminar el combate"
          text={`Se quitan los estados con duración en rondas o turnos y los personajes conservan sus ${terms.hp}. Los monstruos derrotados quedan en el registro.`}
          confirmLabel="Terminar combate"
          busyLabel="Terminando…"
          error={endError}
          onConfirm={onEnd}
          onCancel={() => {
            setEnding(false);
            setEndError(null);
          }}
        />
      ) : null}
      {dialog}
    </main>
  );
}
