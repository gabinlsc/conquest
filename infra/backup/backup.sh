#!/usr/bin/env bash
# Sauvegarde de la base CONQUEST (Postgres = source de vérité ; Redis se reconstruit depuis elle).
# Lancé chaque nuit par /etc/cron.d/conquest-backup (installé par deploy.sh) ou à la main : deploy.sh backup.
#   - dump compressé (format custom de pg_dump) dans BACKUP_DIR, écrit d'abord en .part puis renommé :
#     un dump interrompu n'est jamais pris pour une sauvegarde valide ;
#   - vérifié (pg_restore --list) avant d'être gardé ;
#   - rotation : les BACKUP_KEEP_DAYS derniers jours sont conservés ;
#   - copie hors du serveur si BACKUP_REMOTE est défini dans .env (ex. backup@nas.example:/srv/conquest) :
#     rsync par SSH, avec une clé déjà autorisée sur la machine distante (aucun mot de passe demandé).
set -euo pipefail
INSTALL_DIR="${INSTALL_DIR:-/opt/conquest}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/conquest}"
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
COMPOSE=(docker compose --project-directory "$INSTALL_DIR")

umask 077
mkdir -p "$BACKUP_DIR"
stamp=$(date -u +%Y%m%d-%H%M%S)
out="$BACKUP_DIR/conquest-$stamp.dump"

# shellcheck disable=SC2016 # variables développées dans le conteneur
"${COMPOSE[@]}" exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' </dev/null >"$out.part"
"${COMPOSE[@]}" exec -T postgres pg_restore --list <"$out.part" >/dev/null
mv "$out.part" "$out"
find "$BACKUP_DIR" -name 'conquest-*.dump' -mtime +"$BACKUP_KEEP_DAYS" -delete
find "$BACKUP_DIR" -name 'conquest-*.dump.part' -mmin +120 -delete
echo "[conquest] sauvegarde : $out ($(du -h "$out" | cut -f1))"

remote=$(grep -s '^BACKUP_REMOTE=' "$INSTALL_DIR/.env" | cut -d= -f2- || true)
if [ -n "$remote" ]; then
  # Les fichiers supprimés localement par la rotation le sont aussi à distance : même historique des deux côtés.
  rsync -a --delete -e 'ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new' \
    --include 'conquest-*.dump' --exclude '*' "$BACKUP_DIR/" "$remote/"
  echo "[conquest] copie hors du serveur : $remote"
fi
