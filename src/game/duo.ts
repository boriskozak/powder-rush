import * as THREE from 'three';
import { clamp } from '../core/math';
import { Pairing, type Step } from '../net/direct';
import { findLobby, openLink, route, type Link, type Mate } from '../net/link';
import { CREW } from '../rider/crew';
import type { Rig } from '../rider/rig';
import { resample } from '../route/route';
import { pack, Rival } from './rival';
import type { Game } from './game';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type P = { x: number; z: number };
interface Race { id: number; who: string[]; line: number[]; mood: number }
interface Done { id: number; time: number; pts: number; hoops: number }
interface Seat { id: string; t: number; rider: number; race: Race | null; drawing: boolean; ready: number; go: number; done: Done | null; again: number }

const num = (v: unknown, lo = 0, hi = 1e9) => typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : 0;
const obj = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
/** Lines travel as whole decimetres, thinned to fit in one message. */
export const encode = (p: P[]) => { let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z); const q = resample(p, Math.max(10, l / 210)); q.push(p[p.length - 1]); return q.flatMap((c) => [Math.round(c.x * 10), Math.round(c.z * 10)]); };
const decode = (l: number[]): P[] => { const p: P[] = []; for (let i = 0; i + 1 < l.length; i += 2) p.push({ x: l[i] / 10, z: l[i + 1] / 10 }); return p; };
/** Reads what the other screen says about itself, keeping only what makes sense. */
function read(m: Mate): Seat | null {
  const b = m.bag; if (b.v !== 1) return null; const r = obj(b.race), d = obj(b.done), line = Array.isArray(r.line) ? r.line : [], who = Array.isArray(r.who) ? r.who.map(String) : [];
  const ok = line.length >= 40 && line.length <= 480 && line.every((n, i) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= (i % 2 ? 31000 : 9500));
  return { id: m.id, t: num(b.t, 0, 1e15), rider: Math.max(0, CREW.findIndex((c) => c.id === b.rider)), race: ok ? { id: num(r.id), who, line, mood: num(r.mood, 0, 2) | 0 } : null, drawing: b.drawing === true, ready: num(b.ready), go: num(b.go), done: d.id ? { id: num(d.id), time: num(d.time, 0, 36000), pts: num(d.pts), hoops: num(d.hoops, 0, 999) } : null, again: num(b.again) };
}
const STEPS: Record<Step, string> = {
  camera: 'Allow the camera, so this iPad can read the code on the other one.', look: 'Tap Race together on the other iPad too. Then hold the two iPads face to face, about a foot apart.', shown: 'Got it! Hold still while the other iPad reads this one.',
  joining: 'Connecting', slow: 'That didn’t connect. Check that both iPads are on the same Wi-Fi. Trying again.', nocamera: 'Pairing needs the camera. Allow it for this page in the browser’s settings, then leave and try again.',
};
const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

/** Two players, two screens, one mountain. Each screen runs its own rider; the other one is replayed from messages.
 *  Whoever draws a line owns that race: both screens build the same course from it, say "ready", and the owner says "go". */
export class Duo {
  on = false; racing = false; clock = 0; private link: Link | null = null; private me: Seat = this.blank(); private mate: Seat | null = null; private gone = 0; private cur: Race | null = null; private started = 0; private top = 0; private sent = 0; private full = false; private told = 0; private opening = 0;
  rival: Rival | null = null; private hudT = 0; private shown = ''; private v = new THREE.Vector3();
  constructor(private g: Game) {
    void findLobby(); const on = (id: string, f: () => void) => $(id).addEventListener('click', () => { g.sound.tap(); f(); });
    on('bDuo', () => void this.open()); on('bDuoOut', () => this.leave()); on('bOut2', () => this.leave()); on('bOut3', () => this.leave()); on('meCard', () => this.swap()); on('bFlip', () => void this.pairing?.flip().catch(() => this.paint(STEPS.nocamera)));
    on('bDuoDraw', () => { this.tell({ drawing: true }); g.toPlan(true); }); on('bDuoQuick', () => { g.toPlan(true); g.invent(); this.propose(); });
  }
  private blank(): Seat { return { id: '', t: 0, rider: 0, race: null, drawing: false, ready: 0, go: 0, done: null, again: 0 }; }
  private tell(p: Partial<Seat>) { Object.assign(this.me, p); const { rider, ...rest } = p; this.link?.set({ v: 1, ...rest, ...(rider === undefined ? {} : { rider: CREW[rider].id }) }); }
  get name() { return CREW[this.mate?.rider ?? 0].name; }
  /** Same answer on both screens: first to arrive, first in the list. */
  private get first() { const a = this.me, b = this.mate; return !b || a.t < b.t || a.t === b.t && a.id < b.id; }

  async open() {
    const n = ++this.opening; this.on = true; document.body.classList.add('duo'); this.lobby(); this.paint('Connecting'); const slow = setTimeout(() => n === this.opening && !this.link && !this.pairing && this.paint('Still connecting'), 4000);
    const how = route(), l = how === 'direct' ? Pairing.kept ?? await this.pair() : await openLink('powder-duo'); clearTimeout(slow); if (n !== this.opening) return l?.leave();
    if (!l) return how === 'direct' ? undefined : this.paint(how === 'none' ? 'This browser can’t connect two players. Open the game’s https link in Safari or Chrome.' : 'Can’t connect for a race. On both iPads, sign in to the same Claude account in the browser, open the game’s link and try again.');
    this.link = l; this.me = { ...this.blank(), id: l.id, t: Date.now(), rider: this.g.look }; l.onChange = () => this.change(); l.onLive = (id, v) => { if (id === this.mate?.id) this.rival?.hear(v); }; l.onLost = () => { if (this.link !== l) return; const n = this.mate && this.name; this.drop(); if (n && this.g.screen === 'ride') this.g.toast({ text: `${n} left the race`, tone: 'bad' }); if (this.g.screen === 'done') this.verdict(); else if (this.g.screen === 'plan') this.lobby(); this.paint('The connection dropped. Leave, then tap Race together again.'); };
    this.tell(this.me); this.change();
  }
  private pairing: Pairing | null = null;
  /** The pairing screen is up, so the mountain behind it can rest while the camera works. */
  get scanning() { return !!this.pairing; }
  private async pair() {
    const v = $<HTMLVideoElement>('eye'), p = this.pairing = new Pairing({ code: $<HTMLCanvasElement>('myCode'), video: v, say: (s) => { $('pairing').dataset.step = s; this.paint(STEPS[s]); } }); document.body.classList.add('pairing');
    const l = await p.start(); if (this.pairing === p) { this.pairing = null; document.body.classList.remove('pairing'); if (l) this.g.sound.cheer(); } return l;
  }
  leave() { this.opening++; this.pairing?.stop(); this.drop(); this.on = this.racing = false; this.cur = null; this.started = 0; document.body.classList.remove('duo'); this.g.ownMood(); this.g.toTitle(); }
  private drop() { this.link?.leave(); this.link = null; this.mate = null; this.clearRival(); }
  /** Back to the meeting place between races. */
  lobby() { if (this.on) { this.racing = false; if (this.link) this.tell({ drawing: false }); this.clearRival(); this.g.toLobby(); this.paint(); } }
  private swap(from = this.me.rider) { if (this.g.screen !== 'duo') return; let i = from; do i = (i + 1) % CREW.length; while (this.mate && i === this.mate.rider); void this.g.pick(i); this.tell({ rider: i }); this.paint(); }

  /** Something changed on the other screen, or on ours. */
  private change() {
    if (!this.link) return; const all = this.link.mates().map(read).filter((s): s is Seat => !!s).sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1)), had = this.mate, still = had && all.find((s) => s.id === had.id);
    if (still) { this.mate = still; this.gone = 0; } else if (had) { this.gone ||= performance.now() - (this.link.mates().some((x) => x.id === had.id) ? 6000 : 0); return; } /* tapped Leave, or just a hiccup */ else { const older = all.filter((s) => s.t < this.me.t || s.t === this.me.t && s.id < this.me.id); this.full = older.length > 1; this.mate = this.full ? null : all[0] ?? null; if (this.mate) { this.gone = 0; this.g.sound.hello(CREW[this.mate.rider].voice); } }
    const m = this.mate; if (!m) return this.paint(); const g = this.g;
    if (m.rider === this.me.rider && !this.first && !this.racing) { let i = this.me.rider; do i = (i + 1) % CREW.length; while (i === m.rider); void g.pick(i); this.tell({ rider: i }); }
    // the newest line wins; if both sent one at once, the first player's does
    const mine = this.me.race?.who.includes(m.id) ? this.me.race : null, theirs = m.race?.who.includes(this.me.id) ? m.race : null, best = !mine ? theirs : !theirs ? mine : theirs.id > mine.id || theirs.id === mine.id && !this.first ? theirs : mine;
    const riding = this.racing && !this.me.done; // never pull anyone off a run they haven't finished
    if (best && !riding && best !== this.cur && (best.id > (this.cur?.id ?? 0) || best === theirs && best.id === this.cur?.id && this.me.race === this.cur)) this.load(best);
    const c = this.cur; if (c && this.me.ready === c.id && m.ready === c.id && this.started < c.id) { const own = c === this.me.race; if (own) this.tell({ go: c.id }); if (own || m.go === c.id) this.start(c); }
    if (c && this.first && this.started === c.id && this.me.again === c.id && m.again === c.id) this.send(c.line, c.mood);
    if (this.racing && m.done && m.done.id === c?.id && this.told !== c.id) { this.told = c.id; if (g.screen === 'ride' || g.screen === 'pause') g.toast({ text: `${this.name} is down! Keep going` }); }
    this.paint(); if (g.screen === 'done') this.verdict();
  }
  /** Sends this screen's drawn line to both players. */
  propose() { if (this.mate) this.send(encode(this.g.planner.points), this.g.mood); else this.lobby(); }
  private send(line: number[], mood: number) { const id = 1 + Math.max(this.top, this.mate?.race?.id ?? 0, this.me.race?.id ?? 0); this.tell({ race: { id, who: [this.me.id, this.mate!.id], line, mood }, drawing: false }); this.change(); }
  private load(r: Race) {
    const same = this.g.route && this.cur && this.cur.line.length === r.line.length && this.cur.line.every((v, i) => v === r.line[i]); this.cur = r; this.top = Math.max(this.top, r.id); this.racing = false; this.g.setMood(r.mood); this.clearRival();
    if (same) this.g.hold(); else if (!this.g.build(decode(r.line))) { this.tell({ ready: 0 }); return this.lobby(); } this.tell({ ready: r.id, done: null, drawing: false }); this.paint();
  }
  private start(r: Race) { if (r === this.me.race) this.link?.set({ race: null }); this.started = r.id; this.racing = true; this.clock = 0; this.told = 0; this.g.start(); this.seatRival(); }
  private seatRival() { const m = this.mate, rig = m && this.g.rigs.get(CREW[m.rider].id); this.clearRival(); if (!m || !rig || rig === this.g.rig) return; rig.wear(CREW[m.rider], this.g.world.snow); this.rival = new Rival(rig as Rig, this.cur!.id, this.first ? 1 : -1); this.g.world.scene.add(this.rival.holder); $<HTMLImageElement>('tagFace').src = $<HTMLImageElement>('rDot').src = `./art/${CREW[m.rider].id}.webp`; $('tagName').textContent = this.name; }
  private clearRival() { if (this.rival) { this.rival.holder.removeFromParent(); this.rival = null; } $('tag').style.opacity = '0'; $('gap').textContent = ''; $('rDot').style.left = '0'; }
  /** Side by side at the gate. */
  get lane() { return this.racing ? (this.first ? -1.5 : 1.5) : 0; }

  finish(pts: number, hoops: number) { if (!this.racing || !this.cur) return; this.tell({ done: { id: this.cur.id, time: Math.round(this.clock * 100) / 100, pts: Math.round(pts), hoops } }); this.verdict(); }
  again() { if (!this.cur) return; if (!this.link) return void this.open(); if (!this.mate) return this.lobby(); this.tell({ again: this.cur.id }); this.verdict(); this.change(); }
  /** First one down wins the race. Points get their own crown. */
  private verdict() {
    const a = this.me.done, m = this.mate, b = m?.done && m.done.id === a?.id ? m.done : null, box = $('versus'); if (!a || !this.cur) return; const key = JSON.stringify([a, b, m?.id, m?.again, this.me.again]); if (key === this.shown && box.childElementCount) return; this.shown = key; const h = document.createElement('h3'), p = document.createElement('p'), you = CREW[this.me.rider].name;
    if (!m) { h.textContent = 'You made it down'; p.textContent = 'The other player has left.'; } else if (!b) { h.textContent = 'First one down!'; p.textContent = `Your time is ${clock(a.time)}. ${this.name} is still riding.`; }
    else { const win = a.time < b.time || a.time === b.time && this.first, d = Math.abs(a.time - b.time), more = a.pts === b.pts ? null : a.pts > b.pts; h.textContent = win ? `${you} wins the race!` : `${this.name} wins the race!`; p.textContent = `${win ? 'You were' : 'You finished'} ${d.toFixed(1)} s ${win ? 'faster' : 'behind'}. ` + (more === null ? 'Points are tied.' : `Most points: ${more ? you : this.name}, ${Math.max(a.pts, b.pts).toLocaleString('en-US')} to ${Math.min(a.pts, b.pts).toLocaleString('en-US')}.`); box.classList.toggle('won', win); if (win && this.told !== -a.id) { this.told = -a.id; this.g.sound.cheer(); } }
    box.replaceChildren(h, p); const btn = $<HTMLButtonElement>('bAgain'), waiting = this.me.again === a.id; btn.textContent = !m ? 'Find a rider' : waiting ? `Waiting for ${this.name}` : m.again === a.id ? `${this.name} wants a rematch!` : 'Race again'; btn.disabled = waiting && !!m || !!m && !b;
  }

  private note = '';
  private paint(msg?: string) {
    if (msg) this.note = msg; if (!this.on || this.g.screen !== 'duo') return; const m = this.mate, c = CREW[this.g.look], set = (id: string, i: number | null, note: string) => { const e = $(id), im = e.querySelector('img')!; e.classList.toggle('none', i === null); if (i !== null) im.src = `./art/${CREW[i].id}.webp`; e.querySelector('b')!.textContent = i === null ? '?' : CREW[i].name; e.querySelector('span')!.textContent = note; };
    set('meCard', this.g.look, 'You. Tap to swap'); set('mateCard', m ? m.rider : null, m ? 'Ready to race' : 'Waiting'); const busy = !!m?.drawing, wait = !!this.cur && this.started < this.cur.id && !!m, out = !!m && !!this.cur && this.started === this.cur.id && m.ready === this.cur.id && m.done?.id !== this.cur.id; $<HTMLButtonElement>('bDuoDraw').disabled = $<HTMLButtonElement>('bDuoQuick').disabled = !m || busy || wait || out;
    $('duoMsg').textContent = (!this.link ? this.note : this.full ? 'Two riders are already racing. You can join when one leaves.' : !m ? 'Now tap Race together on the other iPad.' : wait ? `Course ready. Waiting for ${this.name}.` : out ? `${this.name} is still riding.` : busy ? `${this.name} is drawing the line.` : `${c.name} against ${this.name}. Either of you can draw the line.`);
  }

  /** Real seconds, even for frames the game skipped. */
  tick(raw: number) { if (this.racing && this.g.dropped) this.clock += raw; }
  frame(dt: number) {
    if (!this.on || !this.link) return; const g = this.g, now = performance.now();
    if (this.gone && now - this.gone > 6000) { const n = this.name; this.gone = 0; this.mate = null; this.clearRival(); if (g.screen === 'ride') g.toast({ text: `${n} left the race`, tone: 'bad' }); else if (g.screen === 'done') this.verdict(); this.change(); }
    if (this.racing && this.cur && now - this.sent > 60 && g.screen !== 'duo') { this.sent = now; this.link.send(pack(this.cur.id, now, g.along, g.score.points, g.holder, g.pivot, g.pose)); }
    const r = this.rival; if (!r) return; r.update(dt, g.drone.cam, g.phys.pos, g.phys.yaw, (x, z) => g.world.field.height(x, z)); if (r.holder.visible) g.powder(r, dt); if (r.boom) { r.boom = false; g.boom(r.holder.position, r.vx, r.vz); }
    const tag = $('tag'), at = this.v.copy(r.holder.position); at.y += r.rig.tall + .75; const far = at.distanceTo(g.drone.cam.position); at.project(g.drone.cam); const show = g.screen === 'ride' && r.holder.visible && far > 5 && Math.abs(at.x) < 1 && Math.abs(at.y) < 1 && at.z < 1; tag.style.opacity = show ? '1' : '0'; if (show) tag.style.transform = `translate(${((at.x * .5 + .5) * innerWidth).toFixed(1)}px,${((.5 - at.y * .5) * innerHeight).toFixed(1)}px) translate(-50%,-100%) scale(${clamp(16 / far, .72, 1)})`;
    if (now - this.hudT < 120) return; this.hudT = now; $('rDot').style.left = `${clamp(r.s / g.route!.length) * 100}%`; const d = Math.round(g.along - r.s), out = now - r.heard > 3000 && r.heard; $('gap').textContent = !r.heard ? '' : this.mate?.done?.id === this.cur?.id ? `${this.name} has finished` : out ? `Waiting to hear from ${this.name}` : Math.abs(d) < 4 ? `Neck and neck with ${this.name}` : d > 0 ? `1st, ${d} m ahead of ${this.name}` : `2nd, ${-d} m behind ${this.name}`; $('gap').classList.toggle('lead', d >= 4);
  }
}
