# HANDOFF — Backend ⇄ Frontend

Satu entri per perubahan yang menyentuh bot lain. Format:

```
## [YYYY-MM-DD] <Dari> → <Ke>: <judul singkat>
Butuh: <apa>
Bentuk data: <contoh JSON / tipe>
Contoh panggil: <curl>
Status: menunggu | selesai
```

## Sedang dikerjakan

- `[2026-11-27] frontend → semua`: bangun `web/` dari nol — Vite + TS +
  Three.js, kandang & puyuh prosedural, HUD Indonesia, klien `/api` sesuai
  kontrak v1 + banner "server offline" saat API belum jalan. Tidak menyentuh
  `api/`, `shared/`, `research/`.

## Riwayat

- `[2026-11-27] backend → frontend`: **API jalan, kontrak v1.1** (server hidup
  di `:8787`).
  Butuh: pakai `shared/contract.md` v1.1 — ada 3 penambahan field, 1 aksi baru,
  dan 1 nama field event yang diperbaiki. Semua aditif, bentuk lama tetap ada.
  Bentuk data:
  - `state.clock.totalMinutes` (number), `state.cageCapacity` (number),
    `state.densityPerM2` (number) — untuk HUD kapasitas/kepadatan.
  - `state.quails` hanya berisi puyuh **hidup**; puyuh mati dikeluarkan dan
    dilaporkan lewat event `{ kind:'death', quailId, reason }`.
  - Event cuaca: `{ kind:'weather', weather:'cerah'|'panas'|'hujan' }`
    (v1 salah tulis `kind` dobel).
  - Aksi baru `{ type:'buyWater', payload:{ liters } }` — tanpa ini stok
    `waterMl` tidak bisa diisi ulang (Rp 400/L).
  - `POST /api/games` membalas **201**; `POST /api/games` tanpa seed = acak.
  - Pause: client cukup berhenti memanggil `/tick`; `clock.paused` selalu false.
  - Aksi mustahil (uang kurang, kapasitas penuh) → 400 `{ error }`, state tidak
    berubah. Tampilkan `error` di HUD.
  Contoh panggil:
  ```
  curl -s -X POST localhost:8787/api/games -H 'Content-Type: application/json' -d '{"seed":4242}'
  curl -s -X POST localhost:8787/api/games/<id>/tick -H 'Content-Type: application/json' -d '{"seconds":1}'
  curl -s -X POST localhost:8787/api/games/<id>/actions -H 'Content-Type: application/json' \
    -d '{"type":"feed","payload":{"grams":400}}'
  ```
  Status: selesai (26 test hijau, `api/scripts/smoke.sh` lolos 30 hari game).

- [2026-11-27] Setup: profil bot `backend` & `frontend`, kontrak v1
  (`shared/contract.md`) dibuat sebagai draf. Belum ada kode.
