import * as THREE from 'three';
import { clamp, damp, lerp, smooth, valueNoise } from '../core/math';
import type { Heightfield } from '../world/heightfield';
import type { RiderPhysics } from '../rider/physics';
import type { Route } from '../route/route';
import { U } from '../render/atmosphere';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export type Shot = 'title' | 'plan' | 'chase' | 'finish';

/** Every camera move in the game, flown as one drone so cuts become glides. */
export class Drone {
  readonly cam = new THREE.PerspectiveCamera(55, 1, .3, 16000); focus = V(); shadow = 90; cell = .5; shot: Shot = 'title';
  /** Which side to film a Supermove from (0: either), and how long to stay there after the landing. */
  show = 0; linger = 0; private snug = 1;
  private look = V(); private was = V(); private drift = V(); private t = 0; private blend = 1; private fromP = V(); private fromL = V(); private fromF = 55; private blendTime = 1.6; private head = V(0, 0, 1); private roll = 0; private shake = 0; private boom = 0; view = 0; tall = 1.42; private cine = 0; private side = 1;
  plan = { x: 0, z: 520, dist: 760 }; private planNow = { x: 0, z: 520, dist: 760 };
  constructor(private field: Heightfield) {}
  /** Portrait screens need a wider lens to hold the same width of mountain. */
  private lens(f: number) { const a = this.cam.aspect; return a >= 1.2 ? f : 2 * Math.atan(Math.tan(f * Math.PI / 360) * lerp(1, 1.42, smooth(1.2, .5, a))) * 180 / Math.PI; }
  go(s: Shot, time = 1.8) { if (s === this.shot && this.blend >= 1) return; this.shot = s; this.fromP.copy(this.cam.position); this.fromL.copy(this.look); this.fromF = this.cam.fov; this.blend = 0; this.blendTime = time; this.t = 0; this.boom = 0; }
  kick(a: number) { this.shake = Math.min(1, this.shake + a); }
  snapPlan() { Object.assign(this.planNow, this.plan); }

  update(dt: number, r: RiderPhysics, route: Route | null, s: number) {
    // how fast the rider really moves on screen, slow motion included, so the camera never trails or overshoots
    this.drift.copy(r.pos).sub(this.was).divideScalar(Math.max(dt, 1e-4)); if (this.drift.lengthSq() > 5000) this.drift.set(0, 0, 0); this.was.copy(r.pos);
    this.t += dt; const P = V(), L = V(); let fov = 55;
    if (this.shot === 'title') {
      // slow orbit past the rider waiting on the summit
      const a = -.10 + Math.sin(this.t * .09) * .26, d = (this.cam.aspect < 1 ? 6.4 : 5.2) * (.42 + .4 * this.tall); L.copy(r.pos).add(V(0, .12 + this.tall * .56, 0));
      const side = this.cam.aspect > 1.1 ? (this.cam.aspect > 1.9 ? 2.5 : 1.35) * (.42 + .4 * this.tall) : 0, c = V(Math.sin(a), 0, Math.cos(a)), z = .42 + .4 * this.tall; P.copy(r.pos).addScaledVector(c, -d).add(V(0, (1.7 + Math.sin(this.t * .13) * .2) * z, 0)); const right = V(-c.z, 0, c.x); L.addScaledVector(right, -side).addScaledVector(c, 3); if (this.cam.aspect <= 1.1) L.y -= .75 * z; fov = 46;
    } else if (this.shot === 'plan') {
      const n = this.planNow, k = 1 - Math.exp(-5 * dt); n.x += (this.plan.x - n.x) * k; n.z += (this.plan.z - n.z) * k; n.dist += (this.plan.dist - n.dist) * k;
      L.set(n.x, this.field.height(n.x * .5, n.z), n.z); const e = .80; P.set(n.x * .92, L.y + Math.sin(e) * n.dist, n.z + Math.cos(e) * n.dist); fov = 46;
    } else if (this.shot === 'chase') {
      const sp = r.speed, k = clamp(sp / 30), tall = this.cam.aspect < 1 ? 1 : 0; const travel = sp > 1.5 ? V(r.vel.x, 0, r.vel.z).normalize() : V(Math.sin(r.yaw), 0, Math.cos(r.yaw));
      if (route) { const d = route.dir(s + 10 + sp * .7); if (d.dot(travel) > .2) travel.lerp(d, .30).normalize(); }
      this.head.lerp(travel, 1 - Math.exp(-(r.grounded ? 3.1 : 1.6) * dt)).normalize();
      this.boom = damp(this.boom, r.grounded ? 0 : Math.min(1, r.airTime * 1.2), r.grounded ? 1.8 : 3, dt);
      const near = this.view === 1, fit = .62 + .27 * this.tall, back = fit * ((near ? 2.9 : 3.7) + k * (near ? .7 : .9) + tall * .9) + this.boom * 1.8 * (1 - this.cine), high = fit * ((near ? 1.35 : 1.95) + k * .55 + tall * .5) + this.boom * .8;
      // a Supermove earns its own shot: the drone swings out to the side and holds you in frame
      if (r.super && this.cine < .02) this.side = this.show || (r.super.spins || Math.random() < .5 ? -1 : 1); if (r.super) this.linger = 0; else if (this.linger > 0) this.linger -= dt; if (r.bail > 0) this.linger = 0; const star = r.super || this.linger > 0; this.cine = damp(this.cine, star ? 1 : 0, star ? 2.6 : 1.7, dt); this.snug = damp(this.snug, this.show && this.linger > 0 ? .70 : 1, 3, dt); const swing = this.cine * (this.show ? 1.75 : 1.05) * this.side, hx = this.head.x * Math.cos(swing) + this.head.z * Math.sin(swing), hz = this.head.z * Math.cos(swing) - this.head.x * Math.sin(swing), arm = V(hx, 0, hz);
      const n = r.normal, slope = -(n.x * this.head.x + n.z * this.head.z) / n.y; // drop per metre ahead
      P.copy(r.pos).addScaledVector(arm, -lerp(back, (2.1 + this.tall * 1.7 + tall * .8) * this.snug, this.cine)).add(V(0, high * (1 - this.cine * .7) - slope * back * .72 * (1 - this.cine), 0)); L.copy(r.pos).addScaledVector(this.head, 7.5 + k * 5).add(V(0, .95 + slope * (7.5 + k * 5) * .82 + (near ? .3 : 0), 0)); L.lerp(V(r.pos.x, r.pos.y + this.tall * .5, r.pos.z), .96 * (1 - (1 - this.cine) ** 4));
      P.addScaledVector(this.drift, 1 / 16); L.addScaledVector(this.drift, 1 / 13); fov = lerp(lerp(52, 65, k * k * .55 + k * .45), 52, this.cine); U.uClear.value = lerp(3, 9, this.cine); this.roll = damp(this.roll, -r.edge * .055 * k, 4, dt);
    } else { const a = this.t * .30 + 2.5 + Math.atan2(r.vel.x, r.vel.z); P.copy(r.pos).add(V(Math.sin(a) * 6.2, 1.9 + Math.sin(this.t * .2) * .5, Math.cos(a) * 6.2)); L.copy(r.pos).add(V(0, this.cam.aspect < 1 ? .1 : this.tall * .62, 0)); fov = 48 - (1.42 - this.tall) * 12; }
    if (this.shot !== 'chase') this.roll = damp(this.roll, 0, 3, dt);

    const chase = this.shot === 'chase' && this.blend >= 1;
    if (this.blend < 1) { this.blend = Math.min(1, this.blend + dt / this.blendTime); const e = this.blend * this.blend * this.blend * (this.blend * (this.blend * 6 - 15) + 10); P.lerpVectors(this.fromP, P, e); L.lerpVectors(this.fromL, L, e); fov = lerp(this.fromF, this.lens(fov), e); const far = this.fromP.distanceTo(P); P.y += Math.sin(e * Math.PI) * Math.min(60, far * .05); } else fov = this.lens(fov);
    if (chase) { const q = 1 - Math.exp(-16 * dt); this.cam.position.lerp(P, q); this.look.lerp(L, 1 - Math.exp(-13 * dt)); } else { this.cam.position.copy(P); this.look.copy(L); }
    const floor = this.field.height(this.cam.position.x, this.cam.position.z) + (this.shot === 'plan' ? 20 : 1.15); if (this.cam.position.y < floor) this.cam.position.y = floor;
    this.shake = damp(this.shake, 0, 3.4, dt); const amp = this.shake * .35 + (this.shot === 'chase' && r.grounded ? clamp((r.speed - 14) / 26) * .022 : 0), T = this.t * 17;
    this.cam.fov = damp(this.cam.fov, fov, this.blend < 1 ? 60 : 5, dt); this.cam.up.set(0, 1, 0); this.cam.lookAt(this.look); this.cam.rotateZ(this.roll); this.cam.rotateX((valueNoise(T, 3) - .5) * amp); this.cam.rotateY((valueNoise(9, T) - .5) * amp);
    this.cam.near = this.shot === 'plan' ? 4 : .25; this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
    // Detail follows whatever the shot is about.
    const gap = Math.max(0, this.cam.position.y - this.field.height(this.cam.position.x, this.cam.position.z));
    if (gap > 90) { this.focus.copy(this.look); this.focus.y = this.field.height(this.look.x, this.look.z); this.cell = gap > 320 ? 2 : 1; this.shadow = 200; }
    else { const f = this.cam.getWorldDirection(V()).setY(0).normalize(); this.focus.copy(this.cam.position).addScaledVector(f, 24); this.focus.y = this.field.height(this.focus.x, this.focus.z); this.cell = .5; this.shadow = 42; }
  }
}
