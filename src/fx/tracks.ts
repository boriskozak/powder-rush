import * as THREE from 'three';
import type { Terrain } from '../world/terrain';

const CELLS = 16, MAX = 240;
/** A snow-print map that wraps around the rider. Red is how deep the snow is pressed, green is the ridge thrown up beside it. */
export class Tracks {
  private rt: THREE.WebGLRenderTarget; private S: number; private cx = 1e9; private cz = 1e9;
  private stamps: THREE.Mesh; private wipes: THREE.Mesh; private sScene = new THREE.Scene(); private wScene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  private p: Float32Array; private a: Float32Array; private n = 0; private w: Float32Array; private wn = 0; private last: ({ x: number; z: number; w: number } | null)[] = [null, null];

  constructor(private terrain: Terrain, size: number) {
    this.S = size >= 2048 ? 100 : 72;
    this.rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 });
    terrain.uniforms.tTrack.value = this.rt.texture; terrain.uniforms.uTrack.value.z = this.S;
    this.p = new Float32Array(MAX * 18); this.a = new Float32Array(MAX * 18); this.w = new Float32Array(2 * CELLS * CELLS * 18);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('a', new THREE.BufferAttribute(this.a, 3).setUsage(THREE.DynamicDrawUsage));
    const base = { depthTest: false, depthWrite: false, side: THREE.DoubleSide } as const;
    this.stamps = new THREE.Mesh(g, new THREE.ShaderMaterial({
      ...base, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: 'attribute vec3 a; varying vec3 v; void main(){ v = a; gl_Position = projectionMatrix * vec4(position, 1.0); }',
      // a.x runs across the print (-1..1), a.y is depth, a.z is which side the snow is thrown to
      fragmentShader: `varying vec3 v; void main(){ float x = abs(v.x), core = 1.0 - smoothstep(0.42, 0.60, x); float wall = smoothstep(0.50, 0.68, x) * (1.0 - smoothstep(0.72, 1.0, x));
        float side = clamp(0.55 + 0.45 * sign(v.x) * v.z, 0.0, 1.0); float tilt = mix(1.0, 0.55 + 0.45 * smoothstep(-0.6, 0.6, v.x * sign(v.z + 1e-4)), min(abs(v.z), 1.0));
        gl_FragColor = vec4(core * v.y * tilt, wall * side * min(1.0, v.y * 1.3), 0.0, 1.0); }`,
    }));
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(this.w, 3).setUsage(THREE.DynamicDrawUsage));
    this.wipes = new THREE.Mesh(wg, new THREE.ShaderMaterial({ ...base, vertexShader: 'void main(){ gl_Position = projectionMatrix * vec4(position, 1.0); }', fragmentShader: 'void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }' }));
    this.stamps.frustumCulled = this.wipes.frustumCulled = false; this.sScene.add(this.stamps); this.wScene.add(this.wipes);
  }
  reset() { this.cx = 1e9; this.last = [null, null]; this.n = 0; }
  lift(who = 0) { this.last[who] = null; }

  /** Presses the board from its previous position to here. `half` is half the print width in metres. */
  press(x: number, z: number, half: number, depth: number, throwSide: number, who = 0) {
    const l = this.last[who]; this.last[who] = { x, z, w: half };
    if (!l) return;
    const dx = x - l.x, dz = z - l.z, d = Math.hypot(dx, dz);
    if (d < .02) { this.last[who] = l; return; }
    if (d > 6) return;
    const S = this.S, px = -dz / d, pz = dx / d, e = .06, a = 1.75;
    const q = [[l.x - dx / d * e, l.z - dz / d * e, l.w * a], [x + dx / d * e, z + dz / d * e, half * a]];
    const u = q.map(([X, Z, w]) => [[(X - px * w) / S, (Z - pz * w) / S], [(X + px * w) / S, (Z + pz * w) / S]]);
    const ox = Math.floor(x / S), oz = Math.floor(z / S);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const all = [u[0][0], u[0][1], u[1][0], u[1][1]].map(([X, Z]) => [X - ox + i, Z - oz + j]);
      if (all.every((c) => c[0] < 0) || all.every((c) => c[0] > 1) || all.every((c) => c[1] < 0) || all.every((c) => c[1] > 1)) continue;
      if (this.n >= MAX) return;
      const o = this.n++ * 18;
      [0, 1, 2, 2, 1, 3].forEach((k, m) => { this.p[o + m * 3] = all[k][0]; this.p[o + m * 3 + 1] = all[k][1]; this.a[o + m * 3] = k & 1 ? 1 : -1; this.a[o + m * 3 + 1] = depth; this.a[o + m * 3 + 2] = throwSide; });
    }
  }
  private wipe(ix: number, iz: number) {
    const m = (k: number) => ((k % CELLS) + CELLS) % CELLS, x = m(ix) / CELLS, y = m(iz) / CELLS, s = 1 / CELLS, o = this.wn++ * 18;
    this.w.set([x, y, 0, x + s, y, 0, x + s, y + s, 0, x, y, 0, x + s, y + s, 0, x, y + s, 0], o);
  }
  render(r: THREE.WebGLRenderer, x: number, z: number) {
    const c = this.S / CELLS, nx = Math.floor(x / c), nz = Math.floor(z / c), h = CELLS / 2; this.wn = 0;
    const far = Math.max(Math.abs(nx - this.cx), Math.abs(nz - this.cz)) >= CELLS;
    if (nx !== this.cx || nz !== this.cz) for (let i = nx - h; i < nx + h; i++) for (let j = nz - h; j < nz + h; j++) {
      const had = !far && i >= this.cx - h && i < this.cx + h && j >= this.cz - h && j < this.cz + h;
      if (!had) this.wipe(i, j);
    }
    this.cx = nx; this.cz = nz; this.terrain.uniforms.uTrack.value.set((nx) * c, (nz) * c, this.S);
    if (!this.wn && !this.n) return;
    const auto = r.autoClear; r.autoClear = false; r.setRenderTarget(this.rt);
    if (this.wn) { this.wipes.geometry.setDrawRange(0, this.wn * 6); this.wipes.geometry.attributes.position.needsUpdate = true; r.render(this.wScene, this.cam); }
    if (this.n) { const g = this.stamps.geometry; g.setDrawRange(0, this.n * 6); g.attributes.position.needsUpdate = g.attributes.a.needsUpdate = true; r.render(this.sScene, this.cam); }
    this.n = 0; r.setRenderTarget(null); r.autoClear = auto;
  }
}
