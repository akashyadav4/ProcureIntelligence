#!/usr/bin/env bash
# PRISM one-line install for macOS, Linux and WSL:
#
#   curl -fsSL https://raw.githubusercontent.com/akashyadav4/ProcureIntelligence/main/install.sh | bash
#
# Downloads the project (no Git needed) into ~/prism, then starts everything fully local, no containers (needs Python 3.13 and
# Node.js 20.9+). Settings, all optional, set before the command:
#   PRISM_DIR=~/prism     where to put it           PRISM_REF=main      branch or tag to download (dev for the newest)
#   PRISM_MODE=native     native | docker | auto    PRISM_FULL=1        0: the backend only, without the admin app and the frontend
#                         (docker: use Docker; auto: Docker if it is installed and running, else native)
#   PRISM_START=1         0: only download, and print the command to run
# Prefer to read it first?  curl -fsSLO <the link above> && less install.sh && bash install.sh
set -euo pipefail

REPO="akashyadav4/ProcureIntelligence"
DIR="${PRISM_DIR:-$HOME/prism}"; REF="${PRISM_REF:-main}"; MODE="${PRISM_MODE:-native}"; FULL="${PRISM_FULL:-1}"; START="${PRISM_START:-1}"
say() { printf '%s\n' "$*"; }
die() { printf '%s\n' "$*" >&2; exit 1; }

command -v curl >/dev/null 2>&1 || die "curl is needed."
command -v tar >/dev/null 2>&1 || die "tar is needed."

# 2. Docker or not
if [ "$MODE" = auto ]; then
  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then MODE=docker; else MODE=native; fi
fi
case "$MODE" in docker|native) ;; *) die "PRISM_MODE must be native, docker or auto." ;; esac
# 0. what must be installed first (checked before anything is downloaded)
if [ "$MODE" != docker ]; then
  have_py=0
  for c in python3.13 python3 python; do
    if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(0 if sys.version_info[:2] == (3, 13) else 1)' 2>/dev/null; then have_py=1; break; fi
  done
  have_node=1
  if [ "$FULL" = 1 ]; then
    have_node=0
    if command -v node >/dev/null 2>&1 && node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>20||(a===20&&b>=9)?0:1)' 2>/dev/null; then have_node=1; fi
  fi
  if [ "$have_py" = 0 ] || [ "$have_node" = 0 ]; then
    say "Before this can work you need to install two free programs:"
    [ "$have_py" = 0 ] && say "  - Python 3.13   https://www.python.org/downloads/   (on a Mac with Homebrew: brew install python@3.13)"
    [ "$have_node" = 0 ] && say "  - Node.js (the LTS version)   https://nodejs.org   (on a Mac with Homebrew: brew install node)"
    say "Install them, open a NEW terminal window, and run the same command again."
    exit 1
  fi
fi

# 1. the files
if [ -d "$DIR/.git" ]; then
  say "Using the Git checkout in $DIR (not overwriting it)."
else
  say "Downloading PRISM ($REF) into $DIR ..."
  mkdir -p "$DIR"
  curl -fsSL "https://github.com/$REPO/archive/$REF.tar.gz" | tar -xz --strip-components=1 -C "$DIR" \
    || die "Could not download https://github.com/$REPO/archive/$REF.tar.gz (is github.com reachable, and is '$REF' a branch or tag?)."
fi
cd "$DIR"
[ -f scripts/stack.sh ] || die "$REF has no scripts/ folder yet: try PRISM_REF=main or PRISM_REF=dev."
chmod +x scripts/*.sh 2>/dev/null || true

FLAG=""; [ "$FULL" = 1 ] && FLAG="--full"
say "Mode: $MODE$([ "$FULL" = 1 ] && echo ' (whole stack)' || echo ' (backend only)')."

if [ "$MODE" = docker ]; then RUN="scripts/stack.sh up $FLAG"; else RUN="scripts/native.sh setup $FLAG && scripts/native.sh up $FLAG"; fi
if [ "$START" != 1 ]; then say "Downloaded. To start it:  cd $DIR && $RUN"; exit 0; fi

# 3. start
if [ "$MODE" = docker ]; then
  scripts/stack.sh up $FLAG
else
  scripts/native.sh setup $FLAG
  scripts/native.sh up $FLAG
fi
say ""
say "Installed in $DIR. Later:  cd $DIR && scripts/$([ "$MODE" = docker ] && echo stack || echo native).sh status | logs | down"
say "Step by step, and what to do next (sign in, set the models, switch data intake on): $DIR/scripts/README.md"
"scripts/$([ "$MODE" = docker ] && echo stack || echo native).sh" password $FLAG   # last, so it is the first thing the user sees and copies
