import * as THREE from 'three';

/** Palet: kayu hangat + putih kandang + tanah kering. */
export const PALETTE = {
  woodDark: '#8f5f33',
  wood: '#b07c47',
  woodLight: '#d3a469',
  white: '#f3efe6',
  whiteDim: '#ded8cc',
  concrete: '#e7e0d4',
  metal: '#c9ced2',
  metalDark: '#9aa1a6',
  straw: '#e5c98f',
  soil: '#b09166',
  soilDark: '#8e734d',
  feed: '#caa353',
  water: '#8fc3d8',
  manure: '#7a6a45',
  egg: '#f6ecd6',
  skyTop: '#8fb6d8',
  skyBottom: '#eaf1e6',
};

/** Satu permukaan PBR: warna + bump dari canvas yang sama. */
export type Surface = {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  bumpScale: number;
};

const texCache = new Map<string, THREE.Texture>();
const surfaceCache = new Map<string, Surface>();

function mkCanvas(size: number) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

function toTexture(c: HTMLCanvasElement, srgb: boolean, repeat = 1): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

/** Gambar diulang 3×3 supaya tekstur bisa di-tile tanpa jahitan. */
function wrapped(size: number, draw: (g: CanvasRenderingContext2D) => void) {
  return (ctx: CanvasRenderingContext2D) => {
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        ctx.save();
        ctx.translate(ox, oy);
        draw(ctx);
        ctx.restore();
      }
    }
  };
}

/** Bercak khas puyuh (bulu loreng) — dibuat di kode, bukan file aset. */
export function speckleTexture(base: string, spots: string[], seed = 1): THREE.Texture {
  const key = `sp:${base}:${spots.join(',')}:${seed}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const size = 128;
  const c = mkCanvas(size);
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  const rand = rng(seed * 7919 + 13);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = spots[i % spots.length];
    const r = 1.2 + rand() * 3.2;
    g.beginPath();
    g.ellipse(rand() * size, rand() * size, r, r * (0.5 + rand() * 0.9), rand() * 3.14, 0, 6.3);
    g.fill();
  }
  // garis loreng halus
  g.globalAlpha = 0.22;
  g.strokeStyle = spots[0];
  g.lineWidth = 2;
  for (let i = 0; i < 9; i++) {
    g.beginPath();
    g.moveTo(0, i * 15 + rand() * 6);
    g.bezierCurveTo(40, i * 15 - 8, 90, i * 15 + 10, size, i * 15 + rand() * 6);
    g.stroke();
  }
  g.globalAlpha = 1;
  const tex = toTexture(c, true);
  texCache.set(key, tex);
  return tex;
}

/** Serat kayu untuk meja, papan, nampan. */
export function woodTexture(base = PALETTE.wood, grain = PALETTE.woodDark): THREE.Texture {
  const key = `wood:${base}:${grain}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = mkCanvas(128);
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, 128, 128);
  const rand = rng(97);
  for (let i = 0; i < 70; i++) {
    g.strokeStyle = grain;
    g.globalAlpha = 0.06 + rand() * 0.16;
    g.lineWidth = 0.6 + rand() * 1.6;
    const y = rand() * 128;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(40, y + (rand() - 0.5) * 8, 90, y + (rand() - 0.5) * 8, 128, y);
    g.stroke();
  }
  g.globalAlpha = 1;
  const tex = toTexture(c, true);
  texCache.set(key, tex);
  return tex;
}

/** Kayu lengkap: warna + bump (serat terasa saat kena cahaya). */
export function woodSurface(base = PALETTE.wood, grain = PALETTE.woodDark, repeat = 1): Surface {
  const key = `woodS:${base}:${grain}:${repeat}`;
  const hit = surfaceCache.get(key);
  if (hit) return hit;

  const size = 256;
  const color = mkCanvas(size);
  const bump = mkCanvas(size);
  const gc = color.getContext('2d')!;
  const gb = bump.getContext('2d')!;
  gc.fillStyle = base;
  gc.fillRect(0, 0, size, size);
  gb.fillStyle = '#8a8a8a';
  gb.fillRect(0, 0, size, size);

  const rand = rng(2141);
  for (let i = 0; i < 150; i++) {
    const y = rand() * size;
    const wob = 6 + rand() * 14;
    const alpha = 0.05 + rand() * 0.18;
    const w = 0.6 + rand() * 2.4;
    for (const [ctx, stroke] of [
      [gc, grain],
      [gb, '#3a3a3a'],
    ] as const) {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(size * 0.33, y + (rand() - 0.5) * wob, size * 0.66, y + (rand() - 0.5) * wob, size, y);
      ctx.stroke();
    }
  }
  // mata kayu
  for (let i = 0; i < 3; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 3 + rand() * 5;
    for (const [ctx, stroke] of [
      [gc, grain],
      [gb, '#262626'],
    ] as const) {
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.4;
      for (let k = 1; k <= 3; k++) {
        ctx.beginPath();
        ctx.ellipse(x, y, r * k * 0.8, r * k * 0.5, 0.4, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
  gc.globalAlpha = 1;
  gb.globalAlpha = 1;

  const s: Surface = {
    map: toTexture(color, true, repeat),
    bumpMap: toTexture(bump, false, repeat),
    bumpScale: 0.012,
  };
  s.map.anisotropy = 8;
  surfaceCache.set(key, s);
  return s;
}

/** Tanah kering berbatu: butiran, kerikil, bercak lembap. */
export function soilSurface(repeat = 26): Surface {
  const key = `soil:${repeat}`;
  const hit = surfaceCache.get(key);
  if (hit) return hit;

  const size = 512;
  const color = mkCanvas(size);
  const bump = mkCanvas(size);
  const gc = color.getContext('2d')!;
  const gb = bump.getContext('2d')!;
  gc.fillStyle = PALETTE.soil;
  gc.fillRect(0, 0, size, size);
  gb.fillStyle = '#808080';
  gb.fillRect(0, 0, size, size);

  const rand = rng(5521);
  const blob = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, a: number) => {
    ctx.globalAlpha = a;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.5 + rand() * 0.7), rand() * 3.14, 0, 6.3);
    ctx.fill();
  };

  wrapped(size, (ctx) => {
    for (let i = 0; i < 420; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 2 + rand() * 16;
      blob(ctx, x, y, r, rand() < 0.5 ? '#9c7f57' : '#c0a375', 0.16);
    }
    // kerikil
    for (let i = 0; i < 220; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 0.8 + rand() * 2.6;
      blob(ctx, x, y, r, rand() < 0.6 ? '#7d6a4e' : '#d8cbb0', 0.5);
    }
  })(gc);

  wrapped(size, (ctx) => {
    for (let i = 0; i < 420; i++) {
      blob(ctx, rand() * size, rand() * size, 6 + rand() * 22, '#6a6a6a', 0.12);
    }
    for (let i = 0; i < 260; i++) {
      blob(ctx, rand() * size, rand() * size, 0.8 + rand() * 2.6, '#e0e0e0', 0.5);
    }
  })(gb);

  gc.globalAlpha = 1;
  gb.globalAlpha = 1;

  const s: Surface = {
    map: toTexture(color, true, repeat),
    bumpMap: toTexture(bump, false, repeat),
    bumpScale: 0.35,
  };
  s.map.anisotropy = 8;
  surfaceCache.set(key, s);
  return s;
}

/** Beton halaman: abu hangat + bintik halus. */
export function concreteSurface(repeat = 5): Surface {
  const key = `concrete:${repeat}`;
  const hit = surfaceCache.get(key);
  if (hit) return hit;

  const size = 256;
  const color = mkCanvas(size);
  const bump = mkCanvas(size);
  const gc = color.getContext('2d')!;
  const gb = bump.getContext('2d')!;
  gc.fillStyle = PALETTE.concrete;
  gc.fillRect(0, 0, size, size);
  gb.fillStyle = '#808080';
  gb.fillRect(0, 0, size, size);
  const rand = rng(8123);
  wrapped(size, (ctx) => {
    for (let i = 0; i < 900; i++) {
      ctx.globalAlpha = 0.05 + rand() * 0.12;
      ctx.fillStyle = rand() < 0.5 ? '#cfc6b6' : '#f6f1e6';
      const r = 0.5 + rand() * 1.8;
      ctx.beginPath();
      ctx.arc(rand() * size, rand() * size, r, 0, 6.3);
      ctx.fill();
    }
    for (let i = 0; i < 30; i++) {
      ctx.globalAlpha = 0.05;
      ctx.strokeStyle = '#b6ac9b';
      ctx.lineWidth = 6 + rand() * 12;
      const y = rand() * size;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(80, y + 30, 170, y - 30, size, y);
      ctx.stroke();
    }
  })(gc);
  wrapped(size, (ctx) => {
    for (let i = 0; i < 900; i++) {
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = rand() < 0.5 ? '#5a5a5a' : '#c8c8c8';
      ctx.beginPath();
      ctx.arc(rand() * size, rand() * size, 0.5 + rand() * 1.8, 0, 6.3);
      ctx.fill();
    }
  })(gb);
  gc.globalAlpha = 1;
  gb.globalAlpha = 1;

  const s: Surface = {
    map: toTexture(color, true, repeat),
    bumpMap: toTexture(bump, false, repeat),
    bumpScale: 0.06,
  };
  surfaceCache.set(key, s);
  return s;
}

/** Material standar dari permukaan (map + bump). */
export function surfaceMat(s: Surface, color = '#ffffff', extra: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    map: s.map,
    bumpMap: s.bumpMap,
    bumpScale: s.bumpScale,
    roughness: 0.9,
    metalness: 0.02,
    ...extra,
  });
}

/** Kontak bayangan lembut di bawah kandang (tanpa postprocessing). */
export function blobShadowTexture(): THREE.Texture {
  const key = 'blob';
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = mkCanvas(128);
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(58,44,28,0.5)');
  grad.addColorStop(0.55, 'rgba(58,44,28,0.2)');
  grad.addColorStop(1, 'rgba(58,44,28,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

export function std(color: string, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.02, ...opts });
}

export function makeBox(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
