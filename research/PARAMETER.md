# Parameter Simulasi Peternakan Puyuh — Basis Riset

Semua angka di bawah diambil dari dokumen peternakan puyuh yang tersedia publik.
Tanda ⚠️ = angka perlu diverifikasi / sengaja disederhanakan untuk game.

## Sumber

1. **BAB II tinjauan pustaka (Univ. Jambi)** — `research/BAB_II.pdf.md`
   Mengutip Listiyowati & Roospitasari (1992/2009), Sunarno (2004), Ulfah (2014),
   Widyastuti et al. (2014), Tetty (2002), North & Bell (1990), Church & Pond (1988).
2. **Jurnal Aves 10(1) 2016, Sudjani (Univ. Islam Balitar)** — `research/doc.md`
   Percobaan produksi telur puyuh pada kepadatan kandang berbeda.
3. **DA Philippines — "Quail Raising"** — `research/quail.pdf.md`
   Manajemen layer, kotoran/amonia, culling, kebutuhan protein, mortalitas.
4. Harga pasar Indonesia (berita/pengecer 2025–2026) — lihat bagian Ekonomi.

## 1. Siklus hidup & produksi

| Parameter | Nilai riil | Sumber |
|---|---|---|
| Mulai bertelur (dewasa kelamin) | 41–42 hari (≈6 minggu) | Aves/Blitar; BAB II |
| Produksi telur | 250–300 butir/ekor/tahun | BAB II |
| Panjang siklus produksi | 300–320 hari | DA Philippines |
| Laying efficiency/acuan panen | 65% (Filipina); di praktik modern 75–85% ⚠️ | DA Philippines |
| Bobot telur | 8–12 g (acuan 10 g, 7–8% bobot badan) | Unand; Unpad |
| Bobot badan dewasa | ±120 g (Japanese quail) | DA Philippines |
| Mortalitas brooding (0–15 hr) | 5–8% | DA Philippines |
| Mortalitas growing (16–35 hr) | 1–4% | DA Philippines |
| Rasio jantan:betina | ±50:50; hanya ±40% populasi jadi layer | DA Philippines |

## 2. Pakan & air

| Umur | Pakan/ekor/hari |
|---|---|
| 0–1 minggu | 2 g |
| 1–2 minggu | 4 g |
| 2–4 minggu | 8 g |
| 4–5 minggu | 13 g |
| 5–6 minggu | 15 g |
| 7–18 minggu (layer) | 19 g |

Konsumsi layer di literatur lain: 14–24 g/ekor/hari (Sunarno 2004); 23,35 g
(Ulfah 2014). **Acuan game: 20–22 g/ekor/hari.** ⚠️

- **Protein pakan layer: 18–20%** (Indonesia); panduan Filipina memakai 26%.
  Pakan ayam (15%) tidak cukup → pertumbuhan tidak seragam, mortalitas bisa
  sampai 70% dari DOQ ke 45 hari. Ini bisa jadi *failure mode* di game.
- **Air minum ≈ 2× konsumsi pakan** (43,11 ml/ekor/hari pada 3–10 minggu).
- **Heat stress (>30–34°C):** nafsu makan turun, minum naik 3–4×, panting.
- Suhu optimal 20–25°C, kelembaban 30–80%.

## 3. Kandang

- Kepadatan layer: **±50 ekor/m²** (0,025 m²/ekor).
- DOQ 1–10 hari: 100 ekor/m²; >10 hari: 60 ekor/m².
- Kandang baterai 120×60×180 cm → **30–40 ekor per tingkat**.
- Lantai kandang dibuat miring 10–20° supaya telur menggelinding ke egg tray.
- Tinggi kandang layer rendah (5–6 inci) — ruang berlebih memicu cedera.
- Cahaya tambahan sampai tengah malam untuk layer (biar pakan habis).

## 4. Kebersihan (kotoran)

- Kotoran puyuh **kadar amonia tinggi** (pakan protein tinggi) → **harus
  dibuang harian**, kalau tidak: ketidaknyamanan, gangguan pernapasan.
- Perlu wadah penampung kotoran di bawah kandang. Kotoran bisa dijual (pupuk).
- Air minum: ganti harian, tempat minum dicuci.

## 5. Kesehatan & culling

- Culling berkala (3–4 bulan sekali): buang puyuh cacat, terlalu gemuk, sakit,
  atau tidak bertelur.
- Jantan tidak dicampur di kandang layer kecuali untuk telur tetas (rasio 1:6).
- Puyuh sensitif garam pakan.

## 6. Ekonomi (pasar Indonesia) ⚠️

| Item | Kisaran |
|---|---|
| Telur puyuh | Rp 26.000–36.000/kg (≈ Rp 270–400/butir @10–11 g) |
| Pakan puyuh petelur (P100) | ≈ Rp 11.000–12.000/kg eceran; lebih murah grosir |
| DOQ / bibit | ≈ Rp 2.500–4.500/ekor (perlu verifikasi) |
| Kotoran/pupuk | nilai kecil, opsional |

Konsekuensi desain: 1 puyuh makan 21 g/hari ≈ Rp 240/hari, bertelur 0,75
butir/hari ≈ Rp 250–300. **Margin tipis** — persis seperti peternakan nyata:
untung datang dari efisiensi (kualitas pakan, kepadatan, kebersihan, culling),
bukan dari menaikkan harga.

## 7. Implikasi untuk game

- Angka di atas jadi **sumber kebenaran** simulasi; UI boleh menampilkannya
  bulat, tapi perhitungan pakai nilai riil.
- Loop: pakan habis → produksi turun; air kotor → produksi turun & sakit;
  kotoran numpuk → amonia → produksi turun; kepadatan lebih dari 50/m² →
  stres; pakan protein rendah → telur sedikit & mortalitas naik.
- Skala waktu wajib dikompres (lihat keputusan desain), karena 42 hari sampai
  bertelur dan siklus 300 hari tidak mungkin dimainkan real-time.
