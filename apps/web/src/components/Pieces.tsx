import type { Rarity } from '@conquest/shared';

/** Le chat du quartier, général de cette table : bicorne sur la tête, couché sur la carte. */
export function General({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 450 236" aria-hidden focusable="false">
      <path
        d="M392 214C446 206 440 142 404 146"
        fill="none"
        stroke="#0D0F14"
        strokeWidth="24"
        strokeLinecap="round"
      />
      <path fill="#0D0F14" d="M96 230C84 140 168 104 262 112C356 120 406 168 402 230Z" />
      <path fill="#0D0F14" d="M40 212a17 17 0 0 1 17-17h84v35H57a17 17 0 0 1-17-18Z" />
      <path
        fill="#0D0F14"
        d="M128 218C80 218 48 190 48 152C48 116 82 92 128 92C174 92 208 116 208 152C208 190 176 218 128 218Z"
      />
      <path
        fill="#2B3F7A"
        d="M10 116C22 38 78 6 128 6C178 6 234 38 246 116C204 90 166 82 128 82C90 82 52 90 10 116Z"
      />
      <path
        fill="none"
        stroke="#F2B544"
        strokeWidth="8"
        strokeLinecap="round"
        d="M12 113C52 88 90 80 128 80C166 80 204 88 244 113"
      />
      <circle cx="128" cy="44" r="17" fill="#B8321F" />
      <circle cx="128" cy="44" r="8" fill="#FFFDF7" />
      <path
        fill="none"
        stroke="#FFD25E"
        strokeWidth="8"
        strokeLinecap="round"
        d="M76 152q18 16 36 0M144 152q18 16 36 0"
      />
    </svg>
  );
}

/** Rareté d'une ville : une pièce d'échecs, du pion au roi. */
const PIECE: Record<Rarity, string> = {
  common:
    'M11 3a4.500 4.500 0 0 1 2.500 8.200C14 15 15.500 17.500 17 20H5c1.500-2.500 3-5 3.500-8.800A4.500 4.500 0 0 1 11 3Z',
  rare: 'M8 2l3 2.500C16 5 18 10 17 20H5c0-4 3-6 3.500-8.500L4.500 13 2.500 10.500 7 5Z',
  epic: 'M4 3h3.500v2.500h2V3h3v2.500h2V3H18v6h-2l1 11H5L6 9H4Z',
  legendary:
    'M9.700 0h2.600v2h2v2.400h-2v2C16 6 20 8 19 12c-.500 2.500-2 4-2 8H5c0-4-1.500-5.500-2-8c-1-4 3-6 6.700-5.600v-2h-2V2h2Z',
};
export const Piece = ({ rarity }: { rarity: Rarity }) => (
  <svg viewBox="0 0 22 26" aria-hidden focusable="false">
    <path fill="#16213F" d={PIECE[rarity]} />
    <path fill="#16213F" d="M3 21.500h16V26H3z" />
  </svg>
);
export const RARITY_NAME: Record<Rarity, string> = {
  common: 'Commune',
  rare: 'Rare',
  epic: 'Épique',
  legendary: 'Légendaire',
};

/** Cachet de cire portant la note de l'épreuve. */
const WAX = { S: '#C98A12', A: '#B8321F', B: '#8E3F63', C: '#245A94', D: '#5F6472' } as const;
export function Seal({ note }: { note: keyof typeof WAX }) {
  return (
    <svg className="report-seal" viewBox="0 0 124 124" role="img" aria-label={`Note ${note}`}>
      <path
        fill={WAX[note]}
        d="M62 4C76 2 84 10 96 16C110 22 120 34 118 50C117 60 122 68 118 80C113 96 104 104 90 110C80 114 74 122 60 120C46 119 38 112 26 106C12 99 4 88 6 74C7 64 2 56 7 44C13 29 22 20 36 14C46 10 52 5 62 4Z"
      />
      <circle cx="62" cy="62" r="42" fill="#000" fillOpacity=".16" />
      <text
        x="62"
        y="83"
        textAnchor="middle"
        fill="#FFF"
        fontSize="60"
        fontWeight="800"
        fontFamily="Onest, system-ui, sans-serif"
      >
        {note}
      </text>
    </svg>
  );
}

/** Ville prise : le drapeau de la faction monte au mât. */
export const Hoist = ({ color }: { color: string }) => (
  <svg viewBox="0 0 78 104" aria-hidden focusable="false">
    <path fill="#16213F" d="M10 4h6v100h-6z" />
    <circle cx="13" cy="5" r="5" fill="#F2B544" />
    <path className="cloth" fill={color} d="M16 12H76L62 32L76 52H16Z" />
  </svg>
);

/** Canon et mèche : le temps qui reste. */
export function Fuse({ left }: { left: number }) {
  const pct = `${Math.max(0, Math.min(1, left)) * 100}%`;
  return (
    <div className="fuse" aria-hidden>
      <svg className="fuse-gun" viewBox="0 0 66 40">
        <path fill="#16213F" d="M14 6C6 6 3 11 3 17s3 11 11 11L64 25V9Z" />
        <circle cx="26" cy="28" r="12" fill="#F2B544" />
        <circle cx="26" cy="28" r="4" fill="#472818" />
      </svg>
      <div className="fuse-line">
        <i style={{ width: pct }} />
        <svg viewBox="0 0 30 30" style={{ left: pct }}>
          <path
            fill="#FF8A3C"
            d="M15 0l3.500 9L28 5l-5.500 8.500L30 18l-9.500 1L22 29l-7-7.500L8 29l1.500-10L0 18l7.500-4.500L2 5l9.500 4Z"
          />
          <circle cx="15" cy="15.500" r="5" fill="#FFF3B8" />
        </svg>
      </div>
    </div>
  );
}
