import { describe, expect, it } from 'vitest';
import {
  ENERGY_REGEN_MS,
  FAR_KM,
  FRONT_KM,
  MAX_LEVEL,
  dailyMissions,
  distanceKm,
  energyAt,
  gameDay,
  levelForXp,
  levelInfo,
  maxEnergyFor,
  missionProgress,
  spendEnergy,
  suppliedGain,
  supplyFor,
  xpForAttack,
  xpForLevel,
  type DayStats,
} from './progression';

describe('ravitaillement', () => {
  it('mesure les distances sur la sphère', () => {
    expect(distanceKm(2.35, 48.86, -0.13, 51.51)).toBeGreaterThan(330); // Paris – Londres ≈ 344 km
    expect(distanceKm(2.35, 48.86, -0.13, 51.51)).toBeLessThan(360);
    expect(distanceKm(179.5, 0, -179.5, 0)).toBeLessThan(120); // de part et d'autre de l'antiméridien
    expect(distanceKm(10, 10, 10, 10)).toBe(0);
  });

  it('vaut 100 % chez soi et sur le front, puis 50 % et 25 % en s’éloignant', () => {
    expect(
      supplyFor({ ownedByAttacker: true, inHomeCountry: false, nearestOwnedKm: null }),
    ).toMatchObject({ zone: 'home', factor: 1 });
    expect(
      supplyFor({ ownedByAttacker: false, inHomeCountry: true, nearestOwnedKm: null }),
    ).toMatchObject({ zone: 'home', factor: 1 });
    expect(
      supplyFor({ ownedByAttacker: false, inHomeCountry: false, nearestOwnedKm: FRONT_KM }),
    ).toMatchObject({ zone: 'front', factor: 1 });
    expect(
      supplyFor({ ownedByAttacker: false, inHomeCountry: false, nearestOwnedKm: FRONT_KM + 1 }),
    ).toMatchObject({ zone: 'far', factor: 0.5 });
    expect(
      supplyFor({ ownedByAttacker: false, inHomeCountry: false, nearestOwnedKm: FAR_KM + 1 }),
    ).toMatchObject({ zone: 'remote', factor: 0.25 });
    expect(
      supplyFor({ ownedByAttacker: false, inHomeCountry: false, nearestOwnedKm: null }),
    ).toMatchObject({ zone: 'remote', nearestKm: null });
  });

  it('arrondit l’influence vers le bas (identique au script Lua)', () => {
    expect(suppliedGain(87, 0.5)).toBe(43);
    expect(suppliedGain(87, 0.25)).toBe(21);
    expect(suppliedGain(87, 1)).toBe(87);
  });
});

describe('énergie', () => {
  const t0 = 1_800_000_000_000;

  it('se recharge d’un point toutes les 3 minutes jusqu’au maximum', () => {
    expect(energyAt(5, t0, t0, 20)).toEqual({ value: 5, max: 20, nextAt: t0 + ENERGY_REGEN_MS });
    expect(energyAt(5, t0, t0 + 2 * ENERGY_REGEN_MS + 1, 20).value).toBe(7);
    expect(energyAt(5, t0, t0 + 999 * ENERGY_REGEN_MS, 20)).toEqual({
      value: 20,
      max: 20,
      nextAt: null,
    });
  });

  it('garde un bonus au-dessus du maximum, sans recharge', () => {
    expect(energyAt(24, t0, t0 + 10 * ENERGY_REGEN_MS, 20)).toEqual({
      value: 24,
      max: 20,
      nextAt: null,
    });
  });

  it('ne fait pas perdre la recharge en cours quand on dépense', () => {
    // 5 points stockés, 1 recharge complète + 100 s écoulées : 6 points, on en dépense 1.
    const now = t0 + ENERGY_REGEN_MS + 100_000;
    const after = spendEnergy(5, t0, now, 20, 1);
    expect(after.stored).toBe(5);
    // Le prochain point revient 80 s plus tard, pas 3 minutes plus tard.
    expect(energyAt(after.stored, after.storedAt, now, 20).nextAt).toBe(now + 80_000);
  });

  it('augmente avec le niveau, plafonnée', () => {
    expect(maxEnergyFor(1)).toBe(20);
    expect(maxEnergyFor(3)).toBe(21);
    expect(maxEnergyFor(99)).toBe(40);
  });
});

describe('expérience', () => {
  it('récompense la performance et la prise', () => {
    expect(xpForAttack(0, false, 5)).toBe(1);
    expect(xpForAttack(100, false, 5)).toBe(10);
    expect(xpForAttack(100, true, 5)).toBe(30);
  });

  it('convertit l’XP en niveau, aux bornes exactes', () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(2)).toBe(40);
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(39)).toBe(1);
    expect(levelForXp(40)).toBe(2);
    expect(levelForXp(119)).toBe(2);
    expect(levelForXp(120)).toBe(3);
    for (let lvl = 1; lvl <= MAX_LEVEL; lvl++) {
      expect(levelForXp(xpForLevel(lvl))).toBe(lvl);
      if (lvl > 1) expect(levelForXp(xpForLevel(lvl) - 1)).toBe(lvl - 1);
    }
    expect(levelForXp(10 ** 9)).toBe(MAX_LEVEL);
    expect(levelInfo(130)).toEqual({ level: 3, xp: 130, levelXp: 120, nextLevelXp: 240 });
  });
});

describe('missions du jour', () => {
  const stats: DayStats = {
    played: 9,
    wins: 4,
    captures: 1,
    defenses: 2,
    foreign: 3,
    byGame: { quiz: 2 },
  };

  it('sont stables pour un joueur et un jour, et changent d’un jour à l’autre', () => {
    const a = dailyMissions('user-1', '2026-12-02');
    expect(a).toEqual(dailyMissions('user-1', '2026-12-02'));
    expect(a).toHaveLength(3);
    expect(new Set(a.map((m) => m.kind)).size).toBe(3); // trois types différents
    const days = new Set(
      Array.from({ length: 20 }, (_, i) =>
        JSON.stringify(dailyMissions('user-1', `2026-12-${String(i + 1).padStart(2, '0')}`)),
      ),
    );
    expect(days.size).toBeGreaterThan(10);
  });

  it('ont des identifiants uniques dans la journée', () => {
    for (let i = 0; i < 200; i++) {
      const ms = dailyMissions(`u${i}`, '2026-12-02');
      expect(new Set(ms.map((m) => m.id)).size).toBe(3);
      for (const m of ms) expect(m.goal).toBeGreaterThan(0);
    }
  });

  it('mesurent la progression sans dépasser l’objectif', () => {
    expect(
      missionProgress({ id: 'capture-2', kind: 'capture', goal: 2, label: '', xp: 80 }, stats),
    ).toBe(1);
    expect(missionProgress({ id: 'win-3', kind: 'win', goal: 3, label: '', xp: 30 }, stats)).toBe(
      3,
    );
    expect(
      missionProgress(
        { id: 'play_game-2-quiz', kind: 'play_game', minigame: 'quiz', goal: 2, label: '', xp: 20 },
        stats,
      ),
    ).toBe(2);
    expect(
      missionProgress(
        {
          id: 'play_game-2-memory',
          kind: 'play_game',
          minigame: 'memory',
          goal: 2,
          label: '',
          xp: 20,
        },
        stats,
      ),
    ).toBe(0);
  });

  it('se renouvellent à minuit, heure de Paris', () => {
    expect(gameDay(Date.UTC(2026, 11, 2, 22, 59))).toBe('2026-12-02'); // 23 h 59 à Paris
    expect(gameDay(Date.UTC(2026, 11, 2, 23, 0))).toBe('2026-12-03'); // minuit à Paris
  });
});
