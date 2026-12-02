import {
  MISSION_ENERGY,
  dailyMissions,
  energyAt,
  gameDay,
  levelForXp,
  levelInfo,
  maxEnergyFor,
  missionProgress,
  spendEnergy,
  type DayStats,
  type ProgressDto,
} from '@conquest/shared';
import type { PoolClient } from 'pg';
import type { Db } from '../db/pool';
import { AppError } from '../http-error';

type Queryable = Pick<PoolClient, 'query'>;

interface UserRow {
  xp: number;
  energy: number;
  energy_at: Date;
  now: Date;
}

/** Compteurs des attaques validées du joueur pour un jour de jeu (minuit à minuit, heure de Paris). */
async function dayStats(
  db: Queryable,
  userId: string,
  day: string,
): Promise<DayStats & { resetsAt: Date }> {
  const { rows } = await db.query<{
    played: number;
    wins: number;
    captures: number;
    defenses: number;
    foreign: number;
    by_game: Record<string, number> | null;
    resets_at: Date;
  }>(
    `WITH bounds AS (
       SELECT ($2::date)::timestamp AT TIME ZONE 'Europe/Paris' AS t0,
              ($2::date + 1)::timestamp AT TIME ZONE 'Europe/Paris' AS t1)
     SELECT count(a.id)::int AS played,
            count(a.id) FILTER (WHERE a.max_score > 0 AND a.score::float / a.max_score >= 0.6)::int AS wins,
            count(a.id) FILTER (WHERE (a.effect->>'captured')::boolean)::int AS captures,
            count(a.id) FILTER (WHERE (a.effect->>'defended')::boolean)::int AS defenses,
            count(a.id) FILTER (WHERE a.supply_zone IS NOT NULL AND a.supply_zone <> 'home')::int AS foreign,
            (SELECT jsonb_object_agg(g.minigame, g.n) FROM (
               SELECT x.minigame, count(*)::int AS n FROM attacks x
               WHERE x.user_id = $1 AND x.status = 'submitted' AND x.validated
                 AND x.submitted_at >= (SELECT t0 FROM bounds) AND x.submitted_at < (SELECT t1 FROM bounds)
               GROUP BY x.minigame) g) AS by_game,
            max(b.t1) AS resets_at
     FROM bounds b
     LEFT JOIN attacks a
       ON a.user_id = $1 AND a.status = 'submitted' AND a.validated
      AND a.submitted_at >= b.t0 AND a.submitted_at < b.t1`,
    [userId, day],
  );
  const r = rows[0]!;
  return {
    played: r.played,
    wins: r.wins,
    captures: r.captures,
    defenses: r.defenses,
    foreign: r.foreign,
    byGame: r.by_game ?? {},
    resetsAt: r.resets_at,
  };
}

async function buildProgress(db: Queryable, userId: string, user: UserRow): Promise<ProgressDto> {
  const now = user.now.getTime();
  const day = gameDay(now);
  const level = levelInfo(user.xp);
  const stats = await dayStats(db, userId, day);
  const claimed = new Set(
    (
      await db.query<{ mission_id: string }>(
        'SELECT mission_id FROM mission_claims WHERE user_id = $1 AND day = $2',
        [userId, day],
      )
    ).rows.map((r) => r.mission_id),
  );
  return {
    level,
    energy: energyAt(user.energy, user.energy_at.getTime(), now, maxEnergyFor(level.level)),
    day,
    resetsAt: stats.resetsAt.toISOString(),
    missions: dailyMissions(userId, day).map((m) => ({
      ...m,
      progress: missionProgress(m, stats),
      claimed: claimed.has(m.id),
    })),
  };
}

const USER_SQL = 'SELECT xp, energy, energy_at, clock_timestamp() AS now FROM users WHERE id = $1';

export async function getProgress(db: Db, userId: string): Promise<ProgressDto> {
  const { rows } = await db.query<UserRow>(USER_SQL, [userId]);
  if (!rows[0]) throw new AppError(404, 'utilisateur introuvable');
  return buildProgress(db, userId, rows[0]);
}

/** Réclame une mission terminée : XP + énergie. Une seule fois par mission et par jour (clé primaire). */
export async function claimMission(
  db: Db,
  userId: string,
  missionId: string,
): Promise<ProgressDto> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<UserRow>(`${USER_SQL} FOR UPDATE`, [userId]);
    const user = rows[0];
    if (!user) throw new AppError(404, 'utilisateur introuvable');
    const now = user.now.getTime();
    const day = gameDay(now);
    const def = dailyMissions(userId, day).find((m) => m.id === missionId);
    if (!def)
      throw new AppError(
        404,
        'mission inconnue (les missions changent à minuit)',
        'unknown_mission',
      );
    const stats = await dayStats(client, userId, day);
    if (missionProgress(def, stats) < def.goal) {
      throw new AppError(409, 'mission pas encore terminée', 'mission_incomplete');
    }
    const ins = await client.query(
      `INSERT INTO mission_claims (user_id, day, mission_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [userId, day, missionId],
    );
    if (ins.rowCount) {
      const max = maxEnergyFor(levelForXp(user.xp));
      const e = spendEnergy(user.energy, user.energy_at.getTime(), now, max, -MISSION_ENERGY);
      const upd = await client.query<UserRow>(
        `UPDATE users SET xp = xp + $2, energy = $3, energy_at = $4 WHERE id = $1
         RETURNING xp, energy, energy_at, clock_timestamp() AS now`,
        [userId, def.xp, e.stored, new Date(e.storedAt)],
      );
      Object.assign(user, upd.rows[0]);
    }
    const out = await buildProgress(client, userId, user);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
