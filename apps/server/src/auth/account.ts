import type { Db } from '../db/pool';
import { leaveClan } from '../factions/service';
import { LB } from '../seasons/leaderboards';
import type { WorldServices } from '../world/services';

/**
 * Droits RGPD du joueur : export de ses données (art. 15 et 20) et effacement (art. 17).
 * Et la conservation limitée (art. 5) : purge régulière de ce qui n'est plus utile.
 */

/** Durée de conservation des données anti-triche (empreinte d'IP, rythme de jeu, actions brutes). */
export const ANTICHEAT_RETENTION_DAYS = 90;
/** Un compte invité sans session depuis ce délai est inaccessible (cookie perdu) : il est supprimé. */
export const ORPHAN_GUEST_DAYS = 30;

export const DELETED_NAME = 'Joueur supprimé';

/** Toutes les données personnelles du joueur, dans un format lisible et réutilisable (JSON). */
export async function exportAccount(db: Db, userId: string): Promise<Record<string, unknown>> {
  const one = async <T>(sql: string): Promise<T[]> =>
    (await db.query<T & object>(sql, [userId])).rows;
  const [user] = await one<Record<string, unknown>>(
    `SELECT id, kind, display_name, avatar_url, country_code, xp, energy, energy_at,
            created_at, last_seen_at, country_changed_at
     FROM users WHERE id = $1`,
  );
  return {
    exportedAt: new Date().toISOString(),
    about:
      'Données de ton compte CONQUEST (https://conquest.glsc.fr). Les données anti-triche (empreinte chiffrée de ' +
      `l'adresse IP, rythme de jeu) sont conservées ${ANTICHEAT_RETENTION_DAYS} jours et ne sont pas incluses : elles ` +
      'servent uniquement à détecter la triche. Questions : pro@glsc.fr.',
    account: user ?? null,
    linkedAccounts: await one('SELECT provider, created_at FROM oauth_accounts WHERE user_id = $1'),
    sessions: await one(
      'SELECT created_at, expires_at FROM sessions WHERE user_id = $1 ORDER BY created_at',
    ),
    faction:
      (
        await one(
          `SELECT f.kind, f.name, m.role, m.joined_at FROM faction_members m
         JOIN factions f ON f.id = m.faction_id WHERE m.user_id = $1`,
        )
      )[0] ?? null,
    attacks: await one(
      `SELECT a.id, a.started_at, a.submitted_at, a.status, c.name AS city, a.minigame, a.score, a.max_score,
              a.validated, a.supply_zone, a.points, a.xp, a.effect
       FROM attacks a JOIN cities c ON c.geonames_id = a.city_id
       WHERE a.user_id = $1 ORDER BY a.started_at`,
    ),
    captures: await one('SELECT created_at, payload FROM events WHERE user_id = $1 ORDER BY id'),
    seasonScores: await one(
      `SELECT s.name AS season, sc.points FROM season_scores sc JOIN seasons s ON s.id = sc.season_id
       WHERE sc.kind = 'player' AND sc.entity_id = $1::text ORDER BY s.id`,
    ),
    missionsClaimed: await one(
      'SELECT day, mission_id, claimed_at FROM mission_claims WHERE user_id = $1',
    ),
  };
}

/**
 * Supprime le compte et tout ce qui permet de relier une donnée au joueur. Ce qui reste est anonyme :
 * l'influence déjà posée sur la carte (propriété des factions), les points de sa faction, les captures du flux
 * (désormais signées « Joueur supprimé »).
 */
export async function deleteAccount(
  db: Db,
  world: WorldServices | undefined,
  userId: string,
): Promise<void> {
  const { rows } = await db.query<{ country_code: string | null; kind: string | null }>(
    `SELECT u.country_code, f.kind FROM users u
     LEFT JOIN faction_members m ON m.user_id = u.id LEFT JOIN factions f ON f.id = m.faction_id
     WHERE u.id = $1`,
    [userId],
  );
  const me = rows[0];
  if (!me) return;
  // Chef de clan : le clan passe au membre suivant (ou est dissous, ses villes reviennent à leur pays).
  if (me.kind === 'clan') {
    const { disbanded, clanId } = await leaveClan(db, userId);
    if (disbanded && world) await world.effects.onFactionDisbanded(clanId).catch(() => undefined);
  }
  const client = await db.connect();
  let seasons: number[];
  try {
    await client.query('BEGIN');
    seasons = (await client.query<{ id: number }>('SELECT id FROM seasons')).rows.map((r) => r.id);
    await client.query(`DELETE FROM season_scores WHERE kind = 'player' AND entity_id = $1::text`, [
      userId,
    ]);
    await client.query(
      `UPDATE events SET payload = jsonb_set(payload, '{by}', to_jsonb($2::text)) WHERE user_id = $1`,
      [userId, DELETED_NAME],
    );
    // Cascade : sessions, comptes liés, faction, attaques, anti-triche, missions ; événements détachés.
    await client.query('DELETE FROM users WHERE id = $1', [userId]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  // Classements chauds (Redis) : retirer le joueur de toutes les saisons.
  if (world) {
    const cc = me.country_code?.trim();
    const pipe = world.store.redis.pipeline();
    for (const s of seasons) {
      pipe.zrem(LB.players(s), userId);
      if (cc) pipe.zrem(LB.playersCountry(s, cc), userId);
    }
    await pipe.exec().catch(() => undefined);
  }
}

/**
 * Conservation limitée : efface les données anti-triche anciennes et supprime les comptes invités devenus
 * inaccessibles. Renvoie ce qui a été fait (pour les journaux). Par paquets, pour ne jamais bloquer la base.
 */
export async function purgePersonalData(
  db: Db,
  world: WorldServices | undefined,
): Promise<{ anonymizedAttacks: number; deletedGuests: number }> {
  const anon = await db.query(
    `UPDATE attacks SET ip_hash = NULL, fingerprint = NULL, input = NULL
     WHERE id IN (SELECT id FROM attacks
                  WHERE started_at < now() - make_interval(days => $1)
                    AND (ip_hash IS NOT NULL OR fingerprint IS NOT NULL OR input IS NOT NULL)
                  LIMIT 5000)`,
    [ANTICHEAT_RETENTION_DAYS],
  );
  const orphans = await db.query<{ id: string }>(
    `SELECT u.id FROM users u
     WHERE u.kind = 'guest' AND NOT u.is_bot AND u.created_at < now() - make_interval(days => $1)
       AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = u.id)
       AND NOT EXISTS (SELECT 1 FROM attacks a WHERE a.user_id = u.id
                       AND a.started_at > now() - make_interval(days => $1))
     LIMIT 200`,
    [ORPHAN_GUEST_DAYS],
  );
  for (const { id } of orphans.rows) await deleteAccount(db, world, id);
  return { anonymizedAttacks: anon.rowCount ?? 0, deletedGuests: orphans.rows.length };
}
