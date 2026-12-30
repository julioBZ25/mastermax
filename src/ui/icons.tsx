import type { ReactNode } from 'react';

/** Iconos del prototipo (DISENO §6): trazo 1,8, extremos redondos, viewBox 24. */
const PATHS = {
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  hourglass: 'M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9',
  star4: 'M12 3c1 5 4 8 9 9-5 1-8 4-9 9-1-5-4-8-9-9 5-1 8-4 9-9z',
  plus: 'M12 5v14M5 12h14',
  pencil: 'M4 20l1-5L16 4l4 4L9 19zM14 6l4 4',
  check: 'M5 12l5 5 9-10',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
  eyeOff:
    'M3 3l18 18M10.6 6.1A9.8 9.8 0 0112 6c6 0 10 6 10 6a17 17 0 01-3.2 3.9M6.6 6.6A17 17 0 002 12s4 7 10 7c1.6 0 3-.4 4.3-1M9.9 9.9a3 3 0 004.2 4.2',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  copy: 'M9 9h11v11H9zM5 15V4h11',
  dice: 'M5 3h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2zM8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01',
  // T10: iconos de ataques y de la barra de turno (DISENO §6).
  sword: 'M20 4l-9.5 9.5M20 4h-4.5M20 4v4.5M8 11l5 5M10.5 13.5L5 19M3 20a1 1 0 102 0a1 1 0 10-2 0',
  dagger: 'M19 3l2 2-9 9-3-3zM8 12l4 4M9.5 14.5L5 19M3 20a1 1 0 102 0a1 1 0 10-2 0',
  axe: 'M5 20L15 10M11 6c3-3 8-2 9 1-1 5-4 6-7 5z',
  bow: 'M6 3c9 2 13 8 12 18M6 3l12 18M9 12l6-6M15 6h-3.5M15 6v3.5',
  claw: 'M6 4c3 5 3 11 0 16M12 3c3 6 3 12 0 18M18 4c3 5 3 11 0 16',
  club: 'M5 20l7-7M12 13c-2-3-1-8 3-10 4 2 6 6 4 8-2 3-5 3-7 2z',
  heart: 'M12 20S4 15 4 9.5A4.2 4.2 0 0112 7a4.2 4.2 0 018 2.5C20 15 12 20 12 20z',
  flame: 'M12 3c1 4 5 6 5 11a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-10z',
  snowflake: 'M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5',
  web: 'M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4M12 7l5 5-5 5-5-5z',
  ward: 'M3 12a9 9 0 1018 0a9 9 0 10-18 0M12 6c.7 3.3 2.7 5.3 6 6-3.3.7-5.3 2.7-6 6-.7-3.3-2.7-5.3-6-6 3.3-.7 5.3-2.7 6-6z',
  skull:
    'M12 3c-4.5 0-8 3-8 7.5 0 2.6 1.2 4.3 3 5.5V20h10v-4c1.8-1.2 3-2.9 3-5.5C20 6 16.5 3 12 3zM10 20v-3M14 20v-3M7.4 11a1.6 1.6 0 103.2 0a1.6 1.6 0 10-3.2 0M13.4 11a1.6 1.6 0 103.2 0a1.6 1.6 0 10-3.2 0',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  chevronDown: 'M6 9l6 6 6-6',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  d20: 'M12 2l9 5v10l-9 5-9-5V7zM12 2l-4 8h8zM3 7l5 3M21 7l-5 3M8 10l4 6 4-6M12 16v6',
  x: 'M6 6l12 12M18 6L6 18',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }): ReactNode {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
