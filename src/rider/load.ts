import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Quality } from '../core/quality';
import type { Rider } from './crew';
import { DogRig } from './dog';
import { headTextures } from './face';
import { RiderRig, type Rig } from './rig';

async function sculpt(name: string) {
  const url = new URL(`models/${name}.json`, document.baseURI).href, res = await fetch(url); if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const [{ glb }] = await res.json() as { glb: string }[], bytes = Uint8Array.from(atob(glb), (c) => c.charCodeAt(0)); return (await new GLTFLoader().parseAsync(bytes.buffer, '')).scene;
}
/** Puts a head on a body: the head's meshes move onto the body's own bones, and the eyes bring theirs along. */
function graft(body: THREE.Object3D, head: THREE.Object3D) {
  const bones = new Map<string, THREE.Bone>(), skins: THREE.SkinnedMesh[] = []; body.traverse((o) => { if ((o as THREE.Bone).isBone) bones.set(o.name, o as THREE.Bone); }); head.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) skins.push(o as THREE.SkinnedMesh); });
  for (const n of ['eyeL', 'eyeR']) { const e = head.getObjectByName(n) as THREE.Bone; bones.get('head')!.add(e); bones.set(n, e); }
  for (const m of skins) { const s = m.skeleton; m.bind(new THREE.Skeleton(s.bones.map((b) => bones.get(b.name)!), s.boneInverses), m.bindMatrix); body.add(m); }
}
/** Fetches a rider's sculpt and wakes it up. */
export async function loadRig(r: Rider, q: Quality): Promise<Rig> {
  if (r.kind === 'dog') return new DogRig(await sculpt(r.model), r, q);
  const [body, head] = await Promise.all([sculpt(r.model), sculpt(r.head!), headTextures(r.head!)]); graft(body, head); return new RiderRig(body);
}
