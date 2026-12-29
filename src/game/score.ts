import { clamp } from '../core/math';

export interface Result { score: number; best: number; isBest: boolean; grade: string; hoops: number; total: number; perfect: number; line: number; top: number; air: number; combo: number; trick: string; time: number; bails: number }
export type Toast = { text: string; points?: number; tone?: 'good' | 'great' | 'bad' };

/** Points for line, hoops, speed, carving, air and tricks, all fed through one combo. */
export class Score {
  points = 0; combo = 0; heat = 0; hoops = 0; perfect = 0; bestCombo = 0; time = 0; top = 0; air = 0; trick = ''; trickPts = 0; bails = 0; supers = 0; onLine = false; private lineSum = 0; private lineN = 0; private carve = 0; private carveSide = 0; toast: (t: Toast) => void = () => {};
  constructor(private total: number, private length: number) {}
  get mult() { return Math.min(8, 1 + Math.floor(this.combo / 3)); }
  private add(p: number) { const v = Math.round(p * this.mult); this.points += v; return v; }
  private chain(n = 1) { this.combo += n; this.heat = 1; this.bestCombo = Math.max(this.bestCombo, this.combo); }
  tick(dt: number, dist: number, speed: number, edge: number, ground: boolean, live: boolean) {
    this.time += dt; this.top = Math.max(this.top, speed); if (!live) return;
    if (this.combo) { this.heat -= dt / (dist < 5 ? 11 : 6); if (this.heat <= 0) { this.combo = 0; this.heat = 0; } }
    this.onLine = dist < 4; this.lineSum += (1 - clamp((dist - 1.6) / 9)) * dt; this.lineN += dt;
    if (this.onLine && speed > 4) this.points += dt * 34 * this.mult; if (speed > 17) this.points += dt * (speed - 17) * 5 * this.mult;
    if (ground && Math.abs(edge) > .62 && speed > 10) { const s = Math.sign(edge); if (s !== this.carveSide) { this.carveSide = s; this.carve = 0; } const a = this.carve; this.carve += dt; if (a < .75 && this.carve >= .75) { this.chain(); this.toast({ text: 'Clean carve', points: this.add(80) }); } } else if (Math.abs(edge) < .25) this.carveSide = this.carve = 0;
  }
  hoop(perfect: boolean) { this.hoops++; if (perfect) this.perfect++; this.chain(); const p = this.add(perfect ? 400 : 250); if (perfect) this.toast({ text: 'Dead centre', points: p, tone: 'great' }); return p; }
  miss() { if (this.combo >= 3) this.toast({ text: 'Combo lost', tone: 'bad' }); this.combo = 0; this.heat = 0; }
  bail(why: string) { this.bails++; this.combo = 0; this.heat = 0; this.toast({ text: why, tone: 'bad' }); }
  skim() { this.chain(); this.toast({ text: 'Tree skim', points: this.add(120) }); }
  super(name: string, air: number) { this.air = Math.max(this.air, air); this.chain(3); const p = 1500 + air * 250, got = this.add(p); this.supers++; this.toast({ text: name, points: got, tone: 'great' }); if (p > this.trickPts) { this.trickPts = p; this.trick = name; } }
  land(air: number, halves: number, flips: number, grab: number, clean: boolean) {
    this.air = Math.max(this.air, air); if (air < .55) return;
    const n: string[] = []; if (flips) n.push((['', '', 'Double ', 'Triple '][Math.min(3, Math.abs(flips))]) + (flips > 0 ? 'backflip' : 'frontflip')); if (halves) n.push(String(halves * 180)); if (grab > .25) n.push('Indy');
    let name = n.join(' ') || (air > 1.4 ? 'Huge air' : 'Air'); name = name[0].toUpperCase() + name.slice(1); if (name === 'Indy' && air > 1) name = 'Floaty indy';
    const raw = air * 130 + halves * 190 + Math.abs(flips) * 520 + Math.min(grab, 2) * 220, p = raw * (clean ? 1.25 : .8); this.chain(n.length ? 2 : 1); const got = this.add(p);
    this.toast({ text: clean ? name : `${name}, sketchy`, points: got, tone: raw > 600 ? 'great' : 'good' }); if (p > this.trickPts && n.length) { this.trickPts = p; this.trick = name; }
  }
  get line() { return this.lineN ? this.lineSum / this.lineN : 1; }
  result(key: string): Result {
    const par = this.length * 4 + this.total * 2300, r = this.points / par * .5 + this.line * .25 + (this.total ? this.hoops / this.total : 1) * .35, grade = r > 1.02 ? 'S' : r > .84 ? 'A' : r > .66 ? 'B' : r > .45 ? 'C' : 'D';
    let best = 0; try { best = +(localStorage.getItem(key) ?? 0) || 0; if (this.points > best) localStorage.setItem(key, String(Math.round(this.points))); } catch { /* private mode: no best score */ }
    return { score: Math.round(this.points), best: Math.max(best, Math.round(this.points)), isBest: this.points > best, grade, hoops: this.hoops, total: this.total, perfect: this.perfect, line: this.line, top: this.top * 3.6, air: this.air, combo: this.bestCombo, trick: this.trick, time: this.time, bails: this.bails };
  }
}
