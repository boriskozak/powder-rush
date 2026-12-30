import { canDirect } from './direct';

/** Two screens talking. Everyone keeps one small object the others can read (`set`), plus a fast stream of positions (`send`).
 *  Nothing here is trusted: whoever reads it checks every value. */
export type Bag = Record<string, unknown>;
export interface Mate { id: string; bag: Bag }
export interface Link { readonly id: string; set(patch: Bag): void; send(live: number[]): void; mates(): Mate[]; onChange: () => void; onLive: (id: string, live: unknown) => void; onLost: () => void; leave(): void }

interface Peer { peer: string; sameTab: boolean; kind: string; presence: Bag }
interface Lobby { presence(p: Bag): Promise<void>; peers(): readonly Peer[]; onPeers(f: (c: { joined: readonly Peer[]; updated: readonly Peer[] }) => void, e?: () => void): () => void; connected(): boolean }
const claude = () => (globalThis as { claude?: { use(n: string): Promise<unknown> } }).claude;
let lobby: Promise<Lobby | null> | undefined;
/** Asked for once at start-up: the answer can take a while when racing isn't available. */
export const findLobby = () => lobby ??= (async () => { try { return (await claude()?.use('room') as Lobby | null | undefined) ?? null; } catch { return null; } })();
const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The live room of the page this game is served from: everyone signed in who has it open. Only those who tapped "Race together" fill in their object. */
async function roomLink(): Promise<Link | null> {
  const l = await findLobby(); if (!l) return null; let me = ''; for (let i = 0; i < 80 && !me; i++) { me = l.connected() ? l.peers().find((p) => p.sameTab)?.peer ?? '' : ''; if (!me) await nap(100); } if (!me) return null;
  const quiet = () => {}, used = new Set<string>(), put = (p: Bag) => { Object.keys(p).forEach((k) => used.add(k)); l.presence(p).catch(quiet); }, link: Link = {
    id: me, set: put, send: (live) => put({ live }), onChange: quiet, onLive: quiet, onLost: quiet,
    mates: () => l.peers().filter((p) => !p.sameTab && p.kind === 'viewer').map((p) => ({ id: p.peer, bag: p.presence })), leave: () => { off(); put(Object.fromEntries([...used].map((k) => [k, null]))); },
  };
  const off = l.onPeers((c) => { for (const p of [...c.joined, ...c.updated]) if (!p.sameTab && p.presence.live) link.onLive(p.peer, p.presence.live); link.onChange(); }, () => link.onLost());
  return link;
}

/** Two tabs of one browser, for testing: open the game twice with ?link=tabs. */
function tabLink(name: string): Link {
  const ch = new BroadcastChannel(name), id = Math.random().toString(36).slice(2, 10), all = new Map<string, Mate>(), bag: Bag = {}, post = (m: object) => ch.postMessage({ id, ...m });
  const link: Link = { id, set: (p) => { for (const [k, v] of Object.entries(p)) if (v === null) delete bag[k]; else bag[k] = v; post({ bag }); }, send: (live) => post({ live }), mates: () => [...all.values()], onChange() {}, onLive() {}, onLost() {}, leave() { post({ bye: 1 }); ch.close(); } };
  ch.onmessage = ({ data: d }) => { if (d.hi) post({ bag }); if (d.bye) { all.delete(d.id); link.onChange(); } if (d.bag) { all.set(d.id, { id: d.id, bag: d.bag }); link.onChange(); } if (d.live) link.onLive(d.id, d.live); };
  addEventListener('pagehide', () => post({ bye: 1 })); post({ hi: 1 }); return link;
}
/** How this page can reach another screen: tabs (testing), the host's live room, straight to the other device, or not at all. */
export const route = (): 'tabs' | 'room' | 'direct' | 'none' => (new URLSearchParams(location.search).get('link') === 'tabs' ? 'tabs' : claude() ? 'room' : canDirect() ? 'direct' : 'none');
export const openLink = (name: string): Promise<Link | null> => { const r = route(); return r === 'tabs' ? Promise.resolve(tabLink(name)) : r === 'room' ? roomLink().catch(() => null) : Promise.resolve(null); };
