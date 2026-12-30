import type { ReactNode } from 'react';
import { Fuse } from './Pieces';

/** Cadre commun des épreuves : avancement, secondes restantes, mèche, puis le jeu. */
export function GameFrame({
  left,
  now,
  durationMs,
  onAbort,
  square = false,
  children,
}: {
  /** Ce qu'on suit pendant l'épreuve : question, manche ou score. */
  left: ReactNode;
  now: number;
  durationMs: number;
  onAbort: () => void;
  square?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`play-area${square ? ' play-square' : ''}`}>
      <div className="status num">
        <span>{left}</span>
        <b>{Math.max(0, Math.ceil((durationMs - now) / 1000))} s</b>
        <button onClick={onAbort} className="link-btn">
          Abandonner
        </button>
      </div>
      <Fuse left={1 - now / durationMs} />
      {children}
    </div>
  );
}

export const Countdown = ({ value }: { value: number }) => (
  <p className="count num">{value || 'Feu !'}</p>
);

/** Réponses proposées, numérotées comme les touches du clavier. */
export function Answers({
  options,
  picked,
  keys,
  onPick,
}: {
  options: string[];
  picked: number | null;
  keys: string;
  onPick: (i: number) => void;
}) {
  return (
    <div className="answers">
      {options.map((opt, i) => (
        <button
          key={i}
          onClick={() => onPick(i)}
          disabled={picked !== null}
          className={picked === i ? 'picked' : undefined}
        >
          <kbd>{keys[i]}</kbd>
          {opt}
        </button>
      ))}
    </div>
  );
}
