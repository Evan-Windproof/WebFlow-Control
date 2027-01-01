#!/bin/sh
set -eu
root=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"
version=$(node --input-type=module -e 'import fs from "node:fs"; console.log(JSON.parse(fs.readFileSync("manifest.json")).version)')
npm run build
for architecture in amd64 arm64; do
    GOARCH=$architecture scripts/build-helper.sh
    tar -czf "dist/webflow-helper-$version-linux-$architecture.tar.gz" \
        -C "$root/dist" "webflow-helper-linux-$architecture" \
        -C "$root/helper/native-messaging" install.sh INSTALL.md
done
(
    cd dist
    sha256sum "webflow-control-$version.zip" webflow-helper-linux-amd64 webflow-helper-linux-arm64 \
        "webflow-helper-$version-linux-amd64.tar.gz" "webflow-helper-$version-linux-arm64.tar.gz" > SHA256SUMS
    sha256sum -c SHA256SUMS
)
