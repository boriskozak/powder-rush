import * as THREE from 'three';
import { clamp, mulberry, smooth } from '../core/math';
import type { Heightfield, Kicker } from '../world/heightfield';
import type { Forest } from '../world/forest';
import { RiderPhysics } from '../rider/physics';

export interface Hoop { pos: THREE.Vector3; dir: THREE.Vector3; s: number; radius: number; air: boolean }
const STEP = 2;

/** The drawn line: evenly spaced points on the snow, with distance lookups for scoring. */
export class Route {
  readonly pts: THREE.Vector3[] = []; readonly length: number; readonly drop: number; readonly steepest: number;
  hoops: Hoop[] = []; kickers: Kicker[] = [];
  constructor(raw: { x: number; z: number }[], private field: Heightfield) {
    // Resample, then relax: hand jitter goes, the shape stays.
    let p = resample(raw, STEP * 2);
    p = relax(p, 40);
    p = resample(p, STEP);
    let steep = 0;
    for (const q of p) this.pts.push(new THREE.Vector3(q.x, field.height(q.x, q.z), q.z));
    for (let i = 6; i < this.pts.length; i++) steep = Math.max(steep, (this.pts[i - 6].y - this.pts[i].y) / (6 * STEP));
    this.length = (this.pts.length - 1) * STEP; this.drop = this.pts[0].y - this.pts[this.pts.length - 1].y; this.steepest = Math.atan(steep) * 180 / Math.PI;
  }
  private at(s: number) { const f = clamp(s / STEP, 0, this.pts.length - 1.001), i = Math.floor(f); return { i, t: f - i }; }
  point(s: number, out = new THREE.Vector3()) { const { i, t } = this.at(s); return out.lerpVectors(this.pts[i], this.pts[i + 1], t); }
  /** Level direction of travel. */
  dir(s: number, out = new THREE.Vector3()) { const a = this.point(s - 3), b = this.point(s + 3); return out.subVectors(b, a).setY(0).normalize(); }
  bend(s: number, span = 24) { return this.dir(s).angleTo(this.dir(s + span)); }
  /** Closest place on the line near a hint, so crossing your own line never jumps progress. */
  nearest(x: number, z: number, hint: number, back = 30, ahead = 70) {
    let best = 1e9, bs = hint;
    const a = Math.max(0, Math.floor((hint - back) / STEP)), b = Math.min(this.pts.length - 2, Math.ceil((hint + ahead) / STEP));
    for (let i = a; i <= b; i++) {
      const p = this.pts[i], q = this.pts[i + 1], dx = q.x - p.x, dz = q.z - p.z, t = clamp(((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz)), d = Math.hypot(x - p.x - dx * t, z - p.z - dz * t);
      if (d < best) { best = d; bs = (i + t) * STEP; }
    }
    return { s: bs, d: best };
  }
  /** Distance from any point to the whole line. Used once, when clearing trees. */
  distanceField() {
    const c = 16, m = new Map<number, THREE.Vector3[]>(), k = (x: number, z: number) => Math.floor((x + 2000) / c) * 4096 + Math.floor((z + 1000) / c);
    for (const p of this.pts) { const q = k(p.x, p.z); (m.get(q) ?? m.set(q, []).get(q)!).push(p); }
    return (x: number, z: number) => { let d = 1e9; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of m.get(k(x + i * c, z + j * c)) ?? []) d = Math.min(d, Math.hypot(p.x - x, p.z - z)); return d; };
  }

  /** Finds good spots for booters, then sets hoops: planted along the snow, and hung where the jumps will carry you. */
  dress() {
    const f = this.field, speed: number[] = []; let v = 4;
    for (let i = 0; i < this.pts.length; i++) { const a = this.pts[Math.max(0, i - 2)], b = this.pts[Math.min(this.pts.length - 1, i + 2)], sl = Math.atan2(a.y - b.y, Math.hypot(a.x - b.x, a.z - b.z)); v = Math.sqrt(Math.max(16, v * v + 2 * STEP * (9.81 * Math.sin(sl) - .42 - .0042 * v * v))); speed.push(v); }
    let last = -90; const air: { s: number; hoop: Hoop; end: number }[] = [];
    for (let s = 170; s < this.length - 150; s += 6) {
      if (s - last < 330) continue;
      const g = (this.point(s - 14).y - this.point(s).y) / 14, land = (this.point(s + 8).y - this.point(s + 46).y) / 38;
      if (g < .10 || g > .46 || land < .17 || land > .72 || this.bend(s - 24, 24) > .16 || this.bend(s, 55) > .26) continue;
      const p = this.point(s), d = this.dir(s), h = 3.5, len = 19;
      this.kickers.push({ x: p.x, z: p.z, dirX: d.x, dirZ: d.z, length: len, width: 7, height: h });
      last = s;
      if (this.kickers.length >= 5) break;
    }
    f.setKickers(this.kickers);
    // Send a ghost rider off each booter and hang the hoop where they actually fly.
    const ghost = new RiderPhysics(f, { around: () => {} }), calm = { x: 0, y: 0, jump: false, grab: false };
    this.kickers = this.kickers.filter((k) => {
      const s = this.nearest(k.x, k.z, 0, 0, this.length).s, v0 = Math.min(29, speed[Math.max(0, Math.floor((s - 34) / STEP))]), path: THREE.Vector3[] = [];
      ghost.reset(k.x - k.dirX * 34, k.z - k.dirZ * 34, Math.atan2(k.dirX, k.dirZ), v0);
      for (let i = 0; i < 600; i++) { ghost.update(1 / 60, calm); const past = (ghost.pos.x - k.x) * k.dirX + (ghost.pos.z - k.z) * k.dirZ; if (!ghost.grounded && past > -4) path.push(ghost.pos.clone()); else if (path.length > 12 || past > 20) break; else path.length = 0; }
      if (path.length < 24) return false;
      const mid = path[Math.floor(path.length * .45)], end = path[path.length - 1], along = (q: THREE.Vector3) => (q.x - k.x) * k.dirX + (q.z - k.z) * k.dirZ;
      air.push({ s, end: s + along(end), hoop: { pos: mid.clone().add(new THREE.Vector3(0, 1.7, 0)), dir: new THREE.Vector3(k.dirX, 0, k.dirZ), s: s + along(mid), radius: 4.8, air: true } }); return true;
    });
    f.setKickers(this.kickers); for (const p of this.pts) p.y = f.height(p.x, p.z);
    for (let s = 70; s < this.length - 35;) {
      const a = air.find((q) => s > q.s - 34 && s < q.end + 24);
      if (a) { s = a.end + 30; continue; }
      const p = this.point(s); this.hoops.push({ pos: p.setY(p.y + 2.7), dir: this.dir(s), s, radius: 3.9, air: false }); s += 58 + 14 * smooth(14, 26, speed[Math.floor(s / STEP)]);
    }
    this.hoops.push(...air.map((a) => a.hoop)); this.hoops.sort((a, b) => a.s - b.s);
  }
}

export function relax(p: { x: number; z: number }[], passes: number) {
  for (let k = 0; k < passes; k++) p = p.map((q, i) => (i && i < p.length - 1 ? { x: (p[i - 1].x + q.x * 2 + p[i + 1].x) / 4, z: (p[i - 1].z + q.z * 2 + p[i + 1].z) / 4 } : q));
  return p;
}

export function resample(p: { x: number; z: number }[], step: number) {
  const out = [{ ...p[0] }]; let prev = p[0], need = step;
  for (let i = 1; i < p.length; i++) {
    let d = Math.hypot(p[i].x - prev.x, p[i].z - prev.z);
    while (d >= need) { const t = need / d; prev = { x: prev.x + (p[i].x - prev.x) * t, z: prev.z + (p[i].z - prev.z) * t }; out.push(prev); d = Math.hypot(p[i].x - prev.x, p[i].z - prev.z); need = step; }
    need -= d; prev = p[i];
  }
  return out;
}

/** Draws a line for you: tries many flowing shapes and keeps the one with the best snow. */
export function inventRoute(field: Heightfield, forest: Forest, seed: number, from = { x: 0, z: 100 }, to = 2960) {
  const r = mulberry(seed), n = new THREE.Vector3(); let best = 1e18, line: { x: number; z: number }[] = [];
  for (let k = 0; k < 40; k++) {
    const a = [105, 42, 12].map((m) => m * (.5 + r())), w = [1000, 460, 240].map((m) => m * (.75 + r() * .6)), ph = [r() * 6.28, r() * 6.28, r() * 6.28], drift = (r() - .5) * 260, p: { x: number; z: number }[] = []; let cost = 0;
    const g = (z: number) => a.reduce((q, m, i) => q + m * Math.sin(z / w[i] * 6.283 + ph[i]), 0) + drift * smooth(from.z, to, z);
    const g0 = g(from.z);
    for (let z = from.z; z <= to; z += 12) {
      const e = smooth(from.z, from.z + 220, z), x = clamp(from.x + (g(z) - g0) * e, -430, 430); p.push({ x, z });
      field.normal(x, z, n); cost += Math.max(0, .84 - n.y) * 260 + Math.max(0, .05 - n.z) * 60; forest.around(x, z, 3, (o) => { if (Math.hypot(o.x - x, o.z - z) < 6) cost += 2.4; });
    }
    if (cost < best) { best = cost; line = p; }
  }
  return line;
}
