/**
 * Semua angka simulasi di sini berasal dari `research/PARAMETER.md`.
 * ⚠️ = angka yang tidak ada di sumber / sengaja disederhanakan untuk game.
 * Jangan ubah angka tanpa memperbarui PARAMETER.md atau menandai ⚠️.
 */

export const VERSION = '0.1.0';

// --- waktu ---------------------------------------------------------------
export const DAY_MINUTES = 1440;
/** 1 hari game = 30 detik nyata pada speed 1x (keputusan desain AGENTS.md). */
export const REAL_SECONDS_PER_GAME_DAY = 30;
export const GAME_MINUTES_PER_REAL_SECOND = DAY_MINUTES / REAL_SECONDS_PER_GAME_DAY; // 48
/** Tick maksimum yang diterima server (anti time-travel). */
export const MAX_TICK_SECONDS = 10;
/** Batas atas satu sub-step simulasi supaya integrasi stabil. */
export const MAX_SIM_STEP_MINUTES = 15;

// --- siklus hidup --------------------------------------------------------
/** Bertelur mulai umur 41–42 hari (BAB II / Aves). */
export const LAY_START_AGE = 42;
/** Game mulai dari DOQ umur 2 minggu (keputusan desain). */
export const START_AGE_DAYS = 14;
/**
 * 1 telur per ±26 jam pada kondisi ideal (contract v1).
 * ⚠️ Deviasi game: 26 jam = ±0,92 telur/ekor/hari ≈ 337 butir/tahun, di atas
 * riset 250–300 butir/tahun (0,68–0,82/hari). Dengan 0,75/hari, pendapatan
 * telur (±Rp 240/ekor/hari @ Rp 32.000/kg) tidak menutup pakan 21 g
 * (±Rp 242) + air, jadi siklus dipendekkan supaya ekonomi tidak defisit.
 * Tidak bisa "dicapai lewat kualitas < 1" seperti klaim komentar lama —
 * kualitas ideal memang 1,0.
 */
export const EGG_CYCLE_MINUTES = 26 * 60;
/** Bobot telur 8–12 g, acuan 10 g. */
export const EGG_WEIGHT_G = 10;
/** Produksi 250–300 butir/ekor/tahun ≈ 0,68–0,82/hari; dicapai lewat kualitas < 1. */

// --- pakan & air ---------------------------------------------------------
/** Pakan per ekor per hari menurut umur (PARAMETER.md §2, gram). */
export function feedGramPerDay(ageDays: number): number {
  if (ageDays < 7) return 2;
  if (ageDays < 14) return 4;
  if (ageDays < 28) return 8;
  if (ageDays < 35) return 13;
  if (ageDays < 42) return 15;
  return 21; // ⚠️ literatur 14–24 g; acuan game 20–22 g
}

/** Air minum ≈ 2× pakan (43,11 ml/ekor/hari pada 3–10 minggu). */
export function waterMlPerDay(ageDays: number): number {
  return 2 * feedGramPerDay(ageDays);
}

/** Di atas 30 °C: nafsu makan turun, minum naik 3–4× (heat stress). */
export const HEAT_THRESHOLD_C = 30;

// --- kandang -------------------------------------------------------------
/** Kepadatan layer ±50 ekor/m². */
export const DENSITY_MAX_PER_M2 = 50;
/**
 * ⚠️ Kepadatan mulai menekan produksi. 50 ekor/m² adalah batas maksimum
 * (kandang baterai 30–40 ekor/tingkat); produksi turun sebelum batas itu,
 * jadi stres dimulai di 40 ekor/m² dan penalti linear sampai batas.
 */
export const DENSITY_SOFT_PER_M2 = 40;
/** ⚠️ Penalti produksi per ekor/m² di atas ambang stres (0,02 → −20% di 50). */
export const DENSITY_PENALTY_PER_M2 = 0.02;
/** ⚠️ Lantai produksi saat kandang sangat padat (tidak pernah 0). */
export const DENSITY_MIN_MULT = 0.35;
/** Kandang baterai 120×60 cm = 0,72 m² per tingkat. */
export const CAGE_AREA_M2_PER_LEVEL = 0.72;
export const MAX_UPGRADE_LEVEL = 3;

export const FEEDER_CAPACITY_G = [2_000, 5_000, 12_000, 25_000];
export const DRINKER_CAPACITY_ML = [2_000, 5_000, 12_000, 25_000];
export const EGG_TRAY_CAPACITY = [30, 90, 180, 360];
export const UPGRADE_COST: Record<'cage' | 'feeder' | 'drinker' | 'eggTray', number[]> = {
  cage: [0, 350_000, 800_000, 1_500_000],
  feeder: [0, 150_000, 350_000, 700_000],
  drinker: [0, 120_000, 300_000, 600_000],
  eggTray: [0, 100_000, 250_000, 500_000],
};

// --- kebersihan ----------------------------------------------------------
/**
 * Kotoran puyuh harus dibuang harian (PARAMETER.md §4) — kadar amonia tinggi.
 * ⚠️ 22 g/ekor/hari: tidak ada di PARAMETER.md, estimasi dari bobot badan
 * 120 g dan rasio ekskreta unggas ±15–20% bobot/hari. Sumber belum diverifikasi.
 */
export const MANURE_G_PER_BIRD_DAY = 22;
/** ⚠️ Ambang kotoran yang mulai menekan kesehatan: ±50 g/ekor (±2 hari menumpuk). */
export const MANURE_TOLERANCE_KG_PER_BIRD = 0.05;
/** ⚠️ Telur di kandang pecah/terinjak kalau dibiarkan menumpuk. */
export const CAGE_EGG_CAP = 50;

// --- ekonomi (Rp) --------------------------------------------------------
export const START_MONEY = 1_500_000;
export const START_QUAILS = 20;
export const START_FEED_KG = 20;
export const START_WATER_L = 12;
export const FEED_PRICE_BASE = 11_500; // 11.000–12.000/kg eceran
export const EGG_PRICE_BASE = 32_000; // 26.000–36.000/kg
export const DOQ_PRICE_BASE = 3_500; // 2.500–4.500/ekor
/** ⚠️ Air tidak ada di PARAMETER.md; harga keran/pompa sederhana. */
export const WATER_PRICE_PER_L = 400;

// --- mortalitas ----------------------------------------------------------
/** Mortalitas growing 1–4% dari umur 16–35 hari ≈ 0,15%/hari. */
export const MORTALITY_BASE_GROWER = 0.0015;
/** Sisa siklus produksi 300–320 hari. */
export const MORTALITY_BASE_LAYER = 0.001;
/** Di bawah health ini, risiko mati naik linear. */
export const HEALTH_DEATH_THRESHOLD = 0.35;
/**
 * ⚠️ Laju kerusakan kesehatan oleh amonia, per hari game, di atas ambang
 * kotoran. Tanpa dibersihkan, produksi turun dulu dan kematian datang
 * bertahap — bukan wipe dalam 1–2 hari game (30–60 detik nyata).
 */
export const AMMONIA_DAMAGE_MAX_PER_DAY = 0.12;
export const AMMONIA_DAMAGE_PER_RATIO = 0.08;
/** ⚠️ Risiko kematian tambahan per 1,0 kekurangan health di bawah ambang. */
export const DEATH_RISK_PER_HEALTH = 1.0;
export const DEATH_RISK_MAX_PER_DAY = 0.4;

// --- batas wajar request -------------------------------------------------
export const MAX_FEED_KG_PER_ACTION = 500;
export const MAX_BUY_QUAIL = 200;
export const MAX_WATER_L_PER_ACTION = 500;
/**
 * Batas satu aksi `feed`/`water` = kapasitas tempat pakan/minum terbesar
 * (level 3), supaya "isi sampai penuh" selalu bisa dikirim dalam satu aksi.
 */
export const MAX_FEED_GRAMS_PER_ACTION = FEEDER_CAPACITY_G[FEEDER_CAPACITY_G.length - 1]!;
export const MAX_WATER_ML_PER_ACTION = DRINKER_CAPACITY_ML[DRINKER_CAPACITY_ML.length - 1]!;

