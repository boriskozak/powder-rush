import { clamp } from './math';

/** Turns jittery frame times into an even beat. Browsers round timestamps, and at 90 km/h one stray millisecond is a visible twitch. */
export class Pacer {
  private est = 1 / 60; private debt = 0;
  step(raw: number) {
    if (raw > .1) { this.debt = 0; return .05; }
    if (Math.abs(raw - this.est) > this.est * .4) { this.est += (raw - this.est) * .25; this.debt = 0; return Math.min(raw, .05); }
    this.est += (raw - this.est) * .06; this.debt = clamp(this.debt + raw - this.est, -.02, .02); const pay = this.debt * .08; this.debt -= pay; return Math.min(.05, this.est + pay);
  }
}

/** Steps detail down until the ride is smooth, and back up when there is room. If stepping down does not help, the device is capping frames and detail comes back. */
export class Governor {
  static readonly scales = [1, .88, .78, .68, .6, .52]; level: number; private t: number[] = []; private calm = 0; private hold = 0; private before = 0; private from = 0;
  constructor(start: number) { this.level = clamp(Math.round(start) || 0, 0, Governor.scales.length - 1); }
  get scale() { return Governor.scales[this.level]; }
  /** Feed raw frame times. Returns true when the level changed. */
  feed(raw: number) {
    if (raw > .25) { this.t.length = 0; return false; } this.t.push(raw); if (this.t.length < (this.before ? 50 : 36)) return false;
    const m = [...this.t].sort((a, b) => a - b)[this.t.length >> 1]; this.t.length = 0; const old = this.level;
    if (this.hold > 0) this.hold--;
    else if (this.before && m > this.before * .95 && this.level - this.from >= 2) { this.level = this.from; this.hold = 40; this.before = 0; } // no gain after two steps: a power-saving cap, not a slow chip
    else if (m > 1 / 52 && this.level < Governor.scales.length - 1) { if (!this.before || m < this.before * .95) { this.before = m; this.from = this.level; } this.level += m > 1 / 32 ? 2 : 1; this.level = Math.min(this.level, Governor.scales.length - 1); this.calm = 0; }
    else { this.before = 0; if (m < 1 / 58 && this.level > 0) { if (++this.calm > 14) { this.level--; this.calm = 0; } } else this.calm = 0; }
    return old !== this.level;
  }
}
