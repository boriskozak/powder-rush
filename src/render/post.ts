import * as THREE from 'three';
import type { Quality } from '../core/quality';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** HDR frame, bloom pyramid, then lens and film response in one pass. */
export class Post {
  private hdr!: THREE.WebGLRenderTarget; private mips: THREE.WebGLRenderTarget[] = [];
  private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private down: THREE.ShaderMaterial; private up: THREE.ShaderMaterial; readonly final: THREE.ShaderMaterial;
  constructor(private r: THREE.WebGLRenderer, private q: Quality) {
    this.quad.frustumCulled = false; this.scene.add(this.quad);
    const m = (fs: string, u: Record<string, THREE.IUniform>, add = false) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, transparent: add, blending: add ? THREE.AdditiveBlending : THREE.NoBlending });
    this.down = m(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
      vec3 s(vec2 o){ vec3 c = min(texture2D(t, vUv + o * px).rgb, vec3(24.0)); if (first > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(2.4, 7.0, l) / (1.0 + l * 0.05); } return c; }
      void main(){ vec3 c = s(vec2(0.0)) * 0.125; c += (s(vec2(-2.0, 2.0)) + s(vec2(2.0, 2.0)) + s(vec2(-2.0, -2.0)) + s(vec2(2.0, -2.0))) * 0.03125; c += (s(vec2(0.0, 2.0)) + s(vec2(-2.0, 0.0)) + s(vec2(2.0, 0.0)) + s(vec2(0.0, -2.0))) * 0.0625;
        c += (s(vec2(-1.0, 1.0)) + s(vec2(1.0, 1.0)) + s(vec2(-1.0, -1.0)) + s(vec2(1.0, -1.0))) * 0.125; gl_FragColor = vec4(c, 1.0); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.up = m(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c = texture2D(t, vUv).rgb * 4.0;
      c += (texture2D(t, vUv + vec2(px.x, 0.0)).rgb + texture2D(t, vUv - vec2(px.x, 0.0)).rgb + texture2D(t, vUv + vec2(0.0, px.y)).rgb + texture2D(t, vUv - vec2(0.0, px.y)).rgb) * 2.0;
      c += texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + vec2(px.x, -px.y)).rgb + texture2D(t, vUv + vec2(-px.x, px.y)).rgb; gl_FragColor = vec4(c / 16.0 * k, 1.0); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, true);
    this.final = m(/* glsl */`
      varying vec2 vUv; uniform sampler2D t, b; uniform float exposure, blur, bloom, time, fade, sat; uniform vec2 centre, sun, px; uniform float sunVis, aspect, sharp;
      // filmic curve with a long shoulder so sunlit snow keeps its texture
      vec3 film(vec3 x){ x = max(x, 0.0); x *= 1.12; return (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14); }
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 d = vUv - centre; vec3 c = vec3(0.0); float dist = length(d * vec2(aspect, 1.0));
        float amt = blur * smoothstep(0.16, 0.85, dist);
        if (amt > 0.002) { float j = hash(gl_FragCoord.xy + fract(time) * 61.0); for (int i = 0; i < 8; i++) c += texture2D(t, centre + d * (1.0 - amt * (float(i) + j) / 8.0)).rgb; c /= 8.0; }
        else { c = texture2D(t, vUv).rgb;
          // crisp up a picture drawn below screen resolution, without ringing
          if (sharp > 0.0) { vec3 n = texture2D(t, vUv + vec2(0.0, px.y)).rgb, s = texture2D(t, vUv - vec2(0.0, px.y)).rgb, e = texture2D(t, vUv + vec2(px.x, 0.0)).rgb, w = texture2D(t, vUv - vec2(px.x, 0.0)).rgb; vec3 lo = min(c, min(min(n, s), min(e, w))), hi = max(c, max(max(n, s), max(e, w))); c = clamp(c + (c * 4.0 - n - s - e - w) * sharp, lo, hi); } }
        c += texture2D(b, vUv).rgb * bloom;
        if (sunVis > 0.0) { vec2 g = (vUv - sun) * vec2(aspect, 1.0); c += vec3(1.0, 0.72, 0.45) * sunVis * (0.10 * exp(-length(g) * 2.6) + 0.05 * exp(-abs(g.y) * 60.0) * exp(-abs(g.x) * 2.2)); }
        c *= exposure; c = film(c);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, sat);
        c = mix(c * vec3(0.955, 0.99, 1.055), c * vec3(1.025, 1.0, 0.965), smoothstep(0.12, 0.85, l));
        c *= 1.0 - 0.26 * smoothstep(0.42, 1.05, length((vUv - 0.5) * vec2(min(aspect, 1.5), 1.0)));
        c = mix(vec3(0.055, 0.085, 0.14), c, fade);
        c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0031308)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        gl_FragColor = vec4(c + (hash(gl_FragCoord.xy + fract(time) * 17.0) - 0.5) * 0.012, 1.0);
      }`, { t: { value: null }, b: { value: null }, exposure: { value: 1 }, blur: { value: 0 }, bloom: { value: .5 }, time: { value: 0 }, fade: { value: 1 }, sat: { value: 1.16 }, centre: { value: new THREE.Vector2(.5, .5) }, sun: { value: new THREE.Vector2() }, sunVis: { value: 0 }, aspect: { value: 1 }, px: { value: new THREE.Vector2() }, sharp: { value: 0 } });
  }
  setSize(w: number, h: number) {
    this.hdr?.dispose(); this.mips.forEach((m) => m.dispose()); this.mips = [];
    this.hdr = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.q.msaa });
    let a = w, b = h;
    for (let i = 0; i < this.q.bloomLevels; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.mips.push(new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, depthBuffer: false })); }
    this.final.uniforms.aspect.value = w / h; this.final.uniforms.px.value.set(1 / w, 1 / h);
  }
  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); }
  render(scene: THREE.Scene, camera: THREE.Camera) {
    const r = this.r; r.autoClear = true; r.setRenderTarget(this.hdr); r.render(scene, camera); r.autoClear = false;
    let src = this.hdr.texture, w = this.hdr.width, h = this.hdr.height;
    this.mips.forEach((m, i) => { const u = this.down.uniforms; u.t.value = src; u.px.value.set(1 / w, 1 / h); u.first.value = i ? 0 : 1; this.pass(this.down, m); src = m.texture; w = m.width; h = m.height; });
    for (let i = this.mips.length - 1; i > 0; i--) { const u = this.up.uniforms, m = this.mips[i]; u.t.value = m.texture; u.px.value.set(1 / m.width, 1 / m.height); u.k.value = .82; this.pass(this.up, this.mips[i - 1]); }
    const f = this.final.uniforms; f.t.value = this.hdr.texture; f.b.value = this.mips[0].texture; f.bloom.value = .30 / this.mips.length * 2.2; this.pass(this.final, null);
  }
}
