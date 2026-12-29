import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Quality } from '../core/quality';
import type { Rider } from './crew';
import { DogRig } from './dog';
import { RiderRig, type Rig } from './rig';

/** Fetches a rider's sculpt and wakes it up. */
export async function loadRig(r: Rider, q: Quality): Promise<Rig> {
  const url = new URL(`models/${r.model}.json`, document.baseURI).href, res = await fetch(url); if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const [{ glb }] = await res.json() as { glb: string }[], bytes = Uint8Array.from(atob(glb), (c) => c.charCodeAt(0)), g = await new GLTFLoader().parseAsync(bytes.buffer, '');
  return r.kind === 'dog' ? new DogRig(g.scene, r, q) : new RiderRig(g.scene);
}
