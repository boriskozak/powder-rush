// Developer viewfinder: /lab.html#x,y,z,tx,ty,tz,fov,mood renders one frame.
import * as THREE from 'three';
import { World } from './world/world'; import { Post } from './render/post'; import { quality } from './core/quality'; import { MOODS, U } from './render/atmosphere';
(async () => {
  const r = new THREE.WebGLRenderer({ antialias: false }); document.body.append(r.domElement); r.setSize(innerWidth, innerHeight); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.outputColorSpace = THREE.LinearSRGBColorSpace;
  const q = quality((new URLSearchParams(location.search).get('q') as 'high') ?? 'high'), w = await World.load(r, q, () => {}), post = new Post(r, q); post.setSize(innerWidth, innerHeight);
  (window as any).shot = (p: number[], fov: number, mood: number) => {
    if (w.mood !== MOODS[mood]) w.setMood(MOODS[mood]);
    const cam = new THREE.PerspectiveCamera(fov, innerWidth / innerHeight, .3, 16000), g = (x: number, y: number, z: number) => new THREE.Vector3(x, w.field.height(x, z) + y, z);
    cam.position.copy(g(p[0], p[1], p[2])); const t = g(p[3], p[4], p[5]); cam.lookAt(t); U.uTime.value = 3; const d = cam.position.distanceTo(t);
    w.update(cam, d < 200 ? cam.position.clone().lerp(t, .5) : t, d < 200 ? 90 : 160, d < 200 ? .5 : 2);
    post.final.uniforms.exposure.value = w.mood.exposure; post.final.uniforms.fade.value = 1; post.render(w.scene, cam); return r.info.render.triangles;
  };
  (window as any).ready = true;
})().catch((e) => { console.error(e); (window as any).ready = 'fail'; });
