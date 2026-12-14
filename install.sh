#!/usr/bin/env bash
# PRISM one-line install for macOS, Linux and WSL:
#
#   curl -fsSL https://raw.githubusercontent.com/akashyadav4/ProcureIntelligence/main/install.sh | bash
#
# Downloads the project (no Git needed) into ~/prism, checks what you need (Python 3.13, Node.js 20.9+), offers to install what is
# missing (a private copy inside ~/prism, no administrator rights, nothing else on your computer changes), then starts everything
# fully local, no containers. Settings, all optional, set before the command:
#   PRISM_DIR=~/prism     where to put it           PRISM_REF=main      branch or tag to download (dev for the newest)
#   PRISM_MODE=native     native | docker | auto    PRISM_FULL=1        0: the backend only, without the admin app and the frontend
#                         (docker: use Docker; auto: Docker if it is installed and running, else native)
#   PRISM_START=1         0: only download and check, then print the command to run
#   PRISM_YES=1           answer yes to "install it?" questions (for scripts; otherwise it asks you, one by one)
# Prefer to read it first?  curl -fsSLO <the link above> && less install.sh && bash install.sh
set -euo pipefail

REPO="akashyadav4/ProcureIntelligence"
DIR="${PRISM_DIR:-$HOME/prism}"; REF="${PRISM_REF:-main}"; MODE="${PRISM_MODE:-native}"; FULL="${PRISM_FULL:-1}"; START="${PRISM_START:-1}"
say() { printf '%s\n' "$*"; }
die() { printf '%s\n' "$*" >&2; exit 1; }
if [ -t 1 ]; then G=$'\033[32m'; R=$'\033[31m'; N=$'\033[0m'; else G=""; R=""; N=""; fi
ok()  { say "  ${G}✔${N} $*"; }
bad() { say "  ${R}✘${N} $*"; }

command -v curl >/dev/null 2>&1 || die "curl is needed."
command -v tar >/dev/null 2>&1 || die "tar is needed."

# Docker or not
if [ "$MODE" = auto ]; then
  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then MODE=docker; else MODE=native; fi
fi
case "$MODE" in docker|native) ;; *) die "PRISM_MODE must be native, docker or auto." ;; esac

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
TOOLS="$DIR/.native/tools"
# nothing is installed system-wide: the private Python and Node, and their caches, all live in $DIR/.native
export UV_CACHE_DIR="$DIR/.native/cache/uv" UV_PYTHON_INSTALL_DIR="$TOOLS/python" UV_NO_CONFIG=1

# 2. what you need (native only): a check for each, and an offer to install what is missing
ask() {   # ask "question": 0 for yes. Reads the keyboard (not the script, which `curl | bash` is feeding in through stdin).
  [ "${PRISM_YES:-0}" = 1 ] && { say "$1 [y/N] y (PRISM_YES=1)"; return 0; }
  if ( : < /dev/tty ) 2>/dev/null; then
    printf '%s [y/N] ' "$1" > /dev/tty; local a=""; read -r a < /dev/tty || a=""
    case "$a" in y|Y|yes|YES|Yes) return 0 ;; *) return 1 ;; esac
  fi
  say "$1 [y/N] n (there is no keyboard to ask on; set PRISM_YES=1 to say yes)"; return 1
}

sha256_of() { if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | cut -d' ' -f1; else sha256sum "$1" | cut -d' ' -f1; fi; }

platform() {   # sets NODE_PLAT and UV_TRIPLE for this computer, or fails
  case "$(uname -s)-$(uname -m)" in
    Darwin-arm64) NODE_PLAT=darwin-arm64; UV_TRIPLE=aarch64-apple-darwin ;;
    Darwin-x86_64) NODE_PLAT=darwin-x64; UV_TRIPLE=x86_64-apple-darwin ;;
    Linux-x86_64) NODE_PLAT=linux-x64; UV_TRIPLE=x86_64-unknown-linux-gnu ;;
    Linux-aarch64) NODE_PLAT=linux-arm64; UV_TRIPLE=aarch64-unknown-linux-gnu ;;
    *) return 1 ;;
  esac
}

python_path() {   # a Python 3.13: on the PATH, or the private copy installed below
  local c
  for c in python3.13 python3 python "$(cat "$TOOLS/python-path" 2>/dev/null || true)"; do
    [ -n "$c" ] && command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(0 if sys.version_info[:2] == (3, 13) else 1)' 2>/dev/null && { command -v "$c"; return 0; }
  done
  return 1
}

node_path() {   # Node.js 20.9 or later: on the PATH, or the private copy installed below
  local c
  for c in node "$TOOLS/node/bin/node"; do
    command -v "$c" >/dev/null 2>&1 && "$c" -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>20||(a===20&&b>=9)?0:1)' 2>/dev/null && { command -v "$c"; return 0; }
  done
  return 1
}

install_node() {
  platform || { say "    No ready-made Node.js for this computer: install it from https://nodejs.org"; return 1; }
  local base="https://nodejs.org/dist/latest-v24.x" sums file tmp want got
  sums=$(curl -fsSL "$base/SHASUMS256.txt") || { say "    Could not reach nodejs.org."; return 1; }
  file=$(printf '%s\n' "$sums" | grep -oE "node-v[0-9.]+-$NODE_PLAT\.tar\.gz" | head -1)
  [ -n "$file" ] || { say "    No Node.js download found for $NODE_PLAT."; return 1; }
  say "    downloading $file ..."
  tmp=$(mktemp); curl -fsSL "$base/$file" -o "$tmp" || { rm -f "$tmp"; say "    The download failed."; return 1; }
  want=$(printf '%s\n' "$sums" | grep " $file\$" | cut -d' ' -f1); got=$(sha256_of "$tmp")
  [ "$want" = "$got" ] || { rm -f "$tmp"; say "    The download did not match its checksum: not installing it."; return 1; }
  rm -rf "$TOOLS/node"; mkdir -p "$TOOLS/node"; tar -xzf "$tmp" --strip-components=1 -C "$TOOLS/node"; rm -f "$tmp"
}

install_python() {
  platform || { say "    No ready-made Python for this computer: install it from https://www.python.org/downloads/"; return 1; }
  # A pinned uv release with its checksums written here (GitHub's "latest" .sha256 files are served as an error page now and then).
  local uv_version="0.13.10" tmp want got
  case "$UV_TRIPLE" in
    aarch64-apple-darwin) want=e419bf07533bdbf48795fc793601c834dd79db57a8c49ce8e25cfe3a8639958d ;;
    x86_64-apple-darwin) want=153e03197588204c04fc4c81cc4bafbfa4280222a385e4ee36a87aeec0ae63b4 ;;
    x86_64-unknown-linux-gnu) want=bf65ac1a0af10f92c522d91ac096c7c0a39657647b155577e7836c2cbbb4526c ;;
    aarch64-unknown-linux-gnu) want=14590f644805a6234ffe071154340669e38137f38e60aa9629690119704107d2 ;;
    *) say "    No checksum for this computer: install Python from https://www.python.org/downloads/"; return 1 ;;
  esac
  local url="https://github.com/astral-sh/uv/releases/download/$uv_version/uv-$UV_TRIPLE.tar.gz"
  say "    downloading the Python installer (uv $uv_version) ..."
  tmp=$(mktemp); curl -fsSL "$url" -o "$tmp" || { rm -f "$tmp"; say "    The download failed (is github.com reachable?)."; return 1; }
  got=$(sha256_of "$tmp")
  if [ "$want" != "$got" ]; then rm -f "$tmp"; say "    The download did not match its checksum: not installing it."; return 1; fi
  rm -rf "$TOOLS/uv"; mkdir -p "$TOOLS/uv"; tar -xzf "$tmp" --strip-components=1 -C "$TOOLS/uv"; rm -f "$tmp"
  say "    installing Python 3.13 ..."
  "$TOOLS/uv/uv" python install 3.13 >/dev/null 2>&1 || { say "    Installing Python failed."; return 1; }
  "$TOOLS/uv/uv" python find 3.13 > "$TOOLS/python-path" 2>/dev/null || { say "    Could not find the installed Python."; return 1; }
}

if [ "$MODE" = native ]; then
  say ""; say "Checking what you need:"
  declare -a LEFT=()
  if p=$(python_path); then ok "Python 3.13   found ($p)"; else bad "Python 3.13   not found"; LEFT+=(python); fi
  if [ "$FULL" = 1 ]; then
    if p=$(node_path); then ok "Node.js 20.9+ found ($p)"; else bad "Node.js 20.9+ not found"; LEFT+=(node); fi
  fi
  for item in ${LEFT[@]+"${LEFT[@]}"}; do
    if [ "$item" = python ]; then
      q="Install Python 3.13 into $TOOLS (a download of about 30 MB, about 100 MB on disk; no administrator rights; nothing else on your computer changes)?"
      if ask "  $q" && install_python && p=$(python_path); then ok "Python 3.13   installed ($p)"; else
        bad "Python 3.13 is needed to continue. Install it yourself from https://www.python.org/downloads/ (or: brew install python@3.13), open a NEW terminal, and run the same command again."; exit 1; fi
    else
      q="Install Node.js into $TOOLS (a download of about 45 MB, about 200 MB on disk; no administrator rights; nothing else on your computer changes)?"
      if ask "  $q" && install_node && p=$(node_path); then ok "Node.js       installed ($p)"; else
        bad "Node.js is needed to continue. Install it yourself from https://nodejs.org (or: brew install node), open a NEW terminal, and run the same command again."; exit 1; fi
    fi
  done
  say ""
fi

if [ "$MODE" = docker ]; then RUN="scripts/stack.sh up $FLAG"; else RUN="scripts/native.sh setup $FLAG && scripts/native.sh up $FLAG"; fi
say "Mode: $MODE$([ "$FULL" = 1 ] && echo ' (whole stack)' || echo ' (backend only)')."
if [ "$START" != 1 ]; then say "Downloaded and checked. To start it:  cd $DIR && $RUN"; exit 0; fi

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
