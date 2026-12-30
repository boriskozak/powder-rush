import jsQR from 'jsqr';
import makeQR from 'qrcode-generator';
import type { Bag, Link } from './link';

/** Two iPads on one Wi-Fi, connected to each other with nothing in between. Each shows a code and watches for the other's with its camera:
 *  hold them face to face and they work it out. A code holds just what the browser needs to call the other one (about 90 bytes). */
type Hello = { id: number; to: number; ufrag: string; pwd: string; print: Uint8Array; hosts: string[] };
const enc = new TextEncoder(), dec = new TextDecoder(), MAGIC = 0xa7, PORT = 9;

export function squeeze(h: Hello): Uint8Array {
  const o: number[] = [MAGIC], n32 = (v: number) => o.push(v >>> 24, v >>> 16 & 255, v >>> 8 & 255, v & 255), str = (s: string) => { const b = enc.encode(s); o.push(b.length, ...b); }; n32(h.id); n32(h.to); str(h.ufrag); str(h.pwd); o.push(...h.print);
  for (const s of h.hosts) { const i = s.lastIndexOf(' '), ip = s.slice(0, i), port = +s.slice(i + 1); let b: number[] | null = null, k = 0;
    if (/^\d+(\.\d+){3}$/.test(ip)) { k = 4; b = ip.split('.').map(Number); } else if (/^[0-9a-f-]{36}\.local$/i.test(ip)) { k = 1; b = ip.slice(0, 36).replace(/-/g, '').match(/../g)!.map((x) => parseInt(x, 16)); } else if (ip.includes(':') && !ip.includes('.')) { const [l, r = ''] = ip.split('::'), a = l ? l.split(':') : [], c = r ? r.split(':') : [], w = ip.includes('::') ? [...a, ...Array(Math.max(0, 8 - a.length - c.length)).fill('0'), ...c] : a; if (w.length === 8) { k = 6; b = w.flatMap((x) => { const v = parseInt(x, 16); return [v >> 8, v & 255]; }); } }
    if (b) o.push(k, ...b, port >> 8, port & 255); }
  return new Uint8Array(o);
}
export function unsqueeze(b: Uint8Array): Hello | null {
  try {
    let i = 0; const take = (n: number) => { if (i + n > b.length) throw 0; i += n; return b.slice(i - n, i); }, n32 = () => take(4).reduce((a, v) => a * 256 + v, 0), str = () => dec.decode(take(take(1)[0])), hex = (x: Uint8Array) => [...x].map((v) => v.toString(16).padStart(2, '0')).join('');
    if (take(1)[0] !== MAGIC) return null; const h: Hello = { id: n32(), to: n32(), ufrag: str(), pwd: str(), print: take(32), hosts: [] }; if (!/^[\w+/-]{3,64}$/.test(h.ufrag) || !/^[\w+/-]{20,128}$/.test(h.pwd)) return null;
    while (i < b.length) { const k = take(1)[0]; let ip = ''; if (k === 4) ip = take(4).join('.'); else if (k === 1) { const x = hex(take(16)); ip = `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}.local`; } else if (k === 6) ip = hex(take(16)).match(/..../g)!.join(':'); else throw 0; const p = take(2); h.hosts.push(`${ip} ${p[0] * 256 + p[1]}`); }
    return h;
  } catch { return null; }
}
/** The part of a call description that differs between devices is in the code; the rest is always the same. */
export const describe = (h: Hello) => ['v=0', `o=- ${h.id} 2 IN IP4 127.0.0.1`, 's=-', 't=0 0', 'a=group:BUNDLE 0', 'a=msid-semantic: WMS', `m=application ${PORT} UDP/DTLS/SCTP webrtc-datachannel`, 'c=IN IP4 0.0.0.0', ...h.hosts.map((s, i) => `a=candidate:${i + 1} 1 udp ${2113937151 - i * 256} ${s} typ host generation 0`), `a=ice-ufrag:${h.ufrag}`, `a=ice-pwd:${h.pwd}`, `a=fingerprint:sha-256 ${[...h.print].map((v) => v.toString(16).padStart(2, '0').toUpperCase()).join(':')}`, `a=setup:${h.to ? 'active' : 'actpass'}`, 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144', ''].join('\r\n');
function read(sdp: string, id: number, to: number): Hello | null {
  const one = (k: string) => sdp.match(new RegExp(`^a=${k}:(.+?)\\s*$`, 'm'))?.[1] ?? '', fp = one('fingerprint').match(/^sha-256 ([0-9A-F:]{95})$/i); if (!fp) return null;
  const rank = (s: string) => (s.includes('.local') ? 1 : s.includes(':') ? 2 : 0), all = [...sdp.matchAll(/^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/gim)].map((m) => `${m[1]} ${m[2]}`).filter((s) => !/^(127\.|169\.254|::1|fe80)/i.test(s));
  return { id, to, ufrag: one('ice-ufrag'), pwd: one('ice-pwd'), print: new Uint8Array(fp[1].split(':').map((x) => parseInt(x, 16))), hosts: [...new Set(all)].sort((a, b) => rank(a) - rank(b)).slice(0, 4) };
}

export type Step = 'camera' | 'look' | 'shown' | 'joining' | 'slow' | 'nocamera';
export interface Panel { code: HTMLCanvasElement; video: HTMLVideoElement; say(s: Step): void }
const rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] >>> 1 || 1, nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const canDirect = () => typeof RTCPeerConnection === 'function' && !!navigator.mediaDevices?.getUserMedia;

let live: { link: Link; ok: () => boolean } | null = null;
/** Pairs, then hands back the connection. If the two are still connected from an earlier race, there is nothing to scan. */
export class Pairing {
  private pc!: RTCPeerConnection; private state!: RTCDataChannel; private fast!: RTCDataChannel; private id = 0; private peer = 0; private role: 'open' | 'answered' | 'joining' = 'open'; private over = false; private stream: MediaStream | null = null; private back = false; private busy = false; private since = 0; private done!: (l: Link | null) => void;
  constructor(private p: Panel) {}
  static get kept() { return live?.ok() ? live.link : null; }
  start(): Promise<Link | null> { return new Promise((r) => { this.done = r; void this.go(); }); }
  stop() { if (this.over) return; this.end(null); this.pc?.close(); }
  async flip() { this.back = !this.back; await this.camera(); }
  private end(l: Link | null) { this.over = true; this.stream?.getTracks().forEach((t) => t.stop()); this.p.video.srcObject = null; this.done(l); }

  private async camera() {
    this.stream?.getTracks().forEach((t) => t.stop()); const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: this.back ? 'environment' : 'user', width: { ideal: 1280 }, height: { ideal: 960 } } }); if (this.over) return s.getTracks().forEach((t) => t.stop());
    this.stream = s; const v = this.p.video; v.muted = true; v.playsInline = true; v.srcObject = s; v.classList.toggle('back', this.back); await v.play().catch(() => {});
  }
  private async go() {
    // camera first: Safari only lets a page use the Wi-Fi address once the camera is allowed
    this.p.say('camera'); try { await this.camera(); } catch (e) { console.warn('camera', e); if (!this.over) this.p.say('nocamera'); return; } if (this.over) return;
    await this.fresh(); void this.watch();
  }
  /** A new code, open to anyone. */
  private async fresh() { this.role = 'open'; this.peer = 0; this.id = rnd(); this.dial(); await this.pc.setLocalDescription(await this.pc.createOffer()); await this.show(0); this.p.say('look'); }
  private dial() {
    this.pc?.close(); const pc = this.pc = new RTCPeerConnection({ iceServers: [] }); this.state = pc.createDataChannel('state', { negotiated: true, id: 0 }); this.fast = pc.createDataChannel('live', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
    const open = () => { if (this.pc === pc && !this.over && this.state.readyState === 'open' && this.fast.readyState === 'open') this.ready(); }; this.state.onopen = this.fast.onopen = open;
  }
  private async show(to: number) {
    const pc = this.pc; for (let t = 0; t < 25 && pc.iceGatheringState !== 'complete'; t++) await nap(80); if (pc !== this.pc || this.over) return; const h = read(pc.localDescription!.sdp, this.id, to); if (!h) return; const bytes = squeeze(h);
    const q = makeQR(0, 'L'); q.addData(String.fromCharCode(...bytes), 'Byte'); q.make(); const n = q.getModuleCount(), k = 12, m = 3, c = this.p.code, x = c.getContext('2d')!; c.width = c.height = (n + m * 2) * k; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000'; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect((j + m) * k, (i + m) * k, k, k);
  }
  private async watch() {
    const v = this.p.video, c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true })!; let zoom = 0;
    while (!this.over) {
      await nap(70); if (this.role === 'joining' && performance.now() - this.since > 12000) { this.p.say('slow'); await nap(2500); if (!this.over) await this.fresh(); continue; } if (this.over || this.busy || !v.videoWidth) continue;
      // the whole picture, then the middle of it, so near and far codes both read
      zoom ^= 1; const s = Math.min(v.videoWidth, v.videoHeight) * .6, w = zoom ? v.videoWidth : s, hh = zoom ? v.videoHeight : s, f = Math.min(1, 800 / Math.max(w, hh)); c.width = Math.round(w * f); c.height = Math.round(hh * f); x.drawImage(v, (v.videoWidth - w) / 2, (v.videoHeight - hh) / 2, w, hh, 0, 0, c.width, c.height);
      const d = x.getImageData(0, 0, c.width, c.height), got = jsQR(d.data, d.width, d.height, { inversionAttempts: 'dontInvert' }), h = got && unsqueeze(new Uint8Array(got.binaryData)); if (h) { this.busy = true; try { await this.meet(h); } catch (e) { console.warn('pairing', e); if (!this.over) await this.fresh().catch(() => {}); } this.busy = false; }
    }
  }
  /** Both screens start the same, so the lower number makes the call and the higher one answers. */
  private async meet(h: Hello) {
    if (h.id === this.id || this.over) return;
    if (h.to) { if (h.to !== this.id || this.role !== 'open') return; this.role = 'joining'; this.peer = h.id; this.since = performance.now(); this.p.say('joining'); await this.pc.setRemoteDescription({ type: 'answer', sdp: describe(h) }); return; }
    if (this.role !== 'open') { if (h.id === this.peer) { if (this.pc.connectionState !== 'failed') return; } await this.fresh(); }
    if (h.id > this.id) return; // they will answer ours
    this.dial(); this.role = 'answered'; this.peer = h.id; await this.pc.setRemoteDescription({ type: 'offer', sdp: describe(h) }); await this.pc.setLocalDescription(await this.pc.createAnswer()); await this.show(h.id); this.p.say('shown');
  }

  private ready() {
    const { pc, state, fast } = this, bag: Bag = {}, quiet = () => {}, me = String(this.id), them = String(this.peer); let theirs: Bag = {}, shut = false;
    const link: Link = {
      id: me, set: (p) => { for (const [k, v] of Object.entries(p)) if (v === null || v === undefined) delete bag[k]; else bag[k] = v; if (state.readyState === 'open') state.send(JSON.stringify(bag)); }, send: (v) => { if (fast.readyState === 'open' && fast.bufferedAmount < 4000) fast.send(JSON.stringify(v)); }, mates: () => [{ id: them, bag: theirs }], onChange: quiet, onLive: quiet, onLost: quiet,
      leave: () => { link.onChange = link.onLive = link.onLost = quiet; for (const k in bag) delete bag[k]; if (state.readyState === 'open') state.send('{}'); }, // stay connected for the next race
    };
    const lost = () => { if (shut) return; shut = true; live = null; theirs = {}; pc.close(); link.onLost(); }, parse = (d: unknown) => { try { return typeof d === 'string' && d.length < 20000 ? JSON.parse(d) : null; } catch { return null; } };
    state.onmessage = (e) => { const v = parse(e.data); if (v && typeof v === 'object' && !Array.isArray(v)) { theirs = v; link.onChange(); } }; fast.onmessage = (e) => link.onLive(them, parse(e.data)); state.onclose = lost; pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') lost(); }; addEventListener('pagehide', () => pc.close());
    live = { link, ok: () => !shut && state.readyState === 'open' }; this.end(link);
  }
}
