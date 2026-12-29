import { clamp } from './math';

type Stem = 'drums' | 'bass' | 'chords' | 'lead';
export type Scene = 'title' | 'plan' | 'ride' | 'pause' | 'done';
const MIX: Record<Scene, Record<Stem, number>> = {
  title: { drums: .0, bass: .55, chords: 1, lead: .85 }, plan: { drums: .28, bass: .7, chords: .95, lead: 0 }, ride: { drums: 1, bass: 1, chords: .9, lead: 0 }, pause: { drums: 0, bass: .4, chords: .8, lead: 0 }, done: { drums: .8, bass: 1, chords: 1, lead: 1 },
};

/** Four loops locked together. The game fades layers in and out, so the tune builds as your combo does. */
export class Music {
  private g = {} as Record<Stem, GainNode>; private out: GainNode; private tone: BiquadFilterNode; private ready = false; private scene: Scene = 'title'; private heat = 0; private lift = false; on: boolean;
  constructor(private ctx: AudioContext, to: AudioNode, on: boolean) {
    this.on = on; this.out = ctx.createGain(); this.out.gain.value = 0; this.tone = ctx.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 18000; this.tone.connect(this.out).connect(to);
    void this.load().catch((e) => console.warn('music', e));
  }
  private async load() {
    const r = await fetch(new URL('audio/music.json', document.baseURI)); if (!r.ok) throw new Error(String(r.status)); const [d] = await r.json() as [Record<Stem, string> & { length: number; pad: number }];
    const names: Stem[] = ['drums', 'bass', 'chords', 'lead'], bufs = await Promise.all(names.map((n) => this.ctx.decodeAudioData(Uint8Array.from(atob(d[n]), (c) => c.charCodeAt(0)).buffer))), at = this.ctx.currentTime + .1;
    names.forEach((n, i) => { const s = this.ctx.createBufferSource(), g = this.g[n] = this.ctx.createGain(); g.gain.value = 0; s.buffer = bufs[i]; s.loop = true; s.loopStart = d.pad; s.loopEnd = d.pad + d.length; s.connect(g).connect(this.tone); s.start(at, d.pad); });
    this.ready = true; this.enable(this.on); this.apply(.6);
  }
  enable(on: boolean) { this.on = on; this.out.gain.setTargetAtTime(on ? .62 : 0, this.ctx.currentTime, on ? .4 : .08); }
  set(s: Scene) { if (s === this.scene) return; this.scene = s; this.apply(s === 'ride' ? .12 : .5); }
  /** 0 to 1: how well the run is going. */
  energy(h: number) { h = Math.round(clamp(h) * 4) / 4; if (h === this.heat) return; this.heat = h; this.apply(.5); }
  /** The band drops out while a Supermove hangs in the air, then slams back on the landing. */
  hang(on: boolean) { if (on === this.lift) return; this.lift = on; this.apply(on ? .10 : .015); }
  private apply(tau: number) {
    if (!this.ready) return; const t = this.ctx.currentTime, m = MIX[this.scene]; for (const k of Object.keys(this.g) as Stem[]) { let v = m[k]; if (this.scene === 'ride') { if (k === 'lead') v = this.heat; if (this.lift && (k === 'drums' || k === 'bass')) v = 0; } this.g[k].gain.setTargetAtTime(v, t, tau); }
    this.tone.frequency.setTargetAtTime(this.scene === 'pause' ? 650 : this.lift ? 1500 : this.scene === 'plan' ? 6500 : 18000, t, tau);
  }
}
