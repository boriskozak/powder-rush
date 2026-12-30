// README pictures: rides each rider on autopilot and keeps stills of the good moments.
// node tools/shots.mjs <out dir> <WxH> <rider index:seed:light> ...      DETAIL picks the tier, CLIP=1 also saves the Supermove frame by frame.
import { chromium } from 'playwright-core';
const [, , out, size, ...jobs] = process.argv, [w, h] = size.split('x').map(Number);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const job of jobs) {
  const [who, seed, mood] = job.split(':').map(Number), p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', (e) => console.log('ERR', e.stack.slice(0, 500)));
  await p.goto(`http://127.0.0.1:5173/?detail=${process.env.DETAIL ?? 'ultra'}`); await p.waitForFunction('window.powderReady', null, { timeout: 180000 });
  await p.evaluate(async ([who, seed, mood]) => {
    const g = powder; g.manualClock = true; while (g.rigs.size < 7) await new Promise((r) => setTimeout(r, 200)); await g.pick(who); g.mood = mood; g.ownMood();
    window.run = (s) => { for (let t = 0; t < s; t += 1 / 60) g.frame(1 / 60, false); }; g.toTitle(true); g.toPlan(true); const N = Date.now; Date.now = () => seed; bAuto.click(); Date.now = N; run(3);
  }, [who, seed, mood]);
  const snap = async (n) => { await p.evaluate(() => { const g = powder; g.post.final.uniforms.fade.value = 1; tips.classList.add('gone'); keys.classList.add('gone'); for (let i = 0; i < 2; i++) g.frame(1 / 240); }); await p.screenshot({ path: `${out}/${who}_${n}.png`, timeout: 120000 }); };
  await snap('plan'); await p.evaluate(() => { powder.auto = true; powder.commit(); run(6); });
  for (let k = 0; k < 4; k++) { await p.evaluate(() => run(1.7)); await snap('ride' + k); }
  // a Supermove off the next jump
  const up = await p.evaluate(() => { const g = powder; for (let i = 0; i < 6000 && g.screen === 'ride'; i++) { g.frame(1 / 60, false); if (!g.phys.grounded && g.phys.vel.y > 2.5) { g.supermove(); return !!g.phys.super; } } return false; }); console.log(job, 'super', up);
  if (process.env.CLIP) for (let i = 0; i < 64; i++) { await p.evaluate(() => { powder.post.final.uniforms.fade.value = 1; powder.frame(1 / 30, false); powder.frame(1 / 30); }); await p.screenshot({ path: `${out}/clip${who}_${String(i).padStart(3, '0')}.png`, timeout: 120000 }); }
  else for (let k = 0; k < 6; k++) { await p.evaluate(() => run(.28)); await snap('super' + k); }
  await p.close();
}
await b.close();
