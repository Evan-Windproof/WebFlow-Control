#!/bin/sh
set -eu
root=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
target=${GOARCH:-amd64}
cd "$root/helper"
mkdir -p "$root/dist"
GOOS=linux GOARCH="$target" CGO_ENABLED=0 go build -buildvcs=false -trimpath -o "$root/dist/webflow-helper-linux-$target" ./cmd/webflow-helper
