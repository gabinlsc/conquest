#!/usr/bin/env bash
# Restaure une sauvegarde : deploy.sh restore /var/backups/conquest/conquest-AAAAMMJJ-HHMMSS.dump
# Le serveur de jeu est arrêté, la base remplacée, l'état chaud (Redis) vidé : au redémarrage, le serveur le
# recharge depuis la base restaurée. Une sauvegarde de sécurité de l'état actuel est faite avant d'écraser.
set -euo pipefail
INSTALL_DIR="${INSTALL_DIR:-/opt/conquest}"
COMPOSE=(docker compose --project-directory "$INSTALL_DIR")
dump="${1:?usage : restore <fichier .dump>}"
[ -s "$dump" ] || { echo "[conquest] ERREUR : fichier introuvable ou vide : $dump" >&2; exit 1; }
"${COMPOSE[@]}" exec -T postgres pg_restore --list <"$dump" >/dev/null || {
  echo "[conquest] ERREUR : $dump n'est pas une sauvegarde valide." >&2
  exit 1
}

echo "[conquest] sauvegarde de sécurité de l'état actuel…"
bash "$(dirname "$0")/backup.sh"

echo "[conquest] arrêt du serveur de jeu…"
"${COMPOSE[@]}" stop server
echo "[conquest] restauration de $dump…"
# shellcheck disable=SC2016 # variables développées dans le conteneur
"${COMPOSE[@]}" exec -T postgres sh -c \
  'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner --single-transaction' <"$dump"
echo "[conquest] remise à zéro de l'état chaud (rechargé depuis la base au démarrage)…"
# shellcheck disable=SC2016
"${COMPOSE[@]}" exec -T redis sh -c 'redis-cli -a "$REDIS_PASSWORD" --no-auth-warning FLUSHALL' >/dev/null
"${COMPOSE[@]}" start server
echo "[conquest] restauration terminée."
