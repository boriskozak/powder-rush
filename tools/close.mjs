// Studio shots of the rider. node tools/close.mjs <out> <list name=pose-json;...>
import { chromium } from 'playwright-core';
const [, , out, list, rider = '0'] = process.argv; const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 560, height: 600 } }); p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.log(m.text().slice(0, 500)); });
await p.goto('http://127.0.0.1:5173/?detail=high'); await p.waitForFunction('window.powderReady', null, { timeout: 90000 });
await p.addStyleTag({ content: 'section{display:none!important}' });
await p.evaluate((r) => { const g = powder; g.manualClock = true; window.P = g.pick(r).then(() => g.frame(.016, false)); return window.P; }, +rider);
for (const it of list.split(';')) { const [n, js] = it.split('='); await p.evaluate((o) => { const g = powder, q = g.phys; g.drone.update = function () {};
  q.reset(0, 104, 0, 0); const base = g.pose; const up = g.rig.update.bind(g.rig); const { az = 40, d = 3.3, h = 1.0, ty = .9, lean = 0, ...ps } = o; q.edge = lean; q.vel.set(0, 0, lean ? 20 : 0);
  if (!g.rig._u) g.rig._u = g.rig.update; g.rig.update = (dt, P) => g.rig._u(dt, Object.assign({}, P, ps)); for (let i = 0; i < 70; i++) { g.phys.edge = lean; g.animate(1 / 60); }
  const c = g.drone.cam, hz = g.rig.bones.head?.matrixWorld.elements, a = (o.face !== undefined ? Math.atan2(hz[8], hz[10]) + o.face * Math.PI / 180 : az * Math.PI / 180), P = g.holder.position.clone(); c.position.set(P.x + Math.sin(a) * d, P.y + h, P.z + Math.cos(a) * d); if (o.tx) { const H = g.rig.bones.head.getWorldPosition(P.clone()); P.copy(H); P.y -= ty; c.position.set(H.x + Math.sin(a) * d, H.y + .12, H.z + Math.cos(a) * d); } c.fov = o.fov ?? 34; c.updateProjectionMatrix(); c.lookAt(P.x, P.y + ty, P.z); c.updateMatrixWorld(); g.drone.focus.copy(P); g.drone.shadow = 8; g.drone.cell = .5; g.post.final.uniforms.fade.value = 1; g.draw(); g.draw(); }, JSON.parse(js)); await p.screenshot({ path: `${out}${n}.png` }); }
await b.close();
