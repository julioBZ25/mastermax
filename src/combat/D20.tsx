import styles from './dice.module.css';

const FACETS: [string, string][] = [
  ['50,22 76,67 24,67', '#d8b67a'],
  ['50,3 50,22 9,26.5', '#d8b67a'],
  ['50,3 50,22 91,26.5', '#a7834c'],
  ['9,26.5 50,22 24,67', '#a7834c'],
  ['91,26.5 50,22 76,67', '#6e5430'],
  ['9,26.5 24,67 9,73.5', '#6e5430'],
  ['91,26.5 76,67 91,73.5', '#3d2e19'],
  ['9,73.5 24,67 50,97', '#a7834c'],
  ['91,73.5 76,67 50,97', '#3d2e19'],
  ['24,67 76,67 50,97', '#6e5430'],
];

type Props = {
  /** El número que se ve; `null` antes de tirar ("?"). */
  value: number | string | null;
  /** Animación de giro (0,7 s; se apaga con `prefers-reduced-motion`). */
  rolling?: boolean;
  /** 20 natural: número blanco y único brillo del diálogo. */
  critical?: boolean;
};

/** d20 como metal facetado (DISENO §10): icosaedro iluminado desde arriba a la izquierda. */
export function D20({ value, rolling = false, critical = false }: Props) {
  const text = value === null ? '?' : String(value);
  const cls = [styles.die, rolling ? styles.roll : '', critical ? styles.crit : '']
    .filter(Boolean)
    .join(' ');
  return (
    <svg className={cls} viewBox="0 0 100 100" aria-hidden="true" data-testid="d20">
      <g stroke="#1a1206" strokeWidth="1" strokeLinejoin="round">
        {FACETS.map(([points, fill]) => (
          <polygon key={points} points={points} fill={fill} />
        ))}
      </g>
      <text
        x="50"
        y={text.length > 2 ? 58 : 60}
        textAnchor="middle"
        fontFamily="'Barlow Condensed', sans-serif"
        fontWeight="700"
        fontSize={text.length > 1 ? 24 : 28}
        fill={critical ? '#fff' : '#1a1206'}
      >
        {text}
      </text>
    </svg>
  );
}
