const rp = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

const plain = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });

/** "Rp 1.450.000" */
export function money(n: number) {
  return rp.format(Math.round(n)).replace(/\u00a0/g, ' ');
}

/** 1.500 / 0,9 */
export function num(n: number, digits = 0) {
  if (digits === 0) return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(n);
  return plain.format(n);
}

export function pct(v: number) {
  return `${Math.round(Math.min(1, Math.max(0, v)) * 100)}%`;
}

export function clockText(day: number, hour: number, minute: number) {
  const h = String(Math.floor(hour) % 24).padStart(2, '0');
  const m = String(Math.floor(minute) % 60).padStart(2, '0');
  return `Hari ${day} · ${h}:${m}`;
}

export const WEATHER_TEXT: Record<string, string> = {
  cerah: 'Cerah',
  panas: 'Panas',
  hujan: 'Hujan',
};

export const TIER_TEXT = ['Anak (DOQ)', 'Remaja', 'Petelur'];
