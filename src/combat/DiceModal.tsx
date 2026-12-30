import { useMutation } from 'convex/react';
import { toFeet } from '../content/distance';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import {
  criticalFormula,
  d20Count,
  diceOnlyRange,
  validatePhysicalD20,
  validatePhysicalDamage,
  type RollMode,
} from '../../convex/rules/dice';
import { normalizeDamage } from '../../convex/rules/sheet';
import { damageTypeName, useCombatPhrases, type CombatPhrases } from '../content/phrases/combat';
import { useTerms } from '../content/terms';
import { signed } from './model';
import { D20 } from './D20';
import { useGameAction } from './useGameAction';
import styles from './dice.module.css';
import ui from '../ui/ui.module.css';

/** Quien tira. */
export type DiceActor = { id: Id<'combatants'>; name: string };
/** A quién se puede aplicar el daño. */
export type DiceTarget = {
  id: Id<'combatants'>;
  name: string;
  kind: 'pc' | 'monster';
  hidden?: boolean;
  defeated?: boolean;
  /** Estado cualitativo de un monstruo (Ileso, Herido…): lo único que ve un jugador (§7). */
  status?: string;
};

export type PendingRef =
  | { kind: 'concentration' }
  | { kind: 'death' }
  | { kind: 'condition'; conditionId: Id<'combatantConditions'> };

/**
 * Lo que se pide tirar (DISENO §10, ESPECIFICACION §4.7). Reutilizable: la vista del
 * jugador (T11) usa el mismo diálogo con sus propias peticiones.
 * `title` va al servidor (registro) y `titleEn` es la misma etiqueta en inglés;
 * `displayTitle` es lo que se lee (§9.3).
 * - `attack`: d20 de ataque y, si hay fórmula, daño y "Aplicar daño".
 * - `initiative`: el d20 de iniciativa de la fase 0 (`rollInitiative`).
 * - `check`: un d20 suelto (salvación o prueba), con CD opcional.
 * - `pending`: tirada pendiente del servidor (concentración, salvación de estado o contra muerte).
 */
export type DiceRequest =
  | {
      type: 'attack';
      actor: DiceActor;
      title: string;
      titleEn?: string;
      displayTitle?: string;
      bonus: number;
      damage: string | null;
      damageType: string | null;
      note?: string | null;
      /** Conjuros de salvación o impacto automático: no hay d20, se empieza por el daño. */
      damageOnly?: boolean;
    }
  | {
      type: 'initiative';
      actor: DiceActor;
      title: string;
      displayTitle?: string;
      bonus: number;
    }
  | {
      type: 'check';
      actor: DiceActor;
      title: string;
      titleEn?: string;
      displayTitle?: string;
      rollKind: 'save' | 'check';
      bonus: number;
      dc?: number;
    }
  | {
      type: 'pending';
      actor: DiceActor;
      title: string;
      displayTitle?: string;
      pending: PendingRef;
      dc?: number;
      ability?: string;
    };

type Source = 'app' | 'physical';
const MODES: RollMode[] = ['normal', 'advantage', 'disadvantage'];

type D20Result = {
  kept: number;
  rolls: number[];
  total?: number;
  bonus: number;
  critical: boolean;
  fumble: boolean;
  success?: boolean;
  dc?: number;
  source: Source;
  mode: RollMode;
  outcome?: string;
  deathSaves?: { successes: number; failures: number };
  stable?: boolean;
  dead?: boolean;
};
type DamageResult = {
  eventId: Id<'events'>;
  total: number;
  formula: string;
  source: Source;
  critical: boolean;
};

type Props = {
  encounterId: Id<'encounters'>;
  request: DiceRequest;
  targets?: DiceTarget[];
  /** Objetivo propuesto; por defecto, el primer enemigo (de otro bando que quien tira). */
  defaultTargetId?: Id<'combatants'>;
  onClose: () => void;
};

/** Diálogo único de tiradas (DISENO §10): ventaja, dado de la app o físico, daño y aplicar. */
export function DiceModal({ encounterId, request, targets = [], defaultTargetId, onClose }: Props) {
  const titleId = useId();
  const t = useTerms();
  const p = useCombatPhrases();
  const roll = useMutation(api.combat.roll);
  const rollInitiative = useMutation(api.combat.rollInitiative);
  const resolvePending = useMutation(api.combat.resolvePending);
  const applyDamage = useMutation(api.combat.applyDamage);
  const { run, dialog } = useGameAction();

  const [mode, setMode] = useState<RollMode>('normal');
  const [d20, setD20] = useState<D20Result | null>(null);
  const [dmg, setDmg] = useState<DamageResult | null>(null);
  const [applied, setApplied] = useState<{ adjusted: number; effect: string } | null>(null);
  const [phys, setPhys] = useState<[string, string]>(['', '']);
  const [physDmg, setPhysDmg] = useState('');
  // Se guarda cómo armar el mensaje: así cambia con el ajuste.
  const [error, setError] = useState<((p: CombatPhrases) => string) | null>(null);
  const [busy, setBusy] = useState(false);
  const [spin, setSpin] = useState(0);
  const firstRef = useRef<HTMLButtonElement>(null);

  const { actor } = request;
  const options = useMemo(() => {
    const list = targets.filter((t) => t.id !== actor.id && t.defeated !== true);
    // Primero los del otro bando: por defecto, un enemigo.
    const actorKind = targets.find((t) => t.id === actor.id)?.kind;
    return list.sort((a, b) => Number(a.kind === actorKind) - Number(b.kind === actorKind));
  }, [targets, actor.id]);
  const [targetId, setTargetId] = useState<string>(
    defaultTargetId !== undefined && defaultTargetId !== actor.id
      ? defaultTargetId
      : (options[0]?.id ?? ''),
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const isPending = request.type === 'pending';
  const noAdvantage = isPending && request.pending.kind === 'death';
  const effectiveMode: RollMode = noAdvantage ? 'normal' : mode;
  const formula =
    request.type === 'attack' && request.damage ? normalizeDamage(request.damage) : null;
  const critical = d20?.critical === true;
  const diceFormula =
    formula === null ? '' : critical ? (criticalFormula(formula) ?? formula) : formula;

  const damageOnly = request.type === 'attack' && request.damageOnly === true;
  const phase: 'd20' | 'damage' | 'apply' | 'done' =
    d20 === null && !damageOnly
      ? 'd20'
      : request.type !== 'attack' || d20?.fumble === true
        ? 'done'
        : formula !== null && dmg === null
          ? 'damage'
          : dmg !== null && applied === null && options.length > 0
            ? 'apply'
            : 'done';

  // Cada fase empieza con el foco en su botón principal.
  useEffect(() => {
    firstRef.current?.focus();
  }, [phase]);

  const shown = dmg !== null ? dmg.total : d20 !== null ? d20.kept : null;

  function readPhysicalD20(): number[] | null {
    const values = phys
      .slice(0, d20Count(effectiveMode))
      .filter((s) => s.trim() !== '')
      .map(Number);
    const err = validatePhysicalD20(effectiveMode, values);
    const need = d20Count(effectiveMode);
    // La regla responde en español: el mensaje se vuelve a armar en el idioma elegido.
    setError(
      err === null
        ? null
        : () => (p: CombatPhrases) => (values.length !== need ? p.d20Missing(need) : p.d20Range),
    );
    return err === null ? values : null;
  }

  async function rollD20(source: Source) {
    setError(null);
    let physical: number[] | undefined;
    if (source === 'physical') {
      const values = readPhysicalD20();
      if (values === null) return;
      physical = values;
    }
    const base = { source, mode: effectiveMode, physical };
    setBusy(true);
    try {
      if (request.type === 'pending') {
        const r = await run(() =>
          resolvePending({
            combatantId: actor.id,
            kind: request.pending.kind,
            conditionId:
              request.pending.kind === 'condition' ? request.pending.conditionId : undefined,
            ...base,
          }),
        );
        if (r === undefined) return;
        const res = r as Record<string, unknown>;
        setD20({
          kept: res.kept as number,
          rolls: physical ?? [res.kept as number],
          total: res.total as number | undefined,
          bonus: res.total === undefined ? 0 : (res.total as number) - (res.kept as number),
          critical: false,
          fumble: false,
          success: res.success as boolean | undefined,
          dc: (res.dc as number | undefined) ?? request.dc,
          source,
          mode: effectiveMode,
          outcome: res.outcome as string | undefined,
          deathSaves: res.deathSaves as D20Result['deathSaves'],
          stable: res.stable as boolean | undefined,
          dead: res.dead as boolean | undefined,
        });
      } else if (request.type === 'initiative') {
        const r = await run(() => rollInitiative({ combatantId: actor.id, ...base }));
        if (r === undefined) return;
        setD20({
          kept: r.kept,
          rolls: physical ?? [r.kept],
          total: r.total,
          bonus: request.bonus,
          critical: false,
          fumble: false,
          source,
          mode: effectiveMode,
        });
      } else {
        const r = await run(() =>
          roll({
            encounterId,
            combatantId: actor.id,
            kind: request.type === 'attack' ? 'attack' : request.rollKind,
            label: request.title,
            labelEn: request.titleEn ?? request.title,
            bonus: request.bonus,
            dc: request.type === 'check' ? request.dc : undefined,
            ...base,
          }),
        );
        if (r === undefined) return;
        setD20({
          kept: r.kept ?? 0,
          rolls: r.rolls ?? [],
          total: r.total,
          bonus: request.bonus,
          critical: r.critical,
          fumble: r.fumble === true,
          success: r.success,
          dc: request.type === 'check' ? request.dc : undefined,
          source,
          mode: effectiveMode,
        });
      }
      setSpin((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  async function rollDamage(source: Source) {
    if (formula === null || request.type !== 'attack') return;
    setError(null);
    let physicalDice: number | undefined;
    if (source === 'physical') {
      const sum = physDmg.trim() === '' ? NaN : Number(physDmg);
      const err = validatePhysicalDamage(formula, sum, critical);
      if (err !== null) {
        const range = diceOnlyRange(critical ? (criticalFormula(formula) ?? formula) : formula);
        setError(() => (p: CombatPhrases) => p.diceSumRange(range!.min, range!.max));
        return;
      }
      physicalDice = sum;
    }
    setBusy(true);
    try {
      const r = await run(() =>
        roll({
          encounterId,
          combatantId: actor.id,
          kind: 'damage',
          label: request.title,
          labelEn: request.titleEn ?? request.title,
          formula,
          critical,
          damageType: request.damageType ?? undefined,
          source,
          physicalDice,
        }),
      );
      if (r === undefined) return;
      setDmg({
        eventId: r.eventId,
        total: r.total,
        formula: r.formula ?? diceFormula,
        source,
        critical,
      });
      setSpin((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    if (dmg === null || targetId === '') return;
    setBusy(true);
    try {
      const r = await run(() =>
        applyDamage({
          combatantId: targetId as Id<'combatants'>,
          rollEventId: dmg.eventId,
          sourceCombatantId: actor.id,
        }),
      );
      if (r !== undefined) setApplied({ adjusted: r.adjusted, effect: r.effect });
    } finally {
      setBusy(false);
    }
  }

  const breakdown = (r: D20Result) => {
    const sign = r.bonus < 0 ? '−' : '+';
    const picked = r.rolls.length > 1 ? `${r.rolls.join(p.and)} → ${r.kept}` : `${r.kept}`;
    return `${picked}${r.bonus === 0 && isPending ? '' : ` ${sign} ${Math.abs(r.bonus)}`} · ${p.source[r.source]}${p.modeSuffix[r.mode]}`;
  };

  const abilityText =
    request.type === 'pending' && request.ability ? (t.ability(request.ability) ?? '') : '';
  const kindWord =
    p.rollWord[
      request.type === 'attack' || request.type === 'initiative'
        ? request.type
        : request.type === 'check' && request.rollKind === 'check'
          ? 'check'
          : 'save'
    ];
  const target = options.find((t) => t.id === targetId);
  const physInputs = d20Count(effectiveMode);

  return (
    <div className={styles.backdrop}>
      <div className={styles.dlg} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className={styles.dlgIn}>
          <div className={styles.meta}>{actor.name}</div>
          <h3 id={titleId} className={styles.title}>
            {request.displayTitle ?? request.title}
          </h3>
          {request.type === 'attack' && request.note ? (
            <p className={styles.note}>{toFeet(request.note, t.lang)}</p>
          ) : null}

          <div key={spin} className={styles.dieWrap}>
            <D20 value={shown} rolling={spin > 0} critical={critical && dmg === null} />
          </div>

          {d20 !== null ? (
            <>
              <p className={styles.res}>
                {kindWord} <b>{d20.total ?? d20.kept}</b>{' '}
                <span className={styles.meta}>({breakdown(d20)})</span>
              </p>
              {d20.dc !== undefined && d20.success !== undefined ? (
                <p className={`${styles.res} ${d20.success ? styles.good : styles.bad}`}>
                  {p.dcResult(d20.success, d20.dc)}
                </p>
              ) : null}
              {d20.outcome ? (
                <p
                  className={`${styles.res} ${d20.outcome === 'failure' || d20.outcome === 'criticalFailure' ? styles.bad : styles.good}`}
                >
                  {d20.outcome === 'revive' ? p.revive : p.outcome[d20.outcome]}
                  {d20.deathSaves
                    ? p.deathTally(d20.deathSaves.successes, d20.deathSaves.failures)
                    : ''}
                  {d20.stable ? p.becomesStable : ''}
                  {d20.dead ? p.dies : ''}
                </p>
              ) : null}
              {d20.critical ? <p className={`${styles.res} ${styles.crt}`}>{p.critical}</p> : null}
              {d20.fumble ? <p className={`${styles.res} ${styles.fum}`}>{p.fumble}</p> : null}
            </>
          ) : null}
          {dmg !== null && request.type === 'attack' ? (
            <p className={styles.res}>
              {p.damage} <b>{dmg.total}</b> {damageTypeName(t, request.damageType ?? '')}{' '}
              <span className={styles.meta}>
                ({dmg.formula} · {p.source[dmg.source]})
              </span>
            </p>
          ) : null}

          {phase === 'd20' ? (
            <>
              {noAdvantage ? null : (
                <div className={styles.modes} role="group" aria-label={p.modesGroup}>
                  {MODES.map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={`${styles.mode} ${mode === value ? styles.modeOn : ''}`}
                      aria-pressed={mode === value}
                      onClick={() => setMode(value)}
                    >
                      {p.modes[value]}
                    </button>
                  ))}
                </div>
              )}
              <p className={styles.res}>
                {request.type === 'pending'
                  ? `${abilityText ? p.abilitySave(abilityText) : p.rollWord.roll}${request.dc !== undefined ? ` · ${t.dc} ${request.dc}` : ''}`
                  : request.type === 'check' && request.dc !== undefined
                    ? `${kindWord} · ${t.dc} ${request.dc} · d20${signed(request.bonus)}`
                    : `${kindWord}: d20${signed(request.bonus)}`}
              </p>
              <div className={styles.opts}>
                <div className={styles.opt}>
                  <p>{p.appRolls}</p>
                  <button
                    ref={firstRef}
                    type="button"
                    className={`${ui.btn} ${ui.primary}`}
                    disabled={busy}
                    onClick={() => void rollD20('app')}
                  >
                    {p.rollInApp}
                  </button>
                </div>
                <div className={styles.opt}>
                  <p>{p.myDie}</p>
                  <div className={styles.physRow}>
                    {Array.from({ length: physInputs }, (_, i) => (
                      <input
                        key={i}
                        className={ui.input}
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={20}
                        placeholder={p.oneToTwenty}
                        aria-label={physInputs === 1 ? p.d20Result : p.nthD20(i)}
                        value={phys[i]}
                        onChange={(e) =>
                          setPhys((p) =>
                            i === 0 ? [e.target.value, p[1]] : [p[0], e.target.value],
                          )
                        }
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    className={ui.btn}
                    disabled={busy}
                    onClick={() => void rollD20('physical')}
                  >
                    {p.usePhysicalDie}
                  </button>
                </div>
              </div>
            </>
          ) : null}

          {phase === 'damage' && formula !== null ? (
            <>
              <p className={styles.res}>
                {p.damage}: <b>{diceFormula}</b>{' '}
                {request.type === 'attack' ? damageTypeName(t, request.damageType ?? '') : ''}
                {critical ? p.criticalDice : ''}
              </p>
              <div className={styles.opts}>
                <div className={styles.opt}>
                  <p>{p.appRolls}</p>
                  <button
                    ref={firstRef}
                    type="button"
                    className={`${ui.btn} ${ui.primary}`}
                    disabled={busy}
                    onClick={() => void rollDamage('app')}
                  >
                    {p.rollDamageInApp}
                  </button>
                </div>
                <div className={styles.opt}>
                  <p>{p.myDice}</p>
                  {critical ? (
                    <p className={styles.crt} role="note">
                      {p.rollDouble(diceFormula)}
                    </p>
                  ) : null}
                  <input
                    className={ui.input}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    placeholder={p.diceSum}
                    aria-label={p.diceSumAria}
                    value={physDmg}
                    onChange={(e) => setPhysDmg(e.target.value)}
                  />
                  <button
                    type="button"
                    className={ui.btn}
                    disabled={busy}
                    onClick={() => void rollDamage('physical')}
                  >
                    {p.usePhysicalDice}
                  </button>
                </div>
              </div>
            </>
          ) : null}
          {request.type === 'attack' &&
          !damageOnly &&
          d20 !== null &&
          !d20.fumble &&
          formula === null ? (
            <p className={styles.note}>{p.noValidDamage}</p>
          ) : null}

          {error ? (
            <p role="alert" className={ui.error}>
              {error(p)}
            </p>
          ) : null}

          {phase === 'apply' ? (
            <>
              <h4 className={styles.h4}>{p.applyTo}</h4>
              <div className={styles.applyRow}>
                <select
                  className={ui.input}
                  aria-label={p.target}
                  value={targetId}
                  onChange={(e) => setTargetId(e.target.value)}
                >
                  {options.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                      {t.hidden ? p.hiddenSuffix : ''}
                      {t.status ? ` · ${t.status}` : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={`${ui.btn} ${styles.dmgBtn}`}
                  disabled={busy || target === undefined}
                  onClick={() => void apply()}
                >
                  {p.applyDamage}
                </button>
              </div>
              <p className={styles.note}>{p.applyHint}</p>
            </>
          ) : null}
          {applied !== null ? (
            <p className={`${styles.res} ${styles.good}`} role="status">
              {p.appliedTo(target?.name ?? null)}
              {applied.adjusted}
              {p.effectShort[applied.effect] ?? ''}
            </p>
          ) : null}

          <div className={styles.closeRow}>
            <button type="button" className={ui.btn} onClick={onClose}>
              {p.close}
            </button>
          </div>
        </div>
      </div>
      {dialog}
    </div>
  );
}
