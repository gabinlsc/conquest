'use client';

import { useCallback, useEffect, useState } from 'react';
import { OAUTH_PROVIDERS, colorForKey, type ClanSummary, type MyFaction } from '@conquest/shared';
import {
  ApiError,
  EXPORT_URL,
  createClan,
  deleteAccount,
  joinClan,
  leaveClan,
  listClans,
  logout,
  patchMe,
} from '@/lib/api';
import { openPanel, togglePanel, usePanel } from '@/lib/panels';
import { useAuth } from './AuthProvider';
import { CountrySelect } from './CountrySelect';
import { GlscLeaderboardLink, GlscProfileLink } from './GlscProfile';
import { CloseIcon, Flag } from './Icons';

const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : 'Erreur réseau, réessaie.');

export function AccountMenu({ onPlay }: { onPlay: () => void }) {
  const { me, status, refresh } = useAuth();
  const open = usePanel() === 'account';

  if (status !== 'ready' || !me) return null;
  if (!me.user) {
    return (
      <button onClick={onPlay} className="btn btn-main play">
        Jouer
      </button>
    );
  }

  const { user, faction } = me;
  return (
    <>
      <button onClick={() => togglePanel('account')} className="tool" aria-expanded={open}>
        <span className="dot" style={{ background: faction?.color ?? '#CDBF9A' }} />
        <span className="tool-name">{user.displayName}</span>
      </button>
      {open && <Drawer onClose={() => openPanel(null)} onChanged={refresh} />}
    </>
  );
}

function Drawer({
  onClose,
  onChanged,
}: {
  onClose: () => void;
  onChanged: (next?: undefined) => Promise<void>;
}) {
  const { me } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async (fn: () => Promise<unknown>) => {
      setBusy(true);
      setError(null);
      try {
        await fn();
        await onChanged();
      } catch (e) {
        setError(errMsg(e));
      } finally {
        setBusy(false);
      }
    },
    [onChanged],
  );

  if (!me?.user) return null;
  const { user, faction } = me;
  const oauthLinks = OAUTH_PROVIDERS.filter((p) => me.providers.includes(p));

  return (
    <div className="panel">
      <div className="panel-head">
        <h2>{user.displayName}</h2>
        <button aria-label="Fermer" onClick={onClose} className="icon-btn">
          <CloseIcon />
        </button>
      </div>
      <p className="muted">
        {me.glsc?.linked
          ? 'Connecté avec ton profil glsc.fr'
          : user.kind === 'guest'
            ? 'Compte invité'
            : 'Compte connecté'}
      </p>

      {error && (
        <p className="error" role="alert" style={{ marginTop: 12 }}>
          {error}
        </p>
      )}

      {faction ? (
        <FactionCard faction={faction} busy={busy} onLeave={() => void run(leaveClan)} />
      ) : (
        <section>
          <p>Choisis ton pays pour rejoindre une faction.</p>
        </section>
      )}

      {faction?.kind !== 'clan' && <ClanBrowser busy={busy} run={run} />}

      <section>
        <h3>Nation</h3>
        <CountrySelect
          value={user.countryCode ?? ''}
          disabled={busy}
          onChange={(code) => code && void run(() => patchMe({ countryCode: code }))}
        />
        <p className="small muted">Tu peux en changer une fois par semaine.</p>
      </section>

      {user.kind === 'guest' && oauthLinks.length > 0 && (
        <section>
          <h3>Sauvegarder ma progression</h3>
          <div className="row">
            {oauthLinks.map((p) => (
              <a key={p} href={`/api/auth/oauth/${p}/start`} className="btn">
                {p === 'google' ? 'Google' : 'Discord'}
              </a>
            ))}
          </div>
        </section>
      )}

      {me.glsc && (
        <section>
          <h3>Jeux de glsc.fr</h3>
          {!me.glsc.linked && (
            <p className="small">
              Connecte-toi à ton profil puis reviens ici : ta progression est gardée et tes villes
              prises comptent au classement.
            </p>
          )}
          <GlscProfileLink glsc={me.glsc} />
          <GlscLeaderboardLink />
        </section>
      )}

      <NotifyToggle />

      <MyData name={user.displayName} linkedToGlsc={!!me.glsc?.linked} onDeleted={onChanged} />

      <button
        disabled={busy}
        onClick={() =>
          void logout().then(async () => {
            onClose();
            await onChanged();
          })
        }
        className="btn wide"
      >
        Se déconnecter
      </button>
    </div>
  );
}

/**
 * Ma faction : pour qui je combats, et ce que change un clan. Le joueur appartient à UNE faction à la fois ;
 * c'est elle qui reçoit les villes prises et les points de ses attaques.
 */
function FactionCard({
  faction,
  busy,
  onLeave,
}: {
  faction: MyFaction;
  busy: boolean;
  onLeave: () => void;
}) {
  const clan = faction.kind === 'clan';
  return (
    <section>
      <h3 className="row">
        <Flag color={faction.color} />
        {faction.name}
      </h3>
      <p>
        {clan ? 'Ton clan' : 'Ta nation'}, {faction.memberCount.toLocaleString('fr-FR')} joueur
        {faction.memberCount > 1 ? 's' : ''}
        {faction.role === 'owner' ? '. Tu en es le chef.' : '.'}
      </p>
      <p className="small">
        {clan
          ? 'Les villes que tu prends et tes points vont au clan, pas à ta nation. En le quittant, tu reviens dans ta nation. Si le clan se dissout, ses villes reviennent à leur pays.'
          : 'Les villes que tu prends et tes points vont à ta nation. Dans un clan, ouvert à tous les pays, ils iraient au clan.'}
      </p>
      {faction.inviteCode && (
        <p>
          Code d’invitation : <code>{faction.inviteCode}</code>{' '}
          {faction.open ? '(clan ouvert)' : '(clan fermé)'}
        </p>
      )}
      {clan && (
        <button
          disabled={busy}
          onClick={() => {
            if (window.confirm('Quitter ce clan ?')) onLeave();
          }}
          className="btn wide"
        >
          Quitter le clan
        </button>
      )}
    </section>
  );
}

function ClanBrowser({
  busy,
  run,
}: {
  busy: boolean;
  run: (fn: () => Promise<unknown>) => Promise<void>;
}) {
  const [tab, setTab] = useState<'join' | 'create'>('join');
  const [q, setQ] = useState('');
  const [clans, setClans] = useState<ClanSummary[]>([]);
  const [codes, setCodes] = useState<Record<number, string>>({});
  const [name, setName] = useState('');
  const [color, setColor] = useState('');
  const [isOpen, setIsOpen] = useState(true);

  useEffect(() => {
    if (tab !== 'join') return;
    const abort = new AbortController();
    const t = setTimeout(() => {
      listClans(q.trim(), abort.signal)
        .then((r) => setClans(r.items))
        .catch(() => undefined);
    }, 250);
    return () => {
      clearTimeout(t);
      abort.abort();
    };
  }, [q, tab]);

  return (
    <section>
      <h3>Clans</h3>
      <div className="tabs">
        <button
          className={tab === 'join' ? 'tab tab-on' : 'tab'}
          aria-pressed={tab === 'join'}
          onClick={() => setTab('join')}
        >
          Rejoindre un clan
        </button>
        <button
          className={tab === 'create' ? 'tab tab-on' : 'tab'}
          aria-pressed={tab === 'create'}
          onClick={() => setTab('create')}
        >
          Fonder le mien
        </button>
      </div>

      {tab === 'join' ? (
        <>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Rechercher un clan…"
            aria-label="Rechercher un clan"
            className="field"
          />
          <ul className="stack">
            {clans.length === 0 && <li>Aucun clan pour l’instant.</li>}
            {clans.map((c) => (
              <li key={c.id} className="clan">
                <p className="row">
                  <Flag color={c.color} />
                  <b>{c.name}</b>
                </p>
                <p className="small muted">
                  {c.memberCount} joueur{c.memberCount > 1 ? 's' : ''}, {c.cityCount} ville
                  {c.cityCount > 1 ? 's' : ''}
                </p>
                <div className="row" style={{ marginTop: 6 }}>
                  {!c.open && (
                    <input
                      value={codes[c.id] ?? ''}
                      onChange={(e) => setCodes({ ...codes, [c.id]: e.target.value })}
                      maxLength={8}
                      placeholder="Code"
                      aria-label={`Code d’invitation de ${c.name}`}
                      className="field clan-code"
                    />
                  )}
                  <button
                    disabled={busy || (!c.open && (codes[c.id]?.length ?? 0) !== 8)}
                    onClick={() => void run(() => joinClan(c.id, codes[c.id]))}
                    className="btn"
                  >
                    Rejoindre
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() =>
              createClan({ name: name.trim(), open: isOpen, ...(color ? { color } : {}) }),
            );
          }}
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            minLength={3}
            maxLength={24}
            required
            placeholder="Nom du clan"
            aria-label="Nom du clan"
            className="field"
          />
          <label className="check">
            <input
              type="color"
              value={color || colorForKey(name.trim().toLowerCase() || 'clan')}
              onChange={(e) => setColor(e.target.value)}
            />
            Couleur sur la carte
          </label>
          <label className="check">
            <input type="checkbox" checked={isOpen} onChange={(e) => setIsOpen(e.target.checked)} />
            Ouvert à tous (sinon, sur invitation)
          </label>
          <button
            type="submit"
            disabled={busy || name.trim().length < 3}
            className="btn btn-main wide"
          >
            Fonder le clan
          </button>
        </form>
      )}
    </section>
  );
}

/** Active les notifications natives du navigateur (alertes quand l'onglet est en arrière-plan). */
function NotifyToggle() {
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>('unsupported');
  useEffect(() => {
    if ('Notification' in window) setPerm(Notification.permission);
  }, []);
  if (perm === 'unsupported') return null;
  return (
    <section>
      <h3>Alertes</h3>
      {perm === 'granted' ? (
        <p>Tu es prévenu quand une de tes villes est attaquée.</p>
      ) : perm === 'denied' ? (
        <p>Les notifications sont bloquées dans les réglages du navigateur.</p>
      ) : (
        <button
          className="btn wide"
          onClick={() => void Notification.requestPermission().then(setPerm)}
        >
          Me prévenir quand ma ville est attaquée
        </button>
      )}
    </section>
  );
}

/** Mes données (RGPD) : export JSON, suppression définitive confirmée par le pseudo, liens légaux. */
function MyData({
  name,
  linkedToGlsc,
  onDeleted,
}: {
  name: string;
  linkedToGlsc: boolean;
  onDeleted: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <section>
      <h3>Mes données</h3>
      <a href={EXPORT_URL} download className="btn wide">
        Télécharger mes données
      </a>
      {!confirming ? (
        <button onClick={() => setConfirming(true)} className="btn wide">
          Supprimer mon compte
        </button>
      ) : (
        <div className="outcome stack">
          <p>
            Tout sera effacé : progression, parties, clan et points. Tape « {name} » pour confirmer.
            {linkedToGlsc && ' Ton profil glsc.fr, lui, se gère sur games.glsc.fr.'}
          </p>
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className="field"
            aria-label="Ton pseudo, pour confirmer"
            autoComplete="off"
          />
          {error && <p className="error">{error}</p>}
          <div className="row">
            <button
              disabled={typed.trim() !== name || busy}
              onClick={() => {
                setBusy(true);
                setError(null);
                deleteAccount(typed.trim())
                  .then(onDeleted)
                  .catch((e: unknown) => setError(errMsg(e)))
                  .finally(() => setBusy(false));
              }}
              className="btn btn-attack"
            >
              Supprimer
            </button>
            <button onClick={() => setConfirming(false)} className="link-btn">
              Annuler
            </button>
          </div>
        </div>
      )}
      <p className="links row">
        <a href="/confidentialite">Confidentialité</a>
        <a href="/mentions-legales">Mentions légales</a>
      </p>
    </section>
  );
}
