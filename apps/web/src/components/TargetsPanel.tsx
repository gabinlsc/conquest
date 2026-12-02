'use client';

import { Crosshair, X } from 'lucide-react';
import type { Rarity } from '@conquest/shared';

export interface Target {
  id: number;
  name: string;
  pop: number;
  value: number;
  rarity: Rarity;
  ownerName: string;
  ownerColor: string;
}

const RARITY: Record<Rarity, string> = {
  common: 'Commune',
  rare: 'Rare',
  epic: 'Épique',
  legendary: 'Légendaire',
};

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
    <aside className="card absolute right-4 top-20 z-20 flex max-h-[calc(100%-6rem)] w-[min(92vw,22rem)] flex-col p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-2xl uppercase">
            <Crosshair className="h-6 w-6" strokeWidth={3} /> <span className="hl">Cibles</span>
          </h2>
          <p className="mt-1 text-xs font-medium text-ink/70">
            Villes ennemies au contact de ton territoire ({myCities.toLocaleString('fr-FR')} ville
            {myCities > 1 ? 's' : ''}) : influence à 100 %. Les plus rentables d’abord.
          </p>
        </div>
        <button aria-label="Fermer" onClick={onClose} className="btn !p-1">
          <X className="h-4 w-4" strokeWidth={3} />
        </button>
      </div>
      <ol className="mt-3 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
        {loading && <p className="text-sm font-medium text-ink/60">Calcul du front…</p>}
        {!loading && targets.length === 0 && (
          <p className="text-sm font-medium text-ink/60">
            Aucune ville ennemie au contact : ton territoire n’a pas encore de front, ou il est
            entouré de villes alliées.
          </p>
        )}
        {targets.map((t) => (
          <li key={t.id}>
            <button
              onClick={() => onPick(t.id)}
              className="flex w-full items-center gap-2 rounded-xl border-2 border-ink bg-white px-2 py-1.5 text-left text-sm hover:bg-banana/40"
            >
              <span
                className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border-2 border-ink"
                style={{ background: t.ownerColor }}
                title={t.ownerName}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{t.name}</span>
                <span className="block truncate text-xs font-medium text-ink/60">
                  {t.ownerName} · {RARITY[t.rarity]} · {t.pop.toLocaleString('fr-FR')} hab.
                </span>
              </span>
              <span className="shrink-0 font-mono text-xs font-bold">{t.value} pts/h</span>
            </button>
          </li>
        ))}
      </ol>
    </aside>
  );
}
