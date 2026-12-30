import type { ReactNode } from 'react';
import type { MiniGameId } from '@conquest/shared';

const Scene = ({ sky, children }: { sky: string; children: ReactNode }) => (
  <svg viewBox="0 0 240 118" preserveAspectRatio="xMidYMid slice" aria-hidden focusable="false">
    <path fill={sky} d="M-200-100h640v320h-640z" />
    {children}
  </svg>
);

/** Les huit épreuves : nom, règle en une phrase, et l'objet posé sur la table. */
export const TRIALS: Record<MiniGameId, { title: string; text: string; art: ReactNode }> = {
  reflex: {
    title: 'Réflexes',
    text: 'Touche les cibles avant qu’elles disparaissent.',
    art: (
      <Scene sky="#C8DCDD">
        <circle cx="120" cy="59" r="44" fill="#B8321F" />
        <circle cx="120" cy="59" r="32" fill="#FFFDF7" />
        <circle cx="120" cy="59" r="20" fill="#B8321F" />
        <circle cx="120" cy="59" r="8" fill="#FFFDF7" />
        <path
          fill="none"
          stroke="#16213F"
          strokeWidth="5"
          strokeLinecap="round"
          d="M122 57l52-36"
        />
        <path fill="#F2B544" d="M168 26l4-15 14-8-3 13 12 5-12 9Z" />
      </Scene>
    ),
  },
  quiz: {
    title: 'Quiz géo',
    text: '10 questions éclair : pays, villes, capitales.',
    art: (
      <Scene sky="#F3D9A4">
        <path fill="#6D4330" d="M114 92h12v12h26v10H88v-10h26Z" />
        <path
          fill="none"
          stroke="#6D4330"
          strokeWidth="6"
          strokeLinecap="round"
          d="M150 14A50 50 0 1 1 82 88"
        />
        <circle cx="116" cy="50" r="38" fill="#3E88A3" />
        <path
          fill="#5E9A58"
          d="M88 28c10-10 24-12 30-6c4 6-6 8-6 14c0 8-12 4-12 14c0 8 8 10 4 18c-14-4-26-22-16-40ZM130 40c8-6 18-4 22 2c4 10 2 22-6 32c-10 2-10-10-14-16c-4-4-8-12-2-18Z"
        />
      </Scene>
    ),
  },
  memory: {
    title: 'Mémoire',
    text: 'Reproduis la séquence, elle s’allonge à chaque manche.',
    art: (
      <Scene sky="#5E4A7D">
        {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
          <rect
            key={i}
            x={76 + (i % 3) * 31}
            y={15 + Math.floor(i / 3) * 31}
            width="26"
            height="26"
            rx="4"
            fill={i === 1 || i === 5 || i === 6 ? '#F2B544' : '#7F6AA3'}
          />
        ))}
      </Scene>
    ),
  },
  flags: {
    title: 'Drapeaux',
    text: 'Reconnais un maximum de drapeaux du monde.',
    art: (
      <Scene sky="#A9CBE0">
        <path fill="#6D4330" d="M56 20h5v98h-5zM112 8h5v110h-5zM168 26h5v92h-5z" />
        <path fill="#F2B544" d="M61 24h40v28H61z" />
        <path fill="#2F6B3C" d="M61 24h40v9.500H61z" />
        <path fill="#B8321F" d="M61 42.500h40V52H61z" />
        <path fill="#FFFDF7" d="M117 12h40v28h-40z" />
        <circle cx="137" cy="26" r="8.500" fill="#B8321F" />
        <path fill="#245A94" d="M173 30h40v28h-40z" />
        <path fill="#F2B544" d="M184 30h6v28h-6zM173 41h40v6h-40z" />
      </Scene>
    ),
  },
  math: {
    title: 'Calcul',
    text: 'Additions, soustractions, multiplications, de tête.',
    art: (
      <Scene sky="#8FBF9A">
        <path fill="#472818" d="M62 12h8v96h-8zM170 12h8v96h-8zM62 12h116v7H62zM62 101h116v7H62z" />
        <path fill="#C79D66" d="M70 37h100v3H70zM70 59h100v3H70zM70 81h100v3H70z" />
        <path
          fill="#B8321F"
          d="M74 29h10v19H74zM86 29h10v19H86zM98 29h10v19H98zM146 29h10v19h-10zM158 29h10v19h-10z"
        />
        <path
          fill="#FFFDF7"
          d="M74 51h10v19H74zM122 51h10v19h-10zM134 51h10v19h-10zM146 51h10v19h-10z"
        />
        <path
          fill="#245A94"
          d="M74 73h10v19H74zM86 73h10v19H86zM98 73h10v19H98zM110 73h10v19h-10z"
        />
      </Scene>
    ),
  },
  colors: {
    title: 'Couleurs',
    text: 'Donne la couleur de l’encre, pas le mot écrit.',
    art: (
      <Scene sky="#EBC3B4">
        <path fill="#245A94" d="M50 52h34l8 14v42H42V66Z" />
        <path fill="#B8321F" d="M103 52h34l8 14v42H95V66Z" />
        <path fill="#2F6B3C" d="M156 52h34l8 14v42h-50V66Z" />
        <path fill="#16213F" d="M50 38h34v14H50zM103 38h34v14h-34zM156 38h34v14h-34z" />
        <path fill="#FFFDF7" d="M50 78h34v16H50zM103 78h34v16h-34zM156 78h34v16h-34z" />
        <path fill="#FFFDF7" d="M150 6c22-10 44-4 58 4c-14 8-30 12-52 6l-34 24-3-4Z" />
      </Scene>
    ),
  },
  compass: {
    title: 'Boussole',
    text: 'Quelle ville est la plus au nord, au sud, à l’est ?',
    art: (
      <Scene sky="#2C5F6E">
        <circle cx="120" cy="59" r="48" fill="#F2B544" />
        <circle cx="120" cy="59" r="39" fill="#FFFDF7" />
        <path fill="#16213F" d="M118 23h4v9h-4zM118 86h4v9h-4zM84 57h9v4h-9zM147 57h9v4h-9z" />
        <path fill="#B8321F" d="M140 31L127 65L113 53Z" />
        <path fill="#16213F" d="M100 87L127 65L113 53Z" />
        <circle cx="120" cy="59" r="4" fill="#FFFDF7" />
      </Scene>
    ),
  },
  count: {
    title: 'Comptage',
    text: 'Compte les ronds d’une couleur, d’un coup d’œil.',
    art: (
      <Scene sky="#D9CDB4">
        {(
          [
            [74, 34, 'B8321F'],
            [104, 24, '245A94'],
            [138, 36, 'B8321F'],
            [168, 28, 'F2B544'],
            [90, 64, '245A94'],
            [120, 60, 'B8321F'],
            [154, 66, '245A94'],
            [70, 92, 'F2B544'],
            [106, 94, 'B8321F'],
            [138, 92, 'F2B544'],
            [174, 90, 'B8321F'],
          ] as const
        ).map(([x, y, c]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="11" fill={`#${c}`} />
        ))}
      </Scene>
    ),
  },
};
