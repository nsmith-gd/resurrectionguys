#!/usr/bin/env bash
# Downloads the pinned Godot editor (Linux x86_64) into .godot-bin/ (gitignored).
# Pass --templates to also install export templates (~1 GB) for building binaries.
set -euo pipefail
VER="4.3-stable"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN_DIR="$ROOT/.godot-bin"
mkdir -p "$BIN_DIR"
if [ ! -x "$BIN_DIR/godot" ]; then
  echo "Downloading Godot $VER..."
  curl -fL -o "$BIN_DIR/godot.zip" "https://github.com/godotengine/godot/releases/download/$VER/Godot_v${VER}_linux.x86_64.zip"
  (cd "$BIN_DIR" && unzip -oq godot.zip && mv "Godot_v${VER}_linux.x86_64" godot && rm godot.zip)
fi
if [ "${1:-}" = "--templates" ]; then
  TPL_DIR="$HOME/.local/share/godot/export_templates/${VER/-/.}"
  if [ ! -f "$TPL_DIR/linux_release.x86_64" ]; then
    echo "Downloading export templates..."
    curl -fL -o "$BIN_DIR/tpl.tpz" "https://github.com/godotengine/godot/releases/download/$VER/Godot_v${VER}_export_templates.tpz"
    mkdir -p "$TPL_DIR"
    (cd "$BIN_DIR" && unzip -oq tpl.tpz && mv templates/* "$TPL_DIR/" && rm -rf templates tpl.tpz)
  fi
fi
"$BIN_DIR/godot" --version
