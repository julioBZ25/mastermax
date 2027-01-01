import { useMarkGameScreen } from '../content/gameScreen';
import { useRestPhrases, type RestPhrases } from '../content/phrases/rest';
import ui from '../ui/ui.module.css';
import type { RestChange, RestResultProps, RestResultRow } from './contract';
import styles from './rest.module.css';

function changeLine(c: RestChange, p: RestPhrases, other: boolean): string {
  switch (c.kind) {
    case 'hp':
      return (other ? p.gotHpOther : p.gotHp)(c.from, c.to);
    case 'hpTemp':
      return (other ? p.lostTempOther : p.lostTemp)(c.lost);
    case 'diceSpent':
      return (other ? p.spentDiceOther : p.spentDice)(c.die, c.n);
    case 'diceRecovered':
      return (other ? p.gotDiceOther : p.gotDice)(c.die, c.n);
    case 'slots':
      return (other ? p.gotSlotsOther : p.gotSlots)(c.level, c.n);
    case 'exhaustion':
      return (other ? p.exhaustionOther : p.exhaustion)(c.from, c.to);
  }
}

function rowLines(row: RestResultRow, p: RestPhrases, other: boolean): string[] {
  if (row.skipped) return [other ? p.skippedOther : p.skipped];
  if (row.changes.length > 0) return row.changes.map((c) => changeLine(c, p, other));
  if (row.atMax) return [other ? p.nothingAtMaxOther : p.nothingAtMax];
  return [other ? p.nothingOther : p.nothing];
}

/**
 * Lo que se recuperó, hasta "Seguir". `thirdPerson`: quien lee no es el personaje (Master);
 * con varias filas se da por hecho.
 */
export function RestResult({
  kind,
  rows,
  onContinue,
  thirdPerson = false,
}: RestResultProps & { thirdPerson?: boolean }) {
  const p = useRestPhrases();
  useMarkGameScreen(true);
  const other = thirdPerson || rows.length > 1;
  return (
    <main className={ui.shell}>
      <div className={ui.column}>
        <h1 className={styles.title}>{kind === 'short' ? p.titleShort : p.titleLong}</h1>
        <section className={`${ui.frame} ${ui.stack}`} aria-label={p.resultTitle}>
          <h2 className={styles.subtitle}>{p.resultTitle}</h2>
          {rows.length === 0 ? <p className={ui.text}>{p.nobody}</p> : null}
          {rows.map((row, i) => (
            <div key={i} className={styles.section} role="group" aria-label={row.name}>
              <h3 className={styles.subtitle}>{row.name}</h3>
              <ul className={styles.list}>
                {rowLines(row, p, other).map((line) => (
                  <li key={line} className={styles.row}>
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className={styles.footer}>
            <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={onContinue}>
              {p.continue}
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
