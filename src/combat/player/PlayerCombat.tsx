import { useMutation, useQuery } from 'convex/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { ToastProvider } from '../../ui/Toast';
import { DiceModal, type DiceRequest } from '../DiceModal';
import { useGameAction } from '../useGameAction';
import { afterEndTurn, diceTargets, findMe, pendingOf, turnState, type PlayerView } from './model';
import { ActionsTab, SheetTab, SpellsTab, TableTab } from './Tabs';
import { Conditions, HpControl, Hero, InitiativeCard, MiniStrip, Pending, TurnRibbon } from './Top';
import styles from './player.module.css';

/** Cuánto se ve el aviso "Deshacer" tras una acción propia (DISENO §9). */
export const UNDO_CHIP_MS = 5000;
/** Vibración al empezar tu turno (ESPECIFICACION §4.6). */
export const TURN_VIBRATION_MS = 200;

const TABS = [
  ['acc', 'Acciones'],
  ['hech', 'Hechizos'],
  ['mesa', 'Mesa'],
  ['hoja', 'Hoja'],
] as const;
type Tab = (typeof TABS)[number][0];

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
  if (view === undefined) {
    return (
      <main className={styles.screen}>
        <p role="status" className={styles.notice}>
          Cargando el combate…
        </p>
      </main>
    );
  }
  if (view === null) {
    return (
      <main className={styles.screen}>
        <p role="status" className={styles.notice}>
          El combate aún no empieza.
        </p>
      </main>
    );
  }
  return <Screen view={view} encounterId={encounterId} />;
}

function Screen({ view, encounterId }: { view: PlayerView; encounterId: Id<'encounters'> }) {
  const me = findMe(view);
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
  const targets = useMemo(() => diceTargets(view), [view]);

  const diceModal =
    dice === null ? null : (
      <DiceModal
        key={dice.n}
        encounterId={encounterId}
        request={dice.request}
        targets={targets}
        onClose={() => setDice(null)}
      />
    );

  if (me === undefined) {
    return (
      <main className={styles.screen}>
        <TurnRibbon view={view} state={state} />
        <div className={styles.body}>
          <section className={styles.card} role="status">
            <h2 className={styles.cardTitle}>Hay un combate en curso. El Master puede añadirte.</h2>
          </section>
          <TableTab view={view} log={log} meId={undefined} onUndo={onUndo} />
        </div>
        {dialog}
      </main>
    );
  }

  const blocked = pendingOf(me).some((p) => p.kind === 'death');
  const setup = state === 'setup';
  const current = view.combatants.find((c) => c._id === view.encounter.currentCombatantId);
  const waiting = view.encounter.enemyTurn
    ? 'los enemigos'
    : current !== undefined
      ? current.name
      : 'el siguiente';
  const canEnd = isMine && !blocked;
  const endLabel = canEnd
    ? 'Terminar turno'
    : isMine
      ? 'Tira tu salvación contra muerte'
      : setup
        ? 'Esperando al Master'
        : state === 'passing'
          ? 'Pasando el turno…'
          : `Esperando a ${waiting}`;

  const tabProps = { me, sheet, blocked, openDice };

  return (
    <main className={styles.screen}>
      <TurnRibbon view={view} state={state} />
      <div className={styles.body}>
        <div className={styles.stack}>
          <MiniStrip view={view} />
          {setup ? <InitiativeCard view={view} me={me} openDice={openDice} /> : null}
          <Hero me={me} sheet={sheet} mine={isMine} />
          <HpControl me={me} />
          <Conditions me={me} sheet={sheet ?? undefined} />
          <Pending me={me} sheet={sheet ?? undefined} openDice={openDice} />
        </div>

        <div className={styles.seg} role="tablist" aria-label="Secciones">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              id={`pt-${key}`}
              aria-selected={tab === key}
              aria-controls="pt-panel"
              onClick={() => setTab(key)}
            >
              {label}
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
            Deshacer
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

      {diceModal}
      {dialog}
    </main>
  );
}
