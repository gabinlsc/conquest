'use client';

import { useEffect, useState } from 'react';
import type {
  LeaderboardEntry,
  LeaderboardKind,
  LeaderboardResponse,
  MyRanks,
  PastSeason,
} from '@conquest/shared';
import { fetchLeaderboard, fetchMyRanks, fetchPastSeasons } from '@/lib/api';
import { useAuth } from './AuthProvider';
import { CountrySelect } from './CountrySelect';
import { CloseIcon, Flag } from './Icons';
import { PlayerName } from './PlayerName';

const TABS: { kind: LeaderboardKind; label: string; help: string }[] = [
  { kind: 'players', label: 'Joueurs', help: 'Points gagnés par chaque joueur avec ses attaques.' },
  {
    kind: 'nations',
    label: 'Nations',
    help: 'Les pays : attaques de leurs joueurs sans clan + revenu des villes tenues chaque heure.',
  },
  {
    kind: 'clans',
    label: 'Clans',
    help: 'Les clans : attaques de leurs membres + revenu des villes tenues chaque heure.',
  },
];

export function countdown(endsAt: string, now: number): string {
  const ms = Math.max(0, new Date(endsAt).getTime() - now);
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  if (d > 0) return `${d} j ${h} h`;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

export function LeaderboardPanel({ onClose, now }: { onClose: () => void; now: number }) {
  const { me } = useAuth();
  const [kind, setKind] = useState<LeaderboardKind>('players');
  const [country, setCountry] = useState('');
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [mine, setMine] = useState<MyRanks | null>(null);
  const [past, setPast] = useState<PastSeason[]>([]);
  const [error, setError] = useState(false);
  const [showPast, setShowPast] = useState(false);

  // Rafraîchissement toutes les 30 s tant que le panneau est ouvert.
  useEffect(() => {
    const abort = new AbortController();
    const load = () => {
      fetchLeaderboard(
        kind,
        kind === 'players' ? country || undefined : undefined,
        abort.signal,
      ).then(
        (r) => {
          setData(r);
          setError(false);
        },
        () => !abort.signal.aborted && setError(true),
      );
      if (me?.user) fetchMyRanks(abort.signal).then(setMine, () => undefined);
    };
    load();
    const t = setInterval(load, 30_000);
    return () => {
      abort.abort();
      clearInterval(t);
    };
  }, [kind, country, me?.user]);

  useEffect(() => {
    fetchPastSeasons().then(setPast, () => undefined);
  }, []);

  // Ligne surlignée et rang affiché : propres à l'onglet (et au pays filtré pour les joueurs).
  const myId =
    kind === 'players'
      ? me?.user?.id
      : kind === 'nations'
        ? mine?.nation && String(mine.nation.id)
        : mine?.clan && String(mine.clan.id);

  return (
    <aside className="panel">
      <div className="panel-head">
        <h2>Classements</h2>
        <button aria-label="Fermer" onClick={onClose} className="icon-btn">
          <CloseIcon />
        </button>
      </div>
      {data && (
        <p>
          {data.season.name}, fin dans {countdown(data.season.endsAt, now)}
        </p>
      )}

      <div className="tabs">
        {TABS.map((t) => (
          <button
            key={t.kind}
            className={kind === t.kind ? 'tab tab-on' : 'tab'}
            aria-pressed={kind === t.kind}
            onClick={() => setKind(t.kind)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="stack" style={{ marginTop: 12 }}>
        <p className="small muted">{TABS.find((t) => t.kind === kind)?.help}</p>
        {kind === 'players' && (
          <CountrySelect
            value={country}
            onChange={setCountry}
            placeholder="Tous les pays"
            label="Pays du classement"
          />
        )}
        {error && <p className="error">Classement indisponible.</p>}
        {data && data.entries.length === 0 && (
          <p>Personne n’a encore marqué de points. À toi de jouer !</p>
        )}
      </div>

      <ol className="ranks num">
        {data?.entries.map((e) => (
          <Row key={e.id} entry={e} mine={e.id === myId} showCountry={kind === 'players'} />
        ))}
      </ol>

      {past.length > 0 && (
        <>
          <button className="link-btn" onClick={() => setShowPast((v) => !v)}>
            {showPast ? 'Masquer' : 'Voir'} les saisons passées
          </button>
          {showPast && (
            <ul className="stack small">
              {past.map((s) => (
                <li key={s.id}>
                  <b>{s.name}</b> : <PlayerName name={s.winners.players[0]?.name ?? 'personne'} />{' '}
                  chez les joueurs, {s.winners.factions[0]?.name ?? 'personne'} chez les factions.
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {me?.user && <MyRankLine kind={kind} country={country} mine={mine} />}
    </aside>
  );
}

/** « Ton rang » : celui de l'onglet ouvert, avec ce qu'il mesure (on ne mélange plus joueur, nation et clan). */
function MyRankLine({
  kind,
  country,
  mine,
}: {
  kind: LeaderboardKind;
  country: string;
  mine: MyRanks | null;
}) {
  let main: React.ReactNode;
  let note: string | null = null;
  const pts = (r: { rank: number; points: number }) => (
    <>
      {r.rank === 1 ? '1er' : `${r.rank}e`}, {r.points.toLocaleString('fr-FR')} points
    </>
  );
  if (kind === 'players') {
    if (!country) {
      main = mine?.player ? (
        <>Ton rang : {pts(mine.player)}</>
      ) : (
        'Joue une partie pour entrer au classement.'
      );
    } else if (country === mine?.countryCode) {
      main = mine.playerCountry ? (
        <>Ton rang dans ton pays : {pts(mine.playerCountry)}</>
      ) : (
        'Joue une partie pour entrer au classement de ton pays.'
      );
    } else {
      main = 'Ce classement ne compte que les joueurs de ce pays.';
    }
  } else if (kind === 'nations') {
    main = mine?.nation ? (
      <>
        {mine.nation.name} : {pts(mine.nation)}
      </>
    ) : (
      'Ta nation n’a pas encore de points.'
    );
    if (mine?.factionKind === 'clan')
      note = 'Tu combats pour ton clan : tes attaques ne rapportent rien à ta nation.';
  } else {
    main = mine?.clan ? (
      <>
        {mine.clan.name} : {pts(mine.clan)}
      </>
    ) : mine?.factionKind === 'clan' ? (
      'Ton clan n’a pas encore de points.'
    ) : (
      'Tu n’es dans aucun clan : tu combats pour ta nation.'
    );
  }
  return (
    <div className="my-rank num">
      <p>{main}</p>
      {note && <p>{note}</p>}
    </div>
  );
}

function Row({
  entry,
  mine,
  showCountry,
}: {
  entry: LeaderboardEntry;
  mine: boolean;
  showCountry: boolean;
}) {
  return (
    <li className={mine ? 'mine' : undefined}>
      <span className="place">{entry.rank}</span>
      {entry.color && <Flag color={entry.color} />}
      <span className="who">
        <PlayerName name={entry.name} />
      </span>
      {showCountry && entry.countryCode && <span className="small muted">{entry.countryCode}</span>}
      <b>{entry.points.toLocaleString('fr-FR')}</b>
    </li>
  );
}
