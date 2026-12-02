import type { LightMyRequestResponse } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ENERGY_REGEN_MS,
  MISSION_ENERGY,
  dailyMissions,
  gameDay,
  reflexGame,
  type AttackResult,
  type AttackStartResponse,
  type MissionDef,
  type ProgressDto,
  type ReflexInput,
  type ReflexParams,
  type Supply,
} from '@conquest/shared';
import { buildApp } from './app';
import { importGeonames } from './geonames/import';
import { FIXTURE_ADMIN1, FIXTURE_CITIES, FIXTURE_COUNTRIES } from './geonames/fixtures';
import { K } from './world/store';
import { createTestWorld, testEnv } from './test-helpers';

/** Énergie, ravitaillement, expérience et missions du jour. Nécessite TEST_DATABASE_URL et TEST_REDIS_URL. */
const dbUrl = process.env['TEST_DATABASE_URL'];
const redisUrl = process.env['TEST_REDIS_URL'];
const SANT_CUGAT = 3128760;
const MARSEILLE = 2995469;
const TOKYO = 1850147;

describe.skipIf(!dbUrl || !redisUrl)('progression du joueur', () => {
  const pool = new pg.Pool({ connectionString: dbUrl });
  let world: Awaited<ReturnType<typeof createTestWorld>>;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await importGeonames(pool, {
      cities: FIXTURE_CITIES,
      countries: FIXTURE_COUNTRIES,
      admin1: FIXTURE_ADMIN1,
    });
    world = await createTestWorld(pool, redisUrl!);
    app = await buildApp(testEnv(), { db: pool, world });
  });
  afterAll(async () => {
    await app.close();
    world.store.redis.disconnect();
    await pool.end();
  });

  const factionId = async (cc: string) =>
    (
      await pool.query<{ id: number }>('SELECT id FROM factions WHERE slug = $1', [
        `country:${cc.toLowerCase()}`,
      ])
    ).rows[0]!.id;

  let n = 0;
  interface Player {
    id: string;
    call: (m: 'GET' | 'POST', path: string, payload?: unknown) => Promise<LightMyRequestResponse>;
  }
  async function newPlayer(country: string): Promise<Player> {
    const ip = `10.9.${Math.floor(n / 250)}.${(n++ % 250) + 1}`;
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/guest',
      headers: { 'x-forwarded-for': ip },
      payload: { countryCode: country },
    });
    const cookie = res.cookies.find((c) => c.name === 'conquest_sid')!.value;
    const id = res.json<{ user: { id: string } }>().user.id;
    return {
      id,
      call: (method, path, payload) =>
        app.inject({
          method,
          url: `/api${path}`,
          headers: { 'x-forwarded-for': ip },
          cookies: { conquest_sid: cookie },
          ...(payload === undefined ? {} : { payload: payload as object }),
        }),
    };
  }
  const humanInput = (seed: string): ReflexInput => ({
    clicks: reflexGame.generate(seed).targets.map((t, i) => ({
      t: t.appearAt + 300 + ((i * 37) % 120),
      x: t.x + t.radius * 0.2 * (((i * 13) % 7) / 7 - 0.5),
      y: t.y,
    })),
  });
  async function start(p: Player, cityId: number) {
    await pool.query(
      `UPDATE attacks SET started_at = started_at - interval '10 seconds' WHERE user_id = $1`,
      [p.id],
    );
    return p.call('POST', '/attacks', { cityId, minigame: 'reflex' });
  }
  async function play(p: Player, cityId: number) {
    const s = (await start(p, cityId)).json<AttackStartResponse<ReflexParams>>();
    await pool.query(
      `UPDATE attacks SET started_at = now() - interval '31 seconds' WHERE id = $1`,
      [s.attackId],
    );
    const submit = () =>
      p.call('POST', `/attacks/${s.attackId}/submit`, { input: humanInput(s.seed) });
    return { start: s, result: (await submit()).json<AttackResult>(), submit };
  }
  const progress = async (p: Player) => (await p.call('GET', '/progress')).json<ProgressDto>();

  describe('énergie', () => {
    it('coûte un point par attaque et bloque à zéro, avec le délai du prochain point', async () => {
      const p = await newPlayer('FR');
      expect((await progress(p)).energy).toMatchObject({ value: 20, max: 20, nextAt: null });
      const s = (await start(p, MARSEILLE)).json<AttackStartResponse>();
      expect(s.energy.value).toBe(19);

      await pool.query(
        `UPDATE users SET energy = 0, energy_at = now() - interval '100 seconds' WHERE id = $1`,
        [p.id],
      );
      const blocked = await start(p, MARSEILLE);
      expect(blocked.statusCode).toBe(429);
      expect(blocked.json<{ code: string; error: string }>()).toMatchObject({
        code: 'no_energy',
      });
      expect(blocked.json<{ error: string }>().error).toMatch(/1 min 20 s|1 min 19 s/);

      // Un point revient au bout de 3 minutes.
      await pool.query(
        `UPDATE users SET energy_at = now() - make_interval(secs => $2) WHERE id = $1`,
        [p.id, ENERGY_REGEN_MS / 1000 + 1],
      );
      const again = await start(p, MARSEILLE);
      expect(again.statusCode).toBe(201);
      expect(again.json<AttackStartResponse>().energy.value).toBe(0);
    });
  });

  describe('ravitaillement', () => {
    it('réduit l’influence loin du territoire et la rend entière sur le front', async () => {
      const es = await factionId('ES');
      const jp = await factionId('JP');
      await world.store.redis.hset(K.owners, SANT_CUGAT, es);
      await world.store.redis.hset(K.owners, MARSEILLE, await factionId('FR'));
      await world.store.redis.hset(K.owners, TOKYO, jp);
      const p = await newPlayer('JP');

      // Le Japon ne tient rien en Europe : très lointain (25 %).
      expect((await p.call('GET', `/supply/${SANT_CUGAT}`)).json<Supply>()).toMatchObject({
        zone: 'remote',
        factor: 0.25,
      });
      await world.store.redis.del(K.city(SANT_CUGAT));
      const far = await play(p, SANT_CUGAT);
      expect(far.start.supply).toMatchObject({ zone: 'remote', factor: 0.25 });
      expect(far.result.effect!.gain).toBe(
        Math.floor((100 * far.result.score) / far.result.maxScore / 4),
      );

      // Marseille passe au Japon : Sant Cugat (330 km) est sur le front.
      await world.store.redis.hset(K.owners, MARSEILLE, jp);
      const sup = (await p.call('GET', `/supply/${SANT_CUGAT}`)).json<Supply>();
      expect(sup.zone).toBe('front');
      expect(sup.nearestKm).toBeGreaterThan(300);
      expect(sup.nearestKm).toBeLessThan(360);
      // Sa propre ville et son propre pays : toujours à 100 %.
      expect((await p.call('GET', `/supply/${TOKYO}`)).json<Supply>().zone).toBe('home');
    });
  });

  describe('expérience', () => {
    it('est gagnée une seule fois par attaque, même si la soumission est rejouée', async () => {
      const p = await newPlayer('FR');
      await world.store.redis.hset(K.owners, MARSEILLE, await factionId('FR'));
      const a = await play(p, MARSEILLE);
      expect(a.result.effect?.defended).toBe(true);
      expect(a.result.xp).toBeGreaterThan(0);
      await a.submit();
      const prog = await progress(p);
      expect(prog.level.xp).toBe(a.result.xp);
    });
  });

  describe('missions du jour', () => {
    /** Fabrique les attaques du jour qui remplissent une mission (raccourci : pas besoin de jouer 5 parties). */
    async function fulfil(p: Player, m: MissionDef) {
      const fid = await factionId('FR');
      for (let i = 0; i < m.goal; i++) {
        const effect = { captured: m.kind === 'capture', defended: m.kind === 'defend' };
        await pool.query(
          `INSERT INTO attacks (id, user_id, faction_id, city_id, minigame, seed, status, score, max_score, validated,
                                submitted_at, effect, supply_zone)
           VALUES (gen_random_uuid(), $1, $2, $3, $4, 'x', 'submitted', 10, 10, true, now(), $5, $6)`,
          [
            p.id,
            fid,
            MARSEILLE,
            m.minigame ?? 'reflex',
            JSON.stringify(effect),
            m.kind === 'foreign' ? 'far' : 'home',
          ],
        );
      }
    }

    it('propose trois missions, suit leur progression et ne les récompense qu’une fois', async () => {
      const p = await newPlayer('FR');
      const prog = await progress(p);
      expect(prog.day).toBe(gameDay(Date.now()));
      expect(prog.missions).toEqual(
        dailyMissions(p.id, prog.day).map((m) => ({ ...m, progress: 0, claimed: false })),
      );
      expect(new Date(prog.resetsAt).getTime()).toBeGreaterThan(Date.now());

      const m = prog.missions[0]!;
      const early = await p.call('POST', `/progress/missions/${m.id}/claim`);
      expect(early.statusCode).toBe(409);
      expect(early.json<{ code: string }>().code).toBe('mission_incomplete');

      await fulfil(p, m);
      const done = await p.call('POST', `/progress/missions/${m.id}/claim`);
      expect(done.statusCode).toBe(200);
      const after = done.json<ProgressDto>();
      expect(after.missions[0]).toMatchObject({ progress: m.goal, claimed: true });
      expect(after.level.xp).toBe(m.xp);
      expect(after.energy.value).toBe(20 + MISSION_ENERGY); // bonus au-dessus du maximum

      // Deux clics (ou deux onglets) : récompensée une seule fois.
      const twice = (await p.call('POST', `/progress/missions/${m.id}/claim`)).json<ProgressDto>();
      expect(twice.level.xp).toBe(m.xp);
      expect(twice.energy.value).toBe(20 + MISSION_ENERGY);

      const unknown = await p.call('POST', '/progress/missions/capture-99/claim');
      expect(unknown.statusCode).toBe(404);
    });
  });
});
