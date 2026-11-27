import type { Action, Event, GameState, Quail } from './types.js';
import * as P from './params.js';
import { rngFor } from './rng.js';
import { ApiError } from './errors.js';
import { pushLog, quailTier, refreshDerived, rollMarket, rollWeather, syncClock } from './state.js';

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const r3 = (v: number): number => Math.round(v * 1000) / 1000;

function trimLog(state: GameState): void {
  if (state.log.length > 100) state.log.splice(0, state.log.length - 100);
}

function deathReason(q: Quail, stressed: boolean): 'sakit' | 'kelaparan' | 'haus' | 'stres' {
  if (q.hunger <= q.thirst && q.hunger < 0.4) return 'kelaparan';
  if (q.thirst < 0.4) return 'haus';
  return stressed ? 'stres' : 'sakit';
}

/**
 * Majukan waktu game sebanyak `seconds` detik nyata (client sudah mengalikan
 * speed, maks 4×). Semua effect dihitung di server.
 */
export function tick(state: GameState, seconds: number): Event[] {
  const events: Event[] = [];
  let remaining = seconds * P.GAME_MINUTES_PER_REAL_SECOND;
  let guard = 0;

  while (remaining > 1e-9 && guard++ < 100_000) {
    const t = state.clock.totalMinutes;
    const boundary = (Math.floor(t / P.DAY_MINUTES) + 1) * P.DAY_MINUTES;
    const step = Math.min(remaining, P.MAX_SIM_STEP_MINUTES, boundary - t);
    if (!(step > 0)) break;

    const dayBefore = Math.floor(t / P.DAY_MINUTES);
    // Penjumlahan pecahan bisa berakhir beberapa ulp di bawah (atau di atas)
    // boundary. Snap ke boundary supaya waktu tidak menyimpang dan rollover
    // terjadi tepat sekali pada hari yang benar.
    const summed = t + step;
    const advanced = Math.abs(summed - boundary) < 1e-6 ? boundary : summed;
    state.clock.totalMinutes = advanced;
    remaining -= step;
    syncClock(state);
    simulateStep(state, advanced - t, events);

    // Rollover mengikuti indeks hari bulat dari `totalMinutes`, bukan toleransi
    // terhadap boundary. Client browser mengirim dt pecahan; dengan toleransi
    // lama, tick yang berakhir 1e-12 menit sebelum tengah malam memicu
    // `startNewDay` lebih awal, lalu tick berikutnya memicunya lagi → umur,
    // cuaca, pasar, dan statistik harian maju dua kali untuk satu hari.
    if (Math.floor(advanced / P.DAY_MINUTES) > dayBefore) {
      startNewDay(state, events);
    }
  }

  syncClock(state);
  refreshDerived(state);
  trimLog(state);
  return events;
}

/** Efek biologis untuk `minutes` menit game. */
function simulateStep(state: GameState, minutes: number, events: Event[]): void {
  const birds = state.quails;
  if (birds.length === 0) return;

  const temp = state.weather.tempC;
  const heatFeedMult = temp > P.HEAT_THRESHOLD_C ? Math.max(0.55, 1 - (temp - P.HEAT_THRESHOLD_C) * 0.06) : 1;
  const heatWaterMult = temp > P.HEAT_THRESHOLD_C ? 1 + (temp - P.HEAT_THRESHOLD_C) * 0.45 : 1;

  // 1. kebutuhan kolektif dari stok kandang
  let wantFeedGram = 0;
  let wantWaterMl = 0;
  for (const q of birds) {
    wantFeedGram += (P.feedGramPerDay(q.ageDays) / P.DAY_MINUTES) * minutes * heatFeedMult;
    wantWaterMl += (P.waterMlPerDay(q.ageDays) / P.DAY_MINUTES) * minutes * heatWaterMult;
  }
  const feedShare = wantFeedGram > 0 ? clamp01(state.feederGram / wantFeedGram) : 1;
  const waterShare = wantWaterMl > 0 ? clamp01(state.drinkerMl / wantWaterMl) : 1;

  const feedEaten = wantFeedGram * feedShare;
  state.feederGram = r3(Math.max(0, state.feederGram - feedEaten));
  state.drinkerMl = r3(Math.max(0, state.drinkerMl - wantWaterMl * waterShare));
  state.stats.feedUsedTodayGram += feedEaten;

  // 2. kotoran menumpuk (dibuang lewat aksi `clean`).
  //    Sebanding pakan yang benar-benar dimakan: puyuh kelaparan tidak
  //    mengeluarkan kotoran sebanyak puyuh yang makan penuh. ⚠️
  const manureG = P.MANURE_G_PER_BIRD_DAY * birds.length * (minutes / P.DAY_MINUTES) * feedShare;
  state.manureKg = r3(state.manureKg + manureG / 1000);

  const ammoniaRatio = state.manureKg / Math.max(1e-9, birds.length * P.MANURE_TOLERANCE_KG_PER_BIRD);
  if (ammoniaRatio > 1) {
    // Sekali per hari game: beri tahu pemain kenapa kesehatan turun.
    const warn = 'Kotoran menumpuk — amonia menekan kesehatan. Bersihkan nampan.';
    if (!state.log.some((l) => l.day === state.clock.day && l.text === warn)) {
      pushLog(state, warn, 'warning');
    }
  }
  const area = P.CAGE_AREA_M2_PER_LEVEL * (state.upgrades.cage + 1);
  const density = birds.length / area;
  // Stres kepadatan: produksi turun mulai 40 ekor/m² (batas keras kandang 50).
  const densityMult = Math.max(
    P.DENSITY_MIN_MULT,
    1 - Math.max(0, density - P.DENSITY_SOFT_PER_M2) * P.DENSITY_PENALTY_PER_M2,
  );
  const heatEggMult = temp > 32 ? 0.92 : 1;

  // 3. per ekor: kenyang, haus, kesehatan, telur
  for (const q of birds) {
    q.hunger = clamp01(q.hunger + (feedShare >= 0.999 ? minutes / 360 : -(1 - feedShare) * (minutes / 900)));
    q.thirst = clamp01(q.thirst + (waterShare >= 0.999 ? minutes / 360 : -(1 - waterShare) * (minutes / 900)));

    let dHealth = 0;
    if (q.hunger < 0.5) dHealth -= (0.5 - q.hunger) * 0.5 * (minutes / P.DAY_MINUTES);
    if (q.thirst < 0.5) dHealth -= (0.5 - q.thirst) * 0.7 * (minutes / P.DAY_MINUTES);
    if (ammoniaRatio > 1) {
      dHealth -= Math.min(P.AMMONIA_DAMAGE_MAX_PER_DAY, (ammoniaRatio - 1) * P.AMMONIA_DAMAGE_PER_RATIO) *
        (minutes / P.DAY_MINUTES);
    }
    if (q.hunger > 0.7 && q.thirst > 0.7 && ammoniaRatio <= 1) dHealth += 0.25 * (minutes / P.DAY_MINUTES);
    q.health = clamp01(q.health + dHealth);

    if (q.tier === 2) {
      const quality = clamp01(Math.min(q.hunger, q.thirst) * q.health) * densityMult * heatEggMult;
      q.eggProgress += (minutes / P.EGG_CYCLE_MINUTES) * quality;
      while (q.eggProgress >= 1) {
        // Kandang penuh: telur tidak hilang, produksi berhenti sampai dipanen.
        if (state.eggsInCage >= P.CAGE_EGG_CAP) {
          q.eggProgress = 1;
          break;
        }
        q.eggProgress -= 1;
        if (state.eggsInCage === P.CAGE_EGG_CAP - 1) {
          pushLog(state, 'Telur di kandang menumpuk — segera panen ke egg tray.', 'warning');
        }
        state.eggsInCage += 1;
        state.stats.eggsToday += 1;
        state.stats.eggsTotal += 1;
        events.push({ kind: 'egg', quailId: q.id, count: 1 });
      }
    }
  }
}

/** Ganti hari: cuaca, pasar, umur, mortalitas. */
function startNewDay(state: GameState, events: Event[]): void {
  const day = state.clock.day;
  state.stats.eggsToday = 0;
  state.stats.feedUsedTodayGram = 0;
  state.stats.revenueToday = 0;

  state.weather = rollWeather(state.seed, day);
  state.market = rollMarket(state.seed, day);
  events.push({ kind: 'weather', weather: state.weather.kind });
  events.push({ kind: 'market', eggPricePerKg: state.market.eggPricePerKg });
  pushLog(
    state,
    `Hari ${day}: ${state.weather.kind}, ${state.weather.tempC}°C. Telur Rp ${state.market.eggPricePerKg}/kg (${state.market.trend}).`,
    'info',
  );

  const dead: Quail[] = [];
  const area = P.CAGE_AREA_M2_PER_LEVEL * (state.upgrades.cage + 1);
  const stressed = state.quails.length / area > P.DENSITY_SOFT_PER_M2;
  for (const q of state.quails) {
    q.ageDays += 1;
    const before = q.tier;
    q.tier = quailTier(q.ageDays);
    if (before < 2 && q.tier === 2) {
      pushLog(state, `${q.id} mulai bertelur (umur ${q.ageDays} hari).`, 'info');
    }

    const base = q.ageDays < P.LAY_START_AGE ? P.MORTALITY_BASE_GROWER : P.MORTALITY_BASE_LAYER;
    const risk = Math.min(
      P.DEATH_RISK_MAX_PER_DAY,
      base +
        (q.health < P.HEALTH_DEATH_THRESHOLD
          ? (P.HEALTH_DEATH_THRESHOLD - q.health) * P.DEATH_RISK_PER_HEALTH
          : 0),
    );
    const roll = rngFor(state.seed, day, 'death', q.id)();
    if (roll < risk) dead.push(q);
  }

  if (dead.length > 0) {
    const deadIds = new Set(dead.map((q) => q.id));
    state.quails = state.quails.filter((q) => !deadIds.has(q.id));
    for (const q of dead) {
      state.stats.deaths += 1;
      events.push({ kind: 'death', quailId: q.id, reason: deathReason(q, stressed) });
    }
    pushLog(state, `${dead.length} puyuh mati (total ${state.stats.deaths}).`, 'bad');
  }

  if (state.quails.length === 0) {
    pushLog(state, 'Kandang kosong. Beli DOQ untuk melanjutkan.', 'bad');
  }
}

// --- aksi pemain ---------------------------------------------------------

function num(v: unknown, name: string, opts: { min?: number; max?: number; int?: boolean } = {}): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new ApiError(400, `${name} harus angka`);
  if (opts.int && !Number.isInteger(v)) throw new ApiError(400, `${name} harus bilangan bulat`);
  if (opts.min !== undefined && v < opts.min) throw new ApiError(400, `${name} minimal ${opts.min}`);
  if (opts.max !== undefined && v > opts.max) throw new ApiError(400, `${name} maksimal ${opts.max}`);
  return v;
}

function needMoney(state: GameState, cost: number, what: string): void {
  if (state.money < cost) throw new ApiError(400, `uang tidak cukup untuk ${what} (butuh Rp ${cost})`);
}

export function applyAction(state: GameState, action: Action): Event[] {
  // Terapkan pada salinan dulu: kalau aksi mustahil (ApiError), state asli
  // tidak tersentuh sama sekali — kontrak "400 tanpa mutasi" dijamin di sini,
  // bukan bergantung pada urutan validasi di tiap case.
  const draft = structuredClone(state);
  const events = applyActionInPlace(draft, action);
  Object.assign(state, draft);
  return events;
}

function applyActionInPlace(state: GameState, action: Action): Event[] {
  const events: Event[] = [];
  const p = (action.payload ?? {}) as Record<string, unknown>;

  switch (action.type) {
    case 'feed': {
      const grams = num(p.grams, 'grams', { min: 1, max: P.MAX_FEED_GRAMS_PER_ACTION });
      const space = state.feederCapacityGram - state.feederGram;
      if (space <= 0.5) throw new ApiError(400, 'tempat pakan sudah penuh');
      const fromStock = Math.min(grams, space, state.feedGram);
      if (fromStock <= 0.5) throw new ApiError(400, 'stok pakan di gudang habis');
      state.feederGram = r3(state.feederGram + fromStock);
      state.feedGram = r3(state.feedGram - fromStock);
      pushLog(state, `${Math.round(fromStock)} g pakan dituang ke tempat pakan.`, 'info');
      break;
    }
    case 'water': {
      const ml = num(p.ml, 'ml', { min: 1, max: P.MAX_WATER_ML_PER_ACTION });
      const space = state.drinkerCapacityMl - state.drinkerMl;
      if (space <= 0.5) throw new ApiError(400, 'tempat minum sudah penuh');
      const fromStock = Math.min(ml, space, state.waterMl);
      if (fromStock <= 0.5) throw new ApiError(400, 'stok air di gudang habis');
      state.drinkerMl = r3(state.drinkerMl + fromStock);
      state.waterMl = r3(state.waterMl - fromStock);
      pushLog(state, `${Math.round(fromStock)} ml air diisi ke tempat minum.`, 'info');
      break;
    }
    case 'clean': {
      if (state.manureKg <= 0.001) throw new ApiError(400, 'nampan kotoran sudah bersih');
      const kg = state.manureKg;
      state.manureKg = 0;
      pushLog(state, `${kg.toFixed(2)} kg kotoran dibuang dari nampan.`, 'info');
      break;
    }
    case 'collectEggs': {
      if (state.eggsInCage <= 0) throw new ApiError(400, 'tidak ada telur di kandang');
      const space = state.eggTrayCapacity - state.eggsInTray;
      if (space <= 0) throw new ApiError(400, 'egg tray penuh, jual dulu telurnya');
      const move = Math.min(state.eggsInCage, space);
      state.eggsInCage -= move;
      state.eggsInTray += move;
      pushLog(state, `${move} telur dipanen ke egg tray (sisa ${state.eggsInCage} di kandang).`, 'info');
      break;
    }
    case 'sellEggs': {
      const count = num(p.count, 'count', { min: 1, int: true });
      if (count > state.eggsInTray) throw new ApiError(400, `di egg tray cuma ada ${state.eggsInTray} telur`);
      const revenue = Math.round((count * P.EGG_WEIGHT_G * state.market.eggPricePerKg) / 1000);
      state.eggsInTray -= count;
      state.money += revenue;
      state.stats.revenueToday += revenue;
      pushLog(state, `${count} telur dijual Rp ${revenue} (@ Rp ${Math.round(revenue / count)}).`, 'info');
      events.push({ kind: 'message', text: `Terjual ${count} telur, +Rp ${revenue}` });
      break;
    }
    case 'buyFeed': {
      const kg = num(p.kg, 'kg', { min: 0.1, max: P.MAX_FEED_KG_PER_ACTION });
      const cost = Math.round(kg * state.market.feedPricePerKg);
      needMoney(state, cost, 'pakan');
      state.money -= cost;
      state.feedGram = r3(state.feedGram + kg * 1000);
      pushLog(state, `Beli ${kg} kg pakan, -Rp ${cost}.`, 'info');
      break;
    }
    case 'buyWater': {
      const liters = num(p.liters, 'liters', { min: 0.1, max: P.MAX_WATER_L_PER_ACTION });
      const cost = Math.round(liters * P.WATER_PRICE_PER_L);
      needMoney(state, cost, 'air');
      state.money -= cost;
      state.waterMl = r3(state.waterMl + liters * 1000);
      pushLog(state, `Beli ${liters} L air, -Rp ${cost}.`, 'info');
      break;
    }
    case 'buyQuail': {
      const count = num(p.count, 'count', { min: 1, int: true, max: P.MAX_BUY_QUAIL });
      const room = state.cageCapacity - state.quails.length;
      if (count > room) throw new ApiError(400, `kandang cuma muat ${Math.max(0, room)} ekor lagi`);
      const cost = Math.round(count * state.market.doqPrice);
      needMoney(state, cost, 'DOQ');
      state.money -= cost;
      // id dari nomor urut monoton: tidak pernah bertabrakan walau ada cull
      const startSeq = state.nextQuailSeq;
      for (let i = 0; i < count; i++) {
        state.quails.push({
          id: `q${startSeq + i}-${state.clock.day}`,
          ageDays: P.START_AGE_DAYS,
          alive: true,
          hunger: 1,
          thirst: 1,
          health: 1,
          eggProgress: 0,
          tier: quailTier(P.START_AGE_DAYS),
        });
      }
      state.nextQuailSeq = startSeq + count;
      pushLog(state, `Beli ${count} DOQ, -Rp ${cost}.`, 'info');
      break;
    }
    case 'upgrade': {
      const target = p.target;
      if (target !== 'cage' && target !== 'feeder' && target !== 'drinker' && target !== 'eggTray') {
        throw new ApiError(400, 'target upgrade harus cage|feeder|drinker|eggTray');
      }
      const level = state.upgrades[target];
      if (level >= P.MAX_UPGRADE_LEVEL) throw new ApiError(400, `${target} sudah level maksimum`);
      const cost = P.UPGRADE_COST[target][level + 1];
      needMoney(state, cost, `upgrade ${target}`);
      state.money -= cost;
      state.upgrades[target] = level + 1;
      pushLog(state, `Upgrade ${target} ke level ${level + 1}, -Rp ${cost}.`, 'info');
      break;
    }
    case 'cull': {
      const ids = p.quailIds;
      if (!Array.isArray(ids) || ids.length === 0) throw new ApiError(400, 'quailIds harus array tidak kosong');
      const wanted = ids.map((id) => {
        if (typeof id !== 'string') throw new ApiError(400, 'quailIds harus string');
        return id;
      });
      const present = new Set(state.quails.map((q) => q.id));
      for (const id of wanted) {
        if (!present.has(id)) throw new ApiError(400, `puyuh ${id} tidak ada di kandang`);
      }
      // dedupe: kirim id dobel tetap dihitung sekali
      const drop = new Set(wanted);
      state.quails = state.quails.filter((q) => !drop.has(q.id));
      pushLog(state, `${drop.size} puyuh di-cull.`, 'warning');
      break;
    }
    default:
      throw new ApiError(400, `aksi tidak dikenal: ${String(action.type)}`);
  }

  refreshDerived(state);
  trimLog(state);
  return events;
}

export const ACTION_TYPES = [
  'feed',
  'water',
  'clean',
  'collectEggs',
  'sellEggs',
  'buyFeed',
  'buyWater',
  'buyQuail',
  'upgrade',
  'cull',
] as const;
