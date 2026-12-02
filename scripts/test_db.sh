#!/usr/bin/env bash
# Teste la migration Supabase sur un PostgreSQL local jetable (PostgreSQL 15+).
# Usage : scripts/test_db.sh   (nécessite initdb, pg_ctl et psql dans le PATH)
set -euo pipefail
cd "$(dirname "$0")/.."

DIR="$(mktemp -d)"
trap 'pg_ctl -D "$DIR/data" stop -m fast >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT

initdb -D "$DIR/data" -A trust -U postgres >/dev/null
pg_ctl -D "$DIR/data" -o "-k $DIR -c listen_addresses=" -l "$DIR/log" -w start >/dev/null

P=(psql -h "$DIR" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -t)
"${P[@]}" -f supabase/tests/supabase_stub.sql
for f in supabase/migrations/*.sql; do "${P[@]}" -f "$f"; done
"${P[@]}" -f supabase/seed.sql
"${P[@]}" -f supabase/seed.sql   # le seed doit pouvoir être rejoué
"${P[@]}" -f supabase/tests/security_test.sql 2>&1 \
  | grep -E 'ok —|ÉCHEC|ERROR|TOUS LES TESTS' | sed 's/^psql:[^ ]* NOTICE:  //'
