#!/usr/bin/env bash
# Bukti persistensi: state harus identik setelah server dimatikan (SIGTERM)
# dan dijalankan ulang dengan DATA_DIR yang sama.
# Pemakaian: ./scripts/restart-check.sh   (butuh curl, jq, setsid)
# Sengaja memakai port & DATA_DIR sendiri supaya tidak mengganggu :8787.
set -euo pipefail

PORT="${PORT:-8799}"
DATA=$(mktemp -d)
BASE="http://localhost:$PORT/api"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGID=""

alive() { curl -sf -m 1 "$BASE/health" >/dev/null 2>&1; }

start() {
  # `node --import tsx` (bukan CLI tsx) supaya PID yang dicatat = proses server.
  ( cd "$ROOT" && exec env PORT="$PORT" DATA_DIR="$DATA" node --import tsx src/index.ts ) \
    >"$DATA/server.log" 2>&1 &
  PGID=$!
  for _ in $(seq 1 80); do
    if alive; then return 0; fi
    sleep 0.25
  done
  echo "server gagal start"; cat "$DATA/server.log"; exit 1
}

stop() {
  [ -n "$PGID" ] || return 0
  kill -TERM "$PGID" 2>/dev/null || true
  for _ in $(seq 1 40); do
    if ! alive; then break; fi
    sleep 0.25
  done
  kill -KILL "$PGID" 2>/dev/null || true
  wait "$PGID" 2>/dev/null || true
  PGID=""
}

cleanup() { stop; rm -rf "$DATA"; }
trap cleanup EXIT

echo "== start #1 (port $PORT, data $DATA)"
start
ID=$(curl -s -X POST "$BASE/games" -H 'Content-Type: application/json' -d '{"seed":4242}' | jq -r '.state.id')
echo "id=$ID"

for _ in $(seq 1 9); do curl -s -X POST "$BASE/games/$ID/tick" -H 'Content-Type: application/json' -d '{"seconds":10}' >/dev/null; done
curl -s -X POST "$BASE/games/$ID/actions" -H 'Content-Type: application/json' -d '{"type":"feed","payload":{"grams":400}}' >/dev/null
curl -s -X POST "$BASE/games/$ID/actions" -H 'Content-Type: application/json' -d '{"type":"buyQuail","payload":{"count":2}}' >/dev/null

BEFORE=$(curl -s "$BASE/games/$ID" | jq -S '.state')
echo "$BEFORE" | jq '{day:.clock.day, totalMinutes:.clock.totalMinutes, money, quails:(.quails|length), nextQuailSeq, feederGram}'

echo "== matikan server (SIGTERM)"
stop
sleep 1

echo "== start #2 dengan DATA_DIR sama"
start
AFTER=$(curl -s "$BASE/games/$ID" | jq -S '.state')
echo "$AFTER" | jq '{day:.clock.day, totalMinutes:.clock.totalMinutes, money, quails:(.quails|length), nextQuailSeq, feederGram}'

if [ "$BEFORE" = "$AFTER" ]; then
  echo "PERSISTENSI OK: state identik setelah restart"
else
  echo "PERSISTENSI GAGAL: state berbeda"
  diff <(echo "$BEFORE") <(echo "$AFTER") | head -20
  exit 1
fi

echo "== lanjut tick setelah restart (hari harus naik, tidak reset)"
for _ in $(seq 1 3); do curl -s -X POST "$BASE/games/$ID/tick" -H 'Content-Type: application/json' -d '{"seconds":10}' >/dev/null; done
curl -s "$BASE/games/$ID" | jq '{day:.state.clock.day, totalMinutes:.state.clock.totalMinutes, eggsTotal:.state.stats.eggsTotal}'
