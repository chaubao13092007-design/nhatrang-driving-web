import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SSR, uMask } from './ssr_pass.js';
import { Volumetrics } from './volumetrics.js';
import { SSGI } from './ssgi.js';
import { TROI_GLSL, troiUniforms, troi } from './bau_troi.js';

// Ghép ánh sáng dội (ssgi) + mù xa theo hướng nắng + phản chiếu (ssr_pass) + không khí (volumetrics) vào ảnh cảnh, TRƯỚC khi TAA cộng dồn (TAA làm mịn hạt nhiễu của cả hai).
// Vẽ ra ảnh riêng rồi đưa cho TAA đọc: pass này cần độ sâu của lượt chính nên không được vẽ vào ảnh đang giữ độ sâu đó.
export class AtmospherePass extends Pass {
  constructor(postfx) {
    super();
    this.postfx = postfx;
    this.needsSwap = false;
    this.ssr = new SSR(); this.vol = new Volumetrics(); this.gi = new SSGI();
    this.ssrOn = false; this.volOn = false; this.giOn = false; // mức đồ hoạ
    this.mu = null; // { map, scene }: features/atmosphere.js gắn; mù xa tính ở đây thay cho sương của từng vật liệu
    this.wet = 0; this.sun = null;
    this.rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...troiUniforms, tGi: { value: null }, uGi: { value: new THREE.Vector4() }, uNen: { value: new THREE.Color() }, uMuXa: { value: new THREE.Vector4() }, uXam: { value: new THREE.Vector4() }, uInvVP: { value: new THREE.Matrix4() }, uCamY: { value: 0 }, uTia: { value: new THREE.Vector4() }, uKhung: { value: 0 }, uBuocTia: { value: 18 }, tColor: { value: null }, tDepth: { value: null }, tSsr: { value: null }, tVol: { value: null }, uUse: { value: new THREE.Vector2() }, uHalf: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2() }, uSsrXf: { value: new THREE.Vector4(1, 1, 0, 0) } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        ${TROI_GLSL}
        uniform sampler2D tGi; uniform vec4 uGi; // x: bật, y: độ mạnh ánh dội, z: độ mạnh che khuất
        uniform vec3 uNen; uniform vec4 uMuXa, uXam; uniform mat4 uInvVP; uniform float uCamY, uKhung; uniform int uBuocTia; uniform vec4 uTia; // uTia: chỗ mặt trời trên màn hình, độ mạnh // uMuXa: đặc (1/m), tắt theo cao, cao độ gốc, phần tối đa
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
          float d0 = texelFetch( tDepth, ivec2( gl_FragCoord.xy ), 0 ).r;
          vec4 v = vec4( 0.0 ), gi = vec4( 0.0 );
          if ( uUse.y > 0.5 || uGi.x > 0.5 ) {
            // phóng lên 3 × 3 có xét độ sâu: vừa làm mịn hạt nhiễu, vừa không để sương sau lưng cột đèn/xe lem ra mép
            float z = lin( texture2D( tDepth, vUv ).r );
            vec2 p = vUv / uHalf, b = floor( p ); float w = 0.0;
            for ( int i = 0; i < 9; i ++ ) {
              vec2 q = b + vec2( float( i % 3 ), float( i / 3 ) ) - 0.5, t = q * uHalf;
              vec2 g = 1.6 - abs( q - p );
              float zz = lin( textureLod( tDepth, t, 0.0 ).r ), k = g.x * g.y / ( 0.03 + abs( zz - z ) / z );
              if ( uUse.y > 0.5 ) v += textureLod( tVol, t, 0.0 ) * k;
              if ( uGi.x > 0.5 ) gi += textureLod( tGi, t, 0.0 ) * k;
              w += k;
            }
            v /= w; gi /= w;
          }
          if ( uGi.x > 0.5 && d0 < 1.0 ) {
            // màu vật: chỗ râm có màu ≈ màu vật × ánh trời nên chia ngược lại; chỗ nắng thì kẹp trần
            float m = max( c.r, max( c.g, c.b ) ), n = max( uNen.r, max( uNen.g, uNen.b ) ), l = dot( c.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
            vec3 vat = c.rgb / max( m, 1e-4 ) * 0.8 * ( 1.0 - exp( - m / ( n * 0.8 ) ) );
            float che = mix( 1.0, pow( clamp( gi.a * 1.06, 0.0, 1.0 ), 1.25 ), uGi.z * mix( 1.0, 0.4, smoothstep( n * 0.8, n * 3.5, l ) ) );
            c.rgb = c.rgb * che + vat * gi.rgb * uGi.y;
          }
          if ( uMuXa.x > 0.0 && d0 < 1.0 ) { // mù xa: nhìn về phía nắng thì vàng rực, phía kia thì hồng xanh
            vec4 q = uInvVP * vec4( vec3( vUv, d0 ) * 2.0 - 1.0, 1.0 ); vec3 ray = q.xyz / q.w; float s = length( ray ); ray /= s;
            float k = uMuXa.y, h = ray.y * s * k, tau = uMuXa.x * s * exp( - max( uCamY - uMuXa.z, 0.0 ) * k ) * ( abs( h ) > 1e-3 ? ( 1.0 - exp( - clamp( h, -40.0, 40.0 ) ) ) / h : 1.0 );
            float f = uMuXa.w * ( 1.0 - exp( - tau ) );
            vec3 mu = mix( troiMau( normalize( vec3( ray.x, max( ray.y, 0.0 ) + 0.03, ray.z ) ), 0.0 ) * 0.92, uXam.rgb, uXam.w );
            c.rgb = mix( c.rgb, mu, f );
          }
          if ( uUse.y > 0.5 ) c.rgb = c.rgb * v.a + v.rgb;
          if ( uTia.z > 0.001 ) { // tia nắng: đi từ điểm này về phía mặt trời, đoạn nào thấy trời thì được cộng sáng, bị lá/nhà che thì tối → thành vệt
            float n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + uKhung * 5.588238, vec2( 0.06711056, 0.00583715 ) ) ) ), t = 0.0, tw = 0.0;
            vec2 dl = ( uTia.xy - vUv ); dl *= min( 1.0, 0.75 / max( length( dl ), 1e-3 ) );
            for ( int i = 0; i < uBuocTia; i ++ ) { float e = ( float( i ) + n ) / float( uBuocTia ), w = 1.0 - e * 0.55; vec2 q = vUv + dl * e; if ( q.x > 0.0 && q.y > 0.0 && q.x < 1.0 && q.y < 1.0 ) t += w * step( 1.0, textureLod( tDepth, q, 0.0 ).r ); else t += w * 0.6; tw += w; }
            t /= tw; vec2 s = ( uTia.xy - vUv ) * vec2( uTia.w, 1.0 );
            c.rgb += uTroi[ 4 ].rgb * ( t * t * uTia.z * exp( - dot( s, s ) * 1.9 ) );
          }
          gl_FragColor = c;
        }`,
      depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    });
    this.quad = new FullScreenQuad(this.mat); this._m = new THREE.Matrix4(); this._v = new THREE.Vector3();
  }
  // mặt đường có cần ghi độ bóng không (postfx bật/tắt quanh lượt vẽ chính)
  get wantMask() { return this.enabled && this.ssrOn && this.wet > 0.3; }
  // Trong lượt vẽ chính tắt sương của vật liệu (một màu cho mọi hướng), mù xa do pass này lo. Gương và ảnh phản chiếu vẫn dùng sương cũ.
  beginMain() {
    uMask.value[0] = this.wantMask ? 1 : 0;
    const M = this.mu, f = M?.scene.fog; this._f = null;
    if (!this.enabled || !f || M.map._isNight || !M.dac) return;
    this._f = [f, f.density]; f.density = 0;
    if (M.map._vistaHazeU) M.map._vistaHazeU.value = 0;
    for (const w of M.map.waterMaterials) if (w.uniforms.uFogDensity) w.uniforms.uFogDensity.value = 0;
  }
  endMain() {
    this._mask = uMask.value[0] > 0; uMask.value[0] = 0;
    if (!this._f) return; const M = this.mu, [f, d] = this._f; f.density = d;
    if (M.map._vistaHazeU) M.map._vistaHazeU.value = 1;
    for (const w of M.map.waterMaterials) if (w.uniforms.uFogDensity) w.uniforms.uFogDensity.value = d;
  }
  configure({ ssr = 0, vol = 0, lights = 3, gi = null } = {}) {
    this.giOn = !!gi; this.mat.uniforms.uBuocTia.value = vol > 10 ? 18 : 9; if (gi) this.gi.setMuc(gi[0], gi[1]);
    this.ssrOn = ssr > 0; this.volOn = vol > 0;
    if (ssr) this.ssr.setSteps(ssr);
    if (vol) this.vol.setSteps(vol, lights);
  }
  setSize(w, h) {
    this.rt.setSize(w, h); this.ssr.setSize(w, h); this.vol.setSize(w, h); this.gi.setSize(w, h);
    this.mat.uniforms.uHalf.value.set(1 / Math.max(1, w >> 1), 1 / Math.max(1, h >> 1));
  }
  render(renderer, writeBuffer, readBuffer) {
    const { taa, camera, frame } = this.postfx, depth = taa.sceneDepth, a = this._mask, b = this.volOn && this.vol.active;
    const g = this.giOn, M = this.mu, f = !!this._f;
    if (!a && !b && !g && !f) return;
    const u = this.mat.uniforms, ac = renderer.autoClear;
    renderer.autoClear = false;
    if (g) this.gi.render(renderer, camera, readBuffer.texture, depth, frame);
    const dem = M?.map._isNight;
    u.uGi.value.set(+g, dem ? 1.0 : this.giManh ?? 1.5, dem ? 0.75 : this.aoManh ?? 0.95, 0); u.tGi.value = this.gi.rt.texture; this.gi.u.uTran.value = dem ? 2 : 5;
    u.uNen.value.copy(troi.nen); if (dem) u.uNen.value.setScalar(0.05);
    u.uMuXa.value.set(0, 0, 0, 0);
    if (f) { u.uMuXa.value.set(M.dac, M.tat, M.goc, M.tran); const c = M.scene.fog.color; u.uXam.value.set(c.r, c.g, c.b, M.am); }
    { const t = u.uTia.value, S = u.uTroi.value, q = this._v.set(S[0], S[1], S[2]).transformDirection(camera.matrixWorldInverse), k = -q.z; t.set(0, 0, 0, 1);
      if (f && k > 0.12) { const E = camera.projectionMatrix.elements; t.set((q.x * E[0] / k - E[8]) * 0.5 + 0.5, (q.y * E[5] / k - E[9]) * 0.5 + 0.5, (M.tia || 0) * Math.min(1, (k - 0.12) * 2.2), E[5] / E[0]); } u.uKhung.value = frame % 8; }
    this._m.copy(camera.matrixWorld).setPosition(0, 0, 0); u.uInvVP.value.multiplyMatrices(this._m, camera.projectionMatrixInverse); u.uCamY.value = camera.matrixWorld.elements[13];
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
