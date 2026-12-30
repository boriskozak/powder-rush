// Makes Cleo and Lila's faces with VRM Avatar Maker (MIT code, CC0 MakeHuman assets) from the written settings below. No photos.
// Serve a clone of github.com/ffunch/vrm-avatar-maker on port 5288, then: node tools/bake/avatars.mjs <out dir>
import { chromium } from 'playwright-core'; import fs from 'fs';
const out = process.argv[2], base = { body: { gender: 0, muscle: .45, weight: .62, race: { african: 0, asian: 0, caucasian: 1 } }, top: 'toigo_fisherman_sweater', bottom: 'toigo_wool_pants', shoes: 'shoes02' };
const KIDS = {
  cleo: { ...base, name: 'Cleo', body: { ...base.body, age: .1875 }, skin: { tone: .06, color: null }, eyes: 'brown', face: { eyeSize: .55, noseSize: -.5, noseLength: -.35, noseTip: .3, chinWidth: .2, headWidth: .2, lips: .1 }, hair: { style: 'long01', color: '#8a5a34' }, eyebrows: 'eyebrow009' },
  lila: { ...base, name: 'Lila', body: { ...base.body, age: .1875, race: { african: .1, asian: .15, caucasian: .75 } }, skin: { tone: .16, color: null }, eyes: 'brown', face: { eyeSize: .6, noseSize: -.45, noseLength: -.45, noseTip: .35, noseWidth: -.1, chinWidth: .35, chinProminent: -.2, headWidth: .35, lips: .2 }, hair: { style: 'long01', color: '#3a2216' }, eyebrows: 'eyebrow009' },
};
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1100, height: 900 } });
p.on('pageerror', (e) => console.log('ERR', e.message)); await p.goto('http://127.0.0.1:5288/web/editor/'); await p.waitForFunction('window.avatarEditor', null, { timeout: 120000 });
for (const [id, r] of Object.entries(KIDS)) {
  const glb = await p.evaluate(async (r) => { const e = avatarEditor; await e.applyRecipe(r); const v = new Uint8Array(await e.exportVRM()); let s = ''; for (let i = 0; i < v.length; i += 32768) s += String.fromCharCode(...v.subarray(i, i + 32768)); return btoa(s); }, r);
  fs.writeFileSync(`${out}/${id}.glb`, Buffer.from(glb, 'base64')); await p.waitForTimeout(2500);
  for (const [n, y, z, x, f] of [['face', 0, .62, .16, 1], ['side', 0, .45, .55, 1], ['body', -.55, 2.8, .7, 1]]) { const d = await p.evaluate(([y, z, x]) => { const e = avatarEditor; let h = -1; e.avatar.updateMatrixWorld(true); const t = e.controls.target; e.avatar.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); const m = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld).max.y; if (m > h) h = m; } }); t.set(0, h - .13 + y, .03); e.camera.position.set(x, h - .11 + y, z); e.controls.update(); e.renderer.render(e.scene, e.camera); return [h, e.renderer.domElement.toDataURL()]; }, [y, z, x]); if (n === 'face') console.log(id, 'tall', d[0].toFixed(2), glb.length); fs.writeFileSync(`${out}/${id}_${n}.png`, Buffer.from(d[1].split(',')[1], 'base64')); }
}
await b.close();
