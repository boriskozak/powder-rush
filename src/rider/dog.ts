import * as THREE from 'three';
import { clamp, damp, lerp, smooth } from '../core/math';
import { atmospheric } from '../render/atmosphere';
import type { Quality } from '../core/quality';
import type { Coat, Rider } from './crew';
import { boardArt } from './look';
import { cakeUp, qx, qy, qz, Skeleton, V, type Pose, type Rig } from './rig';

const lin = (c: string) => new THREE.Color(c);
const HEAD = 'varying vec3 vBind, vBN; varying vec4 vWear; attribute vec4 color;';

const GROOM = `vec3 groomAt(vec3 p, vec3 n, float shag) { float leg = smoothstep(uLegY + 0.03, uLegY - 0.03, p.y); vec3 g = normalize(mix(vec3(-1.0, mix(-0.38, -1.0, shag), 0.0), vec3(-0.22, -1.0, 0.0), leg)); g -= n * dot(g, n); return g / max(length(g), 0.05); }`;

/** Blue merle, painted by position: marbled grey back with black patches, white face, ruff and socks, copper on the legs, one dark eye patch. */
const NOISE = `float hs(vec3 i){ return fract(sin(dot(i, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(hs(i), hs(i + vec3(1,0,0)), f.x), mix(hs(i + vec3(0,1,0)), hs(i + vec3(1,1,0)), f.x), f.y), mix(mix(hs(i + vec3(0,0,1)), hs(i + vec3(1,0,1)), f.x), mix(hs(i + vec3(0,1,1)), hs(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
const MERLE = (e: number[], ear: boolean) => `vec3 pelt(vec3 p, vec3 white){ float n = vn(p * 11.0), m = vn(p * vec3(20.0, 34.0, 34.0) + n * 3.0), w = (n - 0.5) * 0.05 + (m - 0.5) * 0.035;
          vec3 grey = mix(vec3(0.075, 0.082, 0.095), vec3(0.30, 0.32, 0.35), smoothstep(0.2, 0.8, vn(p * vec3(22.0, 75.0, 75.0) + 7.0) * 0.7 + n * 0.3)), dark = vec3(0.012, 0.012, 0.015), copper = vec3(0.29, 0.150, 0.075);
          vec3 c = mix(grey, dark, 0.92 * smoothstep(0.62, 0.76, m * 0.70 + vn(p * vec3(6.0, 11.0, 11.0) + 3.0) * 0.45)); ${ear ? 'return mix(c, dark, 0.35);' : `
          c = mix(c, vec3(0.62, 0.47, 0.30), smoothstep(-0.325, -0.365, p.x + w));
          c = mix(c, copper, smoothstep(0.30, 0.24, p.y + w) * smoothstep(-0.05, -0.09, p.x)); c = mix(c, copper, smoothstep(0.27, 0.23, p.y + w) * smoothstep(0.0, 0.03, p.x));
          c = mix(c, white, smoothstep(0.135, 0.165, p.x + (0.44 - p.y) * 0.22 + w)); c = mix(c, white, smoothstep(0.205, 0.165, p.y + w) * smoothstep(0.02, 0.05, p.x)); c = mix(c, white, smoothstep(0.135, 0.10, p.y + w));
          float d = length((p - vec3(${(e[0] - .012).toFixed(4)}, ${(e[1] + .004).toFixed(4)}, ${(-e[2]).toFixed(4)})) * vec3(0.8, 1.0, 1.0)); c = mix(mix(grey * 0.5, dark, 0.6), c, smoothstep(0.026, 0.036, d + w * 0.3)); return c;`} }`;

/** Cream and gold, painted by position: gold saddle and ears, white blaze running down to a white muzzle, pale ruff, belly and feet, white tail tip. */
const g3 = (h: string) => `vec3(${lin(h).toArray().map((v) => v.toFixed(3)).join(',')})`;
const CREAM = (e: number[], ear: boolean) => `vec3 pelt(vec3 p, vec3 base){ float n = vn(p * 12.0), m = vn(p * vec3(26.0, 60.0, 60.0) + n * 3.0), w = (n - 0.5) * 0.04 + (m - 0.5) * 0.03; vec3 gold = ${g3('#cfa57e')}, deep = ${g3('#b5845a')}, cream = ${g3('#e0c8a8')}, white = ${g3('#ece3d3')};
          ${ear ? `return mix(mix(gold, deep, 0.65 * m), cream, 0.45 * smoothstep(0.55, 0.85, n));` : `
          vec3 c = mix(gold, deep, 0.45 * smoothstep(0.35, 0.75, m)); c = mix(c, cream, 0.75 * smoothstep(0.42, 0.33, p.y + w)); c = mix(c, cream, 0.45 * smoothstep(0.45, 0.8, n));
          float hd = smoothstep(0.0, 0.05, p.x - 0.20 + (p.y - 0.52) * 0.5) * smoothstep(0.50, 0.56, p.y); c = mix(c, mix(cream, gold, 0.35 * m + 0.25), hd * 0.92);
          c = mix(c, white, 0.9 * smoothstep(0.17, 0.25, p.x + w) * smoothstep(0.56, 0.48, p.y + w)); c = mix(c, white, smoothstep(0.16, 0.09, p.y + w));
          float az = abs(p.z), up = p.y - ${e[1].toFixed(4)}; c = mix(c, white, smoothstep(0.024, 0.010, az + w * 0.25 - 0.010 * smoothstep(0.03, 0.0, up)) * hd * smoothstep(0.22, 0.30, p.x)); c = mix(c, white, smoothstep(0.012, 0.040, p.x - ${e[0].toFixed(4)} + w * 0.2 - up * 0.25) * hd);
          float d = length(p - vec3(${e[0].toFixed(4)}, ${e[1].toFixed(4)}, sign(p.z) * ${e[2].toFixed(4)})); c = mix(${g3('#a5714a')}, c, smoothstep(0.013, 0.025, d));
          c = mix(c, white, smoothstep(0.535, 0.575, p.y + w) * smoothstep(-0.30, -0.36, p.x)); return c;`} }`;
const painted = (c: Coat, ear: boolean) => c.merle ? MERLE(c.eyeAt, ear) : c.cream ? CREAM(c.eyeAt, ear) : '';

/** Fur is grown as thin shells over the sculpt: each shell keeps only the strands long enough to reach it. Strands are combed back along the body and shine along their length, like a real coat. */
function furMaterial(c: Coat, ear: boolean, wind: THREE.IUniform, cake: THREE.IUniform) {
  const m = new THREE.MeshStandardMaterial({ roughness: .85 });
  return atmospheric(m, (s) => {
    Object.assign(s.uniforms, { cA: { value: lin(ear ? c.ear : c.fur) }, cB: { value: lin(ear ? c.ear : c.pale) }, uLen: { value: c.length * (ear ? 1.05 : 1) }, uDen: { value: c.density }, uShag: { value: c.shag }, uGloss: { value: c.gloss }, uLegY: { value: c.legY }, uWind: wind, uCake: cake });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEAD} attribute float shell; varying float vShell; varying vec3 vGroom; uniform float uLen, uShag, uTime, uLegY; uniform vec3 uWind; ${GROOM}`)
      .replace('#include <begin_vertex>', `vec3 transformed = position; vBind = position; vBN = normal; vWear = color; ${ear ? 'vWear.x = max(vWear.x, 0.55);' : ''} vShell = shell; float L = uLen * color.z / 0.74;
        vec3 groom = groomAt(position, normal, uShag); float clump = sin(position.x * 71.0 + position.y * 43.0) * sin(position.z * 67.0 - position.y * 31.0), clump2 = sin(position.x * 131.0 - position.z * 97.0) * sin(position.y * 119.0 + position.z * 53.0);
        vec3 flow = groom * mix(1.35, 0.95, uShag) + uWind * (1.0 + 0.3 * sin(uTime * 19.0 + position.x * 21.0 + position.y * 17.0)) + vec3(clump2 * 0.5, clump, clump + clump2) * 0.34 * uShag;
        vec3 sideways = cross(normal, groom); flow += sideways * sin(shell * 6.0 + position.x * 43.0 + position.y * 61.0) * 0.42 * uShag;
        transformed += (normal * shell * (1.0 - 0.35 * shell) * mix(0.55, 1.0, uShag) + flow * shell * shell * 0.8) * L;
        #ifdef USE_SKINNING
        vGroom = normalize((modelMatrix * vec4((skinMatrix * vec4(groom + normal * 0.25, 0.0)).xyz, 0.0)).xyz);
        #else
        vGroom = groom;
        #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vBind, vBN, vGroom; varying vec4 vWear; varying float vShell; uniform vec3 cA, cB; uniform float uDen, uShag, uGloss, uLegY, uCake; ${NOISE} ${painted(c, ear)}
        vec3 comb(vec3 p, float k){ float leg = step(p.y, uLegY); vec3 a = normalize(mix(vec3(-1.0, mix(-0.38, -1.0, uShag), 0.0), vec3(-0.22, -1.0, 0.0), leg)); return p - a * dot(p, a) * k; } float fStrand;`)
      .replace('#include <map_fragment>', `vec3 q = comb(vBind, 0.55) * uDen, id = floor(q), f = fract(q) - 0.5; vec3 bn = normalize(vBN); f -= bn * dot(f, bn);
        float h = hs(id), h2 = fract(h * 57.31), far = smoothstep(0.5, 1.6, length(fwidth(q))); fStrand = h2;
        float tall = 0.35 + 0.65 * h, thin = 0.62 * (1.0 - vShell / tall); if (vWear.z < 0.03 || vShell > mix(tall, 0.80, far) || length(f) > mix(thin + 0.06, 1.0, far)) discard;
        float lock = vn(comb(vBind, 0.82) * mix(150.0, 85.0, uShag)), broad = vn(vBind * 13.0);
        float tone = smoothstep(0.0, 1.0, vWear.w + (h2 - 0.5) * 0.30 + (broad - 0.5) * 0.45); vec3 c = ${c.merle || c.cream ? 'pelt(vBind, mix(cA, cB, tone))' : 'mix(cA, cB, tone)'}; c *= mix(0.40, 1.12, pow(vShell, 0.7)) * mix(0.84 + 0.32 * h2, 1.0, far * 0.6) * (0.72 + 0.56 * lock); { float lvl = uCake * (uLegY * 1.15 - vBind.y) / uLegY; c = mix(c, vec3(0.88, 0.91, 0.95), ${ear ? '0.0 *' : ''} smoothstep(0.35, 0.75, lvl * 0.8 + vn(vBind * 90.0) * 0.45 + h2 * 0.15 - 0.12) * smoothstep(0.0, 0.3, lvl)); } diffuseColor.rgb = c;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (vec3(fStrand, fract(fStrand * 7.3), fract(fStrand * 13.7)) - 0.5) * 0.28);')
      .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= vWear.x; reflectedLight.directDiffuse *= mix(0.5, 1.0, vWear.x); { reflectedLight.directSpecular *= 0.25; vec3 V = normalize(uCam - vAirPos), T = normalize(vGroom + (fStrand - 0.5) * 0.35), H = normalize(V + uSunDir); float th = dot(T, H), sn = sqrt(max(0.0, 1.0 - th * th)), rim = pow(1.0 - max(dot(geometryNormal, normalize(vViewPosition)), 0.0), 3.0);
        reflectedLight.directSpecular += gSunLit * vWear.x * ((vec3(0.012, 0.016, 0.024) + diffuseColor.rgb * 0.30) * pow(sn, 48.0) * uGloss * (0.75 + 0.5 * fStrand) + diffuseColor.rgb * pow(sn, 12.0) * 0.16 + diffuseColor.rgb * rim * 0.12 * (0.4 + vShell)); reflectedLight.indirectSpecular += vec3(0.30, 0.40, 0.56) * (0.05 + 0.5 * rim) * uGloss * 0.22 * vWear.x * vWear.x * (0.6 + 0.8 * fStrand); }`);
  }, 'fur-' + c.name + (ear ? '-ear' : ''), true);
}

/** Powder packs onto paws and the deck as you ride, and shakes off in the air. */
export const CAKED = `{ float lvl = uCake * (0.30 - B.y) / 0.30, g = hc(B * 260.0) * 0.45 + hc(B * 90.0) * 0.55; c = mix(c, vec3(0.88, 0.91, 0.95), smoothstep(g - 0.05, g + 0.12, lvl * 0.9) * step(0.02, lvl)); }`;
function skin(part: string, c: Coat, blink: THREE.IUniform, cake: THREE.IUniform): THREE.Material {
  const P: Record<string, THREE.MeshPhysicalMaterialParameters> = { coat: { roughness: .8 }, ears: { roughness: .8 }, eyes: { roughness: .12, clearcoat: .7, clearcoatRoughness: .04, envMapIntensity: .22 }, nose: { roughness: .42, clearcoat: .45, clearcoatRoughness: .35 }, tongue: { roughness: .35 }, bandana: { roughness: .92, sheen: .5 }, vest: { roughness: .6, sheen: .3 }, board: { roughness: .28, clearcoat: .8, clearcoatRoughness: .1 } };
  const caked = ['coat', 'board'].includes(part); const col: Record<string, string[]> = { coat: [c.fur, c.pale, c.nose], ears: [c.ear, c.ear, c.ear], eyes: [c.iris, c.nose, '#2a1c16'], nose: [c.nose, c.nose, c.nose], tongue: ['#d8576a', '#b33a50', '#b33a50'], bandana: [c.scarf, c.dots, c.dots], vest: [c.vest, c.trim, c.trim], board: ['#ffffff', '#ffffff', '#16181b'] };
  const [ex, ey, ez, er] = c.eyeAt.map((v) => v.toFixed(4));
  const paint: Record<string, string> = {
    coat: 'c = PELT * 0.72; c = mix(c, RIM, vWear.y);',
    ears: 'c = EARS * 0.7;', nose: 'vec3 w = B * 900.0; c = cA * (0.8 + 0.4 * sin(w.x + sin(w.y)) * sin(w.y + sin(w.z)) * sin(w.z + sin(w.x)));', tongue: 'c = mix(cA, cB, 0.5 * smoothstep(0.0022, 0.0, abs(B.z)));',
    eyes: `${c.iris2 ? `vec3 iris = B.z > 0.0 ? vec3(${lin(c.iris2).toArray().map((v) => (v * .55).toFixed(3)).join(',')}) : cA;` : 'vec3 iris = cA;'} vec3 e = vec3(B.x - ${ex}, B.y - ${ey}, abs(B.z) - ${ez}) / ${er}; vec3 g = normalize(vec3(0.86, 0.03, 0.50)); float r = acos(clamp(dot(normalize(e), g), -1.0, 1.0)), a = atan(e.y, e.z - e.x * 0.58);
      c = mix(cC, mix(iris * 2.4, iris * 0.35, smoothstep(0.62, 0.94, r)) * (0.75 + 0.35 * sin(a * 23.0) * sin(a * 37.0)) * mix(1.5, 0.7, smoothstep(-0.5, 0.5, e.y)), S(0.95 - r)); c = mix(c, vec3(0.004), S(0.54 - r)); c = mix(c, cB * 0.8, S(e.y - mix(0.95, -0.7, uBlink)));`,
    bandana: 'float wv = sin(B.z * 2600.0) * sin((B.y - B.x * 0.5) * 2600.0); float fade = clamp(1.0 - fwidth(B.z) * 900.0, 0.0, 1.0); c = cA * (0.92 + 0.16 * wv * fade) * mix(0.75, 1.0, vWear.x);',
    vest: `float a = abs(B.z); c = mix(cA, cB, S(0.006 - a)); c = mix(c, cA * 0.6, S(0.0012 - abs(a - 0.010)));`,
    board: 'if (vMapU.x < -0.5) c = cC; else c = vBN.y > 0.0 ? texture2D(tTop, vMapU).rgb : texture2D(tBase, vec2(vMapU.x, 1.0 - vMapU.y)).rgb;',
  };
  const isB = part === 'board', m = new THREE.MeshPhysicalMaterial(P[part]);
  return atmospheric(m, (s) => {
    Object.assign(s.uniforms, { cA: { value: lin(col[part][0]) }, cB: { value: lin(col[part][1]) }, cC: { value: lin(col[part][2]) }, uBlink: blink, uCake: cake }, isB ? { tTop: { value: boardArt(c, false) }, tBase: { value: boardArt(c, true) } } : {});
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEAD} ${isB ? 'varying vec2 vMapU;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvBind = position; vBN = normal; vWear = color; ${part === 'ears' ? 'vWear.x = max(vWear.x, 0.55); // the inside of a lifted ear must not show its resting shadow\n' : ''} ${isB ? 'vMapU = uv;' : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vBind, vBN; varying vec4 vWear; uniform vec3 cA, cB, cC; uniform float uBlink, uCake; float hc(vec3 p){ return fract(sin(dot(floor(p), vec3(127.1, 311.7, 74.7))) * 43758.5453); } ${isB ? 'varying vec2 vMapU; uniform sampler2D tTop, tBase;' : ''} float S(float d){ return clamp(d / max(fwidth(d), 1e-5) + 0.5, 0.0, 1.0); } ${(c.merle || c.cream) && (part === 'coat' || part === 'ears') ? NOISE + painted(c, part === 'ears') : ''}`)
      .replace('#include <map_fragment>', `vec3 B = vBind, c = cA; ${paint[part].replace('PELT', c.merle || c.cream ? 'pelt(B, mix(cA, cB, vWear.w))' : 'mix(cA, cB, vWear.w)').replace('RIM', c.cream ? 'vec3(0.075, 0.030, 0.022)' : 'vec3(0.012, 0.009, 0.009)').replace('EARS', c.merle || c.cream ? 'pelt(B, cA)' : 'cA')} ${caked ? CAKED : ''} diffuseColor.rgb = c;`)
      .replace('#include <aomap_fragment>', part === 'eyes' ? `reflectedLight.indirectSpecular *= 0.16; { vec3 V = normalize(uCam - vAirPos), R = reflect(-V, normalize((vec4(normal, 0.0) * viewMatrix).xyz)); float k = max(dot(R, normalize(uSunDir + vec3(0.0, 0.8, 0.0) + V * 0.5)), 0.0); reflectedLight.directSpecular += vec3(1.5, 1.6, 1.8) * smoothstep(0.955, 0.975, k); }` : 'reflectedLight.indirectDiffuse *= vWear.x; reflectedLight.indirectSpecular *= vWear.x * vWear.x;');
  }, 'dog-' + part + c.name);
}

/** A dog on a board: four paws planted, spine and head steering, ears and tail flying behind. */
export class DogRig extends Skeleton implements Rig {
  readonly root = new THREE.Group(); readonly pivot: number; readonly rail: number; readonly tall: number; private inner = new THREE.Group(); private c: Coat; private t = 0; private blinkAt = 1.5; private blink = { value: 0 }; private cake = { value: 0 }; private wind = { value: V() }; private turn = 0;
  private s = { crouch: .2, cv: 0, edge: 0, air: 0, grab: 0, tuck: 0, brake: 0, bail: 0, cheer: 0, yaw: 0, ear: 0, ev: 0, fall: 0, tilt: 0 }; private leg = 0;
  constructor(scene: THREE.Object3D, r: Rider, q: Quality) {
    super(); this.learn(scene); const c = this.c = r.coat!; this.inner.add(scene); this.root.add(this.inner); this.inner.scale.setScalar(c.size); this.pivot = c.pivot; this.rail = .128 * c.boardScale * c.size;
    this.bones.head.scale.setScalar(c.head); this.bones.board.scale.setScalar(c.boardScale); this.leg = this.rest.upL.y - this.rest.pawL.y; this.tall = (this.rest.head.y + .14) * c.size;
    for (const k of ['coat', 'ears']) {
      const base = this.parts[k], g = new THREE.InstancedBufferGeometry(); g.index = base.geometry.index; for (const [n, a] of Object.entries(base.geometry.attributes)) g.setAttribute(n, a as THREE.BufferAttribute);
      const N = Math.round(q.furLayers * (c.shag ? 1.3 : .8)); g.setAttribute('shell', new THREE.InstancedBufferAttribute(new Float32Array(N).map((_, i) => (i + 1) / N), 1)); g.instanceCount = N;
      const f = new THREE.SkinnedMesh(g, furMaterial(c, k === 'ears', this.wind, this.cake)); f.bind(base.skeleton, base.bindMatrix); f.frustumCulled = false; f.receiveShadow = true; base.parent!.add(f);
    }
  }
  wear(_r: Rider, _w: THREE.Texture) { if (this.dressed) return; this.dressed = true; for (const [k, m] of Object.entries(this.parts)) m.material = skin(k, this.c, this.blink, this.cake); } private dressed = false;

  update(dt: number, p: Pose) {
    this.cake.value = cakeUp(this.cake.value, p, dt); const s = this.s, R = this.rest; this.t += dt; const t = this.t, kk = Math.min(dt, .033), L = this.leg;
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
