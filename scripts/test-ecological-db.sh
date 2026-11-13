#!/usr/bin/env bash
# Fully isolated PostgreSQL fixture; never uses DATABASE_URL or Supabase secrets.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d /tmp/stepup-eco-pg.XXXXXX)"
cleanup() { pg_ctl -D "$tmp/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$tmp"; }
trap cleanup EXIT
initdb -D "$tmp/data" -A trust --no-locale -U eco_test >/dev/null
pg_ctl -D "$tmp/data" -l "$tmp/postgres.log" -o "-h '' -k $tmp -p 55439" start >/dev/null
psql=(psql -X -v ON_ERROR_STOP=1 -h "$tmp" -p 55439 -U eco_test -d postgres)
"${psql[@]}" -f scripts/test-fixtures/ecological-schema.sql >/dev/null
"${psql[@]}" -f supabase/migrations/20261112120000_organization_ecological_ieps.sql >/dev/null
"${psql[@]}" -f supabase/migrations/20261112160000_ecological_author_history.sql >/dev/null
"${psql[@]}" -f supabase/migrations/20261112170000_ecological_goal_progress.sql >/dev/null
"${psql[@]}" -f supabase/migrations/20261113150000_organization_ecological_document_deliveries.sql >/dev/null
"${psql[@]}" -f scripts/test-fixtures/ecological-isolation.sql
"${psql[@]}" -f scripts/test-fixtures/ecological-progress.sql
"${psql[@]}" -f scripts/test-fixtures/ecological-deliveries.sql
# Two simultaneous clients editing the same configuration from version zero:
# exactly one commits and the other receives the explicit stale-version error.
"${psql[@]}" -c "delete from organization_capability_overrides;" >/dev/null
call="select organization_ecological_work('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','2026','beginning','configuration','{\"expectedVersion\":0,\"environments\":[]}');"
"${psql[@]}" -c "begin; $call select pg_sleep(1); commit;" >"$tmp/first" 2>&1 &
first=$!
sleep 0.1
if "${psql[@]}" -c "$call" >"$tmp/second" 2>&1; then
  echo "Concurrent stale write was accepted"; exit 1
fi
wait "$first"
grep -q eco_stale "$tmp/second"
test "$("${psql[@]}" -Atc 'select version from organization_ecological_templates;')" = 1
echo "Isolated ecological PostgreSQL checks passed."
