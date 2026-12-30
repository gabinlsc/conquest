'use client';

import type { MeResponse } from '@conquest/shared';

/** Classement de Conquest parmi les jeux de glsc.fr. */
export const GLSC_LEADERBOARD = 'https://games.glsc.fr/#classements-conquest';

/**
 * Profil commun des jeux de glsc.fr (+4, Le Président, Petit Bac, Vortex…). Le profil se crée sur games.glsc.fr ;
 * une fois de retour ici, le serveur reconnaît le cookie du profil et connecte le joueur tout seul.
 */
export function GlscProfileLink({ glsc }: { glsc: NonNullable<MeResponse['glsc']> }) {
  return (
    <a href={glsc.profileUrl} target="_blank" rel="noopener noreferrer" className="btn wide">
      {glsc.linked ? 'Mon profil glsc.fr' : 'Se connecter avec mon profil glsc.fr'}
    </a>
  );
}

export function GlscLeaderboardLink() {
  return (
    <a href={GLSC_LEADERBOARD} target="_blank" rel="noopener noreferrer" className="btn wide">
      Classement des jeux glsc.fr
    </a>
  );
}
