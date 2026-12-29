import * as THREE from 'three';
import { decodePng16 } from '../core/png16';
import { smooth } from '../core/math';

export const PLAY = { x0: -1200, z0: 0, nx: 960, nz: 1280, cell: 2.5, lo: -900, hi: 1200 };
export const VISTA = { x0: -8000, z0: -6400, n: 512, cell: 31.25, lo: -2200, hi: 2600 };

/** Cubic B-spline over a height grid. The GLSL twin lives in terrain.ts, so the board rides exactly what is drawn. */
class Grid {
  constructor(readonly data: Float32Array, readonly nx: number, readonly nz: number, readonly x0: number, readonly z0: number, readonly cell: number) {}
  /** Writes [height, dh/dx, dh/dz]. */
  sample(x: number, z: number, out: Float64Array) {
    const fx = (x - this.x0) / this.cell, fz = (z - this.z0) / this.cell;
    const xi = Math.floor(fx), zi = Math.floor(fz), t = fx - xi, s = fz - zi;
    const wx = [(1 - t) ** 3 / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6, t * t * t / 6];
    const wz = [(1 - s) ** 3 / 6, (3 * s * s * s - 6 * s * s + 4) / 6, (-3 * s * s * s + 3 * s * s + 3 * s + 1) / 6, s * s * s / 6];
    const dx = [-(1 - t) * (1 - t) / 2, (3 * t * t - 4 * t) / 2, (-3 * t * t + 2 * t + 1) / 2, t * t / 2];
    const dz = [-(1 - s) * (1 - s) / 2, (3 * s * s - 4 * s) / 2, (-3 * s * s + 2 * s + 1) / 2, s * s / 2];
    let h = 0, gx = 0, gz = 0;
    for (let j = 0; j < 4; j++) {
      const zz = Math.min(this.nz - 1, Math.max(0, zi + j - 1)) * this.nx;
      let r = 0, d = 0;
      for (let i = 0; i < 4; i++) {
        const v = this.data[zz + Math.min(this.nx - 1, Math.max(0, xi + i - 1))];
        r += v * wx[i]; d += v * dx[i];
      }
      h += r * wz[j]; gx += d * wz[j]; gz += r * dz[j];
    }
    out[0] = h; out[1] = gx / this.cell; out[2] = gz / this.cell;
  }
}

export interface Kicker { x: number; z: number; dirX: number; dirZ: number; length: number; width: number; height: number }

export class Heightfield {
  readonly play: Grid; readonly vista: Grid;
  readonly playTex: THREE.DataTexture; readonly vistaTex: THREE.DataTexture;
  private pristine: Float32Array;
  private a = new Float64Array(3); private b = new Float64Array(3);

  constructor(playPng: ArrayBuffer, vistaPng: ArrayBuffer) {
    const dec = (buf: ArrayBuffer, lo: number, hi: number) => {
      const p = decodePng16(buf), f = new Float32Array(p.data.length);
      for (let i = 0; i < f.length; i++) f[i] = lo + p.data[i] / 65535 * (hi - lo);
      return f;
    };
    this.play = new Grid(dec(playPng, PLAY.lo, PLAY.hi), PLAY.nx, PLAY.nz, PLAY.x0, PLAY.z0, PLAY.cell);
    this.vista = new Grid(dec(vistaPng, VISTA.lo, VISTA.hi), VISTA.n, VISTA.n, VISTA.x0, VISTA.z0, VISTA.cell);
    this.pristine = this.play.data.slice();
    const tex = (g: Grid) => {
      const t = new THREE.DataTexture(g.data, g.nx, g.nz, THREE.RedFormat, THREE.FloatType);
      t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
    };
    this.playTex = tex(this.play); this.vistaTex = tex(this.vista);
  }

  private eval(x: number, z: number) {
    const a = this.a, b = this.b;
    const rim = Math.min(1200 - Math.abs(x), z, 3200 - z), e = smooth(12, 60, rim);
    if (e > 0) this.play.sample(x, z, a);
    if (e < 1) { this.vista.sample(x, z, b); for (let i = 0; i < 3; i++) a[i] = e > 0 ? a[i] * e + b[i] * (1 - e) : b[i]; }
    return a;
  }
  /** Snow surface height at any world coordinate. */
  height(x: number, z: number) { return this.eval(x, z)[0]; }
  normal(x: number, z: number, out: THREE.Vector3) { const e = this.eval(x, z); return out.set(-e[1], 1, -e[2]).normalize(); }
  /** Returns the height and fills the normal in a single lookup. */
  surface(x: number, z: number, n: THREE.Vector3) { const e = this.eval(x, z), h = e[0]; n.set(-e[1], 1, -e[2]).normalize(); return h; }

  /** Marches a ray to the snow. */
  raycast(o: THREE.Vector3, d: THREE.Vector3, max = 9000): THREE.Vector3 | null {
    let t = 0, pt = 0;
    for (let i = 0; i < 400 && t < max; i++) {
      const gap = o.y + d.y * t - this.height(o.x + d.x * t, o.z + d.z * t);
      if (gap < 0) {
        let lo = pt, hi = t;
        for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (o.y + d.y * m > this.height(o.x + d.x * m, o.z + d.z * m)) lo = m; else hi = m; }
        return new THREE.Vector3(o.x + d.x * hi, this.height(o.x + d.x * hi, o.z + d.z * hi), o.z + d.z * hi);
      }
      pt = t; t += Math.max(1.5, gap * .45);
    }
    return null;
  }

  /** Shapes booters into the snow; passing [] restores the untouched mountain. */
  setKickers(list: Kicker[]) {
    const d = this.play.data; d.set(this.pristine);
    for (const k of list) {
      const R = k.length + k.width + 6, c = PLAY.cell;
      const i0 = Math.max(2, Math.floor((k.x - R - PLAY.x0) / c)), i1 = Math.min(PLAY.nx - 3, Math.ceil((k.x + R - PLAY.x0) / c));
      const j0 = Math.max(2, Math.floor((k.z - R) / c)), j1 = Math.min(PLAY.nz - 3, Math.ceil((k.z + R) / c));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = PLAY.x0 + i * c - k.x, z = j * c - k.z;
        const along = x * k.dirX + z * k.dirZ, across = Math.abs(-x * k.dirZ + z * k.dirX);
        const up = Math.min(1, Math.max(0, (along + k.length) / k.length));
        const prof = along <= 0 ? up * up : 1 - smooth(0, 3.2, along);
        d[j * PLAY.nx + i] += k.height * prof * (1 - smooth(k.width * .5, k.width * .5 + 5, across));
      }
    }
    this.playTex.needsUpdate = true;
  }
}
