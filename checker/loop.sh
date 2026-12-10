#!/usr/bin/env bash
# Checks cinemastercard.az every 5 minutes, on the clock (:00, :05, :10 …),
# for about 5 h 45 min, then exits so the workflow can start the next run.
# After each check it publishes status.json to the `status` branch and, if
# presales just opened, sends a phone notification (when NTFY_TOPIC is set).
set -u
INTERVAL=${INTERVAL:-300}
END=$(( $(date +%s) + ${LOOP_SECONDS:-20700} ))
REMOTE=${STATUS_REMOTE:-"https://x-access-token:${GH_TOKEN}@github.com/${GITHUB_REPOSITORY}.git"}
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

notify() {
  local out=$1
  grep -q '^opened=' "$out" || return 0
  [ -n "${NTFY_TOPIC:-}" ] || return 0
  local url dates
  url=$(sed -n 's/^url=//p' "$out"); dates=$(sed -n 's/^dates=//p' "$out")
  curl -s -H "Title: Doomsday presales are OPEN" -H "Priority: urgent" -H "Tags: tada,movie_camera" \
    -H "Click: $url" -d "Tickets on sale at CinemaPlus for: $dates" "https://ntfy.sh/$NTFY_TOPIC" >/dev/null \
    && echo "Phone notification sent"
}

while :; do
  echo "== $(date -u +%H:%M:%S) UTC"
  out=$(mktemp)
  GITHUB_OUTPUT=$out node checker/check.mjs || echo "check failed, will retry next round"
  [ -f "$STATUS_FILE" ] && publish
  notify "$out"; rm -f "$out"

  now=$(date +%s)
  next=$(( (now / INTERVAL + 1) * INTERVAL ))
  [ "$next" -ge "$END" ] && break
  sleep $(( next - now ))
done
