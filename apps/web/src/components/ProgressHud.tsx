'use client';

import { Check, Target, X, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { MissionDto, ProgressDto } from '@conquest/shared';
import { ApiError } from '@/lib/api';
import { openPanel, togglePanel, usePanel } from '@/lib/panels';
import { claimMission, formatWait, refreshProgress, useProgress } from '@/lib/progress';

/** Barre de progression au style du jeu (bordure épaisse, remplissage coloré). */
function Bar({
  value,
  max,
  color,
  label,
}: {
  value: number;
  max: number;
  color: string;
  label: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.round((100 * value) / max)) : 100;
  return (
    <div
      className="h-3 w-full overflow-hidden rounded-full border-2 border-ink bg-white"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
    >
      <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Horloge à la seconde, seulement quand on en a besoin (recharge d'énergie affichée). */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [active]);
  return now;
}

/**
 * Niveau et énergie du joueur, en haut de l'écran ; un clic ouvre les missions du jour.
 * Quand le prochain point d'énergie est dû, on recharge depuis le serveur (qui fait foi).
 */
export function ProgressHud() {
  const progress = useProgress();
  const open = usePanel() === 'progress';
  const now = useNow(!!progress?.energy.nextAt);

  useEffect(() => {
    void refreshProgress();
  }, []);
  const nextAt = progress?.energy.nextAt ?? null;
  useEffect(() => {
    if (nextAt && now >= nextAt) void refreshProgress();
  }, [now, nextAt]);

  if (!progress) return null;
  const ready = progress.missions.filter((m) => m.progress >= m.goal && !m.claimed).length;
  return (
    <div className="relative">
      <button
        onClick={() => togglePanel('progress')}
        className="btn bg-white"
        aria-expanded={open}
        aria-label={`Niveau ${progress.level.level}, énergie ${progress.energy.value} sur ${progress.energy.max}, missions du jour`}
      >
        <span className="pill bg-banana !px-2 !py-0">Niv. {progress.level.level}</span>
        <span className="inline-flex items-center gap-0.5 font-bold">
          <Zap className="h-4 w-4 fill-banana" strokeWidth={3} />
          {progress.energy.value}
          <span className="hidden font-medium text-ink/60 sm:inline">/{progress.energy.max}</span>
        </span>
        {ready > 0 && (
          <span className="grid h-5 w-5 place-items-center rounded-full border-2 border-ink bg-coral text-xs font-bold">
            {ready}
          </span>
        )}
      </button>
      {open && <ProgressPanel progress={progress} now={now} onClose={() => openPanel(null)} />}
    </div>
  );
}

function ProgressPanel({
  progress,
  now,
  onClose,
}: {
  progress: ProgressDto;
  now: number;
  onClose: () => void;
}) {
  const { level, energy } = progress;
  const toNext = level.nextLevelXp === null ? null : level.nextLevelXp - level.xp;
  return (
    <div className="card absolute right-0 top-14 z-20 max-h-[80vh] w-80 space-y-4 overflow-y-auto p-4">
      <div className="flex items-start justify-between">
        <h2 className="font-display text-xl font-bold">Ma progression</h2>
        <button aria-label="Fermer" onClick={onClose} className="btn !p-1">
          <X className="h-4 w-4" strokeWidth={3} />
        </button>
      </div>

      <section className="space-y-1">
        <p className="flex justify-between text-sm font-bold">
          <span>Niveau {level.level}</span>
          <span className="font-medium text-ink/60">{level.xp.toLocaleString('fr-FR')} XP</span>
        </p>
        <Bar
          value={level.xp - level.levelXp}
          max={(level.nextLevelXp ?? level.xp) - level.levelXp}
          color="bg-banana"
          label="Expérience vers le niveau suivant"
        />
        <p className="text-xs font-medium text-ink/60">
          {toNext === null
            ? 'Niveau maximum atteint.'
            : `Encore ${toNext.toLocaleString('fr-FR')} XP pour le niveau ${level.level + 1}. Tous les deux niveaux : +1 d’énergie max.`}
        </p>
      </section>

      <section className="space-y-1">
        <p className="flex items-center justify-between text-sm font-bold">
          <span className="inline-flex items-center gap-1">
            <Zap className="h-4 w-4 fill-banana" strokeWidth={3} /> Énergie
          </span>
          <span>
            {energy.value} / {energy.max}
          </span>
        </p>
        <Bar value={energy.value} max={energy.max} color="bg-sky" label="Énergie" />
        <p className="text-xs font-medium text-ink/60">
          Une attaque coûte 1 point.{' '}
          {energy.nextAt
            ? `Prochain point dans ${formatWait(energy.nextAt - now)}.`
            : energy.value > energy.max
              ? 'Bonus de mission en plus de ta réserve.'
              : 'Réserve pleine.'}
        </p>
      </section>

      <section className="space-y-2 border-t-3 border-dashed border-ink pt-3">
        <h3 className="flex items-center gap-1 text-sm uppercase tracking-wide">
          <Target className="h-4 w-4" strokeWidth={3} /> Missions du jour
        </h3>
        {progress.missions.map((m) => (
          <Mission key={m.id} mission={m} />
        ))}
        <a href="/regles" className="block text-xs font-bold underline">
          Toutes les règles du jeu
        </a>
        <p className="text-xs font-medium text-ink/60">
          Nouvelles missions dans {formatWait(Date.parse(progress.resetsAt) - now)}.
        </p>
      </section>
    </div>
  );
}

function Mission({ mission: m }: { mission: MissionDto }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = m.progress >= m.goal;
  return (
    <div className={`card-sm p-3 ${m.claimed ? 'bg-mint/40' : done ? 'bg-banana/40' : 'bg-white'}`}>
      <p className="text-sm font-bold">{m.label}</p>
      <div className="mt-1 flex items-center gap-2">
        <Bar value={m.progress} max={m.goal} color="bg-mint" label={m.label} />
        <span className="shrink-0 text-xs font-bold">
          {m.progress}/{m.goal}
        </span>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-ink/70">+{m.xp} XP · +5 ⚡</span>
        {m.claimed ? (
          <span className="inline-flex items-center gap-1 text-xs font-bold">
            <Check className="h-4 w-4" strokeWidth={3} /> Récupérée
          </span>
        ) : (
          <button
            disabled={!done || busy}
            onClick={() => {
              setBusy(true);
              setError(null);
              claimMission(m.id)
                .catch((e: unknown) =>
                  setError(e instanceof ApiError ? e.message : 'Erreur réseau, réessaie.'),
                )
                .finally(() => setBusy(false));
            }}
            className="btn btn-banana !px-3 !py-1 text-sm"
          >
            Réclamer
          </button>
        )}
      </div>
      {error && <p className="mt-1 text-xs font-bold text-coral">{error}</p>}
    </div>
  );
}
