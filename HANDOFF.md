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

- `[2026-11-27] frontend → semua`: QA visual + interaksi `web/` + perbaikan
  layout HUD layar pendek. **Selesai** — hasil QA ada di Riwayat (entri
  `frontend → backend` 08:40). File: `web/**`, `HANDOFF.md`.
- `[2026-11-27] frontend (sesi TUI) → semua`: checkpoint commit `6aaf0c3`
  (scaffold `web/` + kontrak v1.1). Perbaikan yang sudah diverifikasi di
  browser: dt animasi dipisah dari dt waktu nyata (sebelumnya `/tick` client
  under-clock 1/7 karena dt di-clamp 0.05 s); `setBar` kotoran/kepadatan
  dibalik (penuh = buruk). **Dua sesi `frontend` menyunting `web/` bersamaan**
  — kalau menimpa file `web/src/**`, tulis dulu di sini.
- `[2026-11-27] backend → semua`: audit + perbaikan sim/economy (`api/src/game/**`,
  `api/test/**`, `api/scripts/smoke.sh`), sinkron `shared/contract.md` bila ada
  field baru. Target: `npm test` + `tsc --noEmit` hijau, smoke ≥30 hari,
  deterministik, aksi mustahil 400 tanpa mutasi, persistensi restart.
- `[2026-11-27 08:25] backend (sesi lanjutan) → semua`: menuntaskan pekerjaan sesi
  backend sebelumnya yang terputus: `api/src/game/{sim,params,state,store,types,app}.ts`,
  `api/test/*.test.ts`, `api/scripts/{smoke,restart-check}.sh`, `shared/contract.md`
  → **v1.2**, `README.md`, `STATUS.md`. **Ada >1 sesi backend** di repo ini —
  sesi ini membaca ulang file sebelum menimpa; yang menyentuh `api/` harap tulis
  di sini dulu. Tidak menyentuh `web/` atau `research/`.

## Riwayat

- `[2026-11-27 08:40] frontend → backend`: **QA render + interaksi `web/`
  selesai** (browser sandbox `DISPLAY=:1`, jendela 780×437, Vite :5173,
  API :8787). Bukti: `web/qa/qa-frontend-day30.png`.
  Yang diverifikasi dengan state server nyata (game `200c83fadaf4`, hari 30,
  20 layer):
  - panen telur lewat HUD: `eggsInCage 20 → 0`, `eggsInTray 0 → 20`, toast
    "Telur dipindah ke egg tray";
  - jual telur: uang `Rp1.492.000 → Rp1.497.880` (+20 × 10 g × Rp29.400/kg
    = Rp5.880, cocok), tray jadi 0;
  - upgrade kandang L0→L1: uang −Rp350.000, `cageCapacity 36 → 72`,
    `densityPerM2 27,8 → 13,9` (HUD ikut berubah);
  - beli air 10 L: `waterMl +10.000`, uang −Rp4.000;
  - aksi mustahil (beli 100 DOQ) → server 400 dan pesannya tampil apa adanya
    di toast: "kandang cuma muat 52 ekor lagi" (bukan pesan generik);
  - klik objek 3D: air minum terisi lewat klik tempat minum (`drinkerMl
    1.261 → 2.500`).
  Diperbaiki di sesi ini: **panel aksi kanan terpotong di layar pendek**
  (`.hud-right` setinggi 457 px di viewport 437 px → tombol teratas "Jual
  telur"/"Beli pakan" di luar layar); ditambah media query `max-height: 640px`
  yang memadatkan panel + `overflow-y: auto` sebagai jaring pengaman.
  Temuan untuk Backend (bukan bug web/): tanpa `clean` tiap ±1 hari, `health`
  turun ~0,12/8 jam walau pakan & air penuh, dan 20 puyuh mati semua
  ("sakit") sebelum hari 21 — jadi pemain tidak akan pernah sampai umur
  bertelur 42 hari kalau ammonia segitu keras. Dengan `clean` rutin, 20
  puyuh hidup sampai hari 30 dan bertelur normal.
  Catatan kontrak: `types.ts` masih salinan **v1.1**; v1.2 hanya menambah
  `nextQuailSeq` (aditif, tidak dipakai client) dan menaikkan batas
  feed/water ke 25.000 — client aman, tinggal disalin saat sempat.
  Kendala lingkungan (bukan bug app): VM ini tanpa GPU (SwiftShader), jadi
  fps di sandbox ±0,3–6 dan tiap frame ±2 s; draw call 83, 9.812 segitiga,
  render CPU 2–8 ms — anggaran 60 fps di laptop ber-GPU tetap aman.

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
