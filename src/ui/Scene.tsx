import styles from './scene.module.css';

/** Números pseudoaleatorios fijos: las brasas se ven igual en cada carga y el render es puro. */
function embers(count: number) {
  let seed = 7;
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return Array.from({ length: count }, (_, i) => {
    const size = 1.5 + next() * 1.5;
    return {
      key: i,
      left: `${(next() * 100).toFixed(1)}%`,
      size: `${size.toFixed(1)}px`,
      dx: `${(next() * 120 - 60).toFixed(0)}px`,
      duration: `${(9 + next() * 9).toFixed(1)}s`,
      delay: `${(-next() * 18).toFixed(1)}s`,
    };
  });
}
const EMBERS = embers(24);

/**
 * Fondo de la escena (DISENO §3): muro, tres arcos de mazmorra, dos pozos de luz de antorcha,
 * niebla en el suelo y brasas. Fijo, detrás de todo; con movimiento reducido no hay brasas.
 */
export function Scene() {
  return (
    <div className={styles.scene} aria-hidden="true">
      <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="scn-wall" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#17141c" />
            <stop offset="1" stopColor="#0b0c0f" />
          </linearGradient>
          <radialGradient id="scn-torch">
            <stop offset="0" stopColor="#ff8a3d" stopOpacity=".16" />
            <stop offset="1" stopColor="#ff8a3d" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="scn-fog" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="rgb(130,140,160)" stopOpacity="0" />
            <stop offset="1" stopColor="rgb(130,140,160)" stopOpacity=".07" />
          </linearGradient>
        </defs>
        <rect width="1600" height="900" fill="url(#scn-wall)" />
        <ellipse cx="180" cy="80" rx="520" ry="360" fill="url(#scn-torch)" />
        <ellipse cx="1420" cy="80" rx="520" ry="360" fill="url(#scn-torch)" />
        {[0, 1, 2].map((i) => {
          const x = 140 + i * 500;
          return (
            <g key={i}>
              <path
                d={`M${x} 900V330a220 220 0 0 1 440 0V900H${x + 70}V330a150 150 0 0 0-300 0V900Z`}
                fill="#0f1014"
              />
              <path
                d={`M${x + 70} 330a150 150 0 0 1 300 0`}
                fill="none"
                stroke="rgba(255,170,100,.08)"
                strokeWidth="3"
              />
            </g>
          );
        })}
        <rect y="620" width="1600" height="280" fill="url(#scn-fog)" />
      </svg>
      {EMBERS.map((e) => (
        <i
          key={e.key}
          className={styles.ember}
          style={{
            left: e.left,
            width: e.size,
            height: e.size,
            animationDuration: e.duration,
            animationDelay: e.delay,
            ['--dx' as string]: e.dx,
          }}
        />
      ))}
    </div>
  );
}
