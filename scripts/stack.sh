#!/usr/bin/env bash
# Start PRISM as containers (macOS, Linux, WSL, Git Bash). Windows PowerShell users: scripts\stack.ps1.
#
#   scripts/stack.sh up            the backend: API, worker, Postgres, Qdrant, decision model (writes .env on the first run)
#   scripts/stack.sh up --full     the same plus the admin app and the frontend (builds their images too)
#   scripts/stack.sh intake on     start building the data from the live World Bank APIs   (off: pause it; status: show)
#   scripts/stack.sh status        containers, API health and the intake switch
#   scripts/stack.sh logs [name]   follow the logs (api, worker, laya, admin, frontend, ...)
#   scripts/stack.sh password      show the admin login again
#   scripts/stack.sh down          stop (the data stays in the volumes)
# The commands after `up` work on whichever stack is running (backend only, or full).
set -euo pipefail
cd "$(dirname "$0")/../backend"   # the stack's files (.env, compose.yaml) are in backend/; the whole-stack compose.yaml is one folder up
ROOT="$(cd .. && pwd)"
PORT=8100
cmd="${1:-up}"
full=0
[ "${2:-}" = "--full" ] && full=1

need_docker() {
  command -v docker >/dev/null 2>&1 || { echo "Docker is not installed. Install Docker Desktop (macOS/Windows) or Docker Engine, then run this again."; exit 1; }
  docker info >/dev/null 2>&1 || { echo "Docker is installed but not running. Start Docker Desktop (or Colima) and run this again."; exit 1; }
  docker compose version >/dev/null 2>&1 || { echo "The 'docker compose' plugin is missing. Update Docker Desktop, or install docker-compose-plugin."; exit 1; }
}

full_running() {   # is the full stack (repo-root compose.yaml) up?
  [ -f "$ROOT/compose.yaml" ] && [ -f .env ] && [ -n "$(cd "$ROOT" && docker compose --env-file backend/.env ps -q api 2>/dev/null)" ]
}

dc() {   # docker compose against the stack in use
  if [ "$full" = 1 ] || full_running; then (cd "$ROOT" && docker compose --env-file backend/.env "$@"); else docker compose "$@"; fi
}

secret() {   # 24 random letters and digits
  if command -v openssl >/dev/null 2>&1; then openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | cut -c1-24
  else LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 24 || true; fi
}

value() { grep -E "^$1=" .env | head -1 | cut -d= -f2-; }

fill() {   # fill KEY VALUE: set KEY in .env only when it is empty
  [ -n "$(value "$1")" ] && return 0
  tmp=$(mktemp); sed "s|^$1=.*|$1=$2|" .env > "$tmp" && cat "$tmp" > .env && rm -f "$tmp"
}

show_login() {   # the "ready" box: both addresses, the admin login, and what to do next, in plain words
  [ -f .env ] || { echo "Not set up yet: run up first." >&2; exit 1; }
  local ff=""; { [ "$full" = 1 ] || full_running; } && ff=" --full"
  echo ""
  echo "=============================================================="
  echo " PRISM IS READY.  Please copy this now:"
  echo ""
  if [ -n "$ff" ]; then
    echo "   Admin page   http://localhost:${PRISM_ADMIN_PORT:-3100}"
    echo "      Username  $(value PROCINTEL_ADMIN_USER)"
    echo "      Password  $(value PROCINTEL_ADMIN_PASSWORD)"
    echo ""
    echo "   The app      http://localhost:${PRISM_FRONTEND_PORT:-3000}"
  else
    echo "   Only the backend is running (the admin page and the app start with --full)."
    echo "   Backend      http://127.0.0.1:$PORT"
    echo "      Username  $(value PROCINTEL_ADMIN_USER)"
    echo "      Password  $(value PROCINTEL_ADMIN_PASSWORD)"
  fi
  echo ""
  echo " WHAT TO DO NEXT (the first time only)"
  echo "   1. Open the admin page and sign in with the username and password above."
  echo "   2. Go to Settings, then Models. Enter your three AI models (answer, search, check)."
  echo "      Do the search model first: it cannot be changed once data is loaded."
  echo "   3. Go to the Data page and switch data intake on. PRISM then loads the World Bank data."
  echo "      This takes a while. You can watch it on the Jobs page."
  echo "      (For a quick first try, set 'Reports to load first' to 20 in Settings before this.)"
  echo "   4. Open the app and start using it."
  echo ""
  echo " LATER   (in a terminal, in the folder $ROOT)"
  echo "   Stop:              scripts/stack.sh down"
  echo "   Start again:       scripts/stack.sh up$ff"
  echo "   Show this again:   scripts/stack.sh password$ff"
  echo " The password is also saved in $(pwd)/.env (the PROCINTEL_ADMIN_PASSWORD line). Keep it private."
  echo "=============================================================="
}

case "$cmd" in
  up)
    need_docker
    if [ ! -f .env ]; then cp .env.stack.example .env; fi
    fill PROCINTEL_ADMIN_PASSWORD "$(secret)"
    fill PROCINTEL_API_TOKEN "$(secret)$(secret)"
    chmod 600 .env 2>/dev/null || true
    echo "Starting the stack (the first run builds the images and downloads the decision model; several minutes)..."
    dc up -d --build
    printf "Waiting for the API"
    for _ in $(seq 1 90); do
      if curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then ok=1; break; fi
      printf "."; sleep 2
    done
    echo
    [ "${ok:-0}" = 1 ] || { echo "The API did not answer in 3 minutes. See: scripts/stack.sh logs api"; exit 1; }
    echo "API is up:  http://127.0.0.1:$PORT   (docs: /docs)"
    if [ "$full" = 1 ]; then
      echo "Admin app:  http://localhost:3100   Frontend: http://localhost:3000"
    fi
    show_login
    ;;
  password)
    show_login
    ;;
  intake)
    need_docker
    dc exec -T api python -m procintel.core.intake "${2:-status}"
    ;;
  status)
    need_docker
    dc ps
    curl -fsS "http://127.0.0.1:$PORT/health" && echo || echo "API not answering"
    dc exec -T api python -m procintel.core.intake status || true
    ;;
  logs)
    need_docker
    dc logs -f --tail 100 "${2:-api}"
    ;;
  down)
    need_docker
    dc down
    ;;
  *)
    echo "usage: scripts/stack.sh up [--full] | intake on|off|status | status | logs [service] | password | down"; exit 1
    ;;
esac
