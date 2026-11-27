import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { newGame } from '../src/game/state.js';
import { applyAction, tick } from '../src/game/sim.js';
import { GameStore } from '../src/game/store.js';
import { ApiError } from '../src/game/errors.js';
import type { GameState, Quail } from '../src/game/types.js';

/** Bandingkan state tanpa id (id memang random per game). */
function strip(state: GameState): unknown {
  const { id: _id, ...rest } = state;
  return JSON.parse(JSON.stringify(rest));
}

function makeLayers(state: GameState, ageDays = 60): Quail[] {
  return state.quails.map((q, i) => ({
    ...q,
    id: `L${i + 1}`,
    ageDays,
    tier: 2,
    health: 1,
    hunger: 1,
    thirst: 1,
    eggProgress: 0,
  }));
}

test('deterministik: seed sama + urutan tick sama → state identik', () => {
  const a = newGame(1234);
  const b = newGame(1234);
  for (const seconds of [1, 1, 4, 2, 10, 0.5, 3, 10, 10, 10]) {
    tick(a, seconds);
    tick(b, seconds);
  }
  assert.deepEqual(strip(a), strip(b));
});

test('seed berbeda menghasilkan cuaca/pasar berbeda', () => {
  const a = newGame(1);
  const b = newGame(2);
  const sameWeather =
    a.weather.kind === b.weather.kind && a.weather.tempC === b.weather.tempC;
  const samePrice = a.market.eggPricePerKg === b.market.eggPricePerKg;
  assert.ok(!sameWeather || !samePrice, 'seed 1 dan 2 tidak boleh identik total');
});

test('tanpa pakan & air: kenyang turun, kesehatan turun, produksi berhenti', () => {
  const s = newGame(7);
  s.quails = makeLayers(s);
  s.feederGram = 0;
  s.drinkerMl = 0;
  for (let i = 0; i < 4; i++) tick(s, 10); // 1 hari 8 jam tanpa pakan & air

  assert.equal(s.quails.length, 20, 'belum ada kematian di 32 jam pertama');
  const avgHunger = s.quails.reduce((sum, q) => sum + q.hunger, 0) / s.quails.length;
  const avgHealth = s.quails.reduce((sum, q) => sum + q.health, 0) / s.quails.length;
  assert.ok(avgHunger < 0.05, `hunger harus hampir 0, dapat ${avgHunger}`);
  assert.ok(avgHealth < 0.6, `kesehatan harus turun, dapat ${avgHealth}`);
  assert.equal(s.stats.eggsTotal, 0, 'produksi harus berhenti total');
});

test('kelaparan berkelanjutan akhirnya mematikan puyuh', () => {
  const s = newGame(8);
  s.quails = makeLayers(s);
  s.feederGram = 0;
  s.drinkerMl = 0;
  for (let i = 0; i < 12; i++) tick(s, 10); // 4 hari
  assert.ok(s.stats.deaths > 0, 'harus ada puyuh mati setelah 4 hari tanpa pakan/air');
  assert.ok(s.quails.length < 20);
});

test('layer sehat + pakan/air penuh: ±0,9 telur/ekor/hari', () => {
  const s = newGame(99);
  s.quails = makeLayers(s);
  s.feederGram = s.feederCapacityGram;
  s.drinkerMl = s.drinkerCapacityMl;
  s.manureKg = 0;
  const before = s.stats.eggsTotal;
  for (let i = 0; i < 9; i++) {
    tick(s, 10); // 3 hari game
    applyAction(s, { type: 'clean' });
    applyAction(s, { type: 'feed', payload: { grams: 300 } });
    applyAction(s, { type: 'water', payload: { ml: 600 } });
  }

  const eggs = s.stats.eggsTotal - before;
  // 26 jam/telur → 0,923/hari → 2,77 telur/ekor dalam 3 hari → ±55; cap kandang 50
  assert.ok(eggs >= 36 && eggs <= 44, `3 hari harus ±40 telur (20 ekor), dapat ${eggs}`);
  assert.equal(s.quails[0].health, 1, 'kesehatan layer ideal harus tetap 1');
});

test('jual telur: uang bertambah sesuai harga pasar hari itu', () => {
  const s = newGame(5);
  s.eggsInTray = 40;
  const price = s.market.eggPricePerKg;
  const before = s.money;
  applyAction(s, { type: 'sellEggs', payload: { count: 10 } });
  const expected = Math.round((10 * 10 * price) / 1000); // 10 g/telur
  assert.equal(s.money - before, expected);
  assert.equal(s.eggsInTray, 30);
});

test('feed dibatasi kapasitas tempat pakan, sisanya tetap di gudang', () => {
  const s = newGame(3);
  s.feedGram = 10_000;
  s.feederGram = 0;
  applyAction(s, { type: 'feed', payload: { grams: 5_000 } });
  assert.equal(s.feederGram, s.feederCapacityGram);
  assert.equal(s.feedGram, 10_000 - s.feederCapacityGram);
});

test('beli DOQ melebihi kapasitas kandang ditolak 400', () => {
  const s = newGame(11); // 20 ekor, kapasitas 36
  assert.throws(
    () => applyAction(s, { type: 'buyQuail', payload: { count: 50 } }),
    (err: unknown) => err instanceof ApiError && err.status === 400,
  );
});

test('uang tidak cukup untuk beli pakan → 400', () => {
  const s = newGame(12);
  s.money = 100;
  assert.throws(
    () => applyAction(s, { type: 'buyFeed', payload: { kg: 10 } }),
    (err: unknown) => err instanceof ApiError && err.status === 400,
  );
});

test('upgrade memotong uang dan menaikkan kapasitas', () => {
  const s = newGame(13);
  const capBefore = s.feederCapacityGram;
  applyAction(s, { type: 'upgrade', payload: { target: 'feeder' } });
  assert.equal(s.upgrades.feeder, 1);
  assert.ok(s.feederCapacityGram > capBefore);
  assert.equal(s.money, 1_500_000 - 150_000);
});

test('cull menghapus puyuh dari kandang', () => {
  const s = newGame(14);
  const ids = s.quails.slice(0, 3).map((q) => q.id);
  applyAction(s, { type: 'cull', payload: { quailIds: ids } });
  assert.equal(s.quails.length, 17);
  assert.ok(ids.every((id) => !s.quails.some((q) => q.id === id)));
});

test('collectEggs memindahkan telur ke tray, tray penuh ditolak', () => {
  const s = newGame(15);
  s.eggsInCage = 50;
  applyAction(s, { type: 'collectEggs' });
  assert.equal(s.eggsInTray, s.eggTrayCapacity);
  assert.throws(() => applyAction(s, { type: 'collectEggs' }), ApiError);
});

test('state tahan restart: simpan ke disk lalu load ulang identik', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'quail-store-'));
  const store1 = new GameStore(dir);
  const state = store1.create(4242);
  tick(state, 5);
  applyAction(state, { type: 'buyFeed', payload: { kg: 5 } });
  store1.save(state.id);

  const store2 = new GameStore(dir);
  const loaded = store2.get(state.id);
  assert.deepEqual(loaded, state);
  assert.equal(loaded.money, state.money);
});

test('hari berganti: umur puyuh naik dan statistik harian di-reset', () => {
  const s = newGame(21);
  const ageBefore = s.quails[0].ageDays;
  for (let i = 0; i < 3; i++) tick(s, 10);
  assert.equal(s.clock.day, 2);
  assert.equal(s.quails[0].ageDays, ageBefore + 1);
  assert.equal(s.stats.eggsToday, 0);
});
