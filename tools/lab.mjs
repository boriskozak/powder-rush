// node tools/lab.mjs <out prefix> '<json list of [name,[x,y,z,tx,ty,tz],fov,mood]>'
import { chromium } from 'playwright-core';
const [, , out, list, q = 'high', size = '960x540'] = process.argv, [w, h] = size.split('x').map(Number);
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: w, height: h } });
const seen = new Set(); p.on('console', (m) => { const t = m.text().slice(0, 900); if (['error', 'warning'].includes(m.type()) && !/GPU stall/.test(t) && !seen.has(t)) { seen.add(t); console.log(m.type(), t); } }); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
const t0 = Date.now(); await p.goto(`http://127.0.0.1:5173/lab.html?q=${q}`); await p.waitForFunction('window.ready', null, { timeout: 90000 }); console.log('load', Date.now() - t0);
for (const [n, v, f, m] of JSON.parse(list)) { const t = Date.now(); const tri = await p.evaluate(([v, f, m]) => window.shot(v, f, m), [v, f, m]); await p.screenshot({ path: `${out}${n}.png` }); console.log(n, tri, Date.now() - t, 'ms'); }
await b.close();
