import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { GameStore } from './game/store.js';
import { VERSION } from './game/params.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.DATA_DIR ?? path.join(here, '..', 'data');
const port = Number(process.env.PORT ?? 8787);

const store = new GameStore(dataDir);
const app = createApp(store);
const server = app.listen(port, () => {
  console.log(`[api] quail-farm v${VERSION} listening on http://localhost:${port} (data: ${dataDir})`);
});

function shutdown(signal: string): void {
  console.log(`[api] ${signal} — flush state ke disk`);
  try {
    store.flushAll();
  } catch (err) {
    console.error('[api] flush gagal', err);
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
