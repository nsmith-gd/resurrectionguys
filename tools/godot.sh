#!/usr/bin/env bash
# Runs Godot: $GODOT if set, else godot on PATH, else the copy from tools/get_godot.sh.
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [ -n "${GODOT:-}" ]; then G="$GODOT"
elif [ -x "$ROOT/.godot-bin/godot" ]; then G="$ROOT/.godot-bin/godot"
elif command -v godot >/dev/null; then G="$(command -v godot)"
else echo "Godot not found. Run tools/get_godot.sh first." >&2; exit 2; fi
exec "$G" --path "$ROOT" "$@"
