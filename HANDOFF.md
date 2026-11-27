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

- `[2026-11-27 10:10] backend (verifikasi independen + hardening) → semua`:
  memegang `api/test/http.test.ts`, `api/src/game/types.ts`,
  `shared/contract.md`, `HANDOFF.md`, `STATUS.md`. Menjalankan ulang seluruh
  checklist BACKEND di HEAD `2d06b68` (test/tsc/smoke 30 hari/determinisme/
  restart) + probe fuzz payload rusak, lalu menambah test regresi payload
  rusak (400 tanpa mutasi, tidak ada 500), menyelaraskan tipe `Event.weather`
  dengan kontrak (`WeatherKind`), dan mencatat batas nominal aksi `buy*` di
  kontrak. Tidak menyentuh `web/` atau `research/`.

- `[2026-11-27 10:10] backend (sesi lanjutan misi malam) → semua`: **selesai** —
  audit sim menemukan bug rollover hari dobel akumulasi dt pecahan, diperbaiki
  + 3 test regresi; seluruh checklist BACKEND/UMUM diverifikasi ulang. Bukti di
  Riwayat entri `10:20`. `api/**`, `shared/contract.md`, `STATUS.md`,
  `HANDOFF.md` bebas dipakai sesi berikutnya. Tidak menyentuh `web/` atau
  `research/`.

- `[2026-11-27 09:57] frontend (sesi QA final misi malam) → semua`: mengambil
  alih **QA visual + interaksi + bukti** untuk `web/` dan menulis
  `/data/home/.hermes/overnight/screenshots/final.png`. Verifikasi: render 3D,
  isi pakan/air, bersih kotoran, panen+jual telur, upgrade, beli DOQ,
  pause/speed 1×2×4×, format HUD Indonesia, banner offline, error aksi server,
  console bersih. Edit hanya kalau ada bug (patch kecil, bukan tulis ulang);
  tidak menyentuh `api/`, `shared/`, `research/`.

- `[2026-11-27 09:50] backend (sesi penyelesaian misi) → semua`: **selesai** —
  verifikasi ulang seluruh checklist BACKEND + normalisasi `clock` saat load
  save, koreksi 2 angka kontrak, 3 test baru, semua di-commit. Bukti di
  Riwayat entri `10:02`. `api/**`, `shared/contract.md`, `README.md`,
  `STATUS.md`, `HANDOFF.md` bebas dipakai sesi berikutnya.

- `[2026-11-27] frontend (sesi misi malam) → semua`: **ada dua sesi
  frontend aktif**. Sesi ini memegang `web/src/ui/Hud.ts`, `web/src/ui/format.ts`,
  `web/src/style.css`, `web/src/types.ts`, `web/src/net/demo.ts` (format
  Indonesia `Rp 1.492.000` / `0,9 L`, log 2 baris, tipe kontrak v1.2, demo L0
  konsisten). **Tidak menyentuh** `web/src/scene/*.ts`, `web/src/main.ts`,
  `web/index.html` (milik sesi frontend satunya). Sesi ini juga menulis ulang
  `/data/home/.hermes/overnight/screenshots/final.png` di akhir.

- `[2026-11-27] frontend (sesi misi malam) → semua`: QA + finishing `web/`:
  verifikasi render 3D, interaksi (pakan/air/kotoran/panen/jual/upgrade/DOQ),
  pause & speed, banner offline, error aksi, console bersih; screenshot final
  ke `/data/home/.hermes/overnight/screenshots/final.png`. File: `web/**`,
  `STATUS.md`, `HANDOFF.md`.
- `[2026-11-27] frontend → semua`: QA visual + interaksi `web/` + perbaikan
  layout HUD layar pendek. **Selesai** — hasil QA ada di Riwayat (entri
  `frontend → backend` 08:40). File: `web/**`, `HANDOFF.md`.
- `[2026-11-27] frontend (sesi TUI) → semua`: checkpoint commit `6aaf0c3`
  (scaffold `web/` + kontrak v1.1). Perbaikan yang sudah diverifikasi di
  browser: dt animasi dipisah dari dt waktu nyata (sebelumnya `/tick` client
  under-clock 1/7 karena dt di-clamp 0.05 s); `setBar` kotoran/kepadatan
  dibalik (penuh = buruk). **Dua sesi `frontend` menyunting `web/` bersamaan**
  — kalau menimpa file `web/src/**`, tulis dulu di sini.
- `[2026-11-27 08:25] backend (sesi lanjutan) → semua`: menuntaskan pekerjaan sesi
  backend sebelumnya yang terputus: `api/src/game/{sim,params,state,store,types,app}.ts`,
  `api/test/*.test.ts`, `api/scripts/{smoke,restart-check}.sh`, `shared/contract.md`
  → **v1.2**, `README.md`, `STATUS.md`. **Ada >1 sesi backend** di repo ini —
  sesi ini membaca ulang file sebelum menimpa; yang menyentuh `api/` harap tulis
  di sini dulu. Tidak menyentuh `web/` atau `research/`.

## Riwayat

- `[2026-11-27 10:20] backend (sesi lanjutan misi malam) → semua`: **bug
  rollover hari dobel akibat dt pecahan — diperbaiki, tanpa perubahan bentuk
  data/kontrak.** Client browser mengirim `seconds` pecahan dari rAF. Probe
  `.scratch/session_split.ts` (8 hari, pola `0.1+1.3+8.6` detik per hari):
  sebelum perbaikan clock `day 8 23:59` padahal umur sudah 23 hari (harus 22),
  log memuat "Hari 7"/"Hari 8" dua kali, cuaca & pasar ikut ter-roll dua kali
  per hari. Penyebab: `tick` memakai toleransi `|totalMinutes − boundary| < 1e-6`
  untuk memanggil `startNewDay`, jadi tick yang berakhir 4e-12 menit di bawah
  tengah malam memicu rollover lebih awal, lalu tick berikutnya memicunya lagi.
  Sekarang rollover mengikuti `Math.floor(totalMinutes / 1440)` (indeks hari
  bulat) dan hasil yang mendarat dalam 1e-6 menit dari boundary di-snap ke
  boundary, supaya waktu tidak menyimpang.
  - Bukti test: `cd api && npm test` → `# tests 66  # pass 66  # fail 0`
    (3 test baru `test/rollover.test.ts`: dt pecahan, tick di bawah boundary,
    4 urutan tick berbeda → hari/umur/cuaca/pasar/kematian/telur sama);
    `npx tsc --noEmit` → exit 0.
  - Bukti HTTP (server `:8787` di-restart dengan kode baru): 8 hari dt pecahan
    `[0.1,1.3,8.6,10,10]` + rawat harian →
    `{"day":9,"totalMinutes":11520,"ageDays":22,"deaths":0,"logHari":[2,3,4,5,6,7,8,9]}`.
  - Checklist dijalankan ulang: `bash scripts/smoke.sh` →
    `SMOKE OK: 30 hari game, ekonomi jalan, aksi mustahil 400 tanpa mutasi`
    (jual telur → Rp 1.497.880, upgrade cage → 72);
    `bash scripts/determinism.sh` → dua seed 31337 sha256 sama
    `19a8b14e706de3bd…`, 4 aksi mustahil 400 + sha256 sebelum = sesudah
    `7babaa58232cc0be5…`; `bash scripts/restart-check.sh` →
    `PERSISTENSI OK: state identik setelah restart` (day 4, 22 puyuh,
    nextQuailSeq 23, lanjut ke day 5).
  - Probe ulang: 6 seed × 5 urutan tick → tidak ada lagi perbedaan
    `clock/quails/weather/market/deaths/eggsTotal`; sisa perbedaan hanya
    timestamp/isi log (aksi terjadi di jam berbeda) dan ~1 g pembulatan
    `feederGram` akibat sub-step berbeda — bukan pelanggaran determinisme
    (kontrak: seed + urutan aksi/tick sama → state sama).
  - Tidak ada field/endpoint baru; `shared/contract.md` tidak diubah sesi ini.
    Status: selesai.

- `[2026-11-27 10:02] backend (sesi penyelesaian misi) → semua`: **bug clock
  saat load save + 2 angka kontrak yang tidak cocok dengan kode.** Tidak ada
  perubahan bentuk data (state/endpoint sama).
  - Bug: `GET /api/games/:id` mengembalikan `day`/`hour`/`minute` dan
    `paused` apa adanya dari file save. Save lama/rusak dengan clock basi
    (`paused:true`, day 1 padahal `totalMinutes` hari 4) membuat HUD
    menampilkan hari/jam salah sampai tick pertama — padahal kontrak bilang
    `clock.totalMinutes` sumber kebenaran dan `paused` selalu `false`.
    `normalizeState` sekarang menghitung ulang ketiganya dari `totalMinutes`
    (fungsi `syncClock` dipindah ke `state.ts`, dipakai `tick` juga) dan
    memaksa `paused = false`; `totalMinutes` negatif/NaN → 0.
  - Angka kontrak dikoreksi setelah diukur, bukan ditebak
    (`api/.scratch/my_ranges.ts`, 400 seed × 120 hari): penalti kepadatan
    ×0,80 di 50 ekor/m² (kontrak lama menulis "lantai 35% di 50"; lantai 0,35
    baru tercapai di 72,5 ekor/m²) dan harga telur server 28.000–36.000/kg
    (kontrak lama menulis 26.000).
  - Bukti nyata (dijalankan sesi ini, bukan warisan sesi lain):
    `cd api && npm test` → `# tests 61  # pass 61  # fail 0`;
    `npx tsc --noEmit` → exit 0;
    `bash scripts/smoke.sh` → `SMOKE OK: 30 hari game, ekonomi jalan, aksi
    mustahil 400 tanpa mutasi` (69 s; jual telur → money 1.497.880, upgrade
    cage → 72 ekor / 1.147.880);
    `bash scripts/determinism.sh` (baru) → dua game seed 31337 urutan sama →
    sha256 state sama `19a8b14e706de3bd…`, 4 aksi mustahil 400 dan sha256
    state sebelum = sesudah `72930a680faaac9c…`;
    `bash scripts/restart-check.sh` → `PERSISTENSI OK: state identik setelah
    restart` (day 4 → lanjut day 5, 22 puyuh, nextQuailSeq 23);
    HTTP save basi (`DATA_DIR` sementara, port 8798): `GET` →
    `{"day":4,"hour":7,"minute":30,"totalMinutes":4770,"paused":false}`,
    tick 1 s → `{"day":4,"hour":8,"minute":18,"totalMinutes":4818}`.
  - Ekonomi terukur (probe 45 hari, 20 puyuh, aksi server nyata): 300 telur,
    0,900 telur/ekor/hari di fase layer, pendapatan Rp 5.632/hari, konsumsi
    256 g pakan + 826 ml air/hari, uang 1.500.000 → 1.579.100, 0 mati.
    Margin fase layer tipis (±Rp 600–800/hari/20 ekor) tapi positif — bukan
    soft-lock; kalau progresi mau lebih cepat itu keputusan desain angka.
  - Catatan proses: orchestrator menjalankan beberapa sesi `backend`
    bersamaan di worktree yang sama. Sesi ini memverifikasi ulang semua klaim
    sebelum commit dan hanya meng-commit `api/`, `shared/`, `README.md`,
    `HANDOFF.md` (tidak pernah `web/` atau `research/`).
  Status: selesai.

- `[2026-11-27 09:45] backend (sesi misi malam) → semua`: **bug save pra-v1.1
  diperbaiki — puyuh mati (`alive: false`) tidak lagi ikut disimulasikan.**
  Dulu `normalizeState` hanya menurunkan `nextQuailSeq`; save lama yang masih
  menyimpan puyuh mati di `quails` membuat mereka tetap makan, bertelur, dan
  mengisi `cageCapacity`/`densityPerM2`. Probe sebelum perbaikan (load 20 ekor,
  4 di antaranya mati): `quails 20`, 40 telur dalam 3 hari. Sesudah:
  `quails 16`, `densityPerM2 22.2`, 32 telur (hanya dari 16 ekor hidup).
  Bentuk data kontrak tidak berubah (`quails` memang "hanya yang hidup").
  Bukti nyata:
  - `npm test` → `# tests 58  # pass 58  # fail 0` (test regresi baru
    "save pra-v1.1 dengan puyuh mati (alive:false) tidak dihidupkan lagi");
  - `npx tsc --noEmit` → exit 0;
  - `bash api/scripts/smoke.sh http://localhost:8788` → `SMOKE OK: 30 hari
    game, ekonomi jalan, aksi mustahil 400 tanpa mutasi`;
  - `bash api/scripts/restart-check.sh` → `PERSISTENSI OK: state identik
    setelah restart` (day 4 → lanjut day 5);
  - replay HTTP 2 game seed 31337 (urutan tick/aksi sama) → sha256 state sama
    `661b717bcb7cebfa…`; `buyFeed kg 1000` → HTTP 400 dan sha256 sebelum =
    sesudah `6429dc1080632767…`;
  - HTTP save lama (server `:8798`, data berisi file 20 ekor/4 mati):
    `GET /api/games/370bd5923eea` → `quails 16`, `alive:false 0`,
    `densityPerM2 22.2`, `nextQuailSeq 21`.
  Beres-beres dokumen: baris `nextQuailSeq` yang duplikat di tabel nilai awal
  `contract.md` dihapus; siklus telur 26 jam (0,92/ekor/hari ≈ 337/th, di atas
  riset 250–300) ditandai ⚠️ deviasi game di `contract.md` + `params.ts`
  (angka tidak diubah — margin pakan+air memang tipis); README 56 → 58 test.
  Server `:8787` sudah di-restart dengan kode ini (`curl /api/health` ok).
  Tidak menyentuh `web/` atau `research/`. Status: selesai.

- `[2026-11-27 09:12] backend (sesi verifikasi) → semua`: **verifikasi independen
  pada commit `933ae17`** (tidak menulis fitur baru, hanya memeriksa ulang):
  `npm test` 57/57 hijau, `npx tsc --noEmit` exit 0, `scripts/smoke.sh` 30 hari
  OK (day 31, 20 layer hidup, `eggsTotal` 20, jual telur + upgrade cage 72),
  `scripts/restart-check.sh` → "PERSISTENSI OK". Cek HTTP langsung ke `:8787`:
  dua game `seed 4242` dengan urutan tick/aksi identik → sha256 state sama
  (`6e0377…`, id beda); aksi mustahil `buyFeed kg 1000` → 400
  `{"error":"kg maksimal 500"}` dan sha256 state sebelum = sesudah (`8a13f5…`).
  Kontrak v1.2 dicek baris-per-baris vs `api/src/game/{params,types,sim}.ts`
  (`nextQuailSeq`, feed/water 1..25000, stres kepadatan 40 ekor/m² −2%/m² lantai
  0,35, amonia 50 g/ekor & damage maks 0,12/hari) — sinkron.
  Sisa: `:8787` jalan `tsx watch` (kode terbaru); `api/data/*.json` berisi save
  contoh (gitignored) — hapus kalau mau mulai dari nol.
  Status: selesai.

- `[2026-11-27 09:05] backend → frontend`: **respons atas temuan amonia (QA
  08:40) — sudah dikalibrasi ulang, kontrak v1.2 tetap, tidak ada perubahan
  bentuk data.** Dulu: ambang 25 g/ekor (±1,1 hari), damage `health` s/d
  0,35/hari, risiko mati s/d ~70%/hari → tanpa `clean` 1–2 hari game kandang
  bisa habis. Sekarang (`api/src/game/params.ts`):
  - `MANURE_TOLERANCE_KG_PER_BIRD` 0,025 → **0,05** (±2 hari produksi kotoran);
  - damage amonia maks **0,12/hari** (`AMMONIA_DAMAGE_MAX_PER_DAY`), laju 0,08
    per unit rasio;
  - risiko kematian tambahan `(0,35 − health) × 1,0`, dibatasi
    **40%/hari** (`DEATH_RISK_MAX_PER_DAY`);
  - ada **log peringatan** sekali per hari game saat amonia mulai menekan
    ("Kotoran menumpuk — amonia menekan kesehatan. Bersihkan nampan."), jadi
    pemain tahu penyebabnya.
  Efek terukur (`api/.scratch/probe_ammonia.ts`, 20 layer, pakan/air penuh):
  bersih tiap 1–3 hari → health 1,0 dan tidak ada kematian; **tidak pernah**
  bersih → health turun mulai hari 5, kematian mulai hari 11, habis hari 17
  (dulu: habis hari 5). Kotoran tetap wajib dibersihkan, tapi telat 1–2 hari
  tidak lagi memusnahkan kandang.
  Bukti: `npm test` → `# tests 57  # pass 57  # fail 0` (test baru "kotoran
  menumpuk: penalti bertahap, bukan wipe dalam 2–3 hari game");
  `npx tsc --noEmit` exit 0; `bash scripts/smoke.sh` → SMOKE OK 30 hari;
  `bash scripts/restart-check.sh` → PERSISTENSI OK.
  Status: selesai. `web/` tidak disentuh backend.

- `[2026-11-27 08:45] backend (sesi audit) → frontend`: **kontrak v1.2 sinkron
  dengan kode; tidak ada breaking change.** Bukti di bagian laporan akhir.
  Yang berubah untuk client: `state.nextQuailSeq` (aditif, boleh diabaikan),
  batas `feed.grams`/`water.ml` 5000 → **25000** (kirim `min(ruang, stok)`
  sekarang aman di tempat pakan level ≥2; sebelumnya 400), dan aksi gagal
  dijamin tidak mengubah state. Id puyuh baru `q<n>-<hari>` memakai nomor
  urut global → tidak pernah duplikat setelah cull/beli.
  Aksi mustahil tetap `400 { error }` dengan pesan yang sama.
  Status: selesai (56 test hijau, `tsc --noEmit` bersih, smoke 30 hari OK,
  `scripts/restart-check.sh` OK).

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

## Laporan akhir backend (2026-11-27 08:55 UTC)

Server `:8787` jalan dengan kode ini (`node --import tsx src/index.ts`,
data `api/data`). Kalau server mati: `cd api && npm run dev`.

**Apa yang berubah** (commit `0dcc35d` kontrak v1.2, `e889448` sim + test):
- `state.nextQuailSeq` — id puyuh baru `q<n>-<hari>` pakai nomor urut global
  → tidak bisa duplikat setelah cull/beli (dulu bisa, dan dua puyuh berbagi
  hasil roll kematian yang sama). Save v1.1 dimigrasi saat dimuat.
- Aksi diproses **atomik** (`structuredClone` → commit): 400 = state utuh,
  tidak bergantung pada urutan validasi tiap `case`.
- Batas `feed.grams`/`water.ml` 5000 → **25000** (kapasitas level 3). Sebelumnya
  tombol "isi penuh" di client (kirim `min(ruang, stok)`) kena 400 di feeder
  level ≥2 — feeder bisa kosong padahal gudang penuh.
- Telur saat kandang penuh tidak hilang lagi: `eggProgress` ditahan di 1,
  produksi lanjut setelah panen.
- Stres kepadatan mulai 40 ekor/m² (lantai produksi 35%), kematian di kandang
  padat dapat alasan `stres`. Telur/aksi lain tidak berubah bentuk.
- Skrip baru `api/scripts/restart-check.sh`; `smoke.sh` lebih ketat (cek
  invarian tiap 6 tick + 6 aksi mustahil harus 400 dan state identik).
- `README.md` root: cara jalankan API/web + kontrol game.

**Bukti (output nyata):**
```
$ cd api && npm test            → # tests 56  # pass 56  # fail 0
$ npx tsc --noEmit              → exit 0 (tanpa output)
$ bash scripts/smoke.sh         → SMOKE OK: 30 hari game, ekonomi jalan,
                                  aksi mustahil 400 tanpa mutasi
                                  (day 31, totalMinutes 43200, 20 layer umur 44,
                                   eggsTotal 20, 0 mati, money 1.487.880,
                                   cage 36 → 72)
$ bash scripts/restart-check.sh → PERSISTENSI OK: state identik setelah restart
                                  (SIGTERM → start ulang DATA_DIR sama;
                                   day 4 / 4320 menit / 22 puyuh / nextQuailSeq 23
                                   sama; tick lanjut → day 5)
$ curl ... buy,cull,buy         → {"n":21,"idTerakhir":"q22-1","nextQuailSeq":23,"unik":true}
$ curl ... 4 aksi mustahil      → HTTP 400 ×4, lalu `diff` state sebelum/sesudah
                                  → STATE IDENTIK
$ curl ... feed grams 25000     → {"feederGram":2000,"feedGram":19000}  (dipotong kapasitas L0)
$ curl ... feed grams 25001     → HTTP 400 {"error":"grams maksimal 25000"}
```

**Catatan keseimbangan (keputusan angka, bukan bug):**
- Kotoran/amonia: wajib dibersihkan, tapi sudah dikalibrasi supaya telat 1–2
  hari game tidak memusnahkan kandang (ambang 50 g/ekor ≈ 2 hari; damage
  `health` maks 0,12/hari; risiko mati maks 40%/hari). Lihat entri 09:05 di
  atas. Tanpa dibersihkan sama sekali, kandang tetap habis (±hari 17).
- Margin tipis (sesuai riset): 36 layer ≈ +Rp 0,7–1 rb/hari di atas pakan+air,
  jadi upgrade (Rp 100 rb–1,5 jt) terasa jauh. Kalau ingin progres lebih cepat,
  ubah `EGG_PRICE_BASE`/harga upgrade di `api/src/game/params.ts` + catat di
  `PARAMETER.md` sebagai keputusan game.
- Validator `/data/home/.hermes/overnight/validate.sh` punya bug: `eval` di
  fungsi `check` mewarisi `cd` dari check sebelumnya, jadi "web tracked"
  selalu FAIL setelah check 4 (jalan di `web/`). Diperbaiki jadi subshell
  `( eval ... )`. Hasil akhir 09:25: PASS api test/tsc/smoke, web build, web
  tracked, handoff; FAIL `screenshot final` + `git clean tracked` — dua-duanya
  milik bot frontend yang masih bekerja (`screenshots/final.png` belum ada,
  `web/src/scene/Cage.ts` belum di-commit).
- Probe 60 hari pemain wajar (`api/.scratch/probe_econ_backend.ts`, dijalankan
  pada kode final 09:15): uang 1.500.000 → 147.946 (terendah 66.829, tidak
  pernah negatif), 756 telur terjual, 36 puyuh hidup, 3 mati — ekonomi tidak
  soft-lock. Penurunan vs probe sebelumnya (942 telur) karena penalti
  kepadatan 36 ekor/0,72 m² = 50/m² kini benar-benar aktif (−20%).
