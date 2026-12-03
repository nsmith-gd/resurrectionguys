#!/usr/bin/env bash
# CI-style check: imports the project, fails on script errors, then runs a
# headless host + client on localhost (both bot-driven: walk + dig) and requires
# both to see each other move, see both dug graves, and input latency <= 100 ms.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
G="$ROOT/tools/godot.sh"
LOG="$(mktemp -d)"
echo "== import"
"$G" --headless --import >"$LOG/import.log" 2>&1 || true
if grep -E "SCRIPT ERROR|Parse Error|Failed to load" "$LOG/import.log"; then echo "IMPORT FAILED"; exit 1; fi
echo "== netcode smoke test (host + client on localhost)"
"$G" --headless -- --host --bot --smoke >"$LOG/host.log" 2>&1 & HP=$!
sleep 1
"$G" --headless -- --join=127.0.0.1 --bot --smoke >"$LOG/client.log" 2>&1 & CP=$!
set +e; wait $CP; C=$?; wait $HP; H=$?; set -e
grep -h -E "SMOKE|Smoke|SCRIPT ERROR|ERROR|\[Net\]" "$LOG/host.log" "$LOG/client.log" || true
if [ $H -ne 0 ] || [ $C -ne 0 ] || grep -q "SCRIPT ERROR" "$LOG"/*.log; then echo "CHECK FAILED (logs in $LOG)"; exit 1; fi
echo "== online transport smoke test (Steam's MessagePeer over a localhost UDP wire: host, client, late joiner)"
"$G" --headless -- --host --net=udp --bot --smoke --smoke-players=3 --smoke-linger=7 >"$LOG/uhost.log" 2>&1 & HP=$!
sleep 1
"$G" --headless -- --join=127.0.0.1 --net=udp --bot --smoke --smoke-players=3 --smoke-linger=4 >"$LOG/uclient.log" 2>&1 & CP=$!
sleep 3
"$G" --headless -- --join=127.0.0.1 --net=udp --bot --smoke --smoke-players=3 --smoke-after=5 --smoke-linger=4 >"$LOG/ulate.log" 2>&1 & LP=$!
set +e; wait $LP; L=$?; wait $CP; C=$?; wait $HP; H=$?; set -e
grep -h -E "SMOKE|Smoke|SCRIPT ERROR" "$LOG/uhost.log" "$LOG/uclient.log" "$LOG/ulate.log" || true
if [ $H -ne 0 ] || [ $C -ne 0 ] || [ $L -ne 0 ] || grep -q "SCRIPT ERROR" "$LOG"/u*.log; then echo "CHECK FAILED (logs in $LOG)"; exit 1; fi
echo "== gameplay checks (tests/*_check.tscn)"
for t in "$ROOT"/tests/*_check.tscn; do
  [ -e "$t" ] || continue
  name="$(basename "$t" .tscn)"
  # A hung check fails (after 5 min) instead of stalling CI until its job timeout.
  if ! timeout 300 "$G" --headless "res://tests/$name.tscn" >"$LOG/$name.log" 2>&1 || grep -q "SCRIPT ERROR" "$LOG/$name.log"; then
    grep -E "PASS|FAIL|RESULTS|SCRIPT ERROR" "$LOG/$name.log" || true
    echo "CHECK FAILED: $name (logs in $LOG)"; exit 1
  fi
  grep -h -E " PASS| FAIL" "$LOG/$name.log" || true
done
echo "CHECK OK"
