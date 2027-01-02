import * as THREE from 'three';
import { Heightfield } from './heightfield';
import { SunBaker, Terrain } from './terrain';
import { Forest } from './forest';
import { Sky } from './sky';
import { MOODS, setMood, U, type Mood } from '../render/atmosphere';
import type { Quality } from '../core/quality';

const url = (p: string) => new URL(p, document.baseURI).href;

// three rotates its five shadow samples per pixel, which shows as a screen-door pattern on bright snow. A fixed rotation reads as a clean soft edge at the same cost.
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace('float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;', 'float phi = 0.6;');

/** Owns everything that stands on the mountain and the light that falls on it. */
export class World {
  readonly scene = new THREE.Scene(); readonly sun = new THREE.DirectionalLight(0xffffff, 1);
  mood: Mood = MOODS[0];
  private constructor(readonly field: Heightfield, readonly terrain: Terrain, readonly forest: Forest, readonly sky: Sky, private baker: SunBaker, private renderer: THREE.WebGLRenderer, readonly noise: THREE.Texture, readonly snow: THREE.Texture) {
    this.scene.add(sky.dome, terrain.group, forest.group, sky.clouds, this.sun, this.sun.target);
    const s = this.sun.shadow; this.sun.castShadow = true; s.camera.near = 1; s.camera.far = 420; s.bias = -0.00035; s.normalBias = .03; s.radius = 1.25;
  }

  static async load(renderer: THREE.WebGLRenderer, q: Quality, progress: (f: number, what: string) => void) {
    let done = 0; const total = 11, tick = (w: string) => progress(++done / total * .8, w);
    const bin = async (p: string) => { const r = await fetch(url(p)); if (!r.ok) throw new Error(`${p}: ${r.status}`); const b = await r.arrayBuffer(); tick('Shaping the mountain'); return b; };
    const L = new THREE.TextureLoader(), an = Math.min(q.aniso, renderer.capabilities.getMaxAnisotropy());
    const tex = async (p: string, wrap: boolean, srgb = false, flip = false) => {
      const t = await L.loadAsync(url(p)); t.flipY = flip; t.wrapS = t.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = /noise|mask|vista/.test(p) ? 1 : an; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true; tick('Laying down fresh snow'); return t;
    };
    const [hp, hv, normal, mask, vistaNormal, snow, wind, rock, noise, branch] = await Promise.all([
      bin('terrain/height.png'), bin('terrain/vista.png'), tex('terrain/normal.jpg', false), tex('terrain/mask.jpg', false), tex('terrain/vista_normal.jpg', false),
      tex('textures/snow.jpg', true), tex('textures/wind.jpg', true), tex('textures/rock.jpg', true), tex('textures/noise.jpg', true), tex('textures/branch.png', false, true),
    ]);
    const pause = () => new Promise((r) => setTimeout(r, 0));
    U.uNoise.value = U.uSkyNoise.value = noise;
    const field = new Heightfield(hp, hv); progress(.84, 'Planting the forest'); await pause();
    const terrain = new Terrain(field, { normal, mask, vistaNormal, snow, wind, rock, noise }, q);
    const forest = new Forest(renderer, field, branch, rock, q); progress(.93, 'Waiting for the light'); await pause();
    const w = new World(field, terrain, forest, new Sky(renderer, field.vistaTex), new SunBaker(renderer, field, q.tier === 'low' || q.tier === 'medium', q.tier === 'low'), renderer, noise, snow);
    w.sun.shadow.mapSize.set(q.shadowSize, q.shadowSize); w.setMood(MOODS[0]);
    return w;
  }

  setMood(m: Mood) {
    this.mood = m; setMood(m); this.sun.color.setRGB(...m.sun); this.sun.intensity = m.sunPower;
    this.scene.environmentIntensity = m.ambient; this.sky.bakeEnvironment(this.scene); this.rebakeSun();
  }
  rebakeSun() { this.baker.bake(this.forest.drawShadows); }

  /** Moves detail, live shadows and full trees to where the camera is looking. */
  update(cam: THREE.PerspectiveCamera, focus: THREE.Vector3, shadowRadius: number, cell: number) {
    cam.updateMatrixWorld(); U.uInvView.value.copy(cam.matrixWorld); U.uCam.value.setFromMatrixPosition(cam.matrixWorld); const up = Math.max(U.uCam.value.y, -900); U.uLow.value.set(.00016 * Math.exp(-.00165 * up), .0011 * Math.exp(-.0075 * Math.min(900, Math.max(-100, up + 60)))).multiplyScalar(U.uHaze.value);
    this.terrain.focus(focus.x, focus.z, cell); this.forest.update(U.uCam.value);
    this.sky.dome.position.copy(U.uCam.value);
    // Snap the shadow box to its own texels so edges do not crawl.
    const c = this.sun.shadow.camera, R = shadowRadius, L = U.uSunDir.value; c.left = c.bottom = -R; c.right = c.top = R; c.updateProjectionMatrix();
    const x = new THREE.Vector3(0, 1, 0).cross(L).normalize(), y = new THREE.Vector3().crossVectors(L, x), t = 2 * R / this.sun.shadow.mapSize.x;
    const a = Math.round(focus.dot(x) / t) * t, b = Math.round(focus.dot(y) / t) * t, d = focus.dot(L);
    this.sun.target.position.set(0, 0, 0).addScaledVector(x, a).addScaledVector(y, b).addScaledVector(L, d); this.sun.position.copy(this.sun.target.position).addScaledVector(L, 210);
    this.sun.target.updateMatrixWorld(); U.uNear.value.set(focus.x, focus.y, focus.z, R);
  }
  dispose() { void this.renderer; }
}
