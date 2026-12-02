import { distanceKm, tileOf } from '@conquest/shared';
import type { Db } from '../db/pool';

export interface CityMeta {
  id: number;
  name: string;
  countryCode: string;
  value: number;
  lon: number;
  lat: number;
  tile: string;
}

/**
 * Index mémoire des villes (≈ 34 000 entrées, quelques Mo) : métadonnées statiques + répartition par tuile.
 * La géométrie ne change qu'à l'import GeoNames : on la charge une fois au démarrage.
 */
export class CityIndex {
  private readonly byId = new Map<number, CityMeta>();
  private readonly byTile = new Map<string, number[]>();
  private readonly byCountry = new Map<string, number[]>();
  /** Grille fine (cases de 1°) pour les recherches de voisinage (ravitaillement). */
  private readonly byCell = new Map<string, number[]>();

  static async load(db: Db): Promise<CityIndex> {
    const idx = new CityIndex();
    const { rows } = await db.query<{
      geonames_id: number;
      name: string;
      country_code: string;
      value: number;
      lon: number;
      lat: number;
    }>(
      `SELECT geonames_id, name, country_code, value, ST_X(geom) AS lon, ST_Y(geom) AS lat FROM cities`,
    );
    for (const r of rows) idx.add(r.geonames_id, r.name, r.country_code, r.value, r.lon, r.lat);
    return idx;
  }

  add(
    id: number,
    name: string,
    countryCode: string,
    value: number,
    lon: number,
    lat: number,
  ): void {
    const tile = tileOf(lon, lat);
    this.byId.set(id, { id, name, countryCode: countryCode.trim(), value, lon, lat, tile });
    const list = this.byTile.get(tile);
    if (list) list.push(id);
    else this.byTile.set(tile, [id]);
    const cell = cellKey(Math.floor(lon), Math.floor(lat));
    const inCell = this.byCell.get(cell);
    if (inCell) inCell.push(id);
    else this.byCell.set(cell, [id]);
    const cc = countryCode.trim();
    const inCountry = this.byCountry.get(cc);
    if (inCountry) inCountry.push(id);
    else this.byCountry.set(cc, [id]);
  }

  get(id: number): CityMeta | undefined {
    return this.byId.get(id);
  }

  idsInTile(tile: string): readonly number[] {
    return this.byTile.get(tile) ?? [];
  }

  idsInCountry(countryCode: string): readonly number[] {
    return this.byCountry.get(countryCode) ?? [];
  }

  /** Codes pays, du plus au moins riche en villes. */
  countriesByCityCount(): string[] {
    return [...this.byCountry.entries()]
      .sort((a, b) => b[1].length - a[1].length)
      .map(([cc]) => cc);
  }

  /**
   * Villes à moins de `radiusKm` du point, triées de la plus proche à la plus lointaine (la ville elle-même exclue
   * si `excludeId`). Parcourt seulement les cases de 1° qui peuvent contenir des villes assez proches.
   */
  near(
    lon: number,
    lat: number,
    radiusKm: number,
    excludeId?: number,
  ): { id: number; km: number }[] {
    const dLat = Math.ceil(radiusKm / 111) + 1;
    // Une case de longitude rétrécit vers les pôles : on élargit (sans dépasser le tour du monde).
    const cos = Math.max(0.05, Math.cos((Math.min(89, Math.abs(lat) + dLat) * Math.PI) / 180));
    const dLon = Math.min(180, Math.ceil(radiusKm / (111 * cos)) + 1);
    const x0 = Math.floor(lon);
    const y0 = Math.floor(lat);
    const out: { id: number; km: number }[] = [];
    const seen = new Set<string>();
    for (let dy = -dLat; dy <= dLat; dy++) {
      const y = y0 + dy;
      if (y < -90 || y > 89) continue;
      for (let dx = -dLon; dx <= dLon; dx++) {
        const x = ((((x0 + dx + 180) % 360) + 360) % 360) - 180; // antiméridien
        const key = cellKey(x, y);
        if (seen.has(key)) continue;
        seen.add(key);
        for (const id of this.byCell.get(key) ?? []) {
          if (id === excludeId) continue;
          const c = this.byId.get(id)!;
          const km = distanceKm(lon, lat, c.lon, c.lat);
          if (km <= radiusKm) out.push({ id, km });
        }
      }
    }
    return out.sort((a, b) => a.km - b.km);
  }

  get size(): number {
    return this.byId.size;
  }
}

const cellKey = (x: number, y: number) => `${x}:${y}`;
