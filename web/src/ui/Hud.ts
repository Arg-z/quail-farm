import type { Action, GameState, Quail } from '../types';
import { DENSITY_MAX, DENSITY_STRESS, EGG_WEIGHT_G, QUAIL_LAY_AGE_DAYS, UPGRADE_PRICE, WATER_PRICE_PER_L } from '../types';
import type { ConnStatus } from '../net/api';
import { money as rp, num } from './format';

export type Speed = 0 | 1 | 2 | 4;

const pct = (n: number) => `${Math.round(n * 100)}%`;

const WEATHER_ICON: Record<string, string> = { cerah: '☀️', panas: '🔥', hujan: '🌧️' };
const WEATHER_TXT: Record<string, string> = { cerah: 'Cerah', panas: 'Panas', hujan: 'Hujan' };
const TREND_TXT: Record<string, string> = { naik: '▲', turun: '▼', stabil: '●' };
const TREND_COLOR: Record<string, string> = { naik: 'up', turun: 'down', stabil: '' };
const TIER_TXT = ['DOQ', 'Remaja', 'Petelur'];
const ANCHOR_LABEL: Record<string, string> = {
  feeder: 'Tempat pakan — klik untuk isi',
  drinker: 'Tempat minum — klik untuk isi',
  eggTray: 'Egg tray — klik untuk panen',
  manureTray: 'Nampan kotoran — klik untuk bersihkan',
  door: 'Pintu kandang — klik untuk buka/tutup',
};

type Handlers = {
  onAction: (a: Action) => void;
  onSpeed: (s: Speed) => void;
};

export class Hud {
  private root: HTMLElement;
  private el!: Record<string, HTMLElement>;
  private speed: Speed = 1;
  private lastLogKey = '';
  private birdEl: HTMLElement;

  constructor(root: HTMLElement, private h: Handlers) {
    this.root = root;
    root.innerHTML = `
      <div class="hud-top">
        <div class="card brand">
          <span class="dot wait" data-k="dot"></span>
          <div class="brand-text"><b>Peternakan Puyuh</b><small data-k="brandSub">menyambung…</small></div>
        </div>
        <div class="card clock">
          <div>
            <div class="time" data-k="clock">Hari 1 · 06:00</div>
            <div class="date" data-k="daylen">1 hari game = 30 detik</div>
          </div>
          <span class="chip cerah" data-k="weather">☀️ Cerah 27°C</span>
        </div>
        <div class="card speed" data-k="speed">
          <button data-sp="0" title="Jeda (Space)">⏸</button>
          <button data-sp="1" class="active" title="Kecepatan normal (1)">1×</button>
          <button data-sp="2" title="Kecepatan 2× (2)">2×</button>
          <button data-sp="4" title="Kecepatan 4× (4)">4×</button>
        </div>
        <div class="card market">
          <div class="price"><span class="ico">🥚</span><div><small>Telur</small><b><span data-k="eggPrice">–</span> <em data-k="eggTrend" class=""></em></b></div></div>
          <div class="price"><span class="ico">🌾</span><div><small>Pakan</small><b data-k="feedPrice">–</b></div></div>
          <div class="price"><span class="ico">🐣</span><div><small>DOQ</small><b data-k="doqPrice">–</b></div></div>
        </div>
        <div class="card money">
          <div class="val" data-k="money">Rp0</div>
          <div class="sub" data-k="revenue">Pendapatan hari ini –</div>
        </div>
      </div>

      <div class="banner" data-k="banner"></div>
      <div class="splash" data-k="splash"><div class="spinner"></div><div data-k="splashText">Menyambung ke server…</div></div>
      <div class="toasts" data-k="toasts"></div>

      <div class="hud-bottom">
        <div class="card stats">
          <h3>Kondisi kandang</h3>
          <div class="stat"><span class="ico">🌾</span><span class="label">Pakan</span><span class="bar"><i data-k="feedbar"></i></span><span class="num" data-k="feednum">–</span></div>
          <div class="stat"><span class="ico">💧</span><span class="label">Air minum</span><span class="bar"><i data-k="waterbar"></i></span><span class="num" data-k="waternum">–</span></div>
          <div class="stat"><span class="ico">🧹</span><span class="label">Kotoran</span><span class="bar"><i data-k="manurebar"></i></span><span class="num" data-k="manurenum">–</span></div>
          <div class="stat"><span class="ico">📏</span><span class="label">Kepadatan</span><span class="bar"><i data-k="densitybar"></i></span><span class="num" data-k="densitynum">–</span></div>
          <div class="kpi">
            <div>🐦 Puyuh <b data-k="alive">–</b></div>
            <div>🥚 Petelur <b data-k="layers">–</b></div>
            <div>🧺 Telur hari ini <b data-k="eggsToday">–</b></div>
            <div>🪹 Di kandang <b data-k="eggsCage">–</b></div>
            <div>🗄️ Egg tray <b data-k="eggsTray">–</b></div>
            <div>🏪 Stok pakan <b data-k="feedStock">–</b></div>
            <div>🚰 Stok air <b data-k="waterStock">–</b></div>
          </div>
        </div>
      </div>

      <div class="hud-right">
        <div class="card log" data-k="log"></div>
        <div class="card panel">
          <h3>Aksi</h3>

          <div class="group">
            <h4>Panen &amp; jual</h4>
            <div class="actions two">
              <button data-act="collectEggs" data-k="btnCollect" class="primary"><span>Panen telur</span><small>–</small></button>
              <button data-act="sellEggs" data-k="btnSell"><span>Jual telur</span><small>–</small></button>
            </div>
          </div>

          <div class="group">
            <h4>Perawatan</h4>
            <div class="actions two">
              <button data-act="feedHalf" data-k="btnFill"><span>🌾 Isi pakan</span><small>–</small></button>
              <button data-act="waterFill" data-k="btnFillWater"><span>💧 Isi air</span><small>–</small></button>
              <button data-act="clean" data-k="btnClean" class="wide"><span>🧹 Bersihkan kotoran</span><small>–</small></button>
            </div>
          </div>

          <div class="group">
            <h4>Belanja</h4>
            <div class="actions two">
              <button data-act="buyFeed" data-k="btnFeed"><span>Pakan 5 kg</span><small>–</small></button>
              <button data-act="buyWater" data-k="btnWater"><span>Air 10 L</span><small>–</small></button>
              <button data-act="buyQuail" data-k="btnQuail" class="wide"><span>🐣 Beli 10 DOQ</span><small>–</small></button>
            </div>
          </div>

          <div class="group">
            <h4>Upgrade <small class="lvl-hint">Lv 0–3</small></h4>
            <div class="actions two">
              <button data-act="upgradeCage" data-k="btnUpCage"><span>🏠 Kandang</span><small>–</small></button>
              <button data-act="upgradeFeeder" data-k="btnUpFeeder"><span>🌾 Tempat pakan</span><small>–</small></button>
              <button data-act="upgradeDrinker" data-k="btnUpDrinker"><span>💧 Tempat minum</span><small>–</small></button>
              <button data-act="upgradeEggTray" data-k="btnUpTray"><span>🗄️ Egg tray</span><small>–</small></button>
            </div>
          </div>
        </div>
      </div>

      <div class="hover-tag" data-k="hover"></div>
      <div class="hint" data-k="hint">Klik <b>tempat pakan</b>, <b>air</b>, <b>egg tray</b>, atau <b>nampan kotoran</b> di kandang · <b>Space</b> jeda · <b>1/2/4</b> kecepatan</div>
      <div class="card bird-card" data-k="bird"></div>
    `;

    const q = (sel: string) => root.querySelector(sel) as HTMLElement;
    this.el = {
      dot: q('[data-k="dot"]'),
      brandSub: q('[data-k="brandSub"]'),
      clock: q('[data-k="clock"]'),
      weather: q('[data-k="weather"]'),
      eggPrice: q('[data-k="eggPrice"]'),
      eggTrend: q('[data-k="eggTrend"]'),
      feedPrice: q('[data-k="feedPrice"]'),
      doqPrice: q('[data-k="doqPrice"]'),
      money: q('[data-k="money"]'),
      revenue: q('[data-k="revenue"]'),
      banner: q('[data-k="banner"]'),
      splash: q('[data-k="splash"]'),
      splashText: q('[data-k="splashText"]'),
      toasts: q('[data-k="toasts"]'),
      feedbar: q('[data-k="feedbar"]'),
      feednum: q('[data-k="feednum"]'),
      waterbar: q('[data-k="waterbar"]'),
      waternum: q('[data-k="waternum"]'),
      manurebar: q('[data-k="manurebar"]'),
      manurenum: q('[data-k="manurenum"]'),
      densitybar: q('[data-k="densitybar"]'),
      densitynum: q('[data-k="densitynum"]'),
      alive: q('[data-k="alive"]'),
      layers: q('[data-k="layers"]'),
      eggsToday: q('[data-k="eggsToday"]'),
      eggsCage: q('[data-k="eggsCage"]'),
      eggsTray: q('[data-k="eggsTray"]'),
      feedStock: q('[data-k="feedStock"]'),
      waterStock: q('[data-k="waterStock"]'),
      log: q('[data-k="log"]'),
      hover: q('[data-k="hover"]'),
      bird: q('[data-k="bird"]'),
      btnSell: q('[data-k="btnSell"]'),
      btnFeed: q('[data-k="btnFeed"]'),
      btnWater: q('[data-k="btnWater"]'),
      btnCollect: q('[data-k="btnCollect"]'),
      btnClean: q('[data-k="btnClean"]'),
      btnQuail: q('[data-k="btnQuail"]'),
      btnUpCage: q('[data-k="btnUpCage"]'),
      btnUpFeeder: q('[data-k="btnUpFeeder"]'),
      btnUpDrinker: q('[data-k="btnUpDrinker"]'),
      btnUpTray: q('[data-k="btnUpTray"]'),
      btnFill: q('[data-k="btnFill"]'),
      btnFillWater: q('[data-k="btnFillWater"]'),
    };
    this.birdEl = q('[data-k="bird"]');

    root.querySelectorAll<HTMLButtonElement>('[data-sp]').forEach((b) => {
      b.addEventListener('click', () => {
        const s = Number(b.dataset.sp) as Speed;
        this.speed = s;
        root.querySelectorAll<HTMLButtonElement>('[data-sp]').forEach((x) => x.classList.toggle('active', x === b));
        this.h.onSpeed(s);
      });
    });

    root.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((b) => {
      b.addEventListener('click', () => {
        const act = b.dataset.act!;
        switch (act) {
          case 'sellEggs':
            this.h.onAction({ type: 'sellEggs', payload: { count: this.state?.eggsInTray ?? 0 } });
            break;
          case 'buyFeed':
            this.h.onAction({ type: 'buyFeed', payload: { kg: 5 } });
            break;
          case 'buyWater':
            this.h.onAction({ type: 'buyWater', payload: { liters: 10 } });
            break;
          case 'collectEggs':
            this.h.onAction({ type: 'collectEggs' });
            break;
          case 'clean':
            this.h.onAction({ type: 'clean' });
            break;
          case 'buyQuail':
            this.h.onAction({ type: 'buyQuail', payload: { count: 10 } });
            break;
          case 'feedHalf':
            if (this.state) {
              const room = Math.max(0, this.state.feederCapacityGram - this.state.feederGram);
              this.h.onAction({ type: 'feed', payload: { grams: Math.min(room, this.state.feedGram) } });
            }
            break;
          case 'waterFill':
            if (this.state) {
              const room = Math.max(0, this.state.drinkerCapacityMl - this.state.drinkerMl);
              this.h.onAction({ type: 'water', payload: { ml: Math.min(room, this.state.waterMl) } });
            }
            break;
          case 'upgradeCage':
            this.h.onAction({ type: 'upgrade', payload: { target: 'cage' } });
            break;
          case 'upgradeFeeder':
            this.h.onAction({ type: 'upgrade', payload: { target: 'feeder' } });
            break;
          case 'upgradeDrinker':
            this.h.onAction({ type: 'upgrade', payload: { target: 'drinker' } });
            break;
          case 'upgradeEggTray':
            this.h.onAction({ type: 'upgrade', payload: { target: 'eggTray' } });
            break;
        }
      });
    });
  }

  private state: GameState | null = null;
  private lastMoney = -1;

  /** Sinkronkan tombol kecepatan dengan state main (dipakai juga keyboard). */
  syncSpeed(s: Speed) {
    this.speed = s;
    this.root.querySelectorAll<HTMLButtonElement>('[data-sp]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.sp) === s);
    });
  }

  // demo=true → angka di layar berasal dari data contoh lokal, bukan server.
  setStatus(status: ConnStatus, version: string, demo = true) {
    const dot = this.el.dot;
    dot.className = 'dot ' + (status === 'online' ? '' : status === 'connecting' ? 'wait' : 'off');
    // splash hanya selama status belum jelas — jangan tampilkan angka demo
    // sambil masih "menyambung".
    this.el.splash.classList.toggle('hide', status !== 'connecting');
    const banner = this.el.banner;
    if (status === 'offline') {
      banner.innerHTML = demo
        ? '<b>Server offline.</b> Tidak tersambung ke /api — yang tampil adalah <b>data contoh lokal</b>, bukan state server. Mencoba lagi tiap 5 detik…'
        : '<b>Server offline.</b> Mencoba lagi tiap 5 detik… Angka di layar adalah state terakhir dari server.';
      banner.classList.add('show');
      banner.classList.toggle('demo', demo);
    } else if (status === 'connecting') {
      banner.textContent = 'Menyambung ke server…';
      banner.classList.add('show');
      banner.classList.remove('demo');
    } else {
      banner.classList.remove('show');
      banner.textContent = '';
    }
    this.el.brandSub.textContent =
      status === 'online' ? `server v${version}` : status === 'connecting' ? 'menyambung…' : 'server offline';
  }

  render(st: GameState) {
    this.state = st;
    const c = st.clock;
    const hh = String(Math.floor(c.hour)).padStart(2, '0');
    const mm = String(Math.floor(c.minute)).padStart(2, '0');
    this.el.clock.textContent = `Hari ${c.day} · ${hh}:${mm}`;

    const w = st.weather;
    const chip = this.el.weather;
    chip.className = 'chip ' + w.kind;
    chip.textContent = `${WEATHER_ICON[w.kind] ?? '☀️'} ${WEATHER_TXT[w.kind] ?? w.kind} ${Math.round(w.tempC)}°C`;

    // kartu pasar
    this.el.eggPrice.textContent = `${rp(st.market.eggPricePerKg)}/kg`;
    const trend = this.el.eggTrend;
    trend.textContent = TREND_TXT[st.market.trend];
    trend.className = TREND_COLOR[st.market.trend];
    this.el.feedPrice.textContent = rp(st.market.feedPricePerKg);
    this.el.doqPrice.textContent = rp(st.market.doqPrice);

    this.el.money.textContent = rp(st.money);
    this.el.revenue.textContent = `Pendapatan hari ini ${rp(st.stats.revenueToday)}`;
    // Uang berdenyut saat berubah (jual telur = hijau, beli = merah).
    if (this.lastMoney >= 0 && st.money !== this.lastMoney) {
      const up = st.money > this.lastMoney;
      const cls = up ? 'val pulse-up' : 'val pulse-down';
      this.el.money.className = cls;
      const el = this.el.money;
      setTimeout(() => {
        if (el.className === cls) el.className = 'val';
      }, 520);
    }
    this.lastMoney = st.money;

    const alive = st.quails.filter((q) => q.alive);
    const layers = alive.filter((q) => q.tier === 2).length;
    const setBar = (bar: HTMLElement, t: number, warnAt: number, badAt: number, invert = false) => {
      const v = Math.max(0, Math.min(1, t));
      bar.style.width = `${v * 100}%`;
      const level = invert ? 1 - v : v; // untuk kotoran: makin penuh makin buruk
      bar.className = level < badAt ? 'bad' : level < warnAt ? 'warn' : '';
      return v;
    };
    const feedRatio = st.feederCapacityGram > 0 ? st.feederGram / st.feederCapacityGram : 0;
    setBar(this.el.feedbar, feedRatio, 0.35, 0.12);
    this.el.feednum.textContent = `${Math.round(st.feederGram)} / ${Math.round(st.feederCapacityGram)} g`;

    const waterRatio = st.drinkerCapacityMl > 0 ? st.drinkerMl / st.drinkerCapacityMl : 0;
    setBar(this.el.waterbar, waterRatio, 0.35, 0.12);
    this.el.waternum.textContent = `${num(st.drinkerMl / 1000, 1)} / ${num(st.drinkerCapacityMl / 1000, 1)} L`;

    setBar(this.el.manurebar, st.manureKg / 3, 0.34, 0.67, true);
    this.el.manurenum.textContent = `${num(st.manureKg, 2)} kg`;

    const density = st.densityPerM2 ?? 0;
    // warn mulai ambang stres (40 ekor/m²), bad mendekati 50
    setBar(this.el.densitybar, density / DENSITY_MAX, 1 - DENSITY_STRESS / DENSITY_MAX, 0.04, true);
    this.el.densitynum.textContent = `${Math.round(density)} / ${DENSITY_MAX} ekor/m²`;

    this.el.alive.textContent = st.cageCapacity ? `${alive.length} / ${st.cageCapacity}` : `${alive.length}`;
    this.el.layers.textContent = `${layers}`;
    this.el.eggsToday.textContent = `${st.stats.eggsToday}`;
    this.el.eggsCage.textContent = `${st.eggsInCage}`;
    this.el.eggsTray.textContent = `${st.eggsInTray} / ${st.eggTrayCapacity}`;
    this.el.feedStock.textContent = `${num(st.feedGram / 1000, 1)} kg`;
    this.el.waterStock.textContent = `${num(st.waterMl / 1000, 1)} L`;

    // tombol dengan nilai + alasan kalau tidak bisa dipakai
    const perEgg = (st.market.eggPricePerKg * EGG_WEIGHT_G) / 1000;
    this.setBtn(this.el.btnSell, `${st.eggsInTray} butir ≈ ${rp(st.eggsInTray * perEgg)}`, st.eggsInTray <= 0, 'Tidak ada telur di egg tray');
    this.setBtn(this.el.btnFeed, rp(5 * st.market.feedPricePerKg), st.money < 5 * st.market.feedPricePerKg, 'Uang tidak cukup');
    this.setBtn(this.el.btnWater, rp(10 * WATER_PRICE_PER_L), st.money < 10 * WATER_PRICE_PER_L, 'Uang tidak cukup');
    this.setBtn(this.el.btnQuail, rp(10 * st.market.doqPrice), st.money < 10 * st.market.doqPrice, 'Uang tidak cukup');

    const up = (target: keyof GameState['upgrades'], btn: HTMLElement) => {
      const lvl = st.upgrades[target];
      if (lvl >= 3) {
        this.setBtn(btn, 'Lv 3 · maks', true, 'Sudah level maksimum');
        return;
      }
      const price = UPGRADE_PRICE[target][lvl];
      this.setBtn(btn, `Lv ${lvl} → ${lvl + 1} · ${rp(price)}`, st.money < price, 'Uang tidak cukup');
    };
    up('cage', this.el.btnUpCage);
    up('feeder', this.el.btnUpFeeder);
    up('drinker', this.el.btnUpDrinker);
    up('eggTray', this.el.btnUpTray);

    const room = Math.max(0, st.feederCapacityGram - st.feederGram);
    this.setBtn(this.el.btnFill, `${Math.round(Math.min(room, st.feedGram))} g`, room < 1 || st.feedGram < 1, 'Tempat pakan penuh atau stok gudang habis');
    const waterRoom = Math.max(0, st.drinkerCapacityMl - st.drinkerMl);
    this.setBtn(this.el.btnFillWater, `${num(Math.min(waterRoom, st.waterMl) / 1000, 1)} L`, waterRoom < 1 || st.waterMl < 1, 'Tempat minum penuh atau stok gudang habis');
    const eggRoom = Math.max(0, st.eggTrayCapacity - st.eggsInTray);
    this.setBtn(
      this.el.btnCollect,
      `${Math.min(eggRoom, st.eggsInCage)} butir → tray`,
      eggRoom < 1 || st.eggsInCage < 1,
      'Tidak ada telur di kandang atau egg tray penuh'
    );
    this.setBtn(this.el.btnClean, `${num(st.manureKg, 2)} kg`, st.manureKg < 0.05, 'Nampan masih bersih');

    // log: 4 terakhir, paling baru di atas
    const jam = (h: number) => `${String(Math.floor(h) % 24).padStart(2, '0')}.00`;
    const key = st.log.slice(-5).map((l) => `${l.day}:${l.hour}:${l.text}`).join('|');
    if (key !== this.lastLogKey) {
      this.lastLogKey = key;
      const items = st.log.slice(-4).reverse();
      this.el.log.innerHTML = items
        .map((l, i) => `<div class="line ${l.kind}${i === 0 ? ' fresh' : ''}"><b>${jam(l.hour)}</b> ${escapeHtml(l.text)}</div>`)
        .join('');
    }
    if (this.birdId) this.refreshBird(st);
  }

  private setBtn(btn: HTMLElement, text: string, disabled: boolean, why = '') {
    const small = btn.querySelector('small')!;
    if (small.textContent !== text) small.textContent = text;
    (btn as HTMLButtonElement).disabled = disabled;
    btn.title = disabled && why ? why : '';
  }

  toast(text: string, kind: 'info' | 'good' | 'bad' = 'info') {
    // Tumpukan toast bisa menutupi kandang (mis. saat banyak puyuh mati).
    const box = this.el.toasts;
    while (box.children.length >= 4) box.firstElementChild?.remove();
    const d = document.createElement('div');
    d.className = `toast ${kind === 'info' ? '' : kind}`;
    d.textContent = text;
    this.el.toasts.appendChild(d);
    setTimeout(() => d.remove(), 2600);
  }

  showHover(text: string | null, x = 0, y = 0) {
    const t = this.el.hover;
    if (!text) {
      t.classList.remove('show');
      return;
    }
    t.textContent = text;
    t.style.left = `${x}px`;
    t.style.top = `${y}px`;
    t.classList.add('show');
  }

  anchorLabel(anchor: string) {
    return ANCHOR_LABEL[anchor] ?? null;
  }

  // ---- kartu info puyuh ----
  birdId: string | null = null;
  private birdAnchor = { x: 0, y: 0 };

  showBird(q: Quail | null, x = 0, y = 0, id = '') {
    if (!q) {
      this.birdId = null;
      this.birdEl.classList.remove('show');
      return;
    }
    this.birdId = id;
    this.birdAnchor = { x, y };
    this.refreshBirdFrom(q, id);
    this.positionBird();
    this.birdEl.classList.add('show');
  }

  private refreshBird(st: GameState) {
    const q = st.quails.find((x) => x.id === this.birdId);
    if (!q || !q.alive) {
      this.showBird(null);
      return;
    }
    this.refreshBirdFrom(q, this.birdId!);
  }

  private refreshBirdFrom(q: Quail, id: string) {
    const tier = TIER_TXT[q.tier] ?? 'Puyuh';
    const short = id.replace(/[^a-zA-Z0-9]/g, '').slice(-3).toUpperCase();
    const layIn = Math.max(0, QUAIL_LAY_AGE_DAYS - q.ageDays);
    const meter = (label: string, v: number) =>
      `<div class="row"><span>${label}</span><span class="mini"><i class="${v < 0.4 ? 'bad' : v < 0.7 ? 'warn' : ''}" style="width:${Math.round(v * 100)}%"></i></span><b>${pct(v)}</b></div>`;
    this.birdEl.innerHTML = `
      <h4>Puyuh #${short} <span class="pill">${tier}</span></h4>
      <div class="row head"><span>Umur</span><b>${Math.round(q.ageDays)} hari</b></div>
      ${meter('Kenyang', q.hunger)}
      ${meter('Haus', q.thirst)}
      ${meter('Sehat', q.health)}
      <div class="row"><span>${q.tier === 2 ? 'Progres telur' : 'Siap bertelur dalam'}</span><b>${q.tier === 2 ? pct(q.eggProgress) : `${layIn} hari`}</b></div>
    `;
    this.positionBird();
  }

  private positionBird() {
    const pad = 12;
    const w = this.birdEl.offsetWidth || 220;
    let x = this.birdAnchor.x + 16;
    let y = this.birdAnchor.y - 20;
    if (x + w > window.innerWidth - pad) x = this.birdAnchor.x - w - 16;
    y = Math.max(pad, Math.min(y, window.innerHeight - 150));
    this.birdEl.style.left = `${x}px`;
    this.birdEl.style.top = `${y}px`;
  }
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
