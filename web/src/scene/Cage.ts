import * as THREE from 'three';
import {
  PALETTE,
  blobShadowTexture,
  concreteSurface,
  makeBox,
  speckleTexture,
  std,
  surfaceMat,
  woodSurface,
} from './materials';

export type CageAnchor = 'feeder' | 'drinker' | 'eggTray' | 'manureTray' | 'door';

/**
 * Kandang baterai satu tingkat + meja kayu. Semua ukuran meter, mengacu
 * kandang nyata (120×60×180 cm untuk 30–40 ekor) yang diperkecil agar
 * muat di frame kamera.
 */
export class Cage {
  group = new THREE.Group();
  door = new THREE.Group();
  width = 2.3;
  depth = 1.15;
  height = 0.82;
  baseY = 1.0; // permukaan lantai kandang

  private feedSurface!: THREE.Mesh;
  private waterSurface!: THREE.Mesh;
  private manureMound!: THREE.Mesh;
  private manureTray!: THREE.Group;
  private hitboxes = new Map<CageAnchor, THREE.Mesh>();
  private doorAngle = 0;
  private doorTarget = 0;
  // Nampan kotoran selalu agak tertarik keluar: kalau tersembunyi di bawah
  // meja, sinar klik tertahan egg tray/pintu dan pemain tidak bisa bersihkan.
  // 0,55 m cukup supaya bibir depan nampan lewat dari tepi papan meja (0,75 m)
  // dan terlihat dari kamera atas — dengan 0,4 bibirnya masih terpotong papan.
  private trayOut = 0.55;
  private trayTarget = 0.55;

  constructor() {
    this.buildTable();
    this.buildFrame();
    this.buildFloor();
    this.buildPanels();
    this.buildFeeder();
    this.buildDrinker();
    this.buildEggTray();
    this.buildManureTray();
    this.buildDoor();
    this.buildHitboxes();
    this.buildSign();
  }

  private buildTable() {
    const wood = surfaceMat(woodSurface(PALETTE.woodLight, PALETTE.wood), '#ffffff', { roughness: 0.7 });
    const top = makeBox(2.62, 0.07, 1.5, wood, 0, 0.945, 0);
    top.receiveShadow = true;
    this.group.add(top);
    const legMat = surfaceMat(woodSurface(PALETTE.wood, PALETTE.woodDark), '#ffffff', { roughness: 0.75 });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.group.add(makeBox(0.08, 0.92, 0.08, legMat, sx * 1.2, 0.46, sz * 0.64));
      }
    }
    // palang bawah meja
    this.group.add(makeBox(2.3, 0.05, 0.05, legMat, 0, 0.24, 0.64));
    this.group.add(makeBox(2.3, 0.05, 0.05, legMat, 0, 0.24, -0.64));
  }

  private wireGrid(w: number, h: number, stepX = 0.09, stepY = 0.1) {
    const nx = Math.max(2, Math.round(w / stepX));
    const ny = Math.max(2, Math.round(h / stepY));
    const count = nx + ny;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = std(PALETTE.white, { metalness: 0.55, roughness: 0.38 });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const m = new THREE.Matrix4();
    let i = 0;
    for (let k = 0; k < nx; k++) {
      const x = -w / 2 + (w * (k + 0.5)) / nx;
      m.compose(new THREE.Vector3(x, 0, 0), new THREE.Quaternion(), new THREE.Vector3(0.009, h, 0.009));
      mesh.setMatrixAt(i++, m);
    }
    for (let k = 0; k < ny; k++) {
      const y = -h / 2 + (h * (k + 0.5)) / ny;
      m.compose(new THREE.Vector3(0, y, 0), new THREE.Quaternion(), new THREE.Vector3(w, 0.009, 0.009));
      mesh.setMatrixAt(i++, m);
    }
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    return mesh;
  }

  private buildFrame() {
    const white = std(PALETTE.white, { roughness: 0.65 });
    const W = this.width;
    const D = this.depth;
    const H = this.height;
    const y = this.baseY;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.group.add(makeBox(0.055, H, 0.055, white, (sx * W) / 2, y + H / 2, (sz * D) / 2));
      }
    }
    // rail atas + bawah memanjang
    for (const sz of [-1, 1]) {
      this.group.add(makeBox(W + 0.06, 0.05, 0.05, white, 0, y + H, (sz * D) / 2));
      this.group.add(makeBox(W + 0.06, 0.05, 0.05, white, 0, y + 0.03, (sz * D) / 2));
    }
    for (const sx of [-1, 1]) {
      this.group.add(makeBox(0.05, 0.05, D, white, (sx * W) / 2, y + H, 0));
    }
    // atap papan (biar teduh, warna kayu terang)
    const roof = surfaceMat(woodSurface(PALETTE.woodLight, PALETTE.wood), '#ffffff', { roughness: 0.72 });
    const roofMesh = makeBox(W + 0.12, 0.04, D + 0.12, roof, 0, y + H + 0.04, 0);
    this.group.add(roofMesh);
  }

  private buildFloor() {
    const floorMat = surfaceMat(concreteSurface(2), '#ffffff', { roughness: 0.92 });
    const floor = makeBox(this.width - 0.02, 0.035, this.depth - 0.02, floorMat, 0, this.baseY, 0);
    // kemiringan 10–20° di kandang nyata; di game cukup 3° agar telur menggelinding
    floor.rotation.x = 0.05;
    this.group.add(floor);

    // sekat kawat ringan supaya tidak terlihat kosong
    const wire = this.wireGrid(this.width, this.depth, 0.5, 0.5);
    wire.rotation.x = -Math.PI / 2;
    wire.position.set(0, this.baseY + 0.025, 0);
    wire.visible = false;
    this.group.add(wire);

    // jerami tipis di atas lantai
    const straw = new THREE.Mesh(
      new THREE.PlaneGeometry(this.width - 0.08, this.depth - 0.08),
      std(PALETTE.straw, { roughness: 1, map: speckleTexture(PALETTE.straw, ['#d8b877', '#f0dcae'], 3) })
    );
    straw.rotation.x = -Math.PI / 2 + 0.05;
    straw.position.set(0, this.baseY + 0.022, 0);
    straw.receiveShadow = true;
    this.group.add(straw);
  }

  private buildPanels() {
    const wood = surfaceMat(woodSurface(PALETTE.woodLight, PALETTE.wood), '#ffffff', { roughness: 0.74 });
    // dinding belakang: papan kayu setinggi 55 cm + kawat di atasnya
    const back = makeBox(this.width, 0.5, 0.03, wood, 0, this.baseY + 0.25, -this.depth / 2);
    this.group.add(back);
    const backWire = this.wireGrid(this.width, this.height - 0.5, 0.1, 0.11);
    backWire.position.set(0, this.baseY + 0.5 + (this.height - 0.5) / 2, -this.depth / 2);
    this.group.add(backWire);

    // dinding samping: papan bawah + kawat
    for (const sx of [-1, 1]) {
      const side = makeBox(0.03, 0.42, this.depth, wood, (sx * this.width) / 2, this.baseY + 0.21, 0);
      this.group.add(side);
      const w = this.wireGrid(this.depth, this.height - 0.42, 0.1, 0.11);
      w.rotation.y = Math.PI / 2;
      w.position.set((sx * this.width) / 2, this.baseY + 0.42 + (this.height - 0.42) / 2, 0);
      this.group.add(w);
    }

    // dinding depan kanan (sisi pintu) — kawat, sisanya pintu
    const frontRight = this.wireGrid(0.55, this.height, 0.1, 0.11);
    frontRight.position.set(this.width / 2 - 0.275, this.baseY + this.height / 2, this.depth / 2);
    this.group.add(frontRight);
  }

  private buildFeeder() {
    const metal = std(PALETTE.metal, { metalness: 0.45, roughness: 0.45 });
    const g = new THREE.Group();
    g.position.set(-0.2, this.baseY + 0.06, -this.depth / 2 + 0.13);
    // palung: dinding tipis 3 sisi
    g.add(makeBox(1.25, 0.09, 0.03, metal, 0, 0, 0.09));
    g.add(makeBox(1.25, 0.09, 0.03, metal, 0, 0, -0.09));
    g.add(makeBox(0.03, 0.09, 0.2, metal, -0.61, 0, 0));
    g.add(makeBox(0.03, 0.09, 0.2, metal, 0.61, 0, 0));
    g.add(makeBox(1.25, 0.02, 0.2, metal, 0, -0.045, 0));

    const feedMat = std(PALETTE.feed, { roughness: 1, map: speckleTexture(PALETTE.feed, ['#b98f3f', '#e3c176', '#a37c30'], 5) });
    this.feedSurface = makeBox(1.19, 1, 0.17, feedMat, 0, -0.04, 0);
    this.feedSurface.castShadow = false;
    g.add(this.feedSurface);
    this.setFeederFill(0.6);

    g.userData.anchor = 'feeder';
    this.group.add(g);
  }

  private buildDrinker() {
    const metal = std(PALETTE.metal, { metalness: 0.5, roughness: 0.4 });
    const g = new THREE.Group();
    g.position.set(this.width / 2 - 0.32, this.baseY + 0.02, this.depth / 2 - 0.3);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.04, 12), metal);
    base.position.y = 0.02;
    base.castShadow = true;
    g.add(base);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.13, 0.1, 12, 1, true), metal);
    bowl.position.y = 0.09;
    bowl.castShadow = true;
    g.add(bowl);
    const dome = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.08, 12), metal);
    dome.position.y = 0.17;
    dome.castShadow = true;
    g.add(dome);

    // botol air putih di atas
    const bottleMat = std('#e9f2f4', { transparent: true, opacity: 0.55, roughness: 0.25, metalness: 0.1 });
    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.26, 12), bottleMat);
    bottle.position.y = 0.33;
    bottle.castShadow = true;
    g.add(bottle);
    const bottleWater = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.1, 0.26, 12),
      std(PALETTE.water, { transparent: true, opacity: 0.55, roughness: 0.2 })
    );
    bottleWater.position.y = 0.33;
    g.add(bottleWater);

    this.waterSurface = new THREE.Mesh(
      new THREE.CircleGeometry(0.135, 16),
      std(PALETTE.water, { transparent: true, opacity: 0.8, roughness: 0.15, metalness: 0.1 })
    );
    this.waterSurface.rotation.x = -Math.PI / 2;
    this.waterSurface.position.y = 0.075;
    g.add(this.waterSurface);
    this.setDrinkerFill(0.6);

    g.userData.anchor = 'drinker';
    this.group.add(g);
  }

  private buildEggTray() {
    const g = new THREE.Group();
    g.position.set(0.72, 0.965, this.depth / 2 + 0.16);
    const wood = surfaceMat(woodSurface(PALETTE.wood, PALETTE.woodDark), '#ffffff', { roughness: 0.72 });
    // nampan kayu rendah
    g.add(makeBox(0.66, 0.02, 0.44, wood, 0, 0, 0));
    g.add(makeBox(0.66, 0.06, 0.02, wood, 0, 0.03, 0.21));
    g.add(makeBox(0.66, 0.06, 0.02, wood, 0, 0.03, -0.21));
    g.add(makeBox(0.02, 0.06, 0.44, wood, 0.32, 0.03, 0));
    g.add(makeBox(0.02, 0.06, 0.44, wood, -0.32, 0.03, 0));
    // rak penyangga
    g.add(makeBox(0.7, 0.03, 0.05, std(PALETTE.woodDark), 0, -0.03, 0.2));
    g.userData.anchor = 'eggTray';
    this.group.add(g);
  }

  private buildManureTray() {
    const g = new THREE.Group();
    // Nampan digantung di bawah meja, bukan menempel di bawah lantai: kalau
    // terlalu tinggi nampan tertutup papan meja dan tidak bisa diklik.
    const y = this.baseY - 0.30;
    // Nampan ditarik sedikit keluar (0,3 m) supaya bibir depannya terlihat
    // dari kamera atas; kalau tersembunyi di bawah papan meja, tidak bisa diklik.
    g.position.set(0, y, 0.30);
    const mat = std(PALETTE.metalDark, { metalness: 0.4, roughness: 0.6 });
    g.add(makeBox(this.width - 0.1, 0.02, this.depth - 0.1, mat, 0, 0, 0));
    g.add(makeBox(this.width - 0.1, 0.05, 0.02, mat, 0, 0.025, this.depth / 2 - 0.05));
    g.add(makeBox(this.width - 0.1, 0.05, 0.02, mat, 0, 0.025, -this.depth / 2 + 0.05));
    // pegangan depan supaya jelas ini nampan yang bisa ditarik
    g.add(makeBox(0.28, 0.025, 0.025, std(PALETTE.wood, { roughness: 0.8 }), 0, 0.045, this.depth / 2 - 0.02));
    const manureMat = std(PALETTE.manure, { roughness: 1, map: speckleTexture(PALETTE.manure, ['#5f5232', '#8b7a52'], 9) });
    this.manureMound = makeBox(this.width - 0.35, 1, this.depth - 0.35, manureMat, 0, 0.02, 0);
    this.manureMound.castShadow = false;
    g.add(this.manureMound);
    this.group.add(g);
    this.manureTray = g;
    this.setManure(0.6);
    g.userData.anchor = 'manureTray';

    // hitbox hanya di bibir depan nampan yang benar-benar terlihat. Kotak
    // besar selebar kandang akan bertabrakan dengan egg tray di layar, jadi
    // klik ke nampan malah memanen telur.
    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(this.width - 0.3, 0.3, 0.24),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hit.position.set(0, 0.02, 0.36);
    hit.userData.action = 'manureTray';
    this.hitboxes.set('manureTray', hit);
    g.add(hit);
  }

  private buildDoor() {
    // pintu kawat di depan kiri, engsel di sisi kiri
    const W = 1.62;
    const H = this.height - 0.06;
    const pivotX = -this.width / 2 + 0.03;
    this.door.position.set(pivotX, this.baseY + 0.03, this.depth / 2);
    const pivot = new THREE.Group();
    pivot.position.set(W / 2, H / 2, 0);
    const frame = std(PALETTE.white, { metalness: 0.2, roughness: 0.6 });
    pivot.add(makeBox(W, 0.04, 0.04, frame, 0, H / 2, 0));
    pivot.add(makeBox(W, 0.04, 0.04, frame, 0, -H / 2, 0));
    pivot.add(makeBox(0.04, H, 0.04, frame, -W / 2, 0, 0));
    pivot.add(makeBox(0.04, H, 0.04, frame, W / 2, 0, 0));
    const wire = this.wireGrid(W, H, 0.11, 0.11);
    pivot.add(wire);
    // kait kecil
    pivot.add(makeBox(0.06, 0.03, 0.05, std(PALETTE.metalDark, { metalness: 0.6 }), W / 2 - 0.06, 0, 0.03));
    this.door.add(pivot);
    this.group.add(this.door);
  }

  private buildHitboxes() {
    const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    const add = (anchor: CageAnchor, w: number, h: number, d: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.userData.action = anchor;
      this.hitboxes.set(anchor, m);
      this.group.add(m);
    };
    add('feeder', 1.5, 0.35, 0.4, -0.2, this.baseY + 0.15, -this.depth / 2 + 0.16);
    add('drinker', 0.45, 0.55, 0.45, this.width / 2 - 0.32, this.baseY + 0.28, this.depth / 2 - 0.3);
    add('eggTray', 0.72, 0.2, 0.5, 0.72, this.baseY + 0.03, this.depth / 2 + 0.16);
    add('door', 1.62, this.height, 0.12, -this.width / 2 + 0.84, this.baseY + this.height / 2, this.depth / 2 + 0.02);
  }

  private buildSign() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 72;
    const g = c.getContext('2d')!;
    g.fillStyle = '#f3efe6';
    g.fillRect(0, 0, 256, 72);
    g.strokeStyle = '#8f5f33';
    g.lineWidth = 6;
    g.strokeRect(3, 3, 250, 66);
    g.fillStyle = '#4a3a26';
    const signText = 'KANDANG PUYUH';
    // 34 px terlalu lebar untuk kanvas 256 px → teks terpotong "KANDANG PUY".
    let signSize = 34;
    for (; signSize > 16; signSize -= 2) {
      g.font = `bold ${signSize}px system-ui, sans-serif`;
      if (g.measureText(signText).width <= 232) break;
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(signText, 128, 38);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.175), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    sign.position.set(0, this.baseY + this.height + 0.16, this.depth / 2 + 0.01);
    this.group.add(sign);
    const postMat = std(PALETTE.woodDark);
    this.group.add(makeBox(0.03, 0.2, 0.03, postMat, -0.2, this.baseY + this.height + 0.08, this.depth / 2));
    this.group.add(makeBox(0.03, 0.2, 0.03, postMat, 0.2, this.baseY + this.height + 0.08, this.depth / 2));

    // bayangan kontak di lantai
    const blob = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 2.4),
      new THREE.MeshBasicMaterial({ map: blobShadowTexture(), transparent: true, depthWrite: false, opacity: 0.9 })
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.012;
    this.group.add(blob);
  }

  // ---- state visual -------------------------------------------------------
  setFeederFill(t: number) {
    const h = Math.max(0.004, 0.055 * THREE.MathUtils.clamp(t, 0, 1));
    this.feedSurface.scale.y = h;
    this.feedSurface.position.y = -0.035 + h / 2;
  }

  setDrinkerFill(t: number) {
    this.waterSurface.visible = t > 0.02;
    const s = 0.35 + 0.65 * THREE.MathUtils.clamp(t, 0, 1);
    this.waterSurface.scale.setScalar(s);
  }

  setManure(kg: number) {
    const t = THREE.MathUtils.clamp(kg / 3, 0, 1);
    const h = Math.max(0.001, 0.06 * t);
    this.manureMound.scale.y = h;
    this.manureMound.position.y = 0.015 + h / 2;
    this.manureMound.visible = kg > 0.02;
  }

  openDoor(open: boolean) {
    this.doorTarget = open ? -1.15 : 0;
    this.trayTarget = open ? 0.78 : 0.55;
  }

  update(dt: number) {
    this.doorAngle += (this.doorTarget - this.doorAngle) * Math.min(1, dt * 6);
    this.door.rotation.y = this.doorAngle;
    this.trayOut += (this.trayTarget - this.trayOut) * Math.min(1, dt * 5);
    this.manureTray.position.z = this.trayOut;
  }

  /** Titik tengah sebuah anchor (untuk kamera/label). */
  anchorWorld(anchor: CageAnchor, out = new THREE.Vector3()) {
    const m = this.hitboxes.get(anchor);
    if (!m) return out.copy(this.group.position);
    m.updateWorldMatrix(true, false);
    return m.getWorldPosition(out);
  }

  get pickables(): THREE.Object3D[] {
    return [...this.hitboxes.values(), this.door];
  }
}
