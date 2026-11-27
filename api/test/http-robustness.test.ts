import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/app.js';
import { GameStore } from '../src/game/store.js';
import type { GameState } from '../src/game/types.js';

/**
 * Regresi ketahanan HTTP: payload rusak / aksi mustahil harus dijawab 400
 * (bukan 500, bukan sukses setengah jalan) dan tidak boleh mengubah state —
 * baik di memori maupun di file save.
 */

async function startServer() {
  const dir = mkdtempSync(path.join(tmpdir(), 'quail-fuzz-'));
  const app = createApp(new GameStore(dir));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  return { base: `http://127.0.0.1:${port}`, dir, close: () => server.close() };
}

type Srv = Awaited<ReturnType<typeof startServer>>;

async function post(srv: Srv, url: string, body: unknown) {
  const res = await fetch(srv.base + url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

async function getState(srv: Srv, id: string): Promise<GameState> {
  const res = await fetch(`${srv.base}/api/games/${id}`);
  assert.equal(res.status, 200);
  return ((await res.json()) as { state: GameState }).state;
}

test('POST /api/games: seed di luar 0..2^31-1 atau bukan integer → 400', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  for (const seed of [-1, 1.5, 2 ** 31, 2 ** 32, '7', null, true]) {
    const res = await post(srv, '/api/games', { seed });
    assert.equal(res.status, 400, `seed ${JSON.stringify(seed)} harus 400, dapat ${res.status}`);
    assert.equal(typeof res.body.error, 'string');
  }
  for (const seed of [0, 1, 2 ** 31 - 1]) {
    const res = await post(srv, '/api/games', { seed });
    assert.equal(res.status, 201, `seed ${seed} harus diterima`);
    assert.equal((res.body.state as GameState).seed, seed);
  }
});

test('payload rusak/aksi mustahil: 400, tanpa 500, state & file save tidak berubah', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const created = await post(srv, '/api/games', { seed: 4242 });
  assert.equal(created.status, 201);
  const id = (created.body.state as GameState).id;
  const before = await getState(srv, id);
  const diskBefore = readFileSync(path.join(srv.dir, `${id}.json`), 'utf8');

  const cases: unknown[] = [
    {}, // tanpa type
    { type: 123 }, // type bukan string
    { type: 'tidur' }, // type tidak dikenal
    { type: 'feed' }, // payload hilang → grams undefined
    { type: 'feed', payload: {} },
    { type: 'feed', payload: [] }, // payload array
    { type: 'feed', payload: null },
    { type: 'feed', payload: { grams: '400' } },
    { type: 'feed', payload: { grams: 0 } },
    { type: 'feed', payload: { grams: 25_001 } },
    { type: 'water', payload: { ml: 0 } },
    { type: 'water', payload: { ml: 25_001 } },
    { type: 'clean' }, // nampan sudah bersih
    { type: 'collectEggs' }, // belum ada telur
    { type: 'sellEggs', payload: { count: 1.5 } },
    { type: 'sellEggs', payload: { count: 1 } }, // tray kosong
    { type: 'buyFeed', payload: { kg: 0 } },
    { type: 'buyFeed', payload: { kg: 501 } },
    { type: 'buyFeed', payload: { kg: '10' } },
    { type: 'buyWater', payload: { liters: -1 } },
    { type: 'buyWater', payload: { liters: 501 } },
    { type: 'buyQuail', payload: { count: 0 } },
    { type: 'buyQuail', payload: { count: 17 } }, // kandang cuma muat 16 lagi
    { type: 'buyQuail', payload: { count: 201 } },
    { type: 'upgrade', payload: { target: 'atap' } },
    { type: 'upgrade', payload: { target: '__proto__' } },
    { type: 'cull', payload: { quailIds: [] } },
    { type: 'cull', payload: { quailIds: 'q1' } },
    { type: 'cull', payload: { quailIds: [1] } },
    { type: 'cull', payload: { quailIds: ['q1', 'q999'] } }, // satu id sah + satu tidak
    { type: 'cull', payload: { quailIds: ['q999'] } },
  ];

  for (const body of cases) {
    const res = await post(srv, `/api/games/${id}/actions`, body);
    assert.equal(res.status, 400, `${JSON.stringify(body)} harus 400, dapat ${res.status}`);
    assert.equal(typeof res.body.error, 'string', `${JSON.stringify(body)} harus punya error`);
    assert.equal(res.body.state, undefined, 'response 400 tidak boleh membawa state');
  }

  assert.deepEqual(await getState(srv, id), before, 'state berubah setelah semua aksi ditolak');
  assert.equal(
    readFileSync(path.join(srv.dir, `${id}.json`), 'utf8'),
    diskBefore,
    'file save berubah padahal semua aksi ditolak',
  );

  // Server tidak "macet": aksi sah berikutnya tetap 200 dan hanya mengubah
  // field yang memang dituju.
  const ok = await post(srv, `/api/games/${id}/actions`, { type: 'feed', payload: { grams: 400 } });
  assert.equal(ok.status, 200);
  assert.equal((ok.body.state as GameState).feederGram, before.feederGram + 400);
});
