#!/usr/bin/env bash
# Checks infrastructure/backup.sh against the running PostgreSQL (001/T110b): the same script
# locally, in CI and on the VPS.
#
#   docker compose up -d postgres
#   infrastructure/check-backup.sh
#
# It encrypts for a throwaway key and writes to a temporary directory, so it needs neither the real
# private key nor the real copies. It restores into a throwaway database of the same server, which
# it always drops, and never writes to the real one. Exit code 1 if any check fails.
set -u
cd "$(dirname "$0")/.."

DB=urlkit_backup_check
TMP=$(mktemp -d)
FAILED=0
ok() { printf '  ✓ %s\n' "$1"; }
ko() { printf '  ✗ %s\n' "$1"; FAILED=1; }
pg() { docker compose exec -T postgres "$@"; }
psql_in() { pg psql -U urlkit -d "$1" -Atqc "$2"; }
cleanup() {
  pg dropdb -U urlkit --if-exists --force "$DB" >/dev/null 2>&1
  rm -rf "$TMP"
}
trap cleanup EXIT
# A file of the given age in days.
aged() { : >"$1" && perl -e 'utime time - $ARGV[0] * 86400, time - $ARGV[0] * 86400, $ARGV[1]' "$2" "$1"; }
decrypt() { openssl cms -decrypt -binary -inform DER -inkey "$TMP/key.pem" -in "$1"; }

mkdir "$TMP/copies"
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=check \
  -keyout "$TMP/key.pem" -out "$TMP/cert.pem" 2>/dev/null
backup() { BACKUP_DIR="$TMP/copies" BACKUP_CERT="$TMP/cert.pem" "$@" infrastructure/backup.sh; }

echo 'Copia'
aged "$TMP/copies/urlkit-2026-01-01T000000Z.dump.cms" 30
aged "$TMP/copies/urlkit-2026-01-02T000000Z.dump.cms" 28
aged "$TMP/copies/otro-fichero.txt" 400
backup env >/dev/null 2>"$TMP/err" && ok 'termina con código 0' || ko "falla: $(cat "$TMP/err")"
COPY=$(find "$TMP/copies" -name 'urlkit-*.dump.cms' -mmin -5 | head -1)
[ -n "$COPY" ] && [ -s "$COPY" ] && ok 'deja una copia' || { ko 'no hay ninguna copia'; COPY=$TMP/none; }
[ -n "$(find "$COPY" -perm 600 2>/dev/null)" ] && ok 'solo la lee su dueño (600)' || ko 'permisos de la copia'
grep -aq 'PGDMP' "$COPY" 2>/dev/null && ko 'la copia no está cifrada' || ok 'sin datos en claro'

echo 'Plazo de 30 días'
[ ! -e "$TMP/copies/urlkit-2026-01-01T000000Z.dump.cms" ] && ok 'borra la de 30 días' || ko 'conserva la de 30 días'
[ -e "$TMP/copies/urlkit-2026-01-02T000000Z.dump.cms" ] && ok 'conserva la de 28 días' || ko 'borró la de 28 días'
[ -e "$TMP/copies/otro-fichero.txt" ] && ok 'no toca otros ficheros' || ko 'borró un fichero ajeno'

echo 'Restauración'
if decrypt "$COPY" >"$TMP/plain.dump" 2>/dev/null; then ok 'se descifra con la clave privada'; else ko 'no se descifra'; fi
LIST=$(pg pg_restore --list <"$TMP/plain.dump" 2>/dev/null)
echo "$LIST" | grep -q 'TABLE DATA public history_entries' && ok 'lleva el historial' || ko 'sin el historial'
echo "$LIST" | grep -qE 'TABLE DATA public (batches|batch_items)' && ko 'lleva datos de los lotes' || ok 'sin datos de los lotes'
pg createdb -U urlkit "$DB" >/dev/null 2>&1
if pg pg_restore -U urlkit -d "$DB" --exit-on-error <"$TMP/plain.dump" 2>"$TMP/err"; then
  ok 'se restaura en una base vacía'
else
  ko "no se restaura: $(head -1 "$TMP/err")"
fi
# Tables that change little: the counts must match. usage_daily moves with every request.
for t in kysely_migration organizations api_keys accounts history_entries subscriptions; do
  a=$(psql_in urlkit "select count(*) from $t" 2>/dev/null)
  b=$(psql_in "$DB" "select count(*) from $t" 2>/dev/null)
  [ -n "$a" ] && [ "$a" = "$b" ] && ok "$t: $b filas, las mismas" || ko "$t: ${a:-?} filas y ${b:-?} restauradas"
done

echo 'Fallos'
cp "$COPY" "$TMP/bad" 2>/dev/null
printf 'XXXX' | dd of="$TMP/bad" bs=1 seek=2000 conv=notrunc 2>/dev/null
decrypt "$TMP/bad" >/dev/null 2>&1 && ko 'una copia alterada se descifra' || ok 'una copia alterada no se descifra'
n=$(find "$TMP/copies" -name 'urlkit-*' | wc -l)
aged "$TMP/copies/urlkit-2026-01-01T000000Z.dump.cms" 30
# A pg_dump that dies halfway: it has already written something, so the copy looks like one.
mkdir "$TMP/bin"
printf '#!/bin/sh\necho PGDMP-partial\nexit 1\n' >"$TMP/bin/docker"
chmod +x "$TMP/bin/docker"
backup env PATH="$TMP/bin:$PATH" >/dev/null 2>&1 && ko 'un volcado a medias termina con código 0' || ok 'un volcado a medias termina con error'
[ "$(find "$TMP/copies" -name 'urlkit-*' | wc -l)" -eq "$n" ] && ok '…sin dejar una copia a medias, y borrando igualmente las vencidas' || ko 'deja restos tras un fallo, o no borra las vencidas'
cat "$TMP/key.pem" >>"$TMP/cert.pem"
backup env >/dev/null 2>&1 && ko 'acepta una clave privada en el servidor' || ok 'rechaza un certificado con su clave privada'

echo
[ "$FAILED" -eq 0 ] && echo 'Todo correcto.' || echo 'Hay comprobaciones fallidas.'
exit "$FAILED"
