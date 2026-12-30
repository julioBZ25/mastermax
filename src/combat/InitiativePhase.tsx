import { useMutation } from 'convex/react';
import { useState } from 'react';
import { api } from '../../convex/_generated/api';
import { Token } from '../tokens/Token';
import { useCombatPhrases } from '../content/phrases/combat';
import { useTerms } from '../content/terms';
import { DualName } from '../ui/DualName';
import ui from '../ui/ui.module.css';
import type { Combatant, MasterView } from './model';
import { combatantNames, primaryName } from './names';
import { useGameAction } from './useGameAction';
import styles from './combat.module.css';

function InitRow({ c }: { c: Combatant }) {
  const setInitiative = useMutation(api.combat.setInitiative);
  const retire = useMutation(api.combat.retireCombatant);
  const { run, dialog } = useGameAction();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const retired = c.retired === true;
  const t = useTerms();
  const p = useCombatPhrases();
  const names = combatantNames(t, c);

  async function save() {
    const n = Number(value);
    if (value.trim() === '' || !Number.isInteger(n)) {
      setError(p.notInteger);
      return;
    }
    setError(null);
    if ((await run(() => setInitiative({ combatantId: c._id, initiative: n }))) !== undefined) {
      setValue('');
    }
  }

  return (
    <li className={`${styles.initRow} ${retired ? styles.retiredRow : ''}`}>
      <Token token={c.tokenView} size={48} hidden={c.hidden} />
      <div className={styles.initName}>
        <b>
          <DualName names={names} />
        </b>
        <span className={styles.metaText}>
          {c.kind === 'pc' ? p.character : c.hidden ? p.hiddenMonster : p.monster}
          {retired ? p.outOfCombat : ''}
        </span>
      </div>
      {retired ? (
        <button
          type="button"
          className={ui.btn}
          onClick={() => void run(() => retire({ combatantId: c._id, retired: false }))}
        >
          {p.rejoin}
        </button>
      ) : (
        <>
          <div className={styles.initValue}>
            {c.initiative === undefined ? (
              <span className={styles.waiting}>{p.waitingRoll}</span>
            ) : (
              <b aria-label={p.initiativeOf(names.primary, c.initiative)}>{c.initiative}</b>
            )}
          </div>
          <div className={styles.initEdit}>
            <input
              className={`${ui.input} ${styles.amt}`}
              type="number"
              inputMode="numeric"
              aria-label={p.initiativeOf(names.primary)}
              placeholder={c.initiative === undefined ? p.total : p.change}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void save()}
            />
            <button type="button" className={ui.btn} onClick={() => void save()}>
              {p.set}
            </button>
            {c.kind === 'pc' ? (
              <button
                type="button"
                className={ui.btn}
                aria-label={p.removeFromCombat(names.primary)}
                onClick={() => void run(() => retire({ combatantId: c._id, retired: true }))}
              >
                {p.remove}
              </button>
            ) : null}
          </div>
          {error ? (
            <p role="alert" className={`${ui.error} ${styles.rowError}`}>
              {error}
            </p>
          ) : null}
        </>
      )}
      {dialog}
    </li>
  );
}

/** Fase de iniciativa (ronda 0, §6.10): cada quien tira; el Master puede escribir cualquiera. */
export function InitiativePhase({ view }: { view: MasterView }) {
  const beginRounds = useMutation(api.combat.beginRounds);
  const { run, dialog } = useGameAction();
  const t = useTerms();
  const p = useCombatPhrases();
  const missing = view.combatants.filter((c) => c.retired !== true && c.initiative === undefined);
  const blocked = missing.length > 0;

  return (
    <section className={`${styles.panel} ${styles.corn}`} aria-labelledby="ini-titulo">
      <h2 id="ini-titulo" className={styles.h2}>
        {t.initiative}
      </h2>
      <p className={styles.metaText}>{p.initiativeHelp}</p>
      <ul className={styles.initList}>
        {view.combatants.map((c) => (
          <InitRow key={c._id} c={c} />
        ))}
      </ul>
      <div className={styles.initFoot}>
        <button
          type="button"
          className={`${ui.btn} ${ui.primary} ${styles.big}`}
          disabled={blocked}
          aria-describedby="ini-motivo"
          onClick={() => void run(() => beginRounds({ encounterId: view.encounter._id }))}
        >
          {p.startRound1}
        </button>
        <p id="ini-motivo" className={styles.metaText} role="status">
          {blocked
            ? p.missingInitiative(missing.map((c) => primaryName(t, c)).join(', '))
            : p.allHaveInitiative}
        </p>
      </div>
      {dialog}
    </section>
  );
}
