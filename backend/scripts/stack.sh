#!/usr/bin/env bash
# Start the PRISM backend as containers (macOS, Linux, WSL, Git Bash). Windows PowerShell users: scripts\stack.ps1.
#
#   scripts/stack.sh up            write .env on the first run, build and start everything, wait until the API answers
#   scripts/stack.sh intake on     start building the data from the live World Bank APIs   (off: pause it; status: show)
#   scripts/stack.sh status        containers, API health and the intake switch
#   scripts/stack.sh logs [name]   follow the logs (api, worker, laya, ...)
#   scripts/stack.sh down          stop (the data stays in the volumes)
set -euo pipefail
cd "$(dirname "$0")/.."
PORT=8100
cmd="${1:-up}"

need_docker() {
  command -v docker >/dev/null 2>&1 || { echo "Docker is not installed. Install Docker Desktop (macOS/Windows) or Docker Engine, then run this again."; exit 1; }
  docker info >/dev/null 2>&1 || { echo "Docker is installed but not running. Start Docker Desktop (or Colima) and run this again."; exit 1; }
  docker compose version >/dev/null 2>&1 || { echo "The 'docker compose' plugin is missing. Update Docker Desktop, or install docker-compose-plugin."; exit 1; }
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

case "$cmd" in
  up)
    need_docker
    created=0
    if [ ! -f .env ]; then cp .env.stack.example .env; created=1; fi
    fill PROCINTEL_ADMIN_PASSWORD "$(secret)"
    fill PROCINTEL_API_TOKEN "$(secret)$(secret)"
    chmod 600 .env 2>/dev/null || true
    missing=""
    for k in PROCINTEL_LLM_MODEL PROCINTEL_EMBED_MODEL; do [ -n "$(value $k)" ] || missing="$missing $k"; done
    if [ -n "$missing" ]; then
      echo "Fill in the models in $(pwd)/.env first (empty:$missing), then run this again."
      echo "The comments in .env explain what goes where."
      exit 1
    fi
    echo "Starting the stack (the first run builds the image and downloads the decision model; a few minutes)..."
    docker compose up -d --build
    printf "Waiting for the API"
    for _ in $(seq 1 90); do
      if curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then ok=1; break; fi
      printf "."; sleep 2
    done
    echo
    [ "${ok:-0}" = 1 ] || { echo "The API did not answer in 3 minutes. See: scripts/stack.sh logs api"; exit 1; }
    echo "API is up:  http://127.0.0.1:$PORT   (docs: /docs)"
    echo "Sign in as: $(value PROCINTEL_ADMIN_USER), password and API token are in $(pwd)/.env"
    echo "Data intake starts OFF, so nothing is fetched yet. Turn it on in the admin portal (Data > intake), or run:"
    echo "  scripts/stack.sh intake on"
    ;;
  intake)
    need_docker
    docker compose exec -T api python -m procintel.core.intake "${2:-status}"
    ;;
  status)
    need_docker
    docker compose ps
    curl -fsS "http://127.0.0.1:$PORT/health" && echo || echo "API not answering"
    docker compose exec -T api python -m procintel.core.intake status || true
    ;;
  logs)
    need_docker
    docker compose logs -f --tail 100 "${2:-api}"
    ;;
  down)
    need_docker
    docker compose down
    ;;
  *)
    echo "usage: scripts/stack.sh up | intake on|off|status | status | logs [service] | down"; exit 1
    ;;
esac
