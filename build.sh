#!/usr/bin/env bash
# One-step packaged Windows build (Linux/macOS/CI twin of build.ps1, same steps and output):
#   pinned Godot 4.3 + templates + GodotSteam -> stamp version/sha -> export to build/windows/
#   -> boot the exported game headless to the menu+plot and check its version -> zip to
#   builds/ResurrectionGuys-<version>-<gitsha>.zip, named in builds/latest.txt.
# Full engine output goes to builds/build.log; a failure prints BUILD FAILED and the log tail.
# Usage: ./build.sh [Shipping|Development]     (RG_REQUIRE_STEAM=1: fail if GodotSteam can't be fetched)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"; cd "$ROOT"
CONFIG="${1:-Shipping}"
case "$CONFIG" in Shipping|Development) ;; *) echo "usage: ./build.sh [Shipping|Development]"; exit 2 ;; esac
mkdir -p builds; LOG="$ROOT/builds/build.log"; echo "Resurrection Guys build log $(date -u)" > "$LOG"
fail() { echo; echo "BUILD FAILED: $*"; echo "--- last lines of builds/build.log ---"; tail -n 40 "$LOG"; exit 1; }
step() { echo "== $*"; echo "== $*" >> "$LOG"; }
NOISE='mesh_storage\.h|Parameter "m" is null|savepack: |^\s*\[ *[0-9]+% \]'

# --- version + git sha --------------------------------------------------------
VERSION="$(tr -d '[:space:]' < VERSION)"
SHA="$(git rev-parse --short=7 HEAD)" || fail "not a git checkout"
[ -n "$(git status --porcelain --untracked-files=no)" ] && SHA="$SHA-dirty"
NAME="ResurrectionGuys-$VERSION-$SHA"; [ "$CONFIG" = Development ] && NAME="$NAME-dev"
step "Building $NAME ($CONFIG)"

# --- pinned Godot editor + export templates + GodotSteam ----------------------
step "Fetching Godot 4.3-stable + export templates (first run only, ~1 GB)"
tools/get_godot.sh --templates >> "$LOG" 2>&1 || fail "could not fetch Godot or its export templates"
step "Fetching GodotSteam (Steam runtime)"
if ! tools/get_steam.sh >> "$LOG" 2>&1; then
  [ "${RG_REQUIRE_STEAM:-}" = 1 ] && fail "could not fetch GodotSteam (RG_REQUIRE_STEAM=1)"
  echo "Note: could not fetch GodotSteam; packaging without the Steam runtime (direct-connect play still works)."
  rm -f addons/godotsteam/godotsteam.gdextension   # a .gdextension without its libraries would log load errors
fi

# Register the extension with the editor up front. Godot 4.3's headless --import hangs when it discovers a
# brand-new GDExtension mid-scan (it never quits); with it already in .godot/extension_list.cfg it just loads.
EXT_LIST=.godot/extension_list.cfg; GS_EXT=res://addons/godotsteam/godotsteam.gdextension
mkdir -p .godot; touch "$EXT_LIST"
if [ -f addons/godotsteam/godotsteam.gdextension ]; then grep -qxF "$GS_EXT" "$EXT_LIST" || echo "$GS_EXT" >> "$EXT_LIST"
else grep -vxF "$GS_EXT" "$EXT_LIST" > "$EXT_LIST.tmp" || true; mv "$EXT_LIST.tmp" "$EXT_LIST"; fi

# --- stamp, import, export to build/windows ---------------------------------
OUT="$ROOT/build/windows"; EXE="$OUT/ResurrectionGuys.exe"
rm -rf "$OUT"; mkdir -p "$OUT"
trap 'rm -f "$ROOT/build_info.json"' EXIT
printf '{"version":"%s","sha":"%s","config":"%s","built":"%s"}\n' "$VERSION" "$SHA" "$CONFIG" "$(date -u +%FT%TZ)" > build_info.json
step "Importing project"
set +e; timeout 900 tools/godot.sh --headless --import > "$LOG.part" 2>&1; CODE=$?; set -e
grep -vE "$NOISE" "$LOG.part" >> "$LOG"; rm -f "$LOG.part"
[ "$CODE" -eq 124 ] && fail "importing the project hung for 15 minutes"
step "Exporting Windows build to build/windows/"
MODE=--export-release; [ "$CONFIG" = Development ] && MODE=--export-debug
set +e; timeout 900 tools/godot.sh --headless "$MODE" Windows "$EXE" > "$LOG.part" 2>&1; CODE=$?; set -e
grep -vE "$NOISE" "$LOG.part" >> "$LOG"; rm -f "$LOG.part"
grep -qE "SCRIPT ERROR|Parse Error|Failed to load script" "$LOG" && fail "a game script failed to compile (see SCRIPT ERROR / Parse Error above)"
[ "$CODE" -eq 0 ] && [ -f "$EXE" ] || fail "Godot export failed (exit code $CODE)"
printf 480 > "$OUT/steam_appid.txt"   # Valve's Spacewar dev App ID until we have our own
cp VERSION "$OUT/"
if [ -f "$OUT/steam_api64.dll" ]; then STEAM="bundled"; else STEAM="not bundled"; fi

# --- boot the exported game headless: it must reach the menu+plot and show this version ---
step "Boot check: running the exported game headless"
# The exe embeds the game data; the pinned Linux editor boots that exact data with --main-pack
# (Windows can't run here; build.ps1 runs the exe itself).
set +e; timeout 90 tools/godot.sh --headless --main-pack "$EXE" -- --boot-check > "$LOG.part" 2>&1; CODE=$?; set -e
grep -vE "$NOISE" "$LOG.part" >> "$LOG"; BOOT="$(grep -vE "$NOISE" "$LOG.part")"; rm -f "$LOG.part"
WANT="v$VERSION ($SHA)"
echo "$BOOT" | grep -qE "SCRIPT ERROR|Parse Error" && fail "script errors while booting the exported game"
echo "$BOOT" | grep -q "BOOT CHECK PASS" && [ "$CODE" -eq 0 ] || fail "the exported game did not boot to the menu and plot (exit $CODE)"
echo "$BOOT" | grep "BOOT CHECK PASS" | grep -qF "version=$WANT" || fail "the exported game shows the wrong version (wanted \"$WANT\")"
echo "   boots to the menu and plot, menu shows \"$WANT\"; Steam runtime $STEAM"

# --- zip ----------------------------------------------------------------------
step "Zipping builds/$NAME.zip"
rm -f "builds/$NAME.zip"; (cd "$OUT" && zip -qr "$ROOT/builds/$NAME.zip" .)
printf '%s.zip' "$NAME" > builds/latest.txt
echo "BUILD OK: builds/$NAME.zip ($(cd "$OUT" && ls | tr '\n' ' '))"
