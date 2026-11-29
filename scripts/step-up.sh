#!/usr/bin/env bash
# Doubles the users until the server fails, like the reference video.
#
#   BASE_URL=https://your-app-url ./scripts/step-up.sh 10 50 100 200 1000 2000 4000
#
# Each step takes about 4.5 minutes. Set HOLD=1m RAMP=30s for a quick check.
set -u
cd "$(dirname "$0")/.."
ulimit -n 20000 2>/dev/null || true
K6=./bin/k6; command -v k6 >/dev/null && [ ! -x "$K6" ] && K6=k6
LABEL="${LABEL:-run}"
mkdir -p "results/$LABEL"
for users in "$@"; do
  echo "--- $users users"
  "$K6" run --quiet --no-usage-report \
    -e BASE_URL="${BASE_URL:-http://localhost:3000}" -e USERS="$users" \
    -e HOLD="${HOLD:-3m}" -e RAMP="${RAMP:-1m}" -e MOCKS="${MOCKS:-1}" \
    -e OUT="results/$LABEL/users-$users.json" k6/users.js | tail -1
done
