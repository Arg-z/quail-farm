import * as THREE from 'three';
import { PALETTE, speckleTexture, std } from './materials';

/** Telur di lantai kandang + di egg tray. Dua InstancedMesh. */
export class Eggs {
  group = new THREE.Group();
  private inCage: THREE.InstancedMesh;
  private inTray: THREE.InstancedMesh;
  private cageCount = -1;
  private trayCount = -1;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();

  private floorY = 1.03;
  private tilt = 0.05;
  private trayOrigin = new THREE.Vector3(0.72, 0.99, 0.735);

  constructor() {
    const geo = new THREE.SphereGeometry(1, 10, 7);
    geo.scale(1, 1.22, 1);
    const mat = std(PALETTE.egg, {
      roughness: 0.7,
      map: speckleTexture('#f3e8d2', ['#cbb894', '#a88f6a'], 11),
    });
    this.inCage = new THREE.InstancedMesh(geo, mat, 80);
    this.inCage.castShadow = true;
    this.inCage.count = 0;
    this.inCage.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.inTray = new THREE.InstancedMesh(geo, mat, 90);
    this.inTray.castShadow = true;
    this.inTray.receiveShadow = true;
    this.inTray.count = 0;
    this.inTray.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.group.add(this.inCage, this.inTray);
  }

  set(cageEggs: number, trayEggs: number) {
    const c = Math.min(80, Math.max(0, Math.round(cageEggs)));
    const t = Math.min(90, Math.max(0, Math.round(trayEggs)));
    if (c !== this.cageCount) {
      this.cageCount = c;
      this.inCage.count = c;
      for (let i = 0; i < c; i++) this.placeCageEgg(i);
      this.inCage.instanceMatrix.needsUpdate = true;
    }
    if (t !== this.trayCount) {
      this.trayCount = t;
      this.inTray.count = t;
      for (let i = 0; i < t; i++) this.placeTrayEgg(i);
      this.inTray.instanceMatrix.needsUpdate = true;
    }
  }

  private placeCageEgg(i: number) {
    // telur menggelinding ke sisi depan karena lantai miring
    const r = this.rnd(i + 1, 21);
    const x = -0.92 + (i % 9) * 0.23 + (r - 0.5) * 0.06;
    const z = 0.28 + Math.floor(i / 9) * 0.05 + (this.rnd(i + 3, 5) - 0.5) * 0.04;
    const y = this.floorY + 0.04 - z * this.tilt;
    this.q.setFromEuler(this.e.set(0, r * 6.28, 0));
    this.s.set(0.021, 0.026, 0.021);
    this.m.compose(this.v.set(x, y, z), this.q, this.s);
    this.inCage.setMatrixAt(i, this.m);
  }

  private placeTrayEgg(i: number) {
    // susunan grid 6 kolom × baris ke belakang
    const col = i % 6;
    const row = Math.floor(i / 6);
    const x = this.trayOrigin.x - 0.24 + col * 0.096;
    const z = this.trayOrigin.z + 0.13 - row * 0.072;
    const r = this.rnd(i + 7, 33);
    this.q.setFromEuler(this.e.set((r - 0.5) * 0.5, r * 6.28, (r - 0.5) * 0.5));
    this.s.set(0.02, 0.025, 0.02);
    this.m.compose(this.v.set(x, this.trayOrigin.y + 0.025, z), this.q, this.s);
    this.inTray.setMatrixAt(i, this.m);
  }

  private rnd(a: number, b: number) {
    const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
    return x - Math.floor(x);
  }
}
