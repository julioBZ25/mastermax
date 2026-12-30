import { useMutation } from 'convex/react';
import { useState } from 'react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { useTerms } from '../../content/terms';
import { formatBonus, isAbilityKey, spellSaveDc } from '../../rules/sheet';
import { Token } from '../../tokens/Token';
import { HpOrb } from '../../ui/HpOrb';
import { Icon } from '../../ui/icons';
import ui from '../../ui/ui.module.css';
import type { DiceRequest } from '../DiceModal';
import { useGameAction } from '../useGameAction';
import {
  classLine,
  isOut,
  pendingOf,
  type Me,
  type PCond,
  type PlayerView,
  type Sheet,
  type TurnState,
} from './model';
import styles from './player.module.css';

/* 2. Cinta de turno ------------------------------------------------------ */

export function TurnRibbon({ view, state }: { view: PlayerView; state: TurnState }) {
  const current = view.combatants.find((c) => c._id === view.encounter.currentCombatantId);
  const text = {
    mine: 'Tu turno',
    next: 'Vas después',
    enemies: 'Turno de los enemigos',
    passing: 'Pasando el turno…',
    setup: 'Preparando el combate',
    other: `Turno de ${current?.name ?? 'otro combatiente'}`,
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
        <span className={styles.round} aria-label={`Ronda ${view.encounter.round}`}>
          R{view.encounter.round}
        </span>
      ) : null}
    </div>
  );
}

/* 3. Mini franja de iniciativa ------------------------------------------- */

export function MiniStrip({ view }: { view: PlayerView }) {
  const cur = view.encounter.currentCombatantId;
  return (
    <ul className={styles.mini} aria-label="Franja de iniciativa">
      {view.combatants
        .filter((c) => !c.retired)
        .map((c) => (
          <li key={c._id}>
            <Token
              token={c.portrait}
              size={34}
              current={c._id === cur}
              defeated={c.kind === 'monster' && c.defeated}
              label={c.name}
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
  if (me.initiative === undefined) {
    return (
      <section className={styles.card} aria-labelledby="ini-t">
        <h2 id="ini-t" className={styles.cardTitle}>
          Tira tu iniciativa
        </h2>
        <p className={styles.cardText}>
          d20 {formatBonus(me.initMod)}. Con tu dado físico o con el de la app.
        </p>
        <button
          type="button"
          className={`${ui.btn} ${ui.primary}`}
          onClick={() =>
            openDice({
              type: 'initiative',
              actor: { id: me._id, name: me.name },
              title: 'Iniciativa',
              bonus: me.initMod,
            })
          }
        >
          Tirar iniciativa
        </button>
      </section>
    );
  }
  const missing = view.combatants.filter((c) => c.initiative === undefined && !isOut(c));
  return (
    <section className={styles.card} aria-labelledby="ini-t">
      <h2 id="ini-t" className={styles.cardTitle}>
        Iniciativa: {me.initiative}
      </h2>
      <p className={styles.cardText}>Esperando al Master…</p>
      {missing.length > 0 ? (
        <p className={styles.meta}>Falta por tirar: {missing.map((c) => c.name).join(', ')}.</p>
      ) : null}
    </section>
  );
}

/* 4. Héroe ----------------------------------------------------------------- */

export function Hero({ me, sheet, mine }: { me: Me; sheet: Sheet | undefined; mine: boolean }) {
  const t = useTerms();
  const ability = sheet?.spellAbility ?? null;
  const dc =
    sheet !== undefined && ability !== null && isAbilityKey(ability)
      ? spellSaveDc(sheet.abilities, ability, sheet.level)
      : null;
  return (
    <>
      <div className={styles.hero}>
        <div className={styles.heroLeft}>
          <Token token={me.portrait} size={92} current={mine} label={`Token de ${me.name}`} />
          <h2 className={styles.heroName}>{me.name}</h2>
          <p className={styles.sub}>
            {sheet === undefined ? '' : classLine(sheet, t) || 'Personaje'}
          </p>
        </div>
        <HpOrb hp={me.hp} hpMax={me.hpMax} hpTemp={me.hpTemp} size={132} />
      </div>
      <div className={styles.stats}>
        <span className={styles.stat} role="group" aria-label={`${t.armorClass} ${me.ac}`}>
          <Icon name="shield" /> <b>{me.ac}</b> <small>{t.ac}</small>
        </span>
        <span
          className={styles.stat}
          role="group"
          aria-label={`Iniciativa ${formatBonus(me.initMod)}`}
        >
          <Icon name="hourglass" /> <b>{formatBonus(me.initMod)}</b> <small>Iniciativa</small>
        </span>
        {dc !== null ? (
          <span
            className={`${styles.stat} ${styles.statMana}`}
            role="group"
            aria-label={`${t.dc} de conjuros ${dc}`}
          >
            <Icon name="star4" /> <b>{dc}</b> <small>{t.dc}</small>
          </span>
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
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);

  function read(): number | null {
    const n = Number(amount);
    if (amount.trim() === '' || !Number.isInteger(n) || n < 1) {
      setError('Escribe una cantidad entera mayor que 0.');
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
    <section aria-label={`Mis ${t.lang === 'en' ? t.hitPoints : 'puntos de golpe'}`}>
      <div className={styles.hpRow}>
        <input
          className={ui.input}
          type="number"
          min={1}
          inputMode="numeric"
          placeholder="Cant."
          aria-label="Cantidad"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <button
          type="button"
          className={`${ui.btn} ${ui.danger}`}
          onClick={() => void go((n) => applyDamage({ combatantId: me._id, amount: n }))}
        >
          Daño
        </button>
        <button
          type="button"
          className={`${ui.btn} ${styles.heal}`}
          onClick={() => void go((n) => heal({ combatantId: me._id, amount: n }))}
        >
          Curar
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

/** Nombre principal de un conjuro de la hoja a partir del que guarda el combate (en español). */
function useSheetSpellName(sheet: Sheet | undefined) {
  const t = useTerms();
  return (name: string) => {
    const s = sheet?.spells.find((x) => x.nameEs === name);
    return s ? t.spell(s).primary : name;
  };
}

export function Conditions({ me, sheet }: { me: Me; sheet?: Sheet }) {
  const t = useTerms();
  const spellName = useSheetSpellName(sheet);
  const condLabel = (c: PCond) =>
    t.condition(c.conditionKey, c.custom) + (c.level !== undefined ? ` ${c.level}` : '');
  if (me.conditions.length === 0 && me.concentration === undefined) return null;
  return (
    <section aria-label="Estados">
      <ul className={styles.conds}>
        {me.conditions.map((c, i) => (
          <li key={`${c.conditionKey}-${i}`}>
            <span className={styles.pill}>
              {condLabel(c)}
              {c.duration.kind === 'rounds' && 'rounds' in c.duration ? (
                <em aria-label={`${c.duration.rounds} rondas`}>{c.duration.rounds}</em>
              ) : null}
            </span>
            {c.description ? <p className={styles.condText}>{c.description}</p> : null}
          </li>
        ))}
        {me.concentration !== undefined ? (
          <li>
            <span className={`${styles.pill} ${styles.pillMana}`}>
              Concentrado: {spellName(me.concentration)}
            </span>
          </li>
        ) : null}
      </ul>
    </section>
  );
}

/* 6. Tiradas pendientes y salvaciones contra muerte -------------------------- */

export function Pending({
  me,
  sheet,
  openDice,
}: {
  me: Me;
  sheet?: Sheet;
  openDice: (r: DiceRequest) => void;
}) {
  const t = useTerms();
  const spellName = useSheetSpellName(sheet);
  const actor = { id: me._id, name: me.name };
  const pending = pendingOf(me).filter((p) => p.kind !== 'death');
  const death = pendingOf(me).some((p) => p.kind === 'death');
  return (
    <>
      {me.dead === true ? (
        <section className={`${styles.card} ${styles.deathCard}`} aria-labelledby="muerte-t">
          <h2 id="muerte-t" className={styles.cardTitle}>
            Tu personaje ha muerto
          </h2>
          <p className={styles.cardText}>
            El Master puede revertirlo si la historia lo pide. Pregúntale.
          </p>
        </section>
      ) : me.hp === 0 ? (
        <section className={`${styles.card} ${styles.deathCard}`} aria-labelledby="muerte-t">
          <h2 id="muerte-t" className={styles.cardTitle}>
            Salvaciones contra muerte
          </h2>
          <Pips label="Éxitos" count={me.deathSaves.successes} tone={styles.pipOk!} />
          <Pips label="Fallos" count={me.deathSaves.failures} tone={styles.pipBad!} />
          {me.stable ? (
            <p className={styles.cardText}>Estás estable: no tiras más salvaciones.</p>
          ) : death ? (
            <>
              <p className={styles.cardText}>
                d20, sin ventaja. 10 o más es éxito; un 1 cuenta como dos fallos; un 20 te levanta
                con 1 {t.hp}.
              </p>
              <button
                type="button"
                className={`${ui.btn} ${ui.primary}`}
                onClick={() =>
                  openDice({
                    type: 'pending',
                    actor,
                    title: 'Salvación contra muerte',
                    pending: { kind: 'death' },
                  })
                }
              >
                Tirar salvación contra muerte
              </button>
            </>
          ) : (
            <p className={styles.cardText}>Tirarás tu salvación al empezar tu turno.</p>
          )}
        </section>
      ) : null}
      {pending.map((p, i) =>
        p.kind === 'concentration' ? (
          <section
            key={`c${i}`}
            className={styles.card}
            aria-label="Salvación de concentración pendiente"
          >
            <h2 className={styles.cardTitle}>
              Concentración · {t.dc} {p.dc}
            </h2>
            <p className={styles.cardText}>
              Recibiste daño: tira una salvación de {t.ability('con')} para mantener
              {p.spell ? ` ${spellName(p.spell)}` : ' el conjuro'}.
            </p>
            <button
              type="button"
              className={`${ui.btn} ${ui.primary}`}
              onClick={() =>
                openDice({
                  type: 'pending',
                  actor,
                  title: 'Concentración',
                  pending: { kind: 'concentration' },
                  dc: p.dc,
                  ability: 'con',
                })
              }
            >
              Tirar concentración
            </button>
          </section>
        ) : (
          <section key={`s${i}`} className={styles.card} aria-label="Salvación pendiente">
            <h2 className={styles.cardTitle}>
              {t.conditionByName(p.name ?? 'Estado')} · {t.dc} {p.dc}
            </h2>
            <p className={styles.cardText}>
              Tira una salvación de {t.ability(p.ability ?? '') ?? p.ability} para librarte.
            </p>
            <button
              type="button"
              className={`${ui.btn} ${ui.primary}`}
              onClick={() =>
                openDice({
                  type: 'pending',
                  actor,
                  title: `Salvación: ${t.conditionByName(p.name ?? 'estado')}`,
                  pending: {
                    kind: 'condition',
                    conditionId: p.conditionId as Id<'combatantConditions'>,
                  },
                  dc: p.dc,
                  ability: p.ability,
                })
              }
            >
              Tirar salvación
            </button>
          </section>
        ),
      )}
    </>
  );
}

function Pips({ label, count, tone }: { label: string; count: number; tone: string }) {
  return (
    <div className={styles.pips} role="img" aria-label={`${label}: ${count} de 3`}>
      <span className={styles.pipLabel} aria-hidden="true">
        {label}
      </span>
      {[1, 2, 3].map((n) => (
        <i key={n} className={`${styles.pip} ${count >= n ? tone : ''}`} />
      ))}
    </div>
  );
}
