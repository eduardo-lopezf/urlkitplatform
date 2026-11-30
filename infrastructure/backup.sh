#!/usr/bin/env bash
# Daily copy of PostgreSQL (001/T110b; infrastructure/README.md, "Copias de seguridad"):
#
#   infrastructure/backup.sh
#
# Dumps the database without the data of the batches, encrypts it on the fly for BACKUP_CERT (no
# plain copy ever touches the disk) and deletes the expired copies of BACKUP_DIR. Both variables
# come from the environment or from .env. infrastructure/check-backup.sh checks it.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."

setting() { sed -n "s/^$1=//p" .env 2>/dev/null | tail -1; }
fail() { echo "backup: $1" >&2; exit 1; }
BACKUP_DIR=${BACKUP_DIR:-$(setting BACKUP_DIR)}
BACKUP_CERT=${BACKUP_CERT:-$(setting BACKUP_CERT)}
[ -n "$BACKUP_DIR" ] && [ -d "$BACKUP_DIR" ] || fail 'BACKUP_DIR must be an existing directory'

# docs/privacidad.md promises 30 days at most. Run daily, 29 days minus an hour (so that a copy does
# not survive one more day by a few seconds) never lets a copy reach them. It also runs when the copy
# fails: the promise does not depend on it.
partial=''
finish() {
  [ -z "$partial" ] || rm -f "$partial"
  find "$BACKUP_DIR" -maxdepth 1 -type f -name 'urlkit-*.dump.cms*' \
    -mmin +$((29 * 24 * 60 - 60)) -delete
}
trap finish EXIT

[ -n "$BACKUP_CERT" ] && [ -r "$BACKUP_CERT" ] || fail 'BACKUP_CERT must be a readable certificate'
# The private key must stay off the server: with it here, encrypting would protect nothing.
if grep -q 'PRIVATE KEY' "$BACKUP_CERT"; then fail 'BACKUP_CERT contains a private key'; fi

name="urlkit-$(date -u +%Y-%m-%dT%H%M%SZ).dump.cms"
partial="$BACKUP_DIR/$name.partial"
# AES-256-GCM: a copy that was altered or cut short does not decrypt.
docker compose exec -T postgres pg_dump -U urlkit --format=custom \
  --exclude-table-data=batches --exclude-table-data=batch_items urlkit </dev/null \
  | openssl cms -encrypt -binary -stream -aes-256-gcm -outform DER -recip "$BACKUP_CERT" \
    -out "$partial"
mv "$partial" "$BACKUP_DIR/$name"
echo "backup: $name"
