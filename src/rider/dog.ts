import * as THREE from 'three';
import { clamp, damp, lerp, smooth } from '../core/math';
import { atmospheric } from '../render/atmosphere';
import type { Quality } from '../core/quality';
import type { Coat, Rider } from './crew';
import { boardArt } from './look';
import { qx, qy, qz, Skeleton, V, type Pose, type Rig } from './rig';

const lin = (c: string) => new THREE.Color(c);
const HEAD = 'varying vec3 vBind, vBN; varying vec4 vWear; attribute vec4 color;';

/** Fur is grown as thin shells over the sculpt: each shell keeps only the strands long enough to reach it. */
function furMaterial(c: Coat, ear: boolean, wind: THREE.IUniform) {
  const m = new THREE.MeshStandardMaterial({ roughness: .78 });
  return atmospheric(m, (s) => {
    Object.assign(s.uniforms, { cA: { value: lin(ear ? c.ear : c.fur) }, cB: { value: lin(ear ? c.ear : c.pale) }, uLen: { value: c.length * (ear ? 1.1 : 1) }, uDen: { value: c.density }, uShag: { value: c.shag }, uWind: wind });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEAD} attribute float shell; varying float vShell; uniform float uLen, uShag, uTime; uniform vec3 uWind;`)
      .replace('#include <begin_vertex>', `vec3 transformed = position; vBind = position; vBN = normal; vWear = color; vShell = shell; float L = uLen * color.z / 0.74;
        vec3 groom = normalize(vec3(-1.0, mix(-0.55, -1.1, uShag), 0.0)); groom -= normal * dot(groom, normal); float clump = sin(position.x * 71.0 + position.y * 43.0) * sin(position.z * 67.0 - position.y * 31.0);
        vec3 flow = groom * (0.75 + 0.35 * uShag) + uWind * (1.0 + 0.3 * sin(uTime * 19.0 + position.x * 21.0 + position.y * 17.0)) + vec3(0.0, clump, clump) * 0.30 * uShag;
        transformed += (normal * shell * (1.0 - 0.25 * shell) + flow * shell * shell * 0.8) * L;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind, vBN; varying vec4 vWear; varying float vShell; uniform vec3 cA, cB; uniform float uDen, uShag;')
      .replace('#include <map_fragment>', `vec3 q = vBind * uDen, id = floor(q), f = fract(q) - 0.5; vec3 bn = normalize(vBN); f -= bn * dot(f, bn);
        float h = fract(sin(dot(id, vec3(127.1, 311.7, 74.7))) * 43758.5453), h2 = fract(h * 57.31), far = smoothstep(0.5, 1.6, length(fwidth(q)));
        float tall = 0.35 + 0.65 * h, thin = 0.62 * (1.0 - vShell / tall); if (vWear.z < 0.03 || vShell > mix(tall, 0.80, far) || length(f) > mix(thin + 0.06, 1.0, far)) discard;
        float tone = smoothstep(0.0, 1.0, vWear.w + (h2 - 0.5) * 0.35); vec3 c = mix(cA, cB, tone); c *= mix(0.42, 1.12, pow(vShell, 0.7)) * (0.84 + 0.32 * h2); diffuseColor.rgb = c;`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vWear.x; reflectedLight.directDiffuse *= mix(0.55, 1.0, vWear.x); { vec3 V = normalize(uCam - vAirPos); float rim = pow(1.0 - max(dot(geometryNormal, normalize(vViewPosition)), 0.0), 3.0); reflectedLight.directSpecular += gSunLit * diffuseColor.rgb * rim * 0.22 * (0.4 + vShell); }');
  }, 'fur', true);
}

function skin(part: string, c: Coat, blink: THREE.IUniform): THREE.Material {
  const P: Record<string, THREE.MeshPhysicalMaterialParameters> = { coat: { roughness: .8 }, ears: { roughness: .8 }, eyes: { roughness: .15, clearcoat: .6, clearcoatRoughness: .05, envMapIntensity: .45 }, nose: { roughness: .32, clearcoat: .6, clearcoatRoughness: .3 }, tongue: { roughness: .35 }, bandana: { roughness: .8, sheen: .3 }, vest: { roughness: .6, sheen: .3 }, board: { roughness: .28, clearcoat: .8, clearcoatRoughness: .1 } };
  const col: Record<string, string[]> = { coat: [c.fur, c.pale, c.nose], ears: [c.ear, c.ear, c.ear], eyes: [c.iris, c.nose, '#75655a'], nose: [c.nose, c.nose, c.nose], tongue: ['#d8576a', '#b33a50', '#b33a50'], bandana: [c.scarf, c.dots, c.dots], vest: [c.vest, c.trim, c.trim], board: ['#ffffff', '#ffffff', '#16181b'] };
  const [ex, ey, ez, er] = c.eyeAt.map((v) => v.toFixed(4));
  const paint: Record<string, string> = {
    coat: `c = mix(cA, cB, vWear.w) * mix(0.55, 0.85, step(vWear.z, 0.2)); float de = length(vec3(B.x - ${ex}, B.y - ${ey}, abs(B.z) - ${ez})); c = mix(c, cC * 0.6, smoothstep(${er} * 1.42, ${er} * 1.12, de));`,
    ears: 'c = cA * 0.7;', nose: 'c = cA;', tongue: 'c = mix(cA, cB, 0.5 * smoothstep(0.004, 0.0, abs(B.z)));',
    eyes: `vec3 e = vec3(B.x - ${ex}, B.y - ${ey}, abs(B.z) - ${ez}) / ${er}; vec3 g = normalize(vec3(0.90, 0.02, 0.38)); float r = acos(clamp(dot(normalize(e), g), -1.0, 1.0)); vec2 k = vec2(B.z > 0.0 ? e.z - e.x * 0.42 : -e.z + e.x * 0.42, e.y);
      c = mix(cC, mix(cA * 2.6, cA * 0.8, smoothstep(0.85, 0.35, r)) * mix(1.5, 0.7, smoothstep(-0.4, 0.4, e.y)), S(0.92 - r)); c = mix(c, vec3(0.01), S(0.45 - r)); c = mix(c, vec3(1.0), S(0.15 - length(k - vec2(0.12, 0.34)))); c = mix(c, vec3(0.6), S(0.07 - length(k - vec2(-0.2, -0.2)))); c = mix(c, cB * 0.8, S(e.y - mix(0.95, -0.7, uBlink)));`,
    bandana: 'vec2 g = vec2(B.x * 0.6 - B.y * 0.8, B.z) * 34.0; g.x += 0.5 * mod(floor(g.y), 2.0); c = mix(cA, cB, S((0.20 - length(fract(g) - 0.5)) / 34.0));',
    vest: `float a = abs(B.z); c = mix(cA, cB, S(0.006 - a)); c = mix(c, cA * 0.6, S(0.0012 - abs(a - 0.010)));`,
    board: 'if (vMapU.x < -0.5) c = cC; else c = vBN.y > 0.0 ? texture2D(tTop, vec2(vMapU.x, 1.0 - vMapU.y)).rgb : texture2D(tBase, vec2(vMapU.x, 1.0 - vMapU.y)).rgb;',
  };
  const isB = part === 'board', m = new THREE.MeshPhysicalMaterial(P[part]);
  return atmospheric(m, (s) => {
    Object.assign(s.uniforms, { cA: { value: lin(col[part][0]) }, cB: { value: lin(col[part][1]) }, cC: { value: lin(col[part][2]) }, uBlink: blink }, isB ? { tTop: { value: boardArt(c, false) }, tBase: { value: boardArt(c, true) } } : {});
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEAD} ${isB ? 'varying vec2 vMapU;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvBind = position; vBN = normal; vWear = color; ${isB ? 'vMapU = uv;' : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vBind, vBN; varying vec4 vWear; uniform vec3 cA, cB, cC; uniform float uBlink; ${isB ? 'varying vec2 vMapU; uniform sampler2D tTop, tBase;' : ''} float S(float d){ return clamp(d / max(fwidth(d), 1e-5) + 0.5, 0.0, 1.0); }`)
      .replace('#include <map_fragment>', `vec3 B = vBind, c = cA; ${paint[part]} diffuseColor.rgb = c;`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vWear.x; reflectedLight.indirectSpecular *= vWear.x * vWear.x;');
  }, 'dog-' + part + c.name);
}

/** A dog on a board: four paws planted, spine and head steering, ears and tail flying behind. */
export class DogRig extends Skeleton implements Rig {
  readonly root = new THREE.Group(); readonly pivot: number; readonly rail: number; readonly tall: number; private inner = new THREE.Group(); private c: Coat; private t = 0; private blinkAt = 1.5; private blink = { value: 0 }; private wind = { value: V() }; private turn = 0;
  private s = { crouch: .2, cv: 0, edge: 0, air: 0, grab: 0, tuck: 0, brake: 0, bail: 0, cheer: 0, yaw: 0, ear: 0, ev: 0, fall: 0, tilt: 0 }; private leg = 0;
  constructor(scene: THREE.Object3D, r: Rider, q: Quality) {
    super(); this.learn(scene); const c = this.c = r.coat!; this.inner.add(scene); this.root.add(this.inner); this.inner.scale.setScalar(c.size); this.pivot = c.pivot; this.rail = .128 * c.boardScale * c.size;
    this.bones.head.scale.setScalar(c.head); this.bones.board.scale.setScalar(c.boardScale); this.leg = this.rest.upL.y - this.rest.pawL.y; this.tall = (this.rest.head.y + .14) * c.size;
    for (const k of ['coat', 'ears']) {
      const base = this.parts[k], g = new THREE.InstancedBufferGeometry(); g.index = base.geometry.index; for (const [n, a] of Object.entries(base.geometry.attributes)) g.setAttribute(n, a as THREE.BufferAttribute);
      const N = Math.round(q.furLayers * (c.shag ? 1.35 : .8)); g.setAttribute('shell', new THREE.InstancedBufferAttribute(new Float32Array(N).map((_, i) => (i + 1) / N), 1)); g.instanceCount = N;
      const f = new THREE.SkinnedMesh(g, furMaterial(c, k === 'ears', this.wind)); f.bind(base.skeleton, base.bindMatrix); f.frustumCulled = false; f.receiveShadow = true; base.parent!.add(f);
    }
  }
  wear(_r: Rider, _w: THREE.Texture) { if (this.dressed) return; this.dressed = true; for (const [k, m] of Object.entries(this.parts)) m.material = skin(k, this.c, this.blink); } private dressed = false;

  update(dt: number, p: Pose) {
    const s = this.s, R = this.rest; this.t += dt; const t = this.t, kk = Math.min(dt, .033), L = this.leg;
    const want = clamp(p.crouch * .8 + p.tuck * .45 + Math.abs(p.edge) * .28 * (1 - p.air) + p.air * .35, 0, 1.1) * (1 - p.cheer * .6); s.cv += ((want - s.crouch) * 150 - s.cv * 14 + p.impact * 30 + (p.load - 1) * 9 * (1 - p.air)) * kk; s.crouch = clamp(s.crouch + s.cv * kk, -.05, 1.25);
    s.edge = damp(s.edge, p.edge, 11, dt); s.air = damp(s.air, p.air, 8, dt); s.grab = damp(s.grab, p.grab, 10, dt); s.tuck = damp(s.tuck, p.tuck, 6, dt); s.brake = damp(s.brake, p.brake, 7, dt); s.bail = damp(s.bail, p.bail, 12, dt); s.cheer = damp(s.cheer, p.cheer, 4, dt); s.yaw = damp(s.yaw, p.steer, 6, dt);
    // after riding out backwards a dog simply hops round to face the way it is going
    this.turn = damp(this.turn, p.switchStance ? Math.PI : 0, 7, dt); this.inner.rotation.y = this.turn; const face = Math.cos(this.turn), e = s.edge * face, c = s.crouch, run = Math.min(1, p.speed / 22), chop = run * (1 - s.air) * .006 * (Math.sin(t * 33) + Math.sin(t * 24.7));
    const breathe = Math.sin(t * 9) * .0022 * (1 - run), drop = c * L * .36, hip = R.hips.clone().add(V(-s.brake * .05 - s.tuck * .015, -drop - s.brake * L * .24 - s.cheer * L * .42 + breathe + chop, -e * .030));
    const pitch = s.brake * .20 - s.tuck * .10 + s.air * .10 + s.cheer * (.62 + .05 * Math.sin(t * 10)) - p.impact * .1, roll = -e * .30, yaw = -s.yaw * face * .12;
    this.bones.hips.position.copy(hip); const Qh = qy(yaw * .4).multiply(qz(pitch)).multiply(qx(roll * .6)); this.put('hips', Qh); this.put('spine', qy(yaw * .9 + e * .05).multiply(qz(pitch * .9 - c * .05)).multiply(qx(roll * .9))); const Qc = qy(yaw * 1.6).multiply(qz(pitch * .8 + .03)).multiply(qx(roll)); this.put('chest', Qc);
    s.tilt = damp(s.tilt, p.idle * Math.max(0, Math.sin(t * .55) - .55) * 1.1, 5, dt); const nod = Math.sin(t * 9) * .012 * (1 - run);
    this.put('neck', qy(-s.yaw * face * .34).multiply(qz(-s.tuck * .55 - run * .16 + s.brake * .12 + s.cheer * .1 - s.air * .12 + nod)).multiply(qx(roll * .4)));
    this.put('head', qy(-s.yaw * face * .62 + p.idle * Math.sin(t * .37) * .35).multiply(qz(-.05 - s.tuck * .05 + s.cheer * .25 + nod * 1.5)).multiply(qx(s.tilt + e * .10)));
    const at = (n: string, pn: string, pp: THREE.Vector3) => this.seg(pn, n).applyQuaternion(this.Q[pn]).add(pp), Pspine = at('spine', 'hips', hip), Pchest = at('chest', 'spine', Pspine);
    for (const [k, sx] of [['L', 1], ['R', -1]] as const) {
      const ph = k === 'L' ? 0 : 1.7, fl = s.bail, sh = at('up' + k, 'chest', Pchest), lift = k === 'L' ? s.grab : 0, beg = s.cheer;
      const wr = R['paw' + k].clone().add(V(lift * .07 + fl * Math.sin(t * 15 + ph) * .10, lift * L * .55 + fl * (.10 + .08 * Math.cos(t * 13 + ph)), sx * fl * .05)); if (beg > .01) wr.lerp(V(sh.x + .09, sh.y - L * .42 + Math.sin(t * 11 + ph) * .025, sh.z), beg);
      const [u, v] = this.ik(sh, wr, this.seg('up' + k, 'lo' + k).length(), this.seg('lo' + k, 'paw' + k).length(), V(-1, .15, sx * .25)); this.aim('up' + k, 'lo' + k, u, Qc); this.aim('lo' + k, 'paw' + k, v, Qc); this.put('paw' + k, qz(-lift * .7 - beg * .9 - fl * .5));
      const h = at('thigh' + k, 'hips', hip), hk = R['hock' + k].clone().add(V(fl * Math.sin(t * 14 + ph + 1) * .08, fl * (.10 + .07 * Math.sin(t * 12 + ph)), sx * fl * .05)); const [a, b] = this.ik(h, hk, this.seg('thigh' + k, 'shin' + k).length(), this.seg('shin' + k, 'hock' + k).length(), V(1, -.1, sx * .35)); this.aim('thigh' + k, 'shin' + k, a, Qh); this.aim('shin' + k, 'hock' + k, b, Qh); this.put('hock' + k, qz(-fl * .5));
      // ears: gravity, wind and a spring, so they lag, stream and slap back down
      const wv = Math.sin(t * 21 + ph) * .10 * run; this.put('ear1' + k, this.Q.head.clone().multiply(qz(-s.ear * .75 - wv)).multiply(qx(sx * -(.05 + s.fall * .9 + run * .12)))); this.put('ear2' + k, this.Q.head.clone().multiply(qz(-s.ear * 1.25 - wv * 1.8)).multiply(qx(sx * -(.05 + s.fall * 1.2 + run * .16))));
    }
    s.ev += ((clamp(p.speed / 26) * .95 + Math.abs(p.flip) * .08 - s.ear) * 90 - s.ev * 9 + p.impact * -40) * kk; s.ear = clamp(s.ear + s.ev * kk, -.5, 1.6); s.fall = damp(s.fall, clamp(s.air * smooth(.15, .9, p.airTime) + Math.abs(p.spin) * .06, 0, 1.1), 7, dt);
    // tail: wags when happy, steers like a rudder in a carve, windmills in the air
    const happy = Math.max(p.idle * .8, s.cheer, .22), wag = Math.sin(t * lerp(9, 17, s.cheer)) * .55 * happy * (1 - s.air * .5) + e * .5, spin = s.air; for (let i = 1; i <= 3; i++) this.put('tail' + i, Qh.clone().multiply(qy(wag * (.5 + i * .3) + Math.sin(t * 15 - i * .7) * .35 * spin)).multiply(qz(-.15 * i * run * (1 - s.cheer) + Math.cos(t * 15 - i * .7) * .35 * spin - s.cheer * .2)));
    this.put('board', new THREE.Quaternion()); this.wind.value.set(-run * .9 - Math.abs(p.flip) * .1, s.fall * .7, e * .3);
    this.blinkAt -= dt; if (this.blinkAt < -.15) this.blinkAt = 1.4 + Math.random() * 3; this.blink.value = Math.max(this.blinkAt < 0 ? Math.sin(-this.blinkAt / .15 * Math.PI) : 0, s.bail * .9, s.cheer * .35, s.tuck * .3); this.root.updateMatrixWorld(true);
  }
}
