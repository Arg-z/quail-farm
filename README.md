# Peternakan Puyuh 3D

Game simulasi 3D memelihara puyuh petelur di browser. Server (Express + TS)
otoritatif untuk waktu, ekonomi, cuaca, produksi telur, dan kematian; client
(Three.js) hanya menggambar dan mengirim aksi.

```
quail-farm/
  api/               # server :8787 (Express + TypeScript, simulasi deterministik)
  web/               # client :5173 (Vite + TypeScript + Three.js)
  shared/contract.md # kontrak API & bentuk state (v1.2)
  research/          # angka & sumber riset (read-only)
  HANDOFF.md         # catatan antar-bot backend/frontend
```

## Prasyarat

- Node.js 22+ (dites di Node 22/26), npm
- `curl` + `jq` hanya untuk skrip smoke

## 1. Jalankan API (`:8787`)

```bash
cd api
npm install
npm run dev            # tsx watch, http://localhost:8787
```

Cek hidup:

```bash
curl -s localhost:8787/api/health
# {"ok":true,"version":"0.1.0"}
```

Perintah lain:

```bash
npm test               # node:test (61 test: sim, API, regresi, clock)
npx tsc --noEmit       # typecheck strict
bash scripts/smoke.sh  # main 30 hari game lewat HTTP (server harus jalan)
bash scripts/restart-check.sh     # bukti state tahan restart (port 8799, data sementara)
bash scripts/determinism.sh       # seed sama + urutan sama → state sama (sha256), 400 tanpa mutasi
```

Variabel lingkungan: `PORT` (default `8787`), `DATA_DIR` (default `api/data`).
Save adalah satu file JSON per game, ditulis atomik (tmp → rename).
Hapus `api/data/*.json` untuk mulai dari nol.

## 2. Jalankan client (`:5173`)

```bash
cd web
npm install
npm run dev            # Vite, http://localhost:5173 (proxy /api → :8787)
```

Buka `http://localhost:5173`. Kalau API mati, HUD menampilkan banner
"server offline" dan game tetap bisa dilihat (mode demo lokal).

## 3. Kontrol game

- **Klik objek di kandang**: tempat pakan (isi pakan), tempat minum (isi air),
  nampan kotoran (bersihkan), telur di kandang (panen ke egg tray).
- **Tombol HUD**: jual telur, beli DOQ, beli pakan/air, upgrade kandang /
  tempat pakan / tempat minum / egg tray.
- **Keyboard**: `Space` pause/jalan, `1` `2` `4` kecepatan 1×/2×/4×
  (1 hari game = 30 detik nyata pada 1×).
- Aksi yang tidak mungkin (uang kurang, kapasitas penuh, stok habis) ditolak
  server dengan `400 { error }` dan state tidak berubah; pesannya tampil di HUD.

## 4. Aturan main singkat

Mulai dari 20 DOQ umur 14 hari + modal Rp 1.500.000. Puyuh mulai bertelur umur
±42 hari (1 telur/ekor per ±26 jam). Pakan & air habis → produksi turun dan
kesehatan jatuh; kotoran menumpuk → amonia; kepadatan di atas 40 ekor/m² →
produksi turun (batas kandang 50 ekor/m²); suhu > 30 °C → nafsu makan turun,
minum naik 3–4×. Harga telur, pakan, dan DOQ
berubah tiap hari mengikuti seed game; cuaca berganti tiap hari. Semua angka
mengacu ke `research/PARAMETER.md`.

## 5. Kepemilikan file

| Path | Pemilik |
|---|---|
| `api/`, `shared/contract.md` | Backend |
| `web/` | Frontend |
| `research/` | read-only untuk semua |
| `HANDOFF.md`, `STATUS.md`, `README.md` | bersama |

Perubahan bentuk data: `shared/contract.md` dulu → entri `HANDOFF.md` → kode.
