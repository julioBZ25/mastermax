import { useMutation } from 'convex/react';
import { useState } from 'react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { conditionSummary, useCombatPhrases } from '../../content/phrases/combat';
import { useTerms } from '../../content/terms';
import { formatBonus, isAbilityKey, spellSaveDc } from '../../rules/sheet';
import { Token } from '../../tokens/Token';
import { WithHelp } from '../../ui/Glossary';
import { HpOrb } from '../../ui/HpOrb';
import { Icon } from '../../ui/icons';
import ui from '../../ui/ui.module.css';
import type { DiceRequest } from '../DiceModal';
import { inLang, primaryName } from '../names';
import { useGameAction } from '../useGameAction';
import {
  classLine,
  isOut,
  pendingOf,
  type PendingItem,
  type Me,
  type PCond,
  type PlayerView,
  type Sheet,
  type TurnState,
} from './model';
import styles from './player.module.css';
import { toFeet } from '../../content/distance';

/* 2. Cinta de turno ------------------------------------------------------ */

export function TurnRibbon({ view, state }: { view: PlayerView; state: TurnState }) {
  const current = view.combatants.find((c) => c._id === view.encounter.currentCombatantId);
  const t = useTerms();
  const p = useCombatPhrases();
  const text = {
    mine: p.yourTurn,
    next: p.youAreNext,
    enemies: p.enemiesTurn,
    passing: p.passingTurn,
    setup: p.settingUp,
    other: p.turnOf(current === undefined ? null : primaryName(t, current)),
  }[state];
  const cls = [
    styles.ribbon,
    state === 'mine' ? styles.ribbonMine : '',
    state === 'next' ? styles.ribbonNext : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    // La clave reinicia el pulso de una sola vez cada vez que cambia el estado.
    <div key={state} className={cls} role="status" data-state={state}>
      <span>{text}</span>
      {view.encounter.round >= 1 ? (
        <span className={styles.round} aria-label={p.roundN(view.encounter.round)}>
          R{view.encounter.round}
        </span>
      ) : null}
    </div>
  );
}

/* 3. Mini franja de iniciativa ------------------------------------------- */

export function MiniStrip({ view }: { view: PlayerView }) {
  const cur = view.encounter.currentCombatantId;
  const t = useTerms();
  const p = useCombatPhrases();
  return (
    <ul className={styles.mini} aria-label={p.initiativeStrip}>
      {view.combatants
        .filter((c) => !c.retired)
        .map((c) => (
          <li key={c._id}>
            <Token
              token={c.portrait}
              size={34}
              current={c._id === cur}
              defeated={c.kind === 'monster' && c.defeated}
              label={primaryName(t, c)}
            />
          </li>
        ))}
    </ul>
  );
}

/* Fase de iniciativa (ronda 0) -------------------------------------------- */

export function InitiativeCard({
  view,
  me,
  openDice,
}: {
  view: PlayerView;
  me: Me;
  openDice: (r: DiceRequest) => void;
}) {
  const t = useTerms();
  const p = useCombatPhrases();
  if (me.initiative === undefined) {
    return (
      <section className={styles.card} aria-labelledby="ini-t">
        <h2 id="ini-t" className={styles.cardTitle}>
          {p.rollYourInitiative}
        </h2>
        <p className={styles.cardText}>{p.initiativeHow(formatBonus(me.initMod))}</p>
        <button
          type="button"
          className={`${ui.btn} ${ui.primary}`}
          onClick={() =>
            openDice({
              type: 'initiative',
              actor: { id: me._id, name: me.name },
              title: t.initiative,
              bonus: me.initMod,
            })
          }
        >
          {p.rollInitiative}
        </button>
      </section>
    );
  }
  const missing = view.combatants.filter((c) => c.initiative === undefined && !isOut(c));
  return (
    <section className={styles.card} aria-labelledby="ini-t">
      <h2 id="ini-t" className={styles.cardTitle}>
        {p.initiativeValue(me.initiative)}
      </h2>
      <p className={styles.cardText}>{p.waitingMasterDots}</p>
      {missing.length > 0 ? (
        <p className={styles.meta}>
          {p.missingRoll(missing.map((c) => primaryName(t, c)).join(', '))}
        </p>
      ) : null}
    </section>
  );
}

/* 4. Héroe ----------------------------------------------------------------- */

export function Hero({ me, sheet, mine }: { me: Me; sheet: Sheet | undefined; mine: boolean }) {
  const t = useTerms();
  const p = useCombatPhrases();
  const ability = sheet?.spellAbility ?? null;
  const dc =
    sheet !== undefined && ability !== null && isAbilityKey(ability)
      ? spellSaveDc(sheet.abilities, ability, sheet.level)
      : null;
  return (
    <>
      <div className={styles.hero}>
        <div className={styles.heroLeft}>
          <Token token={me.portrait} size={92} current={mine} label={p.tokenOf(me.name)} />
          <h2 className={styles.heroName}>{me.name}</h2>
          <p className={styles.sub}>
            {sheet === undefined ? '' : classLine(sheet, t) || p.character}
          </p>
        </div>
        <WithHelp term="hp" layout="corner">
          <HpOrb hp={me.hp} hpMax={me.hpMax} hpTemp={me.hpTemp} size={132} />
        </WithHelp>
      </div>
      <div className={styles.stats}>
        <WithHelp term="ac" layout="inline">
          <span className={styles.stat} role="group" aria-label={`${t.armorClass} ${me.ac}`}>
            <Icon name="shield" /> <b>{me.ac}</b> <small>{t.ac}</small>
          </span>
        </WithHelp>
        <WithHelp term="initiative" layout="inline">
          <span
            className={styles.stat}
            role="group"
            aria-label={`${t.initiative} ${formatBonus(me.initMod)}`}
          >
            <Icon name="hourglass" /> <b>{formatBonus(me.initMod)}</b> <small>{t.initiative}</small>
          </span>
        </WithHelp>
        {dc !== null ? (
          <WithHelp term="dc" layout="inline">
            <span
              className={`${styles.stat} ${styles.statMana}`}
              role="group"
              aria-label={`${t.spellSaveDc} ${dc}`}
            >
              <Icon name="star4" /> <b>{dc}</b> <small>{t.dc}</small>
            </span>
          </WithHelp>
        ) : null}
      </div>
    </>
  );
}

/* 4. Control de PV propio -------------------------------------------------- */

export function HpControl({ me, onActed }: { me: Me; onActed?: () => void }) {
  const applyDamage = useMutation(api.combat.applyDamage);
  const heal = useMutation(api.combat.heal);
  const setTempHp = useMutation(api.combat.setTempHp);
  const { run, dialog } = useGameAction();
  const t = useTerms();
  const p = useCombatPhrases();
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);

  function read(): number | null {
    const n = Number(amount);
    if (amount.trim() === '' || !Number.isInteger(n) || n < 1) {
      setError(p.needPositive);
      return null;
    }
    setError(null);
    return n;
  }
  async function go(fn: (n: number) => Promise<unknown>) {
    const n = read();
    if (n === null) return;
    if ((await run(() => fn(n))) !== undefined) {
      setAmount('');
      onActed?.();
    }
  }

  return (
    <section aria-label={p.myHitPoints}>
      <div className={styles.hpRow}>
        <input
          className={ui.input}
          type="number"
          min={1}
          inputMode="numeric"
          placeholder={p.amountShort}
          aria-label={p.amount}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <button
          type="button"
          className={`${ui.btn} ${ui.danger}`}
          onClick={() => void go((n) => applyDamage({ combatantId: me._id, amount: n }))}
        >
          {p.damage}
        </button>
        <button
          type="button"
          className={`${ui.btn} ${styles.heal}`}
          onClick={() => void go((n) => heal({ combatantId: me._id, amount: n }))}
        >
          {p.heal}
        </button>
        <button
          type="button"
          className={`${ui.btn} ${styles.tempBtn}`}
          onClick={() => void go((n) => setTempHp({ combatantId: me._id, amount: n }))}
        >
          {t.tempHp}
        </button>
      </div>
      {error ? (
        <p role="alert" className={ui.error} style={{ marginTop: 8 }}>
          {error}
        </p>
      ) : null}
      {dialog}
    </section>
  );
}

/* 5. Estados y concentración ----------------------------------------------- */

export function Conditions({ me, inRounds }: { me: Me; inRounds: boolean }) {
  const setReaction = useMutation(api.combat.setReaction);
  const { run, dialog } = useGameAction();
  const t = useTerms();
  const p = useCombatPhrases();
  const condLabel = (c: PCond) =>
    t.condition(c.conditionKey, c.custom) + (c.level !== undefined ? ` ${c.level}` : '');
  if (!inRounds && me.conditions.length === 0 && me.concentration === undefined) return null;
  return (
    <section aria-label={p.conditions}>
      <ul className={styles.conds}>
        {inRounds ? (
          <li>
            {me.reactionUsed ? (
              <span className={`${styles.reaction} ${styles.reactionUsed}`}>{p.reactionUsed}</span>
            ) : (
              <button
                type="button"
                className={styles.reaction}
                onClick={() => void run(() => setReaction({ combatantId: me._id, used: true }))}
              >
                {p.reactionAvailable}
              </button>
            )}
          </li>
        ) : null}
        {me.conditions.map((c, i) => (
          <li key={`${c.conditionKey}-${i}`}>
            <span className={styles.pill}>
              {condLabel(c)}
              {c.duration.kind === 'rounds' && 'rounds' in c.duration ? (
                <em aria-label={p.rounds(c.duration.rounds as number)}>{c.duration.rounds}</em>
              ) : null}
            </span>
            {c.description ? (
              <p className={styles.condText}>
                {/* El resumen del SRD llega en español; lo escrito a mano se muestra tal cual. */}
                {toFeet(
                  c.custom === undefined && t.lang === 'en'
                    ? (conditionSummary(c.conditionKey, t.lang) ?? c.description)
                    : c.description,
                  t.lang,
                )}
              </p>
            ) : null}
          </li>
        ))}
        {me.concentration !== undefined ? (
          <li>
            <span className={`${styles.pill} ${styles.pillMana}`}>
              {p.concentrating(inLang(t, me.concentration, me.concentrationEn))}
            </span>
          </li>
        ) : null}
      </ul>
      {dialog}
    </section>
  );
}

/* 6. Tiradas pendientes y salvaciones contra muerte -------------------------- */

export function Pending({ me, openDice }: { me: Me; openDice: (r: DiceRequest) => void }) {
  const t = useTerms();
  const f = useCombatPhrases();
  const actor = { id: me._id, name: me.name };
  const pending = pendingOf(me).filter((q) => q.kind !== 'death');
  const death = pendingOf(me).some((q) => q.kind === 'death');
  const spellName = (q: PendingItem) =>
    q.spell === undefined ? null : inLang(t, q.spell, q.spellEn);
  const conditionName = (q: PendingItem) => inLang(t, q.name ?? f.conditionWord, q.nameEn);
  return (
    <>
      {me.dead === true ? (
        <section className={`${styles.card} ${styles.deathCard}`} aria-labelledby="muerte-t">
          <h2 id="muerte-t" className={styles.cardTitle}>
            {f.pcDied}
          </h2>
          <p className={styles.cardText}>{f.pcDiedText}</p>
        </section>
      ) : me.hp === 0 ? (
        <section className={`${styles.card} ${styles.deathCard}`} aria-labelledby="muerte-t">
          <h2 id="muerte-t" className={styles.cardTitle}>
            {f.deathSaves}
          </h2>
          <Pips label={f.successes} count={me.deathSaves.successes} tone={styles.pipOk!} />
          <Pips label={f.failures} count={me.deathSaves.failures} tone={styles.pipBad!} />
          {me.stable ? (
            <p className={styles.cardText}>{f.stableText}</p>
          ) : death ? (
            <>
              <p className={styles.cardText}>{f.deathRules}</p>
              <button
                type="button"
                className={`${ui.btn} ${ui.primary}`}
                onClick={() =>
                  openDice({
                    type: 'pending',
                    actor,
                    title: f.deathSave,
                    pending: { kind: 'death' },
                  })
                }
              >
                {f.rollDeathSave}
              </button>
            </>
          ) : (
            <p className={styles.cardText}>{f.deathSaveLater}</p>
          )}
        </section>
      ) : null}
      {pending.map((p, i) =>
        p.kind === 'concentration' ? (
          <section key={`c${i}`} className={styles.card} aria-label={f.concentrationPending}>
            <h2 className={styles.cardTitle}>{f.concentrationCard(p.dc)}</h2>
            <p className={styles.cardText}>
              {f.concentrationText(t.ability('con')!, spellName(p))}
            </p>
            <button
              type="button"
              className={`${ui.btn} ${ui.primary}`}
              onClick={() =>
                openDice({
                  type: 'pending',
                  actor,
                  title: f.concentration,
                  pending: { kind: 'concentration' },
                  dc: p.dc,
                  ability: 'con',
                })
              }
            >
              {f.rollConcentration}
            </button>
          </section>
        ) : (
          <section key={`s${i}`} className={styles.card} aria-label={f.savePending}>
            <h2 className={styles.cardTitle}>
              {conditionName(p)} · {t.dc} {p.dc}
            </h2>
            <p className={styles.cardText}>
              {f.saveText(t.ability(p.ability ?? '') ?? p.ability ?? '')}
            </p>
            <button
              type="button"
              className={`${ui.btn} ${ui.primary}`}
              onClick={() =>
                openDice({
                  type: 'pending',
                  actor,
                  title: f.conditionSaveTitle(conditionName(p)),
                  pending: {
                    kind: 'condition',
                    conditionId: p.conditionId as Id<'combatantConditions'>,
                  },
                  dc: p.dc,
                  ability: p.ability,
                })
              }
            >
              {f.rollSave}
            </button>
          </section>
        ),
      )}
    </>
  );
}

function Pips({ label, count, tone }: { label: string; count: number; tone: string }) {
  const p = useCombatPhrases();
  return (
    <div className={styles.pips} role="img" aria-label={p.pips(label, count)}>
      <span className={styles.pipLabel} aria-hidden="true">
        {label}
      </span>
      {[1, 2, 3].map((n) => (
        <i key={n} className={`${styles.pip} ${count >= n ? tone : ''}`} />
      ))}
    </div>
  );
}
