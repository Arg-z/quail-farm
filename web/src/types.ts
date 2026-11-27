// Salinan tipe dari shared/contract.md (v1.2). JANGAN diubah di sini —
// kalau kontrak berubah, Backend update shared/, Frontend menyalin ulang.

export type WeatherKind = 'cerah' | 'panas' | 'hujan';
export type Trend = 'naik' | 'turun' | 'stabil';

export type Clock = {
  day: number;
  hour: number;
  minute: number;
  totalMinutes: number; // menit game sejak mulai (sumber kebenaran)
  paused: boolean; // selalu false; pause = client berhenti kirim /tick
};

export type Quail = {
  id: string;
  ageDays: number;
  alive: boolean; // selalu true: puyuh mati dikeluarkan server dari array
  hunger: number; // 0..1, 1 = kenyang
  thirst: number; // 0..1
  health: number; // 0..1
  eggProgress: number; // 0..1, 1 = siap panen
  tier: number; // 0 = DOQ, 1 = grower, 2 = layer
};

export type LogEntry = {
  day: number;
  hour: number;
  text: string;
  kind: 'info' | 'warning' | 'bad';
};

export type GameState = {
  id: string;
  seed: number;
  clock: Clock;
  money: number;
  quails: Quail[];
  feedGram: number;
  feederGram: number;
  feederCapacityGram: number;
  waterMl: number;
  drinkerMl: number;
  drinkerCapacityMl: number;
  manureKg: number;
  eggsInCage: number;
  eggsInTray: number;
  eggTrayCapacity: number;
  cageCapacity: number; // maks ekor
  densityPerM2: number; // ekor/m²; stres kalau > 40 (kontrak v1.2)
  weather: { kind: WeatherKind; tempC: number; humidity: number };
  market: {
    eggPricePerKg: number;
    feedPricePerKg: number;
    doqPrice: number;
    trend: Trend;
  };
  upgrades: { cage: number; feeder: number; drinker: number; eggTray: number };
  nextQuailSeq: number; // v1.2: nomor urut id puyuh (client tidak memakainya)
  stats: {
    eggsToday: number;
    eggsTotal: number;
    deaths: number;
    feedUsedTodayGram: number;
    revenueToday: number;
  };
  log: LogEntry[];
};

export type ActionType =
  | 'feed'
  | 'water'
  | 'clean'
  | 'collectEggs'
  | 'sellEggs'
  | 'buyFeed'
  | 'buyWater'
  | 'buyQuail'
  | 'upgrade'
  | 'cull';

export type Action = { type: ActionType; payload?: Record<string, unknown> };

export type GameEvent =
  | { kind: 'egg'; quailId: string; count: number }
  | { kind: 'death'; quailId: string; reason: 'sakit' | 'kelaparan' | 'haus' | 'stres' }
  | { kind: 'market'; eggPricePerKg: number }
  // v1.1: field-nya `weather` (v1 salah tulis `kind` dobel)
  | { kind: 'weather'; weather: WeatherKind }
  | { kind: 'message'; text: string };

export type ActionResult = { state: GameState; events: GameEvent[] };

export const QUAIL_LAY_AGE_DAYS = 42; // mulai bertelur ±42 hari (PARAMETER.md)
export const LAY_EFFICIENCY = 0.75; // praktik modern 75–85%, acuan 0.75
export const EGG_WEIGHT_G = 10; // 8–12 g, acuan 10 g
export const FEED_LAYER_G_PER_DAY = 21; // acuan game 20–22 g/ekor/hari
export const WATER_ML_PER_DAY = 43; // ≈2× pakan
export const DENSITY_MAX = 50; // ekor/m² batas atas kandang
export const DENSITY_STRESS = 40; // ekor/m² ambang stres (kontrak v1.2)

/** Harga air (Rp/liter) — ada di shared/contract.md, bukan di PARAMETER.md. */
export const WATER_PRICE_PER_L = 400;

/** Harga upgrade per level (L1, L2, L3) — tabel di shared/contract.md. */
export const UPGRADE_PRICE: Record<keyof GameState['upgrades'], [number, number, number]> = {
  feeder: [150_000, 350_000, 700_000],
  drinker: [120_000, 300_000, 600_000],
  eggTray: [100_000, 250_000, 500_000],
  cage: [350_000, 800_000, 1_500_000],
};
