#!/bin/bash
set -e
pnpm install --frozen-lockfile
flock -x /tmp/stepup-validation.lock -c 'pnpm --filter db push-force'
