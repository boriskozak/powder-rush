import * as THREE from 'three';
import { atmospheric } from '../render/atmosphere';
import type { Look } from './look';

/** Faces, eyes and hair. The shapes come from CC0 MakeHuman assets (tools/bake/avatars.mjs, heads.py); the look is ours. */
export const HEAD_PARTS = new Set(['skin', 'eyes', 'lashes', 'brows', 'mouth', 'hair']);
const maps = new Map<string, THREE.Texture>();
export async function headTextures(who: string) {
  const L = new THREE.TextureLoader(); await Promise.all([`${who}_skin`, `${who}_eyes`, `${who}_lashes`, `${who}_brows`, hairOf(who)].map(async (n) => {
    if (maps.has(n)) return; const t = await L.loadAsync(new URL(`textures/${n}.webp`, document.baseURI).href); t.flipY = false; t.anisotropy = 8; t.colorSpace = /skin|eyes/.test(n) ? THREE.SRGBColorSpace : THREE.NoColorSpace; maps.set(n, t);
  }));
}
const hairOf = (who: string) => who === 'boris' ? 'hair_short' : 'hair';
const lin = (c: string) => new THREE.Color(c);

export function dressHead(part: string, l: Look): THREE.Material {
  const who = l.name.toLowerCase(), map = part === 'hair' ? maps.get(hairOf(who))! : maps.get(`${who}_${part}`) ?? null;
  const P: Record<string, THREE.MeshPhysicalMaterialParameters> = {
    skin: { map, roughness: .56, sheen: .35, sheenRoughness: .45, sheenColor: lin('#ff9a78') }, eyes: { map, roughness: .16, clearcoat: 1, clearcoatRoughness: .02 }, mouth: { roughness: .75, specularIntensity: .2 },
    lashes: { map, transparent: true, depthWrite: false, roughness: .8, side: THREE.DoubleSide }, brows: { map, transparent: true, depthWrite: false, roughness: .8 }, hair: { map, alphaTest: .42, roughness: .44, side: THREE.DoubleSide, specularIntensity: .6 },
  };
  const paint: Record<string, string> = {
    skin: `float X = abs(B.x), fr = smoothstep(0.03, 0.06, B.z); c *= vec3(0.80, 0.735, 0.76); c = mix(c, c * vec3(1.10, 0.62, 0.60), smoothstep(0.034, 0.004, length(vec2(X - 0.046, (B.y - 1.566) * 1.2))) * 0.55 * fr); { float ly = B.y - ${(l.lipY ?? 1.5335).toFixed(4)}, w = X / 0.027; vec3 lc = ${l.lips ? `mix(c, cL * (0.45 + 0.9 * dot(c, vec3(0.4))), ${l.lips[1].toFixed(2)})` : 'c * vec3(0.98, 0.60, 0.60)'}; c = mix(c, lc, smoothstep(0.0095, 0.004, abs(ly)) * smoothstep(1.0, 0.7, w) * smoothstep(0.07, 0.09, B.z) * ${l.lips ? '1.0' : '0.6'}); }
      c = mix(c, c * vec3(1.05, 0.82, 0.76), smoothstep(0.013, 0.002, length(vec2(X, B.y - 1.572))) * 0.45 * fr);
      c *= mix(0.55, 1.0, smoothstep(1.692, 1.655, B.y)) * mix(0.60, 1.0, smoothstep(1.47, 1.525, B.y + 0.25 * max(0.0, B.z - 0.06)));`,
    eyes: `${l.greyEyes ? `{ float g0 = dot(c, vec3(0.3, 0.5, 0.2)); c = mix(vec3(g0), c, 0.45); }` : ''} c *= mix(0.50, 1.25, smoothstep(1.617, 1.603, B.y)); vec2 g = vec2(abs(B.x + 0.004) - 0.0335, B.y - 1.6095); c += smoothstep(0.0030, 0.0018, length(g)) * 1.6;`, mouth: 'c = vUvH.x > 0.5 ? vec3(0.42, 0.10, 0.09) : vec3(0.62, 0.58, 0.53); c *= smoothstep(0.045, 0.085, B.z) * mix(0.12, 1.0, smoothstep(0.0165, 0.0105, abs(B.x)));',
    lashes: 'float a0 = diffuseColor.a; c = cC * 0.10; diffuseColor.a = a0 * 0.85;', brows: `float a0 = diffuseColor.a; c = cA * ${(l.brow ?? .42).toFixed(2)}; diffuseColor.a = min(1.0, a0 * 1.05);`,
    hair: `float lum = c.r * 2.0; c = mix(cA, cB, smoothstep(1.52, 1.18, B.y) * 0.85 + (lum - 1.0) * 0.18) * (0.42 + 0.62 * lum) * mix(0.62, 1.0, smoothstep(1.60, 1.50, B.y)); if (!gl_FrontFacing) c *= 0.55;`,
  };
  return atmospheric(new THREE.MeshPhysicalMaterial(P[part]), (s) => {
    Object.assign(s.uniforms, { cA: { value: lin(l.hair) }, cB: { value: lin(l.hairTip) }, cC: { value: lin('#2a1a12') }, cL: { value: lin(l.lips?.[0] ?? '#c06060') } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind; varying vec2 vUvH; attribute vec2 uv;'.replace(' attribute vec2 uv;', '')).replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position; vUvH = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind; varying vec2 vUvH; uniform vec3 cA, cB, cC, cL;').replace('#include <map_fragment>', `#include <map_fragment>\n{ vec3 B = vBind, c = diffuseColor.rgb; ${paint[part]} diffuseColor.rgb = c; }`);
    // light seeps through skin and turns the shadow edge warm instead of grey
    if (part === 'skin') s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= vec3(1.10, 0.98, 0.93); reflectedLight.directDiffuse += diffuseColor.rgb * gSunLit * vec3(0.055, 0.016, 0.008);');
  }, 'head-' + part + (l.lips ? '-' + who : ''));
}
