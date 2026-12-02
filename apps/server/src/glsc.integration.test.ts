import type { LightMyRequestResponse } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  reflexGame,
  type AttackResult,
  type AttackStartResponse,
  type MeResponse,
  type ReflexInput,
  type ReflexParams,
} from '@conquest/shared';
import { buildApp } from './app';
import { importGeonames } from './geonames/import';
import { FIXTURE_ADMIN1, FIXTURE_CITIES, FIXTURE_COUNTRIES } from './geonames/fixtures';
import type { GameRecord } from './glsc/results';
import { K } from './world/store';
import { createTestWorld, testEnv } from './test-helpers';

/**
 * Profils communs des jeux de glsc.fr (cookie glsc_sid vérifié par un faux service de profils) et résultats écrits
 * pour les classements de games.glsc.fr. Nécessite TEST_DATABASE_URL et TEST_REDIS_URL.
 */
const dbUrl = process.env['TEST_DATABASE_URL'];
const redisUrl = process.env['TEST_REDIS_URL'];
const SANT_CUGAT = 3128760;
const PROFILES = 'http://profiles.test:3301';

describe.skipIf(!dbUrl || !redisUrl)('profils et classements de glsc.fr', () => {
  const pool = new pg.Pool({ connectionString: dbUrl });
  let world: Awaited<ReturnType<typeof createTestWorld>>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  const records: GameRecord[] = [];

  // Faux service de profils : sid -> profil ; pseudos réservés ; panne simulable.
  const profiles = new Map<string, { pid: string; name: string }>();
  let profilesDown = false;
  const fetchImpl = ((input: string | URL | Request, init?: RequestInit) => {
    const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (u !== `${PROFILES}/identify`) return Promise.reject(new Error(`appel inattendu : ${u}`));
    if (profilesDown) return Promise.reject(new Error('ECONNREFUSED'));
    const body = JSON.parse(init?.body as string) as { cookie: string; name: string };
    const p = profiles.get(body.cookie.replace(/^glsc_sid=/, ''));
    if (p) return Promise.resolve(Response.json(p));
    const reserved = [...profiles.values()].some(
      (x) => x.name.toLowerCase() === body.name.toLowerCase(),
    );
    return Promise.resolve(Response.json({ pid: null, guestNameOk: !reserved }));
  }) as typeof fetch;

  beforeAll(async () => {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await importGeonames(pool, {
      cities: FIXTURE_CITIES,
      countries: FIXTURE_COUNTRIES,
      admin1: FIXTURE_ADMIN1,
    });
    world = await createTestWorld(pool, redisUrl!, { results: (r) => records.push(r) });
    app = await buildApp(testEnv({ PROFILES_URL: PROFILES }), { db: pool, world, fetchImpl });
  });
  afterAll(async () => {
    await app.close();
    world.store.redis.disconnect();
    await pool.end();
  });

  let n = 0;
  const sid = (i: number) => `sid${i}`.padEnd(43, 'x');
  interface Browser {
    ip: string;
    cookies: Record<string, string>;
    call: (
      m: 'GET' | 'POST' | 'PATCH',
      path: string,
      payload?: unknown,
    ) => Promise<LightMyRequestResponse>;
    me: () => Promise<MeResponse>;
  }
  function browser(glscSid?: string): Browser {
    const ip = `10.7.${Math.floor(n / 250)}.${(n++ % 250) + 1}`;
    const cookies: Record<string, string> = glscSid ? { glsc_sid: glscSid } : {};
    const b: Browser = {
      ip,
      cookies,
      call: async (method, path, payload) => {
        const res = await app.inject({
          method,
          url: `/api${path}`,
          headers: { 'x-forwarded-for': ip, 'accept-language': 'fr-FR,fr;q=0.9' },
          cookies,
          ...(payload === undefined ? {} : { payload: payload as object }),
        });
        const sess = res.cookies.find((c) => c.name === 'conquest_sid');
        if (sess) cookies['conquest_sid'] = sess.value;
        return res;
      },
      me: async () => (await b.call('GET', '/me')).json<MeResponse>(),
    };
    return b;
  }

  describe('connexion par le profil', () => {
    it('connecte automatiquement un navigateur déjà connecté à son profil glsc.fr', async () => {
      profiles.set(sid(1), { pid: 'aaaaaaaaaaaaaaa1', name: 'Gabin' });
      const b = browser(sid(1));
      const me = await b.me();
      expect(me.user?.displayName).toBe('Gabin');
      expect(me.glsc).toEqual({ linked: true, profileUrl: 'https://games.glsc.fr/profil/' });
      expect(b.cookies['conquest_sid']).toBeTruthy();
      // Même compte à la visite suivante, et depuis un autre navigateur connecté au même profil.
      const again = await b.me();
      expect(again.user?.id).toBe(me.user?.id);
      expect((await browser(sid(1)).me()).user?.id).toBe(me.user?.id);
    });

    it('garde la progression d’un invité qui se connecte ensuite à son profil', async () => {
      const b = browser();
      const guest = (
        await b.call('POST', '/auth/guest', { countryCode: 'FR', displayName: 'Zoé' })
      ).json<MeResponse>();
      expect(guest.glsc?.linked).toBe(false);
      profiles.set(sid(2), { pid: 'aaaaaaaaaaaaaaa2', name: 'Zoe42' });
      b.cookies['glsc_sid'] = sid(2);
      const me = await b.me();
      expect(me.user).toMatchObject({
        id: guest.user!.id,
        kind: 'oauth',
        displayName: 'Zoe42',
        countryCode: 'FR',
      });
      expect(me.glsc?.linked).toBe(true);
    });

    it('suit le pseudo du profil et refuse de le changer ici', async () => {
      const b = browser(sid(2));
      profiles.set(sid(2), { pid: 'aaaaaaaaaaaaaaa2', name: 'Zoé la Reine' });
      expect((await b.me()).user?.displayName).toBe('Zoé la Reine');
      const res = await b.call('PATCH', '/me', { displayName: 'Autre' });
      expect(res.statusCode).toBe(409);
      expect(res.json<{ code: string }>().code).toBe('name_from_profile');
    });

    it('interdit à un invité de prendre le pseudo d’un profil', async () => {
      const res = await browser().call('POST', '/auth/guest', {
        countryCode: 'FR',
        displayName: 'gabin',
      });
      expect(res.statusCode).toBe(409);
      expect(res.json<{ code: string }>().code).toBe('name_reserved');
      const ok = await browser().call('POST', '/auth/guest', {
        countryCode: 'FR',
        displayName: 'Martin',
      });
      expect(ok.statusCode).toBe(201);
    });

    it('reste jouable en invité si le service de profils est en panne', async () => {
      profilesDown = true;
      try {
        const b = browser(sid(1));
        expect((await b.me()).user).toBeNull();
        const res = await b.call('POST', '/auth/guest', {
          countryCode: 'DE',
          displayName: 'Gabin',
        });
        expect(res.statusCode).toBe(201);
      } finally {
        profilesDown = false;
      }
    });
  });

  describe('résultats pour le classement', () => {
    const humanInput = (seed: string): ReflexInput => ({
      clicks: reflexGame.generate(seed).targets.map((t, i) => ({
        t: t.appearAt + 300 + ((i * 37) % 120),
        x: t.x + t.radius * 0.2 * (((i * 13) % 7) / 7 - 0.5),
        y: t.y,
      })),
    });
    async function play(b: Browser, cityId: number) {
      await pool.query(`UPDATE attacks SET started_at = started_at - interval '10 seconds'`);
      const started = await b.call('POST', '/attacks', { cityId, minigame: 'reflex' });
      expect(started.statusCode, started.body).toBe(201);
      const start = started.json<AttackStartResponse<ReflexParams>>();
      await pool.query(
        `UPDATE attacks SET started_at = now() - interval '31 seconds' WHERE id = $1`,
        [start.attackId],
      );
      const submit = () =>
        b.call('POST', `/attacks/${start.attackId}/submit`, { input: humanInput(start.seed) });
      return { res: (await submit()).json<AttackResult>(), submit };
    }

    it('écrit une ligne par attaque (avec le profil), une seule fois, gagnée quand la ville tombe', async () => {
      const es = (
        await pool.query<{ id: number }>(`SELECT id FROM factions WHERE slug = 'country:es'`)
      ).rows[0]!.id;
      await world.store.redis.del(K.city(SANT_CUGAT));
      await world.store.redis.hset(K.owners, SANT_CUGAT, es);
      records.length = 0;

      const b = browser(sid(1));
      await b.me();
      const first = await play(b, SANT_CUGAT);
      expect(first.res.validated).toBe(true);
      await expect.poll(() => records.length).toBe(1);
      expect(records[0]).toMatchObject({
        v: 1,
        game: 'conquest',
        mode: 'reflex',
        players: [
          {
            name: 'Gabin',
            pid: 'aaaaaaaaaaaaaaa1',
            bot: false,
            rank: 1,
            won: first.res.effect!.captured,
          },
        ],
      });
      // Renvoyer la même partie (réseau coupé côté client) n'ajoute rien.
      await first.submit();
      await new Promise((r) => setTimeout(r, 100));
      expect(records).toHaveLength(1);

      let captured = first.res.effect!.captured;
      for (let i = 0; i < 6 && !captured; i++)
        captured = (await play(b, SANT_CUGAT)).res.effect!.captured;
      expect(captured).toBe(true);
      await expect.poll(() => records.some((r) => r.players[0]!.won)).toBe(true);
    });

    it('n’écrit rien pour un invité au pseudo tiré au hasard, mais compte un invité qui a choisi son pseudo', async () => {
      records.length = 0;
      const anon = browser();
      await anon.call('POST', '/auth/guest', { countryCode: 'JP' });
      await play(anon, SANT_CUGAT);
      const named = browser();
      await named.call('POST', '/auth/guest', { countryCode: 'JP', displayName: 'Kenji' });
      await play(named, SANT_CUGAT);
      await expect.poll(() => records.length).toBe(1);
      expect(records[0]!.players[0]).toMatchObject({ name: 'Kenji', bot: false });
      expect(records[0]!.players[0]).not.toHaveProperty('pid');
    });
  });
});
