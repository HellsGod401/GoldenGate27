#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d "$PWD/../../work/v1.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
mkdir -p "$tmp"/{home/.config/cinnamon/spices/menu@cinnamon.org,project/{logs,backups/original},run}
chmod 700 "$tmp/run"
cp -r scripts tests themes icons applets dock configs previews README.md rollback-v1.sh "$tmp/project/"
cp -al backups/before-v2 "$tmp/project/backups/"
cp backups/original/settings.json "$tmp/project/backups/original/"
cp "$HOME/.config/cinnamon/spices/menu@cinnamon.org/0.json" "$tmp/home/.config/cinnamon/spices/menu@cinnamon.org/"
cd "$tmp/project"
export GIO_USE_VFS=local HOME="$tmp/home" XDG_RUNTIME_DIR="$tmp/run" XDG_CONFIG_HOME="$tmp/home/.config" XDG_DATA_HOME="$tmp/home/.local/share" GSETTINGS_BACKEND=keyfile
unset DISPLAY DBUS_SESSION_BUS_ADDRESS
dbus-run-session -- ./rollback-v1.sh
test "$(gsettings get org.nemo.window-state sidebar-width)" = 182
test "$(gsettings get net.launchpad.plank.dock.settings:/net/launchpad/plank/docks/dock1/ icon-size)" = 46
test "$(gsettings get org.cinnamon enabled-applets |grep -o 'goldengate@local'|wc -l)" = 8
test ! -e scripts/finish.py
echo 'v1 profile OK'
