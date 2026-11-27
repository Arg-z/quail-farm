/** Suara prosedural (WebAudio) — tidak ada file audio eksternal. */
export class Sfx {
  private ctx: AudioContext | null = null;

  constructor() {
    const unlock = () => this.ensure();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
  }

  private ensure(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return this.ctx;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    this.ctx = new AC();
    return this.ctx;
  }

  private blip(
    freq: number,
    dur = 0.09,
    type: OscillatorType = 'sine',
    gain = 0.06,
    slideTo?: number,
    when = 0
  ) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  click() {
    this.blip(520, 0.05, 'triangle', 0.05, 380);
  }

  ok() {
    this.blip(620, 0.07, 'sine', 0.05, 760);
    this.blip(900, 0.08, 'sine', 0.035, 1040, 0.06);
  }

  coin() {
    this.blip(880, 0.06, 'triangle', 0.05, 990);
    this.blip(1320, 0.1, 'triangle', 0.04, 1420, 0.05);
  }

  egg() {
    this.blip(1150, 0.06, 'sine', 0.035, 1500);
    this.blip(760, 0.09, 'sine', 0.025, 700, 0.05);
  }

  water() {
    this.blip(300, 0.12, 'sine', 0.045, 520);
  }

  feed() {
    this.blip(240, 0.1, 'triangle', 0.04, 180);
    this.blip(300, 0.08, 'triangle', 0.03, 230, 0.08);
  }

  error() {
    this.blip(220, 0.12, 'square', 0.03, 150);
  }

  chirp() {
    this.blip(1400 + Math.random() * 500, 0.05, 'sine', 0.02, 1900);
    if (Math.random() < 0.4) this.blip(1500, 0.04, 'sine', 0.018, 1800, 0.07);
  }
}
