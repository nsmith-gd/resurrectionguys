#!/usr/bin/env bash
# Linux/macOS/CI twin of build.ps1: same output, builds/ResurrectionGuys-<version>-<gitsha>.zip.
# Usage: ./build.sh [Shipping|Development]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"; cd "$ROOT"
CONFIG="${1:-Shipping}"
VERSION="$(tr -d '[:space:]' < VERSION)"
SHA="$(git rev-parse --short=7 HEAD)"
[ -n "$(git status --porcelain --untracked-files=no)" ] && SHA="$SHA-dirty"
NAME="ResurrectionGuys-$VERSION-$SHA"; [ "$CONFIG" = Development ] && NAME="$NAME-dev"
echo "== Building $NAME ($CONFIG)"
tools/get_godot.sh --templates >/dev/null
OUT="$ROOT/builds/$NAME"; rm -rf "$OUT"; mkdir -p "$OUT"
trap 'rm -f "$ROOT/build_info.json"' EXIT
printf '{"version":"%s","sha":"%s","config":"%s","built":"%s"}\n' "$VERSION" "$SHA" "$CONFIG" "$(date -u +%FT%TZ)" > build_info.json
tools/godot.sh --headless --import >/dev/null 2>&1 || true
MODE=--export-release; [ "$CONFIG" = Development ] && MODE=--export-debug
tools/godot.sh --headless "$MODE" Windows "$OUT/ResurrectionGuys.exe" 2>&1 | grep -vE "mesh_storage|Parameter \"m\"" || true
[ -f "$OUT/ResurrectionGuys.exe" ] || { echo "Export failed"; exit 1; }
printf 480 > "$OUT/steam_appid.txt"
if [ -d third_party/steam/win64 ]; then cp -r third_party/steam/win64/. "$OUT/"; else echo "WARNING: Steam runtime not found in third_party/steam/win64; packaging without it."; fi
cp VERSION "$OUT/"
rm -f "builds/$NAME.zip"; (cd "$OUT" && zip -qr "../$NAME.zip" .)
printf '%s.zip' "$NAME" > builds/latest.txt
echo "== Done: builds/$NAME.zip"
