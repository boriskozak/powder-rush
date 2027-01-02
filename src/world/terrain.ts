import * as THREE from 'three';
import { atmospheric, U } from '../render/atmosphere';
import { Heightfield, PLAY, VISTA } from './heightfield';
import type { Quality } from '../core/quality';

const HEIGHT_GLSL = /* glsl */`
uniform highp sampler2D uPlayH, uVistaH;
vec4 bw(float t){ float s = 1.0 - t; return vec4(s*s*s, 3.0*t*t*t - 6.0*t*t + 4.0, -3.0*t*t*t + 3.0*t*t + 3.0*t + 1.0, t*t*t) / 6.0; }
vec4 bd(float t){ float s = 1.0 - t; return vec4(-s*s, 3.0*t*t - 4.0*t, -3.0*t*t + 2.0*t + 1.0, t*t) * 0.5; }
vec3 spline(highp sampler2D m, vec2 g, ivec2 n, float cell){
  ivec2 b = ivec2(floor(g)); vec2 f = fract(g);
  vec4 wx = bw(f.x), wz = bw(f.y), dx = bd(f.x), dz = bd(f.y); vec3 o = vec3(0.0);
  for (int j = 0; j < 4; j++) {
    int z = clamp(b.y + j - 1, 0, n.y - 1);
    vec4 r = vec4(texelFetch(m, ivec2(clamp(b.x - 1, 0, n.x - 1), z), 0).r, texelFetch(m, ivec2(clamp(b.x, 0, n.x - 1), z), 0).r,
                  texelFetch(m, ivec2(clamp(b.x + 1, 0, n.x - 1), z), 0).r, texelFetch(m, ivec2(clamp(b.x + 2, 0, n.x - 1), z), 0).r);
    float a = dot(r, wx); o += vec3(a * wz[j], dot(r, dx) * wz[j], a * dz[j]);
  }
  return vec3(o.x, o.yz / cell);
}
vec3 coarse(highp sampler2D m, vec2 g, ivec2 n, float cell){
  g = clamp(g, vec2(0.0), vec2(n) - 1.001); ivec2 i = ivec2(g); vec2 f = fract(g);
  float a = texelFetch(m, i, 0).r, b = texelFetch(m, i + ivec2(1, 0), 0).r, c = texelFetch(m, i + ivec2(0, 1), 0).r, d = texelFetch(m, i + ivec2(1, 1), 0).r;
  return vec3(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(b - a, d - c, f.y) / cell, mix(c - a, d - b, f.x) / cell);
}
vec3 landscape(vec2 p, float near){
  float e = smoothstep(12.0, 60.0, min(min(1200.0 - abs(p.x), p.y), 3200.0 - p.y));
  vec3 a = vec3(0.0), b = vec3(0.0);
  vec2 g = (p - vec2(${PLAY.x0}.0, ${PLAY.z0}.0)) / ${PLAY.cell};
  if (e > 0.0) { if (near > 0.0) a = spline(uPlayH, g, ivec2(${PLAY.nx}, ${PLAY.nz}), ${PLAY.cell}); if (near < 1.0) a = mix(coarse(uPlayH, g, ivec2(${PLAY.nx}, ${PLAY.nz}), ${PLAY.cell}), a, near); }
  if (e < 1.0) b = spline(uVistaH, (p - vec2(${VISTA.x0}.0, ${VISTA.z0}.0)) / ${VISTA.cell}, ivec2(${VISTA.n}), ${VISTA.cell});
  vec3 o = mix(b, a, e); float k = smoothstep(4900.0, 7700.0, distance(p, vec2(0.0, 1600.0))); o.x = mix(o.x, -1500.0, k); return o;
}`;

export interface TerrainMaps { normal: THREE.Texture; mask: THREE.Texture; vistaNormal: THREE.Texture; snow: THREE.Texture; wind: THREE.Texture; rock: THREE.Texture; noise: THREE.Texture }

/** Nested grids that follow a focus point; each ring is half as fine as the one inside it. Heights are read on the GPU. */
export class Terrain {
  readonly group = new THREE.Group();
  readonly material: THREE.MeshStandardMaterial;
  readonly uniforms: Record<string, THREE.IUniform>;
  private full: THREE.BufferGeometry; private rings: THREE.BufferGeometry[] = [];
  private levels: THREE.Mesh[] = [];
  private N: number;

  constructor(readonly field: Heightfield, readonly maps: TerrainMaps, q: Quality) {
    this.N = q.clipCells;
    this.uniforms = {
      uPlayH: { value: field.playTex }, uVistaH: { value: field.vistaTex }, uClip: { value: new THREE.Vector2() }, uHalf: { value: this.N / 2 },
      tNormal: { value: maps.normal }, tMask: { value: maps.mask }, tVistaN: { value: maps.vistaNormal },
      tSnow: { value: maps.snow }, tWind: { value: maps.wind }, tRock: { value: maps.rock }, uNoise: U.uNoise,
      tTrack: { value: null }, uTrack: { value: new THREE.Vector3(0, 0, 1) }, uTrackTexel: { value: 1 / q.trackSize }, uFeet: { value: [new THREE.Vector4(0, -9999, 0, 0), new THREE.Vector4(0, -9999, 0, 0)] },
    };
    this.material = this.makeMaterial(q);
    this.full = this.grid(-1, -1);
    for (let i = 0; i < 4; i++) this.rings.push(this.grid(i & 1, i >> 1));
    const count = q.clipCells >= 192 ? 8 : 9;
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(i ? this.rings[0] : this.full, this.material);
      m.frustumCulled = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.renderOrder = 10 + i * .01; this.levels.push(m); this.group.add(m);
    }
  }

  private grid(ox: number, oz: number) {
    const N = this.N, h = N / 2, pos = new Float32Array((N + 1) * (N + 1) * 3), idx: number[] = [];
    for (let z = 0, k = 0; z <= N; z++) for (let x = 0; x <= N; x++) { pos[k++] = x - h; pos[k++] = 0; pos[k++] = z - h; }
    const a = N / 4;
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      if (ox >= 0 && x >= a + ox && x < a + ox + h && z >= a + oz && z < a + oz + h) continue;
      const i = z * (N + 1) + x;
      if ((x + z) & 1) idx.push(i, i + N + 1, i + 1, i + 1, i + N + 1, i + N + 2); else idx.push(i, i + N + 1, i + N + 2, i, i + N + 2, i + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(idx); return g;
  }

  /** Recentres the rings on a ground point. `base` is the finest cell size in metres. */
  focus(x: number, z: number, base: number) {
    this.uniforms.uClip.value.set(x, z);
    let px = 0, pz = 0;
    this.levels.forEach((m, i) => {
      // Flooring keeps each grid's origin 0 or 1 coarse cells from the next, which picks the ring with the matching hole.
      const c = base * 2 ** i, s = c * 2, cx = Math.floor(x / s) * s, cz = Math.floor(z / s) * s;
      if (i) m.geometry = this.rings[(px - cx > c / 2 ? 1 : 0) + (pz - cz > c / 2 ? 2 : 0)];
      m.matrix.makeScale(c, 1, c).setPosition(cx, 0, cz); m.matrixWorld.copy(m.matrix); m.matrixWorldNeedsUpdate = false;
      px = cx; pz = cz;
    });
  }

  private makeMaterial(q: Quality) {
    const mat = new THREE.MeshStandardMaterial({ roughness: .8, metalness: 0 });
    return atmospheric(mat, (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\n${HEIGHT_GLSL}\nuniform vec2 uClip; uniform float uHalf; varying vec3 vLandN;`)
        .replace('#include <beginnormal_vertex>', /* glsl */`
          float cell = modelMatrix[0][0];
          vec2 wxz = (modelMatrix * vec4(position, 1.0)).xz;
          vec2 off = abs(wxz - uClip) / (cell * uHalf);
          float morph = smoothstep(0.74, 0.94, max(off.x, off.y));
          wxz -= mod(position.xz, 2.0) * cell * morph;
          vec3 land = landscape(wxz, 1.0 - smoothstep(150.0, 260.0, distance(wxz, uClip)));
          vLandN = normalize(vec3(-land.y, 1.0, -land.z));
          vec3 objectNormal = vLandN;`)
        .replace('#include <begin_vertex>', 'vec3 transformed = vec3((wxz - modelMatrix[3].xz) / cell, 0.0).xzy; transformed.y = land.x;')
        .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = (viewMatrix * vec4(objectNormal, 0.0)).xyz;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\n#define DETAIL ${q.detail}\nvarying vec3 vLandN;
          uniform sampler2D tNormal, tMask, tVistaN, tSnow, tWind, tRock, uNoise, tTrack; uniform vec3 uTrack; uniform vec4 uFeet[2]; uniform float uTrackTexel;
          float gRock, gAO, gDist, gPack; vec3 gN;
          vec3 h33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }`)
        .replace('#include <map_fragment>', /* glsl */`
          vec3 P = vAirPos; gDist = distance(P, uCam);
          vec2 puv = (P.xz - vec2(${PLAY.x0}.0, 0.0)) / vec2(2400.0, 3200.0), vuv = (P.xz - vec2(${VISTA.x0}.0, ${VISTA.z0}.0)) / 16000.0;
          vec2 pq = min(puv, 1.0 - puv); float inside = smoothstep(0.004, 0.03, min(pq.x, pq.y));
          vec3 vn = vec3(0.5, 0.5, 1.0), pn = vn, mk = vec3(0.0, 0.5, 0.0);
          if (inside < 1.0) vn = texture2D(tVistaN, vuv).xyz; if (inside > 0.0) { pn = texture2D(tNormal, puv).xyz; mk = texture2D(tMask, puv).xyz; }
          vec3 mix3 = mix(vn, pn, inside);
          vec2 nxz = (mix3.xy * 2.0 - 1.0); vec3 baked = vec3(nxz.x, sqrt(max(0.05, 1.0 - dot(nxz, nxz))), nxz.y);
          gAO = mix3.z;
          vec3 N = normalize(mix(normalize(vLandN), baked, smoothstep(40.0, 170.0, gDist)));
          vec4 n1 = texture2D(uNoise, P.xz / 610.0), n2 = texture2D(uNoise, P.xz / 97.0), n3 = vec4(0.5); if (gDist < 700.0) n3 = mix(texture2D(uNoise, P.xz / 23.0), n3, smoothstep(400.0, 690.0, gDist));
          // --- where rock shows through
          float steep = 1.0 - baked.y;
          float vistaRock = smoothstep(0.225, 0.42, steep + (n2.r - 0.5) * 0.30 + (n1.g - 0.5) * 0.18);
          float rk = mix(vistaRock, mk.r, inside);
          gRock = 0.0; if (rk > 0.02) { float edge = texture2D(tRock, P.xz / 7.0 + P.y / 11.0).b * 0.6 + n3.g * 0.5; gRock = smoothstep(0.30, 0.62, rk + (edge - 0.55) * 0.75 * smoothstep(0.02, 0.35, rk)); }
          // --- snow surface: big scallops, sastrugi, then crystals
          float w1 = 1.0 - smoothstep(6.0, 38.0, gDist), w2 = 1.0 - smoothstep(25.0, 190.0, gDist), w3 = 1.0 - smoothstep(160.0, 1100.0, gDist);
          float exposed = smoothstep(0.42, 0.62, n1.r + (mk.g - 0.5) * 0.5);
          mat2 wr = mat2(0.86, 0.51, -0.51, 0.86); vec2 wp = wr * P.xz;
          vec2 dW = vec2(0.0), dS = vec2(0.0);
          if (w2 > 0.0) { dW = (texture2D(tWind, wp / 19.0).xy - 0.5) * w2 * (0.45 + 1.05 * exposed) * 1.5; dS = (texture2D(tSnow, P.xz / 7.3).xy - 0.5) * w2 * 0.62; }
          if (w3 > 0.0) dW += (texture2D(tWind, wp / 83.0).xy - 0.5) * w3 * (0.42 + 0.75 * exposed);
          if (w3 > 0.0 && gDist > 20.0 && gDist < 3200.0) dW += (texture2D(tWind, wp / 290.0 + 0.37).xy - 0.5) * smoothstep(20.0, 90.0, gDist) * (1.0 - smoothstep(1500.0, 3200.0, gDist)) * 0.55;
          dW = dW * wr;
          #if DETAIL > 0
            if (w1 > 0.0) dS += (texture2D(tSnow, P.xz / 1.35).xy - 0.5) * w1 * 1.05;
          #endif
          vec2 d2 = (dW + dS) * (1.0 - gRock);
          // --- yesterday's riders: pairs of soft S-turn grooves wandering down the bowl
          float w4 = (1.0 - smoothstep(60.0, 210.0, gDist)) * inside * (1.0 - gRock); float oldTrk = 0.0;
          if (w4 > 0.0) for (int i = 0; i < 2; i++) { float fi = float(i), lane = P.x / (23.0 + fi * 15.0) + 0.5 + fi * 0.31 + 0.55 * sin(P.z / (170.0 + fi * 60.0)), id = floor(lane), rnd = fract(sin(id * 91.7 + fi * 37.0) * 4375.5), per = 7.0 + rnd * 9.0;
            float amp = 1.3 + 2.6 * rnd, xo = (fract(lane) - 0.5) * (23.0 + fi * 15.0) - amp * sin(P.z / per + rnd * 40.0), dx = amp / per * cos(P.z / per + rnd * 40.0);
            float on = step(0.25, rnd) * smoothstep(0.35, 0.6, texture2D(uNoise, vec2(id * 0.17 + fi * 0.4, P.z / 900.0)).r); float fw = max(fwidth(xo), 0.02), wd = 0.17 + fw; float g = xo / wd, prof = exp(-g * g) * (0.19 / wd) * on * w4;
            dS += vec2(1.0, -dx) * g * prof * 2.3; oldTrk = max(oldTrk, prof); }
          d2 = (dW + dS) * (1.0 - gRock);
          // --- tracks pressed into the snow
          gPack = 0.0; vec2 tr = abs(P.xz - uTrack.xy) / uTrack.z;
          if (max(tr.x, tr.y) < 0.47) {
            vec2 tuv = P.xz / uTrack.z; float e = uTrackTexel;
            vec4 tc = texture2D(tTrack, tuv);
            vec4 tx = texture2D(tTrack, tuv + vec2(e, 0.0)) - texture2D(tTrack, tuv - vec2(e, 0.0));
            vec4 tz = texture2D(tTrack, tuv + vec2(0.0, e)) - texture2D(tTrack, tuv - vec2(0.0, e));
            float f = (1.0 - smoothstep(0.38, 0.47, max(tr.x, tr.y))) * (1.0 - gRock);
            float k = 0.115 / (e * uTrack.z);
            vec2 dh = vec2((tx.r - tx.g * 0.5), (tz.r - tz.g * 0.5)) * k * f;
            d2 = d2 * (1.0 - tc.r * f * 0.7) + clamp(dh, -1.6, 1.6);
            gPack = tc.r * f; gAO *= 1.0 - 0.34 * tc.r * f;
            gAO = min(1.0, gAO + tc.g * f * 0.05);
          }
          // --- rock face
          vec3 rockCol = vec3(0.0); vec3 rockN = N;
          if (gRock > 0.003) {
            vec3 tw = pow(abs(baked), vec3(4.0)); tw /= tw.x + tw.y + tw.z;
            vec3 a = texture2D(tRock, P.zy / 9.0).xyz * tw.x + texture2D(tRock, P.xz / 9.0).xyz * tw.y + texture2D(tRock, P.xy / 9.0).xyz * tw.z;
            vec3 b = texture2D(tRock, P.zy / 47.0).xyz * tw.x + texture2D(tRock, P.xz / 47.0).xyz * tw.y + texture2D(tRock, P.xy / 47.0).xyz * tw.z;
            vec3 fr = texture2D(tRock, P.zy / 420.0).xyz * tw.x + texture2D(tRock, P.xz / 420.0).xyz * tw.y + texture2D(tRock, P.xy / 420.0).xyz * tw.z; float wf = smoothstep(500.0, 1600.0, gDist);
            float tone = a.b * 0.55 * w3 + b.b * mix(0.65, 0.35, wf) + (1.0 - w3) * 0.2 + (fr.b - 0.5) * 0.8 * wf;
            rockCol = mix(vec3(0.036, 0.038, 0.046), vec3(0.20, 0.175, 0.158), tone) * (0.75 + n2.g * 0.5);
            rockCol = mix(rockCol, vec3(0.20, 0.15, 0.115), smoothstep(0.55, 0.75, n3.r) * 0.35);
            vec2 rn = (a.xy - 0.5) * 2.0 * w3 + (b.xy - 0.5) * 1.6 + (fr.xy - 0.5) * 3.2 * wf;
            rockN = normalize(N + vec3(rn.x, rn.y * 0.5, rn.x * -0.4 + rn.y * 0.6) * 0.75);
            // snow caught on ledges
            float ledge = smoothstep(0.52, 0.78, rockN.y + (n3.b - 0.5) * 0.5 * (1.0 - wf) + (fr.b - 0.45) * 0.9 * wf); gRock *= 1.0 - ledge * 0.85;
          }
          gN = normalize(mix(normalize(N + vec3(d2.x, 0.0, d2.y)), rockN, gRock));
          vec3 snowCol = mix(vec3(0.90, 0.925, 0.955), vec3(0.955, 0.955, 0.95), n2.r) * (0.965 + 0.07 * (n3.g - 0.5));
          snowCol = mix(snowCol, vec3(0.80, 0.865, 0.94), max(gPack * 0.35, oldTrk * 0.22)); snowCol *= 1.0 - 0.10 * w2 * smoothstep(0.0, 0.5, length(dW + dS));
          diffuseColor.rgb = mix(snowCol, rockCol, gRock);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(0.78, 0.55, exposed * 0.6), 0.86, gRock);')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz); vec3 nonPerturbedNormal = normal;')
        .replace('#include <normal_fragment_maps>', '')
        .replace('#include <aomap_fragment>', /* glsl */`
          reflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= gAO * 0.5;
          float snowy = 1.0 - gRock;
          // spindrift: thin sheets of loose powder streaming low across the slope, brightest toward the sun
          float drift = 0.0; if (gDist < 520.0) { vec2 sp = wr * P.xz, mv = vec2(uTime * 0.115, uTime * 0.012); float a = texture2D(uNoise, sp * vec2(0.011, 0.060) - mv).r, b = texture2D(uNoise, sp * vec2(0.031, 0.140) - mv * 2.3).g;
            drift = smoothstep(0.50, 0.80, a * 0.62 + b * 0.38 + (exposed - 0.5) * 0.16) * smoothstep(3.0, 14.0, gDist) * (1.0 - smoothstep(300.0, 520.0, gDist)) * smoothstep(0.9, 0.35, abs(dot(gN, normalize(uCam - vAirPos)))); }
          vec3 V = normalize(uCam - vAirPos); float ndl = dot(gN, uSunDir);
          // light bleeds through snow past the terminator, arriving bluer
          float wrap = smoothstep(-0.32, 0.5, ndl) * 0.5 - max(ndl, 0.0) * 0.5;
          reflectedLight.directDiffuse += gSunLit * RECIPROCAL_PI * max(wrap, 0.0) * vec3(0.24, 0.33, 0.46) * snowy;
          float back = pow(max(dot(-V, uSunDir), 0.0), 4.0) * pow(1.0 - max(dot(gN, V), 0.0), 2.0);
          reflectedLight.directSpecular += gSunLit * back * 0.16 * snowy;
          // soft contact shade under each rider, so nobody floats: a tight dark line along the board and a wide faint pool under the body
          for (int i = 0; i < 2; i++) { vec3 o = P - uFeet[i].xyz; if (dot(o.xz, o.xz) < 9.0) { float s = sin(uFeet[i].w), c = cos(uFeet[i].w); vec2 q = vec2(o.x * c - o.z * s, o.x * s + o.z * c); q.y = max(abs(q.y) - 0.62, 0.0); float up = max(-o.y, 0.0), wide = 0.20 + up * 0.55, occ = exp(-dot(q, q) / (wide * wide)) * 0.82 / (1.0 + up * 2.6); float body = exp(-dot(q, q) / 0.85) * 0.30 / (1.0 + up); occ = max(occ, body) * snowy;
            reflectedLight.indirectDiffuse *= 1.0 - occ * vec3(0.62, 0.55, 0.42); reflectedLight.directDiffuse *= 1.0 - occ * 0.85; } }
          // deeper, bluer shade and cleaner, whiter sun: the gap between the two is what gives snow its shape
          reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(0.575, 0.70, 0.875), snowy); reflectedLight.directDiffuse *= 1.0 + vec3(0.34, 0.42, 0.50) * snowy;
          // crystal glints: one random facet per grain, grain size follows distance so they never shimmer into noise
          if (gDist < 130.0) { float grain = 0.011 * exp2(floor(log2(max(gDist / 3.2, 1.0)))); vec2 gc = P.xz / grain; vec3 rnd = h33(vec3(floor(gc), grain * 9173.0));
          vec3 facet = normalize(gN + (rnd - 0.5) * 1.5); vec3 hv = normalize(V + uSunDir);
          float spark = smoothstep(0.9965, 0.9998, dot(facet, hv)) * smoothstep(0.5, 0.1, length(fract(gc) - 0.5)) * step(0.62, rnd.z);
          reflectedLight.directSpecular += gSunLit * spark * 5.5 * snowy * (1.0 - smoothstep(40.0, 130.0, gDist));
          // a second, finer layer that only lights up in the strip of snow toward the sun
          float path = max(dot(-V, uSunDir), 0.0); path *= path; if (path > 0.03 && gDist < 90.0) { float g2 = 0.0072 * exp2(floor(log2(max(gDist / 2.2, 1.0)))); gc = P.xz / g2 + 37.0; rnd = h33(vec3(floor(gc), g2 * 9173.0 + 1.0)); facet = normalize(gN + (rnd - 0.5) * 1.6);
            spark = smoothstep(0.9955, 0.9995, dot(facet, hv)) * smoothstep(0.55, 0.05, length(fract(gc) - 0.3 - 0.4 * rnd.xy)) * step(0.55, rnd.z);
            reflectedLight.directSpecular += gSunLit * mix(vec3(1.0), 0.55 + 0.9 * rnd.zxy, 0.35) * spark * 9.0 * smoothstep(0.03, 0.3, path) * snowy * (1.0 - smoothstep(30.0, 90.0, gDist)); } }
          { vec3 air = gSunLit * (0.10 + 0.16 * pow(max(dot(-V, uSunDir), 0.0), 3.0)) + mix(uHorizon, uZenith, 0.35) * 0.55; float k = drift * 0.38; reflectedLight.directDiffuse *= 1.0 - k; reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, air, k); }`);
    }, 'terrain' + q.detail, q.tier !== 'ultra');
  }
}

/** Ray-marches the sun across the height maps once per mood: crisp ridge shadows for the entire range, for free afterwards. */
export class SunBaker {
  readonly play: THREE.WebGLRenderTarget; readonly vista: THREE.WebGLRenderTarget; private fine?: THREE.WebGLRenderTarget; private copy?: THREE.ShaderMaterial;
  private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private quad: THREE.Mesh; private mat: THREE.ShaderMaterial;
  constructor(private renderer: THREE.WebGLRenderer, field: Heightfield, low: boolean, lowest: boolean) {
    const rt = (w: number, h: number) => new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: false });
    this.play = low ? rt(960, 1280) : rt(1920, 2560); this.vista = rt(1024, 1024);
    if (!lowest) {
      // ridges stay cheap to trace, then every tree's shadow is stamped on top at twice the detail, with mipmaps so far stands read as soft blue shade instead of broken dashes
      this.fine = new THREE.WebGLRenderTarget(1920, 2560, { depthBuffer: false, generateMipmaps: true, format: THREE.RGFormat, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); this.fine.texture.anisotropy = low ? 1 : 4;
      this.copy = new THREE.ShaderMaterial({ uniforms: { t: { value: this.play.texture } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'varying vec2 vUv; uniform sampler2D t; void main(){ gl_FragColor = vec4(texture2D(t, vUv).r, 1.0, 1.0, 1.0); }', depthTest: false, depthWrite: false });
    }
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uPlayH: { value: field.playTex }, uVistaH: { value: field.vistaTex }, uSunDir: U.uSunDir, uRect: { value: new THREE.Vector4() }, uSteps: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */`
        precision highp float; varying vec2 vUv; uniform vec4 uRect; uniform vec3 uSunDir; uniform float uSteps; uniform highp sampler2D uPlayH, uVistaH;
        float bil(highp sampler2D t, vec2 g, ivec2 n){ g = clamp(g, vec2(0.0), vec2(n) - 1.001); ivec2 i = ivec2(g); vec2 f = fract(g);
          return mix(mix(texelFetch(t, i, 0).r, texelFetch(t, i + ivec2(1,0), 0).r, f.x), mix(texelFetch(t, i + ivec2(0,1), 0).r, texelFetch(t, i + ivec2(1,1), 0).r, f.x), f.y); }
        float H(vec2 p){
          if (abs(p.x) < 1170.0 && p.y > 30.0 && p.y < 3170.0) return bil(uPlayH, (p - vec2(${PLAY.x0}.0, 0.0)) / ${PLAY.cell}, ivec2(${PLAY.nx}, ${PLAY.nz}));
          return bil(uVistaH, (p - vec2(${VISTA.x0}.0, ${VISTA.z0}.0)) / ${VISTA.cell}, ivec2(${VISTA.n}));
        }
        void main(){
          vec2 p = uRect.xy + vUv * uRect.zw; float h = H(p) + 0.6 * uSteps; float t = 4.0 * uSteps, vis = 1.0;
          for (int i = 0; i < 90; i++) {
            vec3 q = vec3(p.x, h, p.y) + uSunDir * t; float gap = q.y - H(q.xz);
            vis = min(vis, 0.5 + gap / (t * 0.022 + 0.5)); if (vis <= 0.0 || q.y > 1500.0) break;
            t += clamp(gap * 0.7, 2.5 * uSteps, 60.0 * uSteps) ;
          }
          vis = clamp(vis, 0.0, 1.0); gl_FragColor = vec4(vis * vis * (3.0 - 2.0 * vis), 1.0, 1.0, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.scene.add(this.quad);
  }
  bake(treeShadows: (r: THREE.WebGLRenderer) => void) {
    const r = this.renderer, prev = r.autoClear; r.autoClear = false;
    this.mat.uniforms.uRect.value.set(-1200, 0, 2400, 3200); this.mat.uniforms.uSteps.value = 1; r.setRenderTarget(this.play); r.render(this.scene, this.cam);
    if (this.fine) { this.quad.material = this.copy!; r.setRenderTarget(this.fine); r.render(this.scene, this.cam); this.quad.material = this.mat; }
    treeShadows(r);
    this.mat.uniforms.uRect.value.set(VISTA.x0, VISTA.z0, 16000, 16000); this.mat.uniforms.uSteps.value = 8; r.setRenderTarget(this.vista); r.render(this.scene, this.cam);
    r.setRenderTarget(null); r.autoClear = prev;
    U.uSunMap.value = (this.fine ?? this.play).texture; U.uSunMapVista.value = this.vista.texture;
  }
}
