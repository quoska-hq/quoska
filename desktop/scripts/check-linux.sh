#!/bin/bash
set -euo pipefail
[[ -f "${1:-}" && "$(uname -s)" == Linux ]] || exit 2
[[ -n "${DBUS_SESSION_BUS_ADDRESS:-}" ]] || { echo "Bitte mit dbus-run-session ausführen."; exit 2; }
# Use a private profile and extract the AppImage on runners without FUSE.
file=$(realpath "$1")
work=$(mktemp -d)
cleanup() {
  if [[ -n "${pid:-}" ]]; then kill "$pid" 2>/dev/null || true; fi
  rm -rf "$work"
}
trap cleanup EXIT
export HOME="$work" XDG_CONFIG_HOME="$work/config" XDG_DATA_HOME="$work/data"
cd "$work"
"$file" --appimage-extract >/dev/null
APPIMAGE="$file" ./squashfs-root/AppRun &
pid=$!
for i in {1..30}; do
  sleep 1
  kill -0 "$pid"
  if (( i >= 10 )) && xdotool search --onlyvisible --name '^Quoska$' >/dev/null; then
    echo "Das AppImage hat ein Quoska-Fenster geöffnet."
    exit 0
  fi
done
echo "Kein Fenster gefunden."
exit 1
