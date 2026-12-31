#!/bin/bash
set -euo pipefail
out=$(realpath -m "${1:?Укажите каталог для файлов релиза}")
version=${2:?Укажите версию, например v4.2.0}
[[ $version =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
cd "$(dirname "$0")/.."
mkdir -p "$out"
archive="GoldenGate27-$version.tar.gz"
git archive --prefix=GoldenGate27/ --format=tar.gz -o "$out/$archive" HEAD
digest=$(sha256sum "$out/$archive" | cut -d' ' -f1)
git show HEAD:scripts/release-install.sh.in |
    sed -e "s/@VERSION@/$version/g" -e "s/@DIGEST@/$digest/g" > "$out/install.sh"
bash -n "$out/install.sh"
cd "$out"
sha256sum "$archive" install.sh > SHA256SUMS
sha256sum -c SHA256SUMS
