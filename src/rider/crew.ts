import type { BoardLook, Look } from './look';
import type { SuperMove } from './physics';

/** Everyone you can ride as. Swap a name, an outfit or a signature move here and the whole game follows. */
export interface Rider { id: string; name: string; kind: 'kid' | 'dog'; line: string; model: string; head?: string; move: SuperMove; look?: Look; coat?: Coat; voice: 'kid' | 'big' | 'small' | 'mid' }
export interface Coat extends BoardLook { fur: string; pale: string; ear: string; iris: string; nose: string; scarf: string; dots: string; vest: string; trim: string; length: number; density: number; shag: number; iris2?: string; merle?: boolean; cream?: boolean; eyeAt: [number, number, number, number]; size: number; gloss: number; legY: number; boardScale: number; pivot: number; head: number }

const board = (boardA: string, boardB: string, boardC: string) => ({ boardA, boardB, boardC });
export const CREW: Rider[] = [
  { id: 'cleo', name: 'Cleo', kind: 'kid', line: 'Goes big, lands clean', model: 'rider', head: 'cleo', voice: 'kid', move: { name: 'Triple backflip', flips: 3, spins: 0, rolls: 0 },
    look: { name: 'Cleo', jacket: '#a5141f', yoke: '#8c0f1a', accent: '#ffe9cf', pants: '#23303f', helmet: '#f6f1e6', boots: '#23282c', gaiter: '#ffb52e', hair: '#7d5232', hairTip: '#c8955a', skin: '#eab893', eye: '#5a3a22', lensA: '#ff9a2e', lensB: '#e0204f', ...board('#a5141f', '#ffb52e', '#fff3dc'), floral: false } },
  { id: 'lila', name: 'Lila', kind: 'kid', line: 'All spin, all style', model: 'rider', head: 'lila', voice: 'kid', move: { name: 'Double cork 1080', flips: 2, spins: 3, rolls: 0 },
    look: { name: 'Lila', jacket: '#d3214a', yoke: '#7a1238', accent: '#fff1f4', pants: '#2b2350', helmet: '#7d5fe0', boots: '#efe9f5', gaiter: '#2ec4b6', hair: '#3a2216', hairTip: '#6d4227', skin: '#dda67e', eye: '#3d2415', lensA: '#25d0c4', lensB: '#5a35e8', ...board('#3a2a78', '#ff5f7a', '#f3ecff'), floral: true } },
  { id: 'george', name: 'George', kind: 'dog', line: 'Top speed, good boy', model: 'george', voice: 'big', move: { name: 'Triple frontflip', flips: -3, spins: 0, rolls: 0 },
    coat: { name: 'George', cream: true, fur: '#cfa57e', pale: '#f0e2c6', ear: '#bd9763', iris: '#2c180e', nose: '#9a6257', scarf: '#d3302f', dots: '#fff1dc', vest: '#1f4a78', trim: '#ffc247', length: .033, density: 330, shag: .5, eyeAt: [0.3968, 0.6307, 0.0426, 0.0136], size: 1.06, gloss: .3, legY: .27, boardScale: 1, pivot: .42, head: 1.04, ...board('#1f4a78', '#ffc247', '#fff3dc') } },
  { id: 'ruby', name: 'Ruby', kind: 'dog', line: 'Low, long and fearless', model: 'ruby', voice: 'small', move: { name: 'Sausage roll', flips: 0, spins: 0, rolls: 5 },
    coat: { name: 'Ruby', fur: '#0c0c0e', pale: '#131214', ear: '#0a0a0c', iris: '#331c0e', nose: '#0b0909', scarf: '#ff4f7b', dots: '#fff1f4', vest: '#e21f4a', trim: '#ffe27a', length: .0062, density: 760, shag: 0, eyeAt: [0.382, 0.375, 0.0313, 0.0109], size: 1.28, gloss: 1.0, legY: .115, boardScale: .82, pivot: .26, head: 1.08, ...board('#a3123a', '#ffd34d', '#fff1f4') } },
  { id: 'mo', name: 'Mo', kind: 'dog', line: 'Blue eye, zero brakes', model: 'mo', voice: 'mid', move: { name: 'Fluff tornado', flips: 1, spins: 5, rolls: 0 },
    coat: { name: 'Mo', merle: true, iris2: '#a9cfe6', fur: '#eeeae2', pale: '#fffdf6', ear: '#26262a', iris: '#6a4a22', nose: '#100d0d', scarf: '#12897d', dots: '#ffffff', vest: '#3b2f86', trim: '#ff8a3d', length: .036, density: 300, shag: .8, eyeAt: [0.3586, 0.5559, 0.0339, 0.0123], size: 1.08, gloss: .12, legY: .22, boardScale: 1, pivot: .40, head: 1.04, ...board('#3b2f86', '#ff8a3d', '#f3f0ff') } },
];
