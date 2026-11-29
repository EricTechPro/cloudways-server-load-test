#!/usr/bin/env bash
# Steps up the users and stops at the first step that fails.
#
#   BASE_URL=https://your-app-url ./scripts/step-up.sh 100 500 1000 2000 4000 6000 8000 10000
#
# Each step takes about 4.5 minutes. Set HOLD=1m RAMP=30s for a quick check.
set -u
cd "$(dirname "$0")/.."

if [ $# -eq 0 ]; then
  echo "Give the user counts to test, for example: bash scripts/step-up.sh 100 500 1000"
  exit 1
fi

# Each fake user needs its own login token from `npm run tokens`.
if [ ! -f k6/tokens.json ]; then
  echo "No login tokens yet. Run: npm run tokens"
  exit 1
fi
TOKENS=$(node -e 'console.log(require("./k6/tokens.json").length)')
for users in "$@"; do
  if ! [[ "$users" =~ ^[0-9]+$ ]] || [ "$users" -lt 1 ]; then
    echo "\"$users\" is not a user count. Use whole numbers like 100 500 1000."
    exit 1
  fi
  if [ "$users" -gt "$TOKENS" ]; then
    echo "$users users needs $users tokens, but there are $TOKENS. Run: TOKENS=$users npm run tokens"
    exit 1
  fi
done

# Every fake user holds a network connection open, so allow plenty.
ulimit -n 65536 2>/dev/null || ulimit -n 20000 2>/dev/null || true
K6=./bin/k6; command -v k6 >/dev/null && [ ! -x "$K6" ] && K6=k6
LABEL="${LABEL:-run}"
mkdir -p "results/$LABEL"
URL="${BASE_URL:-http://localhost:3000}"
REST="${REST:-60}"
echo "Testing $URL with: $*"

# Make sure the server is up and finished loading its data before a step.
health_check() {
  for _ in $(seq 1 30); do
    if curl -fsS -m 10 "$URL/health" 2>/dev/null | grep -q '"seeding":false'; then return 0; fi
    sleep 10
  done
  echo "--- stopped: $URL/health is not ready. Check the server is running."
  exit 1
}

first=1
for users in "$@"; do
  # Let the server settle between steps so each one starts fresh.
  if [ "$first" -eq 0 ] && [ "$REST" -gt 0 ]; then
    echo "--- resting ${REST}s before next step"
    sleep "$REST"
  fi
  first=0
  health_check
  out="results/$LABEL/users-$users.json"
  rm -f "$out"
  echo "--- $users users"
  "$K6" run --quiet --no-usage-report \
    -e BASE_URL="$URL" -e USERS="$users" \
    -e HOLD="${HOLD:-3m}" -e RAMP="${RAMP:-1m}" -e MOCKS="${MOCKS:-1}" \
    -e OUT="$out" k6/users.js | tail -1
  # A step fails if k6 wrote no result, the rules failed, or no traffic got through.
  if ! grep -q '"pass":true' "$out" 2>/dev/null || grep -q '"requests":0,' "$out"; then
    echo "--- stopped: $users users failed. Last passing step is your limit."
    exit 1
  fi
done
echo "--- all steps passed"
