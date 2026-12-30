'use client';

import { useEffect, useState } from 'react';
import type { City } from '@conquest/shared';
import { searchCities } from '@/lib/api';
import { SearchIcon } from './Icons';

export function SearchBox({ onPick }: { onPick: (id: number) => void }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<City[]>([]);

  // Debounce 250 ms + annulation de la requête précédente (évite les réponses hors ordre).
  useEffect(() => {
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    const abort = new AbortController();
    const t = setTimeout(() => {
      searchCities(q.trim(), abort.signal)
        .then((r) => setResults(r.items))
        .catch(() => undefined);
    }, 250);
    return () => {
      clearTimeout(t);
      abort.abort();
    };
  }, [q]);

  return (
    <div className="search">
      <label>
        <SearchIcon />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Rechercher une ville…"
          aria-label="Rechercher une ville"
          autoComplete="off"
          className="field"
        />
      </label>
      {results.length > 0 && (
        <ul className="results">
          {results.map((c) => (
            <li key={c.id}>
              <button
                onClick={() => {
                  onPick(c.id);
                  setQ('');
                  setResults([]);
                }}
              >
                <span>{c.name}</span>
                <span className="small muted">{c.countryName}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
