import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Quality } from '../core/quality';
import type { Build, Rider } from './crew';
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
/** Makes the same snow gear fit a broader or slimmer person, by moving the cloth out from or in toward the bones it hangs on. */
function tailor(body: THREE.Object3D, b: Build) {
  body.updateMatrixWorld(true); const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3()), limb: Record<string, [string, number]> = { uparm: ['foarm', b.arm], foarm: ['hand', b.arm], thigh: ['shin', b.leg], shin: ['foot', (b.leg + 1) / 2] };
  body.traverse((o) => {
    const m = o as THREE.SkinnedMesh; if (!m.isSkinnedMesh || !['jacket', 'pants'].includes((m.material as THREE.Material).name)) return; const { position: P, skinIndex: I, skinWeight: W } = m.geometry.attributes, p = new THREE.Vector3(), d = new THREE.Vector3(), out = new THREE.Vector3();
    const how = m.skeleton.bones.map((n) => { const k = n.name.slice(0, -1), l = limb[k]; if (n.name === 'hips' || n.name === 'spine' || n.name === 'chest') return { t: b[n.name] }; if (!l) return null; const a = at(n), e = at(body.getObjectByName(l[0] + n.name.slice(-1))!); return { a, e: e.sub(a).normalize(), k: l[1] }; });
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i); out.set(0, 0, 0); for (let j = 0; j < 4; j++) { const w = W.getComponent(i, j), h = how[I.getComponent(i, j)]; if (!w || !h) continue; if (h.t) { out.x += p.x * (h.t[0] - 1) * w; out.z += p.z * (h.t[1] - 1) * w; } else { d.copy(p).sub(h.a!); d.addScaledVector(h.e!, -d.dot(h.e!)); out.addScaledVector(d, (h.k! - 1) * w); } }
      p.add(out); P.setXYZ(i, p.x, p.y, p.z);
    }
  });
}
/** Fetches a rider's sculpt and wakes it up. */
export async function loadRig(r: Rider, q: Quality): Promise<Rig> {
  if (r.kind === 'dog') return new DogRig(await sculpt(r.model), r, q);
  const [body, head] = await Promise.all([sculpt(r.model), sculpt(r.head!), headTextures(r.head!)]); if (r.build) tailor(body, r.build); graft(body, head); return new RiderRig(body, r.build, r.move.act);
}
