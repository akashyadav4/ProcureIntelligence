#!/usr/bin/env bash
# PRISM without Docker (macOS, Linux, WSL). Windows without WSL: scripts\native.ps1. The Docker way is scripts/stack.sh.
#
#   scripts/native.sh setup [--full]   install what is needed: Python packages; with --full also the admin app and the
#                                              frontend (npm install and build)
#   scripts/native.sh up [--full]      start everything as plain processes and wait until the API answers
#   scripts/native.sh intake on|off|status   start / pause / show the data build from the live World Bank APIs
#   scripts/native.sh status | logs [api|admin|frontend] | password | down
#
# Needs: Python 3.13, and for --full Node.js 20.9 or later. The only downloads are packages (pypi.org, registry.npmjs.org).
# No AI model is installed or started here: all of them, the decision model included, are set in the admin app (Settings, Models).
# Storage is DuckDB files in backend/data: no Postgres, no Qdrant.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
BACKEND="$ROOT/backend"
NATIVE="$ROOT/.native"
RUN="$NATIVE/run"; LOGS="$NATIVE/logs"
API_PORT="${PRISM_API_PORT:-8100}"; ADMIN_PORT="${PRISM_ADMIN_PORT:-3100}"; FRONTEND_PORT="${PRISM_FRONTEND_PORT:-3000}"
PY="$BACKEND/.venv/bin/python"
cmd="${1:-up}"; full=0; [ "${2:-}" = "--full" ] && full=1
mkdir -p "$RUN" "$LOGS" "$NATIVE/cache"
# Isolation: everything this script installs or caches stays inside the PRISM folder (.native/, backend/.venv, node_modules),
# nothing goes to the system or the home folder. Deleting the folder removes it all.
export PIP_CACHE_DIR="$NATIVE/cache/pip" npm_config_cache="$NATIVE/cache/npm" XDG_CACHE_HOME="$NATIVE/cache" UV_CACHE_DIR="$NATIVE/cache/uv" \
  PIP_DISABLE_PIP_VERSION_CHECK=1 NEXT_TELEMETRY_DISABLED=1

say() { printf '%s\n' "$*"; }
die() { printf '%s\n' "$*" >&2; exit 1; }

[ -d "$NATIVE/tools/node/bin" ] && export PATH="$NATIVE/tools/node/bin:$PATH"   # the private Node.js that install.sh may have installed

find_python() {   # a Python 3.13: on the PATH, or the private one that install.sh may have installed
  for c in python3.13 python3 python "$(cat "$NATIVE/tools/python-path" 2>/dev/null || true)"; do
    [ -n "$c" ] || continue
    if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(0 if sys.version_info[:2] == (3, 13) else 1)' 2>/dev/null; then command -v "$c"; return 0; fi
  done
  return 1
}

need_node() {
  command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1 || die "Node.js 20.9 or later is needed for --full (https://nodejs.org: the LTS zip or installer; no administrator rights needed for the zip)."
  node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>20||(a===20&&b>=9)?0:1)' || die "Node.js is too old ($(node -v)); 20.9 or later is needed."
}

secret() { LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 24 || true; }
value() { grep -E "^$1=" "$BACKEND/.env" | head -1 | cut -d= -f2-; }
fill() {   # set KEY=value when it is empty; add the line when an older .env has none
  [ -n "$(value "$1")" ] && return 0
  if grep -q "^$1=" "$BACKEND/.env"; then tmp=$(mktemp); sed "s|^$1=.*|$1=$2|" "$BACKEND/.env" > "$tmp" && cat "$tmp" > "$BACKEND/.env" && rm -f "$tmp"
  else printf '%s=%s\n' "$1" "$2" >> "$BACKEND/.env"; fi
}

ensure_env() {
  [ -f "$BACKEND/.env" ] || cp "$BACKEND/.env.stack.example" "$BACKEND/.env"
  fill PROCINTEL_ADMIN_PASSWORD "$(secret)"; fill PROCINTEL_API_TOKEN "$(secret)$(secret)"
  chmod 600 "$BACKEND/.env" 2>/dev/null || true
}

load_env() {   # the settings of backend/.env, plus what a native run needs
  set -a; . "$BACKEND/.env"; set +a
  export PROCINTEL_INTAKE_DEFAULT="${PROCINTEL_INTAKE_DEFAULT:-off}" PROCINTEL_JOBS=1
  export PROCINTEL_COOKIE_SECURE="${PROCINTEL_COOKIE_SECURE:-0}"   # plain http on this machine
  export PROCINTEL_DOCS="${PROCINTEL_DOCS:-off}"   # the /docs page loads Swagger from an outside service (jsDelivr); the admin app lists the endpoints itself
  export PYTHONPATH="$BACKEND/src"
}

show_login() {   # the "ready" box: both addresses, the admin login, and what to do next, in plain words
  [ -f "$BACKEND/.env" ] || die "Not set up yet: run up first."
  local ff=""; { [ "$full" = 1 ] || pid_alive admin; } && ff=" --full"
  say ""
  say "=============================================================="
  say " PRISM IS READY.  Please copy this now:"
  say ""
  if [ -n "$ff" ]; then
    say "   Admin page   http://127.0.0.1:$ADMIN_PORT"
    say "      Username  $(value PROCINTEL_ADMIN_USER)"
    say "      Password  $(value PROCINTEL_ADMIN_PASSWORD)"
    say ""
    say "   The app      http://127.0.0.1:$FRONTEND_PORT"
  else
    say "   Only the backend is running (the admin page and the app start with --full)."
    say "   Backend      http://127.0.0.1:$API_PORT"
    say "      Username  $(value PROCINTEL_ADMIN_USER)"
    say "      Password  $(value PROCINTEL_ADMIN_PASSWORD)"
  fi
  say ""
  say " WHAT TO DO NEXT (the first time only)"
  say "   1. Open the admin page and sign in with the username and password above."
  say "   2. Go to Settings, then Models. Enter your AI models (answer, search, check, and the decision model endpoint if you have one)."
  say "      Do the search model first: it cannot be changed once data is loaded."
  say "   3. Go to the Data page and switch data intake on. PRISM then loads the World Bank data."
  say "      This takes a while. You can watch it on the Jobs page."
  say "      (For a quick first try, set 'Reports to load first' to 20 in Settings before this.)"
  say "   4. Open the app and start using it."
  say ""
  say " LATER   (in a terminal, in the folder $ROOT)"
  say "   Stop:              scripts/native.sh down"
  say "   Start again:       scripts/native.sh up$ff"
  say "   Show this again:   scripts/native.sh password$ff"
  say " The password is also saved in $BACKEND/.env (the PROCINTEL_ADMIN_PASSWORD line). Keep it private."
  say "=============================================================="
}

pid_alive() { [ -f "$RUN/$1.pid" ] && kill -0 "$(cat "$RUN/$1.pid")" 2>/dev/null; }

start() {   # start NAME LOGFILE command...   (detached; pid in .native/run)
  local name="$1"; shift
  if pid_alive "$name"; then say "  $name already running (pid $(cat "$RUN/$name.pid"))"; return 0; fi
  nohup "$@" > "$LOGS/$name.log" 2>&1 &
  echo $! > "$RUN/$name.pid"
  say "  started $name (pid $!, log .native/logs/$name.log)"
}

stop_one() {
  pid_alive "$1" || { rm -f "$RUN/$1.pid"; return 0; }
  local p; p=$(cat "$RUN/$1.pid"); kill "$p" 2>/dev/null || true
  for _ in 1 2 3 4 5 6 7 8 9 10; do kill -0 "$p" 2>/dev/null || break; sleep 0.5; done
  kill -9 "$p" 2>/dev/null || true; rm -f "$RUN/$1.pid"; say "  stopped $1"
}

web_build() {   # web_build DIR: npm ci, build as a standalone server, copy the static files next to it
  local d="$ROOT/$1"
  # the first build of a Next.js version that has a known security advisory stops once with a reminder; the same command then continues
  ( cd "$d" && npm ci --no-audit --no-fund && { NEXT_OUTPUT=standalone NEXT_TELEMETRY_DISABLED=1 npm run build || NEXT_OUTPUT=standalone NEXT_TELEMETRY_DISABLED=1 npm run build; } )
  mkdir -p "$d/.next/standalone/.next"
  rm -rf "$d/.next/standalone/.next/static" "$d/.next/standalone/public"
  cp -R "$d/.next/static" "$d/.next/standalone/.next/static"
  [ -d "$d/public" ] && cp -R "$d/public" "$d/.next/standalone/public"
  true
}

case "$cmd" in
  setup)
    PYBIN=$(find_python) || die "Python 3.13 is needed (https://www.python.org/downloads/: 'Install for me only' needs no administrator rights; or: pyenv, uv, brew install python@3.13)."
    say "Python: $PYBIN"
    [ -x "$PY" ] || "$PYBIN" -m venv "$BACKEND/.venv"
    say "Installing the backend's Python packages (a few minutes the first time)..."
    "$PY" -m pip install --quiet --upgrade pip
    "$PY" -m pip install --quiet -r "$BACKEND/requirements.lock"
    if [ "$full" = 1 ]; then need_node; say "Building the admin app and the frontend (several minutes)..."; web_build admin; web_build frontend; fi
    say "Setup done. Next: scripts/native.sh up$([ "$full" = 1 ] && echo ' --full')"
    ;;
  up)
    [ -x "$PY" ] || die "Run setup first: scripts/native.sh setup$([ "$full" = 1 ] && echo ' --full')"
    ensure_env; load_env
    say "Starting:"
    ( cd "$BACKEND" && start api "$PY" -m uvicorn procintel.api.app:app --host 127.0.0.1 --port "$API_PORT" )
    if [ "$full" = 1 ]; then
      for d in admin frontend; do [ -f "$ROOT/$d/.next/standalone/server.js" ] || die "The $d app is not built: run setup --full first."; done
      ( cd "$ROOT/admin/.next/standalone" && API_URL="http://127.0.0.1:$API_PORT" PORT="$ADMIN_PORT" HOSTNAME=127.0.0.1 start admin node server.js )
      ( cd "$ROOT/frontend/.next/standalone" && PROCINTEL_API_URL="http://127.0.0.1:$API_PORT" PROCINTEL_MONITORING_TOKEN="$PROCINTEL_API_TOKEN" PORT="$FRONTEND_PORT" HOSTNAME=127.0.0.1 start frontend node server.js )
    fi
    printf "Waiting for the API"
    for _ in $(seq 1 90); do curl -fsS "http://127.0.0.1:$API_PORT/health" >/dev/null 2>&1 && ok=1 && break; printf "."; sleep 2; done; echo
    [ "${ok:-0}" = 1 ] || die "The API did not answer in 3 minutes. See .native/logs/api.log"
    say "API is up:  http://127.0.0.1:$API_PORT"
    [ "$full" = 1 ] && say "Admin app:  http://127.0.0.1:$ADMIN_PORT   Frontend: http://127.0.0.1:$FRONTEND_PORT"
    show_login
    ;;
  password)
    show_login
    ;;
  intake)
    [ -f "$BACKEND/.env" ] || die "Not set up yet."
    jar="$RUN/session.jar"; rm -f "$jar"
    curl -fsS -c "$jar" -X POST "http://127.0.0.1:$API_PORT/v1/auth/login" -H 'Content-Type: application/json' \
      -d "{\"username\": \"$(value PROCINTEL_ADMIN_USER)\", \"password\": \"$(value PROCINTEL_ADMIN_PASSWORD)\"}" >/dev/null \
      || die "Could not sign in to the API as the admin from backend/.env: is it running (native.sh up)?"
    case "${2:-status}" in
      on|off) curl -fsS -b "$jar" -X POST "http://127.0.0.1:$API_PORT/v1/data/intake" -H 'Content-Type: application/json' -d "{\"on\": $([ "$2" = on ] && echo true || echo false)}"; echo ;;
      status) curl -fsS -b "$jar" "http://127.0.0.1:$API_PORT/v1/data/intake"; echo ;;
      *) die "usage: native.sh intake on|off|status" ;;
    esac
    rm -f "$jar"
    ;;
  status)
    for n in api admin frontend; do if pid_alive "$n"; then say "$n: running (pid $(cat "$RUN/$n.pid"))"; else say "$n: not running"; fi; done
    curl -fsS "http://127.0.0.1:$API_PORT/health" && echo || say "API not answering"
    ;;
  logs) tail -n 100 -f "$LOGS/${2:-api}.log" ;;
  down) for n in frontend admin api; do stop_one "$n"; done ;;
  *) die "usage: native.sh setup [--full] | up [--full] | intake on|off|status | status | logs [name] | password | down" ;;
esac
