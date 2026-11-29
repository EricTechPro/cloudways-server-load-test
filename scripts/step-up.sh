#!/usr/bin/env bash
# Steps up the users and stops at the first step that fails.
#
#   BASE_URL=https://your-app-url ./scripts/step-up.sh 100 500 1000 2000 4000 6000 8000 10000
#
# Each step takes about 4.5 minutes. Set HOLD=1m RAMP=30s for a quick check.
set -u
cd "$(dirname "$0")/.."
ulimit -n 20000 2>/dev/null || true
K6=./bin/k6; command -v k6 >/dev/null && [ ! -x "$K6" ] && K6=k6
LABEL="${LABEL:-run}"
mkdir -p "results/$LABEL"
for users in "$@"; do
  out="results/$LABEL/users-$users.json"
  rm -f "$out"
  echo "--- $users users"
  "$K6" run --quiet --no-usage-report \
    -e BASE_URL="${BASE_URL:-http://localhost:3000}" -e USERS="$users" \
    -e HOLD="${HOLD:-3m}" -e RAMP="${RAMP:-1m}" -e MOCKS="${MOCKS:-1}" \
    -e OUT="$out" k6/users.js | tail -1
  # A step fails if k6 wrote no result, the rules failed, or no traffic got through.
  if ! grep -q '"pass":true' "$out" 2>/dev/null || grep -q '"requests":0,' "$out"; then
    echo "--- stopped: $users users failed. Last passing step is your limit."
    exit 1
  fi
done
echo "--- all steps passed"
