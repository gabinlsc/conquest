'use client';

import { Trophy, UserRound } from 'lucide-react';
import type { MeResponse } from '@conquest/shared';

/** Classement de CONQUEST parmi les jeux de glsc.fr. */
export const GLSC_LEADERBOARD = 'https://games.glsc.fr/#classements-conquest';

/**
 * Profil commun des jeux de glsc.fr (+4, Le Président, Petit Bac, Vortex…). Le profil se crée sur games.glsc.fr ;
 * une fois de retour ici, le serveur reconnaît le cookie du profil et connecte le joueur tout seul.
 */
export function GlscProfileLink({
  glsc,
  className = '',
}: {
  glsc: NonNullable<MeResponse['glsc']>;
  className?: string;
}) {
  return (
    <a
      href={glsc.profileUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={`btn btn-white w-full ${className}`}
    >
      <UserRound className="h-4 w-4" strokeWidth={3} />
      {glsc.linked ? 'Mon profil glsc.fr' : 'Se connecter avec mon profil glsc.fr'}
    </a>
  );
}

export function GlscLeaderboardLink({ className = '' }: { className?: string }) {
  return (
    <a
      href={GLSC_LEADERBOARD}
      target="_blank"
      rel="noopener noreferrer"
      className={`btn w-full ${className}`}
    >
      <Trophy className="h-4 w-4" strokeWidth={3} />
      Classement des jeux glsc.fr
    </a>
  );
}
