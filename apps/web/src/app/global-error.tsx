'use client';

import { Lost } from '@/components/Lost';
import './globals.css';

/** Même le cadre du site a planté : page complète, sans compte ni carte. */
export default function GlobalError() {
  return (
    <html lang="fr">
      <head>
        <title>Erreur · Conquest</title>
      </head>
      <body>
        <Lost
          title="Le chat a renversé la table"
          text="Le jeu a planté. Tes villes et ta progression sont gardées par le serveur."
        >
          <a className="btn btn-main" href="/">
            Recharger Conquest
          </a>
        </Lost>
      </body>
    </html>
  );
}
