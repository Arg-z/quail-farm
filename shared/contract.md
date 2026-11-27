# Contract v1 — API & State

Status: **draf awal** (Backend pemiliknya; Frontend baca, jangan ubah).
Semua angka dalam satuan riil. Waktu game disimpan di server.

## Transport
- Base: `http://localhost:8787/api` (Vite proxy `/api` → `:8787`).
- JSON, `Content-Type: application/json`.
- Error: HTTP 4xx + `{ "error": "pesan" }`.

## Endpoint

### `GET /api/health`
```json
{ "ok": true, "version": "0.1.0" }
```

### `POST /api/games`
Buat game baru. Body opsional `{ "seed": 12345 }`.
```json
{ "state": GameState }
```

### `GET /api/games/:id`
```json
{ "state": GameState }
```

### `POST /api/games/:id/actions`
Body: `{ "type": ActionType, "payload": {...} }` → `{ "state": GameState, "events": Event[] }`

| type | payload | efek |
|---|---|---|
| `feed` | `{ grams }` | isi tempat pakan (dibatasi kapasitas feeder) |
| `water` | `{ ml }` | isi tempat minum |
| `clean` | `{}` | bersihkan nampan kotoran (butuh waktu/tenaga) |
| `collectEggs` | `{}` | telur dari kandang → egg tray (dibatasi kapasitas tray) |
| `sellEggs` | `{ count }` | jual telur dari tray dengan harga hari itu |
| `buyFeed` | `{ kg }` | beli pakan (harga pasar) |
| `buyQuail` | `{ count }` | beli DOQ (harga pasar) |
| `upgrade` | `{ target: "cage"\|"feeder"\|"drinker"\|"eggTray" }` | naik satu tingkat |
| `cull` | `{ quailIds: string[] }` | buang puyuh tidak produktif |

### `POST /api/games/:id/tick`
Body: `{ "seconds": 1.0 }` — client mengirim dt nyata (dikali speed di client,
maks 4). Server memajukan jam game, menghitung konsumsi/produksi/kesehatan.
```json
{ "state": GameState, "events": Event[] }
```
Idempotensi: server menolak `seconds > 10` (anti time-travel).

## GameState (v1)
```ts
type GameState = {
  id: string;
  seed: number;
  clock: { day: number; hour: number; minute: number; paused: boolean };
  money: number;                                  // rupiah
  quails: Quail[];
  feedGram: number;                               // stok gudang
  feederGram: number; feederCapacityGram: number; // di kandang
  waterMl: number; drinkerMl: number; drinkerCapacityMl: number;
  manureKg: number;                               // di nampan
  eggsInCage: number; eggsInTray: number; eggTrayCapacity: number;
  weather: { kind: 'cerah' | 'panas' | 'hujan'; tempC: number; humidity: number };
  market: { eggPricePerKg: number; feedPricePerKg: number; doqPrice: number;
            trend: 'naik' | 'turun' | 'stabil' };
  upgrades: { cage: number; feeder: number; drinker: number; eggTray: number };
  stats: { eggsToday: number; eggsTotal: number; deaths: number;
           feedUsedTodayGram: number; revenueToday: number };
  log: { day: number; hour: number; text: string; kind: 'info'|'warning'|'bad' }[];
};

type Quail = {
  id: string;
  ageDays: number;
  alive: boolean;
  hunger: number;    // 0..1  (1 = kenyang)
  thirst: number;    // 0..1
  health: number;    // 0..1
  eggProgress: number; // 0..1, 1 = siap panen
  tier: number;      // 0 = DOQ, 1 = grower, 2 = layer
};

type Event =
  | { kind: 'egg'; quailId: string; count: number }
  | { kind: 'death'; quailId: string; reason: 'sakit'|'kelaparan'|'haus'|'stres' }
  | { kind: 'market'; eggPricePerKg: number }
  | { kind: 'weather'; kind: string }
  | { kind: 'message'; text: string };
```

## Aturan simulasi (ringkas, detail di `research/PARAMETER.md`)
- Pakan 19–23 g/ekor/hari; air ±2× pakan (43 ml/ekor/hari).
- Suhu > 30 °C: konsumsi pakan turun, air naik (heat stress).
- `hunger`/`thirst` turun saat stok kandang habis → `health` turun →
  produksi telur berhenti → risiko mati.
- Kotoran menumpuk → amonia → `health` turun.
- Layer (tier 2) menghasilkan 1 telur per ±26 jam pada kondisi ideal;
  DOQ butuh 28 hari (game) sebelum jadi layer.
- Kepadatan > 50 ekor/m² → stres, produksi turun.
