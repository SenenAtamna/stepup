#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")/.."
pnpm install --frozen-lockfile

# Drizzle push-force is only needed when its schema definition/config changes.
# Avoid queueing every code-only merge behind the long shared-Supabase test lock.
if git rev-parse --verify HEAD^ >/dev/null 2>&1 \
  && git diff --quiet HEAD^ HEAD -- lib/db/src/schema lib/db/drizzle.config.ts; then
  echo "No Drizzle schema changes; skipping database push."
  exit 0
fi

echo "Drizzle schema changes detected; waiting for the shared database validation lock."
flock -x -w 1500 /tmp/stepup-validation.lock pnpm --filter db push-force
