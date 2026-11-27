import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { newGame } from '../src/game/state.js';
import { applyAction, tick } from '../src/game/sim.js';
import { GameStore } from '../src/game/store.js';
import * as P from '../src/game/params.js';
import type { GameState } from '../src/game/types.js';

/**
 * Regresi: save yang tidak sepenuhnya valid (level upgrade di luar 0..3,
 * `stats`/`log` hilang) harus dinormalisasi saat dimuat, bukan membuat
 * kapasitas `undefined` → NaN yang menyebar ke seluruh state lewat JSON.
 */

function saveRaw(state: GameState, mutate: (raw: Record<string, unknown>) => void): GameStore {
  const dir = mkdtempSync(path.join(tmpdir(), 'quail-save-norm-'));
  const raw = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
  mutate(raw);
  writeFileSync(path.join(dir, `${state.id}.json`), JSON.stringify(raw));
  return new GameStore(dir);
}

test('save dengan level upgrade di luar 0..3 diklem, kapasitas tetap angka valid', () => {
  const base = newGame(91);
  const store = saveRaw(base, (raw) => {
    raw['upgrades'] = { cage: 4, feeder: 9, drinker: -3, eggTray: 2.5 };
  });
  const s = store.get(base.id);

  assert.deepEqual(s.upgrades, { cage: 3, feeder: 3, drinker: 0, eggTray: 0 });
  assert.equal(s.feederCapacityGram, P.FEEDER_CAPACITY_G[3]);
  assert.equal(s.drinkerCapacityMl, P.DRINKER_CAPACITY_ML[0]);
  assert.equal(s.eggTrayCapacity, P.EGG_TRAY_CAPACITY[0]);
  assert.equal(s.cageCapacity, 144);
  const numericKeys = [
    'feederCapacityGram',
    'drinkerCapacityMl',
    'eggTrayCapacity',
    'cageCapacity',
    'densityPerM2',
  ] as const;
  for (const key of numericKeys) {
    assert.ok(Number.isFinite(s[key]), `${key} harus angka, dapat ${String(s[key])}`);
  }

  // Aksi nyata setelah load tidak menghasilkan NaN dan tersimpan bersih.
  applyAction(s, { type: 'feed', payload: { grams: 500 } });
  assert.ok(Number.isFinite(s.feederGram));
  assert.ok(Number.isFinite(s.feedGram));
  tick(s, 10);
  const roundtrip = JSON.parse(JSON.stringify(s)) as GameState;
  assert.deepEqual(roundtrip, s, 'state bisa di-serialize tanpa kehilangan angka');
  assert.ok(!JSON.stringify(s).includes(':null'), 'tidak boleh ada field angka yang jadi null');
});

test('save tanpa stats & log: dimuat dengan angka 0 dan tick/aksi tidak crash', () => {
  const base = newGame(92);
  const store = saveRaw(base, (raw) => {
    delete raw['stats'];
    delete raw['log'];
  });
  const s = store.get(base.id);

  assert.deepEqual(s.stats, {
    eggsToday: 0,
    eggsTotal: 0,
    deaths: 0,
    feedUsedTodayGram: 0,
    revenueToday: 0,
  });
  assert.deepEqual(s.log, []);

  applyAction(s, { type: 'feed', payload: { grams: 200 } });
  tick(s, 10);
  assert.equal(s.log.length, 1, 'log baru dibuat setelah tick');
  assert.equal(s.stats.feedUsedTodayGram > 0, true);
  for (const v of Object.values(s.stats)) assert.ok(Number.isFinite(v));
});
