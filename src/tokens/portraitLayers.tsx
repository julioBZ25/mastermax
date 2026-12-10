// Generado a partir de los retratos del prototipo (docs/prototipo/index.html), DISENO §4 y §15.2.
// Cada retrato: silueta (se dibuja con reborde de luz), detalles planos y detalles brillantes.
import type { ReactNode } from 'react';
import type { PortraitKey } from '../../convex/rules/tokens';

export type PortraitLayers = { silhouette: ReactNode; flat: ReactNode; glow: ReactNode };

export const PORTRAIT_LAYERS: Record<PortraitKey, PortraitLayers> = {
  mage: {
    silhouette: (
      <>
        <path d="M8 100C10 82 28 74 50 74S90 82 92 100Z" />
        <path d="M50 12C33 14 26 32 28 52C29 64 36 71 50 75C64 71 71 64 72 52C74 32 67 14 50 12Z" />
        <path d="M50 12C58 8 68 12 72 22C66 18 58 16 50 18Z" />
        <path d="M30 44L5 36 31 58Z" />
        <path d="M78 100L79 28H83L84 100Z" />
      </>
    ),
    flat: (
      <>
        <ellipse cx="50" cy="51" rx="13" ry="16" fill="#171923" />
      </>
    ),
    glow: (
      <>
        <circle
          cx="81"
          cy="23"
          r="8"
          fill="#9cc0ff"
          stroke="#9cc0ff"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <circle
          cx="81"
          cy="23"
          r="2.6"
          fill="#fff"
          stroke="#fff"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <circle
          cx="44"
          cy="50"
          r="1.5"
          fill="#9cc0ff"
          stroke="#9cc0ff"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <circle
          cx="56"
          cy="50"
          r="1.5"
          fill="#9cc0ff"
          stroke="#9cc0ff"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  fighter: {
    silhouette: (
      <>
        <path d="M4 100C6 82 26 76 50 76S94 82 96 100Z" />
        <path d="M29 44C24 64 29 86 41 100H59C71 86 76 64 71 44Z" />
        <path d="M28 46C28 26 38 18 50 18S72 26 72 46Z" />
        <path d="M30 36C22 34 18 28 22 16C26 22 30 26 34 28Z" />
        <path d="M70 36C78 34 82 28 78 16C74 22 70 26 66 28Z" />
      </>
    ),
    flat: (
      <>
        <path
          d="M38 66C36 76 40 86 44 96M62 66C64 76 60 86 56 96M50 62V98"
          stroke="#2a2d36"
          strokeWidth="2.2"
          fill="none"
        />
      </>
    ),
    glow: (
      <>
        <path d="M28 46H72" stroke="#e5c78f" strokeWidth="2.6" />
        <circle
          cx="50"
          cy="31"
          r="2.2"
          fill="#e5c78f"
          stroke="#e5c78f"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  rogue: {
    silhouette: (
      <>
        <path d="M4 100C8 84 26 76 50 76S92 84 96 100Z" />
        <path d="M50 8C34 14 24 32 27 54C29 66 38 73 50 75C62 73 71 66 73 54C76 32 66 14 50 8Z" />
        <path d="M16 84C26 66 36 70 50 76 64 70 74 66 84 84Z" />
      </>
    ),
    flat: (
      <>
        <ellipse cx="50" cy="52" rx="14" ry="13" fill="#12141a" />
        <path d="M35 54C44 50 56 50 65 54C63 66 57 74 50 75C43 74 37 66 35 54Z" fill="#1f222b" />
      </>
    ),
    glow: (
      <>
        <path
          d="M37 47Q43 44 47 48M63 47Q57 44 53 48"
          stroke="#e5c78f"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
        />
      </>
    ),
  },
  goblin: {
    silhouette: (
      <>
        <path d="M14 100C16 86 32 80 50 80S84 86 86 100Z" />
        <path d="M42 70H58V84H42Z" />
        <path d="M26 52C26 30 38 22 50 22S74 30 74 52C74 70 64 78 50 78S26 70 26 52Z" />
        <path d="M28 46C20 45 15 44 11 41C14 50 20 57 29 60Z" />
        <path d="M72 46C80 45 85 44 89 41C86 50 80 57 71 60Z" />
      </>
    ),
    flat: (
      <>
        <path d="M40 66Q50 71 60 66" stroke="#262a33" strokeWidth="2" fill="none" />
      </>
    ),
    glow: (
      <>
        <path
          d="M33 49L45 52 34 57ZM67 49L55 52 66 57Z"
          fill="#ffd84a"
          stroke="#ffd84a"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M42 66l2 7 2-6zM54 67l2 6 2-7z"
          fill="#e8e0d0"
          stroke="#e8e0d0"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  ogre: {
    silhouette: (
      <>
        <path d="M0 100C2 84 22 78 50 78S98 84 100 100Z" />
        <path d="M22 30C22 14 36 10 50 10S78 14 78 30L81 58C81 74 68 84 50 84S19 74 19 58Z" />
        <path d="M20 38L12 40 14 52 21 52ZM80 38L88 40 86 52 79 52Z" />
      </>
    ),
    flat: (
      <>
        <path d="M28 38Q50 30 72 38V43Q50 37 28 43Z" fill="#1c1f27" />
        <path d="M30 68Q50 76 70 68" stroke="#1c1f27" strokeWidth="3" fill="none" />
        <path d="M34 70L31 54 42 66ZM66 70L69 54 58 66Z" fill="#e8dfc8" />
      </>
    ),
    glow: (
      <>
        <circle
          cx="39"
          cy="46"
          r="2.8"
          fill="#ff5a3c"
          stroke="#ff5a3c"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <circle
          cx="61"
          cy="46"
          r="2.8"
          fill="#ff5a3c"
          stroke="#ff5a3c"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  wolf: {
    silhouette: (
      <>
        <path d="M6 100L14 84 24 90 32 76 48 86 62 74 72 88 86 80 94 100Z" />
        <path d="M30 40L30 10 46 28ZM60 28L72 12 78 40Z" />
        <path d="M24 54C24 36 38 26 54 26S80 38 80 56C80 70 68 82 56 86H42C32 80 22 68 24 54Z" />
        <path d="M28 58C18 60 8 64 4 70 6 78 18 80 34 76Z" />
      </>
    ),
    flat: (
      <>
        <path d="M33 34L32 18 42 28ZM64 28L72 18 75 34Z" fill="#1b1e26" />
        <path d="M8 71C18 70 28 66 36 62" stroke="#1b1e26" strokeWidth="2" fill="none" />
        <circle cx="6" cy="70" r="3" fill="#1b1e26" />
      </>
    ),
    glow: (
      <>
        <path
          d="M36 47L48 50 38 54ZM70 47L58 50 69 54Z"
          fill="#ffd84a"
          stroke="#ffd84a"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  skull: {
    silhouette: (
      <>
        <path d="M4 100C8 86 28 80 50 80S92 86 96 100Z" />
        <path d="M44 70H56V84H44Z" />
        <path d="M26 40C26 22 38 14 50 14S74 22 74 40C74 48 70 54 66 57V70C66 76 60 78 56 78H44C40 78 34 76 34 70V57C30 54 26 48 26 40Z" />
      </>
    ),
    flat: (
      <>
        <path d="M42 56L50 48 58 56 55 60H45Z" fill="#1c1f27" />
        <path d="M40 70V76M45 70V77M50 70V77M55 70V77M60 70V76" stroke="#242730" strokeWidth="2" />
        <path
          d="M20 92Q36 84 46 86M80 92Q64 84 54 86"
          stroke="#232630"
          strokeWidth="2"
          fill="none"
        />
      </>
    ),
    glow: (
      <>
        <ellipse
          cx="39"
          cy="40"
          rx="6"
          ry="6.5"
          fill="#7fd1ff"
          stroke="#7fd1ff"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <ellipse
          cx="61"
          cy="40"
          rx="6"
          ry="6.5"
          fill="#7fd1ff"
          stroke="#7fd1ff"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  beast: {
    silhouette: (
      <>
        <path d="M6 100C10 84 28 78 50 78S90 84 94 100Z" />
        <path d="M40 70H60V82H40Z" />
        <path d="M34 38C20 38 12 28 18 14C24 22 30 26 40 28ZM66 38C80 38 88 28 82 14C76 22 70 26 60 28Z" />
        <path d="M26 42C26 28 38 22 50 22S74 28 74 42C76 58 68 74 58 80H42C32 74 24 58 26 42Z" />
      </>
    ),
    flat: (
      <>
        <path d="M30 40L50 44 70 40V37L50 40 30 37Z" fill="#1c1f27" />
        <circle cx="45" cy="68" r="1.9" fill="#1c1f27" />
        <circle cx="55" cy="68" r="1.9" fill="#1c1f27" />
      </>
    ),
    glow: (
      <>
        <path
          d="M33 46L45 49 35 54ZM67 46L55 49 65 54Z"
          fill="#ff9a3c"
          stroke="#ff9a3c"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  knight: {
    silhouette: (
      <>
        <path d="M4 100C6 82 24 76 50 78S94 82 96 100Z" />
        <path d="M31 40C31 30 39 26 50 26S69 30 69 40V64C69 72 61 78 50 78S31 72 31 64Z" />
        <path d="M44 27C38 14 48 8 66 10C58 14 58 22 56 27Z" />
        <path d="M14 84C14 74 24 72 30 78L28 90ZM86 84C86 74 76 72 70 78L72 90Z" />
      </>
    ),
    flat: (
      <>
        <path d="M31 46H69V52H31Z" fill="#12141a" />
        <path d="M50 28V76" stroke="#1d2029" strokeWidth="2" />
      </>
    ),
    glow: (
      <>
        <path d="M36 48.5H64" stroke="#ffd9a0" strokeWidth="2.2" strokeLinecap="round" />
      </>
    ),
  },
  cleric: {
    silhouette: (
      <>
        <path d="M2 100C4 84 22 78 50 80S96 84 98 100Z" />
        <path d="M50 12C30 12 24 34 27 54C29 66 36 73 50 75C64 73 71 66 73 54C76 34 70 12 50 12Z" />
      </>
    ),
    flat: (
      <>
        <ellipse cx="50" cy="52" rx="13" ry="16" fill="#171923" />
      </>
    ),
    glow: (
      <>
        <circle
          cx="50"
          cy="89"
          r="5"
          fill="#ffd96a"
          stroke="#ffd96a"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M50 78V81M50 97V100M39 89H42M58 89H61M42 81L44 83M58 81L56 83M42 97L44 95M58 97L56 95"
          stroke="#ffd96a"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </>
    ),
  },
  barbarian: {
    silhouette: (
      <>
        <path d="M4 96L10 80 18 90 24 78 32 88 40 78 50 86 60 78 68 88 76 78 82 90 90 80 96 96V100H4Z" />
        <path d="M18 60C10 40 16 20 30 14L34 24 40 12 46 22 52 10 58 22 64 12 68 24 72 14C86 22 92 42 82 62C80 72 76 78 70 82H30C24 78 20 72 18 60Z" />
      </>
    ),
    flat: (
      <>
        <ellipse cx="50" cy="52" rx="15" ry="19" fill="#171923" />
        <path d="M38 66C44 74 56 74 62 66L60 76H40Z" fill="#232630" />
      </>
    ),
    glow: (
      <>
        <path d="M35 47L65 43" stroke="#ff7a3c" strokeWidth="3.4" strokeLinecap="round" />
        <circle
          cx="43"
          cy="52"
          r="1.6"
          fill="#e8dfc8"
          stroke="#e8dfc8"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <circle
          cx="57"
          cy="51"
          r="1.6"
          fill="#e8dfc8"
          stroke="#e8dfc8"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  ranger: {
    silhouette: (
      <>
        <path d="M4 100C8 84 26 76 50 78S92 84 96 100Z" />
        <path d="M54 10C38 16 28 34 30 54C32 66 40 72 50 74C60 72 68 66 70 54C72 34 66 20 54 10Z" />
        <path d="M78 92C88 72 90 44 80 18C84 44 82 70 72 90Z" />
      </>
    ),
    flat: (
      <>
        <ellipse cx="50" cy="52" rx="13" ry="14" fill="#12141a" />
        <path d="M38 56C44 54 56 54 62 56C60 66 56 72 50 73C44 72 40 66 38 56Z" fill="#232630" />
      </>
    ),
    glow: (
      <>
        <circle
          cx="57"
          cy="49"
          r="2.4"
          fill="#c8f08a"
          stroke="#c8f08a"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  bard: {
    silhouette: (
      <>
        <path d="M6 100C8 84 28 78 50 80S92 84 94 100Z" />
        <path d="M12 40C12 32 30 30 50 30S88 32 88 40C88 46 70 46 50 46S12 46 12 40Z" />
        <path d="M32 36C32 20 40 14 50 14S68 20 68 36Z" />
        <path d="M36 46H64V64C64 72 58 77 50 77S36 72 36 64Z" />
        <path d="M64 24C70 17 76 16 80 20C76 21 72 25 68 31Z" />
        <path d="M8 94L24 50 28 52 14 96Z" />
        <path d="M20 44L30 48 27 57 17 53Z" />
      </>
    ),
    flat: (
      <>
        <path d="M33 37H67" stroke="#2a2d36" strokeWidth="3" />
      </>
    ),
    glow: (
      <>
        <circle
          cx="44"
          cy="53"
          r="2.3"
          fill="#ffd84a"
          stroke="#ffd84a"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <circle
          cx="56"
          cy="53"
          r="2.3"
          fill="#ffd84a"
          stroke="#ffd84a"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M33 37H67" stroke="#e5c78f" strokeWidth="1.6" />
      </>
    ),
  },
  druid: {
    silhouette: (
      <>
        <path d="M4 100C8 86 26 80 50 82S92 86 96 100Z" />
        <path d="M34 52C34 38 42 34 50 34S66 38 66 52C66 66 60 74 50 74S34 66 34 52Z" />
        <path d="M38 38C29 34 26 26 27 14L31 14C31 22 34 27 41 31Z" />
        <path d="M62 38C71 34 74 26 73 14L69 14C69 22 66 27 59 31Z" />
        <path d="M29 24L19 20 20 16 31 19ZM71 24L81 20 80 16 69 19Z" />
        <ellipse cx="22" cy="88" rx="11" ry="5" transform="rotate(-30 22 88)" />
        <ellipse cx="14" cy="96" rx="10" ry="4.5" transform="rotate(10 14 96)" />
        <ellipse cx="78" cy="88" rx="11" ry="5" transform="rotate(30 78 88)" />
        <ellipse cx="86" cy="96" rx="10" ry="4.5" transform="rotate(-10 86 96)" />
      </>
    ),
    flat: (
      <>
        <path d="M42 62C46 70 54 70 58 62L56 72H44Z" fill="#232630" />
      </>
    ),
    glow: (
      <>
        <circle
          cx="44"
          cy="51"
          r="2.4"
          fill="#7dff9a"
          stroke="#7dff9a"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <circle
          cx="56"
          cy="51"
          r="2.4"
          fill="#7dff9a"
          stroke="#7dff9a"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  warlock: {
    silhouette: (
      <>
        <path d="M6 100C10 84 28 78 50 80S90 84 94 100Z" />
        <path d="M50 20C36 22 30 36 32 54C34 66 42 72 50 74C58 72 66 66 68 54C70 36 64 22 50 20Z" />
        <path d="M38 34C22 34 14 26 24 14C26 22 32 26 42 28Z" />
        <path d="M62 34C78 34 86 26 76 14C74 22 68 26 58 28Z" />
      </>
    ),
    flat: (
      <>
        <ellipse cx="50" cy="52" rx="13" ry="15" fill="#171923" />
        <path d="M36 60C44 66 56 66 64 60L62 74H38Z" fill="#232630" />
      </>
    ),
    glow: (
      <>
        <path
          d="M37 48L47 51 38 55ZM63 48L53 51 62 55Z"
          fill="#c07bff"
          stroke="#c07bff"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  monk: {
    silhouette: (
      <>
        <path d="M8 100C10 86 26 80 50 82S90 86 92 100Z" />
        <path d="M32 48C32 32 40 26 50 26S68 32 68 48C68 64 60 72 50 72S32 64 32 48Z" />
        <path d="M45 70H55V84H45Z" />
        <path d="M66 40L90 34 83 41 92 50 66 48Z" />
      </>
    ),
    flat: (
      <>
        <path
          d="M40 52Q44 54 48 52M52 52Q56 54 60 52"
          stroke="#2a2d36"
          strokeWidth="1.6"
          fill="none"
        />
        <path d="M50 82L40 100M50 82L60 100" stroke="#232630" strokeWidth="2" />
      </>
    ),
    glow: (
      <>
        <path d="M32 42H68" stroke="#ffb347" strokeWidth="4" />
        <path d="M68 42L88 38" stroke="#ffb347" strokeWidth="2.4" strokeLinecap="round" />
      </>
    ),
  },
  paladin: {
    silhouette: (
      <>
        <path d="M2 100C4 84 22 78 50 80S96 84 98 100Z" />
        <path d="M32 54C32 34 40 26 50 26S68 34 68 54V62C68 70 60 74 50 74S32 70 32 62Z" />
        <path d="M32 44C22 44 16 36 15 25C22 29 28 33 33 36Z" />
        <path d="M32 52C24 54 18 50 14 43C22 45 27 47 33 47Z" />
        <path d="M68 44C78 44 84 36 85 25C78 29 72 33 67 36Z" />
        <path d="M68 52C76 54 82 50 86 43C78 45 73 47 67 47Z" />
      </>
    ),
    flat: (
      <>
        <path d="M38 46H62V63C62 69 56 72 50 72S38 69 38 63Z" fill="#1d2029" />
        <path d="M50 28V46" stroke="#232630" strokeWidth="2" />
      </>
    ),
    glow: (
      <>
        <path
          d="M27 32C30 12 70 12 73 32"
          stroke="#ffe08a"
          strokeWidth="3.2"
          fill="none"
          strokeLinecap="round"
        />
        <circle
          cx="44"
          cy="52"
          r="1.8"
          fill="#ffe08a"
          stroke="#ffe08a"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <circle
          cx="56"
          cy="52"
          r="1.8"
          fill="#ffe08a"
          stroke="#ffe08a"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  orc: {
    silhouette: (
      <>
        <path d="M0 100C2 84 22 78 50 80S98 84 100 100Z" />
        <path d="M24 44C24 28 36 24 50 24S76 28 76 44V58C76 72 64 80 50 80S24 72 24 58Z" />
        <path d="M42 26L40 10 46 20 50 6 54 20 60 10 58 26Z" />
        <path d="M24 44L14 38 16 52 25 52ZM76 44L86 38 84 52 75 52Z" />
      </>
    ),
    flat: (
      <>
        <path d="M26 42Q50 34 74 42V47Q50 41 26 47Z" fill="#1c1f27" />
        <path d="M32 70Q50 78 68 70" stroke="#1c1f27" strokeWidth="3" fill="none" />
        <path d="M34 74L32 58 42 68ZM66 74L68 58 58 68Z" fill="#e8dfc8" />
      </>
    ),
    glow: (
      <>
        <circle
          cx="40"
          cy="51"
          r="2.8"
          fill="#ffb02e"
          stroke="#ffb02e"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <circle
          cx="60"
          cy="51"
          r="2.8"
          fill="#ffb02e"
          stroke="#ffb02e"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  spider: {
    silhouette: (
      <>
        <path d="M41.13724004375816 46.736399951379816L21.137240043758165 28.736399951379816L18.862759956241835 31.263600048620184L38.86275995624184 49.263600048620184Z" />
        <circle cx="20" cy="30" r="1.7" />
        <path d="M18.709263775978997 28.893654665124853L6.709263775978996 42.893654665124856L9.290736224021003 45.106345334875144L21.290736224021003 31.106345334875147Z" />
        <circle cx="8" cy="44" r="1.7" />
        <path d="M38.5809632072474 52.40235118006966L16.580963207247397 44.40235118006966L15.419036792752603 47.59764881993034L37.4190367927526 55.59764881993034Z" />
        <circle cx="16" cy="46" r="1.7" />
        <path d="M14.442532530666279 45.3186079821665L7.442532530666279 61.3186079821665L10.557467469333721 62.6813920178335L17.557467469333723 46.6813920178335Z" />
        <circle cx="9" cy="62" r="1.7" />
        <path d="M37.69589475506003 58.327421152830155L15.695894755060028 62.327421152830155L16.304105244939972 65.67257884716985L38.30410524493997 61.672578847169845Z" />
        <circle cx="16" cy="64" r="1.7" />
        <path d="M14.323130329485355 64.2794782784191L16.323130329485355 76.2794782784191L19.676869670514645 75.7205217215809L17.676869670514645 63.720521721580894Z" />
        <circle cx="18" cy="76" r="1.7" />
        <path d="M40.79791847198287 64.79791847198287L26.797918471982868 78.79791847198287L29.202081528017132 81.20208152801713L43.20208152801713 67.20208152801713Z" />
        <circle cx="28" cy="80" r="1.7" />
        <path d="M26.317085860776018 79.75958369439657L24.317085860776018 93.75958369439657L27.682914139223982 94.24041630560343L29.682914139223982 80.24041630560343Z" />
        <circle cx="26" cy="94" r="1.7" />
        <path d="M61.13724004375816 49.263600048620184L81.13724004375817 31.263600048620184L78.86275995624183 28.736399951379816L58.86275995624184 46.736399951379816Z" />
        <circle cx="80" cy="30" r="1.7" />
        <path d="M78.709263775979 31.106345334875147L90.709263775979 45.106345334875144L93.290736224021 42.893654665124856L81.290736224021 28.893654665124853Z" />
        <circle cx="92" cy="44" r="1.7" />
        <path d="M62.5809632072474 55.59764881993034L84.5809632072474 47.59764881993034L83.4190367927526 44.40235118006966L61.4190367927526 52.40235118006966Z" />
        <circle cx="84" cy="46" r="1.7" />
        <path d="M82.44253253066628 46.6813920178335L89.44253253066628 62.6813920178335L92.55746746933372 61.3186079821665L85.55746746933372 45.3186079821665Z" />
        <circle cx="91" cy="62" r="1.7" />
        <path d="M61.69589475506003 61.672578847169845L83.69589475506002 65.67257884716985L84.30410524493998 62.327421152830155L62.30410524493997 58.327421152830155Z" />
        <circle cx="84" cy="64" r="1.7" />
        <path d="M82.32313032948535 63.720521721580894L80.32313032948535 75.7205217215809L83.67686967051465 76.2794782784191L85.67686967051465 64.2794782784191Z" />
        <circle cx="82" cy="76" r="1.7" />
        <path d="M56.79791847198287 67.20208152801713L70.79791847198287 81.20208152801713L73.20208152801713 78.79791847198287L59.20208152801713 64.79791847198287Z" />
        <circle cx="72" cy="80" r="1.7" />
        <path d="M70.31708586077602 80.24041630560343L72.31708586077602 94.24041630560343L75.68291413922398 93.75958369439657L73.68291413922398 79.75958369439657Z" />
        <circle cx="74" cy="94" r="1.7" />
        <circle cx="50" cy="60" r="16" />
        <circle cx="50" cy="40" r="11" />
      </>
    ),
    flat: (
      <>
        <path d="M42 60Q50 70 58 60" stroke="#1c1f27" strokeWidth="2" fill="none" />
      </>
    ),
    glow: (
      <>
        <circle
          cx="46"
          cy="37"
          r="2.6"
          fill="#ff3a3a"
          stroke="#ff3a3a"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <circle
          cx="54"
          cy="37"
          r="2.6"
          fill="#ff3a3a"
          stroke="#ff3a3a"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <circle
          cx="42"
          cy="42"
          r="1.8"
          fill="#ff3a3a"
          stroke="#ff3a3a"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <circle
          cx="58"
          cy="42"
          r="1.8"
          fill="#ff3a3a"
          stroke="#ff3a3a"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <circle
          cx="50"
          cy="33"
          r="1.6"
          fill="#ff3a3a"
          stroke="#ff3a3a"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </>
    ),
  },
  dragon: {
    silhouette: (
      <>
        <path d="M30 100C34 84 50 78 70 80S92 90 96 100Z" />
        <path d="M70 30C76 40 76 56 70 68C64 78 54 82 44 78L20 70C12 68 10 62 14 58L30 52C32 40 40 28 52 24Z" />
        <path d="M58 28C62 18 70 14 78 16 72 19 69 23 66 32Z" />
        <path d="M72 44L90 40 78 52 92 58 76 62 88 72 70 72Z" />
      </>
    ),
    flat: (
      <>
        <circle cx="16" cy="62" r="2" fill="#1c1f27" />
        <path d="M16 66C28 68 40 70 50 66" stroke="#1c1f27" strokeWidth="2" fill="none" />
      </>
    ),
    glow: (
      <>
        <ellipse
          cx="46"
          cy="42"
          rx="6"
          ry="3.8"
          fill="#ffd23a"
          stroke="#ffd23a"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M46 38.8V45.2" stroke="#1a0a00" strokeWidth="1.6" />
      </>
    ),
  },
};
