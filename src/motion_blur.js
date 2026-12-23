import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// NHOÈ CHUYỂN ĐỘNG như máy quay phim (màn trập mở nửa khung ở 60 hình/giây = 1/120 s): mỗi điểm ảnh nhoè theo đúng quãng nó trôi
// trên màn hình, tính từ độ sâu + ma trận camera khung trước mà TAA đã có sẵn. Xe mình và khoang lái (hộp bao của TAA) giữ nét.
const KEY = 'vios.nhoeChuyenDong';

export class MotionBlurPass extends Pass {
  constructor(taa) {
    super();
    this.taa = taa;
    this.on = true; // nút trong Tiện ích
    try { if (globalThis.localStorage?.getItem(KEY) === '0') this.on = false; } catch (_) { /* trình duyệt chặn bộ nhớ */ }
    this.allowed = true; this.strength = 0; this.enabled = false;
    const t = taa.resolveMat.uniforms;
    this.mat = new THREE.ShaderMaterial({
      // dùng chung ma trận với TAA (vừa tính xong trong cùng khung)
      uniforms: { tColor: { value: null }, tDepth: t.tDepth, uReproj: t.uReproj, uToDyn: t.uToDyn, uBoxMin: t.uBoxMin, uBoxMax: t.uBoxMax, uScale: { value: 0 }, uPx: { value: new THREE.Vector2(1, 1) } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tColor; uniform highp sampler2D tDepth;
        uniform mat4 uReproj, uToDyn; uniform vec3 uBoxMin, uBoxMax; uniform float uScale; uniform vec2 uPx;
        bool isCar(vec2 uv, float d) {
          vec4 l = uToDyn * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); l.xyz /= l.w;
          return all(greaterThan(l.xyz, uBoxMin)) && all(lessThan(l.xyz, uBoxMax));
        }
        void main() {
          vec4 c = texture2D(tColor, vUv); gl_FragColor = c;
          float d = texture2D(tDepth, vUv).r;
          vec4 p = uReproj * vec4(vec3(vUv, d) * 2.0 - 1.0, 1.0);
          if (p.w <= 0.0) return;
          vec2 v = (vUv - (p.xy / p.w * 0.5 + 0.5)) * uScale;
          float len = length(v);
          if (len * uPx.y < 1.2 || isCar(vUv, d)) return;
          v *= min(1.0, 0.035 / len);
          float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          vec3 sum = c.rgb; float w = 1.0;
          for (int i = 0; i < 8; i++) {
            vec2 uv = vUv + v * ((float(i) + j) / 8.0 - 0.5);
            if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 || isCar(uv, textureLod(tDepth, uv, 0.0).r)) continue;
            sum += textureLod(tColor, uv, 0.0).rgb; w += 1.0;
          }
          gl_FragColor = vec4(sum / w, c.a);
        }`,
      depthTest: false, depthWrite: false, toneMapped: false,
    });
    // ảnh độ sâu đang gắn vào ảnh đích kế tiếp của chuỗi → không được vừa đọc vừa vẽ vào đó: vẽ ra ảnh riêng rồi chép lại
    this.needsSwap = false;
    this.rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.copy = new THREE.ShaderMaterial({ uniforms: { t: { value: this.rt.texture } }, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D t; void main() { gl_FragColor = texelFetch(t, ivec2(gl_FragCoord.xy), 0); }', depthTest: false, depthWrite: false, toneMapped: false });
    this.quad = new FullScreenQuad(this.mat);
  }

  set(on) { this.on = !!on; try { globalThis.localStorage?.setItem(KEY, on ? '1' : '0'); } catch (_) { /* bỏ qua */ } }

  // gọi mỗi khung trước khi vẽ: hiện dần từ 20 tới 55 km/h (đi chậm thì mắt nhìn vẫn nét)
  drive(speedKmh, dt) {
    const s = THREE.MathUtils.smoothstep(speedKmh, 20, 55);
    this.enabled = this.on && this.allowed && s > 0.02;
    this.mat.uniforms.uScale.value = s * 0.5 * Math.min(2, (1 / 60) / Math.max(dt, 1 / 240));
  }

  render(renderer, writeBuffer, readBuffer) {
    this.mat.uniforms.tColor.value = readBuffer.texture;
    this.mat.uniforms.uPx.value.set(readBuffer.width, readBuffer.height);
    if (this.rt.width !== readBuffer.width || this.rt.height !== readBuffer.height) this.rt.setSize(readBuffer.width, readBuffer.height);
    const ac = renderer.autoClear; renderer.autoClear = false;
    this.quad.material = this.mat; renderer.setRenderTarget(this.rt); this.quad.render(renderer);
    this.quad.material = this.copy; renderer.setRenderTarget(readBuffer); this.quad.render(renderer);
    renderer.autoClear = ac;
  }
}
