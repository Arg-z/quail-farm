import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { newGame, normalizeState, syncClock } from '../src/game/state.js';
import { tick } from '../src/game/sim.js';
import { GameStore } from '../src/game/store.js';
import * as P from '../src/game/params.js';

/**
 * Regresi: `clock.totalMinutes` adalah sumber kebenaran waktu (kontrak v1.2),
 * tapi save bisa membawa `day`/`hour`/`minute` basi atau `paused: true`.
 * Sebelum perbaikan, GET setelah load menampilkan hari/jam yang salah dan
 * `paused: true` padahal kontrak menjamin `paused` selalu false.
 */
test('load save dengan clock basi: day/hour/minute dihitung ulang dari totalMinutes', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'quail-clock-'));
  const state = newGame(777);
  // Save "rusak": totalMinutes = hari 4 jam 07:30, tapi field turunannya
  // masih nilai awal (hari 1 jam 00:00) dan paused true.
  state.clock.totalMinutes = 3 * P.DAY_MINUTES + 7 * 60 + 30;
  state.clock.day = 1;
  state.clock.hour = 0;
  state.clock.minute = 0;
  state.clock.paused = true;
  writeFileSync(path.join(dir, `${state.id}.json`), JSON.stringify(state));

  const loaded = new GameStore(dir).get(state.id);
  assert.equal(loaded.clock.totalMinutes, 3 * P.DAY_MINUTES + 450, 'totalMinutes tidak diubah');
  assert.equal(loaded.clock.day, 4);
  assert.equal(loaded.clock.hour, 7);
  assert.equal(loaded.clock.minute, 30);
  assert.equal(loaded.clock.paused, false, 'paused selalu false di server');

  // Tick lanjut dari jam yang benar: masih hari 4, tidak "lompat" ke hari 1.
  tick(loaded, 1); // 48 menit game
  assert.equal(loaded.clock.day, 4);
  assert.equal(loaded.clock.hour, 8);
  assert.equal(loaded.clock.minute, 18);
});

test('clock totalMinutes negatif / bukan angka dinormalkan ke 0, bukan NaN', () => {
  const s = newGame(778);
  s.clock.totalMinutes = Number.NaN;
  normalizeState(s);
  assert.equal(s.clock.totalMinutes, 0);
  assert.equal(s.clock.day, 1);
  assert.equal(s.clock.hour, 0);

  s.clock.totalMinutes = -60;
  normalizeState(s);
  assert.equal(s.clock.totalMinutes, 0);
  assert.equal(s.clock.day, 1);
});

test('syncClock: batas hari tepat di 1440 menit dan jam 24 tidak pernah tampil', () => {
  const s = newGame(779);
  for (const [minutes, day, hour, minute] of [
    [0, 1, 0, 0],
    [59, 1, 0, 59],
    [60, 1, 1, 0],
    [1439, 1, 23, 59],
    [1440, 2, 0, 0],
    [2879, 2, 23, 59],
    [2880, 3, 0, 0],
  ] as const) {
    s.clock.totalMinutes = minutes;
    syncClock(s);
    assert.deepEqual(
      { day: s.clock.day, hour: s.clock.hour, minute: s.clock.minute },
      { day, hour, minute },
      `totalMinutes ${minutes}`,
    );
  }
});
