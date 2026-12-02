import { FAR_KM, supplyFor, type Supply } from '@conquest/shared';
import type { CityIndex } from './geo';
import { K, type WorldStore } from './store';

/**
 * Ravitaillement d'une attaque : distance entre la ville visée et la ville la plus proche tenue par la faction.
 * Les villes voisines sont testées de la plus proche à la plus lointaine, par paquets : on s'arrête dès qu'on en
 * trouve une à la faction (en général dans le premier paquet, sur un front actif).
 */
export async function supplyOf(
  deps: { geo: CityIndex; store: WorldStore },
  input: { cityId: number; factionId: number; homeCountry: string | null },
): Promise<Supply> {
  const { geo, store } = deps;
  const city = geo.get(input.cityId);
  if (!city)
    return supplyFor({ ownedByAttacker: false, inHomeCountry: false, nearestOwnedKm: null });
  const inHomeCountry = input.homeCountry !== null && city.countryCode === input.homeCountry;
  const owner = Number((await store.redis.hget(K.owners, String(city.id))) ?? 0);
  if (owner === input.factionId || inHomeCountry) {
    return supplyFor({
      ownedByAttacker: owner === input.factionId,
      inHomeCountry,
      nearestOwnedKm: 0,
    });
  }
  const around = geo.near(city.lon, city.lat, FAR_KM, city.id);
  const fid = String(input.factionId);
  for (let i = 0; i < around.length; i += 400) {
    const part = around.slice(i, i + 400);
    const owners = await store.redis.hmget(K.owners, ...part.map((c) => String(c.id)));
    const j = owners.findIndex((o) => o === fid);
    if (j >= 0) {
      return supplyFor({
        ownedByAttacker: false,
        inHomeCountry: false,
        nearestOwnedKm: part[j]!.km,
      });
    }
  }
  return supplyFor({ ownedByAttacker: false, inHomeCountry: false, nearestOwnedKm: null });
}
