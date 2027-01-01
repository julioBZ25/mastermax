import { useId, useState, type KeyboardEvent } from 'react';
import {
  AMOUNT_OVER,
  PIPS_MAX,
  counterName,
  needsClassLabel,
  type Counter,
} from '../../convex/rules/counters';
import { useCounterPhrases } from '../content/phrases/counters';
import { useTerms } from '../content/terms';
import ui from '../ui/ui.module.css';
import styles from './counters.module.css';
import { useOneAtATime } from './useOneAtATime';

type Classes = readonly { name: string; level: number }[];
type Change = (counterId: string, delta: number) => Promise<unknown>;

type Props = {
  counters: readonly Counter[];
  classes: Classes;
  /** Sin él, solo lectura (el Master en la ficha). Si falla, lanza. */
  onChange?: Change;
  onError?: (e: unknown) => void;
  disabled?: boolean;
};

/** Filas de usos de rasgos (§6.14, DISENO §10.3): ficha, pestaña "Hoja" y vista del Master. */
export function CounterList({ counters, classes, onChange, onError, disabled = false }: Props) {
  const { busy, run } = useOneAtATime(onError);
  return (
    <ul className={styles.list}>
      {counters.map((c) => (
        <Row
          key={c.id}
          counter={c}
          classes={classes}
          disabled={disabled || busy}
          onChange={
            onChange === undefined ? undefined : (delta) => run(() => onChange(c.id, delta))
          }
        />
      ))}
    </ul>
  );
}

function Row({
  counter,
  classes,
  disabled,
  onChange,
}: {
  counter: Counter;
  classes: Classes;
  disabled: boolean;
  onChange?: (delta: number) => Promise<boolean>;
}) {
  const p = useCounterPhrases();
  const { lang } = useTerms();
  const name = counterName(counter, lang, needsClassLabel(counter.key, classes));
  const left = counter.total - counter.used;
  // Con muchos usos se escribe cuántos.
  const typed = counter.total > AMOUNT_OVER;
  const [asking, setAsking] = useState<1 | -1 | null>(null);
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);
  const errorId = useId();
  const max = asking === -1 ? counter.used : left;

  function press(sign: 1 | -1) {
    if (!typed) return void onChange!(sign);
    setAsking((a) => (a === sign ? null : sign));
    setValue('');
    setInvalid(false);
  }

  async function confirm() {
    const n = Number(value.trim());
    if (!Number.isInteger(n) || n < 1 || n > max) return setInvalid(true);
    if (await onChange!(n * asking!)) setAsking(null);
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (!disabled) void confirm();
  };

  return (
    <li className={styles.row}>
      <div className={styles.head}>
        <span className={styles.name}>{name}</span>
        <span className={styles.left} aria-live="polite">
          {left === 0 ? p.none : p.left(left, counter.total)}
        </span>
      </div>
      {counter.total <= PIPS_MAX ? (
        <span className={styles.pips} aria-hidden="true">
          {Array.from({ length: counter.total }, (_, i) => (
            <i key={i} className={i < left ? styles.full : styles.empty} />
          ))}
        </span>
      ) : null}
      <span className={styles.recharge}>{p.recharge[counter.recharge]}</span>
      {onChange === undefined ? null : (
        <div className={styles.actions}>
          <button
            type="button"
            className={`${ui.btn} ${styles.use}`}
            aria-label={p.useNamed(name)}
            aria-expanded={typed ? asking === 1 : undefined}
            disabled={disabled || left === 0}
            onClick={() => press(1)}
          >
            {p.use}
          </button>
          <button
            type="button"
            className={`${ui.btn} ${styles.back}`}
            aria-label={p.giveBackNamed(name)}
            aria-expanded={typed ? asking === -1 : undefined}
            disabled={disabled || counter.used === 0}
            onClick={() => press(-1)}
          >
            {p.giveBack}
          </button>
        </div>
      )}
      {asking !== null && max > 0 ? (
        <div className={styles.amount}>
          <input
            className={`${ui.input} ${styles.number}`}
            type="number"
            inputMode="numeric"
            min={1}
            max={max}
            autoFocus
            aria-label={asking === 1 ? p.amountToUse(name) : p.amountToGiveBack(name)}
            aria-invalid={invalid}
            aria-describedby={invalid ? errorId : undefined}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setInvalid(false);
            }}
            onKeyDown={onKeyDown}
          />
          <button
            type="button"
            className={`${ui.btn} ${ui.primary}`}
            disabled={disabled}
            onClick={() => void confirm()}
          >
            {asking === 1 ? p.use : p.giveBack}
          </button>
          <button type="button" className={ui.btn} onClick={() => setAsking(null)}>
            {p.cancel}
          </button>
          {invalid ? (
            <p id={errorId} role="alert" className={ui.error}>
              {p.badAmount(max)}
            </p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
