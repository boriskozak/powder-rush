import * as THREE from 'three';
import { clamp, damp, smooth } from '../core/math';
import { restPose, type Pose, type Rig } from '../rider/rig';

const KEYS = ['edge', 'crouch', 'steer', 'speed', 'tuck', 'brake', 'air', 'airTime', 'grab', 'spin', 'flip', 'impact', 'bail', 'cheer', 'idle', 'load', 'cool', 'kiss', 'ball'] as const;
const N = 14 + KEYS.length + 1, DELAY = 140;
const r2 = (v: number) => Math.round(v * 100) / 100, r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Everything needed to draw a rider somewhere else, as a flat list of numbers. */
export function pack(race: number, now: number, s: number, pts: number, holder: THREE.Object3D, pivot: THREE.Object3D, p: Pose) {
  const a = holder.position, b = pivot.position, q = pivot.quaternion; return [race, Math.round(now), r2(s), Math.round(pts), r2(a.x), r2(a.y), r2(a.z), r3(b.x), r3(b.y), r3(b.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w), ...KEYS.map((k) => r2(p[k])), +p.switchStance];
}

/** The other player, replayed a blink behind real time so uneven messages still look smooth. */
export class Rival {
  readonly holder = new THREE.Group(); s = 0; pts = 0; speed = 0; edge = 0; grounded = true; heard = 0; boom = false; vx = 0; vz = 0; private pivot = new THREE.Group(); private pose: Pose = restPose(); private balled = false; private log: number[][] = []; private base = 0; private qa = new THREE.Quaternion(); private qb = new THREE.Quaternion();
  constructor(readonly rig: Rig, readonly race: number, private sign: number) { this.pivot.add(rig.root); rig.root.position.y = -rig.pivot; this.pivot.position.y = rig.pivot; this.holder.add(this.pivot); this.holder.visible = false; }
  hear(v: unknown) {
    if (!Array.isArray(v) || v.length !== N || !v.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e9) || v[0] !== this.race) return; const last = this.log.at(-1); if (last && v[1] <= last[1]) return;
    // their clock and ours differ by an unknown amount: the quickest message so far tells us how much
    const now = performance.now(), d = now - v[1]; this.base = this.log.length ? Math.min(this.base + .4, d) : d; this.heard = now; this.log.push(v); if (this.log.length > 40) this.log.shift(); this.pts = v[3];
  }
  /** Two riders on one line would sit inside each other and block the view, so the other one is drawn a little to the side. */
  private apart(dt: number, me: THREE.Vector3, yaw: number, ground: (x: number, z: number) => number) {
    const p = this.holder.position, dx = p.x - me.x, dz = p.z - me.z, fx = Math.sin(yaw), fz = Math.cos(yaw), along = Math.abs(dx * fx + dz * fz), side = dx * -fz + dz * fx, near = smooth(9, 4, along) * smooth(4, 1.5, Math.abs(p.y - me.y));
    if (Math.abs(side) > .5) this.sign = Math.sign(side); const want = near * Math.max(0, 1.9 - side * this.sign) * this.sign; this.shift = damp(this.shift, want, 5, dt); if (Math.abs(this.shift) < .01) return;
    const y = ground(p.x, p.z); p.x -= fz * this.shift; p.z += fx * this.shift; p.y += ground(p.x, p.z) - y;
  } private shift = 0;
  update(dt: number, cam: THREE.Camera, me: THREE.Vector3, yaw: number, ground: (x: number, z: number) => number) {
    const L = this.log; if (!L.length) return; const t = performance.now() - this.base - DELAY; let i = L.length - 1; while (i > 0 && L[i][1] > t) i--;
    const a = L[Math.min(i, Math.max(0, L.length - 2))], b = L[Math.min(i + 1, L.length - 1)], span = b[1] - a[1], jump = Math.hypot(b[4] - a[4], b[6] - a[6]) > 45, raw = span > 0 ? (t - a[1]) / span : 1, f = jump ? (raw < 1 ? 0 : 1) : clamp(raw, 0, 1 + 220 / Math.max(span, 50)), g = clamp(f), mix = (k: number, w = g) => a[k] + (b[k] - a[k]) * w;
    this.s = mix(2); this.holder.position.set(mix(4, f), mix(5, f), mix(6, f)); this.pivot.position.set(mix(7), mix(8), mix(9)); this.pivot.quaternion.copy(this.qa.set(a[10], a[11], a[12], a[13]).normalize()).slerp(this.qb.set(b[10], b[11], b[12], b[13]).normalize(), g);
    KEYS.forEach((k, j) => { this.pose[k] = clamp(mix(14 + j), -60, 60); }); this.pose.switchStance = b[N - 1] > .5; this.speed = this.pose.speed; this.edge = this.pose.edge; this.grounded = this.pose.air < .1; if (this.pose.ball > .5) this.balled = true; else if (this.balled && this.grounded) { const k = 1000 / Math.max(span, 30); this.vx = clamp((b[4] - a[4]) * k, -40, 40); this.vz = clamp((b[6] - a[6]) * k, -40, 40); this.balled = false; this.boom = true; }
    this.apart(dt, me, yaw, ground); const e = cam.matrixWorld.elements, dx = this.holder.position.x - e[12], dy = this.holder.position.y - e[13], dz = this.holder.position.z - e[14], ahead = -(dx * e[8] + dy * e[9] + dz * e[10]);
    this.holder.visible = ahead > -4 && Math.hypot(dx, dy, dz) < 700; if (this.holder.visible) { this.holder.updateMatrixWorld(true); this.rig.update(dt, this.pose); }
  }
}
