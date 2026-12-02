'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import * as maplibregl from 'maplibre-gl';
import type { Feature, FeatureCollection, Point } from 'geojson';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, Trophy } from 'lucide-react';
import {
  tilesForBounds,
  type City,
  type CityAlert,
  type Faction,
  type GameEvent,
  type SeasonInfo,
  type Supply,
  type CityDelta,
  type CityFeatureProps,
} from '@conquest/shared';
import {
  fetchCitiesGeoJson,
  fetchCity,
  fetchSeason,
  fetchSupply,
  fetchWorldOwners,
} from '@/lib/api';
import { frontLines, frontTargets } from '@/lib/territory';
import { TargetsPanel, type Target } from './TargetsPanel';
import { useProgress } from '@/lib/progress';
import { openPanel, togglePanel, usePanel } from '@/lib/panels';
import { createRealtime, type ConnectionStatus, type RealtimeSocket } from '@/lib/realtime';
import { NEUTRAL_COLOR, baseStyle, radiusExpression } from '@/lib/mapStyle';
import { CityPanel } from './CityPanel';
import { LeaderboardPanel, countdown } from './LeaderboardPanel';
import { LiveFeed } from './LiveFeed';
import { SoundToggle } from './SoundToggle';
import { Toasts } from './Toasts';
import { sfx, unlockAudio } from '@/lib/sound';
import { SearchBox } from './SearchBox';
import { AccountMenu } from './AccountMenu';
import { ProgressHud } from './ProgressHud';
import { AttackOverlay } from './AttackOverlay';
import { useAuth } from './AuthProvider';
import { OnboardingModal } from './OnboardingModal';

// Worker servi depuis /public (copié par scripts/copy-maplibre-worker.mjs).
maplibregl.setWorkerUrl('/maplibre/maplibre-gl-worker.mjs');

const SRC = 'cities';

/** Population minimale d'une ville affichée selon le zoom : les grandes d'abord, toutes à partir du zoom 7. */
const POP_STEPS: [zoom: number, minPop: number][] = [
  [1.5, 3_000_000],
  [3, 1_000_000],
  [4.5, 250_000],
  [6, 60_000],
  [7, 0],
];
export function minPopAt(zoom: number): number {
  let min = POP_STEPS[0]![1];
  for (const [z, pop] of POP_STEPS) if (zoom >= z) min = pop;
  return min;
}
const POINT_OPACITY = [
  'interpolate',
  ['linear'],
  ['zoom'],
  ...POP_STEPS.flatMap(([z, pop]) => [z, ['case', ['>=', ['get', 'pop'], pop], 1, 0]]),
] as unknown as maplibregl.ExpressionSpecification;

type Status = 'loading' | 'ready' | 'error';

export default function WorldMap() {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const factionsRef = useRef<Map<number, Faction>>(new Map());
  const selectedRef = useRef<number | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [counts, setCounts] = useState<{ cities: number } | null>(null);
  const [events, setEvents] = useState<GameEvent[]>([]);
  const [online, setOnline] = useState(0);
  const [conn, setConn] = useState<ConnectionStatus>('connecting');
  const [now, setNow] = useState(() => Date.now());
  // Dernière version connue de chaque ville : les messages plus anciens (instantané tardif, delta en retard) sont ignorés.
  const knownRef = useRef<Map<number, { owner: number; ver: number }>>(new Map());
  /** Recalcule les fronts (après un changement de propriétaire ou de faction du joueur). */
  const frontsRef = useRef<(() => void) | null>(null);
  /** Limites entre zones (territoires) et métadonnées des villes : servent aux « Cibles » du front. */
  const edgesRef = useRef<Float64Array | null>(null);
  const cityMetaRef = useRef<Map<number, CityFeatureProps>>(new Map());
  /** Incrémenté à chaque recalcul des fronts : la liste des cibles se met à jour si elle est ouverte. */
  const [frontTick, setFrontTick] = useState(0);
  const [selected, setSelected] = useState<City | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { me, status: authStatus } = useAuth();
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [forceOnboarding, setForceOnboarding] = useState(false);
  const [attacking, setAttacking] = useState<City | null>(null);
  const panel = usePanel();
  const showBoard = panel === 'board';
  const [season, setSeason] = useState<SeasonInfo | null>(null);
  const [alerts, setAlerts] = useState<CityAlert[]>([]);
  const rtRef = useRef<RealtimeSocket | null>(null);
  const myFactionRef = useRef<number | null>(null);
  const lastUserRef = useRef<string | null | undefined>(undefined);
  const [seasonBanner, setSeasonBanner] = useState<string | null>(null);

  const select = useCallback(async (id: number, fly = false) => {
    const map = mapRef.current;
    if (!map) return;
    openPanel(null); // la fiche de ville prend la place des autres fenêtres
    const prev = selectedRef.current;
    if (prev !== null) map.setFeatureState({ source: SRC, id: prev }, { selected: false });
    selectedRef.current = id;
    map.setFeatureState({ source: SRC, id }, { selected: true });
    try {
      const city = await fetchCity(id);
      if (selectedRef.current !== id) return; // l'utilisateur a cliqué ailleurs entre-temps
      setSelected(city);
      if (fly)
        map.flyTo({ center: [city.lon, city.lat], zoom: Math.max(map.getZoom(), 7), speed: 1.4 });
    } catch {
      setSelected(null);
    }
  }, []);

  /** Recharge le détail de la ville ouverte (influence à jour) sans toucher à la sélection. */
  const refreshSelected = useCallback((id: number) => {
    fetchCity(id).then(
      (city) => {
        if (selectedRef.current === id) setSelected(city);
      },
      () => undefined,
    );
  }, []);

  const clearSelection = useCallback(() => {
    const map = mapRef.current;
    if (map && selectedRef.current !== null) {
      map.setFeatureState({ source: SRC, id: selectedRef.current }, { selected: false });
    }
    selectedRef.current = null;
    setSelected(null);
  }, []);

  // Ouvrir une fenêtre (classements, progression, compte) ferme la fiche de ville, et inversement.
  useEffect(() => {
    if (panel !== null) clearSelection();
  }, [panel, clearSelection]);

  // Échap ferme ce qui est ouvert (fenêtre, puis fiche de ville), sauf pendant une partie.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || attacking) return;
      if (panel !== null) openPanel(null);
      else clearSelection();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [panel, attacking, clearSelection]);

  useEffect(() => {
    if (!container.current) return;
    const abort = new AbortController();
    setStatus('loading');
    setError(null);

    const map = new maplibregl.Map({
      container: container.current,
      style: baseStyle,
      center: [10, 30],
      zoom: 1.8,
      minZoom: 1,
      maxZoom: 14,
      attributionControl: {
        customAttribution:
          'Villes © <a href="https://www.geonames.org">GeoNames</a> (CC BY 4.0) · Frontières © Natural Earth',
      },
    });
    mapRef.current = map;

    // ---- Temps réel : abonnements par tuile (zone visible) + flux d'événements ----
    const rt: RealtimeSocket = createRealtime();
    rtRef.current = rt;

    // ---- Vagues de capture : anneaux concentriques animés autour de la ville (source GeoJSON dédiée,
    // une seule mise à jour de données par image ; aucun élément DOM). Désactivées si « moins d'animations ». ----
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    interface Wave {
      lon: number;
      lat: number;
      color: string;
      t0: number;
      max: number;
    }
    const waves: Wave[] = [];
    let waveRaf = 0;
    const WAVE_MS = 1_500;
    const stepWaves = (now: number) => {
      const alive = waves.filter((w) => now - w.t0 < WAVE_MS);
      waves.length = 0;
      waves.push(...alive);
      const src = map.getSource<maplibregl.GeoJSONSource>('waves');
      void src?.setData({
        type: 'FeatureCollection',
        features: alive
          .filter((w) => now >= w.t0)
          .map((w) => {
            const p = (now - w.t0) / WAVE_MS;
            const ease = 1 - (1 - p) ** 3;
            return {
              type: 'Feature' as const,
              properties: { r: 6 + ease * w.max, o: 1 - p, w: 6 * (1 - p) + 1, c: w.color },
              geometry: { type: 'Point' as const, coordinates: [w.lon, w.lat] },
            };
          }),
      });
      waveRaf = alive.length > 0 ? requestAnimationFrame(stepWaves) : 0;
    };
    const spawnWave = (lon: number, lat: number, color: string, big: boolean) => {
      if (reduceMotion || !map.getBounds().contains([lon, lat])) return;
      const t = performance.now();
      const rings = big ? 3 : 1;
      for (let i = 0; i < rings; i++)
        waves.push({ lon, lat, color, t0: t + i * 220, max: big ? 150 : 60 });
      if (!waveRaf) waveRaf = requestAnimationFrame(stepWaves);
    };
    let sourceReady = false;
    let tilesKey = '';

    // ---- Territoires et fronts ----
    // Une zone par ville (calculée dans un worker), colorée par la faction qui la tient ; les limites entre deux
    // factions forment les fronts, et ceux de la faction du joueur sont mis en évidence.
    let territoryReady = false;
    let edges: Float64Array | null = null;
    let frontTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleFronts = () => {
      if (!edges) return;
      clearTimeout(frontTimer);
      frontTimer = setTimeout(() => {
        const src = map.getSource<maplibregl.GeoJSONSource>('fronts');
        if (!src || !edges) return;
        void src.setData(
          frontLines(edges, (id) => knownRef.current.get(id)?.owner ?? 0, myFactionRef.current),
        );
        setFrontTick((t) => t + 1);
      }, 300);
    };
    frontsRef.current = scheduleFronts;

    const paint = (id: number, owner: number) => {
      const color = owner ? factionsRef.current.get(owner)?.color : undefined;
      // `null` : aucune couleur -> retombe sur la couleur neutre de l'expression coalesce.
      map.setFeatureState({ source: SRC, id }, { color: color ?? null });
      if (territoryReady)
        map.setFeatureState({ source: 'territory', id }, { color: color ?? null });
      scheduleFronts();
    };

    let worker: Worker | null = null;
    const startTerritory = (geojson: FeatureCollection<Point>) => {
      worker = new Worker(new URL('../lib/territory.worker.ts', import.meta.url));
      worker.onmessage = (
        e: MessageEvent<{ cells: FeatureCollection; edges: Float64Array; sea: Feature | null }>,
      ) => {
        worker?.terminate();
        worker = null;
        if (!mapRef.current) return;
        edges = e.data.edges;
        edgesRef.current = edges;
        map.addSource('territory', { type: 'geojson', data: e.data.cells });
        map.addLayer(
          {
            id: 'territory-fill',
            type: 'fill',
            source: 'territory',
            paint: {
              'fill-color': ['coalesce', ['feature-state', 'color'], 'rgba(0,0,0,0)'],
              'fill-antialias': false, // pas de liseré entre deux zones d'un même territoire
              'fill-opacity': ['interpolate', ['linear'], ['zoom'], 1, 0.6, 5, 0.42, 9, 0.25],
            },
          },
          'city-points',
        );
        map.addSource('fronts', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        map.addLayer(
          {
            id: 'fronts',
            type: 'line',
            source: 'fronts',
            layout: { 'line-cap': 'round' },
            paint: {
              'line-color': '#111111',
              'line-opacity': 0.55,
              'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.4, 5, 1, 9, 1.8],
            },
          },
          'city-points',
        );
        // Mon front : là où ma faction touche une autre faction (les villes à attaquer en priorité).
        map.addLayer(
          {
            id: 'my-front',
            type: 'line',
            source: 'fronts',
            filter: ['==', ['get', 'mine'], true],
            layout: { 'line-cap': 'round' },
            paint: {
              'line-color': '#ff5a36',
              'line-width': ['interpolate', ['linear'], ['zoom'], 1, 1.5, 5, 3, 9, 4.5],
              'line-opacity': 0.9,
            },
          },
          'city-points',
        );
        // La mer recouvre les zones côtières qui débordent sur l'océan ; les côtes sont redessinées par-dessus.
        if (e.data.sea) {
          // Pas de simplification : à petite échelle, elle rendrait les trous (les terres) invalides.
          map.addSource('sea-mask', { type: 'geojson', data: e.data.sea, tolerance: 0 });
          map.addLayer(
            {
              id: 'sea-mask',
              type: 'fill',
              source: 'sea-mask',
              paint: { 'fill-color': '#b9e1ff' },
            },
            'city-points',
          );
          map.addLayer(
            {
              id: 'coasts',
              type: 'line',
              source: 'countries',
              paint: {
                'line-color': '#111111',
                'line-opacity': 0.85,
                'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.6, 8, 1.8],
              },
            },
            'city-points',
          );
        }
        territoryReady = true;
        for (const [id, { owner }] of knownRef.current) {
          const color = owner ? factionsRef.current.get(owner)?.color : undefined;
          map.setFeatureState({ source: 'territory', id }, { color: color ?? null });
        }
        scheduleFronts();
      };
      worker.postMessage(
        geojson.features.map((f) => ({
          id: f.id as number,
          lon: f.geometry.coordinates[0]!,
          lat: f.geometry.coordinates[1]!,
        })),
      );
    };

    // Propriétaires de toutes les villes : au chargement, puis toutes les 20 s tant que la carte est dézoomée
    // (de près, les mises à jour arrivent en temps réel par tuile).
    const loadOwners = () =>
      fetchWorldOwners(abort.signal).then(
        (w) => {
          for (const f of w.factions) factionsRef.current.set(f.id, f);
          for (let i = 0; i < w.cities.length; i += 3) {
            const rel = w.cities[i + 2]!;
            applyEntry(w.cities[i]!, w.cities[i + 1]!, rel < 0 ? 0 : w.verBase + rel);
          }
        },
        () => undefined,
      );
    const ownersTimer = setInterval(() => {
      if (sourceReady && map.getZoom() < 5.5 && !document.hidden) void loadOwners();
    }, 20_000);
    const applyEntry = (id: number, owner: number, ver: number) => {
      const known = knownRef.current.get(id);
      // Un instantané de secours (ver 0, venu de Postgres) ne remplace jamais une version réelle.
      const fresher = !known || ver > known.ver || (ver === 0 && known.ver === 0);
      if (!fresher) return;
      knownRef.current.set(id, { owner, ver });
      paint(id, owner);
    };
    const syncTiles = (force = false) => {
      if (!sourceReady) return;
      let tiles: string[] = [];
      // Zoom monde : les couleurs viennent de /world/owners (rafraîchi toutes les 20 s), pas des tuiles.
      if (map.getZoom() >= 5.5) {
        const b = map.getBounds();
        tiles = tilesForBounds(b.getWest(), b.getSouth(), b.getEast(), b.getNorth());
      }
      const key = tiles.join(',');
      if (!force && key === tilesKey) return;
      tilesKey = key;
      rt.emit('sub', tiles);
    };

    rt.on('connect', () => {
      setConn('online');
      syncTiles(true); // le serveur a perdu nos abonnements pendant la coupure : on les redemande
    });
    rt.on('disconnect', () => setConn('offline'));
    rt.on('connect_error', () => setConn('offline'));
    rt.on('tiles', (snap) => {
      for (const f of snap.factions) factionsRef.current.set(f.id, f);
      for (const [id, owner, ver] of snap.cities) applyEntry(id, owner, ver);
    });
    rt.on('deltas', (list) => {
      for (const d of list) applyDelta(d);
    });
    const applyDelta = (d: CityDelta) => {
      if (d.faction) factionsRef.current.set(d.faction.id, d.faction);
      const previous = knownRef.current.get(d.id);
      applyEntry(d.id, d.owner, d.ver);
      if (previous && d.ver > previous.ver) {
        const changedHands = previous.owner !== d.owner;
        const color = (changedHands && d.faction?.color) || '#111111';
        spawnWave(d.lon, d.lat, color, changedHands);
        if (changedHands && map.getBounds().contains([d.lon, d.lat])) {
          // Ma faction vient de prendre une ville visible : petite fanfare ; sinon un bruit de vague discret.
          if (d.owner === myFactionRef.current) sfx.capture();
          else sfx.wave();
        }
      }
      if (selectedRef.current === d.id) refreshSelected(d.id);
    };
    rt.on('alert', (a) => {
      setAlerts((prev) => [a, ...prev.filter((x) => x.id !== a.id)].slice(0, 5));
      sfx.alert();
      // Onglet en arrière-plan : notification native du navigateur (si le joueur l'a autorisée).
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
        new Notification(
          a.captured ? `${a.cityName} est tombée !` : `${a.cityName} est attaquée !`,
          {
            body: `${a.by.name}${a.captured ? ' a capturé la ville.' : ` attaque (+${a.gain}).`}`,
            tag: `conquest-${a.cityId}`,
          },
        );
      }
    });
    rt.on('events', (list) =>
      setEvents((prev) => {
        const ids = new Set(list.map((x) => x.id));
        return [...[...list].reverse(), ...prev.filter((x) => !ids.has(x.id))].slice(0, 20);
      }),
    );
    rt.on('feed:init', (list) => setEvents(list));
    rt.on('presence', (p) => setOnline(p.online));
    rt.on('season', ({ season: next, reset }) => {
      setSeason(next);
      if (!reset) return;
      // Nouvelle saison : la carte entière a été remise à zéro côté serveur. On efface tout ce qu'on savait,
      // on se désabonne puis on se réabonne (le serveur renvoie alors des instantanés tout neufs).
      knownRef.current.clear();
      map.removeFeatureState({ source: SRC });
      setEvents([]);
      setSeasonBanner(`${next.name} commence ! La carte repart de zéro.`);
      setTimeout(() => setSeasonBanner(null), 8_000);
      rt.emit('sub', []);
      syncTiles(true);
      if (selectedRef.current !== null) refreshSelected(selectedRef.current);
    });

    fetchSeason().then(setSeason, () => undefined);

    let moveTimer: ReturnType<typeof setTimeout> | undefined;
    map.on('moveend', () => {
      clearTimeout(moveTimer);
      moveTimer = setTimeout(() => syncTiles(), 150);
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');

    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12 });

    map.on('load', () => {
      fetchCitiesGeoJson(abort.signal)
        .then((geojson) => {
          // Pas de regroupement : à l'échelle du monde, ce sont les territoires qui parlent ; les villes
          // apparaissent de la plus peuplée à la plus petite à mesure qu'on zoome (POINT_OPACITY).
          map.addSource(SRC, { type: 'geojson', data: geojson });
          for (const f of geojson.features)
            cityMetaRef.current.set(f.id as number, f.properties as CityFeatureProps);

          map.addLayer({
            id: 'city-points',
            type: 'circle',
            source: SRC,
            paint: {
              'circle-opacity': POINT_OPACITY,
              'circle-stroke-opacity': POINT_OPACITY,
              // Couleur data-driven : lue dans le feature-state (poussé depuis /world/state, puis par les deltas temps réel).
              'circle-color': ['coalesce', ['feature-state', 'color'], NEUTRAL_COLOR],
              'circle-radius': radiusExpression(),
              'circle-stroke-color': '#111111',
              'circle-stroke-width': [
                'case',
                ['boolean', ['feature-state', 'selected'], false],
                3.5,
                1.4,
              ],
            },
          });
          map.addLayer({
            id: 'city-labels',
            type: 'symbol',
            source: SRC,
            minzoom: 4.5,
            layout: {
              'text-field': ['get', 'label'],
              'text-font': ['Open Sans Regular'],
              'text-size': ['interpolate', ['linear'], ['zoom'], 4, 10, 10, 13],
              'text-offset': [0, 1],
              'text-anchor': 'top',
              // Les plus grosses villes gagnent les collisions de labels.
              'symbol-sort-key': ['-', 0, ['get', 'pop']],
              'text-optional': true,
            },
            paint: {
              'text-color': '#111111',
              'text-halo-color': '#fffdf0',
              'text-halo-width': 1.6,
            },
          });

          map.addSource('waves', {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
          });
          map.addLayer({
            id: 'wave-fill',
            type: 'circle',
            source: 'waves',
            paint: {
              'circle-radius': ['get', 'r'],
              'circle-color': ['get', 'c'],
              'circle-opacity': ['*', ['get', 'o'], 0.22],
              'circle-pitch-alignment': 'map',
            },
          });
          map.addLayer({
            id: 'wave-ring',
            type: 'circle',
            source: 'waves',
            paint: {
              'circle-radius': ['get', 'r'],
              'circle-color': '#000000',
              'circle-opacity': 0,
              'circle-stroke-color': ['get', 'c'],
              'circle-stroke-width': ['get', 'w'],
              'circle-stroke-opacity': ['get', 'o'],
              'circle-pitch-alignment': 'map',
            },
          });

          setCounts({ cities: geojson.features.length });
          setStatus('ready');
          sourceReady = true;
          syncTiles(true);
          void loadOwners();
          startTerritory(geojson);
        })
        .catch((err: unknown) => {
          if (abort.signal.aborted) return;
          setError(err instanceof Error ? err.message : 'chargement impossible');
          setStatus('error');
        });
    });

    // Une ville n'est cliquable que si elle est affichée (les petites villes apparaissent en zoomant).
    const shown = (f: maplibregl.MapGeoJSONFeature | undefined) =>
      !!f && Number(f.properties['pop']) >= minPopAt(map.getZoom());
    map.on('click', (e) => {
      const city = map
        .queryRenderedFeatures(e.point, { layers: ['city-points'] })
        .find((f) => shown(f));
      if (typeof city?.id === 'number') return void select(city.id);
      // Sinon : la zone cliquée (son territoire) désigne sa ville ; en pleine mer, on désélectionne.
      const zone = map.getLayer('territory-fill')
        ? map.queryRenderedFeatures(e.point, { layers: ['territory-fill'] })[0]
        : undefined;
      if (typeof zone?.id === 'number') void select(zone.id);
      else clearSelection();
    });
    map.on('mousemove', (e) => {
      const over = map.getLayer('territory-fill')
        ? map.queryRenderedFeatures(e.point, { layers: ['territory-fill'] }).length > 0
        : false;
      map.getCanvas().style.cursor = over ? 'pointer' : '';
    });
    map.on('mouseleave', 'city-points', () => popup.remove());
    map.on('mousemove', 'city-points', (e) => {
      const f = e.features?.find((x) => shown(x));
      if (!f || f.geometry.type !== 'Point') return void popup.remove();
      popup
        .setLngLat(f.geometry.coordinates as [number, number])
        .setText(
          `${String(f.properties['label'])} · ${Number(f.properties['pop']).toLocaleString('fr-FR')} hab.`,
        )
        .addTo(map);
    });

    return () => {
      abort.abort();
      clearInterval(ownersTimer);
      clearTimeout(frontTimer);
      worker?.terminate();
      frontsRef.current = null;
      cancelAnimationFrame(waveRaf);
      rtRef.current = null;
      clearTimeout(moveTimer);
      rt.close();
      knownRef.current.clear();
      popup.remove();
      map.remove();
      mapRef.current = null;
      selectedRef.current = null;
    };
  }, [select, clearSelection, refreshSelected, attempt]);

  // Débloque l'audio au premier geste (les navigateurs interdisent le son avant toute interaction).
  useEffect(() => {
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    return () => window.removeEventListener('pointerdown', unlockAudio);
  }, []);

  // La connexion temps réel porte le cookie de session : quand le joueur change (invité créé, connexion, déconnexion),
  // on se reconnecte pour qu'elle soit authentifiée (nécessaire aux alertes) ; quand seule sa faction change
  // (clan rejoint/quitté, nouveau pays), un simple « faction:refresh » suffit.
  const userId = me?.user?.id ?? null;
  const factionId = me?.faction?.id ?? null;
  useEffect(() => {
    myFactionRef.current = factionId;
    frontsRef.current?.(); // « mon front » suit la faction du joueur
    if (authStatus !== 'ready') return;
    const rt = rtRef.current;
    if (lastUserRef.current === undefined) {
      lastUserRef.current = userId;
      return;
    }
    if (lastUserRef.current !== userId) {
      lastUserRef.current = userId;
      rt?.disconnect().connect();
    } else {
      rt?.emit('faction:refresh');
    }
  }, [authStatus, userId, factionId]);

  // Rafraîchit les « il y a X s » du flux.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  const owner = selected?.ownerFaction ?? undefined;

  // Ravitaillement de la ville sélectionnée (joueur avec faction) : rechargé quand la sélection ou sa faction change,
  // et quand le propriétaire de la ville change (une prise peut rapprocher ou éloigner le front).
  const progress = useProgress();
  const [supply, setSupply] = useState<Supply | null>(null);
  const selectedId = selected?.id ?? null;
  const selectedOwner = selected?.ownerFactionId ?? null;
  const myFaction = me?.faction?.id ?? null;
  useEffect(() => {
    setSupply(null);
    if (selectedId === null || myFaction === null) return;
    const ctrl = new AbortController();
    fetchSupply(selectedId, ctrl.signal).then(setSupply, () => undefined);
    return () => ctrl.abort();
  }, [selectedId, selectedOwner, myFaction]);

  // Cibles du front (calculées seulement quand la fenêtre est ouverte, et à chaque changement de front).
  const showTargets = panel === 'targets';
  const targets = useMemo((): { list: Target[]; mine: number } | null => {
    const edges = edgesRef.current;
    if (!showTargets || !edges || myFaction === null) return null;
    const ownerOf = (id: number) => knownRef.current.get(id)?.owner ?? 0;
    let mine = 0;
    for (const { owner } of knownRef.current.values()) if (owner === myFaction) mine++;
    const list = frontTargets(edges, ownerOf, myFaction)
      .map((id): Target | null => {
        const meta = cityMetaRef.current.get(id);
        const owner = factionsRef.current.get(ownerOf(id));
        if (!meta || !owner) return null;
        return {
          id,
          name: meta.label,
          pop: meta.pop,
          value: meta.value,
          rarity: meta.rarity,
          ownerName: owner.name,
          ownerColor: owner.color,
        };
      })
      .filter((t): t is Target => t !== null)
      .sort((a, b) => b.value - a.value || b.pop - a.pop)
      .slice(0, 30);
    return { list, mine };
    // frontTick : recalcul quand le front bouge (les données vivent dans des refs).
  }, [showTargets, myFaction, frontTick]);

  // Règles d'affichage du bouton ; le serveur re-vérifie TOUT (faction, cooldown, saison).
  const myFactionId = me?.faction?.id ?? null;
  const attackAction: React.ComponentProps<typeof CityPanel>['action'] = !selected
    ? { label: 'Attaquer', enabled: false, onClick: () => undefined, kind: 'other' }
    : !me?.user
      ? {
          label: 'Joue pour attaquer',
          enabled: true,
          onClick: () => setForceOnboarding(true),
          kind: 'other',
        }
      : myFactionId === null
        ? {
            label: 'Rejoins une faction pour attaquer',
            enabled: false,
            onClick: () => undefined,
            kind: 'other',
          }
        : selected.ownerFactionId === myFactionId
          ? {
              label: 'Défendre',
              enabled: true,
              onClick: () => setAttacking(selected),
              kind: 'defend',
            }
          : {
              label: 'Attaquer',
              enabled: true,
              onClick: () => setAttacking(selected),
              kind: 'attack',
            };

  return (
    <div className="relative h-full w-full">
      <div className="absolute inset-0">
        <div ref={container} className="h-full w-full" />
      </div>

      <header className="pointer-events-none absolute left-4 top-4 z-10 flex flex-col items-start gap-3">
        <div className="card pointer-events-auto -rotate-1 bg-banana px-4 py-2">
          <h1 className="text-3xl uppercase leading-none tracking-wide">
            Con<span className="hl">quest</span>
          </h1>
          {counts && (
            <p className="mt-0.5 text-xs font-bold">
              {counts.cities.toLocaleString('fr-FR')} villes à conquérir
            </p>
          )}
        </div>
        {season && (
          <button
            onClick={() => togglePanel('board')}
            className="pill pointer-events-auto cursor-pointer bg-lilac hover:-translate-y-px"
            title="Voir les classements"
          >
            {season.name} · {countdown(season.endsAt, now)}
          </button>
        )}
        {status === 'ready' && (
          <div className="pointer-events-auto">
            <SearchBox onPick={(id) => void select(id, true)} />
          </div>
        )}
      </header>

      <div className="absolute right-4 top-4 z-20 flex items-start gap-2">
        <SoundToggle />
        {me?.faction && (
          <button
            onClick={() => togglePanel('targets')}
            className="btn btn-coral"
            aria-label="Cibles du front"
            aria-expanded={showTargets}
          >
            <Crosshair className="h-4 w-4" strokeWidth={3} />
            <span className="hidden sm:inline">Cibles</span>
          </button>
        )}
        <button
          onClick={() => togglePanel('board')}
          className="btn btn-lilac"
          aria-label="Classements"
        >
          <Trophy className="h-4 w-4" strokeWidth={3} />
          <span className="hidden sm:inline">Classements</span>
        </button>
        {me?.user && me.faction && <ProgressHud />}
        <AccountMenu onPlay={() => setForceOnboarding(true)} />
      </div>

      {showBoard && <LeaderboardPanel now={now} onClose={() => openPanel(null)} />}
      {showTargets && (
        <TargetsPanel
          targets={targets?.list ?? []}
          myCities={targets?.mine ?? 0}
          loading={!targets}
          onPick={(id) => void select(id, true)}
          onClose={() => openPanel(null)}
        />
      )}

      {seasonBanner && (
        <div className="card absolute left-1/2 top-24 z-30 -translate-x-1/2 -rotate-1 bg-mint px-5 py-3 text-center font-display text-lg font-bold">
          🎉 {seasonBanner}
        </div>
      )}

      {authStatus === 'ready' && me && !me.user && (forceOnboarding || !onboardingDismissed) && (
        <OnboardingModal
          mode="guest"
          onClose={() => {
            setOnboardingDismissed(true);
            setForceOnboarding(false);
          }}
        />
      )}
      {authStatus === 'ready' && me?.user && !me.user.countryCode && (
        <OnboardingModal mode="country" />
      )}

      {status === 'loading' && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <p className="card bg-white px-5 py-3 font-display text-xl font-bold">
            Chargement du monde…
          </p>
        </div>
      )}
      {status === 'error' && (
        <div className="card absolute inset-x-0 top-1/3 z-20 mx-auto w-80 bg-coral p-4 text-center">
          <p className="font-display text-xl font-bold">Impossible de charger les villes.</p>
          <p className="my-2 text-xs font-medium">{error}</p>
          <button className="btn btn-banana" onClick={() => setAttempt((a) => a + 1)}>
            Réessayer
          </button>
        </div>
      )}

      {selected && (
        <CityPanel
          city={selected}
          owner={owner}
          onClose={clearSelection}
          action={attackAction}
          supply={supply}
          {...(progress ? { energy: progress.energy } : {})}
        />
      )}
      <LiveFeed
        events={events}
        online={online}
        status={conn}
        now={now}
        onPick={(e: GameEvent) => void select(e.cityId, true)}
      />
      <Toasts
        alerts={alerts}
        onDismiss={(id) => setAlerts((prev) => prev.filter((a) => a.id !== id))}
        onView={(a) => {
          setAlerts((prev) => prev.filter((x) => x.id !== a.id));
          void select(a.cityId, true);
        }}
      />
      {attacking && <AttackOverlay city={attacking} onClose={() => setAttacking(null)} />}
    </div>
  );
}
