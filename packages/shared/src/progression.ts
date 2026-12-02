import { MINIGAME_IDS, type MiniGameId } from './minigames/types';

/**
 * RÈGLES DE PROGRESSION — fonctions pures partagées par le serveur (qui fait foi) et le client (qui affiche).
 *
 *  1. Ravitaillement : une attaque loin de son territoire vaut moins. Le front se construit ville après ville.
 *  2. Énergie : chaque attaque coûte un point ; l'énergie se recharge avec le temps (choisir ses cibles compte).
 *  3. Expérience et niveaux : chaque attaque rapporte de l'XP ; un niveau plus haut donne plus d'énergie.
 *  4. Missions du jour : trois objectifs par joueur et par jour, récompensés en XP et en énergie.
 */

// ---------------------------------------------------------------- 1. Ravitaillement (portée)

/** Rayon du front : jusqu'à cette distance d'une ville tenue par sa faction, une attaque vaut 100 %. */
export const FRONT_KM = 600;
/** Zone lointaine : au-delà du front et jusqu'à cette distance, l'attaque vaut 50 %. Au-delà : 25 %. */
export const FAR_KM = 1500;

export type SupplyZone = 'home' | 'front' | 'far' | 'remote';

export interface Supply {
  zone: SupplyZone;
  /** Multiplicateur appliqué à l'influence gagnée (1, 0,5 ou 0,25). */
  factor: number;
  /** Distance à la ville la plus proche tenue par la faction (null : aucune dans le rayon cherché). */
  nearestKm: number | null;
}

export const SUPPLY_FACTOR: Record<SupplyZone, number> = {
  home: 1,
  front: 1,
  far: 0.5,
  remote: 0.25,
};

/**
 * Zone de ravitaillement d'une ville pour un attaquant.
 * `home` : ville de son propre pays, ou déjà tenue par sa faction (défense) — toujours à 100 %.
 */
export function supplyFor(input: {
  ownedByAttacker: boolean;
  inHomeCountry: boolean;
  nearestOwnedKm: number | null;
}): Supply {
  const { ownedByAttacker, inHomeCountry, nearestOwnedKm: d } = input;
  const zone: SupplyZone =
    ownedByAttacker || inHomeCountry
      ? 'home'
      : d !== null && d <= FRONT_KM
        ? 'front'
        : d !== null && d <= FAR_KM
          ? 'far'
          : 'remote';
  return { zone, factor: SUPPLY_FACTOR[zone], nearestKm: d === null ? null : Math.round(d) };
}

/** Influence réellement gagnée (entier, pour rester identique au script Lua qui la reçoit telle quelle). */
export const suppliedGain = (gain: number, factor: number): number => Math.floor(gain * factor);

const EARTH_KM = 6371;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Distance orthodromique (formule de haversine), en kilomètres. */
export function distanceKm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

// ---------------------------------------------------------------- 2. Énergie

/** Un point d'énergie revient toutes les 3 minutes (20 par heure). */
export const ENERGY_REGEN_MS = 180_000;
export const ENERGY_BASE = 20;
export const ENERGY_CAP = 40;
/** Énergie rendue en réclamant une mission du jour. */
export const MISSION_ENERGY = 5;

/** Réserve maximale : 20, +1 tous les deux niveaux, plafonnée à 40. */
export const maxEnergyFor = (level: number): number =>
  Math.min(ENERGY_CAP, ENERGY_BASE + Math.floor(Math.max(0, level - 1) / 2));

export interface EnergyState {
  /** Énergie disponible maintenant. */
  value: number;
  max: number;
  /** Instant (ms) où le prochain point revient ; null si la réserve est pleine. */
  nextAt: number | null;
}

/**
 * Énergie à l'instant `now`, à partir de la dernière valeur enregistrée (`stored` à `storedAt`).
 * La recharge est calculée à la lecture : aucune tâche de fond. Au-dessus du maximum (bonus de mission), pas de recharge.
 */
export function energyAt(stored: number, storedAt: number, now: number, max: number): EnergyState {
  if (stored >= max) return { value: stored, max, nextAt: null };
  const elapsed = Math.max(0, now - storedAt);
  const regained = Math.floor(elapsed / ENERGY_REGEN_MS);
  const value = Math.min(max, stored + regained);
  return {
    value,
    max,
    nextAt: value >= max ? null : storedAt + (regained + 1) * ENERGY_REGEN_MS,
  };
}

/**
 * Nouvel état stocké après avoir dépensé `cost` points (ou en avoir gagné, `cost` négatif).
 * On conserve la fraction de recharge déjà accumulée : dépenser ne fait pas perdre le point « en cours ».
 */
export function spendEnergy(
  stored: number,
  storedAt: number,
  now: number,
  max: number,
  cost: number,
): { stored: number; storedAt: number } {
  const cur = energyAt(stored, storedAt, now, max);
  const partial = cur.value >= max ? 0 : Math.max(0, now - storedAt) % ENERGY_REGEN_MS;
  return { stored: cur.value - cost, storedAt: now - partial };
}

// ---------------------------------------------------------------- 3. Expérience et niveaux

/** XP d'une attaque validée : 1 à 10 selon la performance, + 10 à 30 si la ville tombe. */
export function xpForAttack(gain: number, captured: boolean, cityValue: number): number {
  return Math.max(1, Math.round(gain / 10)) + (captured ? 10 + 2 * cityValue : 0);
}

/** XP cumulée nécessaire pour atteindre un niveau : 0, 40, 120, 240… (20 × n × (n − 1)). */
export const xpForLevel = (level: number): number => 20 * level * (level - 1);

export const MAX_LEVEL = 99;

export function levelForXp(xp: number): number {
  // Inverse de 20n(n-1) = xp, puis correction pour les arrondis.
  let level = Math.max(1, Math.floor((1 + Math.sqrt(1 + xp / 5)) / 2));
  while (level < MAX_LEVEL && xpForLevel(level + 1) <= xp) level++;
  while (level > 1 && xpForLevel(level) > xp) level--;
  return Math.min(MAX_LEVEL, level);
}

export interface LevelInfo {
  level: number;
  xp: number;
  /** XP du niveau courant (début de la barre). */
  levelXp: number;
  /** XP du niveau suivant (fin de la barre) ; null au niveau maximum. */
  nextLevelXp: number | null;
}

export function levelInfo(xp: number): LevelInfo {
  const level = levelForXp(xp);
  return {
    level,
    xp,
    levelXp: xpForLevel(level),
    nextLevelXp: level >= MAX_LEVEL ? null : xpForLevel(level + 1),
  };
}

// ---------------------------------------------------------------- 4. Missions du jour

export type MissionKind = 'capture' | 'win' | 'defend' | 'play_game' | 'foreign';

export interface MissionDef {
  /** Identifiant stable dans la journée (« capture-2 »). */
  id: string;
  kind: MissionKind;
  goal: number;
  /** Pour `play_game` : l'épreuve à jouer. */
  minigame?: MiniGameId;
  label: string;
  xp: number;
}

/** Compteurs du jour d'un joueur (calculés à partir de ses attaques du jour). */
export interface DayStats {
  /** Attaques validées. */
  played: number;
  /** Attaques validées avec la note A ou S. */
  wins: number;
  captures: number;
  defenses: number;
  /** Attaques validées hors de son pays et hors des villes de sa faction. */
  foreign: number;
  byGame: Partial<Record<MiniGameId, number>>;
}

const GAME_LABEL: Record<MiniGameId, string> = {
  reflex: 'Réflexes',
  quiz: 'Quiz géo',
  memory: 'Mémoire',
  flags: 'Drapeaux',
  math: 'Calcul',
  colors: 'Couleurs',
  compass: 'Boussole',
  count: 'Comptage',
};

const POOL: ((r: () => number) => Omit<MissionDef, 'id'>)[] = [
  (r) => {
    const goal = 1 + Math.floor(r() * 2);
    return {
      kind: 'capture',
      goal,
      label: `Fais tomber ${goal} ville${goal > 1 ? 's' : ''}`,
      xp: 40 * goal,
    };
  },
  (r) => {
    const goal = 3 + Math.floor(r() * 3);
    return { kind: 'win', goal, label: `Obtiens la note A ou S ${goal} fois`, xp: 10 * goal };
  },
  (r) => {
    const goal = 2 + Math.floor(r() * 2);
    return { kind: 'defend', goal, label: `Renforce ${goal} villes de ta faction`, xp: 12 * goal };
  },
  (r) => {
    const games = MINIGAME_IDS;
    const minigame = games[Math.floor(r() * games.length)]!;
    const goal = 2 + Math.floor(r() * 2);
    return {
      kind: 'play_game',
      minigame,
      goal,
      label: `Joue ${goal} fois à « ${GAME_LABEL[minigame]} »`,
      xp: 10 * goal,
    };
  },
  (r) => {
    const goal = 2 + Math.floor(r() * 2);
    return { kind: 'foreign', goal, label: `Attaque ${goal} fois hors de ton pays`, xp: 12 * goal };
  },
];

/** Générateur déterministe (mulberry32) : les mêmes missions pour un joueur toute la journée, sans rien stocker. */
function rng(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const MISSIONS_PER_DAY = 3;

/** Trois missions de types différents, tirées à partir de (joueur, jour). `day` au format AAAA-MM-JJ. */
export function dailyMissions(userId: string, day: string): MissionDef[] {
  const r = rng(`${userId}:${day}`);
  const order = POOL.map((make, i) => ({ make, i, k: r() })).sort((a, b) => a.k - b.k);
  return order.slice(0, MISSIONS_PER_DAY).map(({ make }) => {
    const def = make(r);
    return { ...def, id: `${def.kind}-${def.goal}${def.minigame ? `-${def.minigame}` : ''}` };
  });
}

export function missionProgress(def: MissionDef, s: DayStats): number {
  const v =
    def.kind === 'capture'
      ? s.captures
      : def.kind === 'win'
        ? s.wins
        : def.kind === 'defend'
          ? s.defenses
          : def.kind === 'foreign'
            ? s.foreign
            : (s.byGame[def.minigame ?? 'reflex'] ?? 0);
  return Math.min(def.goal, v);
}

export interface MissionDto extends MissionDef {
  progress: number;
  claimed: boolean;
}

export interface ProgressDto {
  level: LevelInfo;
  energy: EnergyState;
  /** Jour des missions (AAAA-MM-JJ, heure de Paris) et instant de leur renouvellement. */
  day: string;
  resetsAt: string;
  missions: MissionDto[];
}

/** Jour de jeu courant, en heure de Paris (les missions se renouvellent à minuit, heure française). */
export function gameDay(now: number): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(now));
}
