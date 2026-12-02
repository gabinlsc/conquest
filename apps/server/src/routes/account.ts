import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { deleteAccount, exportAccount } from '../auth/account';
import { SESSION_COOKIE } from '../auth/session';
import type { Db } from '../db/pool';
import { AppError } from '../http-error';
import { requireUser } from '../plugins/session';
import type { WorldServices } from '../world/services';

/** Mes données (RGPD) : export JSON téléchargeable et suppression définitive du compte. */
export function registerAccountRoutes(
  api: FastifyInstance,
  { db, world }: { db: Db; world: WorldServices | undefined },
): void {
  api.get(
    '/me/export',
    { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } },
    async (req, reply) => {
      const data = await exportAccount(db, requireUser(req));
      return reply
        .header('Cache-Control', 'no-store')
        .header('Content-Disposition', 'attachment; filename="conquest-mes-donnees.json"')
        .send(data);
    },
  );

  // Confirmation explicite (le pseudo exact) : un clic malheureux ne supprime rien.
  api.delete(
    '/me',
    { config: { rateLimit: { max: 5, timeWindow: '1 hour' } } },
    async (req, reply) => {
      const userId = requireUser(req);
      const { confirm } = z.object({ confirm: z.string().max(64) }).parse(req.body ?? {});
      const { rows } = await db.query<{ display_name: string }>(
        'SELECT display_name FROM users WHERE id = $1',
        [userId],
      );
      if (!rows[0] || confirm.trim() !== rows[0].display_name) {
        throw new AppError(422, 'tape ton pseudo exact pour confirmer', 'confirm_mismatch');
      }
      await deleteAccount(db, world, userId);
      void reply.clearCookie(SESSION_COOKIE, { path: '/' });
      return reply.code(204).send();
    },
  );
}
