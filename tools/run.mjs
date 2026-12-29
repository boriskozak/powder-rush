// Fast full-run simulation without drawing. node tools/run.mjs <seed...>
import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 320, height: 200 } }); p.on('pageerror', (e) => console.log('ERR', e.stack.slice(0, 500)));
await p.goto('http://127.0.0.1:5173/?detail=low'); await p.waitForFunction('window.powderReady', null, { timeout: 90000 });
for (const seed of process.argv.slice(2).map(Number)) console.log(seed, await p.evaluate((seed) => { const g = powder; g.manualClock = true; const N = Date.now; Date.now = () => seed; g.toPlan(true); document.getElementById('bAuto').click(); Date.now = N; g.auto = true; g.trickX = seed % 2; g.commit(); const log = [], t0 = performance.now(); const add = g.toast.bind(g); g.score.toast = (t) => log.push(Math.round(g.s) + ':' + t.text); let T = 0, vs = 0, n = 0, offMax = 0;
  while (g.screen === 'ride' && T < 260) { g.frame(1 / 60, false); T += 1 / 60; vs += g.phys.speed; n++; offMax = Math.max(offMax, g.route.nearest(g.phys.pos.x, g.phys.pos.z, g.s).d); }
  return JSON.stringify({ T: Math.round(T), len: g.route.length, kick: g.route.kickers.map((k) => Math.round(k.z)), air: g.route.hoops.filter((h) => h.air).length, hoops: g.score.hoops + '/' + g.route.hoops.length, avg: Math.round(vs / n * 3.6), top: Math.round(g.score.top * 3.6), offMax: Math.round(offMax), line: g.score.line.toFixed(2), pts: Math.round(g.score.points), grade: document.getElementById('grade').textContent, bails: g.score.bails, screen: g.screen, ms: Math.round(performance.now() - t0), log: log.join(' | ') }); }, seed));
await b.close();
