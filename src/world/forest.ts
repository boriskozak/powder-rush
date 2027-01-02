import * as THREE from 'three';
import { ATMOS_GLSL, atmospheric, U } from '../render/atmosphere';
import { fbm, mulberry, smooth } from '../core/math';
import type { Heightfield } from './heightfield';
import type { Quality } from '../core/quality';

export interface Obstacle { x: number; y: number; z: number; r: number; h: number; kind: 'tree' | 'rock'; variant: number; rot: number; scale: number; cut: boolean }
const TREE_H = 11, VARIANTS = 3, AZ = 8, EL = [0, 30, 62], TW = 128, TH = 192, CELL = 32;
const HALF_H = TREE_H * .54, HALF_W = HALF_H * TW / TH;

/** A snow-laden spruce: tapered trunk, whorls of drooping boughs, each bough two folded cards of painted needles. */
function buildTree(seed: number, slim: number, lod: number) {
  const r = mulberry(seed), pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const put = (p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, ao: number, bark: number) => { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(u, v); col.push(ao, bark, 0); return pos.length / 3 - 1; };
  const S = 8, lean = (r() - .5) * .25;
  for (let j = 0; j <= 6; j++) for (let i = 0; i <= S; i++) {
    const t = j / 6, a = i / S * Math.PI * 2, rad = .19 * (1 - t) ** .9 + .012 + (j ? 0 : .07), n = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    put(new THREE.Vector3(n.x * rad + lean * t * t, t * TREE_H * .97 - .5 * (1 - t), n.z * rad), n, i / S, t * 6, .5, 1);
    if (j && i) { const k = pos.length / 3 - 1; idx.push(k - S - 2, k - 1, k - S - 1, k - S - 1, k - 1, k); }
  }
  const whorls = Math.round(27 * lod);
  for (let w = 0; w < whorls; w++) {
    const t = Math.pow(w / (whorls - 1), .88), y = 1.0 + t * (TREE_H - 1.35), cone = Math.pow(1 - t, .9);
    const len0 = (.16 + 2.45 * cone) * slim, n = Math.max(3, Math.round((4 + 2.4 * cone) * (lod > .8 ? 1 : .85))), a0 = r() * 6.28;
    for (let b = 0; b < n; b++) {
      const a = a0 + b / n * 6.283 + (r() - .5) * .5, L = len0 * (.72 + r() * .5), rise = .42 * t - .10 - .08 * r(), droop = (.30 + .25 * r()) * (1 - t * .75);
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), side = new THREE.Vector3(-out.z, 0, out.x), wdt = (L * .29 + .13) * (lod > .68 ? 1 : 1.5);
      for (const roll of lod > .8 ? [.42, -.42] : [r() * .5 - .25]) {
        const seg = lod > .68 ? 4 : 2, base = pos.length / 3;
        for (let s = 0; s <= seg; s++) {
          const q = s / seg, c = new THREE.Vector3(lean * (y / TREE_H) ** 2, y + (r() - .5) * .02, 0).addScaledVector(out, .06 + q * L);
          c.y += rise * L * q - droop * L * q * q;
          for (const e of [-1, 0, 1]) {
            const p = c.clone().addScaledVector(side, e * wdt * Math.cos(roll)); p.y += e * wdt * Math.sin(roll) - Math.abs(e) * wdt * .34;
            const nn = new THREE.Vector3(p.x, 0, p.z).normalize().multiplyScalar(.62).add(new THREE.Vector3(0, .78, 0)).addScaledVector(side, e * .3).normalize();
            put(p, nn, q * .985 + .008, .5 + e * .49, .30 + .70 * Math.pow(q, .8) * (.8 + .2 * t), 0);
          }
          if (s) { const k = base + s * 3; for (const m of [0, 1]) idx.push(k - 3 + m, k + m, k - 2 + m, k - 2 + m, k + m, k + 1 + m); }
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('tint', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}

function buildRock(seed: number, detail: number) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position as THREE.BufferAttribute, r = mulberry(seed), v = new THREE.Vector3();
  const planes = Array.from({ length: 11 }, () => ({ n: new THREE.Vector3(r() - .5, r() - .35, r() - .5).normalize(), d: .62 + r() * .26 }));
  const o = r() * 50;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const d0 = v.clone();
    for (const q of planes) { const e = v.dot(q.n) - q.d; if (e > 0) v.addScaledVector(q.n, -e * .92); }
    v.addScaledVector(d0, (fbm(d0.x * 3 + o + d0.y * 2, d0.z * 3 - o + d0.y * 1.7, 5) - .5) * .30); v.y *= .82; p.setXYZ(i, v.x, v.y, v.z);
  }
  // weld normals: the icosphere is unindexed
  const m = new Map<string, THREE.Vector3>(), key = (i: number) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
  g.computeVertexNormals(); const n = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const k = key(i), a = m.get(k) ?? new THREE.Vector3(); a.x += n.getX(i); a.y += n.getY(i); a.z += n.getZ(i); m.set(k, a); }
  for (let i = 0; i < p.count; i++) { const a = m.get(key(i))!.clone().normalize(); n.setXYZ(i, a.x, a.y, a.z); }
  return g;
}

export class Forest {
  readonly group = new THREE.Group(); readonly items: Obstacle[] = [];
  private cells = new Map<number, Obstacle[]>();
  private near: THREE.InstancedMesh[] = []; private rocks: { list: Obstacle[]; all: THREE.Matrix4[]; near: THREE.InstancedMesh; far: THREE.InstancedMesh }[] = []; private rockAt = new THREE.Vector3(1e9, 0, 0);
  private far!: THREE.Mesh; private farHide!: THREE.InstancedBufferAttribute; private trees: Obstacle[] = [];
  private cut = { value: new THREE.Vector4(0, 0, 0, 0) };
  private atlas!: THREE.WebGLRenderTarget; private atlasN!: THREE.WebGLRenderTarget;
  private splat!: THREE.InstancedMesh; private splatCam = new THREE.OrthographicCamera(-1200, 1200, 0, -3200, 0, 10);

  constructor(private renderer: THREE.WebGLRenderer, private field: Heightfield, private branch: THREE.Texture, rock: THREE.Texture, private q: Quality) {
    this.scatter(); this.buildNear(); this.bakeImpostors(); this.buildFar(); this.buildRocks(rock); this.buildSplats();
  }

  private key(x: number, z: number) { return Math.floor((x + 1600) / CELL) * 1000 + Math.floor((z + 400) / CELL); }
  private add(o: Obstacle) { this.items.push(o); const k = this.key(o.x, o.z), c = this.cells.get(k); if (c) c.push(o); else this.cells.set(k, [o]); }
  /** Visits everything standing within r metres. */
  around(x: number, z: number, r: number, f: (o: Obstacle) => void) {
    for (let i = Math.floor((x - r + 1600) / CELL); i <= Math.floor((x + r + 1600) / CELL); i++)
      for (let j = Math.floor((z - r + 400) / CELL); j <= Math.floor((z + r + 400) / CELL); j++) { const c = this.cells.get(i * 1000 + j); if (c) for (const o of c) f(o); }
  }

  private scatter() {
    const r = mulberry(2024), n = new THREE.Vector3(), clear = (x: number, z: number, d: number) => { let ok = true; this.around(x, z, d, (o) => { if ((o.x - x) ** 2 + (o.z - z) ** 2 < d * d) ok = false; }); return ok; };
    for (let i = 0; i < 46000; i++) {
      const x = (r() * 2 - 1) * 1140, z = 60 + r() * 3080, y = this.field.surface(x, z, n);
      if (n.y < .80) continue;
      const alt = 1 - smooth(600, 790, y + (fbm(x / 90, z / 90, 3) - .5) * 190), glade = fbm(x / 210 + 7, z / 330 + 3, 4), stand = fbm(x / 62 + 40, z / 80, 3);
      // the middle stays open enough to draw a flowing line; stands close in from the sides
      const mid = 1 - smooth(120, 430, Math.abs(x + Math.sin(z / 420) * 120));
      const want = alt * smooth(.45 + mid * .10, .60 + mid * .09, glade * .7 + stand * .3 + .035 * smooth(600, 2600, z)) * this.q.treeDensity;
      if (r() > want || Math.hypot(x, z - 95) < 70) continue;
      const small = r() < .24, scale = (small ? .28 + r() * .3 : .72 + r() * .62) * (.72 + .28 * alt) * (1 - .3 * smooth(420, 700, y));
      if (!clear(x, z, 1.6 + scale * 1.7)) continue;
      this.add({ x, y: y - .15, z, r: .34 * scale + .08, h: TREE_H * scale, kind: 'tree', variant: Math.floor(r() * VARIANTS), rot: r() * 6.283, scale, cut: false });
    }
    for (let i = 0; i < 1500; i++) {
      const x = (r() * 2 - 1) * 900, z = 150 + r() * 2900, y = this.field.surface(x, z, n);
      if (r() > smooth(.90, .74, n.y) * .5 + .045 || !clear(x, z, 5)) continue;
      const scale = .7 + r() ** 3 * 3.4;
      this.add({ x, y: y - scale * .22, z, r: scale * .72, h: scale * .7, kind: 'rock', variant: Math.floor(r() * 3), rot: r() * 6.283, scale, cut: false });
    }
    this.trees = this.items.filter((o) => o.kind === 'tree');
  }

  private branchMaterial() {
    const m = new THREE.MeshStandardMaterial({ map: this.branch, alphaTest: .42, side: THREE.DoubleSide, roughness: .82, alphaToCoverage: this.q.msaa > 0 });
    return atmospheric(m, (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 tint; varying vec3 vTint; varying vec3 vWN; uniform float uTime;')
        .replace('#include <begin_vertex>', `vec3 transformed = position; vTint = tint;
          #ifdef USE_INSTANCING
            vec3 ip = instanceMatrix[3].xyz; float sway = sin(uTime * 1.3 + ip.x * 0.7 + ip.z) * 0.012 + sin(uTime * 3.1 + ip.x + position.y) * 0.004;
            transformed.x += sway * position.y * position.y * 0.09; vWN = normalize(mat3(instanceMatrix) * normal);
          #endif`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint, vWN;')
        .replace('#include <map_fragment>', `
          vec4 tx = texture2D(map, vMapUv);
          if (vTint.g > 0.5) diffuseColor = vec4(mix(vec3(0.085, 0.06, 0.045), vec3(0.15, 0.115, 0.09), fract(sin(floor(vMapUv.x * 24.0) * 91.7 + floor(vMapUv.y * 5.0)) * 43.3)), 1.0);
          else { float lay = smoothstep(0.50, 0.86, vTint.r + (fract(sin(dot(floor(vMapUv * 26.0), vec2(12.98, 78.2))) * 437.5) - 0.5) * 0.45) * smoothstep(0.25, 0.75, vWN.y); diffuseColor = vec4(mix(tx.rgb * mix(0.55, 1.05, vTint.r), vec3(0.84, 0.88, 0.93), lay * 0.62), tx.a); }`)
        .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
        .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= mix(0.35, 1.0, vTint.r); reflectedLight.directDiffuse *= mix(0.55, 1.0, vTint.r);
          float through = pow(max(dot(normalize(vAirPos - uCam), uSunDir), 0.0), 3.0) * vTint.r * (1.0 - vTint.g);
          reflectedLight.directDiffuse += gSunLit * diffuseColor.rgb * through * 0.22;`);
    }, 'spruce', true);
  }

  private geos: THREE.BufferGeometry[] = []; private mid: THREE.InstancedMesh[] = [];
  private buildNear() {
    const mat = this.branchMaterial(), depth = new THREE.MeshDepthMaterial({ map: this.branch, alphaTest: .42, side: THREE.DoubleSide });
    for (let i = 0; i < VARIANTS; i++) {
      const g = buildTree(11 + i * 7, [1, .8, 1.15][i], this.q.tier === 'low' ? .7 : 1); this.geos.push(g);
      for (const [list, geo] of [[this.near, g], [this.mid, buildTree(11 + i * 7, [1, .8, 1.15][i], .66)]] as const) {
        const m = new THREE.InstancedMesh(geo, mat, this.q.nearTrees); m.castShadow = m.receiveShadow = true; m.customDepthMaterial = depth; m.frustumCulled = false; m.count = 0; m.renderOrder = 3;
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); list.push(m); this.group.add(m);
      }
    }
  }

  /** Photographs each tree from 24 directions so thousands more can stand on the far slopes with correct light. */
  private bakeImpostors() {
    const W = TW * AZ, H = TH * EL.length * VARIANTS, opt = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter } as const;
    this.atlas = new THREE.WebGLRenderTarget(W, H, opt); this.atlasN = new THREE.WebGLRenderTarget(W, H, opt);
    const mk = (nrm: number) => new THREE.ShaderMaterial({
      uniforms: { map: { value: this.branch } }, side: THREE.DoubleSide, vertexShader: 'attribute vec3 tint; varying vec2 vUv; varying vec3 vT, vN; void main(){ vUv = uv; vT = tint; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying vec3 vT, vN; void main(){ vec4 t = texture2D(map, vUv); if (vT.g > 0.5) t = vec4(0.11, 0.085, 0.065, 1.0); if (t.a < 0.4) discard;
        ${nrm ? 'gl_FragColor = vec4(normalize(vN) * 0.5 + 0.5, 1.0);' : 'gl_FragColor = vec4(sqrt(vT.g > 0.5 ? t.rgb : mix(t.rgb * mix(0.42, 1.05, vT.r), vec3(0.84, 0.88, 0.93), 0.55 * smoothstep(0.50, 0.86, vT.r + (fract(sin(dot(floor(vUv * 26.0), vec2(12.98, 78.2))) * 437.5) - 0.5) * 0.45) * smoothstep(0.25, 0.75, vN.y))), 1.0);'} }`,
    });
    const scene = new THREE.Scene(), mesh = new THREE.Mesh(this.geos[0], mk(0)), cam = new THREE.OrthographicCamera(-HALF_W, HALF_W, HALF_H, -HALF_H, 1, 60), r = this.renderer;
    scene.add(mesh); const c0 = r.getClearColor(new THREE.Color()).clone(), a0 = r.getClearAlpha(), auto = r.autoClear; r.autoClear = false;
    [this.atlas, this.atlasN].forEach((rt, k) => {
      mesh.material = mk(k); r.setClearColor(0x000000, 0); r.setRenderTarget(rt); rt.scissorTest = false; rt.viewport.set(0, 0, W, H); r.setRenderTarget(rt); r.clear();
      for (let v = 0; v < VARIANTS; v++) for (let e = 0; e < EL.length; e++) for (let a = 0; a < AZ; a++) {
        mesh.geometry = this.geos[v]; const el = EL[e] * Math.PI / 180, az = a / AZ * Math.PI * 2;
        cam.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(30).add(new THREE.Vector3(0, TREE_H * .5, 0)); cam.lookAt(0, TREE_H * .5, 0);
        rt.viewport.set(a * TW, (v * EL.length + e) * TH, TW, TH); r.setRenderTarget(rt); r.render(scene, cam);
      }
      rt.viewport.set(0, 0, W, H);
    });
    r.setRenderTarget(null); r.setClearColor(c0, a0); r.autoClear = auto;
  }

  private buildFar() {
    const g = new THREE.InstancedBufferGeometry(), n = this.trees.length, a = new Float32Array(n * 4), b = new Float32Array(n * 2);
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.trees.forEach((t, i) => { a.set([t.x, t.y, t.z, t.scale], i * 4); b.set([t.rot, t.variant], i * 2); });
    g.setAttribute('iPos', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iVar', new THREE.InstancedBufferAttribute(b, 2));
    this.farHide = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); g.setAttribute('iCut', this.farHide); g.instanceCount = n;
    const m = new THREE.ShaderMaterial({
      uniforms: { ...U, tA: { value: this.atlas.texture }, tN: { value: this.atlasN.texture }, uCut: this.cut }, alphaToCoverage: this.q.msaa > 0,
      vertexShader: /* glsl */`
        attribute vec4 iPos; attribute vec2 iVar; attribute float iCut; uniform vec4 uCut; uniform vec3 uCam; varying vec2 vUv; varying vec3 vP, vC; varying float vRot, vPx;
        void main(){
          vec3 c = iPos.xyz + vec3(0.0, ${(TREE_H * .5).toFixed(2)} * iPos.w, 0.0), d = normalize(uCam - c);
          float el = degrees(asin(clamp(d.y, -1.0, 1.0))), row = el < 15.0 ? 0.0 : el < 46.0 ? 1.0 : 2.0;
          float az = atan(d.x, d.z) - iVar.x, k = mod(floor(az / 6.2831853 * ${AZ}.0 + 0.5), ${AZ}.0);
          vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), d)), up = cross(d, right);
          vP = c + (right * position.x * ${HALF_W.toFixed(4)} + up * position.y * ${HALF_H.toFixed(4)}) * iPos.w; vC = iPos.xyz;
          vUv = (vec2(k, iVar.y * ${EL.length}.0 + row) + position.xy * 0.5 + 0.5) / vec2(${AZ}.0, ${EL.length * VARIANTS}.0); vRot = iVar.x;
          vec4 mv = viewMatrix * vec4(vP, 1.0); gl_Position = projectionMatrix * mv; vPx = -mv.z;
          if (iCut > 0.5 || distance(iPos.xyz, uCut.xyz) < uCut.w) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */`
        precision highp float; uniform sampler2D tA, tN; varying vec2 vUv; varying vec3 vP, vC; varying float vRot, vPx; ${ATMOS_GLSL}
        void main(){
          vec4 t = texture2D(tA, vUv, -0.9); float a = t.a * (1.0 + clamp(vPx / 800.0, 0.0, 0.8)); if (a < 0.42) discard;
          t.rgb /= max(t.a, 0.05); vec4 nt = texture2D(tN, vUv); vec3 alb = t.rgb * t.rgb, n = nt.xyz / max(nt.a, 0.05) * 2.0 - 1.0; float c = cos(vRot), s = sin(vRot); n = normalize(vec3(c * n.x + s * n.z, n.y, -s * n.x + c * n.z));
          vec2 uv = (vC.xz - vec2(-1200.0, 0.0)) / vec2(2400.0, 3200.0); float ridge = texture2D(uSunMap, uv).r;
          float l = clamp(dot(n, uSunDir) * 0.72 + 0.28, 0.0, 1.0), thru = pow(max(dot(normalize(vP - uCam), uSunDir), 0.0), 3.0);
          vec3 amb = mix(uSunCol * 0.05 + uHorizon * 0.30, mix(uHorizon, uZenith, 0.55), n.y * 0.5 + 0.5);
          // far trees: dark needles low down, snow on the tops of the branches, so a stand reads as trees and not as gray cones
          float hgt = clamp((vP.y - vC.y) / 11.0, 0.0, 1.0), lum = alb.g, snowOn = smoothstep(0.33, 0.62, lum + (n.y - 0.55) * 0.14);
          alb = mix(vec3(0.030, 0.052, 0.036) + alb * 0.16, vec3(0.80, 0.86, 0.92) * (0.55 + lum), snowOn); amb *= mix(0.42, 0.85, hgt);
          vec3 col = alb * (uSunCol * mix(vec3(1.0), vec3(1.05, 1.16, 1.28), snowOn) * 0.3183 * (pow(l, 1.5) * 1.5 + thru * 0.35) * ridge + amb);
          gl_FragColor = vec4(applyAir(col, vP), clamp((a - 0.42) * 3.0 + 0.4, 0.0, 1.0));
        }`,
    });
    this.far = new THREE.Mesh(g, m); this.far.frustumCulled = false; this.far.renderOrder = 4; this.group.add(this.far);
  }

  private buildRocks(tex: THREE.Texture) {
    const mat = atmospheric(new THREE.MeshStandardMaterial({ roughness: .88 }), (s) => {
      s.uniforms.tRock = { value: tex };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWN = normalize(mat3(instanceMatrix) * normal);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN; uniform sampler2D tRock; float gCap;')
        .replace('#include <map_fragment>', `vec3 wn = normalize(vWN), tw = pow(abs(wn), vec3(3.0)); tw /= tw.x + tw.y + tw.z; vec3 Q = vAirPos / 3.1;
          vec3 rk = texture2D(tRock, Q.zy).xyz * tw.x + texture2D(tRock, Q.xz).xyz * tw.y + texture2D(tRock, Q.xy).xyz * tw.z;
          gCap = smoothstep(0.42, 0.60, wn.y + (rk.b - 0.5) * 0.45);
          diffuseColor.rgb = mix(mix(vec3(0.05), vec3(0.26, 0.225, 0.20), rk.b), vec3(0.92, 0.94, 0.965), gCap);
          vec3 gN = normalize(wn + vec3(rk.x - 0.5, 0.0, rk.y - 0.5) * 1.5 * (1.0 - gCap));`)
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz); vec3 nonPerturbedNormal = normal;');
    }, 'boulder', true);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (let v = 0; v < 3; v++) {
      const list = this.items.filter((o) => o.kind === 'rock' && o.variant === v), all = list.map((o) => M.clone().compose(new THREE.Vector3(o.x, o.y, o.z), Q.setFromAxisAngle(up, o.rot), new THREE.Vector3(o.scale, o.scale * .85, o.scale * 1.1)));
      const mk = (d: number, shadow: boolean) => { const m = new THREE.InstancedMesh(buildRock(90 + v, d), mat, list.length); m.count = 0; m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; m.renderOrder = 2; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); return m; };
      this.rocks.push({ list, all, near: mk(5, true), far: mk(2, false) });
    }
  }

  /** Long soft tree shadows stamped into the baked sun map, used past the live shadow radius. */
  private buildSplats() {
    const g = new THREE.PlaneGeometry(1, 1);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vUv; void main(){ float t = vUv.y, w = 0.46 * pow(1.0 - t, 0.80) * smoothstep(-0.02, 0.05, t) * (1.0 + 0.13 * sin(t * 40.0) * (1.0 - t)) + 0.01; float a = 1.0 - smoothstep(w * 0.45, w + 0.06, abs(vUv.x - 0.5)); a *= 1.0 - smoothstep(0.75, 1.0, t); gl_FragColor = vec4(1.0, 1.0 - a * 0.92, 1.0, 1.0); }`,
    });
    this.splat = new THREE.InstancedMesh(g, m, this.trees.length); this.splat.frustumCulled = false;
    this.splatCam.position.set(0, 5, 0); this.splatCam.rotation.set(-Math.PI / 2, 0, 0); this.splatCam.scale.set(1, 1, 1); this.splatCam.updateMatrixWorld();
  }
  /** Draws the shadows into the bound target, whose v axis runs down the hill. */
  drawShadows = (r: THREE.WebGLRenderer) => {
    const L = U.uSunDir.value, h = Math.hypot(L.x, L.z), dx = -L.x / h, dz = -L.z / h, tan = L.y / h, M = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(0, 1, 0);
    let c = 0;
    for (const t of this.trees) {
      if (t.cut) continue;
      let len = t.h / tan; const g = (this.field.height(t.x + dx * 12, t.z + dz * 12) - t.y) / 12;
      len = Math.min(70, t.h / Math.max(.12, tan + g)); const w = 6.2 * t.scale, back = 1.3 * t.scale; len += back;
      X.set(-dz * w, 0, dx * w); Y.set(dx * len, 0, dz * len); M.makeBasis(X, Y, Z).setPosition(t.x + dx * (len / 2 - back), 0, t.z + dz * (len / 2 - back)); this.splat.setMatrixAt(c++, M);
    }
    this.splat.count = c; this.splat.instanceMatrix.needsUpdate = true;
    // map (x, z) straight to clip space so texture v grows with +z
    const cam = this.splatCam; cam.matrixWorldInverse.identity(); cam.matrixWorld.identity(); cam.matrixWorldAutoUpdate = false; cam.matrixAutoUpdate = false;
    cam.projectionMatrix.set(1 / 1200, 0, 0, 0, 0, 0, 2 / 3200, -1, 0, 0, 0, 0, 0, 0, 0, 1);
    (this.splat.material as THREE.ShaderMaterial).side = THREE.DoubleSide;
    const s = new THREE.Scene(); s.matrixWorldAutoUpdate = false; s.add(this.splat); r.render(s, cam); s.remove(this.splat);
  };

  /** Clears trees and rocks standing on the drawn line. Pass null to replant. */
  clearAlong(near: ((x: number, z: number) => number) | null, width = 4.6) {
    let i = 0;
    for (const o of this.items) { o.cut = !!near && near(o.x, o.z) < width + o.r; if (o.kind === 'tree') this.farHide.setX(i++, o.cut ? 1 : 0); }
    this.farHide.needsUpdate = true;
    this.rockAt.x = 1e9;
  }

  private tmp = { M: new THREE.Matrix4(), Q: new THREE.Quaternion(), up: new THREE.Vector3(0, 1, 0), P: new THREE.Vector3(), S: new THREE.Vector3() };
  private picks: { o: Obstacle; d: number }[] = [];
  /** Picks which trees get full geometry this frame. */
  update(cam: THREE.Vector3) {
    const R = this.q.nearTreeDist, cap = this.q.nearTrees, p = this.picks; p.length = 0;
    this.around(cam.x, cam.z, R, (o) => { if (o.kind !== 'tree' || o.cut) return; const d = Math.hypot(o.x - cam.x, o.y - cam.y, o.z - cam.z); if (d < R) p.push({ o, d }); });
    let r = R;
    if (p.length > cap) { p.sort((a, b) => a.d - b.d); r = p[cap].d; p.length = cap; }
    this.cut.value.set(cam.x, cam.y, cam.z, r);
    // boulders: sorted into close, far and out of sight every few metres of travel
    if (cam.distanceToSquared(this.rockAt) > 49) {
      this.rockAt.copy(cam); const far = this.q.rockDist;
      for (const g of this.rocks) {
        let a = 0, b = 0; g.list.forEach((o, i) => { if (o.cut) return; const d = Math.hypot(o.x - cam.x, o.z - cam.z); if (d < 55) g.near.setMatrixAt(a++, g.all[i]); else if (d < far * (.4 + o.scale * .35)) g.far.setMatrixAt(b++, g.all[i]); });
        g.near.count = a; g.far.count = b; g.near.instanceMatrix.needsUpdate = g.far.instanceMatrix.needsUpdate = true;
      }
    }
    const n = [0, 0, 0], k = [0, 0, 0], full = this.q.fullTreeDist, { M, Q, up, P, S } = this.tmp;
    for (const { o, d } of p) (d < full ? this.near : this.mid)[o.variant].setMatrixAt(d < full ? n[o.variant]++ : k[o.variant]++, M.compose(P.set(o.x, o.y, o.z), Q.setFromAxisAngle(up, o.rot), S.setScalar(o.scale)));
    this.near.forEach((m, i) => { m.count = n[i]; m.instanceMatrix.needsUpdate = true; }); this.mid.forEach((m, i) => { m.count = k[i]; m.instanceMatrix.needsUpdate = true; });
  }
}
