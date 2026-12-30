'use client';

import { Lost } from '@/components/Lost';

/** Un écran a planté : les villes et la progression, elles, sont gardées par le serveur. */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <Lost
      title="Le chat a renversé la table"
      text="Cet écran a planté. Tes villes et ta progression sont gardées par le serveur."
    >
      <button className="btn btn-main" onClick={reset}>
        Réessayer
      </button>
      {/* Un vrai chargement de page : repartir de zéro est le but. */}
      <a className="btn" href="/">
        Recharger la carte
      </a>
    </Lost>
  );
}
