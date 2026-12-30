import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp, smooth, wrapPi } from '../core/math';
import type { Heightfield } from '../world/heightfield';
import type { Forest, Obstacle } from '../world/forest';

export interface Controls { x: number; y: number; jump: boolean; grab: boolean }
export type RideEvent = { type: 'pop'; charge: number } | { type: 'takeoff' } | { type: 'land'; impact: number; air: number; spins: number; flips: number; grab: number; clean: boolean; super?: string } | { type: 'super'; name: string } | { type: 'bail'; why: string } | { type: 'skim' };
/** A signature trick: whole turns about each axis, done by the time you touch down. */
export interface SuperMove { name: string; flips: number; spins: number; rolls: number; act?: 'cool' | 'bomb' }
const G = 9.81, STEP = 1 / 120, FLOAT = .82;

/** Board on snow: gravity feeds speed, the edge turns speed into direction, and the terrain decides when you fly. */
export class RiderPhysics {
  pos = new THREE.Vector3(); vel = new THREE.Vector3(); yaw = 0; edge = 0; crouch = 0; charge = 0; grounded = true; airTime = 0; up = new THREE.Vector3(0, 1, 0); normal = new THREE.Vector3(0, 1, 0);
  spin = 0; flip = 0; spinRate = 0; flipRate = 0; grabTime = 0; slip = 0; tuck = 0; brake = 0; impact = 0; bail = 0; switchStance = false; skid = 0; private jumpHeld = false; private skims = new Set<Obstacle>(); private n = new THREE.Vector3(); private takeYaw = 0;
  /** How hard the snow pushes back, in g. Under 1 over a roller, over 1 in a dip or a hard carve. */
  load = 1; yawRate = 0; roll = 0; powder = 0; super: (SuperMove & { u: number; left: number; from: [number, number]; check: number }) | null = null;
  events: RideEvent[] = [];
  constructor(private field: Heightfield, private forest: Pick<Forest, 'around'>) {}
  get speed() { return this.vel.length(); }
  reset(x: number, z: number, yaw: number, speed: number) {
    this.pos.set(x, this.field.surface(x, z, this.normal), z); this.up.copy(this.normal); this.yaw = yaw; this.vel.set(Math.sin(yaw), 0, Math.cos(yaw)).projectOnPlane(this.normal).setLength(Math.max(.01, speed));
    this.edge = this.crouch = this.charge = this.spin = this.flip = this.spinRate = this.flipRate = this.grabTime = this.airTime = this.bail = this.slip = this.skid = this.yawRate = this.roll = 0; this.load = 1; this.super = null; this.grounded = true; this.jumpHeld = false; this.switchStance = false; this.skims.clear();
  }
  /** Splits each frame into whole steps, so what you see is always where the board is now. */
  update(dt: number, c: Controls) { this.impact = 0; if (dt <= 0) return; dt = Math.min(dt, .1); const n = Math.max(1, Math.ceil(dt / STEP - .02)); for (let i = 0; i < n; i++) this.step(dt / n, c); }

  /** Launches a Supermove. From the snow it throws you skyward; in the air it spends the time you have left. */
  startSuper(m: SuperMove, aim: THREE.Vector3) {
    if (this.super || this.bail > 0) return false; const v = this.vel;
    if (this.grounded) { v.addScaledVector(this.normal, 1.5); v.y += 9.5; const flat = Math.hypot(v.x, v.z); if (flat < 11) v.addScaledVector(aim, 11 - flat); this.pos.y += .06; this.grounded = false; this.airTime = 0; this.takeYaw = this.yaw; this.spin = this.flip = this.roll = this.grabTime = 0; }
    else if (this.fallTime() < 1.9) v.y = Math.max(v.y, 0) + 7.5;
    // bend the flight back toward the line, so you come down where the snow is clear
    const flat = Math.hypot(v.x, v.z), dir = new THREE.Vector3(v.x, 0, v.z).normalize().lerp(aim, .85).normalize(); v.x = dir.x * flat; v.z = dir.z * flat;
    this.charge = 0; this.jumpHeld = false; this.super = { ...m, u: 0, left: this.fallTime(), from: [this.spin, this.flip], check: 0 }; this.events.push({ type: 'super', name: m.name }); return true;
  }
  /** Seconds until the board meets the snow on this flight. */
  private fallTime() { const p = this.pos.clone(), v = this.vel.clone(), h = 1 / 20; for (let t = 0; t < 9; t += h) { v.y -= G * FLOAT * h; v.multiplyScalar(1 - .0016 * v.length() * h); p.addScaledVector(v, h); if (p.y < this.field.height(p.x, p.z)) return t; } return 9; }

  private step(dt: number, c: Controls) {
    if (this.bail > 0) return this.tumble(dt);
    const v = this.vel; v.y -= G * (this.super ? FLOAT : 1) * dt;
    if (this.grounded) this.carve(dt, c); else this.fly(dt, c);
    const sp = v.length(); if (sp > 46) v.multiplyScalar(46 / sp);
    this.pos.addScaledVector(v, dt);
    const h = this.field.surface(this.pos.x, this.pos.z, this.n), gap = this.pos.y - h;
    if (this.grounded) {
      const into = v.dot(this.n);
      // The board stays down over gentle rolls and lets go where the slope drops away faster than gravity.
      if (gap > .002 && into > 14 * dt && sp > 5) { this.grounded = false; this.airTime = 0; this.takeYaw = this.yaw; this.spin = this.flip = this.grabTime = 0; this.events.push({ type: 'takeoff' }); }
      else { this.load = damp(this.load, clamp(-into / (G * dt), 0, 3.5), 14, dt); this.pos.y = h; if (into < 0 || gap > 0) { const s0 = v.length(); v.addScaledVector(this.n, -into); if (into > 0) v.setLength(s0); } this.normal.copy(this.n); }
    } else { this.load = damp(this.load, 0, 9, dt); if (gap <= 0) this.land(h); }
    this.up.lerp(this.grounded ? this.normal : this.airUp(), 1 - Math.exp(-(this.grounded ? 14 : 2.2) * dt)).normalize();
    if (!this.super) this.collide();
  }
  private airUp() { this.field.normal(this.pos.x + this.vel.x * .5, this.pos.z + this.vel.z * .5, this.normal); return this.normal; }

  private carve(dt: number, c: Controls) {
    const v = this.vel, n = this.normal; v.addScaledVector(n, -Math.min(0, v.dot(n)));
    const sp = v.length(), fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)).projectOnPlane(n).normalize();
    this.brake = damp(this.brake, clamp(-c.y), 7, dt); this.tuck = damp(this.tuck, clamp(c.y) * (1 - Math.abs(c.x) * .6), 5, dt);
    this.edge = damp(this.edge, c.x, Math.abs(c.x) > Math.abs(this.edge) ? 7.5 : 9, dt); this.roll = damp(this.roll, 0, 10, dt);
    // Turning radius grows with speed, as it does on a real sidecut. Charging a jump settles the board.
    const grip = 15.5 * (1 + this.brake * .45) * (1 - this.charge * .25) * clamp(.35 + this.load * .65, .45, 1.35), rate = Math.min(2.5, grip / Math.max(sp, 3) + .16) * (1 + this.brake * .35);
    // The board has mass: turns build and release instead of snapping. A light board over a roller barely bites.
    this.yawRate = damp(this.yawRate, -this.edge * rate, 11, dt); this.yaw += this.yawRate * dt;
    // With no input the nose drifts back to the fall line, more so when slow.
    const fall = Math.atan2(n.x, n.z), rest = (1 - Math.abs(c.x)) * (sp < 5 ? 1.5 : .10) * smooth(.03, .2, Math.hypot(n.x, n.z)); this.yaw = dampAngle(this.yaw, fall, rest, dt);
    const track = Math.atan2(v.x, v.z), off = sp > .5 ? wrapPi(this.yaw - track) : 0; this.slip = damp(this.slip, off, 12, dt);
    if (sp > .3) { const hold = lerp(5.2, 9.5, Math.abs(this.edge)) * (1 - this.powder * .35), turn = off * (1 - Math.exp(-hold * dt)); v.applyAxisAngle(n, turn); v.multiplyScalar(1 - Math.min(.5, Math.abs(turn)) * .10); } else v.addScaledVector(fwd, .6 * dt);
    const s = v.length(), g = Math.max(0, n.y) * G, mu = (lerp(.045, .030, this.tuck) + Math.abs(this.edge) * .018 + this.powder * .035) * clamp(this.load, .3, 1.8), drag = lerp(.0042, .0027, this.tuck) + this.powder * .0022;
    v.multiplyScalar(Math.max(0, 1 - (mu * g + drag * s * s + this.brake * (7.5 + s * .12)) * dt / Math.max(s, .5)));
    // a push to get moving on the flats
    if (s < 4.5 && this.brake < .2) v.addScaledVector(fwd, 3.2 * dt);
    this.skid = clamp(Math.abs(this.slip) * 1.6 + this.brake * .9);
    if (c.jump) { this.charge = Math.min(1, this.charge + dt * 2.1); this.jumpHeld = true; }
    else if (this.jumpHeld) { this.jumpHeld = false; const q = this.charge; this.charge = 0; v.addScaledVector(n, 1.2).add(new THREE.Vector3(0, 2.3 + 3.6 * q, 0)); this.pos.y += .06; this.grounded = false; this.airTime = 0; this.takeYaw = this.yaw; this.spin = this.flip = this.grabTime = 0; this.spinRate = this.yawRate * (.35 + q * .9); this.events.push({ type: 'pop', charge: q }); }
    this.crouch = damp(this.crouch, this.charge * .75, 14, dt);
  }
  private fly(dt: number, c: Controls) {
    this.airTime += dt;
    // Letting go a beat after the lip still counts as popping off it.
    if (this.jumpHeld && !c.jump && this.airTime < .22) { this.vel.y += 1.6 + 3.2 * this.charge; this.events.push({ type: 'pop', charge: this.charge }); this.jumpHeld = false; }
    if (this.airTime >= .22 || !this.jumpHeld) { this.charge = 0; this.jumpHeld = false; } this.crouch = damp(this.crouch, 0, 6, dt); this.brake = damp(this.brake, 0, 8, dt); this.tuck = damp(this.tuck, 0, 5, dt); this.edge = damp(this.edge, c.x * .3, 5, dt); this.skid = 0;
    const s = this.vel.length(); this.vel.multiplyScalar(1 - .0016 * s * dt);
    if (this.super) return this.perform(dt);
    const ground = this.pos.y - this.field.height(this.pos.x + this.vel.x * .3, this.pos.z + this.vel.z * .3), soon = ground < Math.max(1.2, -this.vel.y * .42) && this.airTime > .3;
    this.spinRate = damp(this.spinRate, -c.x * 6.6 * (c.grab ? 1.12 : 1) * smooth(.10, .28, this.airTime), Math.abs(c.x) > .1 ? 6 : 3.4, dt); this.flipRate = damp(this.flipRate, -c.y * 5.6 * smooth(.12, .32, this.airTime), Math.abs(c.y) > .3 ? 6 : 3, dt);
    this.spin += this.spinRate * dt; this.flip += this.flipRate * dt;
    // The last moment before touchdown helps you finish a trick you had nearly made.
    if (soon) { const a = Math.round(this.spin / Math.PI) * Math.PI, f = Math.round(this.flip / 6.2832) * 6.2832; if (Math.abs(a - this.spin) < 1.05) { this.spin = damp(this.spin, a, 9, dt); this.spinRate *= 1 - 8 * dt; } if (Math.abs(f - this.flip) < 1.25) { this.flip = damp(this.flip, f, 9, dt); this.flipRate *= 1 - 8 * dt; } }
    if (Math.abs(c.x) < .1 && Math.abs(c.y) < .3 && Math.abs(this.flip) < .5) this.flip = damp(this.flip, 0, 3, dt);
    if (c.grab) this.grabTime += dt;
    const side = new THREE.Vector3(-Math.cos(this.takeYaw), 0, Math.sin(this.takeYaw)); this.vel.addScaledVector(side, c.x * 1.4 * dt);
  }
  /** Turns at a steady rate, like a real tuck, and opens out just before the snow. */
  private perform(dt: number) {
    const m = this.super!; m.left -= dt; if ((m.check += dt) > .12) { m.check = 0; m.left = this.fallTime(); }
    m.u = Math.min(1, m.u + (1 - m.u) * dt / Math.max(dt, m.left - .20)); const k = 1 - Math.min(1, m.u * 3), T = Math.PI * 2;
    this.spin = m.from[0] * k + m.spins * T * m.u; this.flip = m.from[1] * k + m.flips * T * m.u; this.roll = m.rolls * T * m.u + (m.rolls ? 0 : Math.sin(m.u * Math.PI) * m.spins * .16); this.spinRate = m.spins * 3; this.flipRate = m.flips * 3; this.grabTime = 0;
  }
  private land(h: number) {
    if (this.super) {
      const m = this.super, v = this.vel, impact = Math.max(0, -v.dot(this.n)); this.super = null; this.pos.y = h; this.normal.copy(this.n); v.addScaledVector(this.n, -v.dot(this.n)); this.grounded = true; this.impact = 1; this.load = 2.4; this.yaw = Math.atan2(v.x, v.z); this.slip = this.yawRate = this.spin = this.flip = this.roll = this.spinRate = this.flipRate = 0;
      this.events.push({ type: 'land', impact: Math.max(9, impact), air: this.airTime, spins: Math.abs(m.spins) * 2, flips: m.flips, grab: 0, clean: true, super: m.name }); return;
    }
    const v = this.vel, impact = Math.max(0, -v.dot(this.n)), halves = Math.round(this.spin / Math.PI), offS = Math.abs(this.spin - halves * Math.PI), flips = Math.round(this.flip / 6.2832), offF = Math.abs(this.flip - flips * 6.2832), clean = offS < .5 && offF < .55 && impact < 11;
    this.pos.y = h; this.normal.copy(this.n);
    if (offF > 1.35 || impact > 19 || (offS > 1.2 && impact > 5 && this.airTime > .7)) { this.crash(offF > 1.35 ? 'Under-rotated' : impact > 19 ? 'Too heavy' : 'Landed sideways'); return; }
    v.addScaledVector(this.n, -v.dot(this.n)); if (!clean) v.multiplyScalar(.82); v.multiplyScalar(1 - clamp((impact - 6) / 40)); this.load = 1 + impact * .16; this.yawRate = 0;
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
