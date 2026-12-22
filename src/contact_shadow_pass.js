import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { csmUniforms } from './csm_shadows.js';

// BÓNG TIẾP XÚC CỦA NẮNG (screen-space contact shadows): dò một đoạn ngắn về phía mặt trời trong ảnh độ sâu, bắt được bóng của vật
// mảnh mà ảnh bóng đổ bỏ sót: mép lốp, gờ bó vỉa, chân cột, chân người, xe ở xa. Chỗ ảnh bóng đổ đã tối rồi thì không làm tối thêm.
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

export class ContactShadowPass extends Pass {
  constructor(camera) {
    super();
    this.camera = camera;
    this.needsSwap = false;
    this.enabled = false;
    this.light = null;     // đèn nắng (CascadedSun.light)
    this.sunDir = null;    // hướng tới mặt trời (thế giới)
    this.strength = 0;     // phần sáng do nắng trực tiếp, 0 = đêm / u ám
    this.rt = new THREE.WebGLRenderTarget(2, 2, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthBuffer: false });
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tDepth: { value: null }, tShadow: { value: null }, uCsm: csmUniforms.uCsm, uCsmInfo: csmUniforms.uCsmInfo,
        uP: { value: new THREE.Matrix4() }, uPi: { value: new THREE.Matrix4() }, uSM: { value: new THREE.Matrix4() },
        uL: { value: new THREE.Vector3() }, uTexel: { value: new THREE.Vector2() }, uK: { value: 0 }, uFrame: { value: 0 }, uSteps: { value: 10 },
      },
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        precision highp float;
        #include <packing>
        varying vec2 vUv;
        uniform highp sampler2D tDepth; uniform sampler2D tShadow;
        uniform vec4 uCsm[ 3 ]; uniform vec4 uCsmInfo[ 2 ];
        uniform mat4 uP, uPi, uSM; uniform vec3 uL; uniform vec2 uTexel; uniform float uK, uFrame; uniform int uSteps;
        float zOf( float d ) { return uP[ 3 ][ 2 ] / ( 1.0 - 2.0 * d - uP[ 2 ][ 2 ] ); }
        vec3 at( vec2 uv ) { vec4 q = uPi * vec4( vec3( uv, textureLod( tDepth, uv, 0.0 ).r ) * 2.0 - 1.0, 1.0 ); return q.xyz / q.w; }
        void main() {
          gl_FragColor = vec4( 1.0 );
          float d0 = textureLod( tDepth, vUv, 0.0 ).r;
          if ( d0 >= 0.999999 ) return;
          vec3 P = at( vUv ); float dist = - P.z;
          float fade = smoothstep( 1.4, 2.6, dist ) * smoothstep( 110.0, 60.0, dist );
          if ( fade <= 0.0 ) return;
          vec3 a = at( vUv + vec2( uTexel.x, 0.0 ) ) - P, b = P - at( vUv - vec2( uTexel.x, 0.0 ) ), c = at( vUv + vec2( 0.0, uTexel.y ) ) - P, e = P - at( vUv - vec2( 0.0, uTexel.y ) );
          vec3 N = normalize( cross( abs( a.z ) < abs( b.z ) ? a : b, abs( c.z ) < abs( e.z ) ? c : e ) );
          float nl = dot( N, uL );
          if ( nl < 0.06 ) return;                                   // quay lưng về nắng: vốn đã tối
          // đã nằm trong bóng đổ thì thôi
          vec3 s = ( uSM * vec4( P, 1.0 ) ).xyz;
          for ( int i = 0; i < 3; i ++ ) {
            if ( i >= int( uCsmInfo[ 0 ].x ) ) break;
            vec2 q = ( s.xy - uCsm[ i ].xy ) * uCsm[ i ].z;
            if ( max( abs( q.x ), abs( q.y ) ) < 0.47 ) {
              float z = ( s.z - uCsm[ i ].w ) * uCsmInfo[ 0 ].y;
              if ( unpackRGBAToDepth( textureLod( tShadow, vec2( ( q.x + 0.5 + float( i ) ) / uCsmInfo[ 0 ].x, q.y + 0.5 ), 0.0 ) ) < z - ( 0.03 + 0.12 * float( i ) ) * uCsmInfo[ 0 ].y ) return;
              break;
            }
          }
          float ign = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + uFrame * 5.588238, vec2( 0.06711056, 0.00583715 ) ) ) );
          float len = 0.16 + dist * 0.016, thick = 0.10 + dist * 0.012;
          vec3 S = P + N * ( 0.004 + dist * 0.0011 );
          vec4 c0 = uP * vec4( S, 1.0 ), c1 = uP * vec4( S + uL * len, 1.0 );
          float hit = 0.0;
          for ( int i = 0; i < uSteps; i ++ ) {
            float t = ( float( i ) + ign ) / float( uSteps ); t *= t * 0.5 + 0.5;
            vec4 h = mix( c0, c1, t ); vec2 uv = h.xy / h.w * 0.5 + 0.5;
            if ( any( lessThan( uv, vec2( 0.0 ) ) ) || any( greaterThan( uv, vec2( 1.0 ) ) ) ) break;
            float gap = zOf( textureLod( tDepth, uv, 0.0 ).r ) + h.w;  // > 0: có vật nằm trước tia
            if ( gap > 0.004 + dist * 0.0009 && gap < thick ) { hit = 1.0 - 0.55 * t; break; }
          }
          gl_FragColor = vec4( 1.0 - hit * uK * fade * smoothstep( 0.06, 0.25, nl ) );
        }`,
      depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    });
    this.blend = new THREE.ShaderMaterial({
      uniforms: { tK: { value: this.rt.texture } }, vertexShader: VERT,
      fragmentShader: 'varying vec2 vUv; uniform sampler2D tK; void main() { float k = texture2D( tK, vUv ).r; gl_FragColor = vec4( k, k, k, 1.0 ); }',
      depthTest: false, depthWrite: false, toneMapped: false, transparent: true, blending: THREE.CustomBlending,
      blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, // giữ alpha: độ bóng nước
    });
    this.q1 = new FullScreenQuad(this.mat); this.q2 = new FullScreenQuad(this.blend);
    this.frame = 0;
  }

  setSize(w, h) { this.rt.setSize(w, h); this.mat.uniforms.uTexel.value.set(1 / w, 1 / h); }

  render(renderer, writeBuffer, readBuffer) {
    const s = this.light?.shadow, u = this.mat.uniforms;
    if (this.strength < 0.02 || !this.sunDir || this.sunDir.y < 0.03 || !s?.map) return;
    u.tDepth.value = readBuffer.depthTexture; u.tShadow.value = s.map.texture; u.uSM.value.multiplyMatrices(s.matrix, this.camera.matrixWorld); // nhân sẵn ở CPU: xa gốc hàng chục km vẫn chính xác
    u.uP.value.copy(this.camera.projectionMatrix); u.uPi.value.copy(this.camera.projectionMatrixInverse);
    u.uL.value.copy(this.sunDir).normalize().transformDirection(this.camera.matrixWorldInverse);
    u.uK.value = this.strength; u.uFrame.value = this.frame++ % 8;
    const auto = renderer.autoClear; renderer.autoClear = false;
    renderer.setRenderTarget(this.rt); this.q1.render(renderer);
    renderer.setRenderTarget(readBuffer); this.q2.render(renderer);
    renderer.autoClear = auto;
  }
}
