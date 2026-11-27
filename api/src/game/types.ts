export type WeatherKind = 'cerah' | 'panas' | 'hujan';
export type MarketTrend = 'naik' | 'turun' | 'stabil';
export type LogKind = 'info' | 'warning' | 'bad';

export type Quail = {
  id: string;
  ageDays: number;
  alive: boolean;
  hunger: number; // 0..1 (1 = kenyang)
  thirst: number; // 0..1
  health: number; // 0..1
  eggProgress: number; // 0..1, 1 = siap panen
  tier: number; // 0 = DOQ, 1 = grower, 2 = layer
};

export type GameState = {
  id: string;
  seed: number;
  clock: {
    day: number;
    hour: number;
    minute: number;
    /** Menit game sejak awal (sumber kebenaran waktu, bisa pecahan). */
    totalMinutes: number;
    /** Diabaikan server: pause dikerjakan client dengan berhenti mengirim tick. */
    paused: boolean;
  };
  money: number; // rupiah
  quails: Quail[];
  feedGram: number; // stok gudang
  feederGram: number;
  feederCapacityGram: number;
  waterMl: number; // stok gudang
  drinkerMl: number;
  drinkerCapacityMl: number;
  manureKg: number;
  eggsInCage: number;
  eggsInTray: number;
  eggTrayCapacity: number;
  cageCapacity: number;
  densityPerM2: number;
  weather: { kind: WeatherKind; tempC: number; humidity: number };
  market: {
    eggPricePerKg: number;
    feedPricePerKg: number;
    doqPrice: number;
    trend: MarketTrend;
  };
  upgrades: { cage: number; feeder: number; drinker: number; eggTray: number };
  /**
   * Nomor urut puyuh berikutnya. Monoton naik, dipakai untuk id puyuh baru
   * (`q<n>-<hari>`) supaya id tidak pernah bertabrakan setelah cull/beli.
   */
  nextQuailSeq: number;

  stats: {
    eggsToday: number;
    eggsTotal: number;
    deaths: number;
    feedUsedTodayGram: number;
    revenueToday: number;
  };
  log: { day: number; hour: number; text: string; kind: LogKind }[];
};

export type Event =
  | { kind: 'egg'; quailId: string; count: number }
  | { kind: 'death'; quailId: string; reason: 'sakit' | 'kelaparan' | 'haus' | 'stres' }
  | { kind: 'market'; eggPricePerKg: number }
  | { kind: 'weather'; weather: WeatherKind }
  | { kind: 'message'; text: string };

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
