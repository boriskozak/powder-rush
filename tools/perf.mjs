// Where a frame goes. node tools/perf.mjs <detail>. Software rendering, so read the shares and triangle counts, not the milliseconds.
import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const c = await b.newContext({ viewport: { width: 640, height: 440 } }), p = await c.newPage(); p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto(`http://127.0.0.1:5173/?detail=${process.argv[2] ?? 'medium'}`); await p.waitForFunction('window.powderReady', null, { timeout: 90000 });
console.log(await p.evaluate(() => {
  const g = powder; g.manualClock = true; const N = Date.now; Date.now = () => 7; g.toPlan(true); document.getElementById('bAuto').click(); Date.now = N; g.auto = true; g.commit(); for (let i = 0; i < 60 * 22; i++) g.frame(1 / 60, false);
  const t0 = performance.now(); for (let i = 0; i < 300; i++) g.frame(1 / 60, false); const js = (performance.now() - t0) / 300, gl = g.renderer.getContext(), px = new Uint8Array(4), w = g.world, f = w.forest;
  const time = () => { let best = 1e9; for (let i = 0; i < 2; i++) { const t = performance.now(); g.draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); best = Math.min(best, performance.now() - t); } return best; };
  g.draw(); const all = time(), tri = g.renderer.info.render.triangles, out = { js: +js.toFixed(2), all: Math.round(all), tri, calls: g.renderer.info.render.calls, size: [g.post.hdr.width, g.post.hdr.height] };
  const off = (n, set) => { set(false); const t = time(), k = g.renderer.info.render.triangles; set(true); out[n] = `${Math.round((all - t) / all * 100)}% ${Math.round((tri - k) / 1000)}k`; };
  off('terrain', (v) => { w.terrain.group.visible = v; }); off('nearTrees', (v) => f.near.concat(f.mid ?? []).forEach((m) => { m.visible = v; })); off('farTrees', (v) => { f.far.visible = v; }); off('rocks', (v) => f.rocks.forEach((m) => { m.near.visible = m.far.visible = v; }));
  off('hoops', (v) => { g.hoops.group.visible = v; }); off('rider', (v) => { g.holder.visible = v; }); off('sky', (v) => { w.sky.dome.visible = v; w.sky.clouds.visible = v; }); off('spray', (v) => { g.spray.mesh.visible = v; g.flakes.points.visible = v; }); off('shadows', (v) => { g.renderer.shadowMap.autoUpdate = v; }); off('ribbon', (v) => { g.ribbon.mesh.visible = v; });
  return JSON.stringify(out, null, 1); }));
await b.close();
