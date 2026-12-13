#!/usr/bin/env bash
# Tests the workspaces migration on a throwaway local Postgres 16 cluster:
# loads a copy of the live tables, policies and grants (fixture.sql), runs the
# migration, checks backfill and RLS as anon and as each role (tests.sql), then
# runs the migration again to check it refuses. Run as root on a machine with
# postgresql-16 installed: bash supabase/tests/workspaces/run.sh
# With --keep the cluster stays up afterwards and its URL is printed, for
# server/test/workspaceStorePg.test.js (WORKSPACES_TEST_PG_URL).
set -e
S="$(cd "$(dirname "$0")" && pwd)"
M="$S/../../migrations/20261213000000_workspaces.sql"
B=/usr/lib/postgresql/16/bin; W=$(mktemp -d); D=$W/data
chown postgres "$W"
su postgres -c "$B/initdb -D $D -A trust >/dev/null"
su postgres -c "$B/pg_ctl -D $D -o '-p 54329 -k $W' -l $W/pg.log start >/dev/null"
KEEP=$([ "${1:-}" = --keep ] && echo 1 || true)
[ -n "$KEEP" ] || trap "su postgres -c '$B/pg_ctl -D $D stop -m fast >/dev/null'; rm -rf $W" EXIT
P="psql -h $W -p 54329 -U postgres -q -v ON_ERROR_STOP=1"
$P -c "CREATE DATABASE t" >/dev/null
$P -d t -f "$S/fixture.sql" >/dev/null
$P -d t -f "$M"
OUT=$($P -d t -f "$S/tests.sql" 2>&1 || true)
echo "$OUT" | grep -E "ok |FAIL|ERROR|PASSED"
echo "$OUT" | grep -q "ALL TESTS PASSED" || exit 1
echo "--- a second run must refuse:"
if $P -d t -f "$M" >/dev/null 2>&1; then echo "FAIL second run was not refused"; exit 1; fi
echo "ok  second run refused"
if [ -n "$KEEP" ]; then echo "kept: postgresql://postgres@localhost:54329/t?host=$W"; fi
