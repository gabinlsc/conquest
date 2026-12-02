import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/pool';
import { AppError } from '../http-error';
import { requireUser } from '../plugins/session';
import { claimMission, getProgress } from '../progression/service';
import type { WorldServices } from '../world/services';
import { supplyOf } from '../world/supply';

export function registerProgressRoutes(
  api: FastifyInstance,
  { db, world }: { db: Db; world: WorldServices | undefined },
): void {
  /** Niveau, énergie et missions du jour du joueur connecté. */
  api.get('/progress', async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    return getProgress(db, requireUser(req));
  });

  api.post<{ Params: { id: string } }>(
    '/progress/missions/:id/claim',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (req) => {
      const id = z
        .string()
        .regex(/^[a-z_]+-\d+(-[a-z]+)?$/)
        .parse(req.params.id);
      return claimMission(db, requireUser(req), id);
    },
  );

  /** Ravitaillement d'une ville pour le joueur connecté (affiché avant d'attaquer). */
  api.get<{ Params: { cityId: string } }>('/supply/:cityId', async (req, reply) => {
    const userId = requireUser(req);
    reply.header('Cache-Control', 'no-store');
    const cityId = z.coerce.number().int().positive().parse(req.params.cityId);
    if (!world) throw new AppError(503, 'monde indisponible');
    const { rows } = await db.query<{ faction_id: number | null; country_code: string | null }>(
      `SELECT m.faction_id, u.country_code FROM users u
       LEFT JOIN faction_members m ON m.user_id = u.id WHERE u.id = $1`,
      [userId],
    );
    const me = rows[0];
    if (!me?.faction_id) throw new AppError(409, 'rejoins d’abord une faction', 'no_faction');
    if (!world.geo.get(cityId)) throw new AppError(404, 'ville introuvable', 'unknown_city');
    return supplyOf(world, {
      cityId,
      factionId: me.faction_id,
      homeCountry: me.country_code?.trim() ?? null,
    });
  });
}
