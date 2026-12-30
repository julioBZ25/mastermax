import { useMutation } from 'convex/react';
import { useState } from 'react';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import {
  CUSTOM_CONDITION_KEY,
  EXHAUSTION_KEY,
  EXHAUSTION_MAX,
  SRD_CONDITIONS,
} from '../../convex/rules/conditions';
import { ABILITIES } from '../content/catalog';
import { useCombatPhrases } from '../content/phrases/combat';
import { useTerms } from '../content/terms';
import { Icon } from '../ui/icons';
import ui from '../ui/ui.module.css';
import { condLabel, durationText, type Combatant, type MasterView } from './model';
import { primaryName } from './names';
import { useGameAction } from './useGameAction';
import styles from './combat.module.css';

type DurationKind = 'none' | 'rounds' | 'untilStartOfTurn' | 'untilEndOfTurn' | 'untilSave';
const DURATIONS: DurationKind[] = [
  'none',
  'rounds',
  'untilStartOfTurn',
  'untilEndOfTurn',
  'untilSave',
];

type Props = { view: MasterView; combatant: Combatant };

/** Estados (píldoras con ×) y la fila para añadir uno, con las duraciones de §6.4. */
export function ConditionsPanel({ view, combatant: c }: Props) {
  const addCondition = useMutation(api.combat.addCondition);
  const removeCondition = useMutation(api.combat.removeCondition);
  const { run, dialog } = useGameAction();
  const t = useTerms();
  const p = useCombatPhrases();
  const options = SRD_CONDITIONS.map((s) => ({ key: s.key, label: t.condition(s.key) }));
  // En español se respeta el orden de la lista; en inglés se ordena por lo que se lee.
  if (t.lang === 'en') options.sort((a, b) => a.label.localeCompare(b.label, 'en'));
  const [key, setKey] = useState<string>(SRD_CONDITIONS[0].key);
  const [level, setLevel] = useState('1');
  const [customName, setCustomName] = useState('');
  const [customDesc, setCustomDesc] = useState('');
  const [customColor, setCustomColor] = useState('#e0503f');
  const [kind, setKind] = useState<DurationKind>('none');
  const [rounds, setRounds] = useState('3');
  const [whoId, setWhoId] = useState<string>(view.encounter.currentCombatantId ?? c._id);
  const [ability, setAbility] = useState('con');
  const [dc, setDc] = useState('12');
  const [formError, setFormError] = useState<string | null>(null);

  const nameOf = (id: string) => {
    const x = view.combatants.find((o) => o._id === id);
    return x === undefined ? '?' : primaryName(t, x);
  };

  async function add() {
    setFormError(null);
    const int = (s: string) => (s.trim() !== '' && Number.isInteger(Number(s)) ? Number(s) : NaN);
    let duration:
      | { kind: 'none' }
      | { kind: 'rounds'; n: number }
      | { kind: 'untilStartOfTurn' | 'untilEndOfTurn'; combatantId: Id<'combatants'> }
      | { kind: 'untilSave'; ability: string; dc: number } = { kind: 'none' };
    if (kind === 'rounds') {
      const n = int(rounds);
      if (!(n >= 1 && n <= 100)) return setFormError(p.needRounds);
      duration = { kind, n };
    } else if (kind === 'untilStartOfTurn' || kind === 'untilEndOfTurn') {
      duration = { kind, combatantId: whoId as Id<'combatants'> };
    } else if (kind === 'untilSave') {
      const n = int(dc);
      if (!(n >= 1 && n <= 30)) return setFormError(p.needDc);
      duration = { kind, ability, dc: n };
    }
    if (key === CUSTOM_CONDITION_KEY && customName.trim() === '') {
      return setFormError(p.needCustomName);
    }
    let lvl: number | undefined;
    if (key === EXHAUSTION_KEY) {
      lvl = int(level);
      if (!(lvl >= 1 && lvl <= EXHAUSTION_MAX)) {
        return setFormError(p.needLevel(t.condition(EXHAUSTION_KEY), EXHAUSTION_MAX));
      }
    }
    const done = await run(() =>
      addCondition({
        combatantId: c._id,
        conditionKey: key,
        level: lvl,
        duration,
        custom:
          key === CUSTOM_CONDITION_KEY
            ? { name: customName, description: customDesc, color: customColor }
            : undefined,
      }),
    );
    if (done !== undefined && key === CUSTOM_CONDITION_KEY) {
      setCustomName('');
      setCustomDesc('');
    }
  }

  return (
    <section aria-label={p.conditions}>
      <h4 className={styles.h4}>{p.conditions}</h4>
      {c.conditions.length === 0 ? (
        <p className={styles.metaText}>{p.noConditions}</p>
      ) : (
        <ul className={styles.chips}>
          {c.conditions.map((cond) => {
            const text = durationText(cond.duration, nameOf, t);
            const rounds = cond.duration.kind === 'rounds' ? cond.duration.n : null;
            return (
              <li key={cond._id} className={styles.chipItem}>
                <span
                  className={styles.pill}
                  style={cond.custom?.color ? { borderColor: cond.custom.color } : undefined}
                >
                  <span>{condLabel(cond, t)}</span>
                  {rounds !== null ? <em aria-label={text}>{rounds}</em> : null}
                  {rounds === null && text ? <small>{text}</small> : null}
                  <button
                    type="button"
                    aria-label={p.removeCondition(condLabel(cond, t), primaryName(t, c))}
                    onClick={() => void run(() => removeCondition({ conditionId: cond._id }))}
                  >
                    <Icon name="x" size={14} />
                  </button>
                </span>
                {cond.orphaned === true ? (
                  <p className={styles.warn} role="note">
                    {p.orphaned(cond.sourceCombatantId ? nameOf(cond.sourceCombatantId) : null)}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <div className={styles.line}>
        <select
          className={`${ui.input} ${styles.grow}`}
          aria-label={p.condition}
          value={key}
          onChange={(e) => setKey(e.target.value)}
        >
          {options.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
          <option value={CUSTOM_CONDITION_KEY}>{p.customOption}</option>
        </select>
        {key === EXHAUSTION_KEY ? (
          <input
            className={`${ui.input} ${styles.small}`}
            type="number"
            min={1}
            max={EXHAUSTION_MAX}
            inputMode="numeric"
            aria-label={p.levelOf(t.condition(EXHAUSTION_KEY))}
            value={level}
            onChange={(e) => setLevel(e.target.value)}
          />
        ) : null}
      </div>
      {key === CUSTOM_CONDITION_KEY ? (
        <div className={styles.line}>
          <input
            className={`${ui.input} ${styles.grow}`}
            aria-label={p.customName}
            placeholder={p.customNamePlaceholder}
            maxLength={40}
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
          />
          <input
            className={`${ui.input} ${styles.grow}`}
            aria-label={p.customDesc}
            placeholder={p.customDescPlaceholder}
            maxLength={300}
            value={customDesc}
            onChange={(e) => setCustomDesc(e.target.value)}
          />
          <input
            className={styles.color}
            type="color"
            aria-label={p.customColor}
            value={customColor}
            onChange={(e) => setCustomColor(e.target.value)}
          />
        </div>
      ) : null}
      <div className={styles.line}>
        <select
          className={`${ui.input} ${styles.grow}`}
          aria-label={p.duration}
          value={kind}
          onChange={(e) => setKind(e.target.value as DurationKind)}
        >
          {DURATIONS.map((value) => (
            <option key={value} value={value}>
              {p.durations[value]}
            </option>
          ))}
        </select>
        {kind === 'rounds' ? (
          <input
            className={`${ui.input} ${styles.small}`}
            type="number"
            min={1}
            max={100}
            inputMode="numeric"
            aria-label={p.roundsCount}
            value={rounds}
            onChange={(e) => setRounds(e.target.value)}
          />
        ) : null}
        {kind === 'untilStartOfTurn' || kind === 'untilEndOfTurn' ? (
          <select
            className={`${ui.input} ${styles.grow}`}
            aria-label={p.whoseTurn}
            value={whoId}
            onChange={(e) => setWhoId(e.target.value)}
          >
            {view.combatants.map((x) => (
              <option key={x._id} value={x._id}>
                {primaryName(t, x)}
              </option>
            ))}
          </select>
        ) : null}
        {kind === 'untilSave' ? (
          <>
            <select
              className={`${ui.input} ${styles.grow}`}
              aria-label={p.saveAbility}
              value={ability}
              onChange={(e) => setAbility(e.target.value)}
            >
              {ABILITIES.map((a) => (
                <option key={a.key} value={a.key}>
                  {t.ability(a.key)}
                </option>
              ))}
            </select>
            <input
              className={`${ui.input} ${styles.small}`}
              type="number"
              min={1}
              max={30}
              inputMode="numeric"
              aria-label={p.saveDc}
              value={dc}
              onChange={(e) => setDc(e.target.value)}
            />
          </>
        ) : null}
        <button type="button" className={ui.btn} onClick={() => void add()}>
          {p.addCondition}
        </button>
      </div>
      {formError ? (
        <p role="alert" className={ui.error}>
          {formError}
        </p>
      ) : null}
      {dialog}
    </section>
  );
}
