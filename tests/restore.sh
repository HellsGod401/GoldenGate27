#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d "$PWD/../../work/restore.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
mkdir -p "$tmp"/{home/.config/{cinnamon,gtk-3.0},project/{logs,backups/original},run}
chmod 700 "$tmp/run"
cp -r scripts restore.sh "$tmp/project/"
cp -al backups/original/. "$tmp/project/backups/original/"
cp -r "$HOME/.config/cinnamon/spices" "$tmp/home/.config/cinnamon/"
cp "$HOME/.config/gtk-3.0/bookmarks" "$tmp/home/.config/gtk-3.0/"
cd "$tmp/project"
export GIO_USE_VFS=local HOME="$tmp/home" XDG_RUNTIME_DIR="$tmp/run" XDG_CONFIG_HOME="$tmp/home/.config" XDG_DATA_HOME="$tmp/home/.local/share" GSETTINGS_BACKEND=keyfile
unset DISPLAY DBUS_SESSION_BUS_ADDRESS
dbus-run-session -- bash -e <<'TEST'
gsettings set org.cinnamon.theme name GoldenGate27-Glass-Dark
./restore.sh
cmp "$HOME/.config/gtk-3.0/bookmarks" backups/original/bookmarks
python3 - <<'PY'
import json,glob
from gi.repository import Gio,GLib
data=json.load(open(glob.glob('backups/original/restored-*.json')[-1]))
for key,want in data.items():
 s,k=key.split()
 g=Gio.Settings.new_with_path(s,'/net/launchpad/plank/docks/dock1/') if s.startswith('net.launchpad') else Gio.Settings.new(s)
 v=g.get_user_value(k)
 assert (v.print_(True) if v is not None else None)==want,key
print(len(data),'settings verified')
PY
TEST
