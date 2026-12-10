#!/usr/bin/env bash
# Checks cinemastercard.az every 5 minutes, on the clock (:00, :05, :10 …),
# for about 5 h 45 min, then exits so the workflow can start the next run.
# After each check it publishes status.json to the `status` branch and, if
# presales just opened, sends a push notification to every registered device.
set -u
INTERVAL=${INTERVAL:-300}
END=$(( $(date +%s) + ${LOOP_SECONDS:-20700} ))
REMOTE=${STATUS_REMOTE:-"https://x-access-token:${GH_TOKEN:-}@github.com/${GITHUB_REPOSITORY:-}.git"}
export STATUS_FILE=${STATUS_FILE:-$PWD/status.json}

publish() {
  local dir; dir=$(mktemp -d)
  cp "$STATUS_FILE" "$dir/status.json"
  ( cd "$dir" && git init -q -b status && git add status.json \
    && git -c user.name=presale-bot -c user.email=presale-bot@users.noreply.github.com \
         commit -q -m "Status $(date -u +%Y-%m-%dT%H:%M:%SZ)" )
  for i in 1 2 3; do
    git -C "$dir" push -q -f "$REMOTE" status && break
    echo "push failed, retrying ($i)"; sleep $(( i * 5 ))
  done
  rm -rf "$dir"
}

send_push() { # title, message, click-url
  for i in 1 2 3 4 5; do
    node checker/push.mjs send "$1" "$2" "$3" && return 0
    echo "push failed, retrying ($i)"; sleep $(( i * 10 ))
  done
  echo "::error::Could not send the push notification"
  return 1
}

notify() {
  local out=$1
  grep -q '^opened=' "$out" || return 0
  local url dates
  url=$(sed -n 's/^url=//p' "$out"); dates=$(sed -n 's/^dates=//p' "$out")
  PENDING_PUSH=("Doomsday presales are OPEN" "Tickets are on sale at CinemaPlus for: $dates. Tap to buy." "$url")
}

if [ -n "${TEST_PUSH:-}" ]; then
  send_push "Doomsday tracker: test" "Notifications work. You'll get one like this the moment presales open." \
    "https://cinemastercard.az/en/coming-soon/avengers-doomsday/"
  exit $?
fi

# An alert that could not be sent yet is retried every round until it goes through.
PENDING_PUSH=()

while :; do
  echo "== $(date -u +%H:%M:%S) UTC"
  out=$(mktemp)
  GITHUB_OUTPUT=$out node checker/check.mjs || echo "check failed, will retry next round"
  [ -f "$STATUS_FILE" ] && publish
  notify "$out"; rm -f "$out"
  if [ ${#PENDING_PUSH[@]} -gt 0 ] && send_push "${PENDING_PUSH[@]}"; then PENDING_PUSH=(); fi

  now=$(date +%s)
  next=$(( (now / INTERVAL + 1) * INTERVAL ))
  [ "$next" -ge "$END" ] && break
  sleep $(( next - now ))
done
