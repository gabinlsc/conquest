'use client';

import { useSyncExternalStore } from 'react';

/**
 * Une seule fenêtre ouverte à la fois : classements, progression, compte (et la fiche de ville, qui occupe le même
 * coin de l'écran). Ouvrir l'une ferme les autres ; Échap ferme tout.
 */
export type PanelName = 'board' | 'progress' | 'account' | 'targets';

let current: PanelName | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function openPanel(name: PanelName | null): void {
  if (current === name) return;
  current = name;
  emit();
}

export function togglePanel(name: PanelName): void {
  openPanel(current === name ? null : name);
}

export function usePanel(): PanelName | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );
}
