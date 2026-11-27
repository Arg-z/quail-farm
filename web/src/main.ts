import './style.css';
import * as THREE from 'three';
import { Cage } from './scene/Cage';
import { Eggs } from './scene/Eggs';
import { Particles, type BurstKind } from './scene/Particles';
import { Quails } from './scene/Quails';
import { World } from './scene/World';
import { Hud, type Speed } from './ui/Hud';
import { WEATHER_TEXT } from './ui/format';
import { Api, ApiError } from './net/api';
import { createDemoState, demoAct, demoTick } from './net/demo';
import type { Action, GameEvent, GameState } from './types';
import { Sfx } from './audio';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud') as HTMLElement;

const world = new World(canvas);
const cage = new Cage();
world.scene.add(cage.group);
const quails = new Quails();
world.scene.add(quails.group);
const eggs = new Eggs();
world.scene.add(eggs.group);
const particles = new Particles();
world.scene.add(particles.group);

const api = new Api();
const sfx = new Sfx();

let mode: 'online' | 'demo' = 'demo';
let state: GameState = createDemoState();
let gameId = '';
let speed: Speed = 1;
let aliveSig = '';
let prevEggPrice = state.market.eggPricePerKg;
// Urutan request: respons yang datang terlambat (tick lama) tidak boleh
// menimpa state yang lebih baru dari aksi.
let reqSeq = 0;
let appliedSeq = 0;
// Posisi terakhir puyuh yang hilang dari state: applyVisual menangkapnya
// sebelum sync menghapus burungnya, dipakai partikel kematian.
const deathPositions = new Map<string, THREE.Vector3>();

const hud = new Hud(hudRoot, { onAction: (a) => void act(a), onSpeed: (s) => setSpeed(s) });

// ---------------------------------------------------------------------------
// boot: sambung ke /api. Kalau gagal → mode demo (banner merah WAJIB muncul).
// Game lama hanya dibuang kalau server bilang 404 (hilang). Kalau gagal karena
// jaringan, progres di localStorage JANGAN ditimpa game baru.
// ---------------------------------------------------------------------------
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
let connecting = false;
let hadOnline = false;
let offlineNotified = false;
// Satu tick yang telat (halaman sempat stall) tidak boleh langsung memunculkan
// banner "server offline". Beri tenggang 5 detik; kalau tetap putus baru tampil.
let offlineTimer: number | null = null;

function clearOfflineTimer() {
  if (offlineTimer !== null) {
    clearTimeout(offlineTimer);
    offlineTimer = null;
  }
}

/** Tampilkan status putus; kalau masih punya state server, tunggu 5 detik dulu. */
function markOffline(demo: boolean) {
  if (demo) {
    clearOfflineTimer();
    hud.setStatus('offline', api.version, true);
    return;
  }
  if (offlineTimer !== null) return;
  offlineTimer = window.setTimeout(() => {
    offlineTimer = null;
    if (api.status === 'offline') hud.setStatus('offline', api.version, false);
  }, 5000);
}

async function connect(attempts = 3): Promise<boolean> {
  if (connecting) return mode === 'online';
  connecting = true;
  // Saat sudah online, percobaan sambung ulang di latar belakang tidak perlu
  // menutup layar dengan banner "Menyambung ke server".
  if (mode !== 'online') hud.setStatus('connecting', api.version);
  let lastErr: unknown = null;
  for (let i = 0; i < attempts; i++) {
    try {
      const health = await api.health();
      const stored = localStorage.getItem('quailFarm.gameId');
      let id = gameId;
      if (stored) {
        try {
          state = await api.getGame(stored);
          id = stored;
        } catch (err) {
          if (!(err instanceof ApiError) || err.status !== 404) throw err;
          console.warn('[quail-farm] game lama tidak ada di server, membuat game baru');
          localStorage.removeItem('quailFarm.gameId');
          id = '';
        }
      }
      if (!id) {
        const created = await api.createGame();
        state = created;
        id = created.id;
        localStorage.setItem('quailFarm.gameId', id);
      }
      const reborn = !hadOnline;
      gameId = id;
      mode = 'online';
      hadOnline = true;
      connecting = false;
      offlineNotified = false;
      prevEggPrice = state.market.eggPricePerKg;
      aliveSig = aliveSignature(state);
      applyVisual(state);
      hud.render(state);
      hud.setStatus('online', health.version);
      hud.toast(reborn ? 'Tersambung ke server — permainan dimulai' : 'Tersambung lagi ke server', 'good');
      return true;
    } catch (err) {
      lastErr = err;
      if (i < attempts - 1) await sleep(700 * (i + 1));
    }
  }
  connecting = false;
  // Hanya jatuh ke data contoh kalau belum pernah punya state server. Kalau
  // koneksi putus di tengah permainan, angka terakhir server tetap ditampilkan.
  if (mode !== 'online') {
    state = createDemoState();
    prevEggPrice = state.market.eggPricePerKg;
    aliveSig = aliveSignature(state);
    applyVisual(state);
    hud.render(state);
  }
  markOffline(mode !== 'online');
  if (!offlineNotified) {
    offlineNotified = true;
    hud.toast('Server offline — mencoba lagi…', 'bad');
  }
  console.warn('[quail-farm] /api tidak tersedia', lastErr);
  return false;
}

api.onStatusChange((s) => {
  if (connecting) return; // status antara saat connect() jangan kedip di layar
  if (s === 'online') {
    clearOfflineTimer();
    hud.setStatus('online', api.version);
    return;
  }
  if (s === 'offline') {
    markOffline(mode !== 'online');
    return;
  }
  if (mode !== 'online') hud.setStatus(s, api.version, true);
});

// Selama server mati, coba lagi tiap 5 detik tanpa membuat game baru.
setInterval(() => {
  if (!connecting && api.status === 'offline') void connect(1);
}, 5000);

// ---------------------------------------------------------------------------
// aksi
// ---------------------------------------------------------------------------
async function act(a: Action) {
  if (mode === 'demo') {
    sfx.click();
    const events = demoAct(state, a);
    applyVisual(state);
    hud.render(state);
    reactToAction(a);
    handleEvents(events);
    return;
  }
  try {
    const seq = ++reqSeq;
    const res = await api.action(gameId, a);
    if (seq < appliedSeq) return; // sudah ada state yang lebih baru
    appliedSeq = seq;
    state = res.state;
    applyVisual(state);
    hud.render(state);
    reactToAction(a);
    handleEvents(res.events);
  } catch (err) {
    sfx.error();
    if (err instanceof ApiError) hud.toast(err.message, 'bad');
    else hud.toast('Server tidak menjawab aksi. Coba lagi.', 'bad');
    console.warn('[quail-farm] action gagal', a, err);
  }
}

function setSpeed(s: Speed) {
  speed = s;
  sfx.click();
  hud.syncSpeed(s);
  hud.toast(s === 0 ? 'Permainan dijeda' : `Kecepatan ${s}×`);
}

// ---------------------------------------------------------------------------
// state → scene
// ---------------------------------------------------------------------------
function aliveSignature(st: GameState) {
  return st.quails
    .filter((q) => q.alive)
    .map((q) => q.id)
    .join(',');
}

function applyVisual(st: GameState) {
  const sig = aliveSignature(st);
  if (sig !== aliveSig) {
    const stillAlive = new Set(st.quails.filter((q) => q.alive).map((q) => q.id));
    for (const id of aliveSig ? aliveSig.split(',') : []) {
      if (id && !stillAlive.has(id)) {
        const p = quails.posOf(id);
        if (p) deathPositions.set(id, p);
      }
    }
    aliveSig = sig;
    quails.sync(st.quails);
  }
  cage.setFeederFill(st.feederCapacityGram > 0 ? st.feederGram / st.feederCapacityGram : 0);
  cage.setDrinkerFill(st.drinkerCapacityMl > 0 ? st.drinkerMl / st.drinkerCapacityMl : 0);
  cage.setManure(st.manureKg);
  eggs.set(st.eggsInCage, st.eggsInTray);
  world.setWeather(st.weather.kind);
  world.setClock(st.clock.hour);
  quails.setNight(st.clock.hour);
}

/** Pancarkan partikel di titik p; p bisa kosong kalau puyuh sudah tidak digambar. */
function burstAt(p: THREE.Vector3 | null | undefined, kind: BurstKind) {
  if (p) particles.burst(kind, p);
}

function handleEvents(events: GameEvent[]) {
  if (!events.length) return;
  let eggCount = 0;
  const deaths: Record<string, number> = {};
  for (const ev of events) {
    switch (ev.kind) {
      case 'egg':
        eggCount += ev.count;
        quails.celebrateLay(ev.quailId);
        burstAt(quails.posOf(ev.quailId), 'egg');
        break;
      case 'death':
        deaths[ev.reason] = (deaths[ev.reason] ?? 0) + 1;
        burstAt(deathPositions.get(ev.quailId) ?? quails.posOf(ev.quailId), 'puff');
        break;
      case 'weather':
        hud.toast(`Cuaca berubah: ${WEATHER_TEXT[ev.weather] ?? ev.weather}`);
        break;
      case 'market': {
        const dir = ev.eggPricePerKg > prevEggPrice ? 'naik' : ev.eggPricePerKg < prevEggPrice ? 'turun' : 'tetap';
        prevEggPrice = ev.eggPricePerKg;
        hud.toast(
          dir === 'tetap'
            ? `Harga telur tetap di Rp${ev.eggPricePerKg.toLocaleString('id-ID')}/kg`
            : `Harga telur ${dir} ke Rp${ev.eggPricePerKg.toLocaleString('id-ID')}/kg`
        );
        break;
      }
      case 'message':
        hud.toast(ev.text);
        break;
    }
  }
  // Gabung kematian dalam satu batch: 5 ekor mati jangan jadi 5 toast.
  const deathCount = Object.values(deaths).reduce((a, b) => a + b, 0);
  if (deathCount > 0) {
    sfx.error();
    const reasons = Object.entries(deaths).map(([r, n]) => `${n} ${r}`).join(', ');
    hud.toast(deathCount === 1 ? `Seekor puyuh mati (${reasons})` : `${deathCount} puyuh mati (${reasons})`, 'bad');
  }
  if (eggCount > 0) {
    sfx.egg();
    if (mode === 'demo') hud.toast(`${eggCount} telur baru di kandang`, 'good');
  }
}

function reactToAction(a: Action) {
  switch (a.type) {
    case 'feed':
      sfx.feed();
      particles.burst('feed', cage.anchorWorld('feeder'));
      hud.toast('Pakan diisi ke tempat pakan', 'good');
      break;
    case 'water':
      sfx.water();
      particles.burst('water', cage.anchorWorld('drinker'));
      hud.toast('Air minum diisi', 'good');
      break;
    case 'clean':
      sfx.ok();
      particles.burst('dust', cage.anchorWorld('manureTray'));
      cage.openDoor(true);
      setTimeout(() => cage.openDoor(false), 1400);
      hud.toast('Nampan kotoran dibersihkan', 'good');
      break;
    case 'collectEggs':
      sfx.ok();
      particles.burst('egg', cage.anchorWorld('eggTray'));
      hud.toast('Telur dipindah ke egg tray', 'good');
      break;
    case 'sellEggs':
      sfx.coin();
      particles.burst('spark', cage.anchorWorld('eggTray'));
      break;
    case 'buyFeed':
      sfx.coin();
      break;
    case 'buyQuail': {
      sfx.coin();
      particles.burst('spark', cage.anchorWorld('door'));
      const n = Number((a.payload as { count?: number } | undefined)?.count ?? 0);
      hud.toast(`${n} DOQ baru masuk kandang`, 'good');
      break;
    }
    case 'buyWater':
      sfx.water();
      break;
    case 'upgrade': {
      sfx.ok();
      const t = String((a.payload as { target?: string } | undefined)?.target ?? '');
      const lvl = (state.upgrades as Record<string, number>)[t];
      const label: Record<string, string> = { cage: 'Kandang', feeder: 'Tempat pakan', drinker: 'Tempat minum', eggTray: 'Egg tray' };
      hud.toast(`${label[t] ?? 'Fasilitas'} naik ke Lv ${lvl ?? '?'}`, 'good');
      break;
    }
    case 'cull':
      sfx.click();
      break;
  }
}

// ---------------------------------------------------------------------------
// interaksi pointer: klik vs drag orbit
// ---------------------------------------------------------------------------
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let down: { x: number; y: number; moved: number } | null = null;
let lastHover = 0;
let hoverKey = '';
const doorOpen = { value: false };

function setNdc(clientX: number, clientY: number) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, world.camera);
}

function pick(clientX: number, clientY: number) {
  setNdc(clientX, clientY);
  const bird = quails.pick(raycaster);
  const cageHits = raycaster.intersectObjects(cage.pickables, true).filter((h) => {
    let o: THREE.Object3D | null = h.object;
    while (o) {
      if (o.userData.action) return true;
      o = o.parent;
    }
    return false;
  });
  const cageHit = cageHits[0];
  if (bird && (!cageHit || bird.distance < cageHit.distance)) return { kind: 'bird' as const, bird };
  if (cageHit) {
    let o: THREE.Object3D | null = cageHit.object;
    while (o && !o.userData.action) o = o.parent;
    if (o) return { kind: 'anchor' as const, anchor: o.userData.action as string };
  }
  return null;
}

canvas.addEventListener('pointerdown', (e) => {
  down = { x: e.clientX, y: e.clientY, moved: 0 };
});

canvas.addEventListener('pointerup', (e) => {
  if (!down) return;
  // Klik = pointer tidak bergerak. Jangan pakai durasi: di mesin lambat
  // (renderer software) pointerdown & pointerup bisa berjauhan >0,6 s
  // sehingga klik biasa ikut dibuang sebagai drag.
  const moved = Math.max(down.moved, Math.hypot(e.clientX - down.x, e.clientY - down.y));
  down = null;
  if (moved > 6) return; // itu drag orbit, bukan klik
  const hit = pick(e.clientX, e.clientY);
  if (!hit) {
    hud.showBird(null);
    return;
  }
  if (hit.kind === 'bird') {
    const q = state.quails.find((x) => x.id === hit.bird.id);
    if (q) {
      sfx.chirp();
      hud.showBird(q, e.clientX, e.clientY, hit.bird.id);
    }
    return;
  }
  hud.showBird(null);
  onAnchor(hit.anchor);
});

canvas.addEventListener('pointermove', (e) => {
  if (down) {
    down.moved = Math.max(down.moved, Math.hypot(e.clientX - down.x, e.clientY - down.y));
    return;
  }
  const now = performance.now();
  if (now - lastHover < 70) return;
  lastHover = now;
  const hit = pick(e.clientX, e.clientY);
  const key = hit ? (hit.kind === 'bird' ? `bird:${hit.bird.id}` : `anc:${hit.anchor}`) : '';
  canvas.style.cursor = hit ? 'pointer' : 'grab';
  if (key === hoverKey) {
    if (hit) hud.showHover(hit.kind === 'bird' ? 'Puyuh — klik untuk lihat kondisi' : hud.anchorLabel(hit.anchor), e.clientX, e.clientY);
    return;
  }
  hoverKey = key;
  if (!hit) {
    hud.showHover(null);
    return;
  }
  if (hit.kind === 'bird') hud.showHover('Puyuh — klik untuk lihat kondisi', e.clientX, e.clientY);
  else hud.showHover(hud.anchorLabel(hit.anchor), e.clientX, e.clientY);
});

canvas.addEventListener('pointerleave', () => {
  hud.showHover(null);
  canvas.style.cursor = 'grab';
  hoverKey = '';
});

function onAnchor(anchor: string) {
  switch (anchor) {
    case 'feeder': {
      const room = Math.max(0, state.feederCapacityGram - state.feederGram);
      if (room < 1) {
        sfx.error();
        hud.toast('Tempat pakan masih penuh', 'bad');
        return;
      }
      if (state.feedGram < 1) {
        sfx.error();
        hud.toast('Stok pakan di gudang habis — beli dulu', 'bad');
        return;
      }
      void act({ type: 'feed', payload: { grams: Math.min(room, state.feedGram) } });
      break;
    }
    case 'drinker': {
      const room = Math.max(0, state.drinkerCapacityMl - state.drinkerMl);
      if (room < 10) {
        sfx.error();
        hud.toast('Tempat minum masih penuh', 'bad');
        return;
      }
      if (state.waterMl < 10) {
        sfx.error();
        hud.toast('Stok air habis', 'bad');
        return;
      }
      void act({ type: 'water', payload: { ml: Math.min(room, state.waterMl) } });
      break;
    }
    case 'eggTray':
      if (state.eggsInCage <= 0) {
        hud.toast('Belum ada telur di kandang');
        sfx.click();
        return;
      }
      if (state.eggsInTray >= state.eggTrayCapacity) {
        sfx.error();
        hud.toast('Egg tray penuh — jual dulu telurnya', 'bad');
        return;
      }
      void act({ type: 'collectEggs' });
      break;
    case 'manureTray':
      cage.openDoor(true);
      setTimeout(() => cage.openDoor(false), 1400);
      void act({ type: 'clean' });
      break;
    case 'door':
      doorOpen.value = !doorOpen.value;
      cage.openDoor(doorOpen.value);
      sfx.click();
      break;
  }
}

// ---------------------------------------------------------------------------
// loop
// ---------------------------------------------------------------------------
let last = performance.now();
let acc = 0;
let hudAcc = 0;
let busy = false;

async function sendTick(seconds: number) {
  if (busy) return;
  busy = true;
  const seq = ++reqSeq;
  try {
    const res = await api.tick(gameId, seconds);
    if (seq < appliedSeq) return; // aksi yang lebih baru sudah diterapkan
    appliedSeq = seq;
    state = res.state;
    handleEvents(res.events);
  } catch (err) {
    console.warn('[quail-farm] tick gagal', err);
  } finally {
    busy = false;
  }
}

function frame(now: number) {
  // dtAnim dipakai untuk animasi (clamp kecil supaya tidak "lompat" saat tab
  // kembali aktif). dtReal dipakai untuk waktu game di server — kalau ikut
  // di-clamp, jam game jadi lebih lambat dari 48 menit/detik nyata di mesin
  // yang lambat (mis. renderer software).
  const rawDt = (now - last) / 1000;
  last = now;
  const dtAnim = Math.min(0.05, rawDt);
  const dtReal = Math.min(2, Math.max(0, rawDt));

  cage.update(dtAnim);
  quails.update(dtAnim);
  particles.update(dtAnim);
  world.update(dtAnim);
  world.render();

  if (mode === 'demo') {
    const events = demoTick(state, dtReal, speed);
    if (events.length) handleEvents(events);
    hudAcc += dtAnim;
    if (hudAcc >= 0.1) {
      hudAcc = 0;
      applyVisual(state);
      hud.render(state);
    }
  } else {
    if (speed > 0) acc += dtReal * speed;
    if (acc >= 0.5 && !busy) {
      const s = Math.min(acc, 10); // server menolak seconds > 10
      acc = Math.max(0, acc - s);
      void sendTick(s);
    }
    hudAcc += dtAnim;
    if (hudAcc >= 0.15) {
      hudAcc = 0;
      applyVisual(state);
      hud.render(state);
    }
  }

  requestAnimationFrame(frame);
}

// kontrol keyboard kecil: spasi pause, 1/2/4 kecepatan
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    setSpeed(speed === 0 ? 1 : 0);
    hudRoot.querySelectorAll<HTMLButtonElement>('[data-sp]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.sp) === speed);
    });
  } else if (e.key === '1' || e.key === '2' || e.key === '4') {
    setSpeed(Number(e.key) as Speed);
    hudRoot.querySelectorAll<HTMLButtonElement>('[data-sp]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.sp) === speed);
    });
  }
});

// debug hook untuk verifikasi otomatis
(window as unknown as { __quail: unknown }).__quail = {
  get state() {
    return state;
  },
  get mode() {
    return mode;
  },
  speed: (s: Speed) => setSpeed(s),
  act,
  /** Debug: apa yang kena di koordinat layar (untuk QA klik 3D). */
  pickAt: (x: number, y: number) => pick(x, y),
  anchorScreen: (name: string) => {
    world.camera.updateMatrixWorld(true);
    const v = cage.anchorWorld(name as never);
    const p = v.project(world.camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + (p.x * 0.5 + 0.5) * r.width, y: r.top + (-p.y * 0.5 + 0.5) * r.height };
  },
  renderer: world.renderer,
  world,
  camera: world.camera,
  controls: world.controls,
  cage,
};

// Reset sekali klik: /?reset=1 menghapus id game tersimpan lalu menyambung
// sebagai game baru. Parameter dibuang supaya reload berikutnya normal.
try {
  const url = new URL(window.location.href);
  if (url.searchParams.get('reset') === '1') {
    localStorage.removeItem('quailFarm.gameId');
    url.searchParams.delete('reset');
    history.replaceState({}, '', url.pathname + url.search + url.hash);
  }
} catch {
  // localStorage bisa diblokir; connect() tetap menangani game lama.
}

applyVisual(state);
hud.render(state);
requestAnimationFrame(frame);
void connect();
