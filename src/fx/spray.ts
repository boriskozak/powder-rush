import * as THREE from 'three';
import { ATMOS_GLSL, U } from '../render/atmosphere';

/** Powder thrown by the board. Each puff is launched once; the GPU flies it from there. */
export class Spray {
  readonly mesh: THREE.Mesh; private n: number; private i = 0; private lo = 1e9; private hi = -1; private wrapped = false;
  private A: THREE.InstancedBufferAttribute; private B: THREE.InstancedBufferAttribute; private clock = { value: 0 };
  /** Camera-to-rider distance: puffs that drift in between thin out so they never hide you. */
  readonly clear = { value: 4 };
  constructor(n: number) {
    this.n = n; const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.A = new THREE.InstancedBufferAttribute(new Float32Array(n * 4).fill(-99), 4); this.B = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.A.setUsage(THREE.DynamicDrawUsage); this.B.setUsage(THREE.DynamicDrawUsage); g.setAttribute('a', this.A); g.setAttribute('b', this.B); g.instanceCount = n;
    // Ranges stay queued until the GPU has them, so skipped draws lose nothing.
    this.B.onUpload(() => { this.lo = 1e9; this.hi = -1; this.wrapped = false; });
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...U, uClock: this.clock, uClear2: this.clear }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */`
        attribute vec4 a, b; uniform float uClock, uClear2; varying vec2 vUv, vQ; varying float vA, vS, vSun, vFwd; varying vec3 vExt, vAir; ${ATMOS_GLSL}
        void main(){
          float age = uClock - a.w, kind = floor(b.w), life = fract(b.w) * 4.0; float t = age / life; vUv = position.xy;
          if (t < 0.0 || t > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          bool lump = kind > 1.5 && kind < 2.5, blast = kind > 2.5, soft = kind > 0.5 && !lump; float drag = blast ? 1.7 : soft ? 2.6 : lump ? 0.35 : 1.1; float e = (1.0 - exp(-drag * age)) / drag;
          vec3 vP = a.xyz + b.xyz * e; vP.y -= (soft ? 1.5 : 7.5) * (age - e) / drag * 1.4;
          float seed = fract(a.x * 7.13 + a.z * 3.71 + a.w * 11.0);
          float size = lump ? 0.035 + 0.11 * seed * seed : blast ? mix(0.55, 2.3 + seed * 1.5, sqrt(t)) : kind > 0.5 ? mix(0.20, 1.15 + seed * 1.0, sqrt(t)) : mix(0.016, 0.008, t) * (0.5 + seed);
          vA = lump ? 1.0 - smoothstep(0.85, 1.0, t) : blast ? 0.62 * (1.0 - t) * smoothstep(0.0, 0.05, t) : (kind > 0.5 ? 0.62 * (1.0 - t) * (1.0 - t) * smoothstep(0.0, 0.05, t) : 0.95 * (1.0 - t * t)); vS = kind + seed * 0.5;
          vec4 mv = viewMatrix * vec4(vP, 1.0); float d = -mv.z; vA *= smoothstep(0.4, 1.8, d); if (soft) vA *= mix(blast ? 0.5 : 0.05, 1.0, smoothstep(uClear2 * 0.80, uClear2 * 1.08, d));
          if (vA < 0.012) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } // too faint to see: don't pay for it
          float c = cos(seed * 6.28 + age), s = sin(seed * 6.28 + age); vQ = mat2(c, -s, s, c) * position.xy; mv.xy += vQ * size; gl_Position = projectionMatrix * mv;
          // sun, haze and glow are the same across one small puff, so work them out at its corners and not for every pixel of every overlapping layer
          vSun = bakedSun(vP); vAir = applyAir(vec3(0.0), vP); vExt = applyAir(vec3(1.0), vP) - vAir; vFwd = max(dot(normalize(vP - uCam), uSunDir), 0.0);
        }`,
      fragmentShader: /* glsl */`
        precision highp float; varying vec2 vUv, vQ; varying float vA, vS, vSun, vFwd; varying vec3 vExt, vAir; uniform sampler2D uNoise; uniform vec3 uSunDir, uSunCol, uZenith, uHorizon;
        void main(){
          float r = length(vUv); float lump = step(1.75, vS) * step(vS, 2.75), puff = step(0.75, vS) * (1.0 - lump);
          float n = texture2D(uNoise, vUv * 0.10 + vS * 3.7).g * 0.65 + texture2D(uNoise, vUv * 0.05 + vS * 9.1).r * 0.45;
          float a = mix(1.0 - smoothstep(0.55, 1.0, r), smoothstep(1.0, 0.10, r) * smoothstep(0.30, 0.72, n + (1.0 - r) * 0.28), puff) * vA; if (a < 0.004) discard;
          vec3 L = (viewMatrix * vec4(uSunDir, 0.0)).xyz;
          // each puff is lit like a small ball of snow, which gives the plume a bright and a blue side
          float ball = dot(normalize(vec3(vQ, sqrt(max(0.08, 1.0 - r * r)))), L) * 0.5 + 0.5;
          float sc = mix(0.22, mix(0.015, 0.30, ball * ball) * (0.7 + 0.6 * n), puff + lump) * (vS > 2.75 ? 0.78 : 1.0) + 0.34 * vFwd * vFwd * vFwd * vFwd;
          float edge = 1.0 - smoothstep(0.05, 0.5, a / max(vA, 1e-3)); sc += puff * edge * 0.20 * (vFwd * 0.6 + 0.4) * (vFwd * 0.6 + 0.4); vec3 col = uSunCol * vec3(1.16, 1.28, 1.36) * sc * 1.2 * vSun + mix(uHorizon, uZenith, 0.50) * vec3(0.50, 0.55, 0.60);
          gl_FragColor = vec4((col * vExt + vAir) * a, a);
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
  }
  /** kind 0 is a grain, 1 a soft puff, 2 a lump of snow, 3 the thick billow of something heavy landing. */
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, kind: 0 | 1 | 2 | 3) {
    const k = this.i; this.A.setXYZW(k, x, y, z, this.clock.value); this.B.setXYZW(k, vx, vy, vz, kind + Math.min(.999, life / 4));
    this.lo = Math.min(this.lo, k); this.hi = Math.max(this.hi, k); if (++this.i >= this.n) { this.i = 0; this.wrapped = true; }
  }
  update(dt: number) {
    this.clock.value += dt; if (this.hi < 0) return;
    for (const a of [this.A, this.B]) { a.clearUpdateRanges(); if (!this.wrapped) a.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4); a.needsUpdate = true; }
  }
}

/** Ice crystals drifting in the air around the camera, flashing as they turn to the sun. */
export class Flakes {
  readonly points: THREE.Points; private amt = { value: 1 }; private vel = { value: new THREE.Vector3() }; private px = { value: 1 };
  constructor(n: number) {
    const p = new Float32Array(n * 3).map(() => Math.random()), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { ...U, uAmt: this.amt, uPx: this.px }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `uniform vec3 uCam, uSunDir; uniform float uTime, uAmt, uPx; varying float vA; void main(){
        vec3 box = vec3(34.0, 18.0, 34.0), w = position * box + vec3(uTime * 0.9, -uTime * 0.55, uTime * 0.4) + sin(uTime * 0.7 + position.zxy * 40.0) * 0.4;
        vec3 q = mod(w - uCam, box) - box * 0.5, p = uCam + q; vec4 mv = viewMatrix * vec4(p, 1.0); float d = length(q);
        float tw = pow(abs(sin(uTime * (2.0 + position.x * 3.0) + position.y * 90.0)), 6.0), fw = pow(max(dot(normalize(q), uSunDir), 0.0), 2.0);
        vA = step(fract(position.x * 97.0), uAmt) * smoothstep(17.0, 8.0, d) * smoothstep(0.6, 2.5, d) * (0.10 + tw * (0.25 + fw * 1.3));
        gl_Position = projectionMatrix * mv; gl_PointSize = uPx * (0.020 + 0.018 * position.z) / max(-mv.z, 0.1); }`,
      fragmentShader: 'uniform vec3 uSunCol; varying float vA; void main(){ float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4((uSunCol * 0.3 + 0.25) * vA * smoothstep(0.5, 0.1, r), 1.0); }',
    }));
    this.points.frustumCulled = false; this.points.renderOrder = 25;
  }
  set(amount: number, heightPx: number) { this.amt.value = amount; this.px.value = heightPx * 1.2; void this.vel; }
}
