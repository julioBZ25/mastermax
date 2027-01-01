import { useMutation, useQuery } from 'convex/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { useAreaMasterPhrases } from '../content/phrases/areaMaster';
import { useCombatPhrases } from '../content/phrases/combat';
import { useTerms } from '../content/terms';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Scene } from '../ui/Scene';
import { ToastProvider } from '../ui/Toast';
import ui from '../ui/ui.module.css';
import { AreaCard } from './area/AreaCard';
import { AreaDialog } from './area/AreaDialog';
import type { AreaDraft, AreaEffect } from './area/contract';
import { Bestiary } from './Bestiary';
import { CombatLog } from './CombatLog';
import { DiceModal, type DiceRequest, type DiceTarget } from './DiceModal';
import { Inspect } from './Inspect';
import { InitiativePhase } from './InitiativePhase';
import { TurnBar } from './TurnBar';
import { afterNextTurn, moveBy, type Combatant, type MasterView } from './model';
import { inLang, primaryName } from './names';
import { reactionStateOf } from './reaction';
import { errorText, useGameAction } from './useGameAction';
import styles from './combat.module.css';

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
  const p = useCombatPhrases();

  if (info === undefined) {
    return (
      <main className={styles.page}>
        <p role="status" className={ui.text}>
          {p.loading}
        </p>
      </main>
    );
  }
  if (info === null) {
    return (
      <main className={styles.page}>
        <div className={styles.notice}>
          <p role="alert" className={ui.error}>
            {p.notFound}
          </p>
          <Link to={`/campanas/${campaignId}`} className={ui.btn}>
            {p.backToCampaign}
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
          <h1 className={styles.h2}>{p.combatEnded}</h1>
          <Link to={back} className={`${ui.btn} ${ui.primary}`}>
            {p.backToEncounter}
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
  const p = useCombatPhrases();
  if (view === undefined) {
    return (
      <main className={styles.page}>
        <p role="status" className={ui.text}>
          {p.loadingCombat}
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
  const p = useCombatPhrases();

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
  const areaP = useAreaMasterPhrases();
  const effect: AreaEffect | null = view.area ?? null;
  // Diálogo de área abierto; sin borrador enseña el efecto de la consulta.
  const [area, setArea] = useState<{ draft: AreaDraft | null } | null>(null);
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
      if (dice !== null || area !== null || ending || isTyping(e.target)) return;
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
  }, [inRounds, dice, area, ending, onNext, onUndo]);

  const targets: DiceTarget[] = useMemo(
    () =>
      combatants.map((c) => ({
        id: c._id,
        name: primaryName(terms, c),
        kind: c.kind,
        hidden: c.hidden,
        defeated: c.defeated || c.dead === true || c.retired === true,
        token: c.tokenView,
        stats: { ac: c.ac, hp: c.hp, hpMax: c.hpMax },
      })),
    [combatants, terms],
  );

  // Fuera de su turno, atacar puede gastar la reacción (§6.11).
  const reactionFor = (id: string | undefined) => {
    const c = combatants.find((x) => x._id === id);
    return inRounds && c !== undefined && c._id !== currentId ? reactionStateOf(c) : undefined;
  };
  const diceReaction = reactionFor(dice?.actor.id);

  // La tirada de un personaje usa el diálogo de dados; al cerrarlo vuelve el de área.
  function onRollSave(combatantId: Combatant['_id']) {
    const c = combatants.find((x) => x._id === combatantId);
    if (effect === null || c === undefined) return;
    const title = effect.name ?? areaP.fallbackName;
    setArea({ draft: null });
    setDice({
      type: 'areaSave',
      actor: { id: c._id, name: primaryName(terms, c) },
      title,
      displayTitle: inLang(terms, title, effect.nameEn),
      effectId: effect._id,
      ability: effect.saveAbility,
      dc: effect.dc ?? undefined,
    });
  }

  async function onEnd() {
    setEndError(null);
    try {
      await endCombat({ encounterId });
      navigate(backTo, { replace: true });
    } catch (e) {
      setEndError(errorText(e, p));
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
          <span className={styles.shortcuts} tabIndex={0} title={p.shortcutsList}>
            {p.shortcuts}
          </span>
          <button
            type="button"
            className={`${ui.btn} ${ui.danger}`}
            onClick={() => setEnding(true)}
          >
            {p.endCombat}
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

        {effect !== null ? (
          <AreaCard effect={effect} onOpen={() => setArea({ draft: null })} />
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
                onArea={(draft) => setArea({ draft })}
                onViewArea={() => setArea({ draft: null })}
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
          master
          reaction={diceReaction}
          onClose={() => setDice(null)}
        />
      ) : null}
      {area !== null && dice === null ? (
        <AreaDialog
          encounterId={encounterId}
          draft={area.draft}
          effect={effect}
          targets={targets}
          master
          reaction={reactionFor(area.draft?.casterId)}
          onRollSave={onRollSave}
          onClose={() => setArea(null)}
        />
      ) : null}
      {ending ? (
        <ConfirmDialog
          title={p.endTitle}
          text={p.endText}
          confirmLabel={p.endCombat}
          cancelLabel={p.cancel}
          busyLabel={p.ending}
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
