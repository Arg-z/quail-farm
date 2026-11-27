import express, { type NextFunction, type Request, type Response } from 'express';
import type { GameStore } from './game/store.js';
import { ACTION_TYPES, applyAction, tick } from './game/sim.js';
import { ApiError } from './game/errors.js';
import { MAX_TICK_SECONDS, VERSION } from './game/params.js';
import type { Action } from './game/types.js';

type AnyAction = Action['type'];

export function createApp(store: GameStore) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  // Dev: Vite memakai proxy /api, tapi CORS dibuka supaya client lain bisa coba.
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, version: VERSION });
  });

  app.post('/api/games', (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body;
      if (body !== undefined && (typeof body !== 'object' || body === null || Array.isArray(body))) {
        throw new ApiError(400, 'body harus object JSON, mis. {"seed":42}');
      }
      const seed = body?.seed;
      if (seed !== undefined && (!Number.isInteger(seed) || seed < 0 || seed > 0x7fffffff)) {
        throw new ApiError(400, 'seed harus bilangan bulat 0..2147483647');
      }
      const state = store.create(seed);
      res.status(201).json({ state });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/games/:id', (req: Request, res: Response, next: NextFunction) => {
    try {
      res.json({ state: store.get(req.params.id) });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/games/:id/actions', (req: Request, res: Response, next: NextFunction) => {
    try {
      const state = store.get(req.params.id);
      const body = req.body ?? {};
      if (typeof body.type !== 'string' || !(ACTION_TYPES as readonly string[]).includes(body.type)) {
        throw new ApiError(400, `type aksi harus salah satu: ${ACTION_TYPES.join(', ')}`);
      }
      if (body.payload !== undefined && (typeof body.payload !== 'object' || body.payload === null || Array.isArray(body.payload))) {
        throw new ApiError(400, 'payload harus object');
      }
      const events = applyAction(state, { type: body.type as AnyAction, payload: body.payload });
      store.save(state.id);
      res.json({ state, events });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/games/:id/tick', (req: Request, res: Response, next: NextFunction) => {
    try {
      const state = store.get(req.params.id);
      const seconds = req.body?.seconds;
      if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
        throw new ApiError(400, 'seconds harus angka > 0');
      }
      if (seconds > MAX_TICK_SECONDS) {
        throw new ApiError(400, `seconds maksimal ${MAX_TICK_SECONDS} (anti time-travel)`);
      }
      const events = tick(state, seconds);
      store.save(state.id, 1000); // throttle: maksimal 1 tulis disk/detik per game
      res.json({ state, events });
    } catch (err) {
      next(err);
    }
  });

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'endpoint tidak ditemukan' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const httpStatus = (err as { status?: unknown })?.status;
    const status =
      err instanceof ApiError
        ? err.status
        : typeof httpStatus === 'number' && httpStatus >= 400 && httpStatus < 500
          ? httpStatus
          : 500;
    const message =
      err instanceof ApiError
        ? err.message
        : (err as { type?: string })?.type === 'entity.parse.failed'
          ? 'body bukan JSON valid'
          : (err as { type?: string })?.type === 'entity.too.large'
            ? 'body terlalu besar'
            : 'internal server error';
    if (status >= 500) console.error('[api]', err);
    res.status(status).json({ error: message });
  });

  return app;
}
