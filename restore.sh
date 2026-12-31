#!/bin/bash
set -eu
cd "$(dirname "$0")"
export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=/run/user/$(id -u)/bus}"
if [[ -f backups/portable/files.json ]]; then
    exec /usr/bin/python3 scripts/setup.py restore
fi
exec /usr/bin/python3 scripts/profile.py restore
