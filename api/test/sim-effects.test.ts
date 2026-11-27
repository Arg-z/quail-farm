import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame } from '../src/game/state.js';
import { applyAction, tick } from '../src/game/sim.js';
import * as P from '../src/game/params.js';
import type { GameState, Quail } from '../src/game/types.js';

function layers(state: GameState, ageDays = 60): Quail[] {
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

/** Layer + pakan/air penuh, cuaca bisa diatur. */
function layerFarm(seed: number, tempC = 26): GameState {
  const s = newGame(seed);
  s.quails = layers(s);
  s.feederGram = s.feederCapacityGram;
  s.drinkerMl = s.drinkerCapacityMl;
  s.manureKg = 0;
  s.weather = { kind: tempC > 30 ? 'panas' : 'cerah', tempC, humidity: 60 };
  return s;
}

test('heat stress (>30 °C): pakan dimakan turun, air naik', () => {
  const cool = layerFarm(101, 26);
  const hot = layerFarm(101, 35);
  tick(cool, 10); // 8 jam game, tidak lewat tengah malam
  tick(hot, 10);

  const feedCool = cool.stats.feedUsedTodayGram;
  const feedHot = hot.stats.feedUsedTodayGram;
  const drinkCool = cool.drinkerCapacityMl - cool.drinkerMl;
  const drinkHot = hot.drinkerCapacityMl - hot.drinkerMl;

  assert.ok(feedHot < feedCool * 0.85, `pakan panas ${feedHot} vs cerah ${feedCool}`);
  assert.ok(feedHot >= feedCool * 0.55, `nafsu makan tidak boleh < 55%: ${feedHot}/${feedCool}`);
  assert.ok(drinkHot > drinkCool * 1.5, `air panas ${drinkHot} vs cerah ${drinkCool}`);
  assert.equal(hot.quails[0]!.health, 1, '8 jam heat stress belum menurunkan kesehatan');
});

test('kepadatan dekat batas (50 ekor/m²) menekan produksi telur', () => {
  // 36 ekor = 50 ekor/m² di kandang L0 (0,72 m²) → stres.
  const dense = layerFarm(202);
  applyAction(dense, { type: 'buyQuail', payload: { count: 16 } });
  dense.quails = layers(dense, 60);

  // 36 ekor yang sama di kandang L1 (1,44 m²) = 25 ekor/m² → tidak stres.
  const roomy = layerFarm(202);
  applyAction(roomy, { type: 'buyQuail', payload: { count: 16 } });
  roomy.quails = layers(roomy, 60);
  applyAction(roomy, { type: 'upgrade', payload: { target: 'cage' } });

  assert.equal(dense.densityPerM2, 50);
  assert.equal(roomy.densityPerM2, 25);

  // 1 hari game (3 tick @10 s): belum ada telur utuh (siklus 26 jam), jadi
  // yang dibandingkan adalah total `eggProgress` — laju bertelur.
  for (let i = 0; i < 3; i++) {
    for (const s of [dense, roomy]) {
      tick(s, 10);
      s.feederGram = s.feederCapacityGram;
      s.drinkerMl = s.drinkerCapacityMl;
      s.manureKg = 0;
    }
  }

  const progress = (s: GameState): number => s.quails.reduce((sum, q) => sum + q.eggProgress, 0);
  const denseProgress = progress(dense);
  const roomyProgress = progress(roomy);

  assert.ok(denseProgress > 0, 'kandang padat tetap bertelur (tidak 0)');
  assert.ok(
    denseProgress < roomyProgress * 0.9,
    `laju bertelur padat ${denseProgress.toFixed(2)} harus < 90% kandang lega ${roomyProgress.toFixed(2)}`,
  );
});

test('telur di kandang penuh: produksi berhenti, tidak ada telur hilang', () => {
  const s = layerFarm(303);
  s.eggsInCage = P.CAGE_EGG_CAP;
  const totalAtCap = s.stats.eggsTotal;

  for (let i = 0; i < 6; i++) {
    tick(s, 10);
    s.feederGram = s.feederCapacityGram;
    s.drinkerMl = s.drinkerCapacityMl;
    s.manureKg = 0;
    assert.ok(s.eggsInCage <= P.CAGE_EGG_CAP);
    assert.ok(s.quails.every((q) => q.eggProgress <= 1), 'eggProgress harus <= 1');
  }
  assert.equal(s.stats.eggsTotal, totalAtCap, 'tidak ada telur diproduksi saat kandang penuh');

  applyAction(s, { type: 'collectEggs' });
  assert.ok(s.eggsInCage < P.CAGE_EGG_CAP, 'panen membebaskan ruang');
  const before = s.stats.eggsTotal;
  for (let i = 0; i < 3; i++) {
    tick(s, 10);
    s.feederGram = s.feederCapacityGram;
    s.drinkerMl = s.drinkerCapacityMl;
    s.manureKg = 0;
  }
  assert.ok(s.stats.eggsTotal > before, 'produksi lanjut lagi setelah ruang dibebaskan');
  assert.ok(s.eggsInCage > 0);
});

test('kotoran sebanding pakan yang dimakan (puyuh kelaparan < kenyang)', () => {
  const fed = layerFarm(404);
  const starved = layerFarm(404);
  starved.feederGram = 0;
  starved.drinkerMl = 0;
  tick(fed, 10);
  tick(starved, 10);
  assert.ok(fed.manureKg > 0.1, `kotoran puyuh makan ${fed.manureKg}`);
  assert.ok(starved.manureKg < fed.manureKg * 0.1, `kotoran puyuh kelaparan ${starved.manureKg}`);
});

test('kotoran menumpuk: penalti bertahap, bukan wipe dalam 2–3 hari game', () => {
  const s = layerFarm(606);
  const keepFed = (): void => {
    s.feederGram = s.feederCapacityGram;
    s.drinkerMl = s.drinkerCapacityMl;
  };

  // 3 hari tanpa membersihkan: kesehatan boleh turun, tapi belum ada yang mati.
  for (let i = 0; i < 9; i++) {
    tick(s, 10);
    keepFed();
  }
  assert.equal(s.quails.length, 20, '3 hari tanpa bersih belum boleh mematikan puyuh');
  assert.ok(s.manureKg > 1, `kotoran menumpuk: ${s.manureKg} kg`);
  assert.ok(s.quails[0]!.health < 1, 'amonia mulai menurunkan kesehatan');
  assert.ok(
    s.log.some((l) => l.kind === 'warning' && /Kotoran menumpuk/.test(l.text)),
    'pemain harus diberi peringatan amonia',
  );

  // 10 hari tanpa membersihkan: kematian bertahap, bukan seluruh kandang.
  for (let i = 0; i < 21; i++) {
    tick(s, 10);
    keepFed();
  }
  assert.ok(s.stats.deaths > 0, '10 hari tanpa bersih harus ada korban');
  assert.ok(s.quails.length > 0, 'tidak boleh wipe total dalam 10 hari game');
});

test('puyuh yang mati karena stres kepadatan diberi alasan "stres"', () => {
  const s = layerFarm(505);
  applyAction(s, { type: 'buyQuail', payload: { count: 16 } });
  s.quails = layers(s, 60);
  for (const q of s.quails) q.health = 0.01; // di bawah ambang mati
  s.feederGram = s.feederCapacityGram;
  s.drinkerMl = s.drinkerCapacityMl;
  s.manureKg = 0;

  const reasons = new Set<string>();
  for (let i = 0; i < 6; i++) {
    for (const e of tick(s, 10)) {
      if (e.kind === 'death') reasons.add(e.reason);
    }
  }
  assert.ok(reasons.has('stres'), `alasan kematian: ${[...reasons].join(',')}`);
});
