import type { Controls } from '../rider/physics';
import { clamp } from './math';

/** Merges keyboard, gamepad and on-screen controls into one set of board inputs. */
export class Input {
  private keys = new Set<string>(); private stick = { x: 0, y: 0 }; private btn = { jump: false, grab: false };
  onPress: (code: string) => void = () => {}; usedTouch = false; private padPrev = false; private padY = false; private resetTouch: () => void = () => {};
  constructor(pad: HTMLElement, knob: HTMLElement, zone: HTMLElement, jump: HTMLElement, grab: HTMLElement) {
    addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey) return; if (/^(Arrow|Space)/.test(e.code) && !(e.target as HTMLElement).closest?.('button')) e.preventDefault(); if (!e.repeat) { this.keys.add(e.code); this.onPress(e.code); } });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => this.release());
    let id = -1, ox = 0, oy = 0; const R = 58;
    zone.addEventListener('pointerdown', (e) => { if (id >= 0) return; this.usedTouch = true; id = e.pointerId; zone.setPointerCapture(id); ox = e.clientX; oy = e.clientY; pad.style.transform = `translate(${ox}px,${oy}px)`; pad.classList.add('on'); });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; let x = e.clientX - ox, y = e.clientY - oy; const l = Math.hypot(x, y); if (l > R) { ox += x * (1 - R / l); oy += y * (1 - R / l); x *= R / l; y *= R / l; pad.style.transform = `translate(${ox}px,${oy}px)`; } knob.style.transform = `translate(${x}px,${y}px)`; const c = (v: number, d: number) => Math.sign(v) * clamp((Math.abs(v) / R - d) / (1 - d)); this.stick = { x: c(x, .08), y: -c(y, .30) }; });
    const end = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; this.stick = { x: 0, y: 0 }; knob.style.transform = ''; pad.classList.remove('on'); };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
    for (const [el, k] of [[jump, 'jump'], [grab, 'grab']] as const) { el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); this.btn[k] = true; el.classList.add('on'); }); const up = () => { this.btn[k] = false; el.classList.remove('on'); }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('contextmenu', (e) => e.preventDefault()); }
    this.resetTouch = () => { id = -1; knob.style.transform = ''; pad.classList.remove('on'); jump.classList.remove('on'); grab.classList.remove('on'); };
  }
  release() { this.keys.clear(); this.stick = { x: 0, y: 0 }; this.btn = { jump: false, grab: false }; this.resetTouch(); }
  read(): Controls {
    const k = (...c: string[]) => c.some((q) => this.keys.has(q)), c: Controls = { x: +k('KeyD', 'ArrowRight') - +k('KeyA', 'ArrowLeft') + this.stick.x, y: +k('KeyW', 'ArrowUp') - +k('KeyS', 'ArrowDown') + this.stick.y, jump: k('Space') || this.btn.jump, grab: k('KeyE', 'ShiftLeft', 'ShiftRight') || this.btn.grab };
    const p = navigator.getGamepads?.().find((q) => q?.connected && q.mapping === 'standard');
    if (p) { const d = (v = 0) => (Math.abs(v) < .14 ? 0 : v), ax = (i: number) => p.axes[i] ?? 0, bt = (i: number) => p.buttons[i] ?? { pressed: false, value: 0 }; c.x += d(ax(0)); c.y += bt(7).value - bt(6).value - (Math.abs(ax(1)) > .5 ? ax(1) : 0); c.jump ||= bt(0).pressed; c.grab ||= bt(2).pressed || bt(1).pressed; const y = bt(3).pressed; if (y && !this.padY) this.onPress('KeyF'); this.padY = y; const s = bt(9).pressed; if (s && !this.padPrev) this.onPress('Escape'); this.padPrev = s; }
    c.x = clamp(c.x, -1, 1); c.y = clamp(c.y, -1, 1); return c;
  }
}
