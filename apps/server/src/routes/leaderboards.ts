import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { countryCodeSchema, type LeaderboardResponse, type MyRanks } from '@conquest/shared';
import { AppError } from '../http-error';
import { requireUser } from '../plugins/session';
import type { WorldServices } from '../world/services';

const querySchema = z.object({
  country: countryCodeSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});

export function registerLeaderboardRoutes(
  api: FastifyInstance,
  world: WorldServices | undefined,
): void {
  const need = (): WorldServices => {
    if (!world) throw new AppError(503, 'classements indisponibles', 'no_world');
    return world;
  };

  api.get('/season', async (_req, reply) => {
    reply.header('Cache-Control', 'public, max-age=10');
    return need().seasons.current();
  });

  api.get('/seasons', async (_req, reply) => {
    reply.header('Cache-Control', 'public, max-age=60');
    return need().seasons.past();
  });

  for (const board of ['players', 'nations', 'clans'] as const) {
    api.get(`/leaderboards/${board}`, async (req, reply): Promise<LeaderboardResponse> => {
      const w = need();
      const q = querySchema.parse(req.query);
      const season = await w.seasons.current();
      const { entries, total } = await w.leaderboards.top(season.id, board, {
        country: board === 'players' ? q.country : undefined,
        limit: q.limit,
        offset: q.offset,
      });
      reply.header('Cache-Control', 'public, max-age=5');
      return { season, entries, total };
    });
  }

  // Mes rangs dans chaque classement : nécessite une session.
  api.get('/leaderboards/me', async (req, reply): Promise<MyRanks> => {
    const w = need();
    const userId = requireUser(req);
    const season = await w.seasons.current();
    const { rows } = await w.leaderboards.db.query<{
      country_code: string | null;
      faction_id: number | null;
      kind: 'country' | 'clan' | null;
      name: string | null;
      nation_id: number | null;
      nation_name: string | null;
    }>(
      `SELECT u.country_code, m.faction_id, f.kind, f.name, n.id AS nation_id, n.name AS nation_name
       FROM users u
       LEFT JOIN faction_members m ON m.user_id = u.id LEFT JOIN factions f ON f.id = m.faction_id
       LEFT JOIN factions n ON n.kind = 'country' AND n.country_code = u.country_code
       WHERE u.id = $1`,
      [userId],
    );
    const me = rows[0];
    reply.header('Cache-Control', 'no-store');
    const cc = me?.country_code?.trim() ?? null;
    const lb = w.leaderboards;
    const [player, playerCountry, nation, clan] = await Promise.all([
      lb.rankOf(season.id, 'players', userId),
      cc ? lb.rankOf(season.id, 'players', userId, cc) : null,
      me?.nation_id ? lb.rankOf(season.id, 'nations', String(me.nation_id)) : null,
      me?.kind === 'clan' && me.faction_id
        ? lb.rankOf(season.id, 'clans', String(me.faction_id))
        : null,
    ]);
    return {
      player,
      playerCountry: playerCountry && cc ? { ...playerCountry, countryCode: cc } : null,
      nation:
        nation && me?.nation_id && me.nation_name
          ? { ...nation, id: me.nation_id, name: me.nation_name }
          : null,
      clan:
        clan && me?.faction_id && me.name ? { ...clan, id: me.faction_id, name: me.name } : null,
      factionKind: me?.kind ?? null,
      countryCode: cc,
    };
  });
}
