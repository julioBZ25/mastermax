import { useMutation } from 'convex/react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { api } from '../../convex/_generated/api';
import { counterName } from '../../convex/rules/counters';
import { useMarkGameScreen } from '../content/gameScreen';
import { useCharacterPhrases } from '../content/phrases/characters';
import { useCounterPhrases } from '../content/phrases/counters';
import { useRestPhrases, type RestPhrases } from '../content/phrases/rest';
import { useTerms, type TermsLang } from '../content/terms';
import { errorMessage } from '../pages/personajes/shared';
import { Token } from '../tokens/Token';
import ui from '../ui/ui.module.css';
import type { MyRest, PlayerRestProps, RestChange } from './contract';
import styles from './rest.module.css';

type Me = MyRest['me'];
type Die = 'd6' | 'd8' | 'd10' | 'd12';

/** Tras gastar un dado o tocar "Listo", el segundo toque de un doble toque no cuenta. */
const COOLDOWN_MS = 400;

const faces = (die: string) => Number(die.slice(1));

const signed = (mod: number) => (mod === 0 ? '' : mod > 0 ? ` + ${mod}` : ` − ${-mod}`);

function previewLine(c: RestChange, p: RestPhrases, lang: TermsLang): string | null {
  switch (c.kind) {
    case 'hp':
      return p.previewHp(c.from, c.to);
    case 'hpTemp':
      return p.previewTemp(c.lost);
    case 'diceRecovered':
      return p.previewDice(c.die, c.n);
    case 'slots':
      return p.previewSlots(c.level, c.n);
    case 'exhaustion':
      return p.previewExhaustion(c.from, c.to);
    case 'counter':
      return p.previewUses(counterName(c, lang, c.withClass), c.n);
    case 'diceSpent':
      return null;
  }
}

/** Pantalla del jugador con el descanso abierto (§6.13, DISENO §10.2). Todo sale del servidor. */
export function PlayerRest({ rest }: PlayerRestProps) {
  const { restId, kind, me, others } = rest;
  const p = useRestPhrases();
  const t = useTerms();
  const errors = useCharacterPhrases();
  useMarkGameScreen(true);

  const spendDie = useMutation(api.rests.spendDie);
  const setPactSlots = useMutation(api.rests.setPactSlots);
  const setReady = useMutation(api.rests.setReady);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  /** Una sola acción a la vez. */
  async function run(action: () => Promise<unknown>, cooldown = 0) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    let wait = cooldown;
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e, errors));
      wait = 0;
    }
    const release = () => {
      lock.current = false;
      setBusy(false);
    };
    if (wait === 0) release();
    else timer.current = window.setTimeout(release, wait);
  }

  const spend = (die: string, physical?: number) =>
    run(
      () =>
        spendDie({
          restId,
          die: die as Die,
          ...(physical === undefined
            ? { source: 'app' as const }
            : { source: 'physical' as const, physical }),
        }),
      COOLDOWN_MS,
    );

  const choosePact = (level: number, n: number) =>
    run(() =>
      setPactSlots({
        restId,
        slots: Object.fromEntries(
          me.pactSlots.map((s) => [String(s.level), s.level === level ? n : s.chosen]),
        ),
      }),
    );

  const toggleReady = (ready: boolean) => run(() => setReady({ restId, ready }), COOLDOWN_MS);

  return (
    <main className={ui.shell}>
      <div className={ui.column}>
        <h1 className={styles.title}>{kind === 'short' ? p.titleShort : p.titleLong}</h1>
        <section className={`${ui.frame} ${ui.stack}`} aria-label={me.name}>
          <div className={styles.hero}>
            <Token token={me.token} size={72} label={p.tokenOf(me.name)} />
            <h2 className={styles.subtitle}>{me.name}</h2>
            <p className={styles.hpLine}>
              <span aria-hidden="true">
                {me.hp}
                {me.projected !== me.hp ? (
                  <>
                    {' → '}
                    <span className={styles.projected}>{me.projected}</span>
                  </>
                ) : null}
                {' / '}
                {me.hpMax} {t.hp}
              </span>
              <span className={styles.sr}>{p.hpSpoken(me.hp, me.projected, me.hpMax)}</span>
            </p>
          </div>

          {kind === 'short' ? (
            <>
              <HitDice me={me} busy={busy} onSpend={spend} />
              <Pact me={me} busy={busy} onChoose={choosePact} />
              <AlsoRegain me={me} />
            </>
          ) : (
            <LongPreview me={me} />
          )}

          {error ? (
            <p role="alert" className={ui.error}>
              {error}
            </p>
          ) : null}

          <div className={styles.footer}>
            {me.ready ? (
              <>
                <p role="status" className={ui.text}>
                  {p.waiting}
                </p>
                <button
                  type="button"
                  className={ui.btn}
                  disabled={busy}
                  onClick={() => toggleReady(false)}
                >
                  {p.change}
                </button>
              </>
            ) : (
              <button
                type="button"
                className={`${ui.btn} ${ui.primary}`}
                disabled={busy}
                onClick={() => toggleReady(true)}
              >
                {p.ready}
              </button>
            )}
          </div>
        </section>

        {others.length > 0 ? (
          <section className={`${ui.frame} ${ui.stack}`} aria-label={p.others}>
            <h2 className={styles.subtitle}>{p.others}</h2>
            <ul className={styles.list}>
              {others.map((o, i) => (
                <li key={i} className={styles.row}>
                  <span className={styles.rowName}>{o.name}</span>
                  <span className={`${styles.status} ${o.ready ? styles.ready : ''}`}>
                    {o.ready ? p.otherReady : p.otherResting}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </main>
  );
}

function HitDice({
  me,
  busy,
  onSpend,
}: {
  me: Me;
  busy: boolean;
  onSpend: (die: string, physical?: number) => void;
}) {
  const p = useRestPhrases();
  const t = useTerms();
  const left = me.dice.reduce((sum, d) => sum + d.left, 0);
  const total = me.dice.reduce((sum, d) => sum + d.total, 0);
  // Por qué no se puede gastar ninguno más.
  const reason =
    total === 0
      ? p.noDice
      : left === 0
        ? p.noDiceLeft
        : me.projected >= me.hpMax
          ? p.maxReached
          : null;
  return (
    <div className={styles.section} role="group" aria-label={t.hitDice}>
      <h3 className={styles.subtitle}>{total === 0 ? t.hitDice : p.diceLeft(left, total)}</h3>
      {me.ready ? (
        <p className={ui.meta}>{p.changeToSpend}</p>
      ) : (
        me.dice.map((d) => (
          <DieControls key={d.die} die={d} conMod={me.conMod} busy={busy} onSpend={onSpend} />
        ))
      )}
      {reason !== null ? <p className={ui.text}>{reason}</p> : null}
      {/* La lista existe siempre para que el lector anuncie cada dado nuevo. */}
      <ul className={styles.list} aria-label={p.spentTitle} aria-live="polite">
        {me.spent.map((d, i) => (
          <li key={i} className={styles.row}>
            1{d.die}: {d.roll}
            {signed(me.conMod)} = {d.healed} {t.hp}
            {d.healed > d.roll + me.conMod ? ` ${p.minimum}` : ''}
          </li>
        ))}
      </ul>
    </div>
  );
}

function DieControls({
  die,
  conMod,
  busy,
  onSpend,
}: {
  die: Me['dice'][number];
  conMod: number;
  busy: boolean;
  onSpend: (die: string, physical?: number) => void;
}) {
  const p = useRestPhrases();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);
  const errorId = useId();
  const max = faces(die.die);

  if (die.left === 0) return <p className={ui.meta}>{p.noneOfDie(die.die)}</p>;

  function submit(e: FormEvent) {
    e.preventDefault();
    const n = Number(value.trim());
    if (!Number.isInteger(n) || n < 1 || n > max) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setValue('');
    setOpen(false);
    onSpend(die.die, n);
  }

  const disabled = busy || !die.canSpend;
  return (
    <div className={styles.section}>
      <div className={styles.actions}>
        <button
          type="button"
          className={`${ui.btn} ${ui.primary}`}
          disabled={disabled}
          onClick={() => onSpend(die.die)}
        >
          {p.spend(die.die, signed(conMod))}
        </button>
        <button
          type="button"
          className={ui.btn}
          disabled={!die.canSpend}
          aria-label={p.myDieFor(die.die)}
          aria-expanded={open && die.canSpend}
          onClick={() => setOpen((o) => !o)}
        >
          {p.myDie}
        </button>
      </div>
      {open && die.canSpend ? (
        <form className={styles.physical} onSubmit={submit} noValidate>
          <label className={ui.field}>
            {p.dieResult(die.die, max)}
            <input
              className={ui.input}
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              value={value}
              aria-invalid={invalid}
              aria-describedby={invalid ? errorId : undefined}
              onChange={(e) => {
                setValue(e.target.value);
                setInvalid(false);
              }}
            />
          </label>
          <button type="submit" className={ui.btn} disabled={disabled}>
            {p.use}
          </button>
        </form>
      ) : null}
      {open && die.canSpend && invalid ? (
        <p id={errorId} role="alert" className={ui.error}>
          {p.badRoll(max)}
        </p>
      ) : null}
    </div>
  );
}

function Pact({
  me,
  busy,
  onChoose,
}: {
  me: Me;
  busy: boolean;
  onChoose: (level: number, n: number) => void;
}) {
  const p = useRestPhrases();
  if (me.warlock === 'none') return null;
  return (
    <div className={styles.section} role="group" aria-label={p.pactTitle}>
      <h3 className={styles.subtitle}>{p.pactTitle}</h3>
      {me.warlock === 'pure' ? (
        <p className={ui.text}>{p.pactPure}</p>
      ) : me.pactSlots.length === 0 ? (
        <p className={ui.text}>{p.pactNone}</p>
      ) : (
        <>
          <p className={ui.text}>{p.pactMulti}</p>
          <ul className={styles.list}>
            {me.pactSlots.map((s) => (
              <li key={s.level} className={styles.row}>
                <span className={styles.rowName} aria-live="polite">
                  {p.pactLevel(s.level, s.chosen, s.used)}
                </span>
                <span className={styles.stepper}>
                  <button
                    type="button"
                    className={ui.btn}
                    aria-label={p.pactLess(s.level)}
                    disabled={busy || me.ready || s.chosen <= 0}
                    onClick={() => onChoose(s.level, s.chosen - 1)}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    className={ui.btn}
                    aria-label={p.pactMore(s.level)}
                    disabled={busy || me.ready || s.chosen >= s.used}
                    onClick={() => onChoose(s.level, s.chosen + 1)}
                  >
                    +
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function LongPreview({ me }: { me: Me }) {
  const p = useRestPhrases();
  const { lang } = useTerms();
  const lines = me.preview.map((c) => previewLine(c, p, lang)).filter((l) => l !== null);
  return (
    <div className={styles.section} role="group" aria-label={p.willRecover}>
      <h3 className={styles.subtitle}>{p.willRecover}</h3>
      {lines.length === 0 ? (
        <p className={ui.text}>{p.nothingToRecover}</p>
      ) : (
        <ul className={styles.list}>
          {lines.map((line, i) => (
            <li key={i} className={styles.row}>
              {line}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Descanso corto: los usos de rasgos que vuelven al terminar (§6.14). */
function AlsoRegain({ me }: { me: Me }) {
  const p = useCounterPhrases();
  const { lang } = useTerms();
  const lines = me.preview.flatMap((c) =>
    c.kind === 'counter' ? [`${p.uses(c.n)}: ${counterName(c, lang, c.withClass)}`] : [],
  );
  if (lines.length === 0) return null;
  return (
    <div className={styles.section} role="group" aria-label={p.alsoRegain}>
      <h3 className={styles.subtitle}>{p.alsoRegain}</h3>
      <ul className={styles.list}>
        {lines.map((line, i) => (
          <li key={i} className={styles.row}>
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}
