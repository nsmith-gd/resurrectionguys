#!/usr/bin/env bash
# CI-style check: imports the project, fails on script errors, then runs a
# headless host + client on localhost and requires both to connect.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
G="$ROOT/tools/godot.sh"
LOG="$(mktemp -d)"
echo "== import"
"$G" --headless --import >"$LOG/import.log" 2>&1 || true
if grep -E "SCRIPT ERROR|Parse Error|Failed to load" "$LOG/import.log"; then echo "IMPORT FAILED"; exit 1; fi
echo "== netcode smoke test (host + client on localhost)"
"$G" --headless -- --host --smoke >"$LOG/host.log" 2>&1 & HP=$!
sleep 1
"$G" --headless -- --join=127.0.0.1 --smoke >"$LOG/client.log" 2>&1 & CP=$!
set +e; wait $CP; C=$?; wait $HP; H=$?; set -e
grep -h -E "SMOKE|SCRIPT ERROR|\[Net\]" "$LOG/host.log" "$LOG/client.log" || true
if [ $H -ne 0 ] || [ $C -ne 0 ] || grep -q "SCRIPT ERROR" "$LOG"/*.log; then echo "CHECK FAILED (logs in $LOG)"; exit 1; fi
echo "CHECK OK"
