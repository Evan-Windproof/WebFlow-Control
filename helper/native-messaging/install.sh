#!/bin/sh
set -eu
umask 077
version=1.0.0
action=${1:-}
browser=${2:-both}
case "$browser" in firefox|librewolf|both) ;; *) echo "Choose firefox, librewolf or both." >&2; exit 2 ;; esac
case "$action" in install|update|uninstall|check) ;; *)
    echo "Usage: $0 install|update|uninstall|check firefox|librewolf|both [path-to-webflow-helper]" >&2
    exit 2 ;;
esac
case "${WEBFLOW_INSTALL_HOME:-$HOME}" in
    /*) home_directory=${WEBFLOW_INSTALL_HOME:-$HOME} ;;
    *) echo "The installation directory must be absolute." >&2; exit 2 ;;
esac
base="$home_directory/.local/share/webflow-control"
binary="$base/webflow-helper"
firefox="$home_directory/.mozilla/native-messaging-hosts"
librewolf="$home_directory/.librewolf/native-messaging-hosts"

check_binary() {
    path=$1
    [ -x "$path" ] || { printf '%s\n' "Missing executable: $path" >&2; return 1; }
    found=$("$path" --version) || { echo "Cannot execute Helper on this machine." >&2; return 1; }
    [ "$found" = "$version" ] || { printf '%s\n' "Expected Helper $version, found $found." >&2; return 1; }
    printf '%s\n' "Helper $found: $path"
}

if [ "$action" = install ] || [ "$action" = update ]; then
    case "$(uname -m)" in
        x86_64) architecture=amd64 ;;
        aarch64|arm64) architecture=arm64 ;;
        *) echo "Unsupported Linux architecture." >&2; exit 1 ;;
    esac
    source=${3:-$(dirname -- "$0")/webflow-helper-linux-$architecture}
    mkdir -p "$base"
    temp_binary=$(mktemp "$base/helper.XXXXXX")
    trap 'rm -f "$temp_binary"' EXIT HUP INT TERM
    install -m 0755 "$source" "$temp_binary"
    check_binary "$temp_binary"
    mv -f "$temp_binary" "$binary"
    trap - EXIT HUP INT TERM
fi

handle_manifest() {
    directory=$1
    manifest="$directory/webflow_helper.json"
    if [ "$action" = uninstall ]; then
        rm -f "$manifest"
        return
    fi
    if [ "$action" != check ]; then mkdir -p "$directory"; fi
    python3 - "$action" "$manifest" "$binary" <<'PY'
import json
import os
from pathlib import Path
import sys
import tempfile

action, name, binary = sys.argv[1:]
target = Path(name)
expected = {
    "name": "webflow_helper",
    "description": "WebFlow Control local mapping proxy",
    "path": binary,
    "type": "stdio",
    "allowed_extensions": ["webflow-control@evan-windproof"],
}
if action != "check":
    with tempfile.NamedTemporaryFile(mode="w", dir=target.parent, encoding="utf-8", delete=False) as stream:
        temporary = Path(stream.name)
        try:
            json.dump(expected, stream, indent=2)
            stream.write("\n")
            stream.close()
            temporary.replace(target)
        finally:
            temporary.unlink(missing_ok=True)
try:
    current = json.loads(target.read_text(encoding="utf-8"))
except (OSError, ValueError) as error:
    sys.exit(f"Cannot read Native Messaging manifest {target}: {error}")
for field in ("name", "path", "type", "allowed_extensions"):
    if not isinstance(current, dict) or current.get(field) != expected[field]:
        sys.exit(f"Invalid {field} in Native Messaging manifest {target}")
if not os.access(current["path"], os.X_OK):
    sys.exit(f"Helper is not executable: {binary}")
print(f"Verified Native Messaging manifest: {target}")
PY
}
if [ "$action" != uninstall ]; then check_binary "$binary"; fi
case "$browser" in firefox|both) handle_manifest "$firefox" ;; esac
case "$browser" in librewolf|both) handle_manifest "$librewolf" ;; esac
if [ "$action" = uninstall ] && [ ! -e "$firefox/webflow_helper.json" ] && [ ! -e "$librewolf/webflow_helper.json" ]; then
    rm -f "$binary"
fi
printf '%s\n' "WebFlow Helper: $action ($browser)"
