#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d "$PWD/../../work/v4.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
mkdir -p "$tmp"/{logs,backups}
cp -r scripts tests applets configs previews README.md rollback-v3.sh "$tmp/"
cp -al backups/before-v4 "$tmp/backups/"
cd "$tmp"
./rollback-v3.sh
tar -xOf backups/before-v4/project.tar applets/goldengate@local/applet.js | cmp - applets/goldengate@local/applet.js
test ! -e scripts/v4/genie.js
echo 'v3 applet matches backup'
