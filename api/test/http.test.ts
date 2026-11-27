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

async function startServer(dir = mkdtempSync(path.join(tmpdir(), 'quail-http-'))) {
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
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

async function getState(srv: Srv, id: string): Promise<GameState> {
  const res = await fetch(`${srv.base}/api/games/${id}`);
  assert.equal(res.status, 200);
  return ((await res.json()) as any).state as GameState;
}

const strip = (s: GameState): unknown => {
  const { id: _id, ...rest } = s;
  return JSON.parse(JSON.stringify(rest));
};

test('aksi mustahil via HTTP → 400, state di memori & disk tidak berubah', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const created = await post(srv, '/api/games', { seed: 2024 });
  assert.equal(created.status, 201);
  const id: string = created.body.state.id;
  const before = await getState(srv, id);
  const diskBefore = readFileSync(path.join(srv.dir, `${id}.json`), 'utf8');

  const impossible = [
    { type: 'buyFeed', payload: { kg: 1000 } }, // uang kurang
    { type: 'buyQuail', payload: { count: 100 } }, // kandang penuh
    { type: 'sellEggs', payload: { count: 1 } }, // tray kosong
    { type: 'collectEggs' }, // tidak ada telur
    { type: 'clean' }, // nampan bersih
    { type: 'upgrade', payload: { target: 'atap' } }, // target salah
    { type: 'cull', payload: { quailIds: ['q999'] } }, // id salah
    { type: 'tidur' }, // aksi tak dikenal
  ];

  for (const action of impossible) {
    const res = await post(srv, `/api/games/${id}/actions`, action);
    assert.equal(res.status, 400, `${JSON.stringify(action)} harus 400, dapat ${res.status}`);
    assert.equal(typeof res.body.error, 'string');
    assert.equal(res.body.state, undefined, 'response 400 tidak boleh membawa state');
    assert.deepEqual(await getState(srv, id), before, `state berubah setelah ${JSON.stringify(action)}`);
  }

  assert.equal(
    readFileSync(path.join(srv.dir, `${id}.json`), 'utf8'),
    diskBefore,
    'file save berubah padahal semua aksi ditolak',
  );
});

test('POST /api/games hanya menerima object JSON (array/angka/string → 400)', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  for (const body of ['[]', '[1,2]', '123', '"abc"', 'null']) {
    const res = await post(srv, '/api/games', body);
    assert.equal(res.status, 400, `body ${body} harus 400`);
  }
  const ok = await post(srv, '/api/games', { seed: 7 });
  assert.equal(ok.status, 201);
});

test('deterministik via HTTP: dua game seed sama + urutan sama → state identik', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const chain: { url: string; body: unknown }[] = [];
  for (let i = 0; i < 12; i++) chain.push({ url: '/tick', body: { seconds: 10 } });
  chain.push({ url: '/actions', body: { type: 'feed', payload: { grams: 800 } } });
  chain.push({ url: '/actions', body: { type: 'water', payload: { ml: 1500 } } });
  chain.push({ url: '/actions', body: { type: 'clean' } });
  for (let i = 0; i < 6; i++) chain.push({ url: '/tick', body: { seconds: 10 } });

  const run = async (): Promise<GameState> => {
    const created = await post(srv, '/api/games', { seed: 31337 });
    assert.equal(created.status, 201);
    const id: string = created.body.state.id;
    for (const step of chain) {
      const res = await post(srv, `/api/games/${id}${step.url}`, step.body);
      assert.equal(res.status, 200, `${step.url} ${JSON.stringify(step.body)} → ${res.status}`);
    }
    return getState(srv, id);
  };

  const a = await run();
  const b = await run();
  assert.notEqual(a.id, b.id);
  assert.deepEqual(strip(b), strip(a));
});

test('state dari disk dipakai setelah "restart" (store baru, direktori sama)', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'quail-http-restart-'));
  const first = await startServer(dir);
  const created = await post(first, '/api/games', { seed: 555 });
  const id: string = created.body.state.id;
  for (let i = 0; i < 3; i++) await post(first, `/api/games/${id}/tick`, { seconds: 10 });
  await post(first, `/api/games/${id}/actions`, { type: 'buyQuail', payload: { count: 2 } });
  const before = await getState(first, id);
  first.close();

  const second = await startServer(dir);
  t.after(() => second.close());
  const after = await getState(second, id);
  assert.deepEqual(after, before);
  assert.equal(after.quails.length, 22);

  const next = await post(second, `/api/games/${id}/tick`, { seconds: 10 });
  assert.equal(next.status, 200);
  assert.ok(next.body.state.clock.totalMinutes > before.clock.totalMinutes);
});
