import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PALETTE, concreteSurface, soilSurface, std, surfaceMat } from './materials';

type SkyPalette = { top: THREE.Color; bottom: THREE.Color; sun: THREE.Color; sunI: number; hemiI: number };

const PALETTES: Record<string, SkyPalette> = {
  malam: { top: new THREE.Color('#0b1626'), bottom: new THREE.Color('#1b2a3c'), sun: new THREE.Color('#9fb6d8'), sunI: 0.25, hemiI: 0.35 },
  subuh: { top: new THREE.Color('#7f9dc0'), bottom: new THREE.Color('#e8cdb4'), sun: new THREE.Color('#ffcf9a'), sunI: 1.1, hemiI: 0.6 },
  pagi: { top: new THREE.Color('#8fbbe0'), bottom: new THREE.Color('#cfe2ea'), sun: new THREE.Color('#fff2d8'), sunI: 2.2, hemiI: 0.85 },
  siang: { top: new THREE.Color('#74a9d8'), bottom: new THREE.Color('#d6e6ec'), sun: new THREE.Color('#fffaf0'), sunI: 2.6, hemiI: 1.0 },
  sore: { top: new THREE.Color('#89a6c9'), bottom: new THREE.Color('#eccfa8'), sun: new THREE.Color('#ffbf80'), sunI: 1.8, hemiI: 0.7 },
};

/** true kalau WebGL dijalankan rasterizer software (tanpa GPU). */
function detectSoftwareGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = (probe.getContext('webgl2') || probe.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return true;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    const lose = gl.getExtension('WEBGL_lose_context');
    lose?.loseContext();
    return /swiftshader|llvmpipe|softwarerasterizer|software/i.test(gpu);
  } catch {
    return false;
  }
}

/** Dunia: renderer, kamera, langit, tanah, cuaca, siklus siang-malam. */
export class World {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  sun = new THREE.DirectionalLight('#fff2d8', 2.2);
  private hemi: THREE.HemisphereLight;
  private fill: THREE.DirectionalLight;
  private lamp: THREE.PointLight;
  private sky: THREE.Mesh;
  private skyUniforms: {
    top: { value: THREE.Color };
    bottom: { value: THREE.Color };
    sunDir: { value: THREE.Vector3 };
    sunColor: { value: THREE.Color };
    sunI: { value: number };
  };
  private rain: THREE.LineSegments;
  private rainData: Float32Array;
  private rainCount = 420;
  private weatherKind: 'cerah' | 'panas' | 'hujan' = 'cerah';
  private weatherMix = 0;
  private fog: THREE.Fog;
  /** true kalau WebGL jalan di rasterizer software (tanpa GPU). */
  softwareGL = false;

  constructor(private canvas: HTMLCanvasElement) {
    // Deteksi renderer software SEBELUM membuat renderer: MSAA (antialias)
    // di SwiftShader/llvmpipe memakan waktu frame berkali-kali lipat.
    this.softwareGL = detectSoftwareGL();
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.softwareGL,
      powerPreference: 'high-performance',
    });

    this.renderer.setPixelRatio(this.softwareGL ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.softwareGL;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.08, 220);
    this.camera.position.set(3.15, 2.55, 3.95);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, 1.28, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.enablePan = false;
    this.controls.minDistance = 2.2;
    this.controls.maxDistance = 8.5;
    this.controls.minPolarAngle = 0.35;
    this.controls.maxPolarAngle = 1.44;
    this.controls.rotateSpeed = 0.6;

    this.fog = new THREE.Fog('#e6eef0', 22, 55);
    this.scene.fog = this.fog;

    this.hemi = new THREE.HemisphereLight('#dfeeff', '#b08a5c', 0.85);
    this.scene.add(this.hemi);

    // cahaya isi dari sisi berlawanan matahari: memisahkan bidang gelap tanpa
    // menghapus kontras bayangan utama
    this.fill = new THREE.DirectionalLight('#cfe0f2', 0.22);
    this.fill.position.set(-6, 3.5, -5);
    this.scene.add(this.fill);

    this.sun.position.set(5, 9, 6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -5;
    this.sun.shadow.camera.right = 5;
    this.sun.shadow.camera.top = 5;
    this.sun.shadow.camera.bottom = -5;
    this.sun.shadow.camera.near = 0.5;
    this.sun.shadow.camera.far = 30;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.015;
    this.scene.add(this.sun, this.sun.target);

    // lampu gantung hangat untuk malam
    this.lamp = new THREE.PointLight('#ffd39a', 0, 9, 2);
    this.lamp.position.set(0, 2.7, 0.9);
    this.scene.add(this.lamp);

    this.skyUniforms = {
      top: { value: new THREE.Color(PALETTE.skyTop) },
      bottom: { value: new THREE.Color(PALETTE.skyBottom) },
      sunDir: { value: new THREE.Vector3(0.4, 0.6, 0.5).normalize() },
      sunColor: { value: new THREE.Color('#fff0d0') },
      sunI: { value: 1 },
    };
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(90, 32, 20),
      new THREE.ShaderMaterial({
        uniforms: this.skyUniforms,
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader: `
          varying vec3 vDir;
          void main(){
            vDir = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 top;
          uniform vec3 bottom;
          uniform vec3 sunDir;
          uniform vec3 sunColor;
          uniform float sunI;
          varying vec3 vDir;
          void main(){
            vec3 d = normalize(vDir);
            float h = clamp(d.y, -1.0, 1.0);
            vec3 sky = mix(bottom, top, smoothstep(-0.02, 0.2, h));
            // kabut tipis di kaki langit
            sky = mix(sky, bottom, pow(1.0 - clamp(h, 0.0, 1.0), 6.0) * 0.2);
            // piringan matahari + glow
            float sd = max(dot(d, normalize(sunDir)), 0.0);
            sky += sunColor * pow(sd, 10.0) * 0.28 * sunI;
            sky += sunColor * pow(sd, 480.0) * 3.0 * sunI;
            gl_FragColor = vec4(sky, 1.0);
          }
        `,
      })
    );
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);

    this.scene.environment = this.softwareGL ? null : this.buildEnvironment();
    this.scene.environmentIntensity = 0.5;

    this.buildGround();
    this.buildProps();

    const positions = new Float32Array(this.rainCount * 6);
    for (let i = 0; i < this.rainCount; i++) this.resetDrop(positions, i, Math.random());
    this.rainData = positions;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.rain = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({ color: '#b8d4e6', transparent: true, opacity: 0.55 })
    );
    this.rain.visible = false;
    this.rain.frustumCulled = false;
    this.scene.add(this.rain);

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** Peta lingkungan kecil (gradasi langit) untuk pantulan PBR — bukan file HDR. */
  private buildEnvironment(): THREE.Texture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#9dc2e2');
    grad.addColorStop(0.46, '#e8eef1');
    grad.addColorStop(0.52, '#d8cdb6');
    grad.addColorStop(1, '#8d7a58');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 256);
    const glow = g.createRadialGradient(330, 96, 4, 330, 96, 90);
    glow.addColorStop(0, 'rgba(255,244,220,0.95)');
    glow.addColorStop(1, 'rgba(255,244,220,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 512, 256);

    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = pmrem.fromEquirectangular(tex).texture;
    pmrem.dispose();
    tex.dispose();
    return env;
  }

  private buildGround() {
    const soil = soilSurface(26);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(70, 70, 1, 1),
      surfaceMat(soil, '#ffffff', { roughness: 1, metalness: 0 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // halaman beton di bawah kandang
    const concrete = concreteSurface(4);
    const yard = new THREE.Mesh(
      new THREE.CircleGeometry(4.2, 40),
      surfaceMat(concrete, '#ffffff', { roughness: 0.95, metalness: 0 })
    );
    yard.rotation.x = -Math.PI / 2;
    yard.position.y = 0.005;
    yard.receiveShadow = true;
    this.scene.add(yard);
  }

  private buildProps() {
    // rumput liar & semak low-poly di sekitar — dibatasi jumlahnya
    const tuftGeo = new THREE.ConeGeometry(0.06, 0.22, 4);
    const tuftMat = std('#8fa55a', { roughness: 1 });
    const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, 90);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const s = new THREE.Vector3();
    let n = 0;
    let seed = 99;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 240 && n < 90; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 4.4 + rnd() * 10;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (Math.abs(x) < 2 && Math.abs(z) < 3) continue;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
      s.setScalar(0.7 + rnd() * 1.1);
      m.compose(v.set(x, 0.09 * s.y, z), q, s);
      tufts.setMatrixAt(n++, m);
    }
    tufts.count = n;
    tufts.castShadow = true;
    this.scene.add(tufts);

    // kerikil lepas di halaman
    const stoneGeo = new THREE.DodecahedronGeometry(0.055, 0);
    const stones = new THREE.InstancedMesh(stoneGeo, std('#a4977f', { roughness: 0.95 }), 34);
    for (let i = 0; i < 34; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 1.4 + rnd() * 2.4;
      const sc = 0.5 + rnd() * 1.3;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
      s.set(sc * 1.2, sc * 0.6, sc);
      m.compose(v.set(Math.cos(a) * r, 0.02, Math.sin(a) * r * 0.8), q, s);
      stones.setMatrixAt(i, m);
    }
    stones.castShadow = true;
    stones.receiveShadow = true;
    this.scene.add(stones);

    const bushMat = std('#7f9450', { roughness: 0.95 });
    const bushGeo = new THREE.IcosahedronGeometry(1, 0);
    const bushes: [number, number, number][] = [
      [-6.5, 0.5, -5.5],
      [7.2, 0.45, -6.2],
      [-8.2, 0.4, 4.5],
    ];
    for (const [x, y, z] of bushes) {
      const b = new THREE.Mesh(bushGeo, bushMat);
      b.position.set(x, y, z);
      b.scale.set(1.5, 1.1, 1.4);
      b.castShadow = true;
      this.scene.add(b);
    }

    // pagar kayu rendah di belakang
    const postMat = std(PALETTE.wood, { roughness: 0.9 });
    const railMat = std(PALETTE.woodLight, { roughness: 0.9 });
    for (let i = -5; i <= 5; i++) {
      const x = i * 1.5;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.0, 0.09), postMat);
      post.position.set(x, 0.5, -9.5);
      post.castShadow = true;
      this.scene.add(post);
    }
    for (const y of [0.4, 0.78]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.08, 0.05), railMat);
      rail.position.set(0, y, -9.5);
      rail.castShadow = true;
      this.scene.add(rail);
    }
  }

  setWeather(kind: 'cerah' | 'panas' | 'hujan') {
    this.weatherKind = kind;
  }

  setClock(hour: number) {
    // palet berdasar jam
    let a: SkyPalette;
    let b: SkyPalette;
    let t: number;
    const h = ((hour % 24) + 24) % 24;
    if (h < 5 || h >= 21) {
      a = PALETTES.malam;
      b = PALETTES.malam;
      t = 0;
    } else if (h < 7) {
      a = PALETTES.malam;
      b = PALETTES.subuh;
      t = (h - 5) / 2;
    } else if (h < 10) {
      a = PALETTES.subuh;
      b = PALETTES.pagi;
      t = (h - 7) / 3;
    } else if (h < 15) {
      a = PALETTES.pagi;
      b = PALETTES.siang;
      t = (h - 10) / 5;
    } else if (h < 18) {
      a = PALETTES.siang;
      b = PALETTES.sore;
      t = (h - 15) / 3;
    } else {
      a = PALETTES.sore;
      b = PALETTES.malam;
      t = (h - 18) / 3;
    }
    this.skyUniforms.top.value.copy(a.top).lerp(b.top, t);
    this.skyUniforms.bottom.value.copy(a.bottom).lerp(b.bottom, t);
    this.sun.color.copy(a.sun).lerp(b.sun, t);
    this.sun.intensity = THREE.MathUtils.lerp(a.sunI, b.sunI, t);
    this.hemi.intensity = THREE.MathUtils.lerp(a.hemiI, b.hemiI, t);
    const night = h < 6 || h > 19.5;
    this.lamp.intensity = night ? 14 : 0;

    // posisi matahari
    const ang = ((h - 6) / 24) * Math.PI * 2;
    const elev = Math.sin(ang);
    this.sun.position.set(Math.cos(ang) * 8, Math.max(0.8, elev * 10), 5.5);

    this.skyUniforms.sunColor.value.copy(this.sun.color);
    this.skyUniforms.sunI.value = night ? 0.15 : THREE.MathUtils.clamp(this.sun.intensity / 2.2, 0.2, 1.4);
    this.skyUniforms.sunDir.value.copy(this.sun.position).normalize();
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  private resetDrop(arr: Float32Array, i: number, yStart: number) {
    const x = (Math.random() - 0.5) * 18;
    const z = (Math.random() - 0.5) * 18;
    const y = yStart * 9 + 1.2;
    const o = i * 6;
    arr[o] = x;
    arr[o + 1] = y;
    arr[o + 2] = z;
    arr[o + 3] = x;
    arr[o + 4] = y + 0.35;
    arr[o + 5] = z;
  }

  update(dt: number) {
    // transisi cuaca halus
    const target = this.weatherKind === 'hujan' ? 1 : 0;
    this.weatherMix += (target - this.weatherMix) * Math.min(1, dt * 1.2);
    this.rain.visible = this.weatherMix > 0.02;
    (this.rain.material as THREE.LineBasicMaterial).opacity = 0.55 * this.weatherMix;
    if (this.rain.visible) {
      for (let i = 0; i < this.rainCount; i++) {
        const o = i * 6;
        const dy = 7.5 * dt;
        this.rainData[o + 1] -= dy;
        this.rainData[o + 4] -= dy;
        if (this.rainData[o + 1] < 0.05) this.resetDrop(this.rainData, i, 1);
      }
      (this.rain.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }
    if (this.weatherKind === 'panas') {
      this.fog.color.set('#f4e3c8');
      this.fog.near = 16;
      this.fog.far = 46;
    } else if (this.weatherKind === 'hujan') {
      this.fog.color.set('#c9d6dd');
      this.fog.near = 11;
      this.fog.far = 34;
    } else {
      this.fog.color.set('#e6eef0');
      this.fog.near = 22;
      this.fog.far = 55;
    }
    this.controls.update();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
