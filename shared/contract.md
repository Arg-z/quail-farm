# Contract v1.1 — API & State

Status: **dipakai** (Backend pemiliknya; Frontend baca, jangan ubah).
Server: `api/` (Express + TS). Semua angka dalam satuan riil. Waktu game
disimpan di server; client hanya mengirim aksi + `dt`.

Perubahan dari draf v1: lihat bagian **Changelog** di bawah.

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
| `feed` | `{ grams }` 1..5000 | pindah pakan gudang → tempat pakan, dibatasi kapasitas |
| `water` | `{ ml }` 1..5000 | pindah air gudang → tempat minum, dibatasi kapasitas |
| `clean` | `{}` | buang semua kotoran dari nampan |
| `collectEggs` | `{}` | telur kandang → egg tray, dibatasi kapasitas tray |
| `sellEggs` | `{ count }` int ≥1 | jual dari tray, harga `market.eggPricePerKg` |
| `buyFeed` | `{ kg }` | beli pakan, potong uang `kg × feedPricePerKg` |
| `buyWater` | `{ liters }` | beli air, potong uang `liters × Rp 400` ⚠️ |
| `buyQuail` | `{ count }` int ≥1 | beli DOQ umur 14 hari, dibatasi `cageCapacity` |
| `upgrade` | `{ target: "cage"\|"feeder"\|"drinker"\|"eggTray" }` | naik 1 level (maks 3) |
| `cull` | `{ quailIds: string[] }` | keluarkan puyuh dari kandang |

Aksi yang tidak mungkin (uang kurang, kapasitas penuh, stok habis, id salah)
→ 400 + `{ "error" }`, state tidak berubah.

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

## GameState (v1.1)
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
  densityPerM2: number;                           // ekor / m² (stres jika > 50)
  weather: { kind: 'cerah' | 'panas' | 'hujan'; tempC: number; humidity: number };
  market: { eggPricePerKg: number; feedPricePerKg: number; doqPrice: number;
            trend: 'naik' | 'turun' | 'stabil' };
  upgrades: { cage: number; feeder: number; drinker: number; eggTray: number };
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
- Kotoran menumpuk (acuan 25 g/ekor) → amonia → `health` turun.
- Layer (tier 2) menghasilkan 1 telur per ±26 jam pada kondisi ideal; telur
  di kandang maksimum 50 butir (lebih dari itu tidak tertampung).
- Kepadatan > 50 ekor/m² → stres, produksi turun.
- Mortalitas dasar: 0,15%/hari (grower), 0,1%/hari (layer).
- Ekonomi: telur 10 g/butir, harga 26.000–36.000/kg; pakan 11.000–12.000/kg;
  DOQ 2.500–4.500/ekor; air Rp 400/L ⚠️ (tidak ada di PARAMETER.md).

## Changelog
- **v1.1 (2026-11-27, Backend)** — implementasi:
  - tambah field `clock.totalMinutes`, `cageCapacity`, `densityPerM2`;
  - event `weather` memakai field `weather` (v1 punya `kind` dobel, tidak valid TS);
  - aksi baru `buyWater { liters }` (tanpa ini stok air tidak bisa diisi ulang);
  - `POST /api/games` → 201; `POST /api/games` tanpa seed = seed acak;
  - `POST /api/games/:id/tick` menyimpan ke disk maks 1×/detik per game;
  - puyuh mati dikeluarkan dari `quails` (array hanya berisi yang hidup),
    `stats.deaths` +1 dan event `death` dikirim.
