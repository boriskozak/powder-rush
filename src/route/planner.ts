import * as THREE from 'three';
import { clamp } from '../core/math';
import type { Drone } from '../camera/drone';
import type { Heightfield } from '../world/heightfield';

type P = { x: number; z: number };
/** Turns a finger, pencil or mouse into a line on the snow. The drone flies ahead as you draw toward the edge of the screen. */
export class Planner {
  strokes: P[][] = []; active = false; drawing = false; private ptr = new Map<number, { x: number; y: number }>(); private pen = -1; private pan = false; private ray = new THREE.Raycaster(); dirty = false; onChange: () => void = () => {};
  constructor(private el: HTMLElement, private drone: Drone, private field: Heightfield) {
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      if (!this.active) return; el.setPointerCapture(e.pointerId); this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.ptr.size >= 2) { if (this.drawing) { this.drawing = false; if ((this.strokes.at(-1)?.length ?? 0) < 6) this.strokes.pop(); this.dirty = true; this.onChange(); } this.pan = true; return; }
      if (e.button === 2 || e.button === 1 || e.shiftKey) { this.pan = true; return; }
      this.pen = e.pointerId; this.drawing = true; this.strokes.push([]); this.sample(); this.onChange();
    });
    el.addEventListener('pointermove', (e) => {
      const p = this.ptr.get(e.pointerId); if (!p || !this.active) return; const dx = e.clientX - p.x, dy = e.clientY - p.y;
      if (this.pan) { const k = this.drone.plan.dist / el.clientHeight * .85, two = [...this.ptr.values()]; if (two.length >= 2) { const o = two.find((q) => q !== p)!, d0 = Math.hypot(p.x - o.x, p.y - o.y), d1 = Math.hypot(e.clientX - o.x, e.clientY - o.y); if (d0 > 20 && d1 > 20) this.zoom(d0 / d1); } const n = 1 / Math.max(1, two.length); this.move(-dx * k * n, -dy * k * 1.35 * n); }
      p.x = e.clientX; p.y = e.clientY;
    });
    const up = (e: PointerEvent) => { this.ptr.delete(e.pointerId); if (e.pointerId === this.pen) { this.pen = -1; if (this.drawing) { this.drawing = false; if (!this.strokes.at(-1)?.length) this.strokes.pop(); this.dirty = true; this.onChange(); } } if (!this.ptr.size) this.pan = false; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { if (!this.active) return; e.preventDefault(); if (e.ctrlKey || Math.abs(e.deltaY) > 60) this.zoom(Math.exp(e.deltaY * .0011)); else this.move(e.deltaX, e.deltaY * 1.2); }, { passive: false });
  }
  zoom(k: number) { const p = this.drone.plan; p.dist = clamp(p.dist * k, 260, 1500); }
  move(x: number, z: number) { const p = this.drone.plan; p.x = clamp(p.x + x, -620, 620); p.z = clamp(p.z + z, 180, 2900); }
  get points() { return this.strokes.flat(); }
  get length() { let l = 0; const p = this.points; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z); return l; }
  private hit(q: { x: number; y: number }) { const r = this.el.getBoundingClientRect(); this.ray.setFromCamera(new THREE.Vector2((q.x - r.left) / r.width * 2 - 1, 1 - (q.y - r.top) / r.height * 2), this.drone.cam); return this.field.raycast(this.ray.ray.origin, this.ray.ray.direction); }
  private sample() {
    const q = this.ptr.get(this.pen); if (!q) return; const h = this.hit(q); if (!h) return; const cur = this.strokes.at(-1)!, last = cur.at(-1) ?? this.strokes.at(-2)?.at(-1);
    const x = clamp(h.x, -900, 900), z = clamp(h.z, 80, 3050); if (!last) { cur.push({ x, z: Math.min(z, 2400) }); this.dirty = true; return; }
    const d = Math.hypot(x - last.x, z - last.z); if (d < 7) return;
    // Snow only runs one way: samples that would climb are skipped, so the line waits for you to come back down.
    const n = Math.ceil(d / 9), y0 = this.field.height(last.x, last.z); let py = y0; for (let i = 1; i <= n; i++) { const y = this.field.height(last.x + (x - last.x) * i / n, last.z + (z - last.z) * i / n); if (y > py + 1.6 || y > y0 + 2) return; py = Math.min(py, y); }
    for (let i = 1; i <= n; i++) cur.push({ x: last.x + (x - last.x) * i / n, z: last.z + (z - last.z) * i / n }); this.dirty = true;
  }
  update(dt: number) {
    if (!this.active || !this.drawing) return; const q = this.ptr.get(this.pen); if (!q) return; const r = this.el.getBoundingClientRect(), ny = (q.y - r.top) / r.height, nx = (q.x - r.left) / r.width * 2 - 1, d = this.drone.plan.dist / 760;
    if (ny > .60) this.move(0, (ny - .60) * 1500 * d * dt); if (Math.abs(nx) > .55) this.move(Math.sign(nx) * (Math.abs(nx) - .55) * 500 * d * dt, 0); this.sample();
  }
  undo() { this.strokes.pop(); this.dirty = true; this.onChange(); } clear() { this.strokes = []; this.dirty = true; this.onChange(); }
}
