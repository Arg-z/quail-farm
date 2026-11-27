import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { GameState } from './types.js';
import { newGame, normalizeState } from './state.js';
import { ApiError } from './errors.js';

const ID_RE = /^[a-f0-9]{12}$/;

/**
 * Persistensi satu file JSON per game, ditulis atomik (tmp + rename) supaya
 * state tahan restart dan tidak korup kalau proses mati di tengah tulis.
 */
export class GameStore {
  private cache = new Map<string, GameState>();
  private lastWrite = new Map<string, number>();

  constructor(private dir: string) {
    mkdirSync(dir, { recursive: true });
  }

  create(seed?: number): GameState {
    const useSeed = seed ?? Math.floor(Math.random() * 0x7fffffff);
    const state = newGame(useSeed);
    this.cache.set(state.id, state);
    this.persist(state.id);
    return state;
  }

  get(id: string): GameState {
    const hit = this.cache.get(id);
    if (hit) return hit;
    if (!ID_RE.test(id)) throw new ApiError(404, 'game tidak ditemukan');
    const file = this.file(id);
    if (!existsSync(file)) throw new ApiError(404, 'game tidak ditemukan');
    const state = JSON.parse(readFileSync(file, 'utf8')) as GameState;
    normalizeState(state);
    this.cache.set(id, state);
    return state;
  }

  /** Simpan; `throttleMs` > 0 untuk tick (jangan tulis disk tiap request). */
  save(id: string, throttleMs = 0): void {
    const now = Date.now();
    if (throttleMs > 0 && now - (this.lastWrite.get(id) ?? 0) < throttleMs) return;
    this.persist(id);
  }

  flushAll(): void {
    for (const id of this.cache.keys()) this.persist(id);
  }

  private file(id: string): string {
    return path.join(this.dir, `${id}.json`);
  }

  private persist(id: string): void {
    const state = this.cache.get(id);
    if (!state) return;
    const file = this.file(id);
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(state));
    renameSync(tmp, file);
    this.lastWrite.set(id, Date.now());
  }
}
