import { useMutation } from 'convex/react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { diceOnlyRange, validatePhysicalDamage } from '../../../convex/rules/dice';
import { normalizeDamage } from '../../../convex/rules/sheet';
import { useAreaPhrases } from '../../content/phrases/area';
import { damageTypeName, useCombatPhrases } from '../../content/phrases/combat';
import { useTerms } from '../../content/terms';
import { Token } from '../../tokens/Token';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { WithHelp } from '../../ui/Glossary';
import ui from '../../ui/ui.module.css';
import type { DiceTarget } from '../DiceModal';
import dice from '../dice.module.css';
import { useReactionChoice } from '../reaction';
import { ReactionRow } from '../ReactionRow';
import { errorText } from '../useGameAction';
import styles from './area.module.css';
import type { AreaApplied, AreaDialogProps, AreaDraft, AreaEffect, AreaTarget } from './contract';
import { effectName } from './names';

type Results = {
  /** Al aplicar, el efecto sale de la consulta: se guarda para el título. */
  effect: AreaEffect;
  onSave: 'half' | 'none';
  rows: (AreaApplied & { target: DiceTarget | undefined })[];
};

/**
 * ¿El efecto abierto es el de este diálogo? Sin borrador, cualquiera. Con borrador, el recién
 * creado o el que coincide en quien lanza y nombre (diálogo remontado). Otro efecto abierto no
 * pisa lo que se está eligiendo.
 */
const isOurs = (effect: AreaEffect, draft: AreaDraft | null, createdId: string | null) =>
  draft === null ||
  effect._id === createdId ||
  (effect.casterId === draft.casterId && effect.name === draft.name.trim().slice(0, 60));

/** Diálogo de efectos de área (§6.12, DISENO §10.1): objetivos, daño, salvaciones y aplicar. */
export function AreaDialog({
  draft,
  effect,
  targets,
  master = false,
  reaction,
  onRollSave,
  onClose,
}: AreaDialogProps) {
  const t = useTerms();
  const p = useAreaPhrases();
  const combat = useCombatPhrases();
  const titleId = useId();
  const createArea = useMutation(api.combat.createArea);
  const setAreaSave = useMutation(api.combat.setAreaSave);
  const applyArea = useMutation(api.combat.applyArea);
  const cancelArea = useMutation(api.combat.cancelArea);
  const reactionChoice = useReactionChoice(reaction);

  const [selected, setSelected] = useState<Id<'combatants'>[]>([]);
  const [step, setStep] = useState<'targets' | 'damage'>('targets');
  const [formula, setFormula] = useState(draft?.formula ?? '');
  const [onSave, setOnSave] = useState(draft?.onSave ?? 'half');
  const [physical, setPhysical] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  // El primer efecto propio que se vio: si desaparece o cambia, ya no está.
  const [boundId, setBoundId] = useState<string | null>(null);
  const [results, setResults] = useState<Results | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);

  const current =
    effect !== null &&
    (boundId === null ? isOurs(effect, draft, createdId) : effect._id === boundId)
      ? effect
      : null;
  if (current !== null && boundId === null) setBoundId(current._id);

  const phase: 'targets' | 'damage' | 'saves' | 'loading' | 'done' | 'gone' = (() => {
    if (results !== null) return 'done';
    if (current !== null) return 'saves';
    if (busy && boundId !== null) return 'loading';
    if (closing) return 'loading';
    if (boundId !== null || draft === null) return 'gone';
    if (createdId !== null) return 'loading';
    return step;
  })();

  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    // Con otro diálogo encima (dados, confirmación, glosario), Escape es para él.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const open = document.querySelectorAll('[role="dialog"]');
      if (open[open.length - 1] === rootRef.current) closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Cada fase empieza con el foco en su control principal.
  useEffect(() => {
    rootRef.current?.querySelector<HTMLElement>('[data-focus]:not(:disabled)')?.focus();
  }, [phase]);

  const shown = current ?? results?.effect ?? null;
  const casterId = draft?.casterId ?? shown?.casterId ?? null;
  const caster = targets.find((x) => x.id === casterId);
  const find = (id: Id<'combatants'>) => targets.find((x) => x.id === id);
  const nameOf = (target: DiceTarget | undefined) => target?.name ?? p.creature;

  const title = draft?.displayName ?? (shown ? effectName(shown, t.lang) : null) ?? p.areaEffect;
  const casterName = draft?.casterName ?? caster?.name;

  const ability = draft?.saveAbility ?? current?.saveAbility;
  const dc = draft ? draft.dc : current?.dc;
  const saveLine =
    ability === undefined ? null : (
      <p className={dice.res}>
        {p.abilitySave(t.ability(ability) ?? '')}
        {dc === null || dc === undefined ? '' : ` · ${t.dc} ${dc}`}
      </p>
    );
  const saveHeading =
    saveLine === null || master ? saveLine : <WithHelp term="savingThrow">{saveLine}</WithHelp>;

  /* ---------- paso 1: objetivos ---------- */

  const options = targets.filter((x) => x.defeated !== true && x.id !== casterId);
  const casterKind = caster?.kind ?? 'pc';
  const self = caster && caster.defeated !== true ? [caster] : [];
  const groups = [
    { label: combat.enemies, list: options.filter((o) => o.kind !== casterKind) },
    { label: combat.allies, list: [...options.filter((o) => o.kind === casterKind), ...self] },
  ];
  const firstId = groups.flatMap((g) => g.list)[0]?.id;
  // Alguien elegido puede caer con el diálogo abierto: deja de contar.
  const chosen = selected.filter((id) => [...options, ...self].some((o) => o.id === id));

  const toggle = (id: Id<'combatants'>) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  /* ---------- paso 2: daño ---------- */

  const normalized = normalizeDamage(formula);
  const damageType = draft?.damageType ? damageTypeName(t, draft.damageType) : '';
  const reactionRow =
    reaction === undefined ? null : (
      <ReactionRow
        state={reaction}
        master={master}
        checked={reactionChoice.checked}
        onChange={reactionChoice.setChecked}
      />
    );

  async function create(source: 'app' | 'physical') {
    if (draft === null) return;
    setError(null);
    if (normalized === null) {
      setError(p.invalidFormula);
      return;
    }
    let physicalTotal: number | undefined;
    if (source === 'physical') {
      const sum = physical.trim() === '' ? NaN : Number(physical);
      // La regla responde en español: el aviso se arma en el idioma elegido.
      if (validatePhysicalDamage(normalized, sum, false) !== null) {
        const range = diceOnlyRange(normalized)!;
        setError(combat.diceSumRange(range.min, range.max));
        return;
      }
      physicalTotal = sum;
    }
    setBusy(true);
    try {
      const r = await createArea({
        casterId: draft.casterId,
        name: draft.name,
        nameEn: draft.nameEn,
        saveAbility: draft.saveAbility,
        dc: draft.dc,
        formula: normalized,
        damageType: draft.damageType,
        onSave,
        targetIds: chosen,
        physicalTotal,
        useReaction: reaction === undefined ? undefined : reactionChoice.send,
      });
      setCreatedId(r.effectId);
    } catch (e) {
      setError(errorText(e, combat));
    } finally {
      setBusy(false);
    }
  }

  /* ---------- paso 3: salvaciones ---------- */

  async function attempt(fn: () => Promise<unknown>) {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e, combat));
    } finally {
      setBusy(false);
    }
  }

  const apply = (open: AreaEffect) =>
    attempt(async () => {
      const rule = open.damage?.onSave ?? onSave;
      const r = await applyArea({ effectId: open._id });
      setResults({
        effect: open,
        onSave: rule,
        rows: r.applied.map((a) => ({ ...a, target: find(a.combatantId) })),
      });
    });

  async function cancel() {
    if (current === null) return;
    setConfirmError(null);
    setClosing(true);
    try {
      await cancelArea({ effectId: current._id });
      onClose();
    } catch (e) {
      setClosing(false);
      setConfirmError(errorText(e, combat));
    }
  }

  const word = (status: AreaTarget['status']) =>
    status === 'pending' ? p.waiting : status === 'success' ? p.success : p.fail;
  const tone = (status: AreaTarget['status']) =>
    status === 'pending' ? dice.meta : status === 'success' ? dice.good : dice.bad;

  const saveRow = (row: AreaTarget, open: AreaEffect, first: boolean) => {
    const target = find(row.combatantId);
    const name = nameOf(target);
    const canRoll =
      row.status === 'pending' && (master ? target?.kind === 'pc' : row.isMine === true);
    return (
      <li key={row.combatantId} className={styles.row}>
        <Token token={target?.token} size={32} hidden={target?.hidden} />
        <span className={styles.name}>
          {name}
          {target?.hidden ? combat.hiddenSuffix : ''}
        </span>
        <span className={`${styles.status} ${tone(row.status)}`} role="status">
          {word(row.status)}
        </span>
        {canRoll || master ? (
          <div className={styles.actions}>
            {master && row.roll ? (
              <span className={dice.meta}>
                {row.roll.autoFail
                  ? p.autoFail
                  : row.roll.total === undefined
                    ? ''
                    : p.total(row.roll.total)}
              </span>
            ) : null}
            {canRoll ? (
              <button
                type="button"
                className={`${ui.btn} ${ui.primary}`}
                data-focus={first ? '' : undefined}
                aria-label={p.rollFor(name)}
                onClick={() => onRollSave(row.combatantId)}
              >
                {p.roll}
              </button>
            ) : null}
            {master
              ? ([true, false] as const).map((success) => (
                  <button
                    key={String(success)}
                    type="button"
                    className={`${ui.btn} ${styles.override}`}
                    aria-label={success ? p.markSuccess(name) : p.markFail(name)}
                    aria-pressed={row.status === (success ? 'success' : 'fail')}
                    disabled={busy}
                    onClick={() =>
                      void attempt(() =>
                        setAreaSave({
                          effectId: open._id,
                          combatantId: row.combatantId,
                          success,
                        }),
                      )
                    }
                  >
                    {success ? p.success : p.fail}
                  </button>
                ))
              : null}
          </div>
        ) : null}
      </li>
    );
  };

  const outcome = (a: AreaApplied, rule: 'half' | 'none') => {
    if (a.skipped) return p.skipped;
    if (a.dealt !== null) return a.dealt === 0 ? p.takesNone : p.takes(a.dealt);
    if (!a.success) return p.takesFull;
    return rule === 'half' ? p.takesHalf : p.takesNone;
  };

  const closeButton = (label: string, focus = false): ReactNode => (
    <button type="button" className={ui.btn} data-focus={focus ? '' : undefined} onClick={onClose}>
      {label}
    </button>
  );

  const errorLine = error ? (
    <p role="alert" className={ui.error}>
      {error}
    </p>
  ) : null;

  return (
    <div className={dice.backdrop}>
      <div
        ref={rootRef}
        className={dice.dlg}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className={`${dice.dlgIn} ${phase === 'targets' ? styles.withFooter : ''}`}>
          {casterName ? <div className={dice.meta}>{casterName}</div> : null}
          <h3 id={titleId} className={dice.title}>
            {title}
          </h3>

          {phase === 'targets' ? (
            <>
              <h4 className={dice.h4}>{combat.whoAffected}</h4>
              {firstId === undefined ? <p className={dice.note}>{p.nobody}</p> : null}
              {groups.map(({ label, list }) =>
                list.length === 0 ? null : (
                  <div key={label} className={dice.targets} role="group" aria-label={label}>
                    <h5 className={dice.groupName}>{label}</h5>
                    {list.map((o) => {
                      const on = chosen.includes(o.id);
                      return (
                        <button
                          key={o.id}
                          type="button"
                          role="checkbox"
                          aria-checked={on}
                          data-focus={o.id === firstId ? '' : undefined}
                          className={`${dice.target} ${on ? styles.on : ''}`}
                          onClick={() => toggle(o.id)}
                        >
                          <span className={styles.box} aria-hidden="true">
                            {on ? '✓' : ''}
                          </span>
                          <Token token={o.token} size={32} hidden={o.hidden} />
                          <span className={dice.targetName}>
                            {o.name}
                            {o.id === casterId ? p.casterSuffix : ''}
                          </span>{' '}
                          <span className={dice.meta}>
                            {o.stats
                              ? combat.targetStats(o.stats.ac, o.stats.hp, o.stats.hpMax)
                              : o.status}
                            {o.hidden ? combat.hiddenSuffix : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ),
              )}
              <div className={styles.footer}>
                <button
                  type="button"
                  className={`${ui.btn} ${ui.primary}`}
                  disabled={chosen.length === 0}
                  onClick={() => setStep('damage')}
                >
                  {p.next(chosen.length)}
                </button>
                {closeButton(p.cancel, firstId === undefined)}
              </div>
            </>
          ) : null}

          {phase === 'damage' && draft !== null ? (
            <>
              {saveHeading}
              <label className={styles.field}>
                <span>
                  {p.damageDice}
                  {damageType ? ` · ${damageType}` : ''}
                </span>
                <input
                  className={ui.input}
                  value={formula}
                  aria-invalid={normalized === null}
                  onChange={(e) => {
                    setFormula(e.target.value);
                    setError(null);
                  }}
                />
              </label>
              {normalized === null ? <p className={dice.note}>{p.invalidFormula}</p> : null}
              {draft.scaled === null ? (
                <p className={dice.note}>{draft.scalingNote ?? p.scalingUnknown}</p>
              ) : null}
              <p className={dice.note}>{p.onSaveLabel}</p>
              <div
                className={`${dice.modes} ${styles.two}`}
                role="group"
                aria-label={p.onSaveLabel}
              >
                {(['half', 'none'] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={`${dice.mode} ${onSave === value ? dice.modeOn : ''}`}
                    aria-pressed={onSave === value}
                    onClick={() => setOnSave(value)}
                  >
                    {p[value]}
                  </button>
                ))}
              </div>
              {reactionRow}
              <div className={dice.opts}>
                <div className={dice.opt}>
                  <p>{combat.appRolls}</p>
                  <button
                    type="button"
                    data-focus=""
                    className={`${ui.btn} ${ui.primary}`}
                    disabled={busy || normalized === null}
                    onClick={() => void create('app')}
                  >
                    {combat.rollDamageInApp}
                  </button>
                </div>
                <div className={dice.opt}>
                  <p>{combat.myDice}</p>
                  <input
                    className={ui.input}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    placeholder={combat.diceSum}
                    aria-label={combat.diceSumAria}
                    value={physical}
                    onChange={(e) => setPhysical(e.target.value)}
                  />
                  <button
                    type="button"
                    className={ui.btn}
                    disabled={busy || normalized === null}
                    onClick={() => void create('physical')}
                  >
                    {combat.usePhysicalDice}
                  </button>
                </div>
              </div>
              {errorLine}
              <div className={dice.closeRow}>
                <button type="button" className={ui.btn} onClick={() => setStep('targets')}>
                  {p.back}
                </button>
                {closeButton(p.cancel)}
              </div>
            </>
          ) : null}

          {phase === 'saves' && current !== null ? (
            <>
              {saveHeading}
              {current.damage ? (
                <p className={dice.res}>
                  {p.damageLine(
                    current.damage.total,
                    current.damage.damageType ? damageTypeName(t, current.damage.damageType) : '',
                  )}{' '}
                  <span className={dice.meta}>
                    ({current.damage.formula} · {p.ifSaves(p[current.damage.onSave])})
                  </span>
                </p>
              ) : null}
              <ul className={styles.list}>
                {current.targets.map((row, i) =>
                  saveRow(
                    row,
                    current,
                    i ===
                      current.targets.findIndex(
                        (x) =>
                          x.status === 'pending' &&
                          (master ? find(x.combatantId)?.kind === 'pc' : x.isMine),
                      ),
                  ),
                )}
              </ul>
              {errorLine}
              <div className={dice.closeRow}>
                {closeButton(p.close, true)}
                {current.canManage ? (
                  <>
                    <button
                      type="button"
                      className={ui.btn}
                      disabled={busy}
                      onClick={() => setConfirming(true)}
                    >
                      {p.cancelEffect}
                    </button>
                    <button
                      type="button"
                      className={`${ui.btn} ${ui.danger}`}
                      disabled={busy || current.targets.some((x) => x.status === 'pending')}
                      onClick={() => void apply(current)}
                    >
                      {p.applyAll}
                    </button>
                  </>
                ) : null}
              </div>
            </>
          ) : null}

          {phase === 'loading' ? (
            <p className={dice.res} role="status">
              {closing ? p.cancelling : boundId !== null ? p.applying : combat.loading}
            </p>
          ) : null}

          {phase === 'done' && results !== null ? (
            <>
              <ul className={styles.list}>
                {results.rows.map((a) => (
                  <li key={a.combatantId} className={styles.row}>
                    <Token token={a.target?.token} size={32} hidden={a.target?.hidden} />
                    <span className={styles.name}>{nameOf(a.target)}</span>
                    <span className={styles.status}>
                      {a.skipped ? null : (
                        <span className={a.success ? dice.good : dice.bad}>
                          {a.success ? p.success : p.fail}
                          {' · '}
                        </span>
                      )}
                      {outcome(a, results.onSave)}
                    </span>
                  </li>
                ))}
              </ul>
              <div className={dice.closeRow}>{closeButton(p.close, true)}</div>
            </>
          ) : null}

          {phase === 'gone' ? (
            <>
              <p className={dice.res} role="status">
                {p.gone}
              </p>
              <div className={dice.closeRow}>{closeButton(p.close, true)}</div>
            </>
          ) : null}
        </div>
      </div>
      {confirming && current !== null ? (
        <ConfirmDialog
          title={p.cancelTitle}
          text={p.cancelText}
          confirmLabel={p.cancelEffect}
          cancelLabel={p.back}
          busyLabel={p.cancelling}
          error={confirmError}
          onConfirm={cancel}
          onCancel={() => {
            setConfirming(false);
            setConfirmError(null);
          }}
        />
      ) : null}
    </div>
  );
}
