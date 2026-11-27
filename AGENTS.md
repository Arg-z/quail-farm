# AGENTS.md — Peternakan Puyuh 3D

Game simulasi 3D memelihara puyuh petelur, dimainkan di browser. Dua bot
Hermes mengerjakan repo ini: **backend** (`api/`) dan **frontend** (`web/`).

## Yang sedang dibangun
Pemain mulai dari DOQ (anak puyuh), merawat sampai bertelur: memberi pakan,
mengisi air minum, membersihkan kotoran, memanen telur ke egg tray, menjual
telur, dan meng-upgrade kandang/tempat pakan/tempat minum/egg tray. Harga telur
berfluktuasi dan cuaca mempengaruhi konsumsi pakan/air. Realistis terhadap
peternakan nyata, bukan arcade.

## Keputusan desain yang sudah dikunci
- 3D di browser (Three.js/WebGL), tanpa aset eksternal — semua prosedural.
- Mulai dari DOQ umur 2 minggu; bertelur umur ±42 hari.
- 1 hari game = 30 detik nyata, speed 1x/2x/4x, bisa pause.
- Ada konsekuensi: produksi turun, puyuh bisa sakit/mati, bisa bangkrut.
- Harga telur fluktuatif + cuaca (cerah/panas/hujan, heat stress).
- Server otoritatif untuk ekonomi & produksi; client menggambar & mengirim aksi.
- Bahasa UI: Indonesia. Interaksi: klik objek di kandang.

## Sumber kebenaran
| Hal | File | Pemilik |
|---|---|---|
| Angka simulasi (pakan, air, telur, mortalitas, harga) | `research/PARAMETER.md` | read-only |
| Dokumen sumber PDF/riset | `research/*.md` | read-only |
| Bentuk API & state | `shared/contract.md` | Backend |
| Server & sim | `api/` | Backend |
| Render, UI, game feel | `web/` | Frontend |
| Pesan antar-bot | `HANDOFF.md` | keduanya |

Kalau ada konflik antara ingatan dan file di atas, **file menang**.

## Struktur
```
quail-farm/
  AGENTS.md          # file ini
  HANDOFF.md         # pesan Backend <-> Frontend
  research/          # parameter & sumber (read-only)
  shared/contract.md # kontrak API + tipe state
  api/               # Express + TypeScript
  web/               # Vite + TypeScript + Three.js
```

## Protokol kerja dua bot
1. **Klaim dulu, kerjakan kemudian.** Sebelum menyentuh file, tulis satu baris
   di `HANDOFF.md` bagian "Sedang dikerjakan" (bot, file, tujuan).
2. **Satu file satu pemilik.** Jangan edit file milik bot lain, termasuk
   "perbaikan kecil". Perubahan lintas batas = entri `HANDOFF.md`.
3. **Kontrak sebelum kode.** Perubahan bentuk data: update
   `shared/contract.md` → entri `HANDOFF.md` → baru implementasi.
4. **Selalu pull --rebase sebelum mulai**, commit kecil, jangan force push.
5. **Jangan pernah mengarang hasil.** Kalau server belum jalan, bilang belum
   jalan. Data contoh harus ditandai jelas sebagai contoh.

## Perintah bersama
```bash
# backend
cd api && npm install && npm run dev     # :8787
# frontend
cd web && npm install && npm run dev     # :5173
```
Port tetap: API `8787`, Vite `5173`. Frontend memanggil `/api/*` (proxy Vite).

## Konvensi commit
`backend: ...` / `frontend: ...` / `docs: ...` / `contract: ...`.

## Gaya kerja yang diharapkan
Bukti nyata (test hijau, output `curl`, screenshot render) sebelum lapor
selesai. Laporan akhir singkat: apa yang berubah, apa yang sudah diverifikasi,
apa yang tersisa.
