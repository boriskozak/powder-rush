// Renders the splash art and the picker portraits from the game itself. node tools/keyart.mjs wide|tall|faces <out>
import { chromium } from 'playwright-core';
const [, , what, out] = process.argv, sizes = { wide: [1800, 1125], tall: [900, 1700], faces: [360, 360] }, [w, h] = sizes[what];
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1.75 }); p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('http://127.0.0.1:5173/?detail=high'); await p.waitForFunction('window.powderReady', null, { timeout: 200000 }); await p.addStyleTag({ content: 'section{display:none!important}' });
await p.evaluate(async () => { const g = powder; g.manualClock = true; for (let i = 0; i < 5; i++) await g.pick(i); g.drone.update = () => {}; g.post.final.uniforms.fade.value = 1; });
const base = { edge: 0, crouch: .25, steer: 0, speed: 16, tuck: 0, brake: 0, air: 0, airTime: 0, grab: 0, spin: 0, flip: 0, impact: 0, bail: 0, cheer: 0, idle: 0, switchStance: false, load: 1 };
await p.evaluate((base) => { window.base = base; window.setCam = (pos, at, fov) => { const c = powder.drone.cam; c.position.set(...pos); c.fov = fov; c.near = .1; c.updateProjectionMatrix(); c.lookAt(...at); c.updateMatrixWorld(); powder.drone.focus.set(...at); powder.drone.shadow = 14; powder.drone.cell = .5; }; }, base);
if (what === 'faces') {
  for (let i = 0; i < 5; i++) { await p.evaluate(async (i) => { const g = powder; await g.pick(i); if (g.rig.cake) g.rig.cake.value = 0; const kid = i < 2; g.phys.reset(0, 104, 0, 0); g.rig.update.bind(g.rig); for (let k = 0; k < 90; k++) { g.animate(1 / 60); g.rig.update(1 / 60, { ...base, idle: 0, speed: 2, crouch: .1 }); }
    g.holder.updateMatrixWorld(true); const H = g.rig.bones.head, V = g.holder.position.constructor, q = H.getWorldQuaternion(g.holder.quaternion.clone()), at = H.getWorldPosition(new V()), f = new V(kid ? .22 : 1, 0, kid ? 1 : .62).normalize().applyQuaternion(q); at.add(new V(kid ? 0 : .02, kid ? .06 : .02, 0)); const d = kid ? 1.35 : i === 3 ? 1.15 : 1.5; setCam([at.x + f.x * d, at.y + .06, at.z + f.z * d], [at.x, at.y, at.z], 30); g.rig.blinkAt = 2; g.rig.update(1 / 600, { ...base, speed: 2, crouch: .1 }); g.draw(); g.draw(); }, i); await p.screenshot({ path: `${out}${i}.png`, timeout: 200000 }); }
} else {
  await p.evaluate((tall) => { const g = powder, V = g.holder.position.constructor, scene = g.world.scene, f = g.world.field, Q = g.holder.quaternion.constructor, E = g.holder.rotation.constructor; g.holder.visible = false; const X = 0, Z = 150, y0 = f.height(X, Z), ids = ['cleo', 'lila', 'george', 'ruby', 'mo'];
    // [right, up, toward camera] in metres, yaw, pitch, roll, pose
    const A = (o) => ({ air: 1, airTime: .8, ...o }), S = tall
      ? { cleo: [.10, 3.62, .2, .55, .20, -.28, A({ grab: 1, crouch: .7 })], lila: [-.60, 2.62, .9, .85, .12, .22, A({ crouch: .5, steer: -.4 })], george: [.58, 1.95, 1.2, 1.0, .20, -.12, A({ grab: 1 })], ruby: [-.50, 1.15, 2.2, 1.05, .10, .10, A({})], mo: [.48, .55, 2.4, 1.15, .18, .12, A({})] }
      : { cleo: [-.15, 2.55, .3, .55, .20, -.28, A({ grab: 1, crouch: .7 })], lila: [-1.75, 1.95, .6, .85, .12, .22, A({ crouch: .5, steer: -.4 })], george: [1.55, 1.85, .8, 1.0, .20, -.12, A({ grab: 1 })], ruby: [-.80, .95, 2.0, 1.05, .10, .10, A({})], mo: [.80, .85, 2.1, 1.15, .18, .12, A({})] };
    const look = new V(-1, 0, .42).normalize(), right = new V(look.z, 0, -look.x), D = tall ? 8.6 : 6.9, cam = [X + look.x * D, y0 + 1.7, Z + look.z * D], cy = Math.max(cam[1], f.height(cam[0], cam[2]) + .5); cam[1] = cy; const mid = new V(X, y0 + (tall ? 3.55 : 3.0), Z);
    for (const id of ids) { const [r, u, t, yaw, pitch, roll, ps] = S[id], rig = g.rigs.get(id), G = new g.holder.constructor(); scene.add(G); G.add(rig.root); rig.root.position.set(0, -rig.pivot, 0); G.position.copy(new V(X, y0 + .9 + u, Z).addScaledVector(right, r).addScaledVector(look, t)); const face = Math.atan2(look.x, look.z) + (-Math.PI / 2 + yaw); G.quaternion.setFromEuler(new E(0, face, 0)).multiply(new Q().setFromEuler(new E(roll, 0, pitch))); G.updateMatrixWorld(true); rig.blinkAt = 2; for (let k = 0; k < 80; k++) { rig.blinkAt = 2; rig.update(1 / 60, { ...base, ...ps }); }
      const h = right.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(look, Math.sin(yaw)), R = Math.random;
      for (let k = 0; k < 46; k++) { const a = R(), p = G.position.clone().addScaledVector(h, -(.75 + a * 1.9)); g.spray.emit(p.x + (R() - .5) * .5 * (a + .2), p.y - rig.pivot - a * .55 + (R() - .5) * .3, p.z + (R() - .5) * .5 * (a + .2), (R() - .5) * 1.4, R() * .8, (R() - .5) * 1.4, .7 + R() * .6, k % 4 ? 0 : 1); } }
    g.spray.update(.32); setCam(cam, [mid.x, mid.y, mid.z], tall ? 47 : 40); g.post.final.uniforms.blur.value = 0; for (let i = 0; i < 6; i++) g.draw(); }, what === 'tall');
  await p.screenshot({ path: `${out}.png`, timeout: 240000 });
}
await b.close();
