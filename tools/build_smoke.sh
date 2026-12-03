#!/usr/bin/env bash
# Build smoke check: runs the one-step package build (which itself boots the exported game headless
# to the menu+plot and checks the version), then checks the zip holds what the director needs.
# Prints SMOKE PASS / SMOKE FAIL. Used by .github/workflows/build-smoke.yml (with RG_REQUIRE_STEAM=1).
# Usage: tools/build_smoke.sh
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
fail() { echo; echo "SMOKE FAIL: $*"; exit 1; }

./build.sh Shipping || fail "the package build or its boot check failed (log above)"
ZIP="builds/$(cat builds/latest.txt)"
[ -f "$ZIP" ] || fail "builds/latest.txt names $ZIP, which doesn't exist"
FILES="$(unzip -Z1 "$ZIP")"
NEED="ResurrectionGuys.exe steam_appid.txt"
[ "${RG_REQUIRE_STEAM:-}" = 1 ] && NEED="$NEED steam_api64.dll libgodotsteam.windows.template_release.x86_64.dll"
for f in $NEED; do echo "$FILES" | grep -qx "$f" || fail "$ZIP is missing $f"; done
[ "$(unzip -p "$ZIP" steam_appid.txt)" = 480 ] || fail "steam_appid.txt isn't 480"
echo "SMOKE PASS: $ZIP boots to the menu and plot; contains: $(echo $FILES)"
