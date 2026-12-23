import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SSR, uMask } from './ssr_pass.js';
import { Volumetrics } from './volumetrics.js';

// Ghép phản chiếu (ssr_pass) + không khí (volumetrics) vào ảnh cảnh, TRƯỚC khi TAA cộng dồn (TAA làm mịn hạt nhiễu của cả hai).
// Vẽ ra ảnh riêng rồi đưa cho TAA đọc: pass này cần độ sâu của lượt chính nên không được vẽ vào ảnh đang giữ độ sâu đó.
export class AtmospherePass extends Pass {
  constructor(postfx) {
    super();
    this.postfx = postfx;
    this.needsSwap = false;
    this.ssr = new SSR(); this.vol = new Volumetrics();
    this.ssrOn = false; this.volOn = false; // mức đồ hoạ
    this.wet = 0; this.sun = null;
    this.rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tColor: { value: null }, tDepth: { value: null }, tSsr: { value: null }, tVol: { value: null }, uUse: { value: new THREE.Vector2() }, uHalf: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2() }, uSsrXf: { value: new THREE.Vector4(1, 1, 0, 0) } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tColor, tSsr, tVol; uniform highp sampler2D tDepth;
        uniform vec2 uUse, uHalf, uNF; // uHalf: 1 / cỡ ảnh nửa độ phân giải; uNF: hai hệ số đổi độ sâu
        uniform vec4 uSsrXf; // Photo Mode: tSsr là phản chiếu của cả khung, ô đang vẽ nằm ở xy·uv + zw
        float lin( float d ) { return uNF.y / ( d * 2.0 - 1.0 + uNF.x ); }
        void main() {
          vec4 c = texelFetch( tColor, ivec2( gl_FragCoord.xy ), 0 );
          if ( c.a > 1.0 && c.a < 1.995 ) c.a = c.a * 0.5 - 0.1; // hạt mưa vẽ đè lên mặt đường (đường ghi alpha 2+): trả lại dấu 'đang động' để TAA không xoá mất
          float r = c.a > 1.5 ? clamp( c.a - 2.0, 0.0, 1.0 ) : 0.0;
          if ( c.a > 1.5 ) c.a = 1.0;
          if ( uUse.x > 0.5 && r > 0.01 ) {
            // nhoè dọc nhiều hơn ngang như ánh đèn kéo dài trên nhựa ướt; vũng nước (r lớn) thì nét
            float k = mix( 3.2, 0.7, smoothstep( 0.05, 0.6, r ) );
            vec2 su = vUv * uSsrXf.xy + uSsrXf.zw, sh = uHalf * uSsrXf.xy;
            vec4 s = textureLod( tSsr, su, 0.0 ) * 0.28;
            for ( int i = 0; i < 4; i ++ ) {
              float o = ( float( i ) < 1.5 ? -1.0 : 1.0 ) * ( i == 0 || i == 3 ? 2.2 : 1.0 );
              s += textureLod( tSsr, su + vec2( 0.0, o * k ) * sh, 0.0 ) * 0.12 + textureLod( tSsr, su + vec2( o * k * 0.35, 0.0 ) * sh, 0.0 ) * 0.06;
            }
            c.rgb = c.rgb * ( 1.0 - r * s.a ) + s.rgb * r;
          }
          if ( uUse.y > 0.5 ) {
            // phóng lên 3 × 3 có xét độ sâu: vừa làm mịn hạt nhiễu, vừa không để sương sau lưng cột đèn/xe lem ra mép
            float z = lin( texture2D( tDepth, vUv ).r );
            vec2 p = vUv / uHalf, b = floor( p ); vec4 v = vec4( 0.0 ); float w = 0.0;
            for ( int i = 0; i < 9; i ++ ) {
              vec2 q = b + vec2( float( i % 3 ), float( i / 3 ) ) - 0.5, t = q * uHalf;
              vec2 g = 1.6 - abs( q - p );
              float zz = lin( textureLod( tDepth, t, 0.0 ).r ), k = g.x * g.y / ( 0.03 + abs( zz - z ) / z );
              v += textureLod( tVol, t, 0.0 ) * k; w += k;
            }
            v /= w;
            c.rgb = c.rgb * v.a + v.rgb;
          }
          gl_FragColor = c;
        }`,
      depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    });
    this.quad = new FullScreenQuad(this.mat);
  }
  // mặt đường có cần ghi độ bóng không (postfx bật/tắt quanh lượt vẽ chính)
  get wantMask() { return this.enabled && this.ssrOn && this.wet > 0.3; }
  beginMain() { uMask.value[0] = this.wantMask ? 1 : 0; }
  endMain() { this._mask = uMask.value[0] > 0; uMask.value[0] = 0; }
  configure({ ssr = 0, vol = 0, lights = 3 } = {}) {
    this.ssrOn = ssr > 0; this.volOn = vol > 0;
    if (ssr) this.ssr.setSteps(ssr);
    if (vol) this.vol.setSteps(vol, lights);
  }
  setSize(w, h) {
    this.rt.setSize(w, h); this.ssr.setSize(w, h); this.vol.setSize(w, h);
    this.mat.uniforms.uHalf.value.set(1 / Math.max(1, w >> 1), 1 / Math.max(1, h >> 1));
  }
  render(renderer, writeBuffer, readBuffer) {
    const { taa, camera, frame } = this.postfx, depth = taa.sceneDepth, a = this._mask, b = this.volOn && this.vol.active;
    if (!a && !b) return;
    const u = this.mat.uniforms, ac = renderer.autoClear;
    renderer.autoClear = false;
    const fix = this.ssrFix; // { tex, xf }: Photo Mode đưa sẵn phản chiếu của cả khung
    if (a && !fix) this.ssr.render(renderer, camera, readBuffer.texture, depth, frame);
    u.uSsrXf.value.set(...(fix ? fix.xf : [1, 1, 0, 0]));
    if (b) this.vol.render(renderer, camera, depth, frame, this.sun);
    const e = camera.projectionMatrix.elements;
    u.uNF.value.set(e[10], e[14]); // khoảng cách = e14 / (ndc + e10)
    u.tColor.value = readBuffer.texture; u.tDepth.value = depth; u.tSsr.value = fix ? fix.tex : this.ssr.rt.texture; u.tVol.value = this.vol.rt.texture;
    u.uUse.value.set(+a, +b);
    renderer.setRenderTarget(this.rt); this.quad.render(renderer);
    renderer.autoClear = ac;
    taa.input = this.rt.texture;
  }
}
