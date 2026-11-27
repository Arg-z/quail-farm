# Contract v1.2 — API & State

Status: **dipakai** (Backend pemiliknya; Frontend baca, jangan ubah).
Server: `api/` (Express + TS). Semua angka dalam satuan riil. Waktu game
disimpan di server; client hanya mengirim aksi + `dt`.

Perubahan dari draf v1: lihat bagian **Changelog** di bawah.
v1.2 hanya menambah satu field (`nextQuailSeq`) dan menaikkan batas nominal
aksi `feed`/`water`; bentuk response lain tidak berubah.

## Transport
- Base: `http://localhost:8787/api` (Vite proxy `/api` → `:8787`).
  CORS `*` dibuka untuk dev, jadi boleh fetch langsung ke `:8787`.
- JSON, `Content-Type: application/json`.
- Error: HTTP 4xx + `{ "error": "pesan" }`. Body JSON rusak → 400.

## Endpoint

### `GET /api/health`
```json
{ "ok": true, "version": "0.1.0" }
```

### `POST /api/games`
Buat game baru. Body opsional `{ "seed": 12345 }` (integer 0..2^31-1).
Seed sama + urutan aksi/tick sama → state sama persis (kecuali `id`).
```json
{ "state": GameState }
```
HTTP **201**.

### `GET /api/games/:id`
```json
{ "state": GameState }
```
Game tidak ada → 404.

### `POST /api/games/:id/actions`
Body: `{ "type": ActionType, "payload": {...} }` → `{ "state": GameState, "events": Event[] }`

| type | payload | efek |
|---|---|---|
| `feed` | `{ grams }` 1..25000 | pindah pakan gudang → tempat pakan, dibatasi kapasitas |
| `water` | `{ ml }` 1..25000 | pindah air gudang → tempat minum, dibatasi kapasitas |
| `clean` | `{}` | buang semua kotoran dari nampan |
| `collectEggs` | `{}` | telur kandang → egg tray, dibatasi kapasitas tray |
| `sellEggs` | `{ count }` int ≥1, ≤ isi tray | jual dari tray, harga `market.eggPricePerKg` |
| `buyFeed` | `{ kg }` 0,1..500 | beli pakan, potong uang `kg × feedPricePerKg` |
| `buyWater` | `{ liters }` 0,1..500 | beli air, potong uang `liters × Rp 400` ⚠️ |
| `buyQuail` | `{ count }` int 1..200, ≤ sisa `cageCapacity` | beli DOQ umur 14 hari |
| `upgrade` | `{ target: "cage"\|"feeder"\|"drinker"\|"eggTray" }` | naik 1 level (maks 3) |
| `cull` | `{ quailIds: string[] }` | keluarkan puyuh dari kandang |

Aksi yang tidak mungkin (uang kurang, kapasitas penuh, stok habis, id salah)
→ 400 + `{ "error" }`, state **tidak berubah sama sekali** (aksi diterapkan atomik:
validasi + commit, gagal = state lama utuh).

Batas 25000 untuk `feed`/`water` = kapasitas tempat pakan/minum level 3, jadi
"isi sampai penuh" selalu bisa dikirim dalam satu aksi; server tetap memotong
ke sisa ruang yang tersedia.

### `POST /api/games/:id/tick`
Body: `{ "seconds": 1.0 }` — client mengirim dt nyata (sudah dikali speed di
client, maks 4). Server memajukan jam game, menghitung konsumsi/produksi/
kesehatan. `seconds` ≤ 10; di atas itu 400 (anti time-travel).
```json
{ "state": GameState, "events": Event[] }
```
- 1 detik nyata = 48 menit game (1 hari game = 30 detik @ 1×).
- `seconds: 10` = 8 jam game. Hari berganti tiap 1440 menit (tengah malam).
- **Pause dikerjakan client**: berhenti mengirim tick. `clock.paused` selalu
  `false` dan tidak dipakai server.

## GameState (v1.2)
```ts
type GameState = {
  id: string;                                     // 12 hex
  seed: number;
  clock: {
    day: number; hour: number; minute: number;
    totalMinutes: number;   // menit game sejak mulai (sumber kebenaran, bisa pecahan)
    paused: boolean;        // selalu false; pause = client berhenti tick
  };
  money: number;                                  // rupiah
  quails: Quail[];                                // hanya yang hidup
  feedGram: number;                               // stok gudang
  feederGram: number; feederCapacityGram: number; // di kandang
  waterMl: number; drinkerMl: number; drinkerCapacityMl: number;
  manureKg: number;                               // di nampan
  eggsInCage: number; eggsInTray: number; eggTrayCapacity: number;
  cageCapacity: number;                           // maks ekor (36 × (level+1))
  densityPerM2: number;                           // ekor / m² (produksi turun > 40)
  weather: { kind: 'cerah' | 'panas' | 'hujan'; tempC: number; humidity: number };
  market: { eggPricePerKg: number; feedPricePerKg: number; doqPrice: number;
            trend: 'naik' | 'turun' | 'stabil' };
  upgrades: { cage: number; feeder: number; drinker: number; eggTray: number };
  nextQuailSeq: number;                           // nomor urut id puyuh berikutnya
  stats: { eggsToday: number; eggsTotal: number; deaths: number;
           feedUsedTodayGram: number; revenueToday: number };
  log: { day: number; hour: number; text: string; kind: 'info'|'warning'|'bad' }[];
};

type Quail = {
  id: string;         // "q1"; puyuh baru: "q<n>-<hari>"
  ageDays: number;
  alive: boolean;     // selalu true: puyuh mati dikeluarkan dari array
  hunger: number;     // 0..1  (1 = kenyang)
  thirst: number;     // 0..1
  health: number;     // 0..1
  eggProgress: number; // 0..1, 1 = siap panen
  tier: number;      // 0 = DOQ (<14 hr), 1 = grower (14–41), 2 = layer (≥42)
};

type Event =
  | { kind: 'egg'; quailId: string; count: number }
  | { kind: 'death'; quailId: string; reason: 'sakit'|'kelaparan'|'haus'|'stres' }
  | { kind: 'market'; eggPricePerKg: number }
  | { kind: 'weather'; weather: 'cerah'|'panas'|'hujan' }   // v1.1: field-nya `weather`
  | { kind: 'message'; text: string };
```

## Nilai awal game baru
| Field | Nilai |
|---|---|
| `money` | Rp 1.500.000 |
| `quails` | 20 DOQ umur 14 hari (tier 1 = grower) |
| `feedGram` | 20.000 g (20 kg) |
| `feederGram` / kapasitas | 1.000 / 2.000 g |
| `waterMl` | 12.000 ml (12 L) |
| `drinkerMl` / kapasitas | 1.000 / 2.000 ml |
| `eggsInTray` / kapasitas | 0 / 30 |
| `upgrades` | semua 0 → `cageCapacity` 36 ekor (0,72 m² × 50 ekor/m²) |
| `nextQuailSeq` | 21 (20 puyuh awal `q1`..`q20`) |
| `weather`, `market` hari 1 | di-roll dari seed (deterministik) |

## Kapasitas & harga upgrade
| target | L0 | L1 | L2 | L3 | harga L1/L2/L3 (Rp) |
|---|---|---|---|---|---|
| `feeder` (g) | 2.000 | 5.000 | 12.000 | 25.000 | 150k / 350k / 700k |
| `drinker` (ml) | 2.000 | 5.000 | 12.000 | 25.000 | 120k / 300k / 600k |
| `eggTray` (butir) | 30 | 90 | 180 | 360 | 100k / 250k / 500k |
| `cage` (ekor) | 36 | 72 | 108 | 144 | 350k / 800k / 1.5jt |

## Aturan simulasi (ringkas, detail di `research/PARAMETER.md`)
- Pakan per ekor/hari: 2 g (<7 hr), 4 g (7–13), 8 g (14–27), 13 g (28–34),
  15 g (35–41), 21 g (≥42). Air = 2× pakan (ml).
- Suhu > 30 °C: konsumsi pakan turun (min 55%), air naik (heat stress).
- `hunger`/`thirst` turun saat stok kandang habis → `health` turun → produksi
  telur berhenti → risiko mati (risiko naik di bawah health 0,35).
- Kotoran menumpuk (acuan ±50 g/ekor ≈ 2 hari) → amonia: produksi turun dulu,
  `health` turun maks 0,12/hari, risiko mati maks 40%/hari (bertahap, bukan
  wipe dalam 1–2 hari game).
- Layer (tier 2) menghasilkan 1 telur per ±26 jam pada kondisi ideal
  (⚠️ ±0,92/ekor/hari ≈ 337/tahun — di atas riset 250–300 butir/tahun;
  26 jam dipilih supaya margin pakan+air tidak defisit, dicatat sebagai
  deviasi game); telur di kandang maksimum 50 butir. Saat penuh, produksi
  **berhenti** (progress ditahan di 1) sampai telur dipanen — tidak ada telur
  yang hilang diam-diam.
- Kepadatan: `cageCapacity` = 50 ekor/m² (batas riset). Produksi mulai turun
  di atas 40 ekor/m² (⚠️ ambang game), −2% per ekor/m² → **×0,80 (−20%) di 50
  ekor/m²**; lantai ×0,35 hanya pengaman dan baru tercapai di 72,5 ekor/m²
  (tidak mungkin dengan `cageCapacity` saat ini). Kematian di kandang padat
  dilaporkan dengan alasan `stres`.
- Mortalitas dasar: 0,15%/hari (grower), 0,1%/hari (layer).
- Ekonomi: telur 10 g/butir, harga **28.000–36.000/kg** yang di-roll server
  (base 32.000 ± 4.000; riset 26.000–36.000/kg — ujung bawah riset tidak
  dipakai supaya margin pakan tidak defisit); pakan 11.000–12.000/kg;
  DOQ 2.500–4.500/ekor; air Rp 400/L ⚠️ (tidak ada di PARAMETER.md).

## Changelog
- **Perbaikan 2026-11-27 (tanpa perubahan bentuk, lanjutan)** —
  `normalizeState` kini menghitung ulang `clock.day/hour/minute` dari
  `clock.totalMinutes` dan memaksa `clock.paused = false` saat save dimuat
  (kontrak: `totalMinutes` sumber kebenaran, `paused` selalu false). Save
  dengan clock basi tidak lagi menampilkan hari/jam salah di `GET` pertama.
  Angka dokumen dikoreksi agar cocok dengan kode: penalti kepadatan ×0,80 di
  50 ekor/m² (bukan "lantai 35% di 50") dan rentang harga telur
  28.000–36.000/kg.
- **Perbaikan 2026-11-27 (tanpa perubahan bentuk)** — save pra-v1.1 yang masih
  menyimpan puyuh mati dengan `alive:false` di `quails` kini disaring saat
  dimuat (`normalizeState`). Sebelumnya puyuh mati ikut makan, bertelur, dan
  mengisi kapasitas/kepadatan kandang. Array `quails` tetap "hanya yang hidup"
  seperti yang sudah tertulis di tipe `Quail`.
- **v1.2 (2026-11-27, Backend)** — audit sim + hardening:
  - `state.nextQuailSeq` (number, aditif): nomor urut id puyuh. Id puyuh baru
    `q<n>-<hari>` memakai nomor ini, jadi tidak pernah bertabrakan setelah
    cull/beli. Save v1.1 tetap bisa dimuat (field-nya diturunkan dari id yang ada).
  - Batas `feed.grams` dan `water.ml` dinaikkan 5000 → **25000** (= kapasitas
    maksimum level 3) supaya "isi sampai penuh" tidak ditolak 400.
  - Aksi diterapkan **atomik**: aksi gagal tidak meninggalkan mutasi parsial.
  - Telur di kandang penuh tidak lagi hilang: produksi berhenti sampai panen.
  - Ambang stres kepadatan 40 ekor/m² (⚠️ game), penalti linear s/d 50.
  - Kalibrasi amonia: ambang 50 g/ekor (2 hari), damage `health` maks 0,12/hari
    (sebelumnya 0,35), risiko mati maks 40%/hari (sebelumnya sampai ~70%) —
    kotoran yang telat dibersihkan 2–3 hari tidak lagi memusnahkan kandang.
- **v1.1 (2026-11-27, Backend)** — implementasi:
  - tambah field `clock.totalMinutes`, `cageCapacity`, `densityPerM2`;
  - event `weather` memakai field `weather` (v1 punya `kind` dobel, tidak valid TS);
  - aksi baru `buyWater { liters }` (tanpa ini stok air tidak bisa diisi ulang);
  - `POST /api/games` → 201; `POST /api/games` tanpa seed = seed acak;
  - `POST /api/games/:id/tick` menyimpan ke disk maks 1×/detik per game;
  - puyuh mati dikeluarkan dari `quails` (array hanya berisi yang hidup),
    `stats.deaths` +1 dan event `death` dikirim.
