import { parseServerEnv, type ServerEnv } from '@conquest/shared';

export const testEnv = (extra: Record<string, string> = {}): ServerEnv =>
  parseServerEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: 'postgres://x@localhost/x',
    REDIS_URL: 'redis://localhost:6379',
    SESSION_SECRET: 'x'.repeat(40),
    PUBLIC_URL: 'http://localhost:3000',
    GOOGLE_CLIENT_ID: 'gid',
    GOOGLE_CLIENT_SECRET: 'gsecret',
    ...extra,
  });

import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { AntiCheatService } from './anticheat/service';
import { EffectService } from './attacks/effects';
import { EventService } from './events/service';
import type { ResultSink } from './glsc/results';
import { Metrics } from './metrics';
import { attachGateway, type Gateway } from './realtime/gateway';
import { LeaderboardService } from './seasons/leaderboards';
import { SeasonService } from './seasons/service';
import { FactionDirectory } from './world/factions';
import { CityIndex } from './world/geo';
import { createRedis } from './world/redis';
import type { WorldServices } from './world/services';
import { WorldStore } from './world/store';

/** Assemble les services du monde sur un vrai Redis de test (base dédiée, vidée à chaque appel). */
export async function createTestWorld(
  pool: pg.Pool,
  redisUrl: string,
  opts: { results?: ResultSink } = {},
): Promise<WorldServices & { redisReady: Promise<void>; metrics: Metrics }> {
  const redis = createRedis(redisUrl);
  const redisReady = new Promise<void>((resolve) => redis.once('ready', () => resolve()));
  await redisReady;
  await redis.flushdb();
  const geo = await CityIndex.load(pool);
  const factions = await FactionDirectory.load(pool);
  const store = new WorldStore(redis, geo);
  const events = new EventService(pool);
  const leaderboards = new LeaderboardService(redis, pool, factions);
  const metrics = new Metrics();
  const anticheat = new AntiCheatService(pool, redis, metrics);
  const seasons = new SeasonService({
    db: pool,
    store,
    geo,
    leaderboards,
    durationMs: 14 * 86_400_000,
  });
  const effects = new EffectService({
    db: pool,
    store,
    geo,
    factions,
    events,
    leaderboards,
    seasons,
    anticheat,
    metrics,
    ...opts,
  });
  await store.hydrateIfEmpty(pool);
  await seasons.refresh();
  return {
    store,
    geo,
    factions,
    effects,
    events,
    leaderboards,
    seasons,
    anticheat,
    redisReady,
    metrics,
  };
}

export function attachTestGateway(
  app: FastifyInstance,
  pool: pg.Pool,
  world: WorldServices,
): Gateway {
  const gw = attachGateway(app, {
    env: testEnv(),
    db: pool,
    store: world.store,
    factions: world.factions,
    events: world.events,
    presenceIntervalMs: 200,
  });
  world.effects.publisher = gw;
  world.seasons.publisher = gw;
  return gw;
}
