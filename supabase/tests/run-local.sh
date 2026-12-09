#!/usr/bin/env bash
# Apply schema + migrations to a throwaway local Postgres and run the
# client-write guard checks. Requires a local Postgres you can create DBs on.
# Usage: PGHOST=/path/to/socket ./supabase/tests/run-local.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${DB:-jt_guard_test}"
dropdb --if-exists "$DB"
createdb "$DB"
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f tests/supabase-stubs.sql
psql -q -d "$DB" -f schema.sql >/dev/null 2>&1
for f in $(ls migrations/*.sql | sort); do
  # Some early migrations re-create policies already in schema.sql; ignore those errors.
  psql -q -d "$DB" -f "$f" >/dev/null 2>&1 || true
done
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f tests/client-write-guards.sql 2>&1 | grep -E "PASS|FAIL|ERROR"
