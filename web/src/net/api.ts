import type { Action, ActionResult, GameEvent, GameState } from '../types';

export type ConnStatus = 'connecting' | 'online' | 'offline';

type Listener<T> = (v: T) => void;

/** Error yang datang dari server (HTTP 4xx/5xx). Bukan masalah jaringan. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Klien tipis untuk /api sesuai shared/contract.md. Server tetap otoritatif. */
export class Api {
  private base = '/api';
  status: ConnStatus = 'connecting';
  version = '';
  private onStatus = new Set<Listener<ConnStatus>>();

  onStatusChange(fn: Listener<ConnStatus>) {
    this.onStatus.add(fn);
    fn(this.status);
    return () => this.onStatus.delete(fn);
  }

  private setStatus(s: ConnStatus) {
    if (this.status === s) return;
    this.status = s;
    for (const fn of this.onStatus) fn(s);
  }

  private async req<T>(path: string, init?: RequestInit, timeoutMs = 6000): Promise<T> {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(this.base + path, {
        ...init,
        headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
        signal: ctrl.signal,
      });
      if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try {
          const body = (await res.json()) as { error?: string };
          if (body.error) msg = body.error;
        } catch {
          /* body bukan JSON */
        }
        // 4xx = server menolak aksi, koneksi tetap hidup. Jangan tandai offline.
        throw new ApiError(msg, res.status);
      }
      this.setStatus('online');
      return (await res.json()) as T;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      this.setStatus('offline');
      throw err;
    } finally {
      clearTimeout(t);
    }
  }

  // Timeout connect sengaja panjang: saat halaman baru dibuka, main thread
  // diblok inisialisasi WebGL (parah di renderer software). Timer 6 detik bisa
  // terpicu sebelum respons sempat diproses → app salah kira server mati.
  async health(): Promise<{ ok: boolean; version: string }> {
    return this.req('/health', undefined, 20000);
  }

  async createGame(seed?: number): Promise<GameState> {
    const r = await this.req<{ state: GameState }>('/games', {
      method: 'POST',
      body: JSON.stringify(seed === undefined ? {} : { seed }),
    }, 20000);
    return r.state;
  }

  async getGame(id: string): Promise<GameState> {
    const r = await this.req<{ state: GameState }>(`/games/${encodeURIComponent(id)}`, undefined, 20000);
    return r.state;
  }

  async action(id: string, a: Action): Promise<ActionResult> {
    return this.req(`/games/${encodeURIComponent(id)}/actions`, {
      method: 'POST',
      body: JSON.stringify(a),
    });
  }

  async tick(id: string, seconds: number): Promise<ActionResult> {
    return this.req(`/games/${encodeURIComponent(id)}/tick`, {
      method: 'POST',
      body: JSON.stringify({ seconds: Math.min(10, Math.max(0, seconds)) }),
    });
  }
}

export type { GameEvent };
