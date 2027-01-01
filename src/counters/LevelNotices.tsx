import {
  counterMismatches,
  counterName,
  needsClassLabel,
  type Counter,
  type CounterCharacter,
} from '../../convex/rules/counters';
import { useCounterPhrases } from '../content/phrases/counters';
import { useTerms } from '../content/terms';
import ui from '../ui/ui.module.css';
import styles from './counters.module.css';
import { toInput, type CounterDraft } from './input';

type Props = {
  character: CounterCharacter;
  counters: readonly Counter[];
  disabled: boolean;
  /** La lista entera, con ese contador al día. Los gastados los conserva el servidor. */
  onSave: (list: CounterDraft[]) => void;
};

/** "Furia: por tu nivel serían 4 usos", con "Actualizar". Nunca cambia solo (§6.14). */
export function LevelNotices({ character, counters, disabled, onSave }: Props) {
  const p = useCounterPhrases();
  const { lang } = useTerms();
  return counterMismatches(character, counters).map(({ counter, total, recharge }) => {
    const name = counterName(counter, lang, needsClassLabel(counter.key, character.classes));
    return (
      <div key={counter.id} className={styles.notice}>
        <p className={ui.hint}>
          {total !== counter.total
            ? p.levelTotal(name, total)
            : p.levelRecharge(name, p.recharge[recharge])}
        </p>
        <button
          type="button"
          className={ui.btn}
          aria-label={p.updateNamed(name)}
          disabled={disabled}
          onClick={() =>
            onSave(
              counters.map((c) =>
                c.id === counter.id ? { ...toInput(c), total, recharge } : toInput(c),
              ),
            )
          }
        >
          {p.update}
        </button>
      </div>
    );
  });
}
