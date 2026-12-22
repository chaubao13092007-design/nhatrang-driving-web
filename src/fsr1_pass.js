import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// PHÓNG HÌNH + LÀM NÉT theo AMD FidelityFX Super Resolution 1.0 (thuật toán EASU + RCAS, giấy phép MIT, © Advanced Micro
// Devices). Chạy SAU khi đã đổi tông màu (ảnh 0–1) nên không sinh viền đen quanh đèn sáng. Hạt phim thêm ở bước cuối.

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const flat = { depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending };

const EASU = /* glsl */ `
  precision highp float;
  uniform sampler2D tDiffuse;
  uniform vec2 uIn, uOut;
  ivec2 lim;
  vec3 px(ivec2 p) { return texelFetch(tDiffuse, clamp(p, ivec2(0), lim), 0).rgb; }
  float lu(vec3 c) { return c.b * 0.5 + c.r * 0.5 + c.g; }
  void edge(inout vec2 dir, inout float len, float w, float a, float b, float c, float d, float e) {
    float lx = max(abs(d - c), abs(c - b)), dx = d - b;
    dir.x += dx * w; lx = clamp(abs(dx) / max(lx, 1e-5), 0.0, 1.0); len += lx * lx * w;
    float ly = max(abs(e - c), abs(c - a)), dy = e - a;
    dir.y += dy * w; ly = clamp(abs(dy) / max(ly, 1e-5), 0.0, 1.0); len += ly * ly * w;
  }
  void tap(inout vec3 ac, inout float aw, vec2 off, vec2 dir, vec2 len, float lob, float clp, vec3 c) {
    vec2 v = vec2(dot(off, dir), dot(off, vec2(-dir.y, dir.x))) * len;
    float d2 = min(dot(v, v), clp);
    float wb = 0.4 * d2 - 1.0, wa = lob * d2 - 1.0;
    wb *= wb; wa *= wa;
    float w = (1.5625 * wb - 0.5625) * wa;
    ac += c * w; aw += w;
  }
  void main() {
    lim = ivec2(uIn) - 1;
    vec2 pp = gl_FragCoord.xy * uIn / uOut - 0.5, fp = floor(pp);
    pp -= fp;
    ivec2 q = ivec2(fp);
    vec3 b = px(q + ivec2(0, -1)), c = px(q + ivec2(1, -1));
    vec3 e = px(q + ivec2(-1, 0)), f = px(q), g = px(q + ivec2(1, 0)), h = px(q + ivec2(2, 0));
    vec3 i = px(q + ivec2(-1, 1)), j = px(q + ivec2(0, 1)), k = px(q + ivec2(1, 1)), l = px(q + ivec2(2, 1));
    vec3 n = px(q + ivec2(0, 2)), o = px(q + ivec2(1, 2));
    float bL = lu(b), cL = lu(c), eL = lu(e), fL = lu(f), gL = lu(g), hL = lu(h), iL = lu(i), jL = lu(j), kL = lu(k), lL = lu(l), nL = lu(n), oL = lu(o);
    vec2 dir = vec2(0.0); float len = 0.0;
    edge(dir, len, (1.0 - pp.x) * (1.0 - pp.y), bL, eL, fL, gL, jL);
    edge(dir, len, pp.x * (1.0 - pp.y), cL, fL, gL, hL, kL);
    edge(dir, len, (1.0 - pp.x) * pp.y, fL, iL, jL, kL, nL);
    edge(dir, len, pp.x * pp.y, gL, jL, kL, lL, oL);
    float r2 = dot(dir, dir);
    dir = r2 < 1.0 / 32768.0 ? vec2(1.0, 0.0) : dir * inversesqrt(r2);
    len *= 0.5; len *= len;
    float st = dot(dir, dir) / max(abs(dir.x), abs(dir.y));
    vec2 len2 = vec2(1.0 + (st - 1.0) * len, 1.0 - 0.5 * len);
    float lob = 0.5 - 0.29 * len, clp = 1.0 / lob;
    vec3 ac = vec3(0.0); float aw = 0.0;
    tap(ac, aw, vec2(0.0, -1.0) - pp, dir, len2, lob, clp, b);
    tap(ac, aw, vec2(1.0, -1.0) - pp, dir, len2, lob, clp, c);
    tap(ac, aw, vec2(-1.0, 1.0) - pp, dir, len2, lob, clp, i);
    tap(ac, aw, vec2(0.0, 1.0) - pp, dir, len2, lob, clp, j);
    tap(ac, aw, vec2(0.0, 0.0) - pp, dir, len2, lob, clp, f);
    tap(ac, aw, vec2(-1.0, 0.0) - pp, dir, len2, lob, clp, e);
    tap(ac, aw, vec2(1.0, 1.0) - pp, dir, len2, lob, clp, k);
    tap(ac, aw, vec2(2.0, 1.0) - pp, dir, len2, lob, clp, l);
    tap(ac, aw, vec2(2.0, 0.0) - pp, dir, len2, lob, clp, h);
    tap(ac, aw, vec2(1.0, 0.0) - pp, dir, len2, lob, clp, g);
    tap(ac, aw, vec2(1.0, 2.0) - pp, dir, len2, lob, clp, o);
    tap(ac, aw, vec2(0.0, 2.0) - pp, dir, len2, lob, clp, n);
    vec3 mn = min(min(f, g), min(j, k)), mx = max(max(f, g), max(j, k));
    gl_FragColor = vec4(clamp(ac / aw, mn, mx), 1.0);
  }`;

const RCAS = /* glsl */ `
  precision highp float;
  uniform sampler2D tDiffuse;
  uniform vec2 uIn;
  uniform float uSharp, uGrain, uTime;
  ivec2 lim;
  vec3 px(ivec2 p) { return clamp(texelFetch(tDiffuse, clamp(p, ivec2(0), lim), 0).rgb, 0.0, 1.0); }
  void main() {
    lim = ivec2(uIn) - 1;
    ivec2 p = ivec2(gl_FragCoord.xy);
    vec3 e = px(p), b = px(p + ivec2(0, -1)), d = px(p + ivec2(-1, 0)), f = px(p + ivec2(1, 0)), h = px(p + ivec2(0, 1));
    vec3 mn = min(min(b, d), min(f, h)), mx = max(max(b, d), max(f, h));
    vec3 hitMin = min(mn, e) / max(4.0 * mx, 1e-4), hitMax = (1.0 - max(mx, e)) / min(4.0 * mn - 4.0, -1e-4);
    vec3 lr = max(-hitMin, hitMax);
    float lobe = max(-0.1875, min(max(lr.r, max(lr.g, lr.b)), 0.0)) * uSharp;
    vec3 c = (lobe * (b + d + f + h) + e) / (4.0 * lobe + 1.0);
    // hạt phim rất nhẹ: xoá dải màu 8 bit trên nền trời
    float g = fract(sin(dot(gl_FragCoord.xy + uTime * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    gl_FragColor = vec4(c + g * uGrain, 1.0);
  }`;

export class FSR1 {
  constructor() {
    this.easu = new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null }, uIn: { value: new THREE.Vector2() }, uOut: { value: new THREE.Vector2() } }, vertexShader: VERT, fragmentShader: EASU, ...flat });
    this.rcas = new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null }, uIn: { value: new THREE.Vector2() }, uSharp: { value: 0.8 }, uGrain: { value: 0.012 }, uTime: { value: 0 } }, vertexShader: VERT, fragmentShader: RCAS, ...flat });
    this.quad = new FullScreenQuad(this.easu);
    this.rt = null;
  }

  // Vẽ ảnh LDR `src` (WebGLRenderTarget) ra màn hình cỡ w×h điểm ảnh thật.
  render(renderer, src, w, h) {
    let img = src;
    if (src.width !== w || src.height !== h) {
      if (!this.rt || this.rt.width !== w || this.rt.height !== h) {
        this.rt?.dispose();
        this.rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      }
      const u = this.easu.uniforms;
      u.tDiffuse.value = src.texture; u.uIn.value.set(src.width, src.height); u.uOut.value.set(w, h);
      this.quad.material = this.easu;
      renderer.setRenderTarget(this.rt); this.quad.render(renderer);
      img = this.rt;
    }
    this.rcas.uniforms.tDiffuse.value = img.texture; this.rcas.uniforms.uIn.value.set(w, h);
    this.quad.material = this.rcas;
    renderer.setRenderTarget(null); this.quad.render(renderer);
  }
}
