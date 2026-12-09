#!/bin/bash
# Check the public admin site and, when it cannot reach the backend (502, 530, no answer), bring the pieces back and restart the tunnel.
#   scripts/admin-tunnel-watchdog.sh             check once; repair if needed
#   scripts/admin-tunnel-watchdog.sh --dry-run   say what it would do, change nothing
# Meant to run every 2 minutes from launchd (scripts/install-admin-watchdog.sh sets that up). Each run:
#   1. asks the site's backend route; 401 or 200 means all is well and nothing else happens
#   2. if this Mac has no internet (just woke up, wifi not back yet) it stops: a repair needs the network, and the next run retries
#   3. if the backend on :8000 is down, starts Colima and the procintel-api container, then waits for it, and looks at the site again
#   4. only if the site is still down: runs scripts/restart-admin-tunnel.sh (a new tunnel address, the Vercel setting updated, the site redeployed)
# (Installed by launchd it runs from a copy in ~/.procintel-demo/bin: macOS does not let background jobs read ~/Documents.)
# A repair runs at most once every 10 minutes, and never two at once. Everything it does is written to ~/.procintel-demo/admin-watchdog.log.
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
HERE="$(cd "$(dirname "$0")" && pwd)"   # the folder this script runs from: scripts/ in the repo, or ~/.procintel-demo/bin when installed
RUN="${PROCINTEL_RUN_DIR:-$HOME/.procintel-demo}"; mkdir -p "$RUN"
SITE="${PROCINTEL_ADMIN_SITE:-https://procintel-admin.vercel.app}"
LOG="$RUN/admin-watchdog.log"; LOCK="$RUN/admin-watchdog.lock"; STAMP="$RUN/admin-watchdog.last-repair"
DRY=0; [ "$1" = "--dry-run" ] && DRY=1
say() { echo "$(date '+%F %T') $*" | tee -a "$LOG"; }

code=$(curl -s -m 25 -o /dev/null -w '%{http_code}' "$SITE/api/backend/auth/me")
if [ "$code" = 401 ] || [ "$code" = 200 ]; then [ "$DRY" = 1 ] && echo "site is fine ($code)"; exit 0; fi
say "site answered '$code' (expected 401 or 200)"

if ! curl -s -m 8 -o /dev/null https://1.1.1.1 && ! curl -s -m 8 -o /dev/null https://www.cloudflare.com; then
  say "no internet on this Mac; will try again on the next run"; exit 0
fi
if [ -f "$STAMP" ] && [ $(( $(date +%s) - $(cat "$STAMP") )) -lt 600 ]; then say "repaired less than 10 minutes ago; waiting"; exit 0; fi
if [ "$DRY" = 1 ]; then
  echo "DRY RUN: would start Colima and procintel-api if :8000 is down, then run $HERE/restart-admin-tunnel.sh"
  [ "$(curl -s -m 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:8000/health)" = 200 ] && echo "(the backend on :8000 is up)" || echo "(the backend on :8000 is DOWN)"
  exit 0
fi
mkdir "$LOCK" 2>/dev/null || { say "another repair is running"; exit 0; }
trap 'rmdir "$LOCK"' EXIT
date +%s > "$STAMP"

up() { [ "$(curl -s -m 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:8000/health)" = 200 ]; }
if ! up; then
  say "backend on :8000 is down; starting Colima and the container"
  colima status > /dev/null 2>&1 || colima start >> "$LOG" 2>&1
  docker start procintel-api >> "$LOG" 2>&1
  for i in $(seq 1 30); do up && break; sleep 3; done
fi
up || { say "the backend still does not answer on :8000; giving up this run"; exit 1; }
# the tunnel may be fine and only the backend was down: look again before a restart that redeploys the site
code=$(curl -s -m 25 -o /dev/null -w '%{http_code}' "$SITE/api/backend/auth/me")
if [ "$code" = 401 ] || [ "$code" = 200 ]; then say "back to normal after starting the backend"; exit 0; fi

say "restarting the tunnel and redeploying the admin site"
bash "$HERE/restart-admin-tunnel.sh" >> "$LOG" 2>&1 && say "repaired" || say "the repair failed; see above"
