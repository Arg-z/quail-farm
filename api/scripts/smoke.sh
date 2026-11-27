#!/usr/bin/env bash
# Smoke test nyata terhadap server yang sedang jalan (default :8787).
# Pemakaian: ./scripts/smoke.sh [base_url]
#
# Alur: buat game seed 4242 → pelihara 30 hari game (90 tick @10 s) sambil
# memberi pakan/air, membersihkan kotoran, memanen & menjual telur, membeli
# stok → cek invarian state → cek aksi mustahil 400 tanpa mengubah state.
# Semua kegagalan membuat skrip exit != 0 (tidak ada "lolos" palsu).
set -euo pipefail

API="${1:-http://localhost:8787}/api"
GAMES="$API/games"

fail() { echo "GAGAL: $*" >&2; exit 1; }

echo "== health =="
HEALTH=$(curl -sf -m 5 "$API/health") || fail "server tidak menjawab $API/health"
echo "$HEALTH" | jq -e '.ok == true' >/dev/null || fail "health bukan {ok:true}: $HEALTH"

echo "== buat game (seed 4242) =="
CREATED=$(curl -sf -m 5 -X POST "$GAMES" -H 'Content-Type: application/json' -d '{"seed":4242}') \
  || fail "POST /api/games gagal"
ID=$(echo "$CREATED" | jq -r '.state.id')
echo "id=$ID"

# post <path> <body-json> — cetak body; exit != 0 kalau HTTP >= 400
post() {
  local path="$1" body="$2" out code
  out=$(curl -s -m 10 -w '\n%{http_code}' -X POST "$GAMES/$ID/$path" \
        -H 'Content-Type: application/json' -d "$body") || fail "curl $path error"
  code=$(echo "$out" | tail -n1)
  out=$(echo "$out" | sed '$d')
  if [ "$code" -ge 400 ]; then
    fail "POST /$path $body → HTTP $code: $out"
  fi
  printf '%s' "$out"
}

# post_soft: aksi rutin yang boleh ditolak (tempat penuh, tray kosong, dst).
# Tidak pernah menghentikan skrip; hasilnya diverifikasi lewat invarian.
post_soft() {
  curl -s -o /dev/null -m 10 -X POST "$GAMES/$ID/$1" \
    -H 'Content-Type: application/json' -d "$2" || true
}

state() { curl -sf -m 5 "$GAMES/$ID" | jq '.state'; }

check_invariants() {
  state | jq -e '
    .money >= 0 and
    .feedGram >= 0 and .waterMl >= 0 and
    .feederGram >= 0 and .feederGram <= .feederCapacityGram + 0.001 and
    .drinkerMl >= 0 and .drinkerMl <= .drinkerCapacityMl + 0.001 and
    .eggsInCage >= 0 and .eggsInCage <= 50 and
    .eggsInTray >= 0 and .eggsInTray <= .eggTrayCapacity and
    .manureKg >= 0 and
    (.quails | length) <= .cageCapacity and
    ([.quails[].id] | length) == ([.quails[].id] | unique | length) and
    ([.quails[] | (.hunger >= 0 and .hunger <= 1 and .health >= 0 and .health <= 1)] | all)
  ' >/dev/null || fail "invarian state dilanggar di tick $1"
}

# 30 hari game = 90 tick @10 s. Pemain rajin: jaga pakan/air tetap penuh,
# bersihkan nampan, panen & jual telur, beli stok saat menipis.
for i in $(seq 1 90); do
  post tick '{"seconds":10}' >/dev/null

  # isi tempat pakan/minum sebanyak ruang yang tersisa (server membatasi kapasitas)
  FS=$(state | jq -r '.feederCapacityGram - .feederGram')
  if [ "${FS%.*}" -gt 1 ]; then
    post_soft actions "{\"type\":\"feed\",\"payload\":{\"grams\":${FS%.*}}}"
  fi
  WS=$(state | jq -r '.drinkerCapacityMl - .drinkerMl')
  if [ "${WS%.*}" -gt 1 ]; then
    post_soft actions "{\"type\":\"water\",\"payload\":{\"ml\":${WS%.*}}}"
  fi

  if [ $((i % 2)) -eq 0 ]; then
    post_soft actions '{"type":"clean"}'
  fi

  # panen telur ke tray selama loop; penjualan diuji di akhir (tray L0 = 30)
  if [ $((i % 3)) -eq 0 ] && [ "$(state | jq -r '.eggsInCage')" -gt 0 ]; then
    post_soft actions '{"type":"collectEggs"}'
  fi

  if [ $((i % 6)) -eq 0 ]; then
    S=$(state)
    FEED=$(echo "$S" | jq -r '.feedGram')
    WATER=$(echo "$S" | jq -r '.waterMl')
    MONEY=$(echo "$S" | jq -r '.money')
    if [ "${FEED%.*}" -lt 8000 ] && [ "$MONEY" -gt 200000 ]; then
      post actions '{"type":"buyFeed","payload":{"kg":10}}' >/dev/null
    fi
    if [ "${WATER%.*}" -lt 5000 ] && [ "$MONEY" -gt 50000 ]; then
      post actions '{"type":"buyWater","payload":{"liters":10}}' >/dev/null
    fi
    check_invariants "$i"
  fi
done

echo "== state setelah 30 hari game =="
state | jq '{
  day: .clock.day,
  totalMinutes: .clock.totalMinutes,
  quails: (.quails | length),
  tier: .quails[0].tier,
  ageDays: .quails[0].ageDays,
  health: .quails[0].health,
  eggsTotal: .stats.eggsTotal,
  deaths: .stats.deaths,
  money,
  feedGram,
  waterMl,
  weather: .weather.kind,
  eggPricePerKg: .market.eggPricePerKg
}'

DAY=$(state | jq -r '.clock.day')
ALIVE=$(state | jq -r '.quails | length')
MONEY=$(state | jq -r '.money')
EGGS=$(state | jq -r '.stats.eggsTotal')
TIER=$(state | jq -r '.quails[0].tier // 0')

[ "$DAY" -ge 31 ] || fail "baru hari $DAY, harus >= 31"
[ "$ALIVE" -ge 15 ] || fail "puyuh tersisa $ALIVE, pemain rajin harus >= 15"
[ "$TIER" -eq 2 ] || fail "puyuh belum jadi layer (tier $TIER) setelah 30 hari"
[ "$EGGS" -gt 0 ] || fail "belum ada telur setelah 30 hari"
[ "${MONEY%.*}" -ge 0 ] || fail "uang negatif: $MONEY"

echo "== panen + jual telur =="
if [ "$(state | jq -r '.eggsInCage')" -gt 0 ]; then
  post actions '{"type":"collectEggs"}' | jq '{eggsInCage: .state.eggsInCage, eggsInTray: .state.eggsInTray, events: (.events|length)}'
else
  echo "tidak ada telur di kandang (sudah dipanen di loop)"
fi
TRAY=$(state | jq -r '.eggsInTray')
[ "$TRAY" -ge 1 ] || fail "tidak ada telur untuk dijual"
MONEY_BEFORE=$(state | jq -r '.money')
post actions "{\"type\":\"sellEggs\",\"payload\":{\"count\":$TRAY}}" | jq '{money: .state.money, eggsInTray: .state.eggsInTray}'
MONEY_AFTER=$(state | jq -r '.money')
[ "${MONEY_AFTER%.*}" -gt "${MONEY_BEFORE%.*}" ] || fail "uang tidak bertambah setelah jual $TRAY telur" 

echo "== upgrade kandang =="
post actions '{"type":"upgrade","payload":{"target":"cage"}}' \
  | jq '{upgrades: .state.upgrades, cageCapacity: .state.cageCapacity, money: .state.money}'
[ "$(state | jq -r '.cageCapacity')" -eq 72 ] || fail "upgrade kandang tidak menaikkan kapasitas jadi 72" 

echo "== aksi mustahil harus 400 dan state tidak berubah =="
BEFORE=$(state | jq -S .)
for BODY in \
  '{"type":"buyFeed","payload":{"kg":1000}}' \
  '{"type":"buyQuail","payload":{"count":999}}' \
  '{"type":"sellEggs","payload":{"count":1000}}' \
  '{"type":"upgrade","payload":{"target":"atap"}}' \
  '{"type":"cull","payload":{"quailIds":["q999999"]}}' \
  '{"type":"tidur"}'
do
  CODE=$(curl -s -o /tmp/smoke_err.json -w '%{http_code}' -X POST "$GAMES/$ID/actions" \
         -H 'Content-Type: application/json' -d "$BODY")
  [ "$CODE" = "400" ] || fail "$BODY → HTTP $CODE (harus 400): $(cat /tmp/smoke_err.json)"
  echo "400 ok: $BODY → $(jq -r '.error' /tmp/smoke_err.json)"
done
AFTER=$(state | jq -S .)
[ "$BEFORE" = "$AFTER" ] || { diff <(echo "$BEFORE") <(echo "$AFTER") | head -20; fail "state berubah oleh aksi yang ditolak"; }

echo "SMOKE OK: 30 hari game, ekonomi jalan, aksi mustahil 400 tanpa mutasi"
