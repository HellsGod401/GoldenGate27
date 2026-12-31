#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
b=backups/original
test ! -e "$b"
mkdir -p "$b"
chmod 700 backups
for path in org/cinnamon org/nemo org/gnome/desktop/interface net/launchpad/plank org/x/velocitty; do
 dconf dump "/$path/" > "$b/${path//\//-}.ini"
done
dpkg-query -W > "$b/packages"
files=()
for f in .config/{cinnamon,plank,autostart,gtk-3.0,gtk-4.0,ulauncher} .local/share/{cinnamon,icons,plank/themes,themes} .themes; do
 if [[ -e "$HOME/$f" ]]; then files+=("$f"); fi
done
tar -C "$HOME" -cf "$b/desktop.tar" "${files[@]}"
cp "$HOME/.config/gtk-3.0/bookmarks" "$b/bookmarks"
cd "$b"
tar tf desktop.tar >/dev/null
sha256sum *.ini desktop.tar bookmarks packages > SHA256SUMS
sha256sum -c SHA256SUMS
