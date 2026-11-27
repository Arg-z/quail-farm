import * as THREE from 'three';
import type { Quail } from '../types';
import { PALETTE, speckleTexture, std } from './materials';

type Mode = 'idle' | 'walk' | 'peck' | 'shake' | 'flap' | 'lay' | 'sleep';

type Bird = {
  id: string;
  pos: THREE.Vector3;
  target: THREE.Vector3;
  yaw: number;
  targetYaw: number;
  size: number;
  speed: number;
  mode: Mode;
  timer: number;
  peckPhase: number;
  hop: number;
  vy: number; // kecepatan vertikal lompatan (flap/lay), 0 = menapak
  phase: number; // fase langkah kaki saat jalan
  colorIndex: number;
  index: number;
};

const BODY_COLORS = ['#c9a271', '#b18757', '#dcc199', '#96703f', '#e6d7bb', '#c08a4e'];

export type QuailPick = { id: string; index: number; distance: number };

/** Kawanan puyuh: 6 InstancedMesh (badan, kepala, paruh, ekor, 2 kaki). */
export class Quails {
  group = new THREE.Group();
  private body: THREE.InstancedMesh;
  private head: THREE.InstancedMesh;
  private beak: THREE.InstancedMesh;
  private tail: THREE.InstancedMesh;
  private legL: THREE.InstancedMesh;
  private legR: THREE.InstancedMesh;
  private birds: Bird[] = [];
  private byIndex: string[] = [];

  private bounds = { x: 1.0, z: 0.42 };
  private floorY = 1.03;
  private tilt = 0.05;
  private clockH = 8;

  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private qTmp = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private e = new THREE.Euler();

  constructor(max = 260) {
    const bodyGeo = new THREE.IcosahedronGeometry(1, 1);
    const skin = std('#ffffff', {
      roughness: 0.95,
      map: speckleTexture('#d8bd94', ['#6d4f2c', '#8a6438', '#f0e3c8'], 4),
    });
    this.body = new THREE.InstancedMesh(bodyGeo, skin, max);
    this.body.castShadow = true;
    this.body.receiveShadow = true;
    this.body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.body.count = 0;

    this.head = new THREE.InstancedMesh(bodyGeo, skin.clone(), max);
    this.head.castShadow = true;
    this.head.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.head.count = 0;

    const beakGeo = new THREE.ConeGeometry(0.013, 0.04, 4);
    beakGeo.rotateX(Math.PI / 2);
    this.beak = new THREE.InstancedMesh(beakGeo, std('#e0a94e', { roughness: 0.6 }), max);
    this.beak.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.beak.count = 0;

    const tailGeo = new THREE.ConeGeometry(0.035, 0.075, 4);
    tailGeo.rotateX(-Math.PI / 2);
    this.tail = new THREE.InstancedMesh(tailGeo, std('#8a6438', { roughness: 0.95 }), max);
    this.tail.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.tail.count = 0;

    // kaki: silinder tipis, panjang diatur lewat skala Y per burung
    const legGeo = new THREE.CylinderGeometry(0.006, 0.005, 1, 5);
    const legMat = std('#d9a25f', { roughness: 0.8 });
    const mkLeg = () => {
      const leg = new THREE.InstancedMesh(legGeo, legMat, max);
      leg.castShadow = true;
      leg.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      leg.count = 0;
      return leg;
    };
    this.legL = mkLeg();
    this.legR = mkLeg();

    this.group.add(this.body, this.head, this.beak, this.tail, this.legL, this.legR);
    // instanceColor hanya untuk badan & kepala
    this.body.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.head.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  }

  get pickables(): THREE.Object3D[] {
    return [this.body, this.head];
  }

  /** Sinkron dengan daftar puyuh server. Puyuh mati tidak digambar. */
  sync(quails: Quail[]) {
    const alive = quails.filter((q) => q.alive);
    const prev = new Map(this.birds.map((b) => [b.id, b]));
    const next: Bird[] = [];
    const pool = BODY_COLORS.length;
    alive.forEach((q, i) => {
      const old = prev.get(q.id);
      if (old) {
        old.index = i;
        old.size = 0.9 + this.hash(q.id, 1) * 0.25;
        next.push(old);
      } else {
        next.push({
          id: q.id,
          pos: new THREE.Vector3(this.rnd(q.id, 2) * this.bounds.x * 1.6 - this.bounds.x * 0.8, 0, this.rnd(q.id, 3) * this.bounds.z * 1.6 - this.bounds.z * 0.8),
          target: new THREE.Vector3(),
          yaw: this.rnd(q.id, 4) * Math.PI * 2,
          targetYaw: 0,
          size: 0.9 + this.hash(q.id, 1) * 0.25,
          speed: 0.16 + this.hash(q.id, 5) * 0.16,
          mode: 'idle',
          timer: this.hash(q.id, 6) * 2,
          peckPhase: 0,
          hop: 0,
          vy: 0,
          phase: this.hash(q.id, 8) * Math.PI * 2,
          colorIndex: Math.floor(this.hash(q.id, 7) * pool) % pool,
          index: i,
        });
      }
    });
    this.birds = next;
    this.byIndex = next.map((b) => b.id);
    const n = next.length;
    this.body.count = n;
    this.head.count = n;
    this.beak.count = n;
    this.tail.count = n;
    this.legL.count = n;
    this.legR.count = n;
    for (const b of next) {
      const c = new THREE.Color(BODY_COLORS[b.colorIndex]);
      this.body.setColorAt(b.index, c);
      this.head.setColorAt(b.index, c.clone().offsetHSL(0, -0.05, 0.04));
    }
    if (this.body.instanceColor) this.body.instanceColor.needsUpdate = true;
    if (this.head.instanceColor) this.head.instanceColor.needsUpdate = true;
    // langsung taruh di posisi supaya tidak "berjatuhan" dari origin
    this.writeMatrices(0);
  }

  /** Dipicu event 'egg' dari server: puyuh jongkok sambil lompat kecil. */
  celebrateLay(quailId: string) {
    const b = this.birds.find((x) => x.id === quailId);
    if (!b) return;
    b.mode = 'lay';
    b.timer = 0.9;
    b.vy = 0.22;
  }

  alert(id?: string) {
    const list = id ? this.birds.filter((b) => b.id === id) : this.birds;
    for (const b of list) {
      b.mode = 'flap';
      b.timer = 0.8;
      b.vy = 0.5 + Math.random() * 0.15;
    }
  }

  pick(raycaster: THREE.Raycaster): QuailPick | null {
    const hits = raycaster.intersectObjects([this.body, this.head], false);
    for (const h of hits) {
      if (h.instanceId === undefined) continue;
      const id = this.byIndex[h.instanceId];
      if (id) return { id, index: h.instanceId, distance: h.distance };
    }
    return null;
  }

  setNight(hour: number) {
    this.clockH = hour;
  }

  update(dt: number) {
    const night = this.clockH < 5.5 || this.clockH > 20;
    for (const b of this.birds) {
      b.timer -= dt;
      if (b.timer <= 0) this.pickMode(b, night);

      if (b.mode === 'walk') {
        const d = this.v.copy(b.target).sub(b.pos);
        d.y = 0;
        const dist = d.length();
        if (dist < 0.03) {
          b.mode = 'idle';
          b.timer = 0.4 + Math.random() * 1.2;
        } else {
          d.normalize();
          b.pos.addScaledVector(d, b.speed * dt);
          b.targetYaw = Math.atan2(d.x, d.z);
          // fase langkah mengikuti kecepatan, bukan waktu, supaya kaki tidak
          // "skating" saat burung lambat
          b.phase += dt * (8 + b.speed * 30);
        }
      }
      if (b.mode === 'peck') {
        b.peckPhase += dt * 7;
      } else {
        b.peckPhase *= 1 - Math.min(1, dt * 8);
      }
      if (b.mode === 'lay' || b.mode === 'flap') {
        // lompatan kecil: fisika vertikal sederhana, naik lalu mendarat
        b.vy -= 3.4 * dt;
        b.hop += b.vy * dt;
        if (b.hop <= 0) {
          b.hop = 0;
          b.vy = 0;
        }
      }

      // putar pelan ke arah hadap
      let dy = b.targetYaw - b.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      b.yaw += dy * Math.min(1, dt * 5);

      // jaga di dalam kandang
      b.pos.x = THREE.MathUtils.clamp(b.pos.x, -this.bounds.x, this.bounds.x);
      b.pos.z = THREE.MathUtils.clamp(b.pos.z, -this.bounds.z, this.bounds.z);
    }
    this.separate();
    this.writeMatrices(dt);
  }

  /**
   * Dorong puyuh yang saling menimpa supaya kawanan tidak menumpuk jadi satu
   * gumpalan. O(n²) tapi n ≤ 260 dan hanya operasi skalar — < 0,2 ms.
   */
  private separate() {
    const n = this.birds.length;
    const base = 0.125;
    for (let i = 0; i < n; i++) {
      const a = this.birds[i];
      for (let j = i + 1; j < n; j++) {
        const b = this.birds[j];
        let dx = b.pos.x - a.pos.x;
        let dz = b.pos.z - a.pos.z;
        const d2 = dx * dx + dz * dz;
        const min = base * (a.size + b.size) * 0.5;
        if (d2 < 1e-8 || d2 >= min * min) continue;
        const d = Math.sqrt(d2);
        const push = (min - d) * 0.5;
        dx /= d;
        dz /= d;
        a.pos.x -= dx * push;
        a.pos.z -= dz * push;
        b.pos.x += dx * push;
        b.pos.z += dz * push;
      }
    }
    for (const b of this.birds) {
      b.pos.x = THREE.MathUtils.clamp(b.pos.x, -this.bounds.x, this.bounds.x);
      b.pos.z = THREE.MathUtils.clamp(b.pos.z, -this.bounds.z, this.bounds.z);
    }
  }

  private pickMode(b: Bird, night: boolean) {
    const r = Math.random();
    if (night) {
      b.mode = r < 0.75 ? 'sleep' : 'idle';
      b.timer = 2 + Math.random() * 4;
      return;
    }
    if (r < 0.34) {
      b.mode = 'peck';
      b.timer = 0.9 + Math.random() * 2.2;
      b.targetYaw = b.yaw + (Math.random() - 0.5) * 1.4;
    } else if (r < 0.66) {
      b.mode = 'walk';
      b.timer = 2.5;
      b.target.set(
        THREE.MathUtils.randFloat(-this.bounds.x, this.bounds.x),
        0,
        THREE.MathUtils.randFloat(-this.bounds.z, this.bounds.z)
      );
    } else if (r < 0.8) {
      b.mode = 'shake';
      b.timer = 0.4 + Math.random() * 0.5;
    } else if (r < 0.9) {
      b.mode = 'flap';
      b.timer = 0.5 + Math.random() * 0.6;
      b.vy = 0.45 + Math.random() * 0.15;
    } else {
      b.mode = 'idle';
      b.timer = 0.8 + Math.random() * 2.2;
    }
  }

  private writeMatrices(dt: number) {
    const t = performance.now() / 1000;
    for (const b of this.birds) {
      const yFloor = this.floorY - b.pos.z * this.tilt;
      const s = b.size;
      const isWalk = b.mode === 'walk';
      const bob = isWalk ? Math.abs(Math.sin(b.phase)) * 0.007 : 0;
      const breath = b.mode === 'idle' || b.mode === 'sleep' ? Math.sin(t * 2.2 + b.index) * 0.004 : 0;
      const y = yFloor + bob + breath + b.hop;
      const cos = Math.cos(b.yaw);
      const sin = Math.sin(b.yaw);

      // kaki: menapak di lantai (tidak ikut bob), melangkah bergantian saat
      // jalan, tersedot masuk badan saat tidur. Lateral = tegak lurus hadap.
      const legLen = (b.mode === 'sleep' ? 0.008 : 0.05) * s;
      const side = 0.02 * s;
      for (const [mesh, sign] of [
        [this.legL, 1],
        [this.legR, -1],
      ] as const) {
        const ph = b.phase + (sign > 0 ? 0 : Math.PI);
        const off = isWalk ? Math.sin(ph) * 0.02 * s : 0;
        const footY = yFloor + (isWalk ? Math.max(0, Math.sin(ph)) * 0.012 * s : 0);
        this.qTmp.setFromEuler(this.e.set(0, b.yaw, 0));
        this.s.set(s, legLen, s);
        this.m.compose(
          this.v.set(b.pos.x + cos * side * sign + sin * off, footY + legLen / 2, b.pos.z - sin * side * sign + cos * off),
          this.qTmp,
          this.s
        );
        mesh.setMatrixAt(b.index, this.m);
      }

      // badan: lonjong. Pitch/roll dihitung di frame lokal burung (yaw dulu,
      // lalu pitch/roll) supaya arah senget tidak bergantung arah hadap.
      const bodyLift = (b.mode === 'sleep' ? 0.06 : 0.088) * s;
      const roll = isWalk ? Math.sin(b.phase) * 0.05 : 0;
      const peckP = (Math.sin(b.peckPhase) + 1) / 2;
      const pitch = b.mode === 'peck' ? peckP * 0.12 : 0;
      const squash = b.mode === 'flap' ? 1 + Math.sin(t * 30) * 0.06 : 1;
      const squashY = b.mode === 'lay' ? 0.85 : 1;
      this.q.setFromEuler(this.e.set(0, b.yaw, 0));
      this.qTmp.setFromEuler(this.e.set(pitch, 0, roll));
      this.q.multiply(this.qTmp);
      this.s.set(0.082 * s * squash, 0.072 * s * squashY, 0.105 * s * squash);
      this.m.compose(this.v.set(b.pos.x, y + bodyLift, b.pos.z), this.q, this.s);
      this.body.setMatrixAt(b.index, this.m);

      // kepala: turun saat peck / tidur, didorong maju-mundur mengikuti
      // langkah. Kepala harus keluar dari badan (setengah panjang badan
      // 0,105 s) supaya puyuh tidak terlihat seperti gumpalan cokelat.
      let headY = 0.151 * s;
      let headZ = 0.108 * s;
      if (b.mode === 'peck') {
        headY -= 0.06 * s * peckP;
        headZ += 0.035 * s * peckP;
      } else if (b.mode === 'sleep') {
        headY -= 0.02 * s;
        headZ -= 0.012 * s;
      } else if (isWalk) {
        headZ += Math.abs(Math.sin(b.phase)) * 0.014 * s;
      }
      const shake = b.mode === 'shake' ? Math.sin(t * 34 + b.index) * 0.22 : 0;
      this.qTmp.setFromEuler(this.e.set(0, b.yaw + shake, 0));
      this.s.set(0.048 * s, 0.05 * s, 0.052 * s);
      const hx = b.pos.x + sin * headZ;
      const hz = b.pos.z + cos * headZ;
      this.m.compose(this.v.set(hx, y + headY, hz), this.qTmp, this.s);
      this.head.setMatrixAt(b.index, this.m);

      // paruh
      this.s.set(s, s, s);
      this.m.compose(this.v.set(hx + sin * 0.05 * s, y + headY - 0.004 * s, hz + cos * 0.05 * s), this.qTmp, this.s);
      this.beak.setMatrixAt(b.index, this.m);

      // ekor kecil di belakang, naik sedikit (di luar badan: 0,105 s)
      this.e.set(-0.5, b.yaw, 0);
      this.qTmp.setFromEuler(this.e);
      this.s.set(0.8 * s, 0.8 * s, 0.8 * s);
      this.m.compose(this.v.set(b.pos.x - sin * 0.1 * s, y + 0.111 * s, b.pos.z - cos * 0.1 * s), this.qTmp, this.s);
      this.tail.setMatrixAt(b.index, this.m);
    }
    this.body.instanceMatrix.needsUpdate = true;
    this.head.instanceMatrix.needsUpdate = true;
    this.beak.instanceMatrix.needsUpdate = true;
    this.tail.instanceMatrix.needsUpdate = true;
    this.legL.instanceMatrix.needsUpdate = true;
    this.legR.instanceMatrix.needsUpdate = true;
  }

  /** Posisi dunia puyuh (untuk kartu info yang mengikuti burung). */
  posOf(id: string, out = new THREE.Vector3()) {
    const b = this.birds.find((x) => x.id === id);
    if (!b) return null;
    return out.set(b.pos.x, this.floorY - b.pos.z * this.tilt + 0.09, b.pos.z);
  }

  private hash(id: string, salt: number) {
    let h = 2166136261 ^ salt;
    for (let i = 0; i < id.length; i++) {
      h ^= id.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return ((h >>> 0) % 10000) / 10000;
  }

  private rnd(id: string, salt: number) {
    return this.hash(id, salt);
  }
}
