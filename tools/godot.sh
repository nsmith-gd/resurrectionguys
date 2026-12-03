#!/usr/bin/env bash
# Runs Godot: $GODOT if set, else godot on PATH, else the copy from tools/get_godot.sh.
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [ -n "${GODOT:-}" ]; then G="$GODOT"
elif [ -x "$ROOT/.godot-bin/godot" ]; then G="$ROOT/.godot-bin/godot"
elif command -v godot >/dev/null; then G="$(command -v godot)"
else echo "Godot not found. Run tools/get_godot.sh first." >&2; exit 2; fi
# Godot 4.3's first --import of a fresh checkout hangs when it has to discover a GDExtension
# (GodotSteam) itself; telling it about the extensions up front avoids that.
if [ ! -f "$ROOT/.godot/extension_list.cfg" ]; then
  mkdir -p "$ROOT/.godot"
  (cd "$ROOT" && find addons -name '*.gdextension' 2>/dev/null | sed 's|^|res://|') > "$ROOT/.godot/extension_list.cfg"
fi
exec "$G" --path "$ROOT" "$@"
