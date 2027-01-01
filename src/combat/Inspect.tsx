import { useMutation, useQuery } from 'convex/react';
import { useCallback, useId, useState } from 'react';
import { api } from '../../convex/_generated/api';
import { adjustDamage } from '../../convex/rules/hp';
import { DAMAGE_TYPES } from '../../convex/rules/sheet';
import { useAreaMasterPhrases } from '../content/phrases/areaMaster';
import { useCombatPhrases } from '../content/phrases/combat';
import { useCounterPhrases } from '../content/phrases/counters';
import { CounterList } from '../counters/CounterList';
import { useTerms, type TermsLang } from '../content/terms';
import { Token } from '../tokens/Token';
import { DualName } from '../ui/DualName';
import { Icon } from '../ui/icons';
import ui from '../ui/ui.module.css';
import { useToast } from '../ui/Toast';
import type { AreaDraft, SaveActionView } from './area/contract';
import { ConditionsPanel } from './ConditionsPanel';
import { DeathSavesPanel } from './DeathSavesPanel';
import type { DiceRequest } from './DiceModal';
import { HpBar } from './HpBar';
import {
  attackIcon,
  condLabel,
  isOut,
  signed,
  statusOf,
  type Combatant,
  type MasterView,
} from './model';
import { combatantNames, inLang, subLine } from './names';
import { errorText, useGameAction } from './useGameAction';
import styles from './combat.module.css';
import { toFeet } from '../content/distance';

type Props = {
  view: MasterView;
  combatant: Combatant;
  onDice: (request: DiceRequest) => void;
  onMove: (id: Combatant['_id'], delta: -1 | 1) => void;
  /** Usar una acción de área (§6.12). */
  onArea: (draft: AreaDraft) => void;
  /** Volver al efecto que ya está abierto. */
  onViewArea: () => void;
};

const toInt = (s: string): number | null => {
  const n = Number(s);
  return s.trim() !== '' && Number.isInteger(n) ? n : null;
};

/** B. Panel de inspección del combatiente seleccionado (DISENO §7). */
export function Inspect({ view, combatant: c, onDice, onMove, onArea, onViewArea }: Props) {
  const { run, dialog } = useGameAction();
  const toast = useToast();
  const t = useTerms();
  const p = useCombatPhrases();
  const areaP = useAreaMasterPhrases();
  const counterP = useCounterPhrases();
  const changeCounter = useMutation(api.combat.changeCounter);
  const onCounterError = useCallback((e: unknown) => toast(errorText(e, p)), [toast, p]);
  const counters = c.counters ?? [];
  // Se intentó usar otra acción con un efecto abierto.
  const [areaBlocked, setAreaBlocked] = useState(false);
  const areaId = useId();
  const names = combatantNames(t, c);
  const name = names.primary;
  // Lo que se guarda va en español; el servidor entrega el nombre en inglés (§9.3).
  const concentration =
    c.concentration === undefined ? undefined : inLang(t, c.concentration, c.concentrationEn);
  const spellTerm = (spell: string) =>
    spell === c.concentration ? (concentration ?? spell) : spell;
  const texts = useMonsterTexts(c);
  const attacks = attacksOf(c, texts, t.lang);
  const reactions = reactionsOf(c, texts, t.lang);
  const setReaction = useMutation(api.combat.setReaction);
  const applyDamage = useMutation(api.combat.applyDamage);
  const heal = useMutation(api.combat.heal);
  const setTempHp = useMutation(api.combat.setTempHp);
  const setHp = useMutation(api.combat.setHp);
  const setInitiative = useMutation(api.combat.setInitiative);
  const setHidden = useMutation(api.combat.setHidden);
  const setAcRevealed = useMutation(api.combat.setAcRevealed);
  const retire = useMutation(api.combat.retireCombatant);
  const endConcentration = useMutation(api.combat.endConcentration);

  const [amount, setAmount] = useState('');
  const [damageType, setDamageType] = useState('');
  const [ignore, setIgnore] = useState(false);
  const [temp, setTemp] = useState('');
  const [hpField, setHpField] = useState('');
  const [initField, setInitField] = useState('');
  const [error, setError] = useState<string | null>(null);

  const isCurrent = view.encounter.currentCombatantId === c._id;
  const status = statusOf(c);
  const amountN = toInt(amount);
  const preview =
    damageType === ''
      ? null
      : adjustDamage(amountN !== null && amountN > 0 ? amountN : 0, damageType, c.traits, ignore);
  const traitEffect = damageType === '' ? 'none' : adjustDamage(1, damageType, c.traits).effect;
  const position = view.combatants.findIndex((x) => x._id === c._id);

  function readAmount(min: number): number | null {
    const n = toInt(amount);
    if (n === null || n < min) {
      setError(min > 0 ? p.needPositive : p.notInteger);
      return null;
    }
    setError(null);
    return n;
  }

  async function onDamage() {
    const n = readAmount(1);
    if (n === null) return;
    const r = await run(() =>
      applyDamage({
        combatantId: c._id,
        amount: n,
        damageType: damageType === '' ? undefined : damageType,
        ignoreTraits: ignore ? true : undefined,
      }),
    );
    if (r === undefined) return;
    setAmount('');
    if (r?.effect !== undefined && r.effect !== 'none')
      toast(p.damageApplied(r.adjusted, p.effectNote[r.effect as keyof typeof p.effectNote]));
  }

  async function onHeal() {
    const n = readAmount(1);
    if (n === null) return;
    if ((await run(() => heal({ combatantId: c._id, amount: n }))) !== undefined) setAmount('');
  }

  async function onTemp(replace: boolean) {
    const n = toInt(temp);
    if (n === null || n < (replace ? 0 : 1)) {
      setError(p.needTemp(replace ? 0 : 1));
      return;
    }
    setError(null);
    if ((await run(() => setTempHp({ combatantId: c._id, amount: n, replace }))) !== undefined) {
      setTemp('');
    }
  }

  async function onSetHp() {
    const n = toInt(hpField);
    if (n === null || n < 0) return setError(p.needHp);
    setError(null);
    if ((await run(() => setHp({ combatantId: c._id, hp: n }))) !== undefined) setHpField('');
  }

  async function onSetInit() {
    const n = toInt(initField);
    if (n === null) return setError(p.needInitiative);
    setError(null);
    if ((await run(() => setInitiative({ combatantId: c._id, initiative: n }))) !== undefined) {
      setInitField('');
    }
  }

  const pending = c.pending ?? [];
  const saveActions: SaveActionView[] = c.saveActions ?? [];

  function startArea(a: SaveActionView, shown: string) {
    // Solo puede haber uno abierto: se avisa antes de que falle el servidor.
    if (view.area) return setAreaBlocked(true);
    setAreaBlocked(false);
    onArea({
      casterId: c._id,
      casterName: name,
      name: a.name,
      nameEn: a.nameEn ?? undefined,
      displayName: shown,
      saveAbility: a.ability,
      dc: a.dc,
      formula: a.formula,
      scaled: false,
      damageType: a.damageType,
      onSave: a.onSave,
    });
  }

  return (
    <section
      className={`${styles.panel} ${styles.corn} ${styles.inspect}`}
      aria-label={p.detailOf(name)}
    >
      <div className={styles.ih}>
        <Token
          token={c.tokenView}
          size={96}
          current={isCurrent}
          hidden={c.hidden}
          defeated={isOut(c)}
          label={name}
        />
        <div className={styles.ii}>
          <h2>
            <DualName names={names} />
            {c.hidden ? (
              <span className={styles.tag}>
                <Icon name="eyeOff" size={16} /> {p.hidden}
              </span>
            ) : null}
          </h2>
          <p className={styles.sub}>
            {subLine(t, c.kind, c.sub)}
            {status ? ` · ${status === 'down' ? p.atZero : p.status[status]}` : ''}
          </p>
        </div>
        <div className={styles.stats}>
          <div className={styles.stb}>
            <span>
              <Icon name="shield" size={20} />
              <b aria-label={`${t.lang === 'en' ? t.armorClass : t.armor} ${c.ac}`}>{c.ac}</b>
            </span>
            <small>{c.kind === 'monster' && c.acRevealed ? p.acRevealed : t.armor}</small>
          </div>
          <div className={styles.stb}>
            <span>
              <Icon name="hourglass" size={20} />
              <b aria-label={p.initiativeAria(c.initiative)}>{c.initiative ?? '–'}</b>
            </span>
            <small>{t.initiative}</small>
          </div>
        </div>
      </div>

      <div className={styles.move}>
        <button
          type="button"
          className={ui.btn}
          disabled={position <= 0}
          aria-label={p.moveEarlier(name)}
          onClick={() => onMove(c._id, -1)}
        >
          {p.moveEarlierButton}
        </button>
        <button
          type="button"
          className={ui.btn}
          disabled={position < 0 || position >= view.combatants.length - 1}
          aria-label={p.moveLater(name)}
          onClick={() => onMove(c._id, 1)}
        >
          {p.moveLaterButton}
        </button>
      </div>

      <HpBar hp={c.hp} hpMax={c.hpMax} hpTemp={c.hpTemp} size="big" label={p.hitPointsOf(name)} />
      {c.hpTemp > 0 ? (
        <p className={styles.tempRow}>
          <span className={styles.tempRing} aria-hidden="true" />
          <b>{c.hpTemp}</b> {t.tempHp}
        </p>
      ) : null}

      <div className={styles.line}>
        <input
          className={`${ui.input} ${styles.amt}`}
          type="number"
          min={0}
          inputMode="numeric"
          placeholder={p.amountShort}
          aria-label={p.amount}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <select
          className={`${ui.input} ${styles.grow}`}
          aria-label={p.damageType}
          value={damageType}
          onChange={(e) => {
            setDamageType(e.target.value);
            setIgnore(false);
          }}
        >
          <option value="">{p.noDamageType}</option>
          {DAMAGE_TYPES.map((type) => {
            const label = t.damageType(type);
            return (
              <option key={type} value={type}>
                {label[0]!.toUpperCase() + label.slice(1)}
              </option>
            );
          })}
        </select>
        <button type="button" className={`${ui.btn} ${styles.dmg}`} onClick={() => void onDamage()}>
          {p.damage}
        </button>
        <button type="button" className={`${ui.btn} ${styles.hl}`} onClick={() => void onHeal()}>
          {p.heal}
        </button>
      </div>
      {traitEffect !== 'none' ? (
        <div className={styles.traitNote} role="status">
          <span>
            {p.traitNote(name, p.effectNote[traitEffect])}
            {preview !== null && amountN !== null && amountN > 0 && !ignore
              ? p.becomes(amountN, preview.amount)
              : '.'}
          </span>
          <label className={styles.check}>
            <input type="checkbox" checked={ignore} onChange={(e) => setIgnore(e.target.checked)} />
            {p.overrideByHand}
          </label>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className={ui.error}>
          {error}
        </p>
      ) : null}

      <div className={styles.line}>
        <input
          className={`${ui.input} ${styles.amt}`}
          type="number"
          min={0}
          inputMode="numeric"
          placeholder={t.tempHpShort}
          aria-label={t.tempHp}
          value={temp}
          onChange={(e) => setTemp(e.target.value)}
        />
        <button type="button" className={ui.btn} onClick={() => void onTemp(false)}>
          {p.giveTempHp}
        </button>
        <button
          type="button"
          className={ui.btn}
          title={p.setExactTitle}
          onClick={() => void onTemp(true)}
        >
          {p.set}
        </button>
      </div>

      <button
        type="button"
        className={`${styles.reactionChip} ${c.reactionUsed ? styles.reactionSpent : ''}`}
        onClick={() => void run(() => setReaction({ combatantId: c._id, used: !c.reactionUsed }))}
      >
        {c.reactionUsed ? p.reactionUsed : p.reactionAvailable}
      </button>

      <ConditionsPanel view={view} combatant={c} />

      {c.concentration !== undefined ? (
        <div className={styles.line}>
          <span className={`${styles.pill} ${styles.conc}`}>{p.concentrating(concentration!)}</span>
          <button
            type="button"
            className={ui.btn}
            onClick={() => void run(() => endConcentration({ combatantId: c._id }))}
          >
            {p.breakConcentration}
          </button>
        </div>
      ) : null}

      {pending.length > 0 ? (
        <section aria-label={p.pendingRolls}>
          <h4 className={styles.h4}>{p.pendingRolls}</h4>
          <ul className={styles.pendingList}>
            {pending.map((q) => {
              const f = p;
              const cond =
                q.kind === 'condition'
                  ? c.conditions.find((x) => x._id === q.conditionId)
                  : undefined;
              const condText = cond ? condLabel(cond, t) : f.aCondition;
              const what =
                q.kind === 'death'
                  ? f.deathSave
                  : q.kind === 'concentration'
                    ? f.concentrationSave(q.spell ? spellTerm(q.spell) : null)
                    : f.saveAgainst(t.ability(q.ability) ?? q.ability, condText);
              const label =
                q.kind === 'death'
                  ? what
                  : q.kind === 'concentration'
                    ? `${what} · ${t.abilityShort('con')}, ${t.dc} ${q.dc}`
                    : `${what} · ${t.dc} ${q.dc}`;
              return (
                <li
                  key={q.kind === 'condition' ? `c-${q.conditionId}` : q.kind}
                  className={styles.pendingRow}
                >
                  <span>{label}</span>
                  <button
                    type="button"
                    className={`${ui.btn} ${ui.primary}`}
                    aria-label={f.rollNamed(label)}
                    onClick={() =>
                      onDice({
                        type: 'pending',
                        actor: { id: c._id, name },
                        title: what,
                        pending:
                          q.kind === 'condition'
                            ? { kind: 'condition', conditionId: q.conditionId }
                            : { kind: q.kind },
                        dc: q.kind === 'death' ? undefined : q.dc,
                        ability:
                          q.kind === 'concentration'
                            ? 'con'
                            : q.kind === 'condition'
                              ? q.ability
                              : undefined,
                      })
                    }
                  >
                    {f.rollVerb}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {c.kind === 'pc' && showDeathSaves(c) ? <DeathSavesPanel combatant={c} /> : null}

      {counters.length > 0 ? (
        <section aria-label={counterP.title}>
          <h4 className={styles.h4}>{counterP.title}</h4>
          <CounterList
            key={c._id}
            counters={counters}
            classes={c.classes}
            onError={onCounterError}
            onChange={(counterId, delta) => changeCounter({ combatantId: c._id, counterId, delta })}
          />
        </section>
      ) : null}

      <section aria-label={p.attacks}>
        <h4 className={styles.h4}>{p.attacks}</h4>
        {c.attacks.length === 0 ? (
          <p className={styles.metaText}>{p.noSheetAttacks}</p>
        ) : (
          <ul className={styles.hotbar}>
            {attacks.map((a) => (
              <li key={a.name} className={styles.hbi}>
                <button
                  type="button"
                  className={styles.slot}
                  aria-label={p.rollAttack(a.shown)}
                  title={a.note ? `${a.shown}: ${toFeet(a.note, t.lang)}` : a.shown}
                  disabled={a.loading}
                  onClick={() =>
                    onDice({
                      type: 'attack',
                      actor: { id: c._id, name },
                      title: a.name,
                      titleEn: a.nameEn,
                      displayTitle: a.shown,
                      bonus: a.bonus,
                      damage: a.damage,
                      damageType: a.damageType,
                      note: a.note,
                    })
                  }
                >
                  <Icon name={attackIcon(a.name)} size={28} />
                  <span className={styles.bn}>{signed(a.bonus)}</span>
                  <span className={styles.dd}>{a.damage ?? '—'}</span>
                </button>
                <span>{a.shown}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {saveActions.length > 0 ? (
        <section aria-label={areaP.title}>
          <h4 className={styles.h4}>{areaP.title}</h4>
          <ul className={styles.hotbar}>
            {saveActions.map((a, i) => {
              const shown = inLang(t, a.name, a.nameEn);
              const ability = t.ability(a.ability) ?? a.ability;
              const id = `${areaId}${i}`;
              return (
                <li key={a.name} className={styles.hbi}>
                  <button
                    type="button"
                    className={styles.slot}
                    aria-label={areaP.use(shown)}
                    aria-describedby={`${id}-cd ${id}-dd ${id}-meta`}
                    onClick={() => startArea(a, shown)}
                  >
                    <Icon name="star4" size={28} />
                    <span id={`${id}-cd`} className={styles.bn}>
                      {t.dc} {a.dc}
                    </span>
                    <span id={`${id}-dd`} className={styles.dd}>
                      {a.formula}
                    </span>
                  </button>
                  <span>{shown}</span>
                  <span id={`${id}-meta`} className={styles.metaText}>
                    {ability} · {t.damageType(a.damageType)}
                  </span>
                </li>
              );
            })}
          </ul>
          {areaBlocked && view.area ? (
            <div className={styles.line} role="status">
              <span className={styles.grow}>{areaP.open}</span>
              <button type="button" className={ui.btn} onClick={onViewArea}>
                {areaP.view}
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      {reactions.length > 0 ? (
        <section aria-label={p.reactions}>
          <h4 className={styles.h4}>{p.reactions}</h4>
          <ul className={styles.reactionList}>
            {reactions.map((r, i) => (
              <li key={i}>
                <div>
                  <b>{r.shown}</b>
                  <p className={styles.metaText}>{toFeet(r.text, t.lang)}</p>
                </div>
                <button
                  type="button"
                  className={ui.btn}
                  aria-label={p.useNamed(r.shown)}
                  disabled={texts.loading}
                  onClick={() =>
                    void run(() =>
                      setReaction({
                        combatantId: c._id,
                        used: true,
                        label: r.name,
                        labelEn: r.nameEn,
                      }),
                    )
                  }
                >
                  {p.use}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <details className={styles.manual}>
        <summary>{p.manual}</summary>
        <div className={styles.line}>
          <input
            className={`${ui.input} ${styles.amt}`}
            type="number"
            min={0}
            inputMode="numeric"
            placeholder={`${t.hp} (${c.hp})`}
            aria-label={p.currentHpAria}
            value={hpField}
            onChange={(e) => setHpField(e.target.value)}
          />
          <button type="button" className={ui.btn} onClick={() => void onSetHp()}>
            {p.setHp}
          </button>
        </div>
        <div className={styles.line}>
          <input
            className={`${ui.input} ${styles.amt}`}
            type="number"
            inputMode="numeric"
            placeholder={`${p.initShort} (${c.initiative ?? '–'})`}
            aria-label={p.setInitiative}
            value={initField}
            onChange={(e) => setInitField(e.target.value)}
          />
          <button type="button" className={ui.btn} onClick={() => void onSetInit()}>
            {p.setInitiative}
          </button>
        </div>
      </details>

      <div className={styles.line}>
        {c.kind === 'monster' ? (
          <>
            <button
              type="button"
              className={ui.btn}
              onClick={() => void run(() => setHidden({ combatantId: c._id, hidden: !c.hidden }))}
            >
              <Icon name="eyeOff" size={18} />
              {c.hidden ? p.revealToPlayers : p.hideFromPlayers}
            </button>
            <button
              type="button"
              className={ui.btn}
              onClick={() =>
                void run(() => setAcRevealed({ combatantId: c._id, revealed: !c.acRevealed }))
              }
            >
              <Icon name="shield" size={18} />
              {c.acRevealed ? p.hideAc : p.revealAc}
            </button>
          </>
        ) : null}
        <button
          type="button"
          className={ui.btn}
          onClick={() =>
            void run(() => retire({ combatantId: c._id, retired: c.retired !== true }))
          }
        >
          <Icon name="skull" size={18} />
          {c.retired === true ? p.rejoin : p.withdraw}
        </button>
      </div>
      {dialog}
    </section>
  );
}

type ShownAttack = Combatant['attacks'][number] & {
  /** Nombre que se lee; `name` sigue siendo el guardado. */
  shown: string;
  nameEn?: string;
  loading: boolean;
};

/**
 * Textos de la ficha del monstruo (§9.3). El inglés se consulta solo para el seleccionado, con
 * cualquier ajuste: el registro recibe siempre el nombre en inglés.
 */
function useMonsterTexts(c: Combatant) {
  const t = useTerms();
  const args =
    c.kind === 'monster' && c.monsterId !== undefined ? { id: c.monsterId as string } : 'skip';
  const stored = useQuery(api.catalog.getMonster, args);
  const en = useQuery(api.catalog.monsterTextEn, args);
  // En inglés, mientras llega no se enseña el español.
  const loading = t.lang === 'en' && args !== 'skip' && (stored === undefined || en === undefined);
  return { stored, en, loading };
}
type MonsterTexts = ReturnType<typeof useMonsterTexts>;

/** Ataques del panel. Sin texto en inglés (`null`), o en español, se muestra lo guardado. */
function attacksOf(
  c: Combatant,
  { stored, en, loading }: MonsterTexts,
  lang: TermsLang,
): ShownAttack[] {
  // `c.attacks` son las acciones con bono, en el mismo orden.
  const actions = (stored?.actions ?? [])
    .map((a, i) => ({ ...a, i }))
    .filter((a) => a.bonus !== undefined);
  return c.attacks.map((a, n) => {
    const action = actions[n]?.name === a.name ? actions[n] : undefined;
    const text = action === undefined ? null : (en?.actions[action.i] ?? null);
    if (loading) return { ...a, note: null, shown: '…', loading };
    if (text === null) return { ...a, shown: a.name, loading };
    if (lang === 'es') return { ...a, shown: a.name, nameEn: text.name, loading };
    return {
      ...a,
      note: a.note === null ? null : text.text,
      shown: text.name,
      nameEn: text.name,
      loading,
    };
  });
}

/** Reacciones de la ficha, en el orden del monstruo (igual que su texto en inglés). */
function reactionsOf(c: Combatant, { en, loading }: MonsterTexts, lang: TermsLang) {
  return c.reactions.map((r, i) => {
    const text = en?.reactions?.[i] ?? null;
    const english = lang === 'en' && text !== null;
    return {
      name: r.name,
      nameEn: text?.name,
      shown: loading ? '…' : english ? text.name : r.name,
      text: loading ? '' : english ? text.text : r.text,
    };
  });
}

/** Solo con 0 PV, con algún contador, o estable o muerto. */
function showDeathSaves(c: Combatant) {
  return (
    c.hp === 0 ||
    c.deathSaves.successes > 0 ||
    c.deathSaves.failures > 0 ||
    c.stable === true ||
    c.dead === true
  );
}
