import type { GameEvent } from '@conquest/shared';
import type { ConnectionStatus } from '@/lib/realtime';
import { Flag } from './Icons';

function ago(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  return `${Math.floor(s / 3600)} h`;
}

interface Props {
  events: GameEvent[];
  online: number;
  status: ConnectionStatus;
  now: number;
  onPick: (e: GameEvent) => void;
}

/** Flux d'événements en direct + état de la connexion. Le clic sur une ligne centre la carte sur la ville. */
export function LiveFeed({ events, online, status, now, onPick }: Props) {
  const state =
    status === 'online'
      ? {
          color: '#2F6B3C',
          text: `${online.toLocaleString('fr-FR')} joueur${online > 1 ? 's' : ''} en ligne`,
        }
      : status === 'connecting'
        ? { color: '#C98A12', text: 'Connexion…' }
        : { color: '#B8321F', text: 'Connexion perdue, nouvel essai…' };
  return (
    <div className="dispatch">
      <p>
        <span className="dot" style={{ background: state.color }} />
        {state.text}
      </p>
      <ul>
        {events.slice(0, 4).map((e) => (
          <li key={e.id}>
            <button onClick={() => onPick(e)}>
              <Flag color={e.faction.color} />
              <span>
                <b>{e.cityName}</b> prise par {e.faction.name}
              </span>
              <span className="muted">{ago(e.at, now)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
