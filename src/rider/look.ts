import * as THREE from 'three';
import { atmospheric } from '../render/atmosphere';

export interface Look { name: string; jacket: string; yoke: string; accent: string; pants: string; helmet: string; boots: string; gaiter: string; hair: string; hairTip: string; skin: string; eye: string; lensA: string; lensB: string; boardA: string; boardB: string; boardC: string; floral: boolean; sequins?: boolean; tux?: boolean; lips?: [string, number]; lipY?: number; brow?: number; grin?: number; lid?: number; teeth?: number; greyEyes?: boolean }
/** How much snow is stuck to the riders right now. */
export const SNOWED = { uCake: { value: 0 } };
const lin = (c: string) => new THREE.Color(c);

export type BoardLook = Pick<Look, 'name' | 'boardA' | 'boardB' | 'boardC'>;
export function boardArt(l: BoardLook, base: boolean) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 224; const g = c.getContext('2d')!;
  g.fillStyle = base ? l.boardB : l.boardA; g.fillRect(0, 0, 1024, 224);
  if (base) {
    g.save(); g.translate(512, 116); g.fillStyle = l.boardC; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '190px Shrikhand, Georgia, serif'; g.fillText(l.name, 0, 0, 760); g.restore();
    g.fillStyle = l.boardA; for (const s of [0, 1]) for (let i = 0; i < 4; i++) g.fillRect(s ? 1024 - 40 - i * 34 : 22 + i * 34, 0, 16, 224);
  } else {
    // layered ridgelines running tip to tail under a low sun
    g.fillStyle = l.boardB; g.beginPath(); g.arc(300, 112, 92, 0, 7); g.fill(); g.fillStyle = l.boardA; for (let i = 0; i < 5; i++) g.fillRect(200, 118 + i * 17, 200, 3 + i * 2);
    [[l.boardC, .55, 60, 7], [l.boardB, .85, 118, 3.1], [l.boardC, 1, 176, 5.3]].forEach(([col, a, y, f]) => { g.globalAlpha = a as number; g.fillStyle = col as string; g.beginPath(); g.moveTo(0, 224); for (let x = 0; x <= 1024; x += 8) { const q = x / 1024 * 6.28 * (f as number); g.lineTo(x, (y as number) + Math.sin(q) * 15 + Math.sin(q * 2.3 + 1) * 9 + Math.abs(Math.sin(q * .7)) * -20); } g.lineTo(1024, 224); g.fill(); g.globalAlpha = 1; });
    g.fillStyle = l.boardA; g.font = '58px Shrikhand, Georgia, serif'; g.textAlign = 'center'; g.fillText('Powder Rush', 742, 84);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = false; return t;
}

const FLORAL = `{ vec2 fp = B.z > 0.0 ? B.xy : B.xy + 3.7; for (int k = 0; k < 2; k++) { float sc = k == 0 ? 21.0 : 34.0; vec2 g = fp * sc + float(k) * 7.3, id = floor(g), h = fract(sin(vec2(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)))) * 43758.5);
      vec2 o = (fract(g) - 0.5 - (h - 0.5) * 0.34); float an = atan(o.y, o.x) + h.x * 6.28, r = length(o), pet = 0.17 + 0.13 * abs(cos(an * 2.5)); vec3 fc = h.y < 0.45 ? vec3(0.95, 0.88, 0.86) : h.y < 0.75 ? vec3(0.98, 0.52, 0.20) : vec3(0.16, 0.30, 0.42);
      if (h.x > (k == 0 ? 0.25 : 0.5)) { c = mix(c, fc, S((pet - r) / sc)); c = mix(c, vec3(0.92, 0.62, 0.10), S((0.07 - r) / sc)); }
      else { float lf = max(abs(o.x * cos(h.y * 6.0) + o.y * sin(h.y * 6.0)) * 3.0, abs(o.y * cos(h.y * 6.0) - o.x * sin(h.y * 6.0))); c = mix(c, vec3(0.05, 0.16, 0.12), S((0.15 - lf) / sc)); } } }`;

// a dinner jacket, as far as a snow jacket can be one: shirt front, satin lapels, studs, bow tie and a pocket square
const TUX = ` if (B.z > 0.0) { c = arm > -0.215 ? cB : cA; float v = (B.y - 1.135) * 0.36, sh = v - X; c = mix(c, cB * 1.6 + 0.012, S(0.042 - abs(sh + 0.030)) * S(B.y - 1.135)); c = mix(c, vec3(0.86, 0.85, 0.82) * (0.93 + 0.07 * step(0.5, fract(X * 55.0))), S(sh) * S(B.y - 1.135));
      if (sh > 0.0) c = mix(c, vec3(0.02), S(0.0062 - length(vec2(B.x, fract((B.y - 1.19) * 15.0) / 15.0 - 0.033)))); c = mix(c, vec3(0.05), S(0.0105 - length(vec2(B.x, B.y - 1.10))));
      float bow = (0.011 + X * 0.36) - abs(B.y - 1.405); c = mix(c, vec3(0.014), S(bow) * S(0.066 - X)); c = mix(c, vec3(0.05), S(0.0115 - X) * S(0.0125 - abs(B.y - 1.405)));
      c = mix(c, vec3(0.86, 0.85, 0.82), S(0.021 - abs(B.x - 0.125)) * S(B.y - 1.262) * S(1.285 + 0.6 * abs(B.x - 0.125) - B.y)); }`;
// hundreds of tiny mirrors, each facing its own way
const SEQUINS = `{ vec2 q = (abs(vBN.x) > abs(vBN.z) ? B.zy : B.xy) * vec2(235.0, 200.0); q.y += sin(q.x * 0.35) * 0.8; vec2 id = floor(q), f = fract(q) - 0.5; vec3 h = fract(sin(vec3(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)), dot(id, vec2(74.7, 246.1)))) * 43758.5453); float band = smoothstep(0.25, 0.6, h.z + 0.35 * sin(id.x * 0.9 + sin(id.y * 0.11) * 3.0)), fine = 1.0 - smoothstep(0.35, 1.1, fwidth(q.x) + fwidth(q.y));
      sequin = band * smoothstep(0.5, 0.36, length(f)) * mix(0.5, 1.0, fine); normal = normalize(normal + (viewMatrix * vec4(h - 0.5, 0.0)).xyz * 1.5 * sequin); }`;

/** One cloth/plastic/skin shader family. Seams, colour blocks and weave are drawn from the bind pose, so they stay razor sharp. */
export function dress(part: string, l: Look, weave: THREE.Texture): THREE.Material {
  const cloth = ['jacket', 'pants', 'gloves', 'gaiter', 'strap'].includes(part);
  const P: Record<string, Partial<THREE.MeshPhysicalMaterialParameters>> = {
    jacket: { roughness: .62, sheen: .35, sheenRoughness: .5 }, pants: { roughness: .72, sheen: .25, sheenRoughness: .5 }, boots: { roughness: .5 }, gloves: { roughness: .7 }, helmet: { roughness: .36, clearcoat: .5, clearcoatRoughness: .25 },
    goggles: { roughness: .4 }, lens: { roughness: .05, metalness: .92, clearcoat: 1, clearcoatRoughness: .03 }, strap: { roughness: .8 }, gaiter: { roughness: .85 }, bindings: { roughness: .42 }, board: { roughness: .28, clearcoat: .8, clearcoatRoughness: .1 },
  };
  const m = new THREE.MeshPhysicalMaterial({ ...P[part], envMapIntensity: part === 'lens' ? 1.5 : 1 });
  const col: Record<string, [string, string, string]> = {
    jacket: [l.jacket, l.yoke, l.accent], pants: [l.pants, l.yoke, l.accent], boots: [l.boots, l.accent, l.jacket], gloves: [l.yoke, l.jacket, l.accent], helmet: [l.helmet, l.yoke, l.accent], goggles: [l.yoke, l.yoke, l.yoke], lens: [l.lensA, l.lensB, l.lensB],
    strap: [l.accent, l.jacket, l.yoke], gaiter: [l.gaiter, l.accent, l.accent], bindings: ['#22262b', l.accent, l.jacket], board: ['#ffffff', '#ffffff', '#16181b'],
  };
  const paint: Record<string, string> = {
    jacket: `float X = abs(B.x), arm = X * 0.8 - B.y * 0.6; ${l.floral ? FLORAL.replaceAll('c = mix(c,', 'cf = mix(cf,').replace('{ vec2 fp', 'vec3 cf = cA; { vec2 fp') : 'vec3 cf = cA;'} c = cf; float yk = B.y - (1.235 + 0.10 * X + (B.z > 0.0 ? -0.35 : 0.15) * X * X * 6.0);
      c = mix(cf, cB, ${l.floral || l.tux ? '0.0 * ' : ''}S(yk) * (1.0 - S(X - 0.335 + (1.30 - B.y) * 0.2)));  c = mix(c, cC, ${l.floral || l.tux ? '0.0 * ' : ''}S(0.0075 - abs(yk + 0.013)) * (1.0 - S(X - 0.335 + (1.30 - B.y) * 0.2)));
      c = mix(c, cB, S(arm + 0.215)); c = mix(c, cC, S(0.006 - abs(arm + 0.228))); c = mix(c, cB, S(0.812 - B.y) * (1.0 - S(X - 0.27)));
      if (B.z > 0.0) { c = mix(c, vec3(0.03), S(0.0042 - abs(B.x)) * S(1.46 - B.y)); float tag = max(abs(B.x - 0.08) - 0.018, abs(B.y - 1.262) - 0.009); c = mix(c, cC, S(-tag)); }
      else { float r = length((B.xy - vec2(0.0, 1.10)) * vec2(1.0, 1.0)); float mt = B.y - 1.075 - 0.045 * (1.0 - abs(fract(B.x * 13.0 + 0.5) * 2.0 - 1.0)); c = mix(c, cC, S(0.075 - r) * S(mt)); c = mix(c, cC, S(0.004 - abs(r - 0.083))); }${l.tux ? TUX : ''}`,
    pants: `if (B.y > 0.868) discard; c = mix(cA, cC, S(0.0035 - abs(B.z - 0.012)) * S(abs(B.x) - 0.24) * 0.8); c = mix(c, cA * 0.55, S(0.19 - B.y));`,
    boots: 'c = mix(cA, cB * 0.85, S(0.072 - B.y)); c = mix(c, cC, S(0.013 - length(vec2(abs(B.x) - 0.27, B.y - 0.205))) * S(B.z));',
    gloves: 'float a = abs(B.x) * 0.8 - B.y * 0.6; c = mix(cA, cB, S(-0.128 - a)); c = mix(c, cC, S(0.0035 - abs(a + 0.128)));',
    helmet: 'c = mix(cA, cB, S(1.572 - B.y + max(0.0, 0.02 - B.z) * 0.1)); c = mix(c, cC, S(0.011 - abs(B.x)) * S(B.y - 1.67)); if (abs(abs(B.x) - 0.095) < 0.03 && B.y < 1.60) c = cB * 0.8;',
    goggles: 'c = cA * 0.7;', lens: 'c = mix(cA, cB, clamp((B.y - 1.70) / 0.075 + B.x * 2.2, 0.0, 1.0));',
    strap: 'c = mix(cA, cB, step(0.5, fract(atan(B.x, B.z) * 3.4 + (B.y - 1.612) * 9.0)));',
    gaiter: 'if (B.y < 1.484 + 0.1 * B.z) discard; c = mix(cA, cB, S(0.35 - abs(fract((B.y - 0.10 * B.z) * 40.0) - 0.5) - 0.12));',
    bindings: 'c = mix(cA, cB, S(B.y - 0.262) * S(-0.03 - B.z)); c = mix(c, cC, S(0.010 - abs(B.z - 0.150)) * S(B.y - 0.055));',
    board: 'if (vMapU.x < -0.5) c = cC; else c = vBN.y > 0.0 ? texture2D(tTop, vMapU).rgb : texture2D(tBase, vec2(vMapU.x, 1.0 - vMapU.y)).rgb;',
  };
  const isBoard = part === 'board', art = isBoard ? [boardArt(l, false), boardArt(l, true)] : [];
  return atmospheric(m, (s) => {
    const k = col[part].map(lin); Object.assign(s.uniforms, { cA: { value: k[0] }, cB: { value: k[1] }, cC: { value: k[2] }, ...SNOWED, tWeave: { value: weave } }, isBoard ? { tTop: { value: art[0] }, tBase: { value: art[1] } } : {});
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vBind, vBN; varying vec2 vWear; attribute vec4 color; ${isBoard ? 'attribute vec2 uv; varying vec2 vMapU;' : ''}`.replace('attribute vec2 uv; ', ''))
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvBind = position; vBN = normal; vWear = color.xy; ${isBoard ? 'vMapU = uv;' : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vBind, vBN; varying vec2 vWear; uniform vec3 cA, cB, cC; uniform sampler2D tWeave; uniform float uCake; float kc(vec3 p){ return fract(sin(dot(floor(p), vec3(127.1, 311.7, 74.7))) * 43758.5453); } ${isBoard ? 'varying vec2 vMapU; uniform sampler2D tTop, tBase;' : ''}
        ${l.sequins ? 'float sequin = 0.0;' : ''} float S(float d){ return clamp(d / max(fwidth(d), 1e-5) + 0.5, 0.0, 1.0); }`)
      .replace('#include <map_fragment>', `vec3 B = vBind, c = cA; ${paint[part]} ${`{ float lvl = uCake * (0.62 - B.y) / 0.55, g = kc(B * 210.0) * 0.45 + kc(B * 60.0) * 0.55; c = mix(c, vec3(0.88, 0.91, 0.95), smoothstep(g - 0.05, g + 0.12, lvl * 0.85) * step(0.02, lvl)); }`} diffuseColor.rgb = c * mix(0.62, 1.0, smoothstep(0.15, 0.6, vWear.y));`)
      .replace('#include <normal_fragment_maps>', cloth ? `{ vec2 bu = abs(vBN.x) > abs(vBN.z) ? B.zy : B.xy; vec2 w1 = texture2D(tWeave, bu * 4.2).xy - 0.5, w2 = texture2D(tWeave, bu * 15.0).xy - 0.5; normal = normalize(normal + (viewMatrix * vec4(w1.x + w2.x * 0.5, w1.y + w2.y * 0.5, w1.x - w1.y, 0.0)).xyz * ${part === 'jacket' ? '0.34' : '0.42'}); }${l.sequins && part === 'jacket' ? SEQUINS : ''}` : '')
      .replace('#include <lights_physical_fragment>', l.sequins && part === 'jacket' ? `#include <lights_physical_fragment>
        material.roughness = mix(material.roughness, 0.16, sequin); material.specularColor = mix(material.specularColor, mix(cA * 6.0 + 0.25, cC, 0.35), sequin);` : '#include <lights_physical_fragment>')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vWear.x; reflectedLight.indirectSpecular *= vWear.x * vWear.x; reflectedLight.directDiffuse *= mix(0.6, 1.0, vWear.x);');
  }, 'rider-' + part + (part !== 'jacket' ? '' : l.floral ? '-floral' : l.tux ? '-tux' : l.sequins ? '-sequins' : ''));
}
