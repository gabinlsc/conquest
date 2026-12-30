import type { DataDrivenPropertyValueSpecification, StyleSpecification } from 'maplibre-gl';
import { RARITIES, type Rarity } from '@conquest/shared';

/** Couleur d'une ville sans propriétaire connu. */
export const NEUTRAL_COLOR = '#cdbf9a';

/** Encres de la carte de campagne : mer, papier des terres, trait des côtes, texte. */
export const SEA = '#7fb0bd';
export const PAPER = '#f3e8cc';
export const COAST = '#5d4a33';
export const INK = '#16213f';

/**
 * Fond de carte 100 % local (frontières Natural Earth + polices statiques) : aucune dépendance à un service
 * de tuiles. Habillage : une carte de campagne en papier.
 */
export const baseStyle: StyleSpecification = {
  version: 8,
  glyphs: '/fonts/{fontstack}/{range}.pbf',
  sources: {
    countries: { type: 'geojson', data: '/geo/countries.json' },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': SEA } },
    { id: 'land', type: 'fill', source: 'countries', paint: { 'fill-color': PAPER } },
    {
      id: 'borders',
      type: 'line',
      source: 'countries',
      paint: {
        'line-color': COAST,
        'line-opacity': 0.6,
        'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.5, 8, 1.4],
      },
    },
  ],
};

/** Rayon de base (px) par rareté, à zoom faible puis à zoom élevé. */
const RADIUS: Record<Rarity, [number, number]> = {
  common: [1.8, 7],
  rare: [2.6, 9],
  epic: [3.6, 12],
  legendary: [4.8, 15],
};

/** Expression de rayon : interpolation par zoom dont chaque borne dépend de la rareté. */
export function radiusExpression(): DataDrivenPropertyValueSpecification<number> {
  const at = (i: 0 | 1) =>
    [
      'match',
      ['get', 'rarity'],
      ...RARITIES.flatMap((r) => [r, RADIUS[r][i]]),
      RADIUS.common[i],
    ] as const;
  return ['interpolate', ['linear'], ['zoom'], 2, at(0), 12, at(1)] as never;
}
