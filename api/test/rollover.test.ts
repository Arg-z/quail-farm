import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, rollMarket, rollWeather, syncClock } from '../src/game/state.js';
import { applyAction, tick } from '../src/game/sim.js';
import * as P from '../src/game/params.js';
import type { GameState } from '../src/game/types.js';

/** Pemain rajin dengan pola tick pecahan seperti dt browser nyata. */
function play(s: GameState, secondsList: number[], days: number): void {
  for (let d = 0; d < days; d++) {
    for (const sec of secondsList) {
      tick(s, sec);
      const fs = s.feederCapacityGram - s.feederGram;
      if (fs > 1) {
        try { applyAction(s, { type: 'feed', payload: { grams: Math.floor(fs) } }); } catch { /* penuh */ }
      }
      const ws = s.drinkerCapacityMl - s.drinkerMl;
      if (ws > 1) {
        try { applyAction(s, { type: 'water', payload: { ml: Math.floor(ws) } }); } catch { /* penuh */ }
      }
    }
    try { applyAction(s, { type: 'clean' }); } catch { /* bersih */ }
    try { applyAction(s, { type: 'collectEggs' }); } catch { /* kosong */ }
    if (s.eggsInTray > 0) applyAction(s, { type: 'sellEggs', payload: { count: s.eggsInTray } });
  }
}

const dayLogs = (s: GameState) => s.log.filter((l) => /^Hari /.test(l.text));

test('dt pecahan tidak memicu rollover hari dobel', () => {
  // Sebelum perbaikan: 0,1+1,3+8,6 menit nyata menghasilkan totalMinutes
  // 4e-12 di bawah boundary. Toleransi 1e-6 pada pengecekan boundary membuat
  // `startNewDay` jalan dua kali per hari: umur 23 pada clock hari 8, cuaca &
  // pasar hari 7/8 dua kali di log.
  const s = newGame(1);
  play(s, [0.1, 1.3, 8.6, 10, 10], 8);

  assert.equal(s.clock.day, 9, `clock hari ${s.clock.day}`);
  assert.ok(Math.abs(s.clock.totalMinutes - 8 * P.DAY_MINUTES) < 1e-6,
    `totalMinutes ${s.clock.totalMinutes}`);
  assert.equal(s.quails[0]!.ageDays, 22, 'umur harus 14 + 8 hari, bukan 23');
  assert.deepEqual(s.weather, rollWeather(1, 9));
  assert.deepEqual(s.market, rollMarket(1, 9));

  const logs = dayLogs(s);
  assert.equal(logs.length, 8, `log harian: ${logs.map((l) => l.text.slice(0, 6)).join(',')}`);
  assert.deepEqual(logs.map((l) => l.day), [2, 3, 4, 5, 6, 7, 8, 9]);
});

test('tick yang berakhir tepat di bawah tengah malam hanya sekali ganti hari', () => {
  const s = newGame(2);
  s.clock.totalMinutes = P.DAY_MINUTES - 1e-9;
  syncClock(s);

  tick(s, 0.001);
  assert.equal(s.clock.day, 2);
  assert.equal(s.quails[0]!.ageDays, 15);
  assert.equal(dayLogs(s).length, 1);

  // Tick lanjutan tidak boleh mengulang rollover hari yang sama.
  tick(s, 1);
  assert.equal(s.clock.day, 2);
  assert.equal(s.quails[0]!.ageDays, 15);
  assert.equal(dayLogs(s).length, 1);
  assert.ok(s.clock.totalMinutes > P.DAY_MINUTES, 'waktu harus tetap maju');
});

test('urutan tick pecahan berbeda tetap menghasilkan hari & umur sama', () => {
  const runs: GameState[] = [];
  for (const seq of [[10, 10, 10], [0.25, 9.75, 10, 10], [2, 8, 10, 10], [0.1, 1.3, 8.6, 10, 10]]) {
    const s = newGame(3);
    play(s, seq, 6);
    runs.push(s);
  }
  for (const s of runs.slice(1)) {
    assert.equal(s.clock.day, runs[0]!.clock.day);
    assert.ok(Math.abs(s.clock.totalMinutes - runs[0]!.clock.totalMinutes) < 1e-6);
    assert.equal(s.quails[0]!.ageDays, runs[0]!.quails[0]!.ageDays);
    assert.deepEqual(s.weather, runs[0]!.weather);
    assert.deepEqual(s.market, runs[0]!.market);
    assert.equal(s.stats.deaths, runs[0]!.stats.deaths);
    assert.equal(s.stats.eggsTotal, runs[0]!.stats.eggsTotal);
  }
});
