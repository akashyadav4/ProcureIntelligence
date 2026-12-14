#!/bin/bash
# Install (or remove) the admin-site watchdog as a macOS LaunchAgent: it runs at login and every 2 minutes, and after the Mac wakes.
#   scripts/install-admin-watchdog.sh            install and start
#   scripts/install-admin-watchdog.sh --remove   stop and remove
# It writes ~/Library/LaunchAgents/com.procintel.admin-watchdog.plist and copies the two scripts to ~/.procintel-demo/bin (macOS does not let
# background jobs read ~/Documents, where the repo may be, so the job runs the copies; run this again after changing the scripts). No sudo. A Mac that is asleep runs nothing:
# the site is down until it wakes, and the first run after waking repairs it. To keep it up with the lid closed, the Mac must stay awake.
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME=com.procintel.admin-watchdog; DEST="$HOME/Library/LaunchAgents/$NAME.plist"; DOMAIN="gui/$(id -u)"
launchctl bootout "$DOMAIN/$NAME" 2>/dev/null || true
if [ "$1" = "--remove" ]; then rm -f "$DEST"; echo "removed"; exit 0; fi
BIN="$HOME/.procintel-demo/bin"
mkdir -p "$HOME/Library/LaunchAgents" "$BIN"
cp "$ROOT/scripts/admin-tunnel-watchdog.sh" "$ROOT/scripts/restart-admin-tunnel.sh" "$BIN/" && chmod +x "$BIN"/*.sh
sed -e "s|__BIN__|$BIN|g" -e "s|__HOME__|$HOME|g" "$ROOT/scripts/launchd/$NAME.plist" > "$DEST"
plutil -lint "$DEST" > /dev/null
launchctl bootstrap "$DOMAIN" "$DEST"
echo "installed: checks the admin site every 2 minutes. Log: $HOME/.procintel-demo/admin-watchdog.log"
