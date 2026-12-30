import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { adjustDamage } from '../../convex/rules/hp';
import { DAMAGE_TYPES } from '../../convex/rules/sheet';
import { useTerms } from '../content/terms';
import { Token } from '../tokens/Token';
import { Icon } from '../ui/icons';
import ui from '../ui/ui.module.css';
import { useToast } from '../ui/Toast';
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
import { useGameAction } from './useGameAction';
import styles from './combat.module.css';

type Props = {
  view: MasterView;
  combatant: Combatant;
  onDice: (request: DiceRequest) => void;
  onMove: (id: Combatant['_id'], delta: -1 | 1) => void;
};

const EFFECT_NOTE: Record<string, string> = {
  immune: 'inmune: el daño se anula',
  resist: 'resistencia: la mitad, redondeando hacia abajo',
  vuln: 'vulnerabilidad: el doble',
  resistVuln: 'resistencia y vulnerabilidad: primero la mitad y luego el doble',
};

const STATUS_TEXT: Record<string, string> = {
  dead: 'Muerto',
  defeated: 'Derrotado',
  retired: 'Retirado',
  stable: 'Estable',
};

const toInt = (s: string): number | null => {
  const n = Number(s);
  return s.trim() !== '' && Number.isInteger(n) ? n : null;
};

/** B. Panel de inspección del combatiente seleccionado (DISENO §7). */
export function Inspect({ view, combatant: c, onDice, onMove }: Props) {
  const { run, dialog } = useGameAction();
  const toast = useToast();
  const t = useTerms();
  // La concentración se guarda con el nombre en español: el inglés sale de la hoja del PJ.
  const caster = useQuery(
    api.characters.get,
    t.lang === 'en' && c.characterId !== undefined && c.concentration !== undefined
      ? { characterId: c.characterId as Id<'characters'> }
      : 'skip',
  );
  const spellTerm = (name: string) => {
    const s = caster?.spells?.find((x) => x.nameEs === name);
    return s ? t.spell(s).primary : name;
  };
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
      setError(min > 0 ? 'Escribe una cantidad entera mayor que 0.' : 'Escribe un número entero.');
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
      toast(`Se aplicaron ${r.adjusted} de daño (${EFFECT_NOTE[r.effect]}).`);
  }

  async function onHeal() {
    const n = readAmount(1);
    if (n === null) return;
    if ((await run(() => heal({ combatantId: c._id, amount: n }))) !== undefined) setAmount('');
  }

  async function onTemp(replace: boolean) {
    const n = toInt(temp);
    if (n === null || n < (replace ? 0 : 1)) {
      setError(`Escribe los ${t.tempHp} (${replace ? 0 : 1} o más).`);
      return;
    }
    setError(null);
    if ((await run(() => setTempHp({ combatantId: c._id, amount: n, replace }))) !== undefined) {
      setTemp('');
    }
  }

  async function onSetHp() {
    const n = toInt(hpField);
    if (n === null || n < 0) return setError(`Los ${t.hp} deben ser un entero de 0 o más.`);
    setError(null);
    if ((await run(() => setHp({ combatantId: c._id, hp: n }))) !== undefined) setHpField('');
  }

  async function onSetInit() {
    const n = toInt(initField);
    if (n === null) return setError('La iniciativa debe ser un número entero.');
    setError(null);
    if ((await run(() => setInitiative({ combatantId: c._id, initiative: n }))) !== undefined) {
      setInitField('');
    }
  }

  const pending = c.pending ?? [];

  return (
    <section
      className={`${styles.panel} ${styles.corn} ${styles.inspect}`}
      aria-label={`Detalle de ${c.name}`}
    >
      <div className={styles.ih}>
        <Token
          token={c.tokenView}
          size={96}
          current={isCurrent}
          hidden={c.hidden}
          defeated={isOut(c)}
          label={c.name}
        />
        <div className={styles.ii}>
          <h2>
            {c.name}
            {c.hidden ? (
              <span className={styles.tag}>
                <Icon name="eyeOff" size={16} /> Oculto
              </span>
            ) : null}
          </h2>
          <p className={styles.sub}>
            {t.combatantSub(c.kind, c.sub)}
            {status ? ` · ${status === 'down' ? `A 0 ${t.hp}` : STATUS_TEXT[status]}` : ''}
          </p>
        </div>
        <div className={styles.stats}>
          <div className={styles.stb}>
            <span>
              <Icon name="shield" size={20} />
              <b aria-label={`${t.lang === 'en' ? t.armorClass : t.armor} ${c.ac}`}>{c.ac}</b>
            </span>
            <small>{c.kind === 'monster' && c.acRevealed ? `${t.ac} revelada` : t.armor}</small>
          </div>
          <div className={styles.stb}>
            <span>
              <Icon name="hourglass" size={20} />
              <b aria-label={`Iniciativa ${c.initiative ?? 'sin tirar'}`}>{c.initiative ?? '–'}</b>
            </span>
            <small>Iniciativa</small>
          </div>
        </div>
      </div>

      <div className={styles.move}>
        <button
          type="button"
          className={ui.btn}
          disabled={position <= 0}
          aria-label={`Mover ${c.name} antes en el orden`}
          onClick={() => onMove(c._id, -1)}
        >
          ← Mover antes
        </button>
        <button
          type="button"
          className={ui.btn}
          disabled={position < 0 || position >= view.combatants.length - 1}
          aria-label={`Mover ${c.name} después en el orden`}
          onClick={() => onMove(c._id, 1)}
        >
          Mover después →
        </button>
      </div>

      <HpBar
        hp={c.hp}
        hpMax={c.hpMax}
        hpTemp={c.hpTemp}
        size="big"
        label={`${t.hitPoints} de ${c.name}`}
      />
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
          placeholder="Cant."
          aria-label="Cantidad"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <select
          className={`${ui.input} ${styles.grow}`}
          aria-label="Tipo de daño"
          value={damageType}
          onChange={(e) => {
            setDamageType(e.target.value);
            setIgnore(false);
          }}
        >
          <option value="">Sin tipo de daño</option>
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
          Daño
        </button>
        <button type="button" className={`${ui.btn} ${styles.hl}`} onClick={() => void onHeal()}>
          Curar
        </button>
      </div>
      {traitEffect !== 'none' ? (
        <div className={styles.traitNote} role="status">
          <span>
            {c.name} tiene {EFFECT_NOTE[traitEffect]}
            {preview !== null && amountN !== null && amountN > 0 && !ignore
              ? `: ${amountN} pasa a ${preview.amount}.`
              : '.'}
          </span>
          <label className={styles.check}>
            <input type="checkbox" checked={ignore} onChange={(e) => setIgnore(e.target.checked)} />
            Anular a mano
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
          Dar {t.tempHp}
        </button>
        <button
          type="button"
          className={ui.btn}
          title="Fija el valor exacto (0 los quita), sin la regla del mayor"
          onClick={() => void onTemp(true)}
        >
          Fijar
        </button>
      </div>

      <ConditionsPanel view={view} combatant={c} />

      {c.concentration !== undefined ? (
        <div className={styles.line}>
          <span className={`${styles.pill} ${styles.conc}`}>
            Concentrado: {spellTerm(c.concentration)}
          </span>
          <button
            type="button"
            className={ui.btn}
            onClick={() => void run(() => endConcentration({ combatantId: c._id }))}
          >
            Romper
          </button>
        </div>
      ) : null}

      {pending.length > 0 ? (
        <section aria-label="Tiradas pendientes">
          <h4 className={styles.h4}>Tiradas pendientes</h4>
          <ul className={styles.pendingList}>
            {pending.map((p) => {
              const cond =
                p.kind === 'condition'
                  ? c.conditions.find((x) => x._id === p.conditionId)
                  : undefined;
              const condText = cond ? condLabel(cond, t) : 'un estado';
              const label =
                p.kind === 'death'
                  ? 'Salvación contra muerte'
                  : p.kind === 'concentration'
                    ? `Salvación de concentración${p.spell ? ` (${spellTerm(p.spell)})` : ''} · ${t.abilityShort('con')}, ${t.dc} ${p.dc}`
                    : `Salvación de ${t.ability(p.ability) ?? p.ability} contra ${condText} · ${t.dc} ${p.dc}`;
              return (
                <li
                  key={p.kind === 'condition' ? `c-${p.conditionId}` : p.kind}
                  className={styles.pendingRow}
                >
                  <span>{label}</span>
                  <button
                    type="button"
                    className={`${ui.btn} ${ui.primary}`}
                    aria-label={`Tirar: ${label}`}
                    onClick={() =>
                      onDice({
                        type: 'pending',
                        actor: { id: c._id, name: c.name },
                        title:
                          p.kind === 'death' ? 'Salvación contra muerte' : label.split(' · ')[0]!,
                        pending:
                          p.kind === 'condition'
                            ? { kind: 'condition', conditionId: p.conditionId }
                            : { kind: p.kind },
                        dc: p.kind === 'death' ? undefined : p.dc,
                        ability:
                          p.kind === 'concentration'
                            ? 'con'
                            : p.kind === 'condition'
                              ? p.ability
                              : undefined,
                      })
                    }
                  >
                    Tirar
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {c.kind === 'pc' && showDeathSaves(c) ? <DeathSavesPanel combatant={c} /> : null}

      <section aria-label="Ataques">
        <h4 className={styles.h4}>Ataques</h4>
        {c.attacks.length === 0 ? (
          <p className={styles.metaText}>Sin ataques en su ficha.</p>
        ) : (
          <ul className={styles.hotbar}>
            {c.attacks.map((a) => (
              <li key={a.name} className={styles.hbi}>
                <button
                  type="button"
                  className={styles.slot}
                  aria-label={`Tirar ${a.name}`}
                  title={a.note ? `${a.name}: ${a.note}` : a.name}
                  onClick={() =>
                    onDice({
                      type: 'attack',
                      actor: { id: c._id, name: c.name },
                      title: a.name,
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
                <span>{a.name}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className={styles.manual}>
        <summary>Ajustes manuales</summary>
        <div className={styles.line}>
          <input
            className={`${ui.input} ${styles.amt}`}
            type="number"
            min={0}
            inputMode="numeric"
            placeholder={`${t.hp} (${c.hp})`}
            aria-label={`Fijar ${t.hp} actuales`}
            value={hpField}
            onChange={(e) => setHpField(e.target.value)}
          />
          <button type="button" className={ui.btn} onClick={() => void onSetHp()}>
            Fijar {t.hp}
          </button>
        </div>
        <div className={styles.line}>
          <input
            className={`${ui.input} ${styles.amt}`}
            type="number"
            inputMode="numeric"
            placeholder={`Ini. (${c.initiative ?? '–'})`}
            aria-label="Fijar iniciativa"
            value={initField}
            onChange={(e) => setInitField(e.target.value)}
          />
          <button type="button" className={ui.btn} onClick={() => void onSetInit()}>
            Fijar iniciativa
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
              {c.hidden ? 'Revelar a los jugadores' : 'Ocultar a los jugadores'}
            </button>
            <button
              type="button"
              className={ui.btn}
              onClick={() =>
                void run(() => setAcRevealed({ combatantId: c._id, revealed: !c.acRevealed }))
              }
            >
              <Icon name="shield" size={18} />
              {c.acRevealed ? `Ocultar ${t.ac}` : `Revelar ${t.ac}`}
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
          {c.retired === true ? 'Reincorporar' : 'Retirar'}
        </button>
      </div>
      {dialog}
    </section>
  );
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
