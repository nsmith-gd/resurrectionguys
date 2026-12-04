#!/usr/bin/env bash
# Linux/macOS/CI twin of build.ps1: same output, builds/ResurrectionGuys-<version>-<gitsha>.zip.
# Full engine output goes to builds/build.log; a failure prints BUILD FAILED and the log tail.
# Usage: ./build.sh [Shipping|Development|Web]   (Web: only the browser game into builds/, no Godot; used by tools/smoke.cjs)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"; cd "$ROOT"
CONFIG="${1:-Shipping}"
mkdir -p builds; LOG="$ROOT/builds/build.log"; echo "Resurrection Guys build log $(date -u)" > "$LOG"
fail() { echo; echo "BUILD FAILED: $*"; echo "--- last lines of builds/build.log ---"; tail -n 40 "$LOG"; exit 1; }
step() { echo "== $*"; echo "== $*" >> "$LOG"; }
VERSION="$(tr -d '[:space:]' < VERSION)"
# The sha only labels the build: never fatal (no git, a plain copy, or a folder owned by another user).
if SHA="$(git -c safe.directory='*' rev-parse --short=7 HEAD 2>/dev/null)"; then
  [ -n "$(git -c safe.directory='*' status --porcelain --untracked-files=no)" ] && SHA="$SHA-dirty"
else SHA="${RG_BUILD_SHA:-nogit}"; SHA="${SHA:0:7}"; echo "Note: no git checkout; labelling this build '$SHA'."; fi
NAME="ResurrectionGuys-$VERSION-$SHA"; [ "$CONFIG" = Development ] && NAME="$NAME-dev"
step "Building $NAME ($CONFIG)"
step "Copying the browser game (index.html) into builds"
rm -rf builds/web && cp index.html builds/ && cp -r web builds/web
printf "window.RG_BUILD = { version: '%s', sha: '%s', built: '%s' };\n" "$VERSION" "$SHA" "$(date -u +%FT%TZ)" > builds/build-info.js
for f in index.html build-info.js web/plot.js web/vendor/three.module.min.js web/vendor/rapier.es.js; do [ -f "builds/$f" ] || fail "browser game file missing from builds: $f"; done
if [ "$CONFIG" = Web ]; then echo "BUILD OK: builds/index.html (browser game only)"; exit 0; fi
tools/get_godot.sh --templates >> "$LOG" 2>&1 || fail "could not fetch Godot or its export templates"
OUT="$ROOT/builds/$NAME"; rm -rf "$OUT"; mkdir -p "$OUT"
trap 'rm -f "$ROOT/build_info.json"' EXIT
printf '{"version":"%s","sha":"%s","config":"%s","built":"%s"}\n' "$VERSION" "$SHA" "$CONFIG" "$(date -u +%FT%TZ)" > build_info.json
step "Importing project"
tools/godot.sh --headless --import 2>&1 | grep -vE 'mesh_storage\.h|Parameter "m" is null|savepack: |^\s*\[ *[0-9]+% \]' >> "$LOG" || true
step "Exporting Windows build"
MODE=--export-release; [ "$CONFIG" = Development ] && MODE=--export-debug
set +e; tools/godot.sh --headless "$MODE" Windows "$OUT/ResurrectionGuys.exe" > "$LOG.export" 2>&1; CODE=$?; set -e
grep -vE 'mesh_storage\.h|Parameter "m" is null|savepack: |^\s*\[ *[0-9]+% \]' "$LOG.export" >> "$LOG"; rm -f "$LOG.export"
grep -qE "SCRIPT ERROR|Parse Error|Failed to load script" "$LOG" && fail "a game script failed to compile (see SCRIPT ERROR / Parse Error above)"
[ "$CODE" -eq 0 ] && [ -f "$OUT/ResurrectionGuys.exe" ] || fail "Godot export failed (exit code $CODE)"
printf 480 > "$OUT/steam_appid.txt"
# Steam runtime (GodotSteam DLL + steam_api64.dll) is exported by addons/godotsteam itself.
if [ -d third_party/steam/win64 ]; then cp -r third_party/steam/win64/. "$OUT/"; fi
[ -f "$OUT/steam_api64.dll" ] || fail "Steam runtime (steam_api64.dll) missing from the package"
cp VERSION "$OUT/"
step "Zipping"
rm -f "builds/$NAME.zip"; (cd "$OUT" && zip -qr "../$NAME.zip" .)
printf '%s.zip' "$NAME" > builds/latest.txt
echo "BUILD OK: builds/$NAME.zip"
