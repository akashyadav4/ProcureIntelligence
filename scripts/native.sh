#!/usr/bin/env bash
# PRISM without Docker (macOS, Linux, WSL). Windows without WSL: scripts\native.ps1. The Docker way is scripts/stack.sh.
#
#   scripts/native.sh setup [--full]   install what is needed: Python packages, the decision model, with --full also the
#                                              admin app and the frontend (npm install and build)
#   scripts/native.sh up [--full]      start everything as plain processes and wait until the API answers
#   scripts/native.sh intake on|off|status   start / pause / show the data build from the live World Bank APIs
#   scripts/native.sh status | logs [api|laya|admin|frontend] | password | down
#
# Needs: Python 3.13, and for --full Node.js 20.9 or later. Downloads go to .native/ (git-ignored): the decision model runtime
# (llama.cpp, 25 MB) and the decision model (Laya, 0.45 GB). Storage is DuckDB files in backend/data: no Postgres, no Qdrant.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
BACKEND="$ROOT/backend"
NATIVE="$ROOT/.native"
RUN="$NATIVE/run"; LOGS="$NATIVE/logs"; BIN="$NATIVE/bin"; MODELS="$NATIVE/models"
API_PORT="${PRISM_API_PORT:-8100}"; ADMIN_PORT="${PRISM_ADMIN_PORT:-3100}"; FRONTEND_PORT="${PRISM_FRONTEND_PORT:-3000}"; LAYA_PORT="${PRISM_LAYA_PORT:-8092}"
PY="$BACKEND/.venv/bin/python"
cmd="${1:-up}"; full=0; [ "${2:-}" = "--full" ] && full=1
mkdir -p "$RUN" "$LOGS" "$BIN" "$MODELS" "$NATIVE/cache"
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

llama_server() {   # path of llama-server: PATH, else .native/bin
  if command -v llama-server >/dev/null 2>&1; then command -v llama-server; return 0; fi
  find "$BIN" -name llama-server -type f 2>/dev/null | head -1
}

fetch_llama() {
  [ -n "$(llama_server)" ] && return 0
  case "$(uname -s)-$(uname -m)" in
    Linux-x86_64) pat='bin-ubuntu-x64.tar.gz' ;;
    Linux-aarch64) pat='bin-ubuntu-arm64.tar.gz' ;;
    Darwin-arm64) pat='bin-macos-arm64.tar.gz' ;;
    Darwin-x86_64) pat='bin-macos-x64.tar.gz' ;;
    *) die "No llama.cpp download for $(uname -s) $(uname -m). Install llama-server yourself and put it on the PATH." ;;
  esac
  say "Downloading the llama.cpp runtime ($pat)..."
  url=$(curl -fsS "https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=3" | "$PY" -c "
import sys, json
for r in json.load(sys.stdin):
    for a in r['assets']:
        if a['name'].endswith(sys.argv[1]) and a['name'].startswith('llama-b'): print(a['browser_download_url']); raise SystemExit
" "$pat") || true
  [ -n "${url:-}" ] || die "Could not find the llama.cpp download (is github.com reachable?). Download llama-server from https://github.com/ggml-org/llama.cpp/releases, put it in $BIN, and run again."
  curl -fL --retry 3 -o "$BIN/llama.tar.gz" "$url" && tar -xzf "$BIN/llama.tar.gz" -C "$BIN" && rm -f "$BIN/llama.tar.gz"
  [ -n "$(llama_server)" ] || die "llama-server was not in the download; see $BIN."
}

fetch_model() {
  [ -s "$MODELS/Laya-Q8_0.gguf" ] && return 0
  say "Downloading the decision model Laya (0.45 GB)..."
  curl -fL --retry 3 -C - -o "$MODELS/Laya-Q8_0.gguf" "https://huggingface.co/ggml-org/Laya-GGUF/resolve/main/Laya-Q8_0.gguf" \
    || die "Could not download the decision model (is huggingface.co reachable?). Save Laya-Q8_0.gguf from https://huggingface.co/ggml-org/Laya-GGUF into $MODELS and run again."
}

secret() { LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 24 || true; }
value() { grep -E "^$1=" "$BACKEND/.env" | head -1 | cut -d= -f2-; }
fill() { [ -n "$(value "$1")" ] && return 0; tmp=$(mktemp); sed "s|^$1=.*|$1=$2|" "$BACKEND/.env" > "$tmp" && cat "$tmp" > "$BACKEND/.env" && rm -f "$tmp"; }

ensure_env() {
  [ -f "$BACKEND/.env" ] || cp "$BACKEND/.env.stack.example" "$BACKEND/.env"
  fill PROCINTEL_ADMIN_PASSWORD "$(secret)"; fill PROCINTEL_API_TOKEN "$(secret)$(secret)"
  chmod 600 "$BACKEND/.env" 2>/dev/null || true
}

load_env() {   # the settings of backend/.env, plus what a native run needs
  set -a; . "$BACKEND/.env"; set +a
  export PROCINTEL_INTAKE_DEFAULT="${PROCINTEL_INTAKE_DEFAULT:-off}" PROCINTEL_DECIDE_API_BASE="http://127.0.0.1:$LAYA_PORT" PROCINTEL_JOBS=1
  export PROCINTEL_COOKIE_SECURE="${PROCINTEL_COOKIE_SECURE:-0}"   # plain http on this machine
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
  say "   2. Go to Settings, then Models. Enter your three AI models (answer, search, check)."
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
    fetch_llama; fetch_model
    if [ "$full" = 1 ]; then need_node; say "Building the admin app and the frontend (several minutes)..."; web_build admin; web_build frontend; fi
    say "Setup done. Next: scripts/native.sh up$([ "$full" = 1 ] && echo ' --full')"
    ;;
  up)
    [ -x "$PY" ] || die "Run setup first: scripts/native.sh setup$([ "$full" = 1 ] && echo ' --full')"
    LS=$(llama_server); [ -n "$LS" ] && [ -s "$MODELS/Laya-Q8_0.gguf" ] || die "The decision model is missing: run setup first."
    ensure_env; load_env
    say "Starting:"
    start laya "$LS" -m "$MODELS/Laya-Q8_0.gguf" --alias laya --host 127.0.0.1 --port "$LAYA_PORT" -c 8192 -np 1
    ( cd "$BACKEND" && start api "$PY" -m uvicorn procintel.api.app:app --host 127.0.0.1 --port "$API_PORT" )
    if [ "$full" = 1 ]; then
      for d in admin frontend; do [ -f "$ROOT/$d/.next/standalone/server.js" ] || die "The $d app is not built: run setup --full first."; done
      ( cd "$ROOT/admin/.next/standalone" && API_URL="http://127.0.0.1:$API_PORT" PORT="$ADMIN_PORT" HOSTNAME=127.0.0.1 start admin node server.js )
      ( cd "$ROOT/frontend/.next/standalone" && PROCINTEL_API_URL="http://127.0.0.1:$API_PORT" PROCINTEL_MONITORING_TOKEN="$PROCINTEL_API_TOKEN" PORT="$FRONTEND_PORT" HOSTNAME=127.0.0.1 start frontend node server.js )
    fi
    printf "Waiting for the API"
    for _ in $(seq 1 90); do curl -fsS "http://127.0.0.1:$API_PORT/health" >/dev/null 2>&1 && ok=1 && break; printf "."; sleep 2; done; echo
    [ "${ok:-0}" = 1 ] || die "The API did not answer in 3 minutes. See .native/logs/api.log"
    say "API is up:  http://127.0.0.1:$API_PORT   (docs: /docs)"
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
    for n in laya api admin frontend; do if pid_alive "$n"; then say "$n: running (pid $(cat "$RUN/$n.pid"))"; else say "$n: not running"; fi; done
    curl -fsS "http://127.0.0.1:$API_PORT/health" && echo || say "API not answering"
    ;;
  logs) tail -n 100 -f "$LOGS/${2:-api}.log" ;;
  down) for n in frontend admin api laya; do stop_one "$n"; done ;;
  *) die "usage: native.sh setup [--full] | up [--full] | intake on|off|status | status | logs [name] | password | down" ;;
esac
