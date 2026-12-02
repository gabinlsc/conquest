'use client';

import { useSyncExternalStore } from 'react';
import type { ProgressDto } from '@conquest/shared';
import { claimMission as claimApi, fetchProgress } from './api';

/**
 * Progression du joueur (niveau, énergie, missions), partagée par le HUD, la fiche de ville et l'écran d'attaque.
 * Un simple magasin : rechargé au chargement, après chaque partie, et quand un point d'énergie revient.
 */
let state: ProgressDto | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function setProgress(next: ProgressDto | null): void {
  state = next;
  emit();
}

let inflight: Promise<void> | null = null;
export function refreshProgress(): Promise<void> {
  inflight ??= fetchProgress()
    .then(setProgress, () => undefined) // invité déconnecté, réseau : on garde l'affichage précédent
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export async function claimMission(id: string): Promise<void> {
  setProgress(await claimApi(id));
}

export function useProgress(): ProgressDto | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => null,
  );
}

/** « 45 s », « 2 min 05 s », « 8 h 50 » */
export function formatWait(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')}`;
  return m > 0 ? `${m} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`;
}
