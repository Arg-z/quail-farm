import './style.css';
import * as THREE from 'three';
import { Cage } from './scene/Cage';
import { Eggs } from './scene/Eggs';
import { Quails } from './scene/Quails';
import { World } from './scene/World';
import { Hud, type Speed } from './ui/Hud';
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

const api = new Api();
const sfx = new Sfx();

let mode: 'online' | 'demo' = 'demo';
let state: GameState = createDemoState();
let gameId = '';
let speed: Speed = 1;
let aliveSig = '';

const hud = new Hud(hudRoot, { onAction: (a) => void act(a), onSpeed: (s) => setSpeed(s) });

// ---------------------------------------------------------------------------
// boot: sambung ke /api. Kalau gagal → mode demo (banner merah WAJIB muncul).
// ---------------------------------------------------------------------------
async function boot() {
  hud.setStatus('connecting', '');
  try {
    const health = await api.health();
    const stored = localStorage.getItem('quailFarm.gameId');
    if (stored) {
      try {
        state = await api.getGame(stored);
        gameId = stored;
        mode = 'online';
      } catch {
        // game lama hilang (server restart) → buat baru di bawah
      }
    }
    if (mode !== 'online') {
      const created = await api.createGame();
      state = created;
      gameId = created.id;
      localStorage.setItem('quailFarm.gameId', gameId);
      mode = 'online';
    }
    hud.setStatus('online', health.version);
    hud.toast('Tersambung ke server — permainan dimulai', 'good');
  } catch {
    mode = 'demo';
    state = createDemoState();
    hud.setStatus('offline', api.version);
    console.warn('[quail-farm] /api tidak tersedia — memakai data contoh lokal (mode demo).');
  }
  aliveSig = aliveSignature(state);
  applyVisual(state);
  hud.render(state);
}

api.onStatusChange((s) => {
  if (mode === 'online') hud.setStatus(s, api.version);
});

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
    const res = await api.action(gameId, a);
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

function handleEvents(events: GameEvent[]) {
  if (!events.length) return;
  let eggCount = 0;
  for (const ev of events) {
    switch (ev.kind) {
      case 'egg':
        eggCount += ev.count;
        quails.celebrateLay(ev.quailId);
        break;
      case 'death':
        sfx.error();
        hud.toast('Seekor puyuh mati (' + ev.reason + ')', 'bad');
        break;
      case 'weather':
        hud.toast(`Cuaca berubah: ${ev.weather}`);
        break;
      case 'market':
        hud.toast(`Harga telur ${ev.eggPricePerKg >= state.market.eggPricePerKg ? 'naik' : 'turun'} ke Rp${ev.eggPricePerKg.toLocaleString('id-ID')}/kg`);
        break;
      case 'message':
        hud.toast(ev.text);
        break;
    }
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
      hud.toast('Pakan diisi ke tempat pakan', 'good');
      break;
    case 'water':
      sfx.water();
      hud.toast('Air minum diisi', 'good');
      break;
    case 'clean':
      sfx.ok();
      cage.openDoor(true);
      setTimeout(() => cage.openDoor(false), 1400);
      hud.toast('Nampan kotoran dibersihkan', 'good');
      break;
    case 'collectEggs':
      sfx.ok();
      hud.toast('Telur dipindah ke egg tray', 'good');
      break;
    case 'sellEggs':
      sfx.coin();
      break;
    case 'buyFeed':
    case 'buyQuail':
      sfx.coin();
      break;
    case 'buyWater':
      sfx.water();
      break;
    case 'upgrade':
      sfx.ok();
      break;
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
let down: { x: number; y: number; t: number } | null = null;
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
  down = { x: e.clientX, y: e.clientY, t: performance.now() };
});

canvas.addEventListener('pointerup', (e) => {
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  const dur = performance.now() - down.t;
  down = null;
  if (moved > 6 || dur > 600) return; // itu drag orbit, bukan klik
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
  const now = performance.now();
  if (down || now - lastHover < 70) return;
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
  try {
    const res = await api.tick(gameId, seconds);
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
  renderer: world.renderer,
  world,
  camera: world.camera,
  controls: world.controls,
  cage,
};

applyVisual(state);
hud.render(state);
requestAnimationFrame(frame);
void boot();
