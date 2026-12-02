/**
 * Profils des jeux de glsc.fr (https://games.glsc.fr/profil) : le même compte que sur +4, Le Président, Petit Bac…
 *
 * Le navigateur envoie le cookie de session du profil (`glsc_sid`, posé sur *.glsc.fr) avec chaque requête. On ne
 * l'interprète jamais nous-mêmes : le service de profils décide, sur le réseau interne, et nous renvoie le profil, ou
 * si un invité peut prendre le pseudo qu'il a tapé. Toute panne (service absent, lent, en erreur) = « invité » : le jeu
 * n'en dépend jamais.
 */

export const GLSC_COOKIE = 'glsc_sid';
export const GLSC_PROFILE_PAGE = 'https://games.glsc.fr/profil/';

export interface GlscIdentity {
  /** Identifiant du profil si le cookie est valide, sinon null. */
  readonly pid: string | null;
  /** Pseudo du profil (avec `pid` seulement). */
  readonly name: string | null;
  /** Invités seulement : false si le pseudo appartient à un profil. */
  readonly guestNameOk: boolean;
}

export type GlscIdentify = (glscSid: string | undefined, name?: string) => Promise<GlscIdentity>;

const GUEST: GlscIdentity = { pid: null, name: null, guestNameOk: true };

/** Même format que le service de profils (parseCookie) : on ne transmet jamais autre chose. */
const SID_RE = /^[A-Za-z0-9_-]{20,64}$/;
const PID_RE = /^[0-9a-f]{16}$/;

export function createGlscIdentify(
  baseUrl: string | undefined,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 1000,
): GlscIdentify | null {
  if (!baseUrl) return null;
  const url = `${baseUrl.replace(/\/+$/, '')}/identify`;
  return async (glscSid, name = '') => {
    const sid = glscSid && SID_RE.test(glscSid) ? glscSid : '';
    // Ni cookie ni pseudo à vérifier : inutile de déranger le service.
    if (!sid && !name) return GUEST;
    try {
      const res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        // Seul le cookie du profil part vers le service, jamais notre propre session.
        body: JSON.stringify({
          cookie: sid ? `${GLSC_COOKIE}=${sid}` : '',
          name: name.slice(0, 40),
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return GUEST;
      const body = (await res.json()) as Record<string, unknown>;
      if (typeof body.pid === 'string' && PID_RE.test(body.pid)) {
        const profileName = typeof body.name === 'string' ? body.name.trim() : '';
        return profileName.length >= 1 && profileName.length <= 24
          ? { pid: body.pid, name: profileName, guestNameOk: true }
          : GUEST;
      }
      return { pid: null, name: null, guestNameOk: body.guestNameOk !== false };
    } catch {
      return GUEST;
    }
  };
}
