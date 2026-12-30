import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { useCombatPhrases } from '../content/phrases/combat';
import { useTerms } from '../content/terms';
import { Token } from '../tokens/Token';
import { Icon } from '../ui/icons';
import ui from '../ui/ui.module.css';
import { HpBar } from './HpBar';
import {
  isOut,
  moveBy,
  moveTo,
  sameOrder,
  statusOf,
  type Combatant,
  type MasterView,
} from './model';
import { inLang, primaryName, shortNames } from './names';
import styles from './combat.module.css';

const LONG_PRESS_MS = 350;
const DRAG_PX = 6;

type Props = {
  view: MasterView;
  selectedId: string;
  onSelect: (id: Combatant['_id']) => void;
  onNext: () => void;
  onUndo: () => void;
  /** Guarda el orden completo (arrastre o Alt + flechas). */
  onReorder: (order: Combatant['_id'][]) => Promise<unknown> | void;
};

type DragState = {
  id: Combatant['_id'];
  pointerId: number;
  x: number;
  y: number;
  touch: boolean;
  started: boolean;
  timer?: ReturnType<typeof setTimeout>;
};

/** A. Barra de turno (DISENO §7): ronda, franja de iniciativa, Deshacer y Siguiente turno. */
export function TurnBar({ view, selectedId, onSelect, onNext, onUndo, onReorder }: Props) {
  const { encounter, combatants, lastUndoable } = view;
  const stripRef = useRef<HTMLOListElement>(null);
  const drag = useRef<DragState | null>(null);
  const previewRef = useRef<Combatant['_id'][] | null>(null);
  const suppressClick = useRef(false);
  const [preview, setPreview] = useState<Combatant['_id'][] | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const serverOrder = useMemo(() => combatants.map((c) => c._id), [combatants]);
  const byId = useMemo(() => new Map(combatants.map((c) => [c._id, c])), [combatants]);
  const shown = (preview ?? serverOrder).map((id) => byId.get(id)).filter((c) => c !== undefined);
  const currentId = encounter.currentCombatantId;
  const t = useTerms();
  const p = useCombatPhrases();
  const short = useMemo(() => shortNames(combatants, t), [combatants, t]);

  // Mantiene visible a quien tiene el turno.
  useEffect(() => {
    const el = stripRef.current?.querySelector<HTMLElement>('[data-current="true"]');
    el?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [currentId]);

  // En pantallas táctiles, tras la pulsación larga el dedo arrastra en vez de desplazar.
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const stop = (e: TouchEvent) => {
      if (drag.current?.started) e.preventDefault();
    };
    strip.addEventListener('touchmove', stop, { passive: false });
    return () => strip.removeEventListener('touchmove', stop);
  }, []);

  function setOrder(order: Combatant['_id'][] | null) {
    previewRef.current = order;
    setPreview(order);
  }

  function begin(d: DragState) {
    d.started = true;
    clearTimeout(d.timer);
    stripRef.current?.setPointerCapture?.(d.pointerId);
    setDraggingId(d.id);
    setOrder(previewRef.current ?? serverOrder);
  }

  function end(commit: boolean) {
    const d = drag.current;
    drag.current = null;
    if (d === null) return;
    clearTimeout(d.timer);
    if (!d.started) return;
    suppressClick.current = true;
    setTimeout(() => (suppressClick.current = false), 0);
    setDraggingId(null);
    const order = previewRef.current;
    if (commit && order !== null && !sameOrder(order, serverOrder)) {
      void Promise.resolve(onReorder(order)).finally(() => setOrder(null));
    } else {
      setOrder(null);
    }
  }

  function onPointerDown(e: ReactPointerEvent<HTMLOListElement>) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const item = (e.target as HTMLElement).closest<HTMLElement>('[data-cid]');
    if (item === null) return;
    const touch = e.pointerType === 'touch';
    const d: DragState = {
      id: item.dataset.cid as Combatant['_id'],
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      touch,
      started: false,
    };
    // Con el dedo hace falta una pulsación larga: un arrastre corto desplaza la franja.
    if (touch) d.timer = setTimeout(() => drag.current === d && begin(d), LONG_PRESS_MS);
    drag.current = d;
  }

  function onPointerMove(e: ReactPointerEvent<HTMLOListElement>) {
    const d = drag.current;
    if (d === null || e.pointerId !== d.pointerId) return;
    if (!d.started) {
      const far = Math.hypot(e.clientX - d.x, e.clientY - d.y) > DRAG_PX;
      if (!far) return;
      if (d.touch) {
        // Se movió antes de la pulsación larga: es un desplazamiento, no un arrastre.
        clearTimeout(d.timer);
        drag.current = null;
        return;
      }
      begin(d);
    }
    const items = stripRef.current?.querySelectorAll<HTMLElement>('[data-cid]');
    const order = previewRef.current ?? serverOrder;
    for (const el of items ?? []) {
      const r = el.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right) {
        const over = el.dataset.cid as Combatant['_id'];
        if (over !== d.id) setOrder(moveTo(order, d.id, order.indexOf(over)));
        break;
      }
    }
  }

  function onKey(e: KeyboardEvent<HTMLButtonElement>, id: Combatant['_id']) {
    if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    void onReorder(moveBy(serverOrder, id, e.key === 'ArrowLeft' ? -1 : 1));
  }

  const undoText = lastUndoable === null ? null : inLang(t, lastUndoable.text, lastUndoable.textEn);
  const portrait = (on: boolean) => (on ? 72 : 56);

  return (
    <section className={`${styles.panel} ${styles.tbar}`} aria-label={p.turnSection}>
      <div className={styles.med}>
        <small>{t.round}</small>
        <b>{encounter.round}</b>
      </div>
      <ol
        ref={stripRef}
        className={styles.strip}
        aria-label={p.initiativeOrder}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => end(true)}
        onPointerCancel={() => end(false)}
      >
        {shown.map((c) => {
          const on = c._id === currentId;
          const status = statusOf(c);
          const out = isOut(c);
          const { head, tag } = short.get(c._id)!;
          return (
            <li key={c._id} data-cid={c._id} data-current={on} className={styles.siItem}>
              <button
                type="button"
                className={[
                  styles.si,
                  c._id === selectedId ? styles.sel : '',
                  c.hidden ? styles.siHid : '',
                  draggingId === c._id ? styles.dragging : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-pressed={c._id === selectedId}
                aria-current={on ? 'true' : undefined}
                aria-label={
                  p.chip(primaryName(t, c), on, c.hidden, status) +
                  (c.reactionUsed ? p.reactionUsedSuffix : '')
                }
                title={p.chipTitle}
                onClick={() => {
                  if (!suppressClick.current) onSelect(c._id);
                }}
                onKeyDown={(e) => onKey(e, c._id)}
              >
                <span className={styles.chev}>
                  {on ? <Icon name="chevronDown" size={20} /> : null}
                </span>
                <span className={styles.portrait}>
                  <Token
                    token={c.tokenView}
                    size={portrait(on)}
                    current={on}
                    hidden={c.hidden}
                    defeated={out}
                  />
                  {c.hidden ? (
                    <span className={styles.badge} aria-hidden="true">
                      <Icon name="eyeOff" size={14} />
                    </span>
                  ) : status === 'defeated' || status === 'dead' ? (
                    <span className={styles.badge} aria-hidden="true">
                      <Icon name="skull" size={14} />
                    </span>
                  ) : null}
                  {c.reactionUsed ? (
                    <span
                      className={`${styles.badge} ${styles.badgeReaction}`}
                      title={p.reactionUsed}
                      aria-hidden="true"
                    >
                      <Icon name="bolt" size={14} />
                    </span>
                  ) : null}
                </span>
                <span className={styles.nm}>
                  <span className={styles.nmHead}>{head}</span>
                  {tag ? <span className={styles.nmTag}>{tag}</span> : null}
                </span>
                <HpBar hp={c.hp} hpMax={c.hpMax} />
                {status === 'retired' ? (
                  <span className={styles.siNote}>{p.status.retired}</span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ol>
      <div className={styles.tact}>
        <button
          type="button"
          className={`${ui.btn} ${styles.sq}`}
          aria-label={p.undo}
          aria-keyshortcuts="Control+Z Meta+Z"
          title={undoText ?? p.nothingToUndo}
          disabled={lastUndoable === null}
          onClick={onUndo}
        >
          <Icon name="undo" />
        </button>
        <button
          type="button"
          className={`${ui.btn} ${ui.primary} ${styles.big}`}
          aria-keyshortcuts="N"
          title={p.nextTurnTitle}
          disabled={currentId === undefined}
          onClick={onNext}
        >
          {p.nextTurn}
        </button>
      </div>
    </section>
  );
}
