import { useMutation, useQuery } from 'convex/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { useCombatPhrases } from '../../content/phrases/combat';
import { useTerms } from '../../content/terms';
import { AreaCard } from '../area/AreaCard';
import { AreaDialog } from '../area/AreaDialog';
import { AreaSaveCard } from '../area/AreaSaveCard';
import type { AreaDraft, AreaEffect } from '../area/contract';
import { ToastProvider } from '../../ui/Toast';
import { DiceModal, type DiceRequest } from '../DiceModal';
import { inLang, primaryName } from '../names';
import { reactionStateOf } from '../reaction';
import { useGameAction } from '../useGameAction';
import { GuideCard } from './GuideCard';
import { afterEndTurn, diceTargets, findMe, pendingOf, turnState, type PlayerView } from './model';
import { ActionsTab, SheetTab, SpellsTab, TableTab } from './Tabs';
import { Conditions, HpControl, Hero, InitiativeCard, MiniStrip, Pending, TurnRibbon } from './Top';
import styles from './player.module.css';

/** Cuánto se ve el aviso "Deshacer" tras una acción propia (DISENO §9). */
export const UNDO_CHIP_MS = 5000;
/** Vibración al empezar tu turno (ESPECIFICACION §4.6). */
export const TURN_VIBRATION_MS = 200;

const TABS = ['acc', 'hech', 'mesa', 'hoja'] as const;
type Tab = (typeof TABS)[number];

/**
 * La vista de combate del jugador (T11, ESPECIFICACION §5, DISENO §8). Solo usa `playerView`
 * y `playerLog`: lo oculto nunca llega aquí (§7). Pantalla completa, columna única.
 */
export function PlayerCombat({ encounterId }: { encounterId: Id<'encounters'> }) {
  return (
    <ToastProvider>
      <Loaded encounterId={encounterId} />
    </ToastProvider>
  );
}

function Loaded({ encounterId }: { encounterId: Id<'encounters'> }) {
  const view = useQuery(api.combat.playerView, { encounterId });
  const p = useCombatPhrases();
  if (view === undefined) {
    return (
      <main className={styles.screen}>
        <p role="status" className={styles.notice}>
          {p.loadingCombat}
        </p>
      </main>
    );
  }
  if (view === null) {
    return (
      <main className={styles.screen}>
        <p role="status" className={styles.notice}>
          {p.notStarted}
        </p>
      </main>
    );
  }
  return <Screen view={view} encounterId={encounterId} />;
}

function Screen({ view, encounterId }: { view: PlayerView; encounterId: Id<'encounters'> }) {
  const me = findMe(view);
  const t = useTerms();
  const p = useCombatPhrases();
  const sheetDoc = useQuery(
    api.characters.get,
    me?.characterId !== undefined ? { characterId: me.characterId } : 'skip',
  );
  // `null` = no se pudo leer la hoja: las pestañas se quedan en "Cargando".
  const sheet = sheetDoc ?? undefined;
  const log = useQuery(api.combat.playerLog, { encounterId });
  const nextTurn = useMutation(api.combat.nextTurn).withOptimisticUpdate((store, args) => {
    // Interfaz optimista (§10.3): solo mi propio paso de turno; el servidor corrige lo demás.
    const cur = store.getQuery(api.combat.playerView, { encounterId: args.encounterId });
    if (cur !== undefined && cur !== null) {
      store.setQuery(api.combat.playerView, { encounterId: args.encounterId }, afterEndTurn(cur));
    }
  });
  const undo = useMutation(api.combat.undo);
  const { run, dialog } = useGameAction();

  const [tab, setTab] = useState<Tab>('acc');
  const [dice, setDice] = useState<{ n: number; request: DiceRequest } | null>(null);
  const diceCount = useRef(0);
  const openDice = useCallback((request: DiceRequest) => {
    diceCount.current += 1;
    setDice({ n: diceCount.current, request });
  }, []);

  // Diálogo de área (§6.12): con `draft` al lanzar; sin él, el efecto abierto de la consulta.
  const [area, setArea] = useState<{ draft: AreaDraft | null } | null>(null);
  const openArea = (draft: AreaDraft) => setArea({ draft });
  const effect = view.area ?? null;
  const managed = effect?.canManage === true ? effect : null;
  const myPendingSaves = (effect?.targets ?? []).filter((x) => x.isMine && x.status === 'pending');
  const nameOf = (id: string) => view.combatants.find((c) => c._id === id)?.name ?? '';
  function openSave(from: AreaEffect, id: Id<'combatants'>) {
    const ability = from.saveAbility;
    openDice({
      type: 'areaSave',
      actor: { id, name: nameOf(id) },
      // Sin nombre (lo provoca un monstruo, §6.12) solo se dice qué salvación es.
      title:
        from.name === null
          ? p.abilitySave(t.ability(ability) ?? ability)
          : inLang(t, from.name, from.nameEn),
      effectId: from._id,
      ability,
      dc: from.dc ?? undefined,
    });
  }
  function closeDice() {
    setDice(null);
    // Si el efecto se cerró mientras tiraba, no queda nada que volver a enseñar.
    if (area !== null && area.draft === null && managed === null) setArea(null);
  }

  const state = turnState(view, me);
  const isMine = state === 'mine';

  // Vibración al EMPEZAR mi turno (no al abrir la pantalla en mitad de él).
  const wasMine = useRef<boolean | null>(null);
  useEffect(() => {
    if (wasMine.current === false && isMine && typeof navigator.vibrate === 'function') {
      navigator.vibrate(TURN_VIBRATION_MS);
    }
    wasMine.current = isMine;
  }, [isMine]);

  // "Deshacer" 5 s tras mi acción: aparece cuando mi acción es lo último y la versión cambia.
  const version = view.encounter.version;
  const [armed, setArmed] = useState<number | null>(null);
  const [expired, setExpired] = useState<number | null>(null);
  if (view.canUndo && armed !== version) setArmed(version);
  useEffect(() => {
    if (armed === null) return;
    const t = setTimeout(() => setExpired(armed), UNDO_CHIP_MS);
    return () => clearTimeout(t);
  }, [armed]);
  const chip = view.canUndo && armed === version && expired !== version;

  const onUndo = useCallback(() => void run(() => undo({ encounterId })), [run, undo, encounterId]);
  const targets = useMemo(() => diceTargets(view, t), [view, t]);

  const diceModal =
    dice === null ? null : (
      <DiceModal
        key={dice.n}
        encounterId={encounterId}
        request={dice.request}
        targets={targets}
        // Fuera de mi turno (también el de un enemigo oculto), atacar puede gastar la reacción.
        reaction={
          me !== undefined && view.encounter.round >= 1 && state !== 'mine'
            ? reactionStateOf(me)
            : undefined
        }
        onClose={closeDice}
      />
    );

  if (me === undefined) {
    return (
      <main className={styles.screen}>
        <TurnRibbon view={view} state={state} />
        <div className={styles.body}>
          <section className={styles.card} role="status">
            <h2 className={styles.cardTitle}>{p.addYou}</h2>
          </section>
          <TableTab view={view} log={log} meId={undefined} onUndo={onUndo} />
        </div>
        {dialog}
      </main>
    );
  }

  const blocked = pendingOf(me).some((q) => q.kind === 'death');
  const setup = state === 'setup';
  const current = view.combatants.find((c) => c._id === view.encounter.currentCombatantId);
  const waiting = view.encounter.enemyTurn
    ? p.waitingEnemies
    : p.waitingFor(current === undefined ? null : primaryName(t, current));
  const canEnd = isMine && !blocked;
  const endLabel = canEnd
    ? p.endTurn
    : isMine
      ? p.rollYourDeathSave
      : setup
        ? p.waitingMaster
        : state === 'passing'
          ? p.passingTurn
          : waiting;

  const tabProps = {
    me,
    sheet,
    blocked,
    openDice,
    openArea,
    inRounds: view.encounter.round >= 1,
    isMine,
  };

  return (
    <main className={styles.screen}>
      <TurnRibbon view={view} state={state} />
      <div className={styles.body}>
        <div className={styles.stack}>
          <MiniStrip view={view} />
          {setup ? <InitiativeCard view={view} me={me} openDice={openDice} /> : null}
          <Hero me={me} sheet={sheet} mine={isMine} />
          <HpControl me={me} />
          <Conditions me={me} inRounds={view.encounter.round >= 1} />
          <Pending me={me} openDice={openDice} />
          {effect === null
            ? null
            : myPendingSaves.map((x) => (
                <AreaSaveCard
                  key={x.combatantId}
                  effect={effect}
                  characterName={nameOf(x.combatantId)}
                  onRoll={() => openSave(effect, x.combatantId)}
                />
              ))}
          {managed === null ? null : (
            <AreaCard effect={managed} onOpen={() => setArea({ draft: null })} />
          )}
        </div>

        <GuideCard me={me} sheet={sheet} state={state} />

        <div className={styles.seg} role="tablist" aria-label={p.sections}>
          {TABS.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              id={`pt-${key}`}
              aria-selected={tab === key}
              aria-controls="pt-panel"
              onClick={() => setTab(key)}
            >
              {p.tabs[key]}
            </button>
          ))}
        </div>
        <div role="tabpanel" id="pt-panel" aria-labelledby={`pt-${tab}`}>
          {tab === 'acc' ? <ActionsTab {...tabProps} /> : null}
          {tab === 'hech' ? <SpellsTab {...tabProps} /> : null}
          {tab === 'mesa' ? <TableTab view={view} log={log} meId={me._id} onUndo={onUndo} /> : null}
          {tab === 'hoja' ? <SheetTab {...tabProps} /> : null}
        </div>
      </div>

      {chip ? (
        <div className={styles.undo}>
          <button type="button" className={styles.undoBtn} onClick={onUndo}>
            {p.undo}
          </button>
        </div>
      ) : null}
      <div className={styles.endbar}>
        <button
          type="button"
          className={styles.endBtn}
          disabled={!canEnd}
          onClick={() => void run(() => nextTurn({ encounterId, expectedCombatantId: me._id }))}
        >
          {endLabel}
        </button>
      </div>

      {/* Mientras se tira una salvación el diálogo de área se quita; vuelve al cerrar. */}
      {area !== null && dice === null ? (
        <AreaDialog
          encounterId={encounterId}
          draft={area.draft}
          effect={managed}
          targets={targets}
          onRollSave={(id) => {
            if (managed === null) return;
            // El efecto ya existe: al volver se enseña el abierto, no el borrador.
            setArea({ draft: null });
            openSave(managed, id);
          }}
          onClose={() => setArea(null)}
        />
      ) : null}
      {diceModal}
      {dialog}
    </main>
  );
}
