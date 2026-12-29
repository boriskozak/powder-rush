import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp, smooth, wrapPi } from '../core/math';
import type { Heightfield } from '../world/heightfield';
import type { Forest, Obstacle } from '../world/forest';

export interface Controls { x: number; y: number; jump: boolean; grab: boolean }
export type RideEvent = { type: 'pop'; charge: number } | { type: 'takeoff' } | { type: 'land'; impact: number; air: number; spins: number; flips: number; grab: number; clean: boolean } | { type: 'bail'; why: string } | { type: 'skim' };
const G = 9.81, STEP = 1 / 120;

/** Board on snow: gravity feeds speed, the edge turns speed into direction, and the terrain decides when you fly. */
export class RiderPhysics {
  pos = new THREE.Vector3(); vel = new THREE.Vector3(); yaw = 0; edge = 0; crouch = 0; charge = 0; grounded = true; airTime = 0; up = new THREE.Vector3(0, 1, 0); normal = new THREE.Vector3(0, 1, 0);
  spin = 0; flip = 0; spinRate = 0; flipRate = 0; grabTime = 0; slip = 0; tuck = 0; brake = 0; impact = 0; bail = 0; switchStance = false; skid = 0; private jumpHeld = false; private acc = 0; private skims = new Set<Obstacle>(); private n = new THREE.Vector3(); private takeYaw = 0;
  events: RideEvent[] = [];
  constructor(private field: Heightfield, private forest: Pick<Forest, 'around'>) {}
  get speed() { return this.vel.length(); }
  reset(x: number, z: number, yaw: number, speed: number) {
    this.pos.set(x, this.field.surface(x, z, this.normal), z); this.up.copy(this.normal); this.yaw = yaw; this.vel.set(Math.sin(yaw), 0, Math.cos(yaw)).projectOnPlane(this.normal).setLength(Math.max(.01, speed));
    this.edge = this.crouch = this.charge = this.spin = this.flip = this.spinRate = this.flipRate = this.grabTime = this.airTime = this.bail = this.slip = this.skid = 0; this.grounded = true; this.jumpHeld = false; this.switchStance = false; this.skims.clear(); this.acc = 0;
  }
  update(dt: number, c: Controls) { this.impact = 0; this.acc = Math.min(this.acc + dt, .1); while (this.acc >= STEP) { this.step(STEP, c); this.acc -= STEP; } }

  private step(dt: number, c: Controls) {
    if (this.bail > 0) return this.tumble(dt);
    const v = this.vel; v.y -= G * dt;
    if (this.grounded) this.carve(dt, c); else this.fly(dt, c);
    const sp = v.length(); if (sp > 46) v.multiplyScalar(46 / sp);
    this.pos.addScaledVector(v, dt);
    const h = this.field.surface(this.pos.x, this.pos.z, this.n), gap = this.pos.y - h;
    if (this.grounded) {
      const into = v.dot(this.n);
      // The board stays down over gentle rolls and lets go where the slope drops away faster than gravity.
      if (gap > .002 && into > 14 * dt && sp > 5) { this.grounded = false; this.airTime = 0; this.takeYaw = this.yaw; this.spin = this.flip = this.grabTime = 0; this.events.push({ type: 'takeoff' }); }
      else { this.pos.y = h; if (into < 0 || gap > 0) { const s0 = v.length(); v.addScaledVector(this.n, -into); if (into > 0) v.setLength(s0); } this.normal.copy(this.n); }
    } else if (gap <= 0) this.land(h);
    this.up.lerp(this.grounded ? this.normal : this.airUp(), 1 - Math.exp(-(this.grounded ? 14 : 2.2) * dt)).normalize();
    this.collide();
  }
  private airUp() { this.field.normal(this.pos.x + this.vel.x * .5, this.pos.z + this.vel.z * .5, this.normal); return this.normal; }

  private carve(dt: number, c: Controls) {
    const v = this.vel, n = this.normal; v.addScaledVector(n, -Math.min(0, v.dot(n)));
    const sp = v.length(), fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)).projectOnPlane(n).normalize();
    this.brake = damp(this.brake, clamp(-c.y), 7, dt); this.tuck = damp(this.tuck, clamp(c.y) * (1 - Math.abs(c.x) * .6), 5, dt);
    this.edge = damp(this.edge, c.x, Math.abs(c.x) > Math.abs(this.edge) ? 6.5 : 9, dt);
    // Turning radius grows with speed, as it does on a real sidecut. Charging a jump settles the board.
    const grip = 15.5 * (1 + this.brake * .45) * (1 - this.charge * .25), rate = Math.min(2.5, grip / Math.max(sp, 3) + .16) * (1 + this.brake * .35);
    this.yaw -= this.edge * rate * dt;
    // With no input the nose drifts back to the fall line, more so when slow.
    const fall = Math.atan2(n.x, n.z), rest = (1 - Math.abs(c.x)) * (sp < 5 ? 1.5 : .10) * smooth(.03, .2, Math.hypot(n.x, n.z)); this.yaw = dampAngle(this.yaw, fall, rest, dt);
    const track = Math.atan2(v.x, v.z), off = sp > .5 ? wrapPi(this.yaw - track) : 0; this.slip = damp(this.slip, off, 12, dt);
    if (sp > .3) { const hold = lerp(5.2, 9.5, Math.abs(this.edge)), turn = off * (1 - Math.exp(-hold * dt)); v.applyAxisAngle(n, turn); v.multiplyScalar(1 - Math.min(.5, Math.abs(turn)) * .10); } else v.addScaledVector(fwd, .6 * dt);
    const s = v.length(), g = Math.max(0, n.y) * G, mu = lerp(.045, .030, this.tuck) + Math.abs(this.edge) * .018, drag = lerp(.0042, .0027, this.tuck);
    v.multiplyScalar(Math.max(0, 1 - (mu * g + drag * s * s + this.brake * (7.5 + s * .12)) * dt / Math.max(s, .5)));
    // a push to get moving on the flats
    if (s < 4.5 && this.brake < .2) v.addScaledVector(fwd, 3.2 * dt);
    this.skid = clamp(Math.abs(this.slip) * 1.6 + this.brake * .9);
    if (c.jump) { this.charge = Math.min(1, this.charge + dt * 2.1); this.jumpHeld = true; }
    else if (this.jumpHeld) { this.jumpHeld = false; const q = this.charge; this.charge = 0; v.addScaledVector(n, 1.2).add(new THREE.Vector3(0, 2.3 + 3.6 * q, 0)); this.pos.y += .06; this.grounded = false; this.airTime = 0; this.takeYaw = this.yaw; this.spin = this.flip = this.grabTime = 0; this.events.push({ type: 'pop', charge: q }); }
    this.crouch = damp(this.crouch, this.charge * .75, 14, dt);
  }
  private fly(dt: number, c: Controls) {
    this.airTime += dt;
    // Letting go a beat after the lip still counts as popping off it.
    if (this.jumpHeld && !c.jump && this.airTime < .22) { this.vel.y += 1.6 + 3.2 * this.charge; this.events.push({ type: 'pop', charge: this.charge }); this.jumpHeld = false; }
    if (this.airTime >= .22 || !this.jumpHeld) { this.charge = 0; this.jumpHeld = false; } this.crouch = damp(this.crouch, 0, 6, dt); this.brake = damp(this.brake, 0, 8, dt); this.tuck = damp(this.tuck, 0, 5, dt); this.edge = damp(this.edge, c.x * .3, 5, dt); this.skid = 0;
    const s = this.vel.length(); this.vel.multiplyScalar(1 - .0016 * s * dt);
    const ground = this.pos.y - this.field.height(this.pos.x + this.vel.x * .3, this.pos.z + this.vel.z * .3), soon = ground < Math.max(1.2, -this.vel.y * .42) && this.airTime > .3;
    this.spinRate = damp(this.spinRate, -c.x * 6.6 * (c.grab ? .85 : 1) * smooth(.10, .28, this.airTime), Math.abs(c.x) > .1 ? 6 : 3.4, dt); this.flipRate = damp(this.flipRate, -c.y * 5.6 * smooth(.12, .32, this.airTime), Math.abs(c.y) > .3 ? 6 : 3, dt);
    this.spin += this.spinRate * dt; this.flip += this.flipRate * dt;
    // The last moment before touchdown helps you finish a trick you had nearly made.
    if (soon) { const a = Math.round(this.spin / Math.PI) * Math.PI, f = Math.round(this.flip / 6.2832) * 6.2832; if (Math.abs(a - this.spin) < 1.05) { this.spin = damp(this.spin, a, 9, dt); this.spinRate *= 1 - 8 * dt; } if (Math.abs(f - this.flip) < 1.25) { this.flip = damp(this.flip, f, 9, dt); this.flipRate *= 1 - 8 * dt; } }
    if (Math.abs(c.x) < .1 && Math.abs(c.y) < .3 && Math.abs(this.flip) < .5) this.flip = damp(this.flip, 0, 3, dt);
    if (c.grab) this.grabTime += dt;
    const side = new THREE.Vector3(-Math.cos(this.takeYaw), 0, Math.sin(this.takeYaw)); this.vel.addScaledVector(side, c.x * 1.4 * dt);
  }
  private land(h: number) {
    const v = this.vel, impact = Math.max(0, -v.dot(this.n)), halves = Math.round(this.spin / Math.PI), offS = Math.abs(this.spin - halves * Math.PI), flips = Math.round(this.flip / 6.2832), offF = Math.abs(this.flip - flips * 6.2832), clean = offS < .5 && offF < .55 && impact < 11;
    this.pos.y = h; this.normal.copy(this.n);
    if (offF > 1.35 || impact > 19 || (offS > 1.2 && impact > 5 && this.airTime > .7)) { this.crash(offF > 1.35 ? 'Under-rotated' : impact > 19 ? 'Too heavy' : 'Landed sideways'); return; }
    v.addScaledVector(this.n, -v.dot(this.n)); if (!clean) v.multiplyScalar(.82);
    this.grounded = true; if (halves & 1) this.switchStance = !this.switchStance; this.impact = Math.min(1, impact / 11);
    this.yaw = this.takeYaw + wrapPi(Math.atan2(v.x, v.z) - this.takeYaw) * .85 + (this.spin - halves * Math.PI) * .4; this.slip = this.spin - halves * Math.PI;
    if (this.airTime > .28) this.events.push({ type: 'land', impact, air: this.airTime, spins: Math.abs(halves), flips: flips, grab: this.grabTime, clean });
    this.spin = this.flip = this.spinRate = this.flipRate = 0;
  }
  crash(why: string) { if (this.bail > 0) return; this.bail = .001; this.grounded = true; this.vel.multiplyScalar(.55); this.events.push({ type: 'bail', why }); }
  private tumble(dt: number) {
    this.bail += dt; const v = this.vel; v.y -= G * dt; v.multiplyScalar(1 - Math.min(1, 1.5 * dt)); this.pos.addScaledVector(v, dt); const h = this.field.surface(this.pos.x, this.pos.z, this.n);
    if (this.pos.y < h) { this.pos.y = h; const i = v.dot(this.n); if (i < 0) v.addScaledVector(this.n, -i * 1.25); }
    const k = Math.exp(-this.bail * 1.5); this.flip += 7.5 * k * dt * Math.min(1, v.length() / 5 + .15); this.spin += 4 * k * dt; this.up.lerp(this.n, 1 - Math.exp(-5 * dt)).normalize(); this.edge = damp(this.edge, 0, 5, dt); this.crouch = .5; this.skid = .6 * k;
  }
  private collide() {
    const p = this.pos, sp = this.speed;
    this.forest.around(p.x, p.z, 4, (o) => {
      if (o.cut) return; const d = Math.hypot(o.x - p.x, o.z - p.z); if (d > 3 || p.y > o.y + o.h) return;
      if (d < o.r + .28) { const nx = (p.x - o.x) / (d || 1), nz = (p.z - o.z) / (d || 1); p.x = o.x + nx * (o.r + .3); p.z = o.z + nz * (o.r + .3); const into = this.vel.x * nx + this.vel.z * nz; if (into < 0) { this.vel.x -= nx * into * 1.3; this.vel.z -= nz * into * 1.3; } if (-into > 5) this.crash(o.kind === 'tree' ? 'Met a tree' : 'Met a rock'); }
      else if (o.kind === 'tree' && d < o.r + 1.5 && sp > 11 && !this.skims.has(o)) { this.skims.add(o); this.events.push({ type: 'skim' }); }
    });
  }
}
