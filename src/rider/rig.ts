import * as THREE from 'three';
import { clamp, damp, lerp, smooth } from '../core/math';
import { dress, SNOWED } from './look';
import { dressHead, HEAD_PARTS } from './face';
import type { Rider } from './crew';

/** What the game needs from anything that can ride a board. */
export interface Rig { root: THREE.Group; pivot: number; rail: number; tall: number; update(dt: number, p: Pose): void; wear(r: Rider, weave: THREE.Texture): void }

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), X = V(1), Y = V(0, 1), Z = V(0, 0, 1);
export const qx = (a: number) => new THREE.Quaternion().setFromAxisAngle(X, a), qy = (a: number) => new THREE.Quaternion().setFromAxisAngle(Y, a), qz = (a: number) => new THREE.Quaternion().setFromAxisAngle(Z, a);

export interface Pose { edge: number; crouch: number; steer: number; speed: number; tuck: number; brake: number; air: number; airTime: number; grab: number; spin: number; flip: number; impact: number; bail: number; cheer: number; idle: number; switchStance: boolean; load: number }
export const restPose = (): Pose => ({ edge: 0, crouch: .2, steer: 0, speed: 0, tuck: 0, brake: 0, air: 0, airTime: 0, grab: 0, spin: 0, flip: 0, impact: 0, bail: 0, cheer: 0, idle: 0, switchStance: false, load: 1 });

/** Bone bookkeeping shared by two legs and four: world-space aiming and two-bone reach. */
export class Skeleton {
  protected bones: Record<string, THREE.Bone> = {}; protected rest: Record<string, THREE.Vector3> = {}; protected Q: Record<string, THREE.Quaternion> = {}; protected parts: Record<string, THREE.SkinnedMesh> = {};
  protected learn(scene: THREE.Object3D) {
    scene.updateMatrixWorld(true);
    scene.traverse((o) => { if ((o as THREE.Bone).isBone) { this.bones[o.name] = o as THREE.Bone; this.rest[o.name] = o.getWorldPosition(V()); this.Q[o.name] = new THREE.Quaternion(); } if ((o as THREE.SkinnedMesh).isSkinnedMesh) { const m = o as THREE.SkinnedMesh; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; this.parts[(m.material as THREE.Material).name] = m; } });
  }
  protected put(n: string, q: THREE.Quaternion) { this.Q[n].copy(q); const b = this.bones[n], p = b.parent && this.Q[b.parent.name]; b.quaternion.copy(p ? p.clone().invert().multiply(q) : q); }
  protected seg(a: string, b: string) { return V().subVectors(this.rest[b], this.rest[a]); }
  /** Two-bone reach. Returns the two segment directions. */
  protected ik(from: THREE.Vector3, to: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3): [THREE.Vector3, THREE.Vector3] {
    const d = V().subVectors(to, from), L = clamp(d.length(), Math.abs(l1 - l2) + .01, l1 + l2 - .002); d.normalize();
    const c = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), a = Math.acos(clamp(c, -1, 1)), side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(), u = d.clone().multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a));
    return [u, V().copy(from).addScaledVector(d, L).sub(V().copy(from).addScaledVector(u, l1)).normalize()];
  }
  protected aim(n: string, child: string | THREE.Vector3, dir: THREE.Vector3, base: THREE.Quaternion) { const r = (typeof child === 'string' ? this.seg(n, child) : child.clone()).normalize().applyQuaternion(base); this.put(n, new THREE.Quaternion().setFromUnitVectors(r, dir.clone().normalize()).multiply(base)); }
}

/**
 * Procedural snowboarder. Feet are locked to the bindings by leg IK, the pelvis rides on springs,
 * and the spine, head and arms answer to edge pressure, speed, air and landings.
 */
export class RiderRig extends Skeleton implements Rig {
  readonly size = .80; readonly pivot = .66; readonly rail = .103; readonly tall = 1.38; private blinkAt = 2; private gaze = new THREE.Vector2(); private mood = { smile: .4, open: 0, worry: 0 }; private readonly headSize = 1.19;
  readonly root = new THREE.Group();
  private s = { crouch: .2, cv: 0, edge: 0, yaw: 0, bend: 0, air: 0, grab: 0, tuck: 0, brake: 0, bail: 0, cheer: 0 }; private armL = V(.8, -.5, .3); private armR = V(-.8, -.4, .2); private t = 0;
  private strands: { names: string[]; p: THREE.Vector3[]; o: THREE.Vector3[]; len: number[] }[] = [];

  constructor(scene: THREE.Object3D) {
    super(); this.learn(scene);
    // kids: a smaller frame, with a head just a little bigger than life so faces read at speed
    this.root.add(scene); this.root.scale.setScalar(this.size); this.bones.head.scale.setScalar(this.headSize);
    for (const n of ['C', 'L', 'R']) { const names = [1, 2, 3].map((i) => `hair${n}${i}`), p = names.map((k) => this.rest[k].clone()); p.push(p[2].clone().add(V(0, -.13, .01))); this.strands.push({ names, p, o: p.map((q) => q.clone()), len: [0, 1, 2].map((i) => p[i].distanceTo(p[i + 1]) * this.size * this.headSize) }); }
  }
  wear({ look }: Rider, weave: THREE.Texture) { const l = look!; for (const [k, m] of Object.entries(this.parts)) { (m.material as THREE.Material).dispose(); m.material = HEAD_PARTS.has(k) ? dressHead(k, l) : dress(k, l, weave); } }

  update(dt: number, p: Pose) {
    SNOWED.uCake.value = cakeUp(SNOWED.uCake.value, p, dt); const s = this.s; this.t += dt; const t = this.t;
    // crouch is a real spring, so landings compress and rebound
    const want = clamp(p.crouch + p.tuck * .42 + p.air * lerp(.30, .62, p.grab) * smooth(0, .35, p.airTime + .1) + Math.abs(p.edge) * .22 * (1 - p.air), 0, 1.15) * (1 - p.cheer * .8);
    const kk = Math.min(dt, .033); s.cv += ((want - s.crouch) * 130 - s.cv * 15 + p.impact * 26 + (p.load - 1) * 9 * (1 - p.air)) * kk; s.crouch = clamp(s.crouch + s.cv * kk, -.08, 1.25); if (s.crouch <= -.08 || s.crouch >= 1.25) s.cv = 0;
    s.edge = damp(s.edge, p.edge, 11, dt); s.yaw = damp(s.yaw, p.steer * .30 + clamp(p.spin * .11, -.8, .8), 7, dt); s.air = damp(s.air, p.air, 8, dt); s.grab = damp(s.grab, p.grab, 11, dt); s.tuck = damp(s.tuck, p.tuck, 6, dt); s.brake = damp(s.brake, p.brake, 7, dt); s.bail = damp(s.bail, p.bail, 12, dt); s.cheer = damp(s.cheer, p.cheer, 5, dt);
    const e = s.edge, c = s.crouch, nose = p.switchStance ? -1 : 1, breathe = Math.sin(t * 1.9) * .006 * (1 - Math.min(1, p.speed / 10)), chop = Math.min(1, p.speed / 22) * (1 - s.air) * .010 * (Math.sin(t * 31) + Math.sin(t * 23.3 + 1));
    const hip = V(nose * (.03 + s.tuck * .05) - s.brake * nose * .05, .95 - c * .37 + breathe + chop, -.02 + e * .13 - c * .07 * (1 - Math.max(0, e)) + s.brake * -.02);
    // pelvis and spine: fold at the hip, unweight the outside, wind toward the nose
    const bend = .10 + c * .52 + s.tuck * .28 + s.grab * .30, side = nose * (s.tuck * .10 + .05), yaw = nose * (.42 + s.tuck * .25) * (1 - s.cheer * .8) + s.yaw, counter = -e * .46;
    const Qh = qy(yaw * .35).multiply(qx(bend * .55 + counter * .25)).multiply(qz(-side * .3)); this.bones.hips.position.copy(hip); this.put('hips', Qh);
    const Qs = qy(yaw * .62).multiply(qx(bend * .85 + counter * .6)).multiply(qz(-side * .7 - s.grab * .10)); this.put('spine', Qs);
    const Qc = qy(yaw * .95).multiply(qx(bend * 1.02 + counter - s.cheer * .15)).multiply(qz(-side - s.grab * .16 + Math.sin(t * 1.3) * .01)); this.put('chest', Qc);
    const look = nose * 1.12 * (1 - s.cheer * .85) + s.yaw * 1.6; this.put('neck', qy(lerp(yaw, look, .55)).multiply(qx(bend * .40 + counter * .4))); this.put('head', qy(look).multiply(qx(.06 + s.tuck * .06 + c * .05)).multiply(qz(-e * .10)));
    // legs
    const at = (n: string, pn: string, pp: THREE.Vector3) => this.seg(pn, n).applyQuaternion(this.Q[pn]).add(pp), Pspine = at('spine', 'hips', hip), Pchest = at('chest', 'spine', Pspine);
    for (const [k, sx] of [['L', 1], ['R', -1]] as const) {
      const h = at('thigh' + k, 'hips', hip), a = this.rest['foot' + k], [u, v] = this.ik(h, a, this.seg('thigh' + k, 'shin' + k).length(), this.seg('shin' + k, 'foot' + k).length(), V(sx * (.42 + c * .25), .1, 1));
      this.aim('thigh' + k, 'shin' + k, u, qy(sx * .12)); this.aim('shin' + k, 'foot' + k, v, qy(sx * .10)); this.put('foot' + k, new THREE.Quaternion());
    }
    // arms: a loose guard that opens for balance, lifts with air, tucks at speed
    const wob = Math.sin(t * 2.3) * .05, up = s.air * .42 + Math.abs(e) * .22 + s.brake * .3, fl = s.bail;
    const f = V(.86, -.66 + up + wob - s.tuck * .20, .42 + e * .18), b = V(-.84, -.58 + up * .8 - wob + s.tuck * .1, .06 - Math.max(0, e) * .30 - s.tuck * .3); if (nose < 0) { const q = f.clone(); f.set(-b.x, b.y, b.z); b.set(-q.x, q.y, q.z); }
    if (fl > .01) { f.lerp(V(.7 + Math.sin(t * 13) * .5, .8, Math.cos(t * 11) * .6), fl); b.lerp(V(-.7, .7 + Math.cos(t * 12) * .4, Math.sin(t * 14) * .7), fl); }
    if (s.cheer > .01) { f.lerp(V(.42, 1.0 + Math.sin(t * 9) * .12, .1), s.cheer); b.lerp(V(-.42, 1.0 + Math.sin(t * 9 + 1.3) * .12, .1), s.cheer); }
    const r = 1 - Math.exp(-10 * dt); this.armL.lerp(f, r); this.armR.lerp(b, r);
    for (const [k, sx, d] of [['L', 1, this.armL], ['R', -1, this.armR]] as const) {
      const sh = at('uparm' + k, 'chest', Pchest); let u = d.clone().normalize().applyQuaternion(Qc);
      const lead = k === (nose > 0 ? 'L' : 'R'); let w = V(sx * (lead ? .66 : .86) - sx * s.tuck * .3, (lead ? -.14 : -.30) + s.cheer * 1.3 + up * .35, (lead ? .66 : .42) - s.cheer * .5).normalize().applyQuaternion(Qc);
      if (k === (nose > 0 ? 'R' : 'L') && s.grab > .01) { const [gu, gw] = this.ik(sh, V(sx * .02, .05, .17), this.seg('uparm' + k, 'foarm' + k).length(), this.seg('foarm' + k, 'hand' + k).length() + .05, V(sx, .1, .3)); u = u.lerp(gu, s.grab).normalize(); w = w.lerp(gw, s.grab).normalize(); }
      this.aim('uparm' + k, 'foarm' + k, u, Qc); this.aim('foarm' + k, 'hand' + k, w, Qc); this.aim('hand' + k, V(sx * .09, -.065, .025), w.clone().add(V(0, -.12, 0)), Qc);
    }
    this.root.updateMatrixWorld(true); this.hair(dt);
    // blink now and then, and look where the board is going
    this.blinkAt -= dt; if (this.blinkAt < -.16) this.blinkAt = 1.6 + Math.random() * 3.2; const blink = Math.max(this.blinkAt < 0 ? Math.sin(-this.blinkAt / .16 * Math.PI) : 0, p.bail * .9, p.cheer * .10), m = this.mood;
    m.smile = damp(m.smile, clamp(.62 + p.cheer * .38 + s.air * .5 + s.tuck * .1 - s.bail * 1.4, 0, 1), 6, dt); m.open = damp(m.open, clamp(p.cheer * .8 + s.air * (.55 + s.grab * .25) + s.bail * .7, 0, 1), 7, dt); m.worry = damp(m.worry, s.bail, 9, dt); this.express({ blink, ...m, smile: m.smile * (1 - m.open * .35) });
    this.gaze.set(damp(this.gaze.x, clamp(p.steer * .3, -.3, .3), 6, dt), damp(this.gaze.y, .03 + p.speed * .002, 6, dt)); for (const n of ['eyeL', 'eyeR']) this.bones[n]?.quaternion.setFromEuler(new THREE.Euler(this.gaze.y, this.gaze.x, 0));
  }
  private express(f: Record<string, number>) { for (const k of HEAD_PARTS) { const m = this.parts[k], d = m?.morphTargetDictionary; if (d) for (const n in f) if (n in d) m.morphTargetInfluences![d[n]] = f[n]; } }
  private hair(dt: number) {
    const head = this.bones.head, hq = head.getWorldQuaternion(new THREE.Quaternion()), h = Math.min(dt, .033);
    for (const st of this.strands) {
      const root = this.seg('head', st.names[0]).applyMatrix4(head.matrixWorld), jump = root.distanceTo(st.p[0]) > 3; if (jump) st.p.forEach((q, i) => { q.copy(root).add(V(0, -.12 * i, 0)); st.o[i].copy(q); });
      st.p[0].copy(root);
      for (let i = 1; i < 4; i++) { const v = st.p[i].clone().sub(st.o[i]).multiplyScalar(Math.exp(-3.2 * h)); st.o[i].copy(st.p[i]); st.p[i].add(v).add(V(0, -9.8 * h * h, 0)); }
      const back = V(0, 0, -1).applyQuaternion(hq), c = head.getWorldPosition(V()).add(V(0, .06, 0)), chest = this.bones.chest.matrixWorld, inv = chest.clone().invert(), W = V();
      for (let k = 0; k < 3; k++) for (let i = 1; i < 4; i++) {
        const d = st.p[i].clone().sub(st.p[i - 1]), L = d.length() || 1; st.p[i].copy(st.p[i - 1]).addScaledVector(d, st.len[i - 1] / L);
        const o = st.p[i].clone().sub(c), r = st.names[0][4] === 'C' ? .150 : .122, l = o.length(); if (l < r) st.p[i].addScaledVector(o, (r - l) / l); // hair lies on the back and over the hood, never through them
        W.copy(st.p[i]).applyMatrix4(inv); const wall = -(i === 1 ? .085 : .112) - .066 * Math.exp(-(((W.y - .20) / .085) ** 2)); if (W.y < .34 && W.z > wall) { W.z = wall; W.x = clamp(W.x, -.13, .13); st.p[i].copy(W.applyMatrix4(chest)); }
        const b = st.p[i].clone().sub(root).dot(back); if (b < -.02) st.p[i].addScaledVector(back, -.02 - b);
      }
      let pq = hq; for (let i = 0; i < 3; i++) { const a = this.rest[st.names[i]], b = i < 2 ? this.rest[st.names[i + 1]] : a.clone().add(V(0, -.13, .01)), r = V().subVectors(b, a).normalize().applyQuaternion(pq), q = new THREE.Quaternion().setFromUnitVectors(r, st.p[i + 1].clone().sub(st.p[i]).normalize()).multiply(pq); this.bones[st.names[i]].quaternion.copy(pq.clone().invert().multiply(q)); pq = q; }
    }
    this.root.updateMatrixWorld(true);
  }
}

/** How much snow is stuck to you, 0 to 1. A fall plasters you; air time shakes it loose. */
export const cakeUp = (v: number, p: Pose, dt: number) => clamp(v + dt * (p.bail > .1 ? 1.6 : p.air > .5 ? -.10 : Math.min(1, p.speed / 20) * (.03 + Math.abs(p.edge) * .07 + p.brake * .15) * (.95 - v)), 0, 1);
