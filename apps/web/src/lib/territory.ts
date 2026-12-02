import { Delaunay } from 'd3-delaunay';
import type { Feature, FeatureCollection, Polygon } from 'geojson';

/**
 * TERRITOIRES — découpage de la carte en zones, une par ville (diagramme de Voronoï), chacune limitée à
 * TERRITORY_KM autour de sa ville pour ne pas peindre les océans. Une zone prend la couleur de la faction qui
 * tient la ville : les zones voisines de même couleur se fondent en territoire, et la limite entre deux
 * couleurs est un FRONT.
 *
 * Calcul fait en projection Mercator (celle de la carte) : les zones ont la forme qu'on voit à l'écran.
 * Fonctions pures, exécutées dans un Web Worker (≈ 34 000 villes : quelques centaines de ms).
 */

export const TERRITORY_KM = 150;
const KM_PER_DEG = 111.32;
const CIRCLE_SIDES = 20;
const MAX_LAT = 85;

const rad = (d: number) => (d * Math.PI) / 180;
export const mercY = (lat: number) =>
  (180 / Math.PI) *
  Math.log(Math.tan(Math.PI / 4 + rad(Math.max(-MAX_LAT, Math.min(MAX_LAT, lat))) / 2));
export const invMercY = (y: number) =>
  (180 / Math.PI) * (2 * Math.atan(Math.exp(rad(y))) - Math.PI / 2);
/** Rayon du territoire en unités Mercator (degrés) à cette latitude (la projection est conforme). */
const radiusAt = (lat: number) =>
  TERRITORY_KM / (KM_PER_DEG * Math.cos(rad(Math.min(MAX_LAT, Math.abs(lat)))));

type Pt = [number, number];

/** Intersection d'un polygone convexe avec un autre polygone convexe (Sutherland-Hodgman). */
function clipConvex(subject: Pt[], clip: Pt[]): Pt[] {
  let out = subject;
  for (let i = 0; i < clip.length && out.length > 0; i++) {
    const a = clip[i]!;
    const b = clip[(i + 1) % clip.length]!;
    const inside = (p: Pt) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0;
    const cross = (p: Pt, q: Pt): Pt => {
      const a1 = b[1] - a[1];
      const b1 = a[0] - b[0];
      const c1 = a1 * a[0] + b1 * a[1];
      const a2 = q[1] - p[1];
      const b2 = p[0] - q[0];
      const c2 = a2 * p[0] + b2 * p[1];
      const det = a1 * b2 - a2 * b1;
      return [(b2 * c1 - b1 * c2) / det, (a1 * c2 - a2 * c1) / det];
    };
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j]!;
      const q = input[(j + 1) % input.length]!;
      if (inside(q)) {
        if (!inside(p)) out.push(cross(p, q));
        out.push(q);
      } else if (inside(p)) out.push(cross(p, q));
    }
  }
  return out;
}

/** Polygone régulier (sens trigonométrique) approchant le cercle du territoire. */
function circle(cx: number, cy: number, r: number): Pt[] {
  return Array.from({ length: CIRCLE_SIDES }, (_, k) => {
    const t = (2 * Math.PI * k) / CIRCLE_SIDES;
    return [cx + r * Math.cos(t), cy + r * Math.sin(t)] as Pt;
  });
}

/** Partie d'un segment AB à moins de r du point P (null si aucune). */
function clipSegment(a: Pt, b: Pt, p: Pt, r: number): [Pt, Pt] | null {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const fx = a[0] - p[0];
  const fy = a[1] - p[1];
  const A = dx * dx + dy * dy;
  if (A === 0) return null;
  const B = 2 * (fx * dx + fy * dy);
  const C = fx * fx + fy * fy - r * r;
  const disc = B * B - 4 * A * C;
  if (disc <= 0) return null;
  const s = Math.sqrt(disc);
  const t0 = Math.max(0, (-B - s) / (2 * A));
  const t1 = Math.min(1, (-B + s) / (2 * A));
  if (t0 >= t1) return null;
  return [
    [a[0] + t0 * dx, a[1] + t0 * dy],
    [a[0] + t1 * dx, a[1] + t1 * dy],
  ];
}

const round = (v: number) => Math.round(v * 1e4) / 1e4;
const toLonLat = ([x, y]: Pt): Pt => [round(x), round(invMercY(y))];

export interface CityPoint {
  id: number;
  lon: number;
  lat: number;
}

export interface Territory {
  /** Une zone par ville (identifiant de feature = identifiant de la ville). */
  cells: FeatureCollection<Polygon>;
  /**
   * Limites entre zones voisines, à plat : [villeA, villeB, lonA, latA, lonB, latB, …] (6 nombres par limite).
   * Une limite devient un front quand les deux villes n'ont pas le même propriétaire.
   */
  edges: Float64Array;
}

export function buildTerritory(points: CityPoint[]): Territory {
  const xy = new Float64Array(points.length * 2);
  points.forEach((p, i) => {
    xy[2 * i] = p.lon;
    xy[2 * i + 1] = mercY(p.lat);
  });
  const delaunay = new Delaunay(xy);
  const yMax = mercY(MAX_LAT);
  const voronoi = delaunay.voronoi([-180, -yMax, 180, yMax]);

  const features: Feature<Polygon>[] = [];
  points.forEach((p, i) => {
    const cell = voronoi.cellPolygon(i) as Pt[] | null;
    if (!cell || cell.length < 4) return;
    const ring = cell.slice(0, -1); // d3 ferme l'anneau ; le découpage travaille sur un anneau ouvert
    // d3 renvoie les cellules dans le sens horaire de l'écran : on aligne le sens sur celui du cercle.
    const area = ring.reduce((s, a, k) => {
      const b = ring[(k + 1) % ring.length]!;
      return s + (a[0] * b[1] - b[0] * a[1]);
    }, 0);
    const oriented = area < 0 ? [...ring].reverse() : ring;
    const clipped = clipConvex(oriented, circle(xy[2 * i]!, xy[2 * i + 1]!, radiusAt(p.lat)));
    if (clipped.length < 3) return;
    const coords = clipped.map(toLonLat);
    coords.push(coords[0]!);
    features.push({
      type: 'Feature',
      id: p.id,
      properties: {},
      geometry: { type: 'Polygon', coordinates: [coords] },
    });
  });

  // Limites partagées : pour chaque arête de Delaunay intérieure, le segment entre les centres des cercles
  // circonscrits des deux triangles voisins, réduit à la portée des deux territoires.
  const { triangles, halfedges } = delaunay;
  const centers = voronoi.circumcenters;
  const out: number[] = [];
  for (let e = 0; e < halfedges.length; e++) {
    const twin = halfedges[e]!;
    if (twin < e) continue; // chaque arête une seule fois ; -1 = bord de l'enveloppe
    const i = triangles[e]!;
    const j = triangles[e % 3 === 2 ? e - 2 : e + 1]!;
    const t1 = Math.floor(e / 3);
    const t2 = Math.floor(twin / 3);
    const a: Pt = [centers[2 * t1]!, centers[2 * t1 + 1]!];
    const b: Pt = [centers[2 * t2]!, centers[2 * t2 + 1]!];
    const pi: Pt = [xy[2 * i]!, xy[2 * i + 1]!];
    const r = Math.min(radiusAt(points[i]!.lat), radiusAt(points[j]!.lat));
    const seg = clipSegment(a, b, pi, r);
    if (!seg) continue;
    const [p0, p1] = seg.map(toLonLat) as [Pt, Pt];
    out.push(points[i]!.id, points[j]!.id, p0[0], p0[1], p1[0], p1[1]);
  }
  return { cells: { type: 'FeatureCollection', features }, edges: Float64Array.from(out) };
}

/** Fronts : les limites entre deux villes de propriétaires différents (les zones neutres n'en forment pas). */
export function frontLines(
  edges: Float64Array,
  ownerOf: (cityId: number) => number,
  myFaction: number | null,
): FeatureCollection {
  const features: Feature[] = [];
  for (let k = 0; k < edges.length; k += 6) {
    const a = ownerOf(edges[k]!);
    const b = ownerOf(edges[k + 1]!);
    if (a === b || a === 0 || b === 0) continue;
    features.push({
      type: 'Feature',
      properties: { mine: myFaction !== null && (a === myFaction || b === myFaction) },
      geometry: {
        type: 'LineString',
        coordinates: [
          [edges[k + 2]!, edges[k + 3]!],
          [edges[k + 4]!, edges[k + 5]!],
        ],
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

/** Aire signée d'un anneau (> 0 : sens trigonométrique). */
function signedArea(ring: number[][]): number {
  let s = 0;
  for (let k = 0; k < ring.length - 1; k++)
    s += ring[k]![0]! * ring[k + 1]![1]! - ring[k + 1]![0]! * ring[k]![1]!;
  return s / 2;
}

/**
 * Masque de la mer : un rectangle couvrant le monde, percé de chaque terre émergée. Posé au-dessus des
 * territoires, il empêche les zones des villes côtières de déborder sur l'océan. Les trous doivent tourner dans
 * le sens inverse du contour extérieur pour être reconnus comme tels.
 */
export function seaMask(countries: FeatureCollection): Feature<Polygon> {
  const outer = [
    [-180, -85.06],
    [180, -85.06],
    [180, 85.06],
    [-180, 85.06],
    [-180, -85.06],
  ];
  const holes: number[][][] = [];
  for (const f of countries.features) {
    const g = f.geometry;
    const polys =
      g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    for (const poly of polys) {
      const ring = poly[0];
      if (!ring || ring.length < 4) continue;
      holes.push(signedArea(ring) > 0 ? [...ring].reverse() : ring);
    }
  }
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [outer, ...holes] },
  };
}

/**
 * Cibles du front : les villes d'autres factions dont la zone touche celle d'une ville de ma faction. Ce sont
 * exactement celles que je peux attaquer avec un ravitaillement à 100 % en avançant mon front.
 */
export function frontTargets(
  edges: Float64Array,
  ownerOf: (cityId: number) => number,
  myFaction: number,
): number[] {
  const targets = new Set<number>();
  for (let k = 0; k < edges.length; k += 6) {
    const a = edges[k]!;
    const b = edges[k + 1]!;
    const oa = ownerOf(a);
    const ob = ownerOf(b);
    if (oa === myFaction && ob !== myFaction && ob !== 0) targets.add(b);
    else if (ob === myFaction && oa !== myFaction && oa !== 0) targets.add(a);
  }
  return [...targets];
}
