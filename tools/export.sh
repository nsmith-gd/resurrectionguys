#!/usr/bin/env bash
# Exports standalone builds to build/. Needs templates: tools/get_godot.sh --templates
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$ROOT/build/linux" "$ROOT/build/windows"
"$ROOT/tools/godot.sh" --headless --import >/dev/null 2>&1 || true
"$ROOT/tools/godot.sh" --headless --export-release "Linux" "$ROOT/build/linux/ResurrectionGuys.x86_64"
"$ROOT/tools/godot.sh" --headless --export-release "Windows" "$ROOT/build/windows/ResurrectionGuys.exe"
ls -la "$ROOT/build/linux" "$ROOT/build/windows"
