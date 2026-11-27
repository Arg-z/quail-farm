#!/usr/bin/env bash
# Smoke test nyata terhadap server yang sedang jalan (default :8787).
# Pemakaian: ./scripts/smoke.sh [base_url]
# Membuat game seed 4242, memelihara 30 hari game (sampai layer + bertelur),
# lalu panen & jual telur, dan upgrade kandang.
set -euo pipefail

API="${1:-http://localhost:8787}/api"
ACT="$API/games"

echo "== health =="
curl -s "$API/health"; echo

echo "== buat game (seed 4242) =="
ID=$(curl -s -X POST "$ACT" -H 'Content-Type: application/json' -d '{"seed":4242}' | jq -r '.state.id')
echo "id=$ID"

post() { curl -s -X POST "$ACT/$ID/$1" -H 'Content-Type: application/json' -d "$2"; }

# 30 hari game = 90 tick @10s.
for i in $(seq 1 90); do
  post tick '{"seconds":10}' > /dev/null

  if [ $((i % 2)) -eq 0 ]; then
    post actions '{"type":"feed","payload":{"grams":400}}' > /dev/null
    post actions '{"type":"water","payload":{"ml":900}}' > /dev/null
    post actions '{"type":"clean"}' > /dev/null
  fi

  if [ $((i % 6)) -eq 0 ]; then
    STATE=$(curl -s "$ACT/$ID")
    if [ "$(echo "$STATE" | jq -r '.state.feedGram')" \< "5000" ]; then
      post actions '{"type":"buyFeed","payload":{"kg":10}}' > /dev/null
    fi
    if [ "$(echo "$STATE" | jq -r '.state.waterMl')" \< "4000" ]; then
      post actions '{"type":"buyWater","payload":{"liters":10}}' > /dev/null
    fi
  fi
done

echo "== state setelah 30 hari =="
curl -s "$ACT/$ID" | jq '{
  day: .state.clock.day,
  quails: (.state.quails | length),
  tier: .state.quails[0].tier,
  ageDays: .state.quails[0].ageDays,
  health: (.state.quails[0].health * 100 | round / 100),
  eggsInCage: .state.eggsInCage,
  deaths: .state.stats.deaths,
  money: .state.money,
  weather: .state.weather.kind,
  eggPricePerKg: .state.market.eggPricePerKg
}'

echo "== panen telur =="
post actions '{"type":"collectEggs"}' | jq '{eggsInCage: .state.eggsInCage, eggsInTray: .state.eggsInTray}'

echo "== jual 20 telur =="
post actions '{"type":"sellEggs","payload":{"count":20}}' | jq '{money: .state.money, eggsInTray: .state.eggsInTray, event: .events[0]}'

echo "== upgrade kandang =="
post actions '{"type":"upgrade","payload":{"target":"cage"}}' | jq '{upgrades: .state.upgrades, cageCapacity: .state.cageCapacity, money: .state.money}'
