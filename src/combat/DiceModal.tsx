import { useMutation } from 'convex/react';
import { toFeet } from '../content/distance';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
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
import type { AreaSaveRequest } from './area/contract';
import { damageTypeName, useCombatPhrases, type CombatPhrases } from '../content/phrases/combat';
import { useTerms } from '../content/terms';
import type { TokenView } from '../tokens/keys';
import { Token } from '../tokens/Token';
import { signed } from './model';
import { WithHelp } from '../ui/Glossary';
import { D20 } from './D20';
import { useReactionChoice, type ReactionState } from './reaction';
import { ReactionRow } from './ReactionRow';
import { useGameAction } from './useGameAction';
import styles from './dice.module.css';
import ui from '../ui/ui.module.css';

/** Quien tira. */
export type DiceActor = { id: Id<'combatants'>; name: string };
/** A quién se puede atacar o aplicar el daño. */
export type DiceTarget = {
  id: Id<'combatants'>;
  name: string;
  kind: 'pc' | 'monster';
  hidden?: boolean;
  defeated?: boolean;
  /** Estado cualitativo de un monstruo (Ileso, Herido…): lo único que ve un jugador (§7). */
  status?: string;
  token?: TokenView | null;
  /** CA y PV exactos: solo los tiene la lista del Master. */
  stats?: { ac: number; hp: number; hpMax: number };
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
 * - `areaSave`: la salvación de un personaje ante un efecto de área (§6.12).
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
      /** Viene de un conjuro: la reacción ya se preguntó al lanzarlo (§6.11). */
      fromSpell?: boolean;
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
    }
  | AreaSaveRequest;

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
  /** Solo si se atacó a un objetivo. */
  hit?: boolean;
  source: Source;
  mode: RollMode;
  outcome?: string;
  deathSaves?: { successes: number; failures: number };
  stable?: boolean;
  dead?: boolean;
  /** Un estado le hace fallar sin tirar: no hay dado que enseñar. */
  autoFail?: boolean;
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
  /** Cambia el aviso cuando no quedan enemigos. */
  master?: boolean;
  /** La reacción de quien tira. Solo llega en rondas y fuera de su turno (§6.11). */
  reaction?: ReactionState;
  onClose: () => void;
};

/** El "?" de la ventaja; el Master no lleva guía (§9.5). */
function ModesHelp({ master, children }: { master: boolean; children: ReactNode }) {
  return master ? (
    children
  ) : (
    <WithHelp term="advantage" layout="fill">
      {children}
    </WithHelp>
  );
}

/** Diálogo único de tiradas (DISENO §10): objetivo, ventaja, dado de la app o físico, daño y aplicar. */
export function DiceModal({
  encounterId,
  request,
  targets = [],
  master = false,
  reaction,
  onClose,
}: Props) {
  const reactionChoice = useReactionChoice(reaction);
  const titleId = useId();
  const t = useTerms();
  const p = useCombatPhrases();
  const roll = useMutation(api.combat.roll);
  const rollInitiative = useMutation(api.combat.rollInitiative);
  const resolvePending = useMutation(api.combat.resolvePending);
  const rollAreaSave = useMutation(api.combat.rollAreaSave);
  const applyDamage = useMutation(api.combat.applyDamage);
  const { run, dialog } = useGameAction();

  const [mode, setMode] = useState<RollMode>('normal');
  const [d20, setD20] = useState<D20Result | null>(null);
  const [dmg, setDmg] = useState<DamageResult | null>(null);
  const [applied, setApplied] = useState<{
    adjusted: number;
    effect: string;
    name: string;
  } | null>(null);
  // Mientras se aplica: el objetivo puede caer y salir de la lista antes de la respuesta.
  const [applying, setApplying] = useState<DiceTarget | null>(null);
  // `undefined`: sin elegir; `null`: "Sin objetivo".
  const [choice, setChoice] = useState<Id<'combatants'> | null | undefined>(undefined);
  const [changing, setChanging] = useState(false);
  const [rollAnyway, setRollAnyway] = useState(false);
  const [phys, setPhys] = useState<[string, string]>(['', '']);
  const [physDmg, setPhysDmg] = useState('');
  // Se guarda cómo armar el mensaje: así cambia con el ajuste.
  const [error, setError] = useState<((p: CombatPhrases) => string) | null>(null);
  const [busy, setBusy] = useState(false);
  const [spin, setSpin] = useState(0);
  const firstRef = useRef<HTMLButtonElement>(null);

  const { actor } = request;
  const options = useMemo(
    () => targets.filter((t) => t.id !== actor.id && t.defeated !== true),
    [targets, actor.id],
  );
  const actorKind = targets.find((t) => t.id === actor.id)?.kind ?? 'pc';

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
  const picked = applying ?? options.find((o) => o.id === choice);
  // Si el elegido desaparece o cae, cuenta como sin elegir.
  const chosen = choice === null ? null : picked?.id;
  const rolled = d20 !== null || dmg !== null;
  const needsTarget = request.type === 'attack' && (!damageOnly || formula !== null);

  const phase: 'target' | 'd20' | 'miss' | 'damage' | 'pick' | 'apply' | 'done' = (() => {
    if (needsTarget && !rolled && (chosen === undefined || changing)) return 'target';
    if (d20 === null && !damageOnly) return 'd20';
    if (request.type !== 'attack' || d20?.fumble === true) return 'done';
    if (dmg === null) {
      if (d20?.hit === false && !rollAnyway) return 'miss';
      return formula !== null ? 'damage' : 'done';
    }
    if (applied !== null || (options.length === 0 && applying === null)) return 'done';
    return picked === undefined || changing ? 'pick' : 'apply';
  })();

  // Cada fase empieza con el foco en su botón principal.
  useEffect(() => {
    firstRef.current?.focus();
  }, [phase]);

  const reactionRow =
    reaction !== undefined &&
    request.type === 'attack' &&
    !damageOnly &&
    request.fromSpell !== true &&
    d20 === null ? (
      <ReactionRow
        state={reaction}
        master={master}
        checked={reactionChoice.checked}
        onChange={reactionChoice.setChecked}
        note
      />
    ) : null;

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
      } else if (request.type === 'areaSave') {
        const r = await run(() =>
          rollAreaSave({ effectId: request.effectId, combatantId: actor.id, ...base }),
        );
        if (r === undefined) return;
        setD20({
          autoFail: 'autoFail' in r && r.autoFail === true,
          kept: r.kept,
          rolls: physical ?? [r.kept],
          total: r.total,
          bonus: r.bonus,
          critical: false,
          fumble: false,
          success: r.success,
          dc: r.dc,
          source,
          mode: effectiveMode,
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
            targetCombatantId: request.type === 'attack' ? (chosen ?? undefined) : undefined,
            useReaction: reactionRow === null ? undefined : reactionChoice.send,
            ...base,
          }),
        );
        if (r === undefined) return;
        setD20({
          hit: r.hit,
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
    if (dmg === null || picked === undefined) return;
    const to = picked;
    setBusy(true);
    setApplying(to);
    try {
      const r = await run(() =>
        applyDamage({
          combatantId: to.id,
          rollEventId: dmg.eventId,
          sourceCombatantId: actor.id,
        }),
      );
      if (r !== undefined) setApplied({ adjusted: r.adjusted, effect: r.effect, name: to.name });
    } finally {
      setApplying(null);
      setBusy(false);
    }
  }

  function choose(id: Id<'combatants'> | null) {
    setChoice(id);
    setChanging(false);
  }

  const targetRows = () => {
    const enemies = options.filter((o) => o.kind !== actorKind);
    const groups = [
      { label: p.enemies, list: enemies },
      { label: p.allies, list: options.filter((o) => o.kind === actorKind) },
    ];
    const first = (enemies[0] ?? options[0])?.id;
    return (
      <>
        {enemies.length === 0 ? (
          <p className={styles.note}>{master ? p.noEnemiesMaster : p.noEnemiesPlayer}</p>
        ) : null}
        {groups.map(({ label, list }) =>
          list.length === 0 ? null : (
            <div key={label} className={styles.targets} role="group" aria-label={label}>
              <h5 className={styles.groupName}>{label}</h5>
              {list.map((o) => (
                <button
                  key={o.id}
                  ref={o.id === first ? firstRef : undefined}
                  type="button"
                  className={styles.target}
                  disabled={busy}
                  onClick={() => choose(o.id)}
                >
                  <Token token={o.token} size={32} hidden={o.hidden} />
                  <span className={styles.targetName}>{o.name}</span>{' '}
                  <span className={styles.meta}>
                    {o.stats ? p.targetStats(o.stats.ac, o.stats.hp, o.stats.hpMax) : o.status}
                    {o.hidden ? p.hiddenSuffix : ''}
                  </span>
                </button>
              ))}
            </div>
          ),
        )}
      </>
    );
  };

  const breakdown = (r: D20Result) => {
    const sign = r.bonus < 0 ? '−' : '+';
    const dice = r.rolls.length > 1 ? `${r.rolls.join(p.and)} → ${r.kept}` : `${r.kept}`;
    return `${dice}${r.bonus === 0 && isPending ? '' : ` ${sign} ${Math.abs(r.bonus)}`} · ${p.source[r.source]}${p.modeSuffix[r.mode]}`;
  };

  const isSave = request.type === 'pending' || request.type === 'areaSave';
  const abilityText = isSave && request.ability ? (t.ability(request.ability) ?? '') : '';
  const kindWord =
    p.rollWord[
      request.type === 'attack' || request.type === 'initiative'
        ? request.type
        : request.type === 'check' && request.rollKind === 'check'
          ? 'check'
          : 'save'
    ];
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

          {applied !== null || (needsTarget && phase !== 'target' && chosen !== undefined) ? (
            <div className={styles.against}>
              <span>
                {applied !== null || picked !== undefined ? (
                  <>
                    {p.against} <b>{applied?.name ?? picked?.name}</b>
                  </>
                ) : (
                  p.noTarget
                )}
              </span>
              {!rolled ? (
                <button type="button" className={ui.btn} onClick={() => setChanging(true)}>
                  {p.change}
                </button>
              ) : null}
            </div>
          ) : null}

          {phase === 'target' ? (
            <>
              {master || damageOnly ? (
                <h4 className={styles.h4}>{damageOnly ? p.whoAffected : p.whoAttack}</h4>
              ) : (
                <WithHelp term="ac">
                  <h4 className={styles.h4}>{p.whoAttack}</h4>
                </WithHelp>
              )}
              {reactionRow}
              {targetRows()}
              <button
                ref={options.length === 0 ? firstRef : undefined}
                type="button"
                className={`${ui.btn} ${styles.noTarget}`}
                onClick={() => choose(null)}
              >
                {p.noTarget}
              </button>
            </>
          ) : d20?.autoFail ? null : (
            <div key={spin} className={styles.dieWrap}>
              <D20 value={shown} rolling={spin > 0} critical={critical && dmg === null} />
            </div>
          )}

          {d20?.autoFail ? (
            <>
              <p className={`${styles.res} ${styles.bad}`} role="status">
                {p.autoFail}
              </p>
              <p className={styles.note}>{p.autoFailWhy}</p>
            </>
          ) : d20 !== null ? (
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
              {d20.hit !== undefined && !d20.fumble ? (
                <p className={`${styles.res} ${d20.hit ? styles.good : styles.bad}`} role="status">
                  {d20.hit ? p.hits : p.misses}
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
              {reactionRow}
              {noAdvantage ? null : (
                <ModesHelp master={master}>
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
                </ModesHelp>
              )}
              <p className={styles.res}>
                {request.type === 'pending' || request.type === 'areaSave'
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
          d20.hit !== false &&
          formula === null ? (
            <p className={styles.note}>{p.noValidDamage}</p>
          ) : null}

          {error ? (
            <p role="alert" className={ui.error}>
              {error(p)}
            </p>
          ) : null}

          {phase === 'pick' ? (
            <>
              <h4 className={styles.h4}>{p.applyTo}</h4>
              {targetRows()}
            </>
          ) : null}
          {phase === 'apply' && dmg !== null && picked !== undefined ? (
            <div className={styles.applyRow}>
              <button
                ref={firstRef}
                type="button"
                className={`${ui.btn} ${styles.dmgBtn}`}
                disabled={busy}
                onClick={() => void apply()}
              >
                {p.applyDamageTo(dmg.total, picked.name)}
              </button>
              <button
                type="button"
                className={ui.btn}
                disabled={busy}
                onClick={() => setChanging(true)}
              >
                {p.changeTarget}
              </button>
            </div>
          ) : null}
          {applied !== null ? (
            <p className={`${styles.res} ${styles.good}`} role="status">
              {p.appliedTo(applied.name)}
              {applied.adjusted}
              {p.effectShort[applied.effect] ?? ''}
            </p>
          ) : null}

          <div className={styles.closeRow}>
            {phase === 'miss' && formula !== null ? (
              <button type="button" className={ui.btn} onClick={() => setRollAnyway(true)}>
                {p.rollAnyway}
              </button>
            ) : null}
            <button
              ref={phase === 'miss' || phase === 'done' ? firstRef : undefined}
              type="button"
              className={phase === 'miss' ? `${ui.btn} ${ui.primary}` : ui.btn}
              onClick={onClose}
            >
              {p.close}
            </button>
          </div>
        </div>
      </div>
      {dialog}
    </div>
  );
}
