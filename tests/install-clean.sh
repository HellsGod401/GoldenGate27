#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
sandbox=$(mktemp -d)
trap 'rm -rf -- "$sandbox"' EXIT
mkdir -p "$sandbox"/{home,run,project}
chmod 700 "$sandbox/run"
cp -r applets configs dock Finder fonts icons launchpad scripts themes wallpapers ./*.sh "$sandbox/project/"
# Neither the active project nor its instance marker participates in the test.
rm -f "$sandbox/project/applets/goldengate@local/root.txt"
cd "$sandbox/project"
export HOME="$sandbox/home" XDG_RUNTIME_DIR="$sandbox/run"
export XDG_CONFIG_HOME="$HOME/.config" XDG_DATA_HOME="$HOME/.local/share"
export GSETTINGS_BACKEND=keyfile GIO_USE_VFS=local
unset DISPLAY DBUS_SESSION_BUS_ADDRESS
dbus-run-session -- bash -e <<'TEST'
gsettings set org.cinnamon next-applet-id 63
gsettings set org.cinnamon next-desklet-id 12
/usr/bin/python3 scripts/setup.py install
test -L "$HOME/.local/share/cinnamon/applets/goldengate@local"
test -L "$HOME/.local/share/cinnamon/extensions/RoundedCorners@klangman"
test -f "$HOME/.config/autostart/gg27-plank.desktop"
test -f "$HOME/.local/share/applications/org.goldengate27.Launchpad.desktop"
test -f "$HOME/.config/plank/dock1/launchers/gg27-apps.dockitem"
/usr/bin/python3 - <<'PY'
from gi.repository import Gio
settings = Gio.Settings.new('org.cinnamon')
assert settings.get_int('next-applet-id') == 72
assert settings.get_strv('enabled-desklets') == ['calendar@deeppradhan:12:25:50', 'bbcwx@oak-wood.co.uk:13:25:275']
assert settings.get_strv('panels-enabled')[0].endswith(':top')
assert Gio.Settings.new('org.cinnamon.desktop.background').get_string('picture-uri').endswith('/wallpapers/night.jpg')
PY
./switch-light.sh
test "$(gsettings get org.cinnamon.theme name)" = "'GoldenGate27-Glass-Light'"
./switch-dark.sh
test "$(gsettings get org.cinnamon.theme name)" = "'GoldenGate27-Glass-Dark'"
/usr/bin/python3 scripts/setup.py install
./restore.sh
test "$(gsettings get org.cinnamon next-applet-id)" = 63
test "$(gsettings get org.cinnamon next-desklet-id)" = 12
test "$(gsettings get org.cinnamon enabled-desklets)" = '@as []'
test ! -e "$HOME/.local/share/cinnamon/applets/goldengate@local"
test ! -e "$HOME/.local/share/cinnamon/extensions/RoundedCorners@klangman"
test ! -e "$HOME/.config/autostart/gg27-plank.desktop"
test ! -e "$HOME/.local/share/applications/org.goldengate27.Launchpad.desktop"
test ! -e "$HOME/.config/plank/dock1/launchers/gg27-apps.dockitem"
test ! -e "$HOME/.config/gtk-3.0/bookmarks"
TEST
printf '%s\n' 'Clean profile install, theme switches, repeat install and restore passed.'
