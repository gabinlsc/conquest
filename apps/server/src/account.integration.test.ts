import type { LightMyRequestResponse } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  reflexGame,
  type AttackStartResponse,
  type ClanDetail,
  type MeResponse,
  type ReflexInput,
  type ReflexParams,
} from '@conquest/shared';
import { buildApp } from './app';
import { DELETED_NAME, purgePersonalData } from './auth/account';
import { importGeonames } from './geonames/import';
import { FIXTURE_ADMIN1, FIXTURE_CITIES, FIXTURE_COUNTRIES } from './geonames/fixtures';
import { LB } from './seasons/leaderboards';
import { K } from './world/store';
import { createTestWorld, testEnv } from './test-helpers';

/** RGPD : export des données, suppression du compte, conservation limitée. TEST_DATABASE_URL et TEST_REDIS_URL. */
const dbUrl = process.env['TEST_DATABASE_URL'];
const redisUrl = process.env['TEST_REDIS_URL'];
const LYON = 2996944;

describe.skipIf(!dbUrl || !redisUrl)('mes données (RGPD)', () => {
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

  let n = 0;
  interface Player {
    id: string;
    name: string;
    call: (
      m: 'GET' | 'POST' | 'DELETE',
      path: string,
      payload?: unknown,
    ) => Promise<LightMyRequestResponse>;
  }
  async function newPlayer(name: string, country = 'FR'): Promise<Player> {
    const ip = `10.11.${Math.floor(n / 250)}.${(n++ % 250) + 1}`;
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/guest',
      headers: { 'x-forwarded-for': ip },
      payload: { countryCode: country, displayName: name },
    });
    const cookie = res.cookies.find((c) => c.name === 'conquest_sid')!.value;
    return {
      id: res.json<MeResponse>().user!.id,
      name,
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
  /** Joue et gagne une partie de Réflexes (capture de Lyon garantie après quelques parties). */
  async function play(p: Player, cityId: number) {
    await pool.query(`UPDATE attacks SET started_at = started_at - interval '10 seconds'`);
    const s = (await p.call('POST', '/attacks', { cityId, minigame: 'reflex' })).json<
      AttackStartResponse<ReflexParams>
    >();
    await pool.query(
      `UPDATE attacks SET started_at = now() - interval '31 seconds' WHERE id = $1`,
      [s.attackId],
    );
    const input: ReflexInput = {
      clicks: reflexGame.generate(s.seed).targets.map((t, i) => ({
        t: t.appearAt + 300 + ((i * 37) % 120),
        x: t.x,
        y: t.y,
      })),
    };
    return p.call('POST', `/attacks/${s.attackId}/submit`, { input });
  }

  it('exporte toutes les données du joueur dans un fichier JSON', async () => {
    const p = await newPlayer('Exporteur');
    await play(p, LYON);
    const res = await p.call('GET', '/me/export');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toContain('attachment');
    const data = res.json<{
      account: { display_name: string };
      attacks: unknown[];
      faction: { name: string };
    }>();
    expect(data.account.display_name).toBe('Exporteur');
    expect(data.faction.name).toBe('France');
    expect(data.attacks).toHaveLength(1);
    // Les empreintes anti-triche ne sortent pas (elles serviraient à contourner la détection).
    expect(JSON.stringify(data)).not.toContain('ip_hash');
    expect((await app.inject({ url: '/api/me/export' })).statusCode).toBe(401);
  });

  it('supprime le compte après confirmation, sans laisser de trace nominative', async () => {
    const de = await newPlayer('Hans', 'DE');
    const deFaction = (
      await pool.query<{ id: number }>(`SELECT id FROM factions WHERE slug = 'country:de'`)
    ).rows[0]!.id;
    await world.store.redis.hset(
      K.owners,
      LYON,
      (await pool.query<{ id: number }>(`SELECT id FROM factions WHERE slug = 'country:fr'`))
        .rows[0]!.id,
    );
    await world.store.redis.del(K.city(LYON));
    // Hans prend Lyon (en attaquant depuis le front) : un événement de capture porte son nom.
    await world.store.redis.hset(K.owners, 2950159, deFaction);
    for (let i = 0; i < 6; i++) {
      await play(de, LYON);
      if ((await world.store.redis.hget(K.owners, String(LYON))) === String(deFaction)) break;
    }
    const season = (await world.seasons.current()).id;
    expect(await world.store.redis.zscore(LB.players(season), de.id)).not.toBeNull();

    const wrong = await de.call('DELETE', '/me', { confirm: 'hans' });
    expect(wrong.statusCode).toBe(422);
    const ok = await de.call('DELETE', '/me', { confirm: 'Hans' });
    expect(ok.statusCode).toBe(204);
    expect(ok.cookies.find((c) => c.name === 'conquest_sid')?.value).toBe('');

    expect((await de.call('GET', '/me')).json<MeResponse>().user).toBeNull();
    expect((await pool.query('SELECT 1 FROM users WHERE id = $1', [de.id])).rowCount).toBe(0);
    expect((await pool.query('SELECT 1 FROM attacks WHERE user_id = $1', [de.id])).rowCount).toBe(
      0,
    );
    expect(
      (
        await pool.query(`SELECT 1 FROM season_scores WHERE kind = 'player' AND entity_id = $1`, [
          de.id,
        ])
      ).rowCount,
    ).toBe(0);
    expect(await world.store.redis.zscore(LB.players(season), de.id)).toBeNull();
    const names = (
      await pool.query<{ by: string }>(`SELECT payload->>'by' AS by FROM events`)
    ).rows.map((r) => r.by);
    expect(names).not.toContain('Hans');
    if (names.length) expect(names).toContain(DELETED_NAME);
  });

  it('transmet le clan d’un chef qui supprime son compte', async () => {
    const chief = await newPlayer('Cheffe');
    const member = await newPlayer('Second');
    const clan = (
      await chief.call('POST', '/clans', { name: 'Les Partants', color: '#22aa88', open: true })
    ).json<ClanDetail>();
    expect((await member.call('POST', `/clans/${clan.id}/join`, {})).statusCode).toBeLessThan(300);
    expect((await chief.call('DELETE', '/me', { confirm: 'Cheffe' })).statusCode).toBe(204);
    const after = (await member.call('GET', `/clans/${clan.id}`)).json<ClanDetail>();
    expect(after.members).toEqual([{ displayName: 'Second', role: 'owner' }]);
  });

  it('purge les données anti-triche anciennes et les comptes invités devenus inaccessibles', async () => {
    const p = await newPlayer('Ancien');
    await play(p, LYON);
    await pool.query(
      `UPDATE attacks SET started_at = now() - interval '100 days', ip_hash = 'abc' WHERE user_id = $1`,
      [p.id],
    );
    // Session expirée et purgée depuis longtemps : le compte invité n'est plus joignable.
    await pool.query('DELETE FROM sessions WHERE user_id = $1', [p.id]);
    const recent = await newPlayer('Récent');
    await pool.query(
      `UPDATE users SET created_at = now() - interval '40 days' WHERE id IN ($1, $2)`,
      [p.id, recent.id],
    );

    const done = await purgePersonalData(pool, world);
    expect(done.anonymizedAttacks).toBeGreaterThanOrEqual(1);
    expect(done.deletedGuests).toBe(1);
    expect((await pool.query('SELECT 1 FROM users WHERE id = $1', [p.id])).rowCount).toBe(0);
    // Un invité qui a encore sa session garde son compte.
    expect((await pool.query('SELECT 1 FROM users WHERE id = $1', [recent.id])).rowCount).toBe(1);
    expect(
      (
        await pool.query(
          `SELECT 1 FROM attacks WHERE ip_hash IS NOT NULL AND started_at < now() - interval '90 days'`,
        )
      ).rowCount,
    ).toBe(0);
  });
});
