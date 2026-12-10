import { useId } from 'react';
import { PORTRAIT_LAYERS } from './portraitLayers';
import {
  DEFAULT_HERO_TOKEN,
  SWATCHES,
  isSwatchKey,
  type PortraitKey,
  type SwatchKey,
  type TokenView,
} from './keys';
import styles from './tokens.module.css';

type Props = {
  token?: TokenView | null;
  size?: number;
  /** Aro de bronce (DISENO §4). Sin aro, solo el retrato. */
  frame?: boolean;
  /** Turno actual: aro brillante (solo T10). */
  current?: boolean;
  hidden?: boolean;
  defeated?: boolean;
  /** Texto accesible; sin él el retrato es decorativo. */
  label?: string;
};

/** Retrato circular de un personaje: del pool (silueta sobre color) o imagen subida (DISENO §4, §15). */
export function Token({
  token,
  size = 48,
  frame = true,
  current = false,
  hidden = false,
  defeated = false,
  label,
}: Props) {
  const uid = useId().replace(/:/g, '');
  const t: TokenView = token ?? DEFAULT_HERO_TOKEN;
  const swatchKey: SwatchKey = t.kind === 'pool' && isSwatchKey(t.color) ? t.color : 'azul';
  const [center, edge, rimColor] = SWATCHES[swatchKey];
  const rim = hidden ? '#b0b0b0' : rimColor;
  const rw = size <= 56 ? 3 : 2;
  const fill = hidden ? `url(#${uid}-hid)` : `url(#${uid}-bg)`;

  let body;
  if (t.kind === 'pool') {
    const layers = PORTRAIT_LAYERS[t.key as PortraitKey] ?? PORTRAIT_LAYERS.beast;
    body = (
      <g clipPath={`url(#${uid}-clip)`}>
        <g fill={rim} stroke={rim} strokeWidth={rw} strokeLinejoin="round">
          {layers.silhouette}
        </g>
        <g fill="#090a0d" transform="translate(1.7 2)">
          {layers.silhouette}
        </g>
        {layers.flat}
        <g filter={`url(#${uid}-glow)`}>{layers.glow}</g>
      </g>
    );
  } else {
    body = (
      <>
        <g clipPath={`url(#${uid}-clip)`}>
          <image
            href={t.url}
            x="5"
            y="5"
            width="90"
            height="90"
            preserveAspectRatio="xMidYMid slice"
          />
        </g>
        <circle cx="50" cy="50" r="44.2" fill="none" stroke={rim} strokeWidth="1.2" opacity=".7" />
      </>
    );
  }

  const cls = [
    styles.pt,
    defeated ? styles.dead : hidden ? styles.hid : '',
    current ? styles.cur : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <svg
      className={cls}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <linearGradient id={`${uid}-ring`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e5c78f" />
          <stop offset="1" stopColor="#6b4e26" />
        </linearGradient>
        <radialGradient id={`${uid}-bg`} cx=".5" cy=".35" r=".8">
          <stop offset="0" stopColor={center} />
          <stop offset="1" stopColor={edge} />
        </radialGradient>
        <radialGradient id={`${uid}-hid`} cx=".5" cy=".35" r=".8">
          <stop offset="0" stopColor="#2a2a2a" />
          <stop offset="1" stopColor="#0b0b0b" />
        </radialGradient>
        <clipPath id={`${uid}-clip`}>
          <circle cx="50" cy="50" r="45" />
        </clipPath>
        <filter id={`${uid}-glow`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="1.6" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {frame ? (
        <>
          <circle cx="50" cy="50" r="49" fill={current ? '#e5c78f' : `url(#${uid}-ring)`} />
          <circle cx="50" cy="50" r="46" fill="#000" />
        </>
      ) : null}
      <circle cx="50" cy="50" r="45" fill={fill} />
      {body}
    </svg>
  );
}
