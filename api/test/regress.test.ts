import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { newGame, normalizeState } from '../src/game/state.js';
import { applyAction, tick } from '../src/game/sim.js';
import { GameStore } from '../src/game/store.js';
import { ApiError } from '../src/game/errors.js';
import * as P from '../src/game/params.js';
import type { Action, GameState, Quail } from '../src/game/types.js';

const clone = (s: GameState): GameState => JSON.parse(JSON.stringify(s));
const is400 = (err: unknown): boolean => err instanceof ApiError && err.status === 400;

/** Aksi yang boleh gagal (mis. panen saat belum ada telur) — abaikan 400. */
function tryAct(s: GameState, action: Action): void {
  try {
    applyAction(s, action);
  } catch (err) {
    if (!is400(err)) throw err;
  }
}

/** Salinan state tanpa field `nextQuailSeq` (mensimulasikan save v1.1). */
function withoutSeq(s: GameState): GameState {
  const copy: Record<string, unknown> = { ...s };
  delete copy['nextQuailSeq'];
  return copy as unknown as GameState;
}

function layers(state: GameState, ageDays = 60): Quail[] {
  return state.quails.map((q, i) => ({
    ...q,
    id: `q${i + 1}`,
    ageDays,
    tier: 2,
    health: 1,
    hunger: 1,
    thirst: 1,
    eggProgress: 0,
  }));
}

/** Pemain rajin: isi pakan/air, bersihkan, panen, jual, beli stok. */
function playDiligently(s: GameState, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    tick(s, 10);
    const feedSpace = s.feederCapacityGram - s.feederGram;
    if (feedSpace > 1) {
      try {
        applyAction(s, { type: 'feed', payload: { grams: Math.floor(feedSpace) } });
      } catch {
        /* penuh */
      }
    }
    const waterSpace = s.drinkerCapacityMl - s.drinkerMl;
    if (waterSpace > 1) {
      try {
        applyAction(s, { type: 'water', payload: { ml: Math.floor(waterSpace) } });
      } catch {
        /* penuh */
      }
    }
    if (s.manureKg > 0.02) applyAction(s, { type: 'clean' });
    if (s.eggsInCage > 0) applyAction(s, { type: 'collectEggs' });
    if (s.eggsInTray > 0) applyAction(s, { type: 'sellEggs', payload: { count: s.eggsInTray } });
    if (s.feedGram < 8000 && s.money > 200_000) applyAction(s, { type: 'buyFeed', payload: { kg: 20 } });
    if (s.waterMl < 5000 && s.money > 50_000) applyAction(s, { type: 'buyWater', payload: { liters: 20 } });
  }
}

// --- id puyuh ------------------------------------------------------------

test('id puyuh unik setelah beli → cull → beli di hari yang sama', () => {
  const s = newGame(3);
  applyAction(s, { type: 'buyQuail', payload: { count: 1 } }); // q21-1
  applyAction(s, { type: 'cull', payload: { quailIds: ['q1'] } }); // sisa 20, q21-1 hidup
  applyAction(s, { type: 'buyQuail', payload: { count: 2 } });
  applyAction(s, { type: 'cull', payload: { quailIds: ['q2'] } });
  applyAction(s, { type: 'buyQuail', payload: { count: 1 } });

  const ids = s.quails.map((q) => q.id);
  assert.equal(new Set(ids).size, ids.length, `id duplikat: ${ids.join(',')}`);
  // 20 awal → beli 1+2+1 = 4 ekor baru → nomor urut berikutnya 25
  assert.equal(s.nextQuailSeq, 25);
});

test('id puyuh tetap unik setelah beberapa hari + upgrade kandang', () => {
  const s = newGame(4);
  applyAction(s, { type: 'upgrade', payload: { target: 'cage' } }); // 72 ekor
  for (let round = 0; round < 12; round++) {
    for (let i = 0; i < 3; i++) tick(s, 10); // 1 hari
    const alive = s.quails.map((q) => q.id).slice(0, 2);
    applyAction(s, { type: 'cull', payload: { quailIds: alive } });
    applyAction(s, { type: 'buyQuail', payload: { count: 2 } });
    const ids = s.quails.map((q) => q.id);
    assert.equal(new Set(ids).size, ids.length, `hari ${s.clock.day}: ${ids.join(',')}`);
  }
});

test('save lama tanpa nextQuailSeq dinormalisasi, id baru tidak bertabrakan', () => {
  const legacy = withoutSeq(newGame(5));
  normalizeState(legacy);
  assert.equal(legacy.nextQuailSeq, 21);
  applyAction(legacy, { type: 'buyQuail', payload: { count: 1 } });
  const ids = legacy.quails.map((q) => q.id);
  assert.equal(new Set(ids).size, ids.length);
});

// --- aksi mustahil tidak mengubah state ----------------------------------

test('aksi mustahil → 400 dan state tidak berubah sama sekali', () => {
  const cases: { name: string; action: Action; prep?: (s: GameState) => void }[] = [
    { name: 'beli pakan tanpa uang', action: { type: 'buyFeed', payload: { kg: 10 } }, prep: (s) => void (s.money = 0) },
    { name: 'beli air tanpa uang', action: { type: 'buyWater', payload: { liters: 10 } }, prep: (s) => void (s.money = 0) },
    { name: 'beli DOQ tanpa uang', action: { type: 'buyQuail', payload: { count: 1 } }, prep: (s) => void (s.money = 0) },
    { name: 'beli DOQ > kapasitas', action: { type: 'buyQuail', payload: { count: 40 } } },
    { name: 'upgrade tanpa uang', action: { type: 'upgrade', payload: { target: 'cage' } }, prep: (s) => void (s.money = 0) },
    { name: 'upgrade target salah', action: { type: 'upgrade', payload: { target: 'atap' } } },
    { name: 'upgrade level maks', action: { type: 'upgrade', payload: { target: 'feeder' } }, prep: (s) => void (s.upgrades.feeder = P.MAX_UPGRADE_LEVEL) },
    { name: 'jual telur > tray', action: { type: 'sellEggs', payload: { count: 5 } } },
    { name: 'jual telur 0', action: { type: 'sellEggs', payload: { count: 0 } } },
    { name: 'jual telur pecahan', action: { type: 'sellEggs', payload: { count: 1.5 } } },
    { name: 'feed stok habis', action: { type: 'feed', payload: { grams: 100 } }, prep: (s) => { s.feedGram = 0; s.feederGram = 0; } },
    { name: 'feed tempat penuh', action: { type: 'feed', payload: { grams: 100 } }, prep: (s) => void (s.feederGram = s.feederCapacityGram) },
    { name: 'feed melebihi batas request', action: { type: 'feed', payload: { grams: P.MAX_FEED_GRAMS_PER_ACTION + 1 } } },
    { name: 'water stok habis', action: { type: 'water', payload: { ml: 100 } }, prep: (s) => { s.waterMl = 0; s.drinkerMl = 0; } },
    { name: 'water melebihi batas request', action: { type: 'water', payload: { ml: P.MAX_WATER_ML_PER_ACTION + 1 } } },
    { name: 'clean nampan bersih', action: { type: 'clean' } },
    { name: 'panen tanpa telur', action: { type: 'collectEggs' } },
    { name: 'panen tray penuh', action: { type: 'collectEggs' }, prep: (s) => { s.eggsInCage = 5; s.eggsInTray = s.eggTrayCapacity; } },
    { name: 'cull id palsu', action: { type: 'cull', payload: { quailIds: ['q999'] } } },
    { name: 'cull campur id valid+palsu', action: { type: 'cull', payload: { quailIds: ['q1', 'q999'] } } },
    { name: 'cull array kosong', action: { type: 'cull', payload: { quailIds: [] } } },
    { name: 'cull bukan string', action: { type: 'cull', payload: { quailIds: [1] } } },
    { name: 'feed grams negatif', action: { type: 'feed', payload: { grams: -5 } } },
    { name: 'feed grams string', action: { type: 'feed', payload: { grams: '100' } } },
    { name: 'buyFeed kg NaN', action: { type: 'buyFeed', payload: { kg: Number.NaN } } },
    { name: 'buyQuail count pecahan', action: { type: 'buyQuail', payload: { count: 1.5 } } },
    { name: 'aksi tak dikenal', action: { type: 'tidur' as never } },
  ];

  for (const c of cases) {
    const s = newGame(21);
    c.prep?.(s);
    const before = JSON.stringify(s);
    const quailsRef = s.quails;
    assert.throws(() => applyAction(s, c.action), (err) => is400(err), `${c.name} harus 400`);
    assert.equal(JSON.stringify(s), before, `${c.name}: state berubah`);
    assert.equal(s.quails, quailsRef, `${c.name}: reference quails berubah`);
  }
});

test('cull dengan id dobel dihitung sekali', () => {
  const s = newGame(22);
  applyAction(s, { type: 'cull', payload: { quailIds: ['q1', 'q1'] } });
  assert.equal(s.quails.length, 19);
  assert.match(s.log[s.log.length - 1]!.text, /^1 puyuh di-cull/);
});

// --- kapasitas -----------------------------------------------------------

test('isi tempat pakan sampai penuh di level 3 dalam satu aksi', () => {
  const s = newGame(23);
  for (let i = 0; i < 3; i++) applyAction(s, { type: 'upgrade', payload: { target: 'feeder' } });
  s.feedGram = 100_000;
  s.feederGram = 0;
  assert.equal(s.feederCapacityGram, 25_000);
  applyAction(s, { type: 'feed', payload: { grams: 25_000 } });
  assert.equal(s.feederGram, 25_000);
  assert.throws(() => applyAction(s, { type: 'feed', payload: { grams: 25_000 } }), is400);
});

test('telur di kandang tidak pernah melebihi 50 dan tray tidak pernah overflow', () => {
  const s = newGame(24);
  s.quails = layers(s);
  s.feederGram = s.feederCapacityGram;
  s.drinkerMl = s.drinkerCapacityMl;
  for (let i = 0; i < 30; i++) {
    tick(s, 10);
    s.manureKg = 0;
    s.feederGram = s.feederCapacityGram;
    s.drinkerMl = s.drinkerCapacityMl; // kandang ideal, telur dibiarkan menumpuk
    assert.ok(s.eggsInCage <= P.CAGE_EGG_CAP, `eggsInCage ${s.eggsInCage}`);
  }
  assert.equal(s.eggsInCage, P.CAGE_EGG_CAP);
  applyAction(s, { type: 'collectEggs' });
  assert.equal(s.eggsInTray, s.eggTrayCapacity);
});

// --- waktu & determinisme ------------------------------------------------

test('tick pecahan: totalMinutes akurat, pergantian hari tepat di boundary', () => {
  const s = newGame(30);
  const sizes = [0.1, 0.3, 0.7, 1, 2.5, 10, 0.05, 3.3];
  let expected = 0;
  for (let i = 0; i < 400; i++) {
    const sec = sizes[i % sizes.length]!;
    tick(s, sec);
    expected += sec * P.GAME_MINUTES_PER_REAL_SECOND;
  }
  assert.ok(Math.abs(s.clock.totalMinutes - expected) < 1e-6, `totalMinutes ${s.clock.totalMinutes} vs ${expected}`);
  assert.equal(s.clock.day, Math.floor(expected / P.DAY_MINUTES) + 1);
  const rest = s.clock.totalMinutes - (s.clock.day - 1) * P.DAY_MINUTES;
  assert.equal(s.clock.hour, Math.floor(rest / 60) % 24);
  assert.equal(s.clock.minute, Math.floor(rest % 60));
});

test('hari berganti tepat di 1440 menit, bukan sebelumnya', () => {
  const s = newGame(31);
  tick(s, 1439.9 / P.GAME_MINUTES_PER_REAL_SECOND);
  assert.equal(s.clock.day, 1);
  assert.equal(s.clock.hour, 23);
  assert.equal(s.clock.minute, 59);
  tick(s, 0.1 / P.GAME_MINUTES_PER_REAL_SECOND);
  assert.equal(s.clock.day, 2);
  assert.equal(s.clock.hour, 0);
  assert.equal(s.clock.minute, 0);
});

test('deterministik penuh: seed + urutan aksi/tick sama → state identik', () => {
  const run = (): GameState => {
    const s = newGame(777);
    s.quails = layers(s); // layer sejak awal supaya panen/jual telur ikut teruji
    for (let day = 0; day < 20; day++) {
      for (let i = 0; i < 3; i++) {
        tick(s, 10);
        const feedSpace = s.feederCapacityGram - s.feederGram;
        if (feedSpace > 1) tryAct(s, { type: 'feed', payload: { grams: Math.min(500, Math.floor(feedSpace)) } });
        const waterSpace = s.drinkerCapacityMl - s.drinkerMl;
        if (waterSpace > 1) tryAct(s, { type: 'water', payload: { ml: Math.min(800, Math.floor(waterSpace)) } });
      }
      tryAct(s, { type: 'clean' });
      tryAct(s, { type: 'collectEggs' });
      if (s.eggsInTray > 0) tryAct(s, { type: 'sellEggs', payload: { count: Math.min(5, s.eggsInTray) } });
      if (s.feedGram < 8000) tryAct(s, { type: 'buyFeed', payload: { kg: 5 } });
      if (s.waterMl < 5000) tryAct(s, { type: 'buyWater', payload: { liters: 10 } });
    }
    return s;
  };
  const a = run();
  const b = run();
  const { id: idA, ...restA } = a;
  const { id: idB, ...restB } = b;
  void idA;
  void idB;
  assert.deepEqual(restA, restB);
});

// --- persistensi ---------------------------------------------------------

test('setelah restart, lanjutan game identik dengan tanpa restart', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'quail-restart-'));
  const store = new GameStore(dir);
  const s = store.create(4242);
  for (let i = 0; i < 30; i++) tick(s, 10); // 10 hari
  applyAction(s, { type: 'clean' });
  store.save(s.id);

  // Isi tempat pakan sebanyak ruang yang tersisa: aksi yang sama harus
  // memberi hasil sama, tanpa 400 "tempat pakan sudah penuh".
  const feedTopUp = (st: GameState): void => {
    const space = st.feederCapacityGram - st.feederGram;
    if (space > 1) applyAction(st, { type: 'feed', payload: { grams: Math.floor(space) } });
  };

  // A: lanjut di objek yang sama
  const a = s;
  for (let i = 0; i < 30; i++) {
    tick(a, 10);
    feedTopUp(a);
  }

  // B: load dari disk lalu lanjut dengan urutan sama
  const store2 = new GameStore(dir);
  const b = store2.get(s.id);
  for (let i = 0; i < 30; i++) {
    tick(b, 10);
    feedTopUp(b);
  }

  assert.deepEqual(b, a);
  assert.equal(b.nextQuailSeq, a.nextQuailSeq);
  // Tidak ada file .tmp tersisa & JSON valid
  const files = readdirSync(dir);
  assert.ok(files.every((f) => f.endsWith('.json')), `file tak terduga: ${files.join(',')}`);
  assert.doesNotThrow(() => JSON.parse(readFileSync(path.join(dir, `${s.id}.json`), 'utf8')));
});

test('save v1.1 tanpa nextQuailSeq tetap bisa dimuat store', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'quail-legacy-'));
  const s = newGame(9);
  writeFileSync(path.join(dir, `${s.id}.json`), JSON.stringify(withoutSeq(s)));
  const loaded = new GameStore(dir).get(s.id);
  assert.equal(loaded.nextQuailSeq, 21);
  assert.equal(loaded.cageCapacity, 36);
});

test('save pra-v1.1 dengan puyuh mati (alive:false) tidak dihidupkan lagi', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'quail-legacy-dead-'));
  const legacy = newGame(51);
  // Format lama: puyuh mati tetap ada di array dengan alive:false.
  legacy.quails = legacy.quails.map((q, i) => ({ ...q, ageDays: 60, tier: 2, alive: i >= 6 }));
  writeFileSync(path.join(dir, `${legacy.id}.json`), JSON.stringify(withoutSeq(legacy)));

  const loaded = new GameStore(dir).get(legacy.id);
  assert.equal(loaded.quails.length, 14, 'puyuh mati harus dibuang saat dimuat');
  assert.ok(loaded.quails.every((q) => q.alive === true), 'array hanya berisi puyuh hidup');
  assert.equal(loaded.densityPerM2, 19.4, 'kepadatan dari puyuh hidup (14 / 0,72 m²)');

  // 3 hari pakan/air penuh: hanya 14 ekor yang makan & bertelur. Kalau 6
  // "hantu" ikut hidup, produksi 20 ekor menembus cap 50 dan > 42.
  loaded.feederGram = loaded.feederCapacityGram;
  loaded.drinkerMl = loaded.drinkerCapacityMl;
  for (let i = 0; i < 9; i++) {
    tick(loaded, 10);
    loaded.feederGram = loaded.feederCapacityGram;
    loaded.drinkerMl = loaded.drinkerCapacityMl;
    loaded.manureKg = 0;
  }
  assert.equal(loaded.quails.length, 14, 'tidak ada puyuh mati yang hidup lagi');
  assert.ok(loaded.stats.eggsTotal > 0, 'puyuh hidup tetap bertelur');
  assert.ok(loaded.stats.eggsTotal <= 42, `produksi harus dari 14 ekor, dapat ${loaded.stats.eggsTotal} telur`);
});

// --- ekonomi -------------------------------------------------------------

test('ekonomi 30 hari pemain rajin: tidak negatif, telur terjual, kandang hidup', () => {
  const s = newGame(4242);
  playDiligently(s, 90); // 30 hari
  assert.ok(s.clock.day >= 31);
  assert.ok(s.quails.length >= 19, `puyuh hidup ${s.quails.length}`);
  assert.ok(s.money >= 0, `uang ${s.money}`);
  assert.ok(s.stats.eggsTotal > 0 && s.eggsInCage + s.eggsInTray >= 0);
  assert.ok(s.stats.revenueToday >= 0);
  // pemain bisa beli pakan, air, dan DOQ kapan pun butuh
  applyAction(s, { type: 'buyFeed', payload: { kg: 5 } });
  applyAction(s, { type: 'buyWater', payload: { liters: 5 } });
  applyAction(s, { type: 'upgrade', payload: { target: 'eggTray' } });
  assert.ok(s.eggsInTray <= s.eggTrayCapacity);
});

test('bangkrut tidak meng-crash: semua aksi mustahil tetap 400', () => {
  const s = newGame(4243);
  s.money = 0;
  s.quails = [];
  s.feedGram = 0;
  s.feederGram = 0;
  s.waterMl = 0;
  s.drinkerMl = 0;
  s.eggsInCage = 0;
  s.eggsInTray = 0;
  s.manureKg = 0;
  const before = JSON.stringify(s);
  for (const action of [
    { type: 'buyQuail', payload: { count: 20 } },
    { type: 'buyFeed', payload: { kg: 20 } },
    { type: 'buyWater', payload: { liters: 20 } },
    { type: 'feed', payload: { grams: 100 } },
    { type: 'water', payload: { ml: 100 } },
    { type: 'sellEggs', payload: { count: 1 } },
    { type: 'collectEggs' },
    { type: 'clean' },
  ] as Action[]) {
    assert.throws(() => applyAction(s, action), is400, JSON.stringify(action));
  }
  assert.equal(JSON.stringify(s), before);
  // waktu tetap jalan walau kandang kosong, tidak hang
  for (let i = 0; i < 3; i++) tick(s, 10);
  assert.equal(s.clock.day, 2);
});

test('uang tidak pernah negatif sepanjang permainan acak terarah (4 seed)', () => {
  for (const seed of [1, 7, 99, 4242]) {
    const s = newGame(seed);
    playDiligently(s, 60);
    const actions: Action[] = [
      { type: 'buyFeed', payload: { kg: 50 } },
      { type: 'upgrade', payload: { target: 'cage' } },
      { type: 'buyQuail', payload: { count: 10 } },
      { type: 'buyWater', payload: { liters: 50 } },
    ];
    for (const a of actions) {
      try {
        applyAction(s, a);
      } catch (err) {
        assert.ok(is400(err), `hanya 400 yang boleh: ${(err as Error).message}`);
      }
      assert.ok(s.money >= 0, `seed ${seed}: uang ${s.money}`);
    }
  }
});

// --- bentuk state sesuai kontrak ----------------------------------------

test('state memuat semua field kontrak v1.2', () => {
  const s = newGame(123);
  const keys = Object.keys(s).sort();
  assert.deepEqual(keys, [
    'cageCapacity',
    'clock',
    'densityPerM2',
    'drinkerCapacityMl',
    'drinkerMl',
    'eggTrayCapacity',
    'eggsInCage',
    'eggsInTray',
    'feedGram',
    'feederCapacityGram',
    'feederGram',
    'id',
    'log',
    'manureKg',
    'market',
    'money',
    'nextQuailSeq',
    'quails',
    'seed',
    'stats',
    'upgrades',
    'waterMl',
    'weather',
  ]);
  assert.deepEqual(Object.keys(s.clock).sort(), ['day', 'hour', 'minute', 'paused', 'totalMinutes']);
  assert.deepEqual(Object.keys(s.quails[0]!).sort(), ['ageDays', 'alive', 'eggProgress', 'health', 'hunger', 'id', 'thirst', 'tier']);
  assert.deepEqual(Object.keys(s.stats).sort(), ['deaths', 'eggsToday', 'eggsTotal', 'feedUsedTodayGram', 'revenueToday']);
  assert.deepEqual(Object.keys(s.market).sort(), ['doqPrice', 'eggPricePerKg', 'feedPricePerKg', 'trend']);
  assert.ok(s.quails.every((q) => q.alive === true));
});

// --- determinisme & biologi ---------------------------------------------

test('tick dipecah tidak mengubah hasil: 10 s ≡ 5+5 s ≡ 2+8 s', () => {
  for (const seed of [1, 42, 4242]) {
    const a = newGame(seed);
    const b = newGame(seed);
    const c = newGame(seed);
    for (let i = 0; i < 20; i++) {
      tick(a, 10);
      tick(b, 5);
      tick(b, 5);
      tick(c, 2);
      tick(c, 8);
    }
    const strip = (s: GameState): unknown => {
      const { id: _id, ...rest } = s;
      return JSON.parse(JSON.stringify(rest));
    };
    assert.deepEqual(strip(b), strip(a), `seed ${seed}: 5+5 berbeda dari 10`);
    assert.deepEqual(strip(c), strip(a), `seed ${seed}: 2+8 berbeda dari 10`);
  }
});

test('kotoran sebanding pakan yang dimakan: puyuh kelaparan tidak menghasilkan kotoran', () => {
  const s = newGame(41);
  s.feederGram = 0;
  s.drinkerMl = 0;
  for (let i = 0; i < 3; i++) tick(s, 10);
  assert.equal(s.manureKg, 0, `tanpa pakan tidak boleh ada kotoran, dapat ${s.manureKg}`);

  s.feederGram = s.feederCapacityGram;
  for (let i = 0; i < 3; i++) tick(s, 10);
  assert.ok(s.manureKg > 0, 'setelah diberi pakan kotoran harus muncul');
});

test('kotoran menumpuk (amonia) menurunkan kesehatan walau pakan penuh', () => {
  const s = newGame(42);
  s.quails = layers(s);
  s.feederGram = s.feederCapacityGram;
  s.drinkerMl = s.drinkerCapacityMl;
  s.manureKg = 0;
  // 3 hari tanpa membersihkan nampan, pakan & air selalu penuh
  for (let i = 0; i < 9; i++) {
    tick(s, 10);
    s.feederGram = s.feederCapacityGram;
    s.drinkerMl = s.drinkerCapacityMl;
  }
  const avgHealth = s.quails.reduce((sum, q) => sum + q.health, 0) / s.quails.length;
  assert.ok(s.manureKg > 0.5, `kotoran harus menumpuk, dapat ${s.manureKg} kg`);
  assert.ok(avgHealth < 1, `amonia harus menurunkan kesehatan, dapat ${avgHealth}`);
  // dibersihkan → kesehatan pulih lagi
  applyAction(s, { type: 'clean' });
  assert.equal(s.manureKg, 0);
});
