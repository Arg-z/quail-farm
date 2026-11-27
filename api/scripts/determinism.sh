#!/usr/bin/env bash
# Bukti HTTP: determinisme (seed sama + urutan sama → state sama) dan aksi
# mustahil 400 tanpa mutasi state. Pemakaian: ./scripts/determinism.sh [base]
set -euo pipefail
API="${1:-http://localhost:8787}/api"
jqget() { jq -cS 'del(.state.id)' ; }   # sort keys, buang id acak

mk() { curl -sf -X POST "$API/games" -H 'Content-Type: application/json' -d '{"seed":31337}' | jq -r '.state.id'; }

seq_for() {
  local id="$1"
  curl -sf -X POST "$API/games/$id/tick" -H 'Content-Type: application/json' -d '{"seconds":10}' >/dev/null
  curl -sf -X POST "$API/games/$id/actions" -H 'Content-Type: application/json' -d '{"type":"feed","payload":{"grams":1500}}' >/dev/null
  curl -sf -X POST "$API/games/$id/actions" -H 'Content-Type: application/json' -d '{"type":"water","payload":{"ml":1500}}' >/dev/null
  curl -sf -X POST "$API/games/$id/tick" -H 'Content-Type: application/json' -d '{"seconds":7.5}' >/dev/null
  curl -sf -X POST "$API/games/$id/actions" -H 'Content-Type: application/json' -d '{"type":"buyQuail","payload":{"count":3}}' >/dev/null
  curl -sf -X POST "$API/games/$id/actions" -H 'Content-Type: application/json' -d '{"type":"clean"}' >/dev/null
  curl -sf -X POST "$API/games/$id/tick" -H 'Content-Type: application/json' -d '{"seconds":0.25}' >/dev/null
  curl -sf -X POST "$API/games/$id/actions" -H 'Content-Type: application/json' -d '{"type":"collectEggs"}' >/dev/null || true
  curl -sf "$API/games/$id"
}

A=$(mk); B=$(mk)
SA=$(seq_for "$A" | jqget | sha256sum | cut -d' ' -f1)
SB=$(seq_for "$B" | jqget | sha256sum | cut -d' ' -f1)
echo "game A=$A sha256=$SA"
echo "game B=$B sha256=$SB"
[ "$SA" = "$SB" ] || { echo "GAGAL: state berbeda padahal seed+urutan sama"; exit 1; }

BEFORE=$(curl -sf "$API/games/$A" | jq -cS '.state' | sha256sum | cut -d' ' -f1)
for BODY in '{"type":"buyFeed","payload":{"kg":1000}}' '{"type":"water","payload":{"ml":0}}' \
            '{"type":"upgrade","payload":{"target":"atap"}}' '{"type":"cull","payload":{"quailIds":["q404"]}}'; do
  CODE=$(curl -s -o /tmp/det_err.json -w '%{http_code}' -X POST "$API/games/$A/actions" \
    -H 'Content-Type: application/json' -d "$BODY")
  echo "400 ok [$CODE]: $BODY → $(jq -r '.error' /tmp/det_err.json)"
  [ "$CODE" = "400" ] || { echo "GAGAL: harus 400"; exit 1; }
done
AFTER=$(curl -sf "$API/games/$A" | jq -cS '.state' | sha256sum | cut -d' ' -f1)
echo "sha256 state sebelum=$BEFORE sesudah=$AFTER"
[ "$BEFORE" = "$AFTER" ] || { echo "GAGAL: state berubah oleh aksi yang ditolak"; exit 1; }
echo "DETERMINISME OK: seed sama + urutan sama → state sama; 4 aksi mustahil 400 tanpa mutasi"
