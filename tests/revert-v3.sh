#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d "$PWD/../../work/v3.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
mkdir -p "$tmp"/{logs,backups}
cp -r scripts tests applets configs previews README.md rollback-v2.sh "$tmp/"
cp -al backups/before-v3 "$tmp/backups/"
cd "$tmp"
./rollback-v2.sh
tar -xOf backups/before-v3/project.tar applets/goldengate@local/applet.js | cmp - applets/goldengate@local/applet.js
test ! -e scripts/v3/genie.js
echo 'v2 applet matches backup'
