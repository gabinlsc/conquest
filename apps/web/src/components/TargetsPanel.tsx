'use client';

import type { Rarity } from '@conquest/shared';
import { CloseIcon, Flag } from './Icons';
import { RARITY_NAME } from './Pieces';

export interface Target {
  id: number;
  name: string;
  pop: number;
  value: number;
  rarity: Rarity;
  ownerName: string;
  ownerColor: string;
}

/**
 * Cibles du front : les villes ennemies qui touchent le territoire de ma faction (attaque à 100 %), les plus
 * rentables d'abord. Un clic y emmène la carte et ouvre la fiche de la ville.
 */
export function TargetsPanel({
  targets,
  myCities,
  loading,
  onPick,
  onClose,
}: {
  targets: Target[];
  myCities: number;
  loading: boolean;
  onPick: (id: number) => void;
  onClose: () => void;
}) {
  return (
    <aside className="panel">
      <div className="panel-head">
        <h2>Cibles</h2>
        <button aria-label="Fermer" onClick={onClose} className="icon-btn">
          <CloseIcon />
        </button>
      </div>
      <p>
        Les villes ennemies qui touchent ton territoire ({myCities.toLocaleString('fr-FR')} ville
        {myCities > 1 ? 's' : ''}). Tes attaques y comptent à 100 %. Les plus rentables d’abord.
      </p>
      {loading && <p style={{ marginTop: 14 }}>Calcul du front…</p>}
      {!loading && targets.length === 0 && (
        <p style={{ marginTop: 14 }}>
          <b>Aucune ville ennemie au contact.</b> Choisis une ville sur la carte pour ouvrir un
          front.
        </p>
      )}
      <ol className="ranks num">
        {targets.map((t) => (
          <li key={t.id} style={{ padding: 0 }}>
            <button onClick={() => onPick(t.id)}>
              <Flag color={t.ownerColor} />
              <span className="who">
                {t.name}
                <br />
                <span className="small muted">
                  {t.ownerName}, {RARITY_NAME[t.rarity].toLowerCase()}
                </span>
              </span>
              <b>{t.value} pts/h</b>
            </button>
          </li>
        ))}
      </ol>
    </aside>
  );
}
