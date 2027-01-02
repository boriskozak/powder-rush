import * as THREE from 'three';
import { PLAY, VISTA } from '../world/heightfield';

/** Everything the light depends on. One mood drives sky, sun, fog, clouds, bounce and grading together. */
export interface Mood {
  name: string; label: string; azimuth: number; elevation: number;
  sun: [number, number, number]; sunPower: number;
  zenith: [number, number, number]; horizon: [number, number, number]; glow: [number, number, number];
  haze: number; exposure: number; cloud: number; flakes: number; ambient: number;
}
export const MOODS: Mood[] = [
  { name: 'golden', label: 'Golden hour', azimuth: -80, elevation: 21, sun: [1, .74, .47], sunPower: 6.4, zenith: [.085, .25, .70], horizon: [.72, .77, .90], glow: [1.9, 1.02, .50], haze: .72, exposure: .375, cloud: .5, flakes: .35, ambient: 1 },
  { name: 'bluebird', label: 'Bluebird', azimuth: -72, elevation: 33, sun: [1, .94, .85], sunPower: 5.6, zenith: [.05, .21, .66], horizon: [.58, .82, 1.12], glow: [1.25, 1.15, 1.0], haze: .5, exposure: .36, cloud: .3, flakes: .15, ambient: .95 },
  { name: 'dusk', label: 'Alpenglow', azimuth: -74, elevation: 11, sun: [1, .47, .33], sunPower: 5.4, zenith: [.075, .125, .40], horizon: [.62, .42, .60], glow: [1.8, .66, .40], haze: .95, exposure: .55, cloud: .7, flakes: .5, ambient: 1.1 },
];

const v3 = (a: number[]) => new THREE.Vector3(...(a as [number, number, number]));
const empty = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); empty.needsUpdate = true;

export const U = {
  uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Vector3(1, 1, 1) },
  uZenith: { value: new THREE.Vector3() }, uHorizon: { value: new THREE.Vector3() }, uGlow: { value: new THREE.Vector3() },
  uHaze: { value: 1 }, uTime: { value: 0 }, uInvView: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uLow: { value: new THREE.Vector2() }, // how thick the air is at the camera's own height: the whole range, then the valley sheet
  uSunMap: { value: empty as THREE.Texture }, uSunMapVista: { value: empty as THREE.Texture },
  uNear: { value: new THREE.Vector4(0, 0, 0, 90) }, // near-shadow centre xyz, radius
  uNoise: { value: empty as THREE.Texture }, uCloud: { value: .5 }, uSkyNoise: { value: empty as THREE.Texture }, uAmb: { value: 1 }, uClear: { value: 3 },
};
export type AtmosUniforms = typeof U;

export const ATMOS_GLSL = /* glsl */`
uniform vec3 uSunDir, uSunCol, uZenith, uHorizon, uGlow, uCam; uniform vec2 uLow; uniform float uHaze, uTime; uniform vec4 uNear;
uniform sampler2D uSunMap, uSunMapVista;
vec3 skyBase(vec3 d){
  float y = max(d.y, 0.0), mu = max(dot(d, uSunDir), 0.0);
  vec3 c = mix(uHorizon, uZenith, 1.0 - exp(-y * 5.2));
  float low = exp(-y * 5.0);
  c = mix(c, uGlow, pow(mu, 5.0) * low * 0.66);
  c += uGlow * (pow(mu, 10.0) * 0.16 + pow(mu, 60.0) * 0.30);
  // opposite the sun the horizon cools and dims
  float away = smoothstep(0.55, -0.7, dot(normalize(d.xz + 1e-5), normalize(uSunDir.xz)));
  c *= mix(vec3(1.0), vec3(0.58, 0.78, 1.06), low * away);
  return c;
}
/** Aerial perspective: thicker low in the valleys, blue in shadow, warm toward the sun. */
vec3 applyAir(vec3 col, vec3 wp){
  vec3 r = wp - uCam; float dist = length(r); vec3 d = r / max(dist, 1e-3);
  float b = 0.00165, dy = r.y;
  float k = abs(dy) < 1.0 ? 1.0 : (1.0 - exp(-clamp(b * dy, -6.0, 6.0))) / (b * dy);
  float od = uLow.x * k * dist + dist * 0.000030 * uHaze;
  // valley haze: a second, thinner sheet of air that lies low, so far ridges separate into layers
  if (dist > 250.0) { float q = 0.0075 * dy; od += uLow.y * (abs(dy) < 1.0 ? 1.0 : (1.0 - exp(-clamp(q, -7.0, 7.0))) / q) * (dist - 250.0); }
  vec3 ext = exp(-od * vec3(0.80, 1.0, 1.32));
  vec3 inscatter = skyBase(normalize(vec3(d.x, max(d.y, 0.0) * 0.6 + 0.035, d.z)));
  return col * ext + inscatter * (1.0 - ext);
}
/** Baked sun visibility. r: ridge shadows, g: tree shadows used beyond the live shadow map. */
float bakedSun(vec3 p){
  vec2 uv = (p.xz - vec2(${PLAY.x0.toFixed(1)}, ${PLAY.z0.toFixed(1)})) / vec2(${(PLAY.nx * PLAY.cell).toFixed(1)}, ${(PLAY.nz * PLAY.cell).toFixed(1)});
  vec2 vv = (p.xz - vec2(${VISTA.x0.toFixed(1)}, ${VISTA.z0.toFixed(1)})) / ${(VISTA.n * VISTA.cell).toFixed(1)};
  float far = texture2D(uSunMapVista, clamp(vv, 0.0, 1.0)).r;
  vec2 q = min(uv, 1.0 - uv); float in_ = smoothstep(0.0, 0.02, min(q.x, q.y));
  if (in_ <= 0.0) return far;
  vec2 s = texture2D(uSunMap, uv).rg;
  float near = 1.0 - smoothstep(0.72, 0.92, distance(p.xz, uNear.xz) / uNear.w);
  return mix(far, s.r * mix(s.g, 1.0, near), in_);
}
`;

/** Soft cloud shadows sliding over the whole range. */
const CLOUD_GLSL = `uniform sampler2D uSkyNoise; uniform float uCloud; float cloudShade(vec3 p){ vec2 q = p.xz - uSunDir.xz / max(uSunDir.y, 0.15) * (p.y - 700.0); float n = texture2D(uSkyNoise, q / 5200.0 + uTime * vec2(0.0016, 0.0007)).r * 0.65 + texture2D(uSkyNoise, q / 1900.0 + uTime * vec2(0.0030, 0.0011)).g * 0.35; return 1.0 - 0.62 * smoothstep(0.60 - uCloud * 0.10, 0.80 - uCloud * 0.10, n); }`;

/** Gives a stock three.js material our sun visibility and aerial perspective. */
export function atmospheric<T extends THREE.Material>(mat: T, edit?: (s: THREE.WebGLProgramParametersWithUniforms) => void, key = '', lightweight = false): T {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAirPos; uniform mat4 uInvView;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvAirPos = (uInvView * mvPosition).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vAirPos; uniform mat4 uInvView; vec3 gSunLit = vec3(0.0);\n${ATMOS_GLSL}\n${CLOUD_GLSL}`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(
        'getDirectionalLightInfo( directionalLight, directLight );',
        'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= bakedSun(vAirPos) * cloudShade(vAirPos);')
        .replaceAll('RE_Direct( directLight,', 'gSunLit = directLight.color; RE_Direct( directLight,'))
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = applyAir(gl_FragColor.rgb, vAirPos);');
    // Snow, trees and rock read the sky from a formula. Eight cube lookups a pixel for the same soft light is what phones choke on.
    if (lightweight) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', `{
      vec3 wn = inverseTransformDirection(geometryNormal, viewMatrix), over = mix(uHorizon, uZenith, 0.50) * 0.80 + uGlow * 0.06 * max(dot(wn, uSunDir), 0.0), under = uSunCol * 0.085 + mix(uHorizon, uZenith, 0.5) * 0.40;
      irradiance += PI * uAmb * mix(under, over, wn.y * 0.5 + 0.5); }`).replace('uniform vec3 uSunDir,', 'uniform float uAmb; uniform vec3 uSunDir,');
    edit?.(s);
  };
  mat.customProgramCacheKey = () => key || mat.type;
  return mat;
}

export function sunVector(m: Mood) {
  const a = THREE.MathUtils.degToRad(m.azimuth), e = THREE.MathUtils.degToRad(m.elevation);
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
}
export function setMood(m: Mood) {
  U.uSunDir.value.copy(sunVector(m)); U.uSunCol.value.copy(v3(m.sun)).multiplyScalar(m.sunPower);
  U.uZenith.value.copy(v3(m.zenith)); U.uHorizon.value.copy(v3(m.horizon)); U.uGlow.value.copy(v3(m.glow));
  U.uHaze.value = m.haze; U.uAmb.value = m.ambient; U.uCloud.value = m.cloud;
}
