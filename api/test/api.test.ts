import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/app.js';
import { GameStore } from '../src/game/store.js';

async function startServer(): Promise<{ base: string; dir: string; close: () => void }> {
  const dir = mkdtempSync(path.join(tmpdir(), 'quail-api-'));
  const app = createApp(new GameStore(dir));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  return { base: `http://127.0.0.1:${port}`, dir, close: () => server.close() };
}

async function post(base: string, url: string, body: unknown) {
  const res = await fetch(base + url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

test('API end-to-end', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  await t.test('GET /api/health', async () => {
    const res = await fetch(srv.base + '/api/health');
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, version: '0.1.0' });
  });

  let gameId = '';

  await t.test('POST /api/games membuat game + state lengkap', async () => {
    const { status, body } = await post(srv.base, '/api/games', { seed: 777 });
    assert.equal(status, 201);
    gameId = body.state.id;
    assert.match(gameId, /^[a-f0-9]{12}$/);
    assert.equal(body.state.seed, 777);
    assert.equal(body.state.quails.length, 20);
    assert.equal(body.state.clock.day, 1);
    assert.equal(typeof body.state.market.eggPricePerKg, 'number');
    assert.equal(body.state.cageCapacity, 36);
  });

  await t.test('GET /api/games/:id mengembalikan state yang sama', async () => {
    const res = await fetch(`${srv.base}/api/games/${gameId}`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.state.id, gameId);
  });

  await t.test('tick memajukan jam game', async () => {
    const { status, body } = await post(srv.base, `/api/games/${gameId}/tick`, { seconds: 2 });
    assert.equal(status, 200);
    // 2 detik nyata × 48 menit/detik = 96 menit game
    assert.equal(body.state.clock.totalMinutes, 96);
    assert.equal(body.state.clock.hour, 1);
    assert.equal(body.state.clock.minute, 36);
  });

  await t.test('tick menolak seconds > 10', async () => {
    const { status, body } = await post(srv.base, `/api/games/${gameId}/tick`, { seconds: 11 });
    assert.equal(status, 400);
    assert.match(body.error, /maksimal/);
  });

  await t.test('aksi feed memindahkan pakan gudang → feeder', async () => {
    const before = ((await (await fetch(`${srv.base}/api/games/${gameId}`)).json()) as any).state;
    const { status, body } = await post(srv.base, `/api/games/${gameId}/actions`, {
      type: 'feed',
      payload: { grams: 500 },
    });
    assert.equal(status, 200);
    assert.ok(Array.isArray(body.events));
    assert.equal(body.state.feederGram, Math.round((before.feederGram + 500) * 1000) / 1000);
    assert.equal(body.state.feedGram, before.feedGram - 500);
  });

  await t.test('aksi tidak dikenal → 400', async () => {
    const { status, body } = await post(srv.base, `/api/games/${gameId}/actions`, { type: 'tidur' });
    assert.equal(status, 400);
    assert.match(body.error, /type aksi/);
  });

  await t.test('payload salah tipe → 400', async () => {
    const { status } = await post(srv.base, `/api/games/${gameId}/actions`, {
      type: 'sellEggs',
      payload: { count: 'semua' },
    });
    assert.equal(status, 400);
  });

  await t.test('game tidak dikenal → 404', async () => {
    const res = await fetch(`${srv.base}/api/games/deadbeef0000`);
    assert.equal(res.status, 404);
    const body = (await res.json()) as any;
    assert.match(body.error, /tidak ditemukan/);
  });

  await t.test('JSON rusak → 400', async () => {
    const res = await fetch(`${srv.base}/api/games`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{nope',
    });
    assert.equal(res.status, 400);
  });

  await t.test('state tersimpan ke disk (tahan restart)', async () => {
    const live = ((await (await fetch(`${srv.base}/api/games/${gameId}`)).json()) as any).state;
    const store2 = new GameStore(srv.dir);
    const state = store2.get(gameId);
    assert.equal(state.id, gameId);
    assert.deepEqual(state, live);
  });
});
