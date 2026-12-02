import { describe, expect, it } from 'vitest';
import {
  TERRITORY_KM,
  buildTerritory,
  frontLines,
  frontTargets,
  invMercY,
  mercY,
  seaMask,
} from './territory';

const km = (lon1: number, lat1: number, lon2: number, lat2: number) => {
  const r = (d: number) => (d * Math.PI) / 180;
  const a =
    Math.sin(r(lat2 - lat1) / 2) ** 2 +
    Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lon2 - lon1) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
};

// Quelques villes réelles : Paris, Lyon, Marseille, Bordeaux, Barcelone, Madrid, Berlin (loin).
const CITIES = [
  { id: 1, lon: 2.35, lat: 48.86 },
  { id: 2, lon: 4.84, lat: 45.76 },
  { id: 3, lon: 5.37, lat: 43.3 },
  { id: 4, lon: -0.58, lat: 44.84 },
  { id: 5, lon: 2.17, lat: 41.39 },
  { id: 6, lon: -3.7, lat: 40.42 },
  { id: 7, lon: 13.4, lat: 52.52 },
  { id: 8, lon: 0.62, lat: 41.62 }, // Lleida, à 130 km de Barcelone
];

describe('territoires', () => {
  const t = buildTerritory(CITIES);

  it('projette et dé-projette sans perte (Mercator)', () => {
    for (const lat of [-70, -12.5, 0, 45, 84]) expect(invMercY(mercY(lat))).toBeCloseTo(lat, 9);
  });

  it('donne une zone à chaque ville, contenant la ville et limitée à sa portée', () => {
    expect(t.cells.features).toHaveLength(CITIES.length);
    for (const f of t.cells.features) {
      const city = CITIES.find((c) => c.id === f.id)!;
      const ring = f.geometry.coordinates[0]!;
      expect(ring[0]).toEqual(ring.at(-1)); // anneau fermé
      for (const [lon, lat] of ring)
        expect(km(city.lon, city.lat, lon!, lat!)).toBeLessThan(TERRITORY_KM * 1.02);
      // La ville est à l'intérieur de sa zone (test du rayon : nombre de croisements impair).
      let inside = false;
      for (let i = 0, j = ring.length - 2; i < ring.length - 1; j = i++) {
        const [xi, yi] = ring[i]!;
        const [xj, yj] = ring[j]!;
        if (
          yi! > city.lat !== yj! > city.lat &&
          city.lon < ((xj! - xi!) * (city.lat - yi!)) / (yj! - yi!) + xi!
        )
          inside = !inside;
      }
      expect(inside).toBe(true);
    }
  });

  it('relie les villes voisines par une limite, jamais deux villes trop éloignées', () => {
    const pairs = new Set<string>();
    for (let k = 0; k < t.edges.length; k += 6) {
      const [a, b] = [t.edges[k]!, t.edges[k + 1]!].sort();
      pairs.add(`${a}-${b}`);
    }
    expect(pairs.has('1-2') || pairs.has('2-3')).toBe(true); // Paris, Lyon, Marseille : voisines
    expect(pairs.has('1-7')).toBe(false); // Paris – Berlin : 880 km, aucune limite commune
  });

  it('trace les fronts entre factions différentes, et met en avant ceux du joueur', () => {
    const owner = new Map([
      [1, 10],
      [2, 10],
      [3, 10],
      [4, 10], // France
      [5, 10], // Barcelone prise par la France
      [6, 20], // Madrid : Espagne (trop loin de tout pour toucher une zone française)
      [8, 20], // Lleida : Espagne, voisine de Barcelone
      [7, 30],
    ]);
    const lines = frontLines(t.edges, (id) => owner.get(id) ?? 0, 10);
    expect(lines.features.length).toBeGreaterThan(0);
    expect(lines.features.every((f) => (f.properties as { mine: boolean }).mine)).toBe(true);
    // Cibles : la ville espagnole qui touche le territoire français (Lleida), pas Madrid (trop loin).
    expect(frontTargets(t.edges, (id) => owner.get(id) ?? 0, 10)).toEqual([8]);
    // Tout le monde dans la même faction : aucun front.
    expect(frontLines(t.edges, () => 10, 10).features).toHaveLength(0);
    // Une ville neutre ne forme pas de front.
    expect(frontLines(t.edges, (id) => (id === 8 ? 0 : 10), 10).features).toHaveLength(0);
  });

  it('perce la mer de trous dans le sens opposé au contour (sinon MapLibre ne les reconnaît pas)', () => {
    const square = (x: number, cw: boolean) => {
      const r = [
        [x, 0],
        [x + 1, 0],
        [x + 1, 1],
        [x, 1],
        [x, 0],
      ];
      return cw ? r.reverse() : r;
    };
    const mask = seaMask({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Polygon', coordinates: [square(0, false)] },
        },
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'MultiPolygon', coordinates: [[square(5, true)]] },
        },
      ],
    });
    const area = (ring: number[][]) =>
      ring
        .slice(0, -1)
        .reduce((s, a, i) => s + a[0]! * ring[i + 1]![1]! - ring[i + 1]![0]! * a[1]!, 0);
    const [outer, ...holes] = mask.geometry.coordinates;
    expect(holes).toHaveLength(2);
    for (const h of holes) expect(Math.sign(area(h))).toBe(-Math.sign(area(outer!)));
  });
});
