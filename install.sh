#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"

if (( EUID == 0 )); then
    echo 'Запустите ./install.sh от обычного пользователя в графическом сеансе.' >&2
    exit 1
fi

source /etc/os-release
if [[ ${ID:-} != linuxmint || ${XDG_SESSION_TYPE:-} != x11 || ${XDG_CURRENT_DESKTOP:-} != *Cinnamon* ]]; then
    echo 'Для установки требуется Linux Mint Cinnamon с сеансом X11.' >&2
    exit 1
fi
version=$(cinnamon --version)
if [[ $version != 'Cinnamon 6.8.'* ]]; then
    echo "Профиль рассчитан на Cinnamon 6.8.x. Обнаружен $version." >&2
    exit 1
fi

export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=/run/user/$(id -u)/bus}"
if ! gdbus call --session --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus \
        --method org.freedesktop.DBus.NameHasOwner org.Cinnamon | grep -q true; then
    echo 'Откройте терминал внутри своего сеанса Cinnamon.' >&2
    exit 1
fi

packages=(plank python3-gi python3-gi-cairo gir1.2-gtk-3.0 gir1.2-dbusmenu-glib-0.4 dconf-cli fontconfig
          x11-utils pulseaudio-utils mint-themes mint-y-icons gvfs blueman)
missing=()
for package in "${packages[@]}"; do
    if ! dpkg-query -W -f='${db:Status-Status}\n' "$package" 2>/dev/null | grep -qx installed; then
        missing+=("$package")
    fi
done
if (( ${#missing[@]} )); then
    sudo apt-get update
    sudo apt-get install "${missing[@]}"
fi

if [[ -f backups/original/settings.json && ! -f backups/portable/files.json ]]; then
    echo 'GoldenGate27 уже установлен в этом профиле. Действующая резервная копия сохранена.'
    exec /usr/bin/python3 scripts/launcher.py install
fi
exec /usr/bin/python3 scripts/setup.py install
