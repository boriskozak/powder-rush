import * as THREE from 'three';
import { ATMOS_GLSL, U } from '../render/atmosphere';
import { VISTA } from './heightfield';

const DOME_FRAG = /* glsl */`
precision highp float; varying vec3 vDir; uniform sampler2D uNoise; uniform float uCloud, uBounce;
${ATMOS_GLSL}
float cirrus(vec2 p){
  vec2 w = texture2D(uNoise, p * 0.035).rb - 0.5;
  float a = texture2D(uNoise, p * vec2(0.035, 0.12) + w * 0.07 + uTime * 0.00035).r;
  float b = texture2D(uNoise, p * vec2(0.09, 0.40) + w * 0.12 + uTime * 0.0006).g;
  float c = texture2D(uNoise, p * 0.012 + 0.3).b;
  return smoothstep(0.50, 0.86, a * 0.75 + b * 0.22 + (c - 0.5) * 0.7);
}
void main(){
  vec3 d = normalize(vDir); vec3 col = skyBase(d);
  float mu = max(dot(d, uSunDir), 0.0);
  if (d.y > 0.01) {
    vec2 p = d.xz / (d.y + 0.13);
    float c = cirrus(p) * smoothstep(0.02, 0.22, d.y) * uCloud;
    vec3 lit = mix(uHorizon * 1.12, uSunCol * 0.24, 0.45 + 0.4 * pow(mu, 3.0)) + uGlow * pow(mu, 14.0) * 0.6;
    col = mix(col, lit, c * 0.85);
  }
  if (uBounce > 0.5 && d.y < 0.0) {
    // image-based light only: the snow below throws sun and sky back up
    vec3 snow = uSunCol * 0.105 + mix(uHorizon, uZenith, 0.5) * 0.42;
    col = mix(col, snow, smoothstep(0.0, -0.18, d.y));
  }
  if (uBounce < 0.5) { col += uSunCol * (smoothstep(0.99982, 0.99994, mu) * 9.0 + pow(mu, 900.0) * 0.5); }
  gl_FragColor = vec4(col, 1.0);
}`;

export class Sky {
  readonly dome: THREE.Mesh; readonly clouds: THREE.Mesh;
  private envScene = new THREE.Scene(); private pm: THREE.PMREMGenerator; private env?: THREE.WebGLRenderTarget;

  constructor(private renderer: THREE.WebGLRenderer, vistaTex: THREE.Texture) {
    const mk = (bounce: number) => new THREE.ShaderMaterial({
      uniforms: { ...U, uBounce: { value: bounce } }, side: THREE.BackSide, depthWrite: false, depthTest: !bounce,
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); gl_Position = ${bounce ? 'p' : 'vec4(p.xy, p.w * 0.9999999, p.w)'}; }`,
      fragmentShader: DOME_FRAG,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), mk(0));
    this.dome.renderOrder = 50; // last of the solid things, so hidden sky costs nothing
    this.dome.frustumCulled = false;
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), mk(1)));
    this.pm = new THREE.PMREMGenerator(renderer);

    // A sea of cloud fills the valleys. Its shoreline comes from the terrain height, so peaks rise through it softly.
    const g = new THREE.PlaneGeometry(26000, 26000, 1, 1).rotateX(-Math.PI / 2);
    this.clouds = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...U, uVista: { value: vistaTex } }, transparent: true, depthWrite: false,
      vertexShader: 'varying vec3 vP; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */`
      precision highp float; varying vec3 vP; uniform sampler2D uVista, uNoise;
      ${ATMOS_GLSL}
      float puff(vec2 p){
        vec2 t = vec2(uTime * 0.6, uTime * 0.25);
        float a = texture2D(uNoise, (p + t) / 5200.0).b, b = texture2D(uNoise, (p - t * 0.6) / 1900.0).r, c = texture2D(uNoise, (p + t) / 760.0).g;
        return a * 0.55 + b * 0.33 + c * 0.12;
      }
      float land(vec2 p){
        vec2 g = (p - vec2(${VISTA.x0.toFixed(1)}, ${VISTA.z0.toFixed(1)})) / ${VISTA.cell.toFixed(2)};
        if (g.x < 1.0 || g.y < 1.0 || g.x > ${VISTA.n - 2}.0 || g.y > ${VISTA.n - 2}.0) return -900.0;
        ivec2 i = ivec2(floor(g)); vec2 f = fract(g);
        return mix(mix(texelFetch(uVista, i, 0).r, texelFetch(uVista, i + ivec2(1,0), 0).r, f.x), mix(texelFetch(uVista, i + ivec2(0,1), 0).r, texelFetch(uVista, i + ivec2(1,1), 0).r, f.x), f.y);
      }
      void main(){
        float h = puff(vP.xz), e = 60.0;
        vec3 n = normalize(vec3((h - puff(vP.xz + vec2(e, 0.0))) * 6.5, 1.0, (h - puff(vP.xz + vec2(0.0, e))) * 6.5));
        float depth = vP.y + (h - 0.5) * 210.0 - land(vP.xz);
        float a = smoothstep(-10.0, 130.0, depth) * smoothstep(12500.0, 9000.0, length(vP.xz - vec2(0.0, 1600.0)));
        float l = clamp(dot(n, uSunDir) * 0.75 + 0.28, 0.0, 1.0);
        vec3 V = normalize(vP - uCam); float sil = pow(max(dot(V, uSunDir), 0.0), 6.0);
        vec3 col = uSunCol * (l * 0.215 + sil * 0.10) + mix(uHorizon, uZenith, 0.35) * (0.45 + h * 0.35);
        gl_FragColor = vec4(applyAir(col, vP), a * 0.97);
      }`,
    }));
    this.clouds.position.set(0, -235, 1600); this.clouds.renderOrder = 5; this.clouds.frustumCulled = false;
  }
  /** Re-renders the image-based light. Call after a mood change. */
  bakeEnvironment(scene: THREE.Scene) {
    this.env?.dispose();
    this.env = this.pm.fromScene(this.envScene, 0, .1, 100);
    scene.environment = this.env.texture;
    this.renderer.setRenderTarget(null);
  }
}
