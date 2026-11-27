import { randomBytes } from 'node:crypto';
import type { GameState, MarketTrend, Quail, WeatherKind } from './types.js';
import * as P from './params.js';
import { pickWeighted, rngFor } from './rng.js';

export function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/** Format ribuan gaya Indonesia (1.500.000) tanpa ICU/locale. */
export function ribuan(v: number): string {
  return v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function newId(): string {
  return randomBytes(6).toString('hex');
}

export function quailTier(ageDays: number): number {
  if (ageDays < 14) return 0; // DOQ
  if (ageDays < P.LAY_START_AGE) return 1; // grower
  return 2; // layer
}

/** Cuaca hari ke-<day>, murni fungsi (seed, day) → deterministik. */
export function rollWeather(seed: number, day: number): GameState['weather'] {
  const r = rngFor(seed, day, 'weather');
  const kind = pickWeighted<WeatherKind>(r(), [
    ['cerah', 55],
    ['panas', 25],
    ['hujan', 20],
  ]);
  let tempC: number;
  let humidity: number;
  if (kind === 'cerah') {
    tempC = 26 + r() * 4; // 26–30 °C
    humidity = 55 + r() * 25; // 55–80 %
  } else if (kind === 'panas') {
    tempC = 31 + r() * 5; // 31–36 °C → heat stress
    humidity = 35 + r() * 25;
  } else {
    tempC = 23 + r() * 4; // 23–27 °C
    humidity = 70 + r() * 20;
  }
  return { kind, tempC: round1(tempC), humidity: Math.round(humidity) };
}

/** Harga pasar hari ke-<day>. Random walk tanpa state: bandingkan hari sebelumnya. */
export function rollMarket(seed: number, day: number): GameState['market'] {
  const r = rngFor(seed, day, 'market');
  const eggPricePerKg = Math.round((P.EGG_PRICE_BASE + (r() - 0.5) * 8_000) / 100) * 100;
  const feedPricePerKg = Math.round((P.FEED_PRICE_BASE + (r() - 0.5) * 1_000) / 100) * 100;
  const doqPrice = Math.round((P.DOQ_PRICE_BASE + (r() - 0.5) * 2_000) / 500) * 500;
  let trend: MarketTrend = 'stabil';
  if (day > 1) {
    const yesterday = rollMarket(seed, day - 1).eggPricePerKg;
    if (eggPricePerKg > yesterday) trend = 'naik';
    else if (eggPricePerKg < yesterday) trend = 'turun';
  }
  return { eggPricePerKg, feedPricePerKg, doqPrice, trend };
}

function makeQuail(id: string, ageDays: number): Quail {
  return {
    id,
    ageDays,
    alive: true,
    hunger: 1,
    thirst: 1,
    health: 1,
    eggProgress: 0,
    tier: quailTier(ageDays),
  };
}

export function newGame(seed: number): GameState {
  const upgrades = { cage: 0, feeder: 0, drinker: 0, eggTray: 0 };
  const day = 1;
  const state: GameState = {
    id: newId(),
    seed,
    clock: { day, hour: 0, minute: 0, totalMinutes: 0, paused: false },
    money: P.START_MONEY,
    quails: Array.from({ length: P.START_QUAILS }, (_, i) => makeQuail(`q${i + 1}`, P.START_AGE_DAYS)),
    feedGram: P.START_FEED_KG * 1000,
    feederGram: P.FEEDER_CAPACITY_G[0] / 2,
    feederCapacityGram: P.FEEDER_CAPACITY_G[0],
    waterMl: P.START_WATER_L * 1000,
    drinkerMl: P.DRINKER_CAPACITY_ML[0] / 2,
    drinkerCapacityMl: P.DRINKER_CAPACITY_ML[0],
    manureKg: 0,
    eggsInCage: 0,
    eggsInTray: 0,
    eggTrayCapacity: P.EGG_TRAY_CAPACITY[0],
    cageCapacity: 0,
    densityPerM2: 0,
    weather: rollWeather(seed, day),
    market: rollMarket(seed, day),
    upgrades,
    nextQuailSeq: P.START_QUAILS + 1,
    stats: { eggsToday: 0, eggsTotal: 0, deaths: 0, feedUsedTodayGram: 0, revenueToday: 0 },
    log: [],
  };
  refreshDerived(state);
  pushLog(state, `Kandang baru, ${state.quails.length} DOQ umur ${P.START_AGE_DAYS} hari. Modal Rp ${ribuan(P.START_MONEY)}.`, 'info');
  return state;
}

/** Kapasitas & kepadatan selalu diturunkan dari level upgrade. */
export function refreshDerived(state: GameState): void {
  const area = P.CAGE_AREA_M2_PER_LEVEL * (state.upgrades.cage + 1);
  state.cageCapacity = Math.floor(area * P.DENSITY_MAX_PER_M2);
  state.feederCapacityGram = P.FEEDER_CAPACITY_G[state.upgrades.feeder];
  state.drinkerCapacityMl = P.DRINKER_CAPACITY_ML[state.upgrades.drinker];
  state.eggTrayCapacity = P.EGG_TRAY_CAPACITY[state.upgrades.eggTray];
  state.densityPerM2 = round1(state.quails.length / area);
}

/**
 * Hitung ulang `day`/`hour`/`minute` dari `clock.totalMinutes` (sumber
 * kebenaran waktu). Dipakai `tick` tiap sub-step dan `normalizeState` saat
 * memuat save, supaya field turunan itu tidak pernah menyimpang.
 */
export function syncClock(state: GameState): void {
  const t = state.clock.totalMinutes;
  const day = Math.floor(t / P.DAY_MINUTES) + 1;
  const rest = t - (day - 1) * P.DAY_MINUTES;
  state.clock.day = day;
  state.clock.hour = Math.floor(rest / 60) % 24;
  state.clock.minute = Math.floor(rest % 60);
}

/**
 * Normalisasi save lama / state dari disk sebelum dipakai:
 * - puyuh mati (`alive:false`) dibuang: save pra-v1.1 masih menyimpannya di
 *   array `quails`. Kalau lolos, puyuh mati tetap makan, bertelur, dan
 *   mengisi kapasitas/kepadatan kandang (bug yang ditemukan di sesi ini).
 * - `day`/`hour`/`minute` dihitung ulang dari `clock.totalMinutes`; `paused`
 *   dipaksa `false` (kontrak: pause dikerjakan client dengan berhenti tick).
 *   Save lama yang clock-nya tidak sinkron tidak boleh membuat HUD menampilkan
 *   hari/jam yang salah setelah load.
 * - `nextQuailSeq` belum ada di save v1.1 → turunkan dari id puyuh yang ada;
 * - field turunan (kapasitas, kepadatan) dihitung ulang dari level upgrade.
 */
export function normalizeState(state: GameState): void {
  if (!Array.isArray(state.quails)) state.quails = [];
  if (state.quails.some((q) => q.alive === false)) {
    state.quails = state.quails.filter((q) => q.alive !== false);
  }
  if (!Array.isArray(state.log)) state.log = [];
  if (!state.clock || typeof state.clock !== 'object') {
    state.clock = { day: 1, hour: 0, minute: 0, totalMinutes: 0, paused: false };
  }
  if (!Number.isFinite(state.clock.totalMinutes) || state.clock.totalMinutes < 0) {
    state.clock.totalMinutes = 0;
  }
  syncClock(state);
  state.clock.paused = false;
  // Level upgrade adalah indeks array kapasitas (`FEEDER_CAPACITY_G[level]`).
  // Save yang level-nya di luar 0..3 (edit tangan / versi lain) dulu membuat
  // kapasitas `undefined` → aksi `feed` menghitung NaN dan save jadi rusak
  // permanen. Klem ke rentang yang sah.
  if (!state.upgrades || typeof state.upgrades !== 'object') {
    state.upgrades = { cage: 0, feeder: 0, drinker: 0, eggTray: 0 };
  }
  for (const key of ['cage', 'feeder', 'drinker', 'eggTray'] as const) {
    const level = state.upgrades[key];
    state.upgrades[key] = Number.isInteger(level) ? Math.min(P.MAX_UPGRADE_LEVEL, Math.max(0, level)) : 0;
  }
  // Statistik harian dipakai dengan `+=`; field hilang/NaN akan menyebar ke
  // seluruh state lewat JSON (`null`). Kembalikan ke 0 kalau tidak valid.
  const stats = state.stats ?? ({} as GameState['stats']);
  const num = (v: unknown): number => (Number.isFinite(v) ? (v as number) : 0);
  state.stats = {
    eggsToday: num(stats.eggsToday),
    eggsTotal: num(stats.eggsTotal),
    deaths: num(stats.deaths),
    feedUsedTodayGram: num(stats.feedUsedTodayGram),
    revenueToday: num(stats.revenueToday),
  };
  let maxSeq = 0;
  for (const q of state.quails) {
    const m = /^q(\d+)/.exec(q.id);
    if (m) maxSeq = Math.max(maxSeq, Number(m[1]));
  }
  const minSeq = maxSeq + 1;
  if (!Number.isInteger(state.nextQuailSeq) || state.nextQuailSeq < minSeq) {
    state.nextQuailSeq = minSeq;
  }
  refreshDerived(state);
}

export function pushLog(state: GameState, text: string, kind: 'info' | 'warning' | 'bad'): void {
  state.log.push({ day: state.clock.day, hour: state.clock.hour, text, kind });
  if (state.log.length > 100) state.log.splice(0, state.log.length - 100);
}
