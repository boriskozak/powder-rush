import * as THREE from 'three';
import { clamp, damp, smooth } from '../core/math';
import { detectTier, isTouch, quality, type Quality, type Tier } from '../core/quality';
import { Input } from '../core/input';
import { Sound } from '../core/audio';
import { MOODS, U } from '../render/atmosphere';
import { Post } from '../render/post';
import { World } from '../world/world';
import { Tracks } from '../fx/tracks';
import { Flakes, Spray } from '../fx/spray';
import { inventRoute, relax, Route } from '../route/route';
import { HoopSet, RouteRibbon } from '../route/visuals';
import { Planner } from '../route/planner';
import { restPose, type Pose, type Rig } from '../rider/rig';
import { loadRig } from '../rider/load';
import { CREW } from '../rider/crew';
import { Governor, Pacer } from '../core/pace';
import { RiderPhysics } from '../rider/physics';
import { Drone } from '../camera/drone';
import { Score, type Toast } from './score';
import { Duo } from './duo';
import type { Rival } from './rival';
import { snowfall } from '../ui/snowfall';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type Screen = 'load' | 'title' | 'duo' | 'plan' | 'ride' | 'pause' | 'done';
const store = { get: (k: string) => { try { return localStorage.getItem('powder-rush:' + k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem('powder-rush:' + k, v); } catch { /* storage unavailable */ } } };

export class Game {
  readonly renderer: THREE.WebGLRenderer; q!: Quality; world!: World; post!: Post; drone!: Drone; phys!: RiderPhysics; rig!: Rig; readonly rigs = new Map<string, Rig>(); charges = 3; private pacer = new Pacer(); private gov = new Governor(+(store.get('pace') ?? 0)); tracks!: Tracks; spray!: Spray; flakes!: Flakes; planner!: Planner; input!: Input; sound = new Sound();
  private ribbon = new RouteRibbon(); private hoops = new HoopSet(); route: Route | null = null; score!: Score; screen: Screen = 'load';
  readonly holder = new THREE.Group(); readonly pivot = new THREE.Group(); readonly pose: Pose = restPose(); private s = 0; private next = 0; private wait = 0; private beat = 0; private finish = 0; private frameT = 0; private slow = 0; private prev = new THREE.Vector3(); private boardYaw = 0; private offTime = 0; private emitAcc = 0;
  look = 0; mood = 0; auto = false; duo!: Duo; private rivalAcc = 0;
  get along() { return this.s; } get dropped() { return (this.screen === 'ride' || this.screen === 'pause') && this.wait <= 0; }

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; this.renderer.info.autoReset = false;
  }
  async boot(force?: Tier) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext, saved = store.get('detail') as Tier | null; this.q = quality(force ?? saved ?? detectTier(gl));
    const bar = document.querySelector<HTMLElement>('.bar i')!, msg = $('loadmsg'), step = (f: number, w: string) => { bar.style.width = `${f * 100}%`; msg.textContent = w; };
    this.look = Math.max(0, CREW.findIndex((c) => c.id === store.get('rider'))); await document.fonts.load('60px Shrikhand').catch(() => {}); const rigP = loadRig(CREW[this.look], this.q);
    this.world = await World.load(this.renderer, this.q, step); const w = this.world; this.rig = await rigP; this.rigs.set(CREW[this.look].id, this.rig);
    this.post = new Post(this.renderer, this.q); this.drone = new Drone(w.field); this.phys = new RiderPhysics(w.field, w.forest); this.tracks = new Tracks(w.terrain, this.q.trackSize); this.spray = new Spray(this.q.spray); this.flakes = new Flakes(this.q.detail ? 2600 : 900);
    this.holder.add(this.pivot); w.scene.add(this.holder, this.ribbon.mesh, this.hoops.group, this.spray.mesh, this.flakes.points); this.ribbon.mesh.visible = false;
    this.planner = new Planner(this.renderer.domElement, this.drone, w.field); this.planner.onChange = () => this.planChanged();
    this.mood = Math.round(clamp(+(store.get('light') ?? 0) || 0, 0, MOODS.length - 1)); this.mount(this.rig); if (this.mood) w.setMood(MOODS[this.mood]);
    this.duo = new Duo(this); this.wire(); this.resize(); addEventListener('resize', () => this.resize()); step(.94, 'Waxing seven boards'); await this.warm(); step(1, 'Ready'); this.gate();
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); $('loadmsg').textContent = 'The graphics chip reset. Reload the page to ride again.'; this.show('load'); this.lost = true; });
    let last = performance.now(); const loop = (now: number) => { if (this.lost) return; requestAnimationFrame(loop); if (this.manualClock) return; const raw = (now - last) / 1000; last = now; this.duo.tick(raw); this.adapt((now - this.lastRaw) / 1000); this.lastRaw = now; this.frame(this.pacer.step(raw)); }; requestAnimationFrame(loop);
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.screen === 'ride' && !this.duo.racing) this.pause(); });
  }
  private lost = false; manualClock = false;

  /** Draws one frame of everything behind the splash, so nothing stutters the first time it appears. */
  private async warm() {
    const gap = () => new Promise((r) => setTimeout(r)); this.phys.reset(0, 104, 0, 0); this.planner.strokes = [inventRoute(this.world.field, this.world.forest, 7)]; this.planner.dirty = true; this.commit(); this.show('load'); await gap();
    this.burst(40); for (const s of ['chase', 'plan', 'title'] as const) { this.drone.go(s, .001); this.drone.update(.02, this.phys, this.route, 0); this.draw(); await gap(); }
    this.spray.update(30); this.planner.clear(); this.toTitle(true); this.show('load'); this.post.final.uniforms.fade.value = 0;
  }
  /** The first tap also unlocks sound, which browsers only allow after a touch. */
  private gate() { const l = $('load'); l.classList.add('ready'); const stop = snowfall($<HTMLCanvasElement>('fall')); l.onclick = () => { l.onclick = null; this.sound.start(); this.sound.super(); this.sound.hello(CREW[this.look].voice); l.classList.add('out'); this.toTitle(true); setTimeout(() => { stop(); l.classList.remove('out', 'ready'); }, 700); }; void this.fetchCrew(); }
  private async fetchCrew() { for (const c of CREW) if (!this.rigs.has(c.id)) { try { const r = await loadRig(c, this.q); if (!this.rigs.has(c.id)) this.rigs.set(c.id, r); } catch (e) { console.warn(c.id, e); } await new Promise((r) => setTimeout(r, 120)); } }

  private wire() {
    if (isTouch()) document.body.classList.add('touch'); addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') document.body.classList.add('touch'); this.sound.start(); }, true);
    this.input = new Input($('pad'), $('knob'), $('zone'), $('bJump'), $('bGrab')); this.input.onPress = (k) => { this.sound.start(); if (/^(Key[WASDE]|Arrow)/.test(k) && this.screen === 'ride') document.body.classList.remove('touch'); if (k === 'Escape' || k === 'KeyP') { if (this.screen === 'ride') this.pause(); else if (this.screen === 'pause') this.resume(); } else if (k === 'KeyR' && this.route && !this.duo.on && ['ride', 'pause', 'done'].includes(this.screen)) this.start(); else if (k === 'KeyF') this.supermove(); else if (k === 'KeyC') this.drone.view ^= 1; else if (k === 'KeyM') this.toggleSound(); };
    const on = (id: string, f: () => void) => $(id).addEventListener('click', () => { this.sound.tap(); f(); });
    const picks = (id: string, list: string[], cur: () => number, set: (i: number) => void) => { const box = $(id); list.forEach((n, i) => { const b = document.createElement('button'); b.textContent = n; b.setAttribute('aria-pressed', String(i === cur())); b.onclick = () => { this.sound.tap(); set(i); [...box.children].forEach((c, k) => c.setAttribute('aria-pressed', String(k === i))); }; box.append(b); }); };
    const box = $('riders'); CREW.forEach((c, i) => { const b = document.createElement('button'), im = new Image(), n = document.createElement('span'); im.src = `./art/${c.id}.webp`; im.alt = ''; im.draggable = false; n.textContent = c.name; b.append(im, n); b.onclick = () => { this.sound.tap(); void this.pick(i); }; box.append(b); }); this.card();
    for (const id of ['bTune', 'bMusic']) on(id, () => { this.sound.tune(!this.sound.musicOn); store.set('music', this.sound.musicOn ? '1' : '0'); this.tuneLabel(); }); this.sound.musicOn = store.get('music') !== '0'; this.tuneLabel(); addEventListener('click', () => this.sound.start(), true); // iPhones unlock sound on the lift, not the press
    $('bSuper').addEventListener('pointerdown', (e) => { e.preventDefault(); this.supermove(); });
    picks('moods', MOODS.map((m) => m.label), () => this.mood, (i) => { this.mood = i; store.set('light', String(i)); this.world.setMood(MOODS[i]); });
    on('bDraw', () => this.toPlan(true)); on('bQuick', () => this.surprise()); on('bBack', () => this.duo.on ? this.duo.lobby() : this.toTitle()); on('bUndo', () => this.planner.undo()); on('bClear', () => this.planner.clear()); on('bAuto', () => this.complete()); on('bRide', () => this.duo.on ? this.duo.propose() : this.commit());
    on('bPause', () => this.pause()); on('bResume', () => this.resume()); on('bRetry', () => this.start()); on('bAgain', () => this.duo.on ? this.duo.again() : this.start()); on('bNew', () => this.toPlan(true)); on('bNew2', () => this.duo.on ? this.duo.lobby() : this.toPlan(true)); on('bSound', () => this.toggleSound());
    const names: Tier[] = ['low', 'medium', 'high', 'ultra'], label = () => ($('bQual').textContent = `Detail: ${this.q.tier}`); label(); on('bQual', () => { store.set('detail', names[(names.indexOf(this.q.tier) + 1) % 4]); $('bQual').textContent = `Detail: ${store.get('detail')}. Tap here to reload`; $('bQual').onclick = () => location.reload(); });
  }
  private tuneLabel() { const m = this.sound.musicOn; $('bMusic').textContent = `Music: ${m ? 'on' : 'off'}`; $('bTune').setAttribute('aria-pressed', String(m)); }
  private card() { const c = CREW[this.look], w = $('who'), b = document.createElement('b'); b.textContent = c.move.name; w.replaceChildren(`${c.line}. Supermove: `, b); [...$('riders').children].forEach((e, k) => e.setAttribute('aria-pressed', String(k === this.look))); }
  private toggleSound() { this.sound.mute(!this.sound.muted); $('bSound').textContent = `Sound: ${this.sound.muted ? 'off' : 'on'}`; }
  private show(s: Screen) { this.screen = s; if (s !== 'load') this.sound.music?.set(s === 'duo' ? 'title' : s); document.body.dataset.screen = s; }
  private resize() { const w = innerWidth, h = innerHeight, r = Math.min(devicePixelRatio, this.q.maxPixelRatio) * this.gov.scale; this.post.final.uniforms.sharp.value = this.gov.level ? .12 + this.gov.level * .02 : 0; this.renderer.setPixelRatio(r); this.renderer.setSize(w, h, false); this.post.setSize(Math.max(2, Math.round(w * r)), Math.max(2, Math.round(h * r))); this.drone.cam.aspect = w / h; this.flakes.set(this.world.mood.flakes, h * r); }
  private lastRaw = 0;
  private adapt(raw: number) { if (document.hidden || this.frameT < 1) return; if (this.gov.feed(raw)) { store.set('pace', String(this.gov.level)); this.resize(); } }

  toTitle(first = false) { this.planner.active = false; this.ribbon.mesh.visible = false; this.hoops.clear(); if (this.route) this.unroute(); this.phys.reset(0, 104, -Math.PI / 2 + .30, 0); this.show('title'); this.drone.go('title', first ? .001 : 2.2); }
  private unroute() { this.route = null; this.world.field.setKickers([]); this.world.forest.clearAlong(null); this.world.rebakeSun(); }
  toPlan(fresh: boolean) { if (this.route) this.unroute(); this.hoops.clear(); this.planner.active = true; if (fresh) this.planner.clear(); Object.assign(this.drone.plan, { x: 0, z: 470, dist: this.drone.cam.aspect < 1 ? 900 : 780 }); this.drone.snapPlan(); this.ribbon.widen(1); this.ribbon.from(-10); this.show('plan'); this.drone.go('plan', 2.4); this.planChanged(); }
  /** Where two players meet: like the title, with nothing drawn on the snow. */
  toLobby() { this.planner.active = false; this.ribbon.mesh.visible = false; this.hoops.clear(); if (this.route) this.unroute(); this.phys.reset(0, 104, -Math.PI / 2 + .30, 0); this.show('duo'); this.drone.go('title', 2.2); }
  hold() { this.show('duo'); }
  /** Shapes a line that came from the other screen, without dropping in yet. */
  build(p: { x: number; z: number }[]) { this.toLobby(); this.planner.strokes = [p]; if (this.planner.length < 260) return false; this.shape(); this.ribbon.mesh.visible = false; return true; }
  setMood(i: number) { this.world.setMood(MOODS[i]); if (this.route) this.world.rebakeSun(); }
  ownMood() { this.world.setMood(MOODS[this.mood]); }
  invent() { this.planner.strokes = [inventRoute(this.world.field, this.world.forest, Date.now() & 0xffff)]; }
  private surprise() { this.toPlan(true); this.planner.strokes = [inventRoute(this.world.field, this.world.forest, Date.now() & 0xffff)]; this.planner.dirty = true; this.planChanged(); $('planMsg').textContent = 'Here’s a good one. Drop in, or draw your own.'; }
  private complete() { const p = this.planner.points, from = p.at(-1) ?? { x: 0, z: 100 }; if (from.z > 2850) return; const more = inventRoute(this.world.field, this.world.forest, Date.now() & 0xffff, from, 2960); this.planner.strokes.push(p.length ? more.slice(1) : more); this.planner.dirty = true; this.planChanged(); }
  private planChanged() {
    const len = this.planner.length, has = this.planner.strokes.length > 0, ok = len > 260; $<HTMLButtonElement>('bRide').disabled = !ok || this.planner.drawing; $<HTMLButtonElement>('bUndo').disabled = $<HTMLButtonElement>('bClear').disabled = !has;
    const p = this.planner.points, last = p.at(-1); $<HTMLButtonElement>('bAuto').disabled = !!last && last.z > 2850; $('bAuto').textContent = has ? 'Finish it for me' : 'Draw one for me';
    $('planMsg').textContent = !has ? 'Press on the snow and draw downhill' : this.planner.drawing ? 'Pull toward the bottom edge and the drone flies ahead' : !ok ? 'Keep going from where you stopped' : 'Drop in, or keep drawing from the end';
    let steep = 0; for (let i = 3; i < p.length; i += 3) { const a = p[i - 3], b = p[i], d = Math.hypot(a.x - b.x, a.z - b.z); if (d > 8) steep = Math.max(steep, Math.atan((this.world.field.height(a.x, a.z) - this.world.field.height(b.x, b.z)) / d) * 57.3); }
    $('pLen').textContent = len >= 1000 ? `${(len / 1000).toFixed(2)} km` : `${Math.round(len)} m`; $('pDrop').textContent = last ? `${Math.round(this.world.field.height(p[0].x, p[0].z) - this.world.field.height(last.x, last.z))} m` : '0 m'; $('pSteep').textContent = `${Math.round(steep)}°`;
  }
  /** Locks the line in: shapes the jumps, clears the trees, hangs the hoops. */
  commit() { if (this.planner.length < 260) return; this.shape(); this.start(); }
  private shape() { const r = new Route(this.planner.points, this.world.field); r.dress(); this.route = r; this.world.forest.clearAlong(r.distanceField()); this.world.rebakeSun(); this.ribbon.set(r.pts, (x, z, o) => this.world.field.normal(x, z, o)); this.planner.active = false; }
  start() {
    const r = this.route!; this.hoops.set(r); this.hoops.state(0, 1); this.score = new Score(r.hoops.length, r.length); this.score.toast = (t) => this.toast(t); this.s = 0; this.next = 0; this.finish = 0; this.offTime = 0; this.wait = 3.3; this.beat = 4; this.slow = 0; const p = r.point(4), d = r.dir(4); this.charges = 3; this.pips(); const lane = this.duo.lane; p.x -= d.z * lane; p.z += d.x * lane; this.phys.reset(p.x, p.z, Math.atan2(d.x, d.z), 0); this.ribbon.mesh.visible = true; this.prev.copy(p); this.tracks.reset(); this.ribbon.widen(0); this.ribbon.from(-10); this.input.release();
    $('toasts').replaceChildren(); $('count').textContent = ''; $('hAll').textContent = ` / ${r.hoops.length} hoops`; $('hGot').textContent = '0'; $('keys').classList.remove('gone'); $('tips').classList.remove('gone'); this.show('ride'); this.drone.go('chase', 2.6);
  }
  pause() { if (this.screen !== 'ride') return; this.input.release(); this.show('pause'); } resume() { if (this.screen === 'pause') this.show('ride'); }
  toast(t: Toast) { const e = document.createElement('div'); e.className = `toast ${t.tone ?? ''}`; e.textContent = t.text; if (t.points) { const s = document.createElement('span'); s.textContent = `+${t.points}`; e.append(s); } const b = $('toasts'); b.append(e); while (b.children.length > 3) b.firstChild!.remove(); setTimeout(() => e.remove(), 1700); }

  /** One tick of the whole game. `render` is false when tests fast-forward. */
  frame(dt: number, render = true) {
    this.frameT += dt; if (this.manualClock) this.duo.tick(dt); if (this.duo.racing) this.slow = 0; const live = this.screen === 'ride', paused = this.screen === 'pause', gdt = paused ? 0 : dt * (1 - this.slow * .55); U.uTime.value += gdt; this.slow = damp(this.slow, 0, 1.2, dt);
    if (this.screen === 'plan') { this.planner.update(dt); if (this.planner.dirty) { this.planner.dirty = false; const f = this.world.field, p = relax(this.planner.points, 6); this.ribbon.set(p.map((q) => new THREE.Vector3(q.x, f.height(q.x, q.z), q.z)), (x, z, o) => f.normal(x, z, o)); if (this.planner.drawing) this.planChanged(); } }
    if (live) this.ride(gdt); else if (this.screen === 'done') { this.finish += gdt; this.phys.update(gdt, { x: .55 * Math.max(0, 1 - this.finish), y: -1, jump: false, grab: false }); this.phys.events.length = 0; }
    if (gdt > 0) { this.animate(gdt); this.snow(gdt); this.hoops.update(gdt); this.spray.update(gdt); }
    this.duo.frame(dt); if (!paused) this.drone.update(dt, this.phys, this.route, this.s); this.sound.ride(this.phys.speed, this.phys.edge, this.phys.skid, this.phys.grounded, live || this.screen === 'done');
    this.sound.music?.energy(live ? this.score.combo / 12 : 0); this.sound.music?.hang(live && !!this.phys.super && this.phys.super.u < .86);
    if (render && this.screen !== 'load' && !this.duo.scanning) this.draw();
  }

  private ride(dt: number) {
    const r = this.route!, p = this.phys;
    if (this.wait > 0) { this.wait -= dt; const b = Math.ceil(this.wait); if (b !== this.beat && b <= 3) { this.beat = b; const e = $('count'); e.textContent = b > 0 ? String(b) : 'Drop!'; e.classList.remove('hit'); void e.offsetWidth; e.classList.add('hit'); this.sound.tick(b <= 0); } if (this.wait > 0) return; p.vel.addScaledVector(r.dir(4), 6.5); }
    const c = this.auto ? this.pilot() : this.input.read(); this.prev.copy(p.pos); p.update(dt, c);
    for (const e of p.events) {
      if (e.type === 'pop') this.sound.pop(e.charge); else if (e.type === 'super') { this.sound.super(); this.encore = -1; this.drone.kick(.35); this.burst(80); this.drone.show = CREW[this.look].move.act  ? (p.switchStance ? -1 : 1) : 0; this.slow = .8; } else if (e.type === 'land' && e.super) { this.sound.land(14); this.sound.cheer(); this.score.super(e.super, e.air); this.drone.kick(.6); this.burst(110); this.slow = 0; const act = CREW[this.look].move.act; this.encore = 0; if (act === 'cool') { this.drone.linger = this.duo.racing ? .2 : 1.4; this.slow = .7; } else if (act === 'bomb') { this.drone.linger = this.duo.racing ? .2 : .9; this.slow = .5; this.drone.kick(1.5); this.sound.boom(); this.boom(p.pos, p.vel.x, p.vel.z); } } else if (e.type === 'land') { this.sound.land(e.impact); this.score.land(e.air, e.spins, e.flips, e.grab, e.clean); this.drone.kick(clamp(e.impact / 16)); this.burst(Math.min(60, 10 + e.impact * 5)); } else if (e.type === 'skim') this.score.skim();
      else if (e.type === 'bail') { this.score.bail(e.why); this.sound.crash(); this.drone.kick(.9); this.burst(90); if (this.next < r.hoops.length) this.hoops.state(this.next, 1); }
    }
    p.events.length = 0;
    if (p.super) this.slow = Math.max(this.slow, p.super.u < .82 ? .65 : 0);
    const n = r.nearest(p.pos.x, p.pos.z, this.s); p.powder = smooth(3, 16, n.d); if (n.d < 60) this.s = Math.max(this.s - 4, n.s); this.score.tick(dt, n.d, p.speed, p.edge, p.grounded, p.bail <= 0);
    if (p.bail > 1.9 || n.d > 75 && (this.offTime += dt) > 2.5) this.rescue(n.d > 75); else if (n.d <= 75) this.offTime = 0;
    this.gates(); this.ribbon.from(this.s - 26); this.hud(n.d);
    if (this.score.time > 11) { $('keys').classList.add('gone'); $('tips').classList.add('gone'); };
    if (this.s > r.length - 9) this.end();
  }
  private rescue(lost: boolean) { const r = this.route!, s = clamp(this.s + 2, 4, r.length - 40), q = r.point(s), d = r.dir(s + 4); if (lost) { this.score.miss(); this.toast({ text: 'Back to your line' }); } this.phys.reset(q.x, q.z, Math.atan2(d.x, d.z), 8); this.tracks.lift(); this.offTime = 0; this.drone.go('title', 0); this.drone.go('chase', .9); }
  private gates() {
    const r = this.route!, p = this.phys.pos, body = 1.0;
    while (this.next < r.hoops.length) {
      const h = r.hoops[this.next], a = (this.prev.x - h.pos.x) * h.dir.x + (this.prev.z - h.pos.z) * h.dir.z, b = (p.x - h.pos.x) * h.dir.x + (p.z - h.pos.z) * h.dir.z;
      if (a < 0 && b >= 0) { const t = a / (a - b), x = this.prev.x + (p.x - this.prev.x) * t - h.pos.x, y = this.prev.y + (p.y - this.prev.y) * t + body - h.pos.y, z = this.prev.z + (p.z - this.prev.z) * t - h.pos.z, side = Math.hypot(x, z), d = Math.hypot(side, h.air ? y : Math.max(0, Math.abs(y + 1.4) - 1.6)); if (d < h.radius + (h.air ? 1.3 : .35)) { this.pass(d < 1.1); continue; } if (d < h.radius * 5) { this.missed(); continue; } }
      if (this.s > h.s + 14) { this.missed(); continue; } break;
    }
  }
  private pass(perfect: boolean) { this.hoops.state(this.next, 2); this.score.hoop(perfect); this.sound.hoop(this.score.combo, perfect); $('hGot').textContent = String(this.score.hoops); const f = this.phys.vel.clone().normalize(); if (this.phys.speed < 30) this.phys.vel.addScaledVector(f, perfect ? 1.6 : 1); this.pulse = 1; if (this.route!.hoops[this.next].air) this.slow = .75; this.hoops.state(++this.next, 1); }
  /** A hoop you sail over mid Supermove still counts. */
  private missed() { if (this.phys.super) return this.pass(false); this.hoops.state(this.next, 3); this.score.miss(); this.sound.miss(); this.hoops.state(++this.next, 1); }
  private pulse = 0;
  private end() { const r = this.score.result('powder-rush:best'); $('bAgain').textContent = 'Ride it again'; $<HTMLButtonElement>('bAgain').disabled = false; $('versus').replaceChildren(); while (this.next < this.route!.hoops.length) this.hoops.state(this.next++, 3); this.sound.finish(); this.finish = 0; this.drone.go('finish', 1.8); this.show('done'); this.duo.finish(r.score, r.hoops);
    $('grade').textContent = r.grade; $('dScore').textContent = r.score.toLocaleString('en-US'); $('dBest').textContent = r.isBest ? 'New personal best' : `Personal best ${r.best.toLocaleString('en-US')}`; const m = Math.floor(r.time / 60), sec = String(Math.floor(r.time % 60)).padStart(2, '0');
    const d = $('dStats'); d.replaceChildren(...[['Hoops', `${r.hoops} of ${r.total}`], ['On your line', `${Math.round(r.line * 100)}%`], ['Best combo', String(r.combo)], ['Top speed', `${Math.round(r.top)} km/h`], ['Longest air', `${r.air.toFixed(1)} s`], r.trick ? ['Best trick', r.trick] : ['Time', `${m}:${sec}`]].map(([k, v]) => { const e = document.createElement('div'), t = document.createElement('dt'), q = document.createElement('dd'); t.textContent = k; q.textContent = v; e.append(t, q); return e; })); }

  private hudT = 0;
  private hud(dist: number) { if (this.frameT - this.hudT < .06) return; this.hudT = this.frameT; const s = this.score; $('sPts').textContent = Math.round(s.points).toLocaleString('en-US'); $('sSpd').textContent = String(Math.round(this.phys.speed * 3.6)); $('combo').classList.toggle('on', s.combo > 0); $('sMult').textContent = `×${s.mult}`; $('sHeat').style.transform = `scaleX(${clamp(s.heat)})`; $('pDot').style.left = `${clamp(this.s / this.route!.length) * 100}%`; const l = $('line'), on = dist < 4; l.textContent = on ? 'On your line' : `${Math.round(dist)} m off your line`; l.className = on ? 'on' : 'off'; }

  /** Test pilot: steers for the line ahead. Also handy for demos. */
  private pilot() { const p = this.phys, r = this.route!, look = r.point(this.s + 7 + p.speed * .62), want = Math.atan2(look.x - p.pos.x, look.z - p.pos.z); let e = want - p.yaw; e = Math.atan2(Math.sin(e), Math.cos(e)); const k = r.kickers.some((q) => { const d = (p.pos.x - q.x) * q.dirX + (p.pos.z - q.z) * q.dirZ; return d > -16 && d < -1.2 && Math.hypot(p.pos.x - q.x, p.pos.z - q.z) < 18; }); return { x: p.grounded ? clamp(-e * 2.6, -1, 1) : this.trickX, y: p.grounded ? (p.speed > 24 && Math.abs(e) > .3 ? -.6 : Math.abs(e) < .1 ? 1 : 0) : 0, jump: k, grab: !p.grounded && p.airTime > .3 }; }
  trickX = 0;
  /** One button, one huge trick. Three a run. */
  supermove() {
    if (this.screen !== 'ride' || this.wait > 0 || this.charges <= 0 || !this.route) return; const a = this.route.point(this.s + 38), p = this.phys, aim = new THREE.Vector3(a.x - p.pos.x, 0, a.z - p.pos.z).normalize();
    if (p.startSuper(CREW[this.look].move, aim)) {  $('tips').classList.add('gone'); $('keys').classList.add('gone'); this.charges--; this.pips(); }
  }
  private pips() { $('bSuper').style.setProperty('--n', String(this.charges)); $('bSuper').classList.toggle('empty', !this.charges); $('bSuper').setAttribute('aria-label', `Supermove, ${this.charges} left`); [...$('pips').children].forEach((c, i) => c.classList.toggle('on', i < this.charges)); }
  private mount(r: Rig) { this.rig = r; this.pivot.clear(); this.pivot.add(r.root); r.root.position.y = -r.pivot; this.pivot.position.y = r.pivot; r.wear(CREW[this.look], this.world.snow); this.drone.tall = r.tall; }
  async pick(i: number) {
    this.look = i; const c = CREW[i]; store.set('rider', c.id); this.card(); let r = this.rigs.get(c.id); if (!r) { try { r = await loadRig(c, this.q); } catch (e) { console.error(e); return; } this.rigs.set(c.id, r); } if (this.look === i) { this.mount(r); this.sound.hello(c.voice); }
  }

  private animate(dt: number) {
    const p = this.phys, o = this.pose, idle = this.screen === 'title' || this.screen === 'plan' || this.screen === 'duo', live = this.screen === 'ride' || this.screen === 'pause';
    Object.assign(o, { edge: p.edge * clamp(p.speed / 9), crouch: idle ? .12 : .20 + p.crouch + smooth(6, 26, p.speed) * .14, steer: -p.edge, speed: p.speed, tuck: p.tuck * smooth(5, 15, p.speed), brake: p.brake, air: p.grounded ? 0 : smooth(.05, .25, p.airTime), airTime: p.airTime, grab: !p.grounded && p.airTime > .12 && (this.auto ? true : this.input.read().grab) ? 1 : 0, spin: p.spinRate, flip: p.flipRate, impact: p.impact, bail: p.bail > 0 && p.bail < 1.7 ? 1 : 0, cheer: this.screen === 'done' && this.finish > .9 ? 1 : 0, idle: idle ? 1 : 0, switchStance: p.switchStance, load: p.load }); if (p.super) o.crouch = .8;
    const act = CREW[this.look].move.act, sm = p.super, e = this.encore; o.cool = o.kiss = o.ball = 0; if (p.bail > 0 || idle) this.encore = -1; else if (e >= 0) this.encore += dt;
    if (act === 'cool') { if (sm) { o.cool = Math.max(.001, Math.min(.99, sm.u)); o.crouch = .5; } else if (e >= 0 && e < 5) { o.cool = 1; o.kiss = clamp((e - .1) / 2.2); if (o.kiss >= 1) o.kiss = 0; o.crouch *= 1 - .7 * smooth(0, .3, e) * smooth(2, 1.5, e); } }
    if (act === 'bomb') { if (sm) o.ball = smooth(.02, .10, sm.u) * (1 - smooth(.93, .99, sm.u)); else if (e >= 0 && e < 1.9) { if (e < .38 && p.grounded) this.boom(p.pos, p.vel.x, p.vel.z, Math.min(.5, dt * 4)); o.cheer = Math.max(o.cheer, smooth(.35, .6, e) * smooth(1.9, 1.5, e)); } }
    if (live && this.wait > 0) o.crouch = .18 + .25 * smooth(1.2, 0, this.wait);
    this.rig.update(dt, o);
    // board frame: up from the snow, nose from heading, then edge angle about the rail
    const brakeYaw = p.brake * 1.15 * (p.edge >= 0 ? -1 : 1) * (p.grounded ? 1 : 0); this.boardYaw = damp(this.boardYaw, brakeYaw, 8, dt); const yaw = p.yaw + p.spin + this.boardYaw + (p.switchStance ? Math.PI : 0), up = p.up, f = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).projectOnPlane(up).normalize(), right = new THREE.Vector3().crossVectors(f, up);
    const m = new THREE.Matrix4().makeBasis(f, up, right), q = new THREE.Quaternion().setFromRotationMatrix(m), sw = p.switchStance ? -1 : 1, lean = (p.edge * smooth(1, 14, p.speed) * .62 + p.brake * .38 * (p.edge >= 0 ? 1 : -1)) * sw * (p.grounded ? 1 : .3);
    const H = this.rig.pivot, W = this.rig.rail; this.holder.position.copy(p.pos); this.holder.quaternion.identity();
    const flipAxis = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw)).projectOnPlane(up).normalize().cross(up), fq = new THREE.Quaternion().setFromAxisAngle(flipAxis, p.flip); this.pivot.quaternion.copy(fq); if (p.roll) this.pivot.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(f, p.roll)); this.pivot.quaternion.multiply(q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), lean));
    // keep the working edge on the snow while the body pivots above it
    const pivotH = p.bail > 0 ? H * .55 : H, off = new THREE.Vector3(0, H, 0).applyQuaternion(q), a = Math.abs(lean), tilt = new THREE.Vector3(0, -H, Math.sign(lean) * W).applyAxisAngle(new THREE.Vector3(1, 0, 0), lean), foot = new THREE.Vector3(0, -tilt.y - H, Math.sign(lean) * W * (a > .02 ? 1 : 0) - tilt.z * (a > .02 ? 1 : 0));
    if (p.grounded && p.bail <= 0) this.pivot.position.copy(off).add(foot.applyQuaternion(q)); else this.pivot.position.set(0, pivotH, 0).lerp(off, p.bail > 0 ? 0 : 1); this.pivot.position.y += .012 - (p.grounded ? .045 * clamp(p.speed / 8) : 0) * (1 - a);
    this.holder.updateMatrixWorld(true);
  }

  private snow(dt: number) {
    const p = this.phys, sp = p.speed; if (!(this.screen === 'ride' || this.screen === 'done') || this.wait > 0) return; if (!p.grounded) { this.tracks.lift(); return; }
    const slip = clamp(Math.abs(p.slip) * 1.4 + p.brake), e = Math.abs(p.edge), f = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw)), right = new THREE.Vector3(-f.z, 0, f.x), side = Math.sign(p.edge || p.slip) || 1, w = p.bail > 0 ? .55 : .13 + slip * .46 - e * .05 * (1 - slip);
    this.tracks.press(p.pos.x + right.x * side * e * .1, p.pos.z + right.z * side * e * .1, w, p.bail > 0 ? .7 : clamp(.34 + e * .5 + slip * .2), clamp(p.edge * -1.5, -1, 1));
    const power = clamp((sp - 5) / 20) * (e * .75 + slip * 1.1 + .015) * (p.bail > 0 ? 1.6 : 1), rate = power * (this.q.spray / 7); this.emitAcc += rate * dt; let n = Math.min(90, Math.floor(this.emitAcc)); this.emitAcc -= Math.floor(this.emitAcc);
    while (n-- > 0) { const t = Math.random() * 1.5 - .82, puff = Math.random() < .78, R = Math.random, out = -side * (1.0 + R() * 2.6) * (.35 + e + slip) , lift = (1.4 + R() * 3.6) * (.35 + e * .8 + slip * .8), k = .42 + R() * .35; this.spray.emit(p.pos.x + f.x * t + right.x * side * .13, p.pos.y + .04, p.pos.z + f.z * t + right.z * side * .13, p.vel.x * k + right.x * out + (R() - .5), p.vel.y * k + lift, p.vel.z * k + right.z * out + (R() - .5), puff ? .7 + R() * .8 : .45 + R() * .6, puff ? 1 : 0); }
  }
  /** Snow thrown up by the other rider, and their tracks when they are close enough to share our patch of prints. */
  powder(o: Rival, dt: number) {
    const p = o.holder.position, d = p.distanceTo(this.holder.position), e = Math.abs(o.edge), R = Math.random; if (!o.grounded || o.speed < 3 || d > 30) this.tracks.lift(1); else this.tracks.press(p.x, p.z, .13 - e * .05, .34 + e * .5, clamp(-o.edge * 1.5, -1, 1), 1);
    if (!o.grounded || d > 90) return; this.rivalAcc += clamp((o.speed - 5) / 20) * (e * .75 + .015) * (this.q.spray / 14) * dt; let n = Math.min(40, Math.floor(this.rivalAcc)); this.rivalAcc -= Math.floor(this.rivalAcc); while (n-- > 0) { const puff = R() < .5; this.spray.emit(p.x + (R() - .5) * 1.2, p.y + .04, p.z + (R() - .5) * 1.2, (R() - .5) * 5 * e, (1.4 + R() * 3) * (.35 + e), o.speed * .4 + (R() - .5) * 2, puff ? .7 + R() : .45 + R() * .6, puff ? 1 : 0); }
  }
  /** Seconds since a Supermove landed, for whatever the rider does next. Below zero there is nothing going on. */
  private encore = -1;
  /** The Dad Bomb lands: a crown of powder, a ring racing out over the snow and a cloud that hangs. */
  boom(at: THREE.Vector3, vx: number, vz: number, much = 1) {
const R = Math.random, n = Math.min(340, this.q.spray * .22) * much; for (let i = 0; i < n; i++) { const a = R() * 6.28, t = i % 7, ring = t < 2, lump = t > 4, v = ring ? 5 + R() * 6 : lump ? 2 + R() * 6 : 1 + R() * 4, up = ring ? .8 + R() * 2 : lump ? 3 + R() * 8 : 3 + R() * 8, k = lump ? .7 + R() * .5 : 1 + R() * .7; this.spray.emit(at.x + Math.cos(a) * 1.2 + vx * .03, at.y + .1, at.z + Math.sin(a) * 1.2 + vz * .03, vx * k + Math.cos(a) * v, up, vz * k + Math.sin(a) * v, lump ? 1 + R() * .8 : 1 + R() * 1.4, lump ? 2 : ring ? 1 : 3); }
  }
  private burst(n: number) { const p = this.phys, R = Math.random; for (let i = 0; i < n; i++) { const a = R() * 6.28, v = 1 + R() * 3.4; this.spray.emit(p.pos.x + Math.cos(a) * .3, p.pos.y + .05, p.pos.z + Math.sin(a) * .3, p.vel.x * .6 + Math.cos(a) * v, 1 + R() * 3.2, p.vel.z * .6 + Math.sin(a) * v, .5 + R() * 1.1, i % 2 ? 1 : 0); } }

  draw() {
    this.spray.clear.value = this.drone.cam.position.distanceTo(this.holder.position); const d = this.drone, w = this.world, c = d.cam, near = d.shot === 'chase' || d.shot === 'finish' || d.shot === 'title'; this.renderer.info.reset(); w.update(c, d.focus, d.shadow, d.cell); if (this.screen !== 'title') this.tracks.render(this.renderer, this.phys.pos.x, this.phys.pos.z);
    this.flakes.points.visible = near; const f = this.post.final.uniforms; f.time.value = this.frameT % 100; f.exposure.value = damp(f.exposure.value, w.mood.exposure, 4, .016); f.fade.value = Math.min(1, f.fade.value + .02); this.pulse *= .92;
    const sp = d.shot === 'chase' ? clamp((this.phys.speed - 13) / 24) : 0; f.blur.value = damp(f.blur.value, sp * .055 + this.pulse * .05, 6, .016); const at = this.holder.position.clone().add(new THREE.Vector3(0, 1, 0)).project(c); f.centre.value.set(clamp(at.x * .25 + .5, .3, .7), clamp(at.y * .25 + .56, .3, .75));
    const s = U.uSunDir.value.clone().multiplyScalar(5000).add(c.position), v = s.clone().project(c), front = c.getWorldDirection(new THREE.Vector3()).dot(U.uSunDir.value); f.sun.value.set(v.x * .5 + .5, v.y * .5 + .5); const edge = Math.max(Math.abs(v.x), Math.abs(v.y)); f.sunVis.value = damp(f.sunVis.value, front > 0 ? smooth(1.5, .8, edge) * (this.sunHidden(c) ? 0 : 1) : 0, 7, .016);
    const ft = w.terrain.uniforms.uFeet.value as THREE.Vector4[], hp = this.holder.position; ft[0].set(hp.x, hp.y, hp.z, this.phys.yaw); const rv = this.duo?.rival; if (rv?.holder.visible) { const q = rv.holder.position; ft[1].set(q.x, q.y, q.z, Math.atan2(rv.vx, rv.vz)); } else ft[1].y = -9999;
    this.post.render(w.scene, c);
  }
  private sunHidden(c: THREE.Camera) { const L = U.uSunDir.value; for (let t = 20; t < 2600; t *= 1.35) if (c.position.y + L.y * t < this.world.field.height(c.position.x + L.x * t, c.position.z + L.z * t)) return true; return false; }
}
