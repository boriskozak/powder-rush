import { clamp } from './math';

/** All sound is synthesised: wind, edge on snow, and course chimes that climb a pentatonic scale with the combo. */
export class Sound {
  private ctx?: AudioContext; private out!: GainNode; private wind!: { g: GainNode; f: BiquadFilterNode }; private edge!: { g: GainNode; f: BiquadFilterNode }; private noise!: AudioBuffer; muted = false;
  /** Must run inside a tap or key press. */
  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    try {
      const c = this.ctx = new AudioContext(); this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : .8; const comp = c.createDynamicsCompressor(); this.out.connect(comp).connect(c.destination);
      this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate); const d = this.noise.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = b * .86 + w * .14; d[i] = w * .4 + b * 1.2; }
      const loop = (type: BiquadFilterType, hz: number, q: number) => { const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const f = c.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(f).connect(g).connect(this.out); s.start(0, Math.random() * 2); return { g, f }; };
      this.wind = loop('bandpass', 420, .7); this.edge = loop('highpass', 1700, .4);
    } catch { this.ctx = undefined; }
  }
  mute(m: boolean) { this.muted = m; if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : .8, this.ctx.currentTime, .05); }
  ride(speed: number, edge: number, skid: number, ground: boolean, live: boolean) {
    if (!this.ctx) return; const t = this.ctx.currentTime, k = live ? clamp(speed / 32) : 0;
    this.wind.g.gain.setTargetAtTime(.025 + k * k * .34, t, .15); this.wind.f.frequency.setTargetAtTime(300 + k * 900 + (ground ? 0 : 260), t, .2);
    this.edge.g.gain.setTargetAtTime(ground && live ? Math.min(.24, k * (.03 + Math.abs(edge) * .12 + skid * .22)) : 0, t, .04); this.edge.f.frequency.setTargetAtTime(2600 - skid * 1500 - Math.abs(edge) * 500, t, .06);
  }
  private tone(hz: number, at: number, len: number, vol: number, type: OscillatorType = 'sine') { const c = this.ctx; if (!c) return; const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = hz; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0004, t + len); o.connect(g).connect(this.out); o.start(t); o.stop(t + len + .05); }
  private burst(hz: number, len: number, vol: number) { const c = this.ctx; if (!c) return; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime; s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(hz, t); f.frequency.exponentialRampToValueAtTime(90, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0004, t + len); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + len); }
  hoop(n: number, perfect: boolean) { const p = [0, 2, 4, 7, 9], k = Math.min(n, 14), hz = 392 * 2 ** ((p[k % 5] + 12 * Math.floor(k / 5)) / 12); this.tone(hz, 0, .7, .22); this.tone(hz * 2, .012, .5, .09); this.tone(hz * 1.5, .07, .8, .12); if (perfect) this.tone(hz * 3, .13, .9, .08); this.burst(2600, .28, .1); }
  miss() { this.tone(196, 0, .25, .1, 'triangle'); this.tone(165, .1, .3, .1, 'triangle'); }
  pop(c: number) { this.burst(1300 + c * 900, .16, .3); } land(i: number) { this.burst(500 + i * 40, .22 + i * .02, clamp(.12 + i * .05, 0, .7)); this.tone(62, 0, .18, clamp(i * .04, 0, .4)); }
  crash() { this.burst(900, .7, .7); this.tone(48, 0, .4, .4); } tick(go: boolean) { this.tone(go ? 880 : 440, 0, go ? .5 : .16, .16, 'triangle'); } tap() { this.tone(620, 0, .07, .06, 'triangle'); }
  finish() { [0, 4, 7, 12, 16].forEach((n, i) => this.tone(392 * 2 ** (n / 12), i * .1, 1.2, .16)); }
}
