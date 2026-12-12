#!/bin/bash
# Smoke test on a Mac. Mount read-only, copy as Finder would, then launch the
# copied executable. Only the process created here is stopped during cleanup.
set -euo pipefail
[[ "$(uname -s)" == Darwin && -f "${1:-}" ]] || { echo "Auf einem Mac ein DMG als Argument angeben."; exit 2; }
if pgrep -x quoska-desktop >/dev/null; then echo "Bitte Quoska vor dem Test beenden."; exit 2; fi
work=$(mktemp -d)
mkdir "$work/volume"
cleanup() {
  if [[ -n "${pid:-}" ]]; then kill "$pid" 2>/dev/null || true; fi
  if mount | grep -Fq " on $work/volume "; then
    hdiutil detach "$work/volume" || return
  fi
  rm -rf "$work"
}
trap cleanup EXIT
hdiutil verify "$1"
hdiutil attach -nobrowse -readonly -mountpoint "$work/volume" "$1"
app="$work/Quoska.app"
ditto "$work/volume/Quoska.app" "$app"
hdiutil detach "$work/volume"
binary="$app/Contents/MacOS/quoska-desktop"
lipo -verify_arch "$(uname -m)" "$binary"
codesign --verify --deep --strict --verbose=2 "$app"
if [[ -f "${1%.dmg}.app.tar.gz" ]]; then
  mkdir "$work/update"
  tar -xzf "${1%.dmg}.app.tar.gz" -C "$work/update"
  codesign --verify --deep --strict "$work/update/Quoska.app"
  diff -qr "$app" "$work/update/Quoska.app"
fi
if [[ "${2:-}" == "--distribution" ]]; then
  spctl --assess --type execute --verbose=2 "$app"
  xcrun stapler validate "$app"
fi
open -n "$app"
sleep 3
pid=$(pgrep -x quoska-desktop)
[[ "$pid" =~ ^[0-9]+$ ]]
sleep 10
kill -0 "$pid"
echo "Der kopierte Quoska-Prozess läuft nach zehn Sekunden."
