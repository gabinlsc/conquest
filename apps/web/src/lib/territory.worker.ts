/// <reference lib="webworker" />
import type { FeatureCollection } from 'geojson';
import { buildTerritory, seaMask, type CityPoint } from './territory';

/** Calcule les territoires hors du fil principal : la carte reste fluide pendant le découpage. */
self.onmessage = (e: MessageEvent<CityPoint[]>) => {
  const { cells, edges } = buildTerritory(e.data);
  // Les contours des pays (déjà chargés par la carte, donc en cache) donnent le masque de la mer.
  void fetch('/geo/countries.json')
    .then((r) => r.json() as Promise<FeatureCollection>)
    .then(seaMask, () => null)
    .then((sea) => (self as unknown as Worker).postMessage({ cells, edges, sea }, [edges.buffer]));
};
