/**
 * PRNG deterministik ber-seed. Semua randomness game lewat sini supaya satu
 * save bisa direproduksi persis: rngFor(seed, hari, tujuan) selalu memberi
 * urutan angka yang sama, tidak peduli berapa kali tick dipanggil.
 */

function hash32(...parts: (number | string)[]): number {
  let h = 0x811c9dc5;
  for (const part of parts) {
    const s = typeof part === 'number' ? String(part) : part;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    h ^= 0x9e3779b9;
    h = Math.imul(h, 0x85ebca6b);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** RNG untuk kombinasi (seed, hari, tujuan) tertentu. */
export function rngFor(seed: number, day: number, purpose: string, extra?: string | number): () => number {
  return mulberry32(hash32(seed, day, purpose, extra ?? ''));
}

export function pickWeighted<T>(roll: number, entries: [T, number][]): T {
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let acc = roll * total;
  for (const [value, weight] of entries) {
    acc -= weight;
    if (acc <= 0) return value;
  }
  return entries[entries.length - 1][0];
}
