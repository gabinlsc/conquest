/** Petites icônes pleines, dessinées pour le jeu. Toujours à côté d'un texte ou d'un aria-label. */
const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden focusable="false">
    <path
      d={d}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
export const CloseIcon = () => <Icon d="M5 5l14 14M19 5L5 19" />;
export const SearchIcon = () => (
  <Icon d="M10.5 17a6.500 6.500 0 1 0 0-13a6.500 6.500 0 0 0 0 13ZM15.500 15.500L20 20" />
);
export const SoundIcon = ({ muted }: { muted: boolean }) => (
  <Icon
    d={
      muted
        ? 'M4 9.500v5h3.500L12 19V5L7.500 9.500ZM16 9.500l5 5M21 9.500l-5 5'
        : 'M4 9.500v5h3.500L12 19V5L7.500 9.500ZM15.500 9a4.200 4.200 0 0 1 0 6M18.300 6.200a8.200 8.200 0 0 1 0 11.600'
    }
  />
);

/** Fanion à la couleur d'une faction. */
export const Flag = ({ color }: { color: string }) => (
  <svg className="flag" viewBox="0 0 15 18" aria-hidden focusable="false">
    <path fill="#16213F" d="M0 0h2.500v18H0z" />
    <path fill={color} d="M2.500 1H15l-3.500 4.500L15 10H2.500z" />
  </svg>
);
