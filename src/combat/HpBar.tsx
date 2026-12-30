import { useCombatPhrases } from '../content/phrases/combat';
import { useTerms } from '../content/terms';
import { hpPercent } from './model';
import styles from './combat.module.css';

type Props = {
  hp: number;
  hpMax: number;
  hpTemp?: number;
  /** `sm`: 4 px de la franja. `big`: 22 px con el valor dentro (DISENO §5). */
  size?: 'sm' | 'big';
  label?: string;
};

/** Barra de vida con aspecto de videojuego (DISENO §5). El Master siempre ve valores exactos. */
export function HpBar({ hp, hpMax, hpTemp = 0, size = 'sm', label }: Props) {
  const t = useTerms();
  const p = useCombatPhrases();
  const pct = hpPercent({ hp, hpMax });
  const big = size === 'big';
  return (
    <div
      className={`${styles.hpbar} ${big ? styles.hpbarBig : styles.hpbarSm}`}
      role={big ? 'progressbar' : undefined}
      aria-label={big ? (label ?? t.hitPoints) : undefined}
      aria-valuemin={big ? 0 : undefined}
      aria-valuemax={big ? hpMax : undefined}
      aria-valuenow={big ? hp : undefined}
      aria-valuetext={big ? p.hpValue(hp, hpMax, hpTemp) : undefined}
      aria-hidden={big ? undefined : true}
    >
      <i style={{ width: `${pct}%` }} />
      {big ? (
        <b>
          {hp} / {hpMax}
        </b>
      ) : null}
    </div>
  );
}
