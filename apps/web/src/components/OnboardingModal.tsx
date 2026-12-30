'use client';

import { useState } from 'react';
import { OAUTH_PROVIDERS, type OAuthProvider } from '@conquest/shared';
import { ApiError, createGuest, patchMe } from '@/lib/api';
import { useAuth } from './AuthProvider';
import { CountrySelect } from './CountrySelect';
import { GlscProfileLink } from './GlscProfile';
import { General } from './Pieces';

const PROVIDER_LABEL: Record<OAuthProvider, string> = { google: 'Google', discord: 'Discord' };

const AUTH_ERRORS: Record<string, string> = {
  refused: 'Connexion annulée.',
  expired: 'La connexion a expiré, réessaie.',
  state: 'Connexion invalide, réessaie.',
  failed: 'La connexion a échoué, réessaie.',
};

interface Props {
  /** `country` : compte connecté mais sans pays (OAuth sans indice de pays). */
  mode: 'guest' | 'country';
  onClose?: () => void;
}

export function OnboardingModal({ mode, onClose }: Props) {
  const { me, refresh } = useAuth();
  const [country, setCountry] = useState(me?.countryHint ?? '');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(() => {
    const code = new URLSearchParams(window.location.search).get('auth_error');
    return code ? (AUTH_ERRORS[code] ?? 'Connexion impossible.') : null;
  });

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const next =
        mode === 'guest'
          ? await createGuest(country, name.trim() || undefined)
          : await patchMe({ countryCode: country });
      await refresh(next);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur réseau, réessaie.');
    } finally {
      setBusy(false);
    }
  }

  const providers = OAUTH_PROVIDERS.filter((p) => me?.providers.includes(p));

  return (
    <div className="veil">
      <div className="veil-in">
        <div className="order" role="dialog" aria-modal="true" aria-labelledby="order-title">
          <General className="order-cat" />
          <h2 id="order-title">{mode === 'guest' ? 'Rejoins la conquête' : 'Choisis ta nation'}</h2>
          <p>
            Chaque ville que tu prends passe à la couleur de ton pays. Plus tard, tu pourras
            rejoindre un clan ou fonder le tien.
          </p>

          <div className="fields">
            {mode === 'guest' && (
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={24}
                placeholder="Pseudo (facultatif)"
                aria-label="Pseudo (facultatif)"
                autoComplete="off"
                className="field"
              />
            )}
            <CountrySelect value={country} onChange={setCountry} disabled={busy} />
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button
              disabled={!country || busy}
              onClick={() => void submit()}
              className="btn btn-main wide"
            >
              {mode === 'guest' ? 'Jouer en invité' : 'Valider'}
            </button>
          </div>

          {mode === 'guest' && (me?.glsc || providers.length > 0) && (
            <div className="part stack">
              {me?.glsc && (
                <>
                  <GlscProfileLink glsc={me.glsc} />
                  <p className="small">
                    Le même profil que sur les autres jeux de glsc.fr : tes villes prises comptent
                    au classement.
                  </p>
                </>
              )}
              {providers.length > 0 && (
                <div className="row">
                  {providers.map((p) => (
                    // Navigation pleine page (pas fetch) : le flux OAuth redirige vers le fournisseur.
                    <a key={p} href={`/api/auth/oauth/${p}/start`} className="btn">
                      Continuer avec {PROVIDER_LABEL[p]}
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="links">
            {onClose && (
              <button onClick={onClose} className="link-btn small">
                Explorer la carte sans jouer
              </button>
            )}
            <a href="/regles">Comment jouer</a>
            <a href="/confidentialite">Confidentialité</a>
            <a href="/mentions-legales">Mentions légales</a>
          </div>
        </div>
      </div>
    </div>
  );
}
