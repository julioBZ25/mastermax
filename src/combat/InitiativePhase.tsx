import { useMutation } from 'convex/react';
import { useState } from 'react';
import { api } from '../../convex/_generated/api';
import { Token } from '../tokens/Token';
import ui from '../ui/ui.module.css';
import type { Combatant, MasterView } from './model';
import { useGameAction } from './useGameAction';
import styles from './combat.module.css';

function InitRow({ c }: { c: Combatant }) {
  const setInitiative = useMutation(api.combat.setInitiative);
  const retire = useMutation(api.combat.retireCombatant);
  const { run, dialog } = useGameAction();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const retired = c.retired === true;

  async function save() {
    const n = Number(value);
    if (value.trim() === '' || !Number.isInteger(n)) {
      setError('Escribe un número entero.');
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
        <b>{c.name}</b>
        <span className={styles.metaText}>
          {c.kind === 'pc' ? 'Personaje' : c.hidden ? 'Monstruo oculto' : 'Monstruo'}
          {retired ? ' · fuera del combate' : ''}
        </span>
      </div>
      {retired ? (
        <button
          type="button"
          className={ui.btn}
          onClick={() => void run(() => retire({ combatantId: c._id, retired: false }))}
        >
          Reincorporar
        </button>
      ) : (
        <>
          <div className={styles.initValue}>
            {c.initiative === undefined ? (
              <span className={styles.waiting}>Esperando tirada…</span>
            ) : (
              <b aria-label={`Iniciativa de ${c.name}: ${c.initiative}`}>{c.initiative}</b>
            )}
          </div>
          <div className={styles.initEdit}>
            <input
              className={`${ui.input} ${styles.amt}`}
              type="number"
              inputMode="numeric"
              aria-label={`Iniciativa de ${c.name}`}
              placeholder={c.initiative === undefined ? 'Total' : 'Cambiar'}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void save()}
            />
            <button type="button" className={ui.btn} onClick={() => void save()}>
              Fijar
            </button>
            {c.kind === 'pc' ? (
              <button
                type="button"
                className={ui.btn}
                aria-label={`Quitar a ${c.name} del combate`}
                onClick={() => void run(() => retire({ combatantId: c._id, retired: true }))}
              >
                Quitar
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
  const missing = view.combatants.filter((c) => c.retired !== true && c.initiative === undefined);
  const blocked = missing.length > 0;

  return (
    <section className={`${styles.panel} ${styles.corn}`} aria-labelledby="ini-titulo">
      <h2 id="ini-titulo" className={styles.h2}>
        Iniciativa
      </h2>
      <p className={styles.metaText}>
        Los jugadores tiran desde su celular. También puedes escribir el total de cualquiera.
      </p>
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
          Empezar ronda 1
        </button>
        <p id="ini-motivo" className={styles.metaText} role="status">
          {blocked
            ? `Falta la iniciativa de: ${missing.map((c) => c.name).join(', ')}.`
            : 'Todos tienen iniciativa. El orden se calcula solo.'}
        </p>
      </div>
      {dialog}
    </section>
  );
}
