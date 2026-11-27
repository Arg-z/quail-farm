import * as THREE from 'three';

/** Jenis ledakan partikel, satu per aksi/event di game. */
export type BurstKind = 'feed' | 'water' | 'dust' | 'egg' | 'puff' | 'spark';

type Style = {
  n: number;
  colors: string[];
  ttl: number;
  size: number;
  grav: number;
  drag: number;
  speed: number;
  up: number;
  lift: number; // tinggi spawn di atas titik anchor
  spread: number; // radius sebaran spawn
};

const STYLES: Record<BurstKind, Style> = {
  feed: { n: 18, colors: ['#caa353', '#b98d3e', '#e0c078'], ttl: 0.75, size: 0.011, grav: 1.6, drag: 0.4, speed: 0.14, up: 0.06, lift: 0.16, spread: 0.05 },
  water: { n: 18, colors: ['#8fc3d8', '#b8dced', '#7db3c9'], ttl: 0.6, size: 0.009, grav: 2.0, drag: 0.2, speed: 0.12, up: 0.05, lift: 0.18, spread: 0.04 },
  dust: { n: 24, colors: ['#b09166', '#8e734d', '#c7ab82'], ttl: 0.95, size: 0.016, grav: 0.5, drag: 2.4, speed: 0.5, up: 0.14, lift: 0.04, spread: 0.14 },
  egg: { n: 12, colors: ['#f6ecd6', '#fffaf0', '#e8d9b5'], ttl: 0.8, size: 0.01, grav: 0.9, drag: 1.0, speed: 0.16, up: 0.28, lift: 0.06, spread: 0.05 },
  puff: { n: 20, colors: ['#9aa1a6', '#b9bfc4', '#8e959b'], ttl: 1.15, size: 0.02, grav: 0.15, drag: 1.9, speed: 0.35, up: 0.2, lift: 0.05, spread: 0.1 },
  spark: { n: 12, colors: ['#e8c868', '#f2dc94', '#d9b24a'], ttl: 0.7, size: 0.008, grav: 0.7, drag: 0.8, speed: 0.18, up: 0.3, lift: 0.06, spread: 0.06 },
};

type Particle = {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  color: THREE.Color;
  age: number;
  ttl: number;
  size: number;
  grav: number;
  drag: number;
};

const MAX = 600;

/** Partikel feedback aksi: satu InstancedMesh, warna per-instansi, umur pendek. */
export class Particles {
  group = new THREE.Group();
  private mesh: THREE.InstancedMesh;
  private ps: Particle[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor() {
    const geo = new THREE.TetrahedronGeometry(1);
    const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, flatShading: true });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    this.mesh.count = 0;
    // posisi instansi berubah tiap frame; bounding sphere jangan di-cache
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
  }

  /** Pancarkan satu ledakan di titik dunia. */
  burst(kind: BurstKind, at: THREE.Vector3) {
    const st = STYLES[kind];
    for (let i = 0; i < st.n; i++) {
      if (this.ps.length >= MAX) this.ps.shift(); // buang paling tua
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * st.spread;
      const v = st.speed * (0.4 + Math.random() * 0.9);
      this.ps.push({
        pos: new THREE.Vector3(at.x + Math.cos(a) * r, at.y + st.lift, at.z + Math.sin(a) * r),
        vel: new THREE.Vector3(Math.cos(a) * v, st.up * (0.5 + Math.random()), Math.sin(a) * v),
        color: new THREE.Color(st.colors[Math.floor(Math.random() * st.colors.length)]),
        age: 0,
        ttl: st.ttl * (0.8 + Math.random() * 0.4),
        size: st.size * (0.7 + Math.random() * 0.6),
        grav: st.grav,
        drag: st.drag,
      });
    }
  }

  update(dt: number) {
    // integrasi + buang yang mati (swap-remove, tidak menggeser array)
    let i = 0;
    while (i < this.ps.length) {
      const p = this.ps[i];
      p.age += dt;
      if (p.age >= p.ttl) {
        this.ps[i] = this.ps[this.ps.length - 1];
        this.ps.pop();
        continue;
      }
      p.vel.y -= p.grav * dt;
      p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt));
      p.pos.addScaledVector(p.vel, dt);
      i++;
    }
    const n = this.ps.length;
    this.mesh.count = n;
    for (let j = 0; j < n; j++) {
      const p = this.ps[j];
      const k = 1 - p.age / p.ttl;
      const sc = p.size * (0.4 + 0.6 * k);
      this.e.set(p.age * 5, p.age * 7, 0);
      this.q.setFromEuler(this.e);
      this.m.compose(this.v.copy(p.pos), this.q, this.s.setScalar(sc));
      this.mesh.setMatrixAt(j, this.m);
      this.mesh.setColorAt(j, p.color);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
