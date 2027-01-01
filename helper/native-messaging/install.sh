#!/bin/sh
set -eu
action=${1:-}
browser=${2:-both}
case "$browser" in firefox|librewolf|both) ;; *) echo "Choose firefox, librewolf or both." >&2; exit 2 ;; esac
case "$action" in install|update|uninstall) ;; *)
    echo "Usage: $0 install|update|uninstall firefox|librewolf|both [path-to-webflow-helper]" >&2
    exit 2 ;;
esac

# Keep the binary and manifest scoped to the current OS user.
base="$HOME/.local/share/webflow-control"
binary="$base/webflow-helper"
if [ "$action" != uninstall ]; then
    source=${3:-./webflow-helper}
    mkdir -p "$base"
    install -m 0755 "$source" "$binary.new"
    mv -f "$binary.new" "$binary"
fi

update_manifest() {
    directory=$1
    manifest="$directory/webflow_helper.json"
    if [ "$action" = uninstall ]; then
        rm -f "$manifest"
        return
    fi
    mkdir -p "$directory"
    python3 - "$manifest" "$binary" <<'PY'
import json
from pathlib import Path
import sys

target = Path(sys.argv[1])
temporary = target.with_suffix(".tmp")
temporary.write_text(json.dumps({
    "name": "webflow_helper",
    "description": "WebFlow Control local mapping proxy",
    "path": sys.argv[2],
    "type": "stdio",
    "allowed_extensions": ["webflow-control@evan-windproof"],
}, indent=2) + "\n", encoding="utf-8")
temporary.replace(target)
PY
}
firefox="$HOME/.mozilla/native-messaging-hosts"
librewolf="$HOME/.librewolf/native-messaging-hosts"
case "$browser" in firefox|both) update_manifest "$firefox" ;; esac
case "$browser" in librewolf|both) update_manifest "$librewolf" ;; esac
if [ "$action" = uninstall ] && [ ! -e "$firefox/webflow_helper.json" ] && [ ! -e "$librewolf/webflow_helper.json" ]; then
    rm -f "$binary"
fi
printf '%s\n' "WebFlow Helper: $action ($browser)"
