#!/usr/bin/env bash
# Fetches the pinned GodotSteam GDExtension (Godot 4.1-4.3 build, Steamworks 1.62) into addons/godotsteam/
# (binaries are gitignored). Keeps only Windows x86_64 + Linux x86_64. Exit 1 if it can't be fetched;
# build.sh then packages without Steam unless RG_REQUIRE_STEAM=1. build.ps1 has the same logic.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GS_VER="4.15"
GS_URL="https://codeberg.org/godotsteam/godotsteam/releases/download/v4.15-gde/godotsteam-4.15-gdextension-plugin-4.1-4.3.zip"
GS_SHA256="678f67e68b9c4b732c1b6c69b1a9f362b74e80f0a103dc63953583a5de6ee173"
DEST="$ROOT/addons/godotsteam"
STAMP="$DEST/.version"
if [ -f "$STAMP" ] && [ "$(cat "$STAMP")" = "$GS_SHA256" ] && [ -f "$DEST/godotsteam.gdextension" ]; then
  echo "GodotSteam $GS_VER already in addons/godotsteam"; exit 0
fi
mkdir -p "$ROOT/.godot-bin"; ZIP="$ROOT/.godot-bin/godotsteam-$GS_VER.zip"
if [ ! -f "$ZIP" ] || ! echo "$GS_SHA256  $ZIP" | sha256sum -c --status; then
  echo "Downloading GodotSteam $GS_VER..."
  curl -fsSL -o "$ZIP.part" "$GS_URL" || { rm -f "$ZIP.part"; echo "could not download $GS_URL"; exit 1; }
  echo "$GS_SHA256  $ZIP.part" | sha256sum -c --status || { rm -f "$ZIP.part"; echo "GodotSteam zip checksum mismatch"; exit 1; }
  mv "$ZIP.part" "$ZIP"
fi
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
unzip -q "$ZIP" 'addons/godotsteam/godotsteam.gdextension' 'addons/godotsteam/license.txt' \
  'addons/godotsteam/win64/*' 'addons/godotsteam/linux64/*' -d "$TMP"
mkdir -p "$DEST"; rm -rf "$DEST/win64" "$DEST/linux64"
cp -r "$TMP/addons/godotsteam/." "$DEST/"
mv "$DEST/license.txt" "$DEST/GODOTSTEAM_LICENSE.txt"
echo "$GS_SHA256" > "$STAMP"
echo "GodotSteam $GS_VER installed in addons/godotsteam"
