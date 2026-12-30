import { useId } from 'react';
import { useCharacterPhrases } from '../content/phrases/characters';
import { useTerms } from '../content/terms';
import styles from './hpOrb.module.css';

type Props = { hp: number; hpMax: number; hpTemp?: number; size?: number };

/** Orbe de PV (DISENO §8): esfera de cristal con líquido rojo y, si hay, anillo azul de PV temporales. */
export function HpOrb({ hp, hpMax, hpTemp = 0, size = 118 }: Props) {
  const uid = useId().replace(/:/g, '');
  const t = useTerms();
  const p = useCharacterPhrases();
  const pct = hpMax > 0 ? Math.min(Math.max(hp / hpMax, 0), 1) : 0;
  const ly = 127 - 122 * pct;
  return (
    <div
      className={styles.orb}
      style={{ width: size, height: size, ['--k' as string]: size / 118 }}
      role="img"
      aria-label={p.hpOrbName(t.hitPoints, hp, hpMax, hpTemp)}
    >
      <svg width={size} height={size} viewBox="0 0 132 132" aria-hidden="true">
        <defs>
          <linearGradient id={`${uid}-ring`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#e5c78f" />
            <stop offset="1" stopColor="#6b4e26" />
          </linearGradient>
          <linearGradient id={`${uid}-liq`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ff6f60" />
            <stop offset=".4" stopColor="#c92f38" />
            <stop offset="1" stopColor="#5e0d14" />
          </linearGradient>
          <clipPath id={`${uid}-clip`}>
            <circle cx="66" cy="66" r="61" />
          </clipPath>
        </defs>
        {hpTemp > 0 ? (
          <circle cx="66" cy="66" r="65.2" fill="none" stroke="#3b7bff" strokeWidth="1.6" />
        ) : null}
        <circle cx="66" cy="66" r="64" fill="none" stroke={`url(#${uid}-ring)`} strokeWidth="3" />
        <circle cx="66" cy="66" r="61" fill="#0a0608" />
        <g clipPath={`url(#${uid}-clip)`}>
          {pct > 0 ? (
            <>
              <rect x="0" y={ly} width="132" height="132" fill={`url(#${uid}-liq)`} />
              {pct < 1 ? (
                <path
                  d={`M0 ${ly}Q16 ${ly - 5} 33 ${ly}T66 ${ly}T99 ${ly}T132 ${ly}V${ly + 10}H0Z`}
                  fill="#ff6f60"
                  opacity=".55"
                />
              ) : null}
            </>
          ) : null}
        </g>
        <ellipse
          cx="44"
          cy="38"
          rx="22"
          ry="12"
          transform="rotate(-30 44 38)"
          fill="#fff"
          opacity=".18"
        />
      </svg>
      <div className={styles.value} aria-hidden="true">
        <b>{hp}</b>
        <span>/ {hpMax}</span>
        {hpTemp > 0 ? <em>+{hpTemp}</em> : null}
      </div>
    </div>
  );
}
