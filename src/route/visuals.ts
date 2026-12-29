import * as THREE from 'three';
import { ATMOS_GLSL, atmospheric, U } from '../render/atmosphere';
import type { Route } from './route';

/** The line itself: course dye sprayed on the snow, with chevrons running downhill. */
export class RouteRibbon {
  readonly mesh: THREE.Mesh; private u = { uFrom: { value: 0 }, uLen: { value: 1 }, uGrow: { value: 1 }, uInk: { value: new THREE.Color('#ff2f63') } };
  private cap = 0;
  constructor() {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      uniforms: { ...U, ...this.u }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
      vertexShader: /* glsl */`attribute vec4 side; uniform vec3 uCam; uniform float uGrow; varying vec3 vP; varying vec2 vS; varying float vSide;
        void main(){ float d = distance(position, uCam), w = max(0.40, d * 0.0052 * uGrow); vP = position + vec3(side.x, side.y, side.z) * w; vP.y += 0.022 + d * 0.0024; vS = vec2(side.w, w); int k = gl_VertexID % 3; vSide = float(k - 1); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`,
      fragmentShader: /* glsl */`precision highp float; varying vec3 vP; varying vec2 vS; varying float vSide; uniform sampler2D uNoise; uniform float uFrom, uLen; uniform vec3 uInk; ${ATMOS_GLSL}
        void main(){
          float x = abs(vSide), g = texture2D(uNoise, vP.xz / 3.1).g, h = texture2D(uNoise, vP.xz / 0.9).g, near = 1.0 - smoothstep(20.0, 120.0, distance(vP, uCam));
          float a = (1.0 - smoothstep(0.62, 1.0, x + (g - 0.5) * 0.9 * near)) * mix(1.0, 0.55 + 0.75 * h, near);
          float per = max(7.0, vS.y * 11.0), c = fract((vS.x - uTime * 9.0) / per - x * vS.y * 0.7 / per); float chev = smoothstep(0.0, 0.06, c) * (1.0 - smoothstep(0.24, 0.30, c));
          a *= smoothstep(uFrom - 2.0, uFrom + 6.0, vS.x) * smoothstep(uLen + 0.5, uLen - 0.5, vS.x);
          vec3 col = uInk * vec3(1.0, 0.75, 0.8) * (uSunCol * 0.20 * bakedSun(vP) + mix(uHorizon, uZenith, 0.4) * 0.5) + vec3(1.0, 0.16, 0.26) * chev * 0.55;
          gl_FragColor = vec4(applyAir(col, vP), a * mix(mix(0.92, 0.70, near), 0.98, chev) );
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
  }
  /** Rebuilds from points (any spacing). Reuses buffers while drawing. */
  set(p: THREE.Vector3[], normal: (x: number, z: number, o: THREE.Vector3) => THREE.Vector3) {
    const n = p.length; this.mesh.visible = n > 1; if (n < 2) return;
    let g = this.mesh.geometry;
    if (n > this.cap) {
      this.cap = Math.max(256, n * 2); g.dispose(); g = this.mesh.geometry = new THREE.BufferGeometry(); const idx = new Uint32Array(this.cap * 12);
      for (let i = 0; i < this.cap - 1; i++) { const a = i * 3; idx.set([a, a + 1, a + 3, a + 3, a + 1, a + 4, a + 1, a + 2, a + 4, a + 4, a + 2, a + 5], i * 12); }
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.cap * 9), 3)); g.setAttribute('side', new THREE.BufferAttribute(new Float32Array(this.cap * 12), 4)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    }
    const P = g.attributes.position as THREE.BufferAttribute, S = g.attributes.side as THREE.BufferAttribute, d = new THREE.Vector3(), up = new THREE.Vector3(), w = new THREE.Vector3(); let s = 0;
    for (let i = 0; i < n; i++) {
      if (i) s += Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z);
      d.subVectors(p[Math.min(n - 1, i + 1)], p[Math.max(0, i - 1)]); normal(p[i].x, p[i].z, up); w.crossVectors(d, up).normalize();
      for (let k = 0; k < 3; k++) { P.setXYZ(i * 3 + k, p[i].x, p[i].y, p[i].z); S.setXYZW(i * 3 + k, w.x * (k - 1), w.y * (k - 1), w.z * (k - 1), s); }
    }
    g.setDrawRange(0, (n - 1) * 12); P.needsUpdate = S.needsUpdate = true; this.u.uLen.value = s;
  }
  from(s: number) { this.u.uFrom.value = s; }
  /** 1 while planning from the air, 0 on the snow. */
  widen(k: number) { this.u.uGrow.value = k; }
}

/** Inflatable course hoops with a lit inner rim. State drives colour: waiting, next, cleared, missed. */
export class HoopSet {
  readonly group = new THREE.Group(); private rings?: THREE.InstancedMesh; private rims?: THREE.InstancedMesh; private st!: THREE.InstancedBufferAttribute; private pulse: number[] = [];
  private mats: THREE.Material[]; private tube = new THREE.TorusGeometry(1, .085, 14, 60); private rim = new THREE.TorusGeometry(.905, .012, 6, 60);
  constructor() {
    const head = (s: THREE.WebGLProgramParametersWithUniforms) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float st; varying float vSt; varying vec2 vRing;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSt = st; vRing = uv;'); };
    const ring = atmospheric(new THREE.MeshStandardMaterial({ roughness: .42 }), (s) => {
      head(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSt; varying vec2 vRing; uniform float uClear;').replace('#include <map_fragment>', `
        { float dep = 1.0 / gl_FragCoord.w; if (dep < uClear && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > smoothstep(uClear * 0.45, uClear, dep)) discard; } // see through anything between the drone and the rider
        float seg = fract(vRing.x * 12.0), band = step(0.5, seg), seam = smoothstep(0.02, 0.0, abs(seg - 0.5)) + smoothstep(0.02, 0.0, min(seg, 1.0 - seg));
        vec3 hot = vec3(0.98, 0.085, 0.13), sun = vec3(1.0, 0.34, 0.015); vec3 base = mix(vec3(0.93), mix(hot, sun, step(0.5, vSt) * step(vSt, 1.5)), band);
        if (vSt > 1.5) base = mix(vec3(0.93), vec3(0.03, 0.52, 0.42), band); if (vSt > 2.5) base = mix(vec3(0.42), vec3(0.20, 0.22, 0.26), band);
        diffuseColor.rgb = base * (1.0 - seam * 0.35);`)
        .replace('#include <emissivemap_fragment>', 'if (vSt < 2.5) totalEmissiveRadiance += diffuseColor.rgb * (vSt > 0.5 && vSt < 1.5 ? 0.16 + 0.12 * sin(uTime * 7.0) : 0.05);');
    }, 'hoop');
    const rim = new THREE.ShaderMaterial({
      uniforms: U, vertexShader: 'attribute float st; varying float vSt; varying vec2 vR; varying vec3 vP; void main(){ vSt = st; vR = uv; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `precision highp float; varying float vSt; varying vec2 vR; varying vec3 vP; uniform float uClear; ${ATMOS_GLSL} void main(){ { float dep = 1.0 / gl_FragCoord.w; if (dep < uClear && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > smoothstep(uClear * 0.45, uClear, dep)) discard; } vec3 c = vSt < 0.5 ? vec3(1.6, 0.42, 0.40) : vSt < 1.5 ? vec3(5.2, 2.7, 0.8) * (0.75 + 0.5 * step(0.5, fract(vR.x * 24.0 - uTime * 1.6))) : vSt < 2.5 ? vec3(0.4, 3.0, 2.0) : vec3(0.08); gl_FragColor = vec4(applyAir(c, vP), 1.0); }`,
    });
    this.mats = [ring, rim];
  }
  /** `ahead` hoops are drawn in front of the next one; the rest of the course waits out of sight. */
  set(route: Route, ahead = 7) {
    this.clear(); this.route = route; const n = route.hoops.length; this.win = Math.min(n, ahead + 3); this.val = new Array(n).fill(0); this.pulse = new Array(n).fill(0); this.next = 0;
    const mk = (g0: THREE.BufferGeometry, m: THREE.Material) => { const g = g0.clone(); g.setAttribute('st', this.st); const q = new THREE.InstancedMesh(g, m, this.win); q.frustumCulled = false; q.renderOrder = 1; this.group.add(q); return q; };
    this.st = new THREE.InstancedBufferAttribute(new Float32Array(this.win), 1); this.rings = mk(this.tube, this.mats[0]); this.rims = mk(this.rim, this.mats[1]); this.rings.castShadow = this.rings.receiveShadow = true; this.fill();
  }
  private route?: Route; private val: number[] = []; private win = 0; private next = 0;
  private fill() {
    if (!this.route || !this.rings || !this.rims) return; const first = Math.max(0, Math.min(this.next - 2, this.val.length - this.win)), m = new THREE.Matrix4(), q = new THREE.Quaternion(), z = new THREE.Vector3(0, 0, 1), sc = new THREE.Vector3();
    for (let k = 0; k < this.win; k++) { const i = first + k, h = this.route.hoops[i]; m.compose(h.pos, q.setFromUnitVectors(z, h.dir), sc.setScalar(h.radius * (1 + .16 * Math.sin(this.pulse[i] * Math.PI)))); this.rings.setMatrixAt(k, m); this.rims.setMatrixAt(k, m); this.st.setX(k, this.val[i]); }
    this.rings.instanceMatrix.needsUpdate = this.rims.instanceMatrix.needsUpdate = this.st.needsUpdate = true;
  }
  /** 0 waiting, 1 next, 2 cleared, 3 missed */
  state(i: number, s: 0 | 1 | 2 | 3) { if (i < 0 || i >= this.val.length) return; this.val[i] = s; if (s === 1) this.next = i; if (s === 2) this.pulse[i] = 1; this.fill(); }
  update(dt: number) { let live = false; this.pulse.forEach((p, i) => { if (p > 0) { this.pulse[i] = Math.max(0, p - dt * 2.2); live = true; } }); if (live) this.fill(); }
  clear() { for (const m of [this.rings, this.rims]) if (m) { this.group.remove(m); m.geometry.dispose(); m.dispose(); } this.rings = this.rims = undefined; this.pulse = []; this.val = []; this.route = undefined; }
}
