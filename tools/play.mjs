// Drives the real game: title, route, ride on autopilot, results. node tools/play.mjs <out> <detail> <WxH> <shots: comma list of ride seconds> [touch]
import { chromium } from 'playwright-core';
const [, , out, detail = 'high', size = '960x600', times = '4,9', touch] = process.argv, [w, h] = size.split('x').map(Number), base = process.env.URL ?? 'http://127.0.0.1:5173/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: !!touch, isMobile: !!touch }), p = await c.newPage(), seen = new Set();
p.on('console', (m) => { const t = m.text().slice(0, 700); if (['error', 'warning'].includes(m.type()) && !/GPU stall|404/.test(t) && !seen.has(t)) { seen.add(t); console.log(m.type(), t); } }); p.on('pageerror', (e) => console.log('PAGEERR', e.stack.slice(0, 600)));
await p.goto(`${base}?detail=${detail}`); await p.waitForFunction('window.powderReady', null, { timeout: 90000 });
await p.evaluate(() => { powder.manualClock = true; window.run = (s, dt = 1 / 60) => { for (let t = 0; t < s; t += dt) powder.frame(dt, false); }; });
const shot = async (n) => { await p.evaluate(() => { powder.post.final.uniforms.fade.value = 1; for (let i = 0; i < 2; i++) powder.frame(1 / 60, i > 0); }); await p.screenshot({ path: `${out}${n}.png` }); };
if (!process.env.SKIP) { await p.evaluate(() => run(1.5)); await shot('title'); }
await p.evaluate((s) => { powder.toPlan(true); if (s) { const R = Math.random; Date.now = () => s; } document.getElementById('bAuto').click(); run(3); }, +(process.env.SEED ?? 7));
if (!process.env.SKIP) await shot('plan');
await p.evaluate(() => { powder.auto = true; powder.commit(); }); let t = 0;
for (const s of times.split(',').map(Number)) { await p.evaluate((d) => run(d), s - t); t = s; await shot('r' + s); const i = await p.evaluate(() => { const g = powder, q = g.phys; return { s: Math.round(g.s), v: +(q.speed * 3.6).toFixed(), edge: +q.edge.toFixed(2), air: !q.grounded, pts: Math.round(g.score.points), hoops: g.score.hoops, next: g.next, bails: g.score.bails, screen: g.screen, tri: g.renderer.info.render.triangles, calls: g.renderer.info.render.calls }; }); console.log(s, JSON.stringify(i)); }
if (process.env.CARVE) { for (const [n, x, y, s] of [['ca', 1, 0, .75], ['cb', -1, 0, .9], ['cc', 0, -1, .5]]) { await p.evaluate(([x, y, s]) => { powder.pilot = () => ({ x, y, jump: false, grab: false }); run(s); }, [x, y, s]); await shot(n); } }
if (process.env.END) { await p.evaluate(() => { let n = 0; while (powder.screen === 'ride' && n++ < 16000) powder.frame(1 / 60, false); run(3.4); document.querySelector('#done .card').style.animation = 'none'; }); await shot('end'); console.log(await p.evaluate(() => document.querySelector('#done').innerText.replace(/\n+/g, ' '))); }
await b.close();
