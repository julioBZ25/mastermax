import { useCombatPhrases } from '../content/phrases/combat';
import type { ReactionState } from './reaction';
import styles from './reaction.module.css';

type Props = {
  state: ReactionState;
  /** El Master habla de la criatura; el jugador, de sí mismo. */
  master?: boolean;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Nota del ataque de oportunidad (solo al atacar). */
  note?: boolean;
};

/** Casilla de reacción, o el aviso si ya la gastó (DISENO §10). Avisa, no bloquea. */
export function ReactionRow({ state, master = false, checked, onChange, note = false }: Props) {
  const p = useCombatPhrases();
  if (state.used) {
    return (
      <p className={styles.warn} role="status">
        {master ? p.reactionSpentThem : p.reactionSpentYou}
      </p>
    );
  }
  return (
    <div className={styles.reaction}>
      {state.unable ? (
        <p className={styles.warn} role="status">
          {master ? p.cannotReactThem : p.cannotReactYou}
        </p>
      ) : null}
      <label className={styles.row}>
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        {master ? p.useItsReaction : p.useMyReaction}
      </label>
      {note ? <p className={styles.note}>{p.opportunityNote}</p> : null}
    </div>
  );
}
