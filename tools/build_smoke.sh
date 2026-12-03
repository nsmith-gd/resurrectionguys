#!/usr/bin/env bash
# Build smoke check: runs the one-step package build, then boots the packaged game headless and
# requires it to reach the greybox plot with no script errors. Prints SMOKE PASS / SMOKE FAIL
# with the relevant log. Used by .github/workflows/build-smoke.yml on every merge to main.
# Usage: tools/build_smoke.sh
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
fail() { echo; echo "SMOKE FAIL: $*"; exit 1; }

echo "== 1/3 package build (build.sh)"
./build.sh Shipping || fail "the package build failed (log above)"
ZIP="builds/$(cat builds/latest.txt)"; DIR="${ZIP%.zip}"
[ -f "$ZIP" ] || fail "no zip produced"
echo "== 2/3 boot the packaged game headless (--boot-check)"
# The exe embeds the game data; the Linux editor binary can boot that exact data with --main-pack.
LOG="builds/boot.log"
timeout 60 tools/godot.sh --headless --main-pack "$DIR/ResurrectionGuys.exe" -- --boot-check > "$LOG" 2>&1
CODE=$?
grep -vE 'mesh_storage\.h|Parameter "m" is null' "$LOG" | grep -E "BOOT CHECK|SCRIPT ERROR|Parse Error|ERROR" || true
if grep -qE "SCRIPT ERROR|Parse Error" "$LOG"; then fail "script errors while booting the packaged game"; fi
if [ $CODE -ne 0 ] || ! grep -q "BOOT CHECK PASS" "$LOG"; then
  echo "--- boot log ---"; grep -vE 'mesh_storage\.h|Parameter "m" is null' "$LOG" | tail -n 40
  fail "the packaged game did not boot into the plot (exit $CODE)"
fi
echo "== 3/3 boot the packaged game into the look-dev night plot (--lookdev --boot-check)"
LOG2="builds/boot-lookdev.log"
timeout 60 tools/godot.sh --headless --main-pack "$DIR/ResurrectionGuys.exe" -- --lookdev --boot-check > "$LOG2" 2>&1
CODE=$?
grep -E "LOOKDEV CHECK|SCRIPT ERROR|Parse Error" "$LOG2" || true
if [ $CODE -ne 0 ] || ! grep -q "LOOKDEV CHECK PASS" "$LOG2" || grep -qE "SCRIPT ERROR|Parse Error" "$LOG2"; then
  echo "--- boot log ---"; grep -vE 'mesh_storage\.h|Parameter "m" is null' "$LOG2" | tail -n 40
  fail "the packaged game did not open the look-dev night plot (exit $CODE)"
fi
echo "SMOKE PASS: $ZIP boots into the plot and opens the look-dev night plot"
