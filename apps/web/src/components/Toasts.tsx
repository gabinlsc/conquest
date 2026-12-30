'use client';

import { useEffect } from 'react';
import type { CityAlert } from '@conquest/shared';
import { CloseIcon } from './Icons';
import { PlayerName } from './PlayerName';

const LIFETIME_MS = 9_000;

interface Props {
  alerts: CityAlert[];
  onDismiss: (id: string) => void;
  onView: (a: CityAlert) => void;
}

/** Alertes « ta ville est attaquée » : dépêches empilées en haut de la carte, disparaissent seules. */
export function Toasts({ alerts, onDismiss, onView }: Props) {
  return (
    <div className="toasts">
      {alerts.slice(0, 3).map((a) => (
        <Toast key={a.id} alert={a} onDismiss={onDismiss} onView={onView} />
      ))}
    </div>
  );
}

function Toast({
  alert,
  onDismiss,
  onView,
}: {
  alert: CityAlert;
  onDismiss: (id: string) => void;
  onView: (a: CityAlert) => void;
}) {
  useEffect(() => {
    const t = setTimeout(() => onDismiss(alert.id), LIFETIME_MS);
    return () => clearTimeout(t);
  }, [alert.id, onDismiss]);

  return (
    <div role="alert" className={alert.captured ? 'toast toast-lost' : 'toast'}>
      <p>
        <b>{alert.cityName}</b> {alert.captured ? 'vient d’être prise par ' : 'est attaquée par '}
        <PlayerName name={alert.by.name} />
        {alert.captured ? '.' : ` (+${alert.gain}).`}
      </p>
      <button className="btn" onClick={() => onView(alert)}>
        Voir
      </button>
      <button aria-label="Fermer" onClick={() => onDismiss(alert.id)} className="icon-btn">
        <CloseIcon />
      </button>
    </div>
  );
}
