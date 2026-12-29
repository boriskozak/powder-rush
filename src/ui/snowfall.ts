/** Soft flakes drifting across the splash art. Returns a stop function. */
export function snowfall(c: HTMLCanvasElement) {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return () => {};
  const g = c.getContext('2d')!; let run = true, last = 0; const f = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random() ** 2, p: Math.random() * 6 }));
  const tick = (t: number) => {
    if (!run) return; requestAnimationFrame(tick); const dt = Math.min(.05, (t - last) / 1000); last = t; const w = innerWidth, h = innerHeight; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } g.clearRect(0, 0, w, h); g.fillStyle = '#fff';
    for (const s of f) { s.x -= dt * (.05 + s.z * .16); s.y += dt * (.05 + s.z * .13); if (s.x < -.05 || s.y > 1.05) { if (Math.random() < .5) { s.x = 1.05; s.y = Math.random(); } else { s.x = Math.random() * 1.2; s.y = -.05; } } g.globalAlpha = .35 + (1 - s.z) * .5; g.beginPath(); g.arc((s.x + Math.sin(t / 900 + s.p) * .008) * w, s.y * h, 1 + s.z * 5, 0, 7); g.fill(); }
  }; requestAnimationFrame(tick); return () => { run = false; };
}
