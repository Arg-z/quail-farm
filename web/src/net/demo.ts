// ---------------------------------------------------------------------------
// MODE DEMO OFFLINE — HANYA dipakai kalau /api tidak menjawab.
// Angka di sini bukan state server, tidak disimpan, dan UI WAJIB menampilkan
// banner "server offline" selama modul ini aktif. Jangan dipakai diam-diam.
// ---------------------------------------------------------------------------
import type { Action, GameEvent, GameState, Quail } from '../types';
import { EGG_WEIGHT_G, FEED_LAYER_G_PER_DAY, QUAIL_LAY_AGE_DAYS, UPGRADE_PRICE, WATER_ML_PER_DAY, WATER_PRICE_PER_L } from '../types';

/** Kapasitas per level — tabel di shared/contract.md (L0..L3). */
const CAP = {
  feeder: [2_000, 5_000, 12_000, 25_000],
  drinker: [2_000, 5_000, 12_000, 25_000],
  eggTray: [30, 90, 180, 360],
  cage: [36, 72, 108, 144],
} as const;

function rnd(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

export function createDemoState(seed = 7): GameState {
  const r = rnd(seed);
  const quails: Quail[] = [];
  // 20 layer (umur 45–80 hari) + 6 grower (22–34 hari) — biar demo ada telur.
  for (let i = 0; i < 20; i++) {
    quails.push({
      id: `q${i}`,
      ageDays: 45 + Math.floor(r() * 35),
      alive: true,
      hunger: 0.55 + r() * 0.4,
      thirst: 0.6 + r() * 0.35,
      health: 0.85 + r() * 0.15,
      eggProgress: r(),
      tier: 2,
    });
  }
  for (let i = 0; i < 6; i++) {
    quails.push({
      id: `g${i}`,
      ageDays: 22 + Math.floor(r() * 12),
      alive: true,
      hunger: 0.6 + r() * 0.35,
      thirst: 0.6 + r() * 0.35,
      health: 0.9 + r() * 0.1,
      eggProgress: 0,
      tier: 1,
    });
  }
  return {
    id: 'demo',
    seed,
    clock: { day: 12, hour: 7, minute: 30, totalMinutes: 11 * 1440 + 450, paused: false },
    money: 1450000,
    quails,
    feedGram: 24000,
    feederGram: 900,
    feederCapacityGram: CAP.feeder[0],
    waterMl: 30000,
    drinkerMl: 1400,
    drinkerCapacityMl: CAP.drinker[0],
    manureKg: 0.9,
    eggsInCage: 6,
    eggsInTray: 18,
    eggTrayCapacity: CAP.eggTray[0],
    cageCapacity: CAP.cage[0],
    densityPerM2: Math.round((quails.length / 0.72) * 10) / 10,
    weather: { kind: 'cerah', tempC: 27, humidity: 68 },
    market: { eggPricePerKg: 31000, feedPricePerKg: 11500, doqPrice: 3500, trend: 'naik' },
    upgrades: { cage: 0, feeder: 0, drinker: 0, eggTray: 0 },
    nextQuailSeq: quails.length + 1,
    stats: { eggsToday: 11, eggsTotal: 284, deaths: 2, feedUsedTodayGram: 420, revenueToday: 62000 },
    log: [
      { day: 12, hour: 6, text: 'Pagi cerah. Puyuh aktif dan sudah mulai bertelur.', kind: 'info' },
      { day: 12, hour: 7, text: 'Harga telur naik ke Rp31.000/kg.', kind: 'info' },
    ],
  };
}

export function demoTick(st: GameState, realSeconds: number, speed: number): GameEvent[] {
  if (st.clock.paused || speed <= 0) return [];
  const events: GameEvent[] = [];
  const gameMinutes = realSeconds * speed * 48; // 1 hari = 30 detik nyata
  st.clock.totalMinutes += gameMinutes;
  st.clock.minute += gameMinutes;
  while (st.clock.minute >= 60) {
    st.clock.minute -= 60;
    st.clock.hour += 1;
  }
  while (st.clock.hour >= 24) {
    st.clock.hour -= 24;
    st.clock.day += 1;
    st.stats.eggsToday = 0;
    st.stats.revenueToday = 0;
    st.stats.feedUsedTodayGram = 0;
    for (const q of st.quails) {
      if (!q.alive) continue;
      q.ageDays += 1;
      if (q.ageDays >= QUAIL_LAY_AGE_DAYS) q.tier = 2;
      else if (q.ageDays >= 14) q.tier = 1;
    }
  }
  const hours = gameMinutes / 60;
  const alive = st.quails.filter((q) => q.alive);

  // konsumsi pakan & air dari kandang
  let needGram = 0;
  let needMl = 0;
  for (const q of alive) {
    if (q.tier < 2) needGram += (FEED_LAYER_G_PER_DAY * (q.tier === 0 ? 0.4 : 0.7)) * (hours / 24);
    else needGram += FEED_LAYER_G_PER_DAY * (hours / 24);
    needMl += WATER_ML_PER_DAY * (hours / 24) * (q.tier < 2 ? 0.7 : 1);
  }
  // heat stress
  const hot = st.weather.tempC > 30;
  needGram *= hot ? 0.85 : 1;
  needMl *= hot ? 2.5 : 1;

  const eaten = Math.min(st.feederGram, needGram);
  st.feederGram -= eaten;
  st.feedGram += 0; // stok gudang tidak berubah
  st.stats.feedUsedTodayGram += eaten;
  const drank = Math.min(st.drinkerMl, needMl);
  st.drinkerMl -= drank;

  for (const q of alive) {
    q.hunger = Math.min(1, Math.max(0, q.hunger + (eaten > 0 ? 0.05 : -0.25) * hours));
    q.thirst = Math.min(1, Math.max(0, q.thirst + (drank > 0 ? 0.06 : -0.3) * hours));
    const ok = q.hunger > 0.25 && q.thirst > 0.2 && st.manureKg < 3;
    q.health = Math.min(1, Math.max(0, q.health + (ok ? 0.02 : -0.2) * hours));

    if (q.tier === 2 && q.health > 0.4) {
      q.eggProgress += (hours / 26) * 0.9;
      if (q.eggProgress >= 1) {
        q.eggProgress = 0;
        st.eggsInCage += 1;
        st.stats.eggsToday += 1;
        st.stats.eggsTotal += 1;
        events.push({ kind: 'egg', quailId: q.id, count: 1 });
      }
    }
  }
  st.manureKg = Math.min(6, st.manureKg + alive.length * 0.0009 * hours);
  return events;
}

export function demoAct(st: GameState, a: Action): GameEvent[] {
  const events: GameEvent[] = [];
  const p = (a.payload ?? {}) as Record<string, number | string | string[]>;
  const fail = (msg: string): never => {
    throw new Error(msg);
  };
  const density = () => Math.round((st.quails.filter((q) => q.alive).length / (0.72 * (st.upgrades.cage + 1))) * 10) / 10;
  switch (a.type) {
    case 'feed': {
      const room = Math.max(0, st.feederCapacityGram - st.feederGram);
      if (room <= 0.5) fail('tempat pakan sudah penuh');
      if (st.feedGram <= 0.5) fail('stok pakan di gudang habis');
      const add = Math.min(Math.max(0, Number(p.grams ?? 0)), room, st.feedGram);
      st.feedGram -= add;
      st.feederGram += add;
      break;
    }
    case 'water': {
      const room = Math.max(0, st.drinkerCapacityMl - st.drinkerMl);
      if (room <= 0.5) fail('tempat minum sudah penuh');
      if (st.waterMl <= 0.5) fail('stok air di gudang habis');
      const add = Math.min(Number(p.ml ?? room), room, st.waterMl);
      st.waterMl -= add;
      st.drinkerMl += add;
      break;
    }
    case 'clean':
      if (st.manureKg <= 0.001) fail('nampan kotoran sudah bersih');
      st.manureKg = 0;
      break;
    case 'collectEggs': {
      if (st.eggsInCage <= 0) fail('tidak ada telur di kandang');
      const room = st.eggTrayCapacity - st.eggsInTray;
      if (room <= 0) fail('egg tray penuh, jual dulu telurnya');
      const moved = Math.min(room, st.eggsInCage);
      st.eggsInCage -= moved;
      st.eggsInTray += moved;
      break;
    }
    case 'sellEggs': {
      const count = Math.min(Number(p.count ?? st.eggsInTray), st.eggsInTray);
      if (count <= 0) fail('tidak ada telur di egg tray');
      const money = Math.round((count * EGG_WEIGHT_G * st.market.eggPricePerKg) / 1000);
      st.eggsInTray -= count;
      st.money += money;
      st.stats.revenueToday += money;
      break;
    }
    case 'buyFeed': {
      const kg = Number(p.kg ?? 0);
      const cost = Math.round(kg * st.market.feedPricePerKg);
      if (cost > st.money) fail(`uang tidak cukup untuk pakan (butuh Rp ${cost})`);
      st.money -= cost;
      st.feedGram += kg * 1000;
      break;
    }
    case 'buyWater': {
      const liters = Number(p.liters ?? 0);
      const cost = Math.round(liters * WATER_PRICE_PER_L);
      if (cost > st.money) fail(`uang tidak cukup untuk air (butuh Rp ${cost})`);
      st.money -= cost;
      st.waterMl += liters * 1000;
      break;
    }
    case 'buyQuail': {
      const count = Number(p.count ?? 0);
      const cost = Math.round(count * st.market.doqPrice);
      const room = Math.max(0, st.cageCapacity - st.quails.filter((q) => q.alive).length);
      if (count > room) fail(`kandang cuma muat ${room} ekor lagi`);
      if (cost > st.money) fail(`uang tidak cukup untuk ${count} DOQ (butuh Rp ${cost})`);
      st.money -= cost;
      for (let i = 0; i < count; i++) {
        st.quails.push({
          id: `n${Date.now()}${i}`,
          ageDays: 14,
          alive: true,
          hunger: 0.8,
          thirst: 0.8,
          health: 1,
          eggProgress: 0,
          tier: 1,
        });
      }
      st.nextQuailSeq += count;
      st.densityPerM2 = density();
      break;
    }
    case 'upgrade': {
      const target = String(p.target ?? '') as keyof GameState['upgrades'];
      if (target in st.upgrades) {
        const lvl = st.upgrades[target];
        if (lvl >= 3) fail(`upgrade ${target} sudah level maksimum`);
        const cost = UPGRADE_PRICE[target][lvl];
        if (st.money < cost) fail(`uang tidak cukup untuk upgrade (butuh Rp ${cost})`);
        st.money -= cost;
        st.upgrades[target] = lvl + 1;
        if (target === 'eggTray') st.eggTrayCapacity = CAP.eggTray[lvl + 1];
        if (target === 'feeder') st.feederCapacityGram = CAP.feeder[lvl + 1];
        if (target === 'drinker') st.drinkerCapacityMl = CAP.drinker[lvl + 1];
        if (target === 'cage') st.cageCapacity = CAP.cage[lvl + 1];
        st.densityPerM2 = density();
      }
      break;
    }
    case 'cull': {
      const ids = (p.quailIds as string[]) ?? [];
      for (const q of st.quails) if (ids.includes(q.id)) q.alive = false;
      st.densityPerM2 = density();
      break;
    }
  }
  return events;
}