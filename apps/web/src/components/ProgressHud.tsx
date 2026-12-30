'use client';

import { useEffect, useState } from 'react';
import type { MissionDto, ProgressDto } from '@conquest/shared';
import { ApiError } from '@/lib/api';
import { openPanel, togglePanel, usePanel } from '@/lib/panels';
import { claimMission, formatWait, refreshProgress, useProgress } from '@/lib/progress';
import { CloseIcon } from './Icons';

/** Barre de progression. */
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
      className="bar"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
    >
      <span style={{ width: `${pct}%`, background: color }} />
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
    <>
      <button
        onClick={() => togglePanel('progress')}
        className="tool num"
        aria-expanded={open}
        aria-label={`Niveau ${progress.level.level}, énergie ${progress.energy.value} sur ${progress.energy.max}, missions du jour`}
      >
        <span className="tool-extra">Niveau {progress.level.level}</span>
        <span>Énergie {progress.energy.value}</span>
        {ready > 0 && <span className="ready">{ready}</span>}
      </button>
      {open && <ProgressPanel progress={progress} now={now} onClose={() => openPanel(null)} />}
    </>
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
    <div className="panel num">
      <div className="panel-head">
        <h2>Ma progression</h2>
        <button aria-label="Fermer" onClick={onClose} className="icon-btn">
          <CloseIcon />
        </button>
      </div>

      <section>
        <h3 className="between">
          Niveau {level.level}
          <span className="small muted">{level.xp.toLocaleString('fr-FR')} XP</span>
        </h3>
        <Bar
          value={level.xp - level.levelXp}
          max={(level.nextLevelXp ?? level.xp) - level.levelXp}
          color="#B8321F"
          label="Expérience vers le niveau suivant"
        />
        <p className="small">
          {toNext === null
            ? 'Niveau maximum atteint.'
            : `Encore ${toNext.toLocaleString('fr-FR')} XP pour le niveau ${level.level + 1}. Tous les deux niveaux, ta réserve d’énergie gagne 1 point.`}
        </p>
      </section>

      <section>
        <h3 className="between">
          Énergie
          <span className="small muted">
            {energy.value} sur {energy.max}
          </span>
        </h3>
        <Bar value={energy.value} max={energy.max} color="#C98A12" label="Énergie" />
        <p className="small">
          Une attaque coûte 1 point.{' '}
          {energy.nextAt
            ? `Prochain point dans ${formatWait(energy.nextAt - now)}.`
            : energy.value > energy.max
              ? 'Bonus de mission en plus de ta réserve.'
              : 'Réserve pleine.'}
        </p>
      </section>

      <section>
        <h3>Missions du jour</h3>
        {progress.missions.map((m) => (
          <Mission key={m.id} mission={m} />
        ))}
        <p className="small">
          Nouvelles missions dans {formatWait(Date.parse(progress.resetsAt) - now)}.
        </p>
        <p className="links">
          <a href="/regles">Toutes les règles du jeu</a>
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
    <div className="mission">
      <p className="between">
        <b>{m.label}</b>
        <span className="small">
          {m.progress}/{m.goal}
        </span>
      </p>
      <Bar value={m.progress} max={m.goal} color="#2F6B3C" label={m.label} />
      <div className="between" style={{ alignItems: 'center', marginTop: 8 }}>
        <span className="small">+{m.xp} XP et 5 d’énergie</span>
        {m.claimed ? (
          <b className="small">Récupérée</b>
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
            className="btn btn-main"
          >
            Réclamer
          </button>
        )}
      </div>
      {error && <p className="error small">{error}</p>}
    </div>
  );
}
