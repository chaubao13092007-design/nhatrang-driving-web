import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// PHẢN CHIẾU MẶT ĐƯỜNG ƯỚT TỪ CHÍNH ẢNH VỪA VẼ (SSR), nửa độ phân giải.
// Vật liệu mặt đường ghi "độ bóng nước" r (0–1) vào kênh alpha của ảnh HDR: alpha = 2 + r (vật thường: 1). Không cần ảnh pháp
// tuyến hay vẽ lại cảnh. Đường nào ướt cũng phản chiếu: phố, cầu, dốc đèo (gương phẳng cũ chỉ đúng ở mặt đường y = 0).
// Vật nằm ngoài khung hình thì không phản chiếu được → chỗ đó giữ phản chiếu bầu trời có sẵn của vật liệu.

export const uMask = { value: new Float32Array([0]) }; // 1 = đang vẽ lượt chính vào ảnh HDR
export const SSR_MASK_PARS = 'uniform float uSsrMask[ 1 ];';
// gắn vào cuối shader mặt đường; `r` là biểu thức GLSL
export function writeReflectivity(sh, r) {
  sh.uniforms.uSsrMask = uMask;
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${SSR_MASK_PARS}`)
    .replace('#include <dithering_fragment>', `#include <dithering_fragment>\n if ( uSsrMask[ 0 ] > 0.5 ) gl_FragColor.a = 2.0 + clamp( ${r}, 0.0, 1.0 );`);
}

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

export class SSR {
  constructor() {
    this.rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: null }, tDepth: { value: null },
        uP: { value: new THREE.Matrix4() }, uPi: { value: new THREE.Matrix4() }, uV: { value: new THREE.Matrix4() }, uVi: { value: new THREE.Matrix4() },
        uTexel: { value: new THREE.Vector2() }, uSteps: { value: 24 }, uFrame: { value: 0 }, uTime: { value: 0 }, uRain: { value: 0 },
      },
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tColor; uniform highp sampler2D tDepth;
        uniform mat4 uP, uPi, uV, uVi;
        uniform vec2 uTexel; uniform float uFrame, uTime, uRain; uniform int uSteps; // số bước là uniform: trình biên dịch D3D không bung vòng lặp, vào game nhanh
        vec3 vpos( vec2 uv ) { vec4 q = uPi * vec4( vec3( uv, textureLod( tDepth, uv, 0.0 ).r ) * 2.0 - 1.0, 1.0 ); return q.xyz / q.w; }
        float vz( vec2 uv ) { float d = textureLod( tDepth, uv, 0.0 ).r * 2.0 - 1.0; return uP[ 3 ][ 2 ] / ( - d - uP[ 2 ][ 2 ] ); } // z góc nhìn (âm)
        float h1( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
        float vn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f *= f * ( 3.0 - 2.0 * f ); return mix( mix( h1( i ), h1( i + vec2( 1, 0 ) ), f.x ), mix( h1( i + vec2( 0, 1 ) ), h1( i + vec2( 1, 1 ) ), f.x ), f.y ); }
        vec2 ring( vec2 p, float t0 ) { vec2 c = floor( p ), f = fract( p ) - 0.5; float t = fract( uTime * 1.3 + t0 + h1( c ) ), d = length( f ), e = d - t * 0.48; return f / max( d, 0.02 ) * sin( e * 58.0 ) * smoothstep( 0.08, 0.0, abs( e ) ) * ( 1.0 - t ); }
        void main() {
          gl_FragColor = vec4( 0.0 );
          float a = texture2D( tColor, vUv ).a;
          if ( a < 2.015 ) return;
          float r = a - 2.0;
          vec3 P = vpos( vUv ), dx1 = vpos( vUv + vec2( uTexel.x, 0.0 ) ) - P, dx0 = P - vpos( vUv - vec2( uTexel.x, 0.0 ) ), dy1 = vpos( vUv + vec2( 0.0, uTexel.y ) ) - P, dy0 = P - vpos( vUv - vec2( 0.0, uTexel.y ) );
          vec3 N = normalize( cross( abs( dx1.z ) < abs( dx0.z ) ? dx1 : dx0, abs( dy1.z ) < abs( dy0.z ) ? dy1 : dy0 ) );
          vec3 W = ( uVi * vec4( P, 1.0 ) ).xyz, up = uV[ 1 ].xyz; // hướng lên của thế giới trong hệ góc nhìn
          if ( dot( N, up ) < 0.8 ) N = up;                       // mép bó vỉa: pháp tuyến dựng từ độ sâu bị sai
          // mặt nước lăn tăn + vòng mưa + sạn đường (chỗ chỉ ẩm thì nhoè hơn vũng nước)
          float dist = length( P ), near = 1.0 / ( 1.0 + dist * 0.05 );
          vec2 rip = vec2( vn( W.xz * 2.0 ) - 0.5, vn( W.xz * 2.0 + 7.3 ) - 0.5 ) * 0.012;
          if ( uRain > 0.05 ) rip += ( ring( W.xz * 1.4, 0.0 ) + ring( W.xz * 1.4 + vec2( 0.53, 0.37 ), 0.47 ) ) * 0.045 * uRain * near;
          float ign = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + uFrame * 5.588238, vec2( 0.06711056, 0.00583715 ) ) ) );
          vec3 V = P / dist;
          N = normalize( N + ( uV * vec4( rip.x, 0.0, rip.y, 0.0 ) ).xyz );
          vec3 R = reflect( V, N );
          if ( dot( R, up ) < 0.01 ) R = normalize( R + up * ( 0.012 - dot( R, up ) ) );
          float len = 140.0;
          if ( P.z + R.z * len > -0.2 ) len = ( -0.2 - P.z ) / R.z; // tia bay về phía camera: dừng trước mặt kính
          vec3 S0 = P + N * ( 0.01 + dist * 0.0012 ), E = S0 + R * len;
          vec4 c0 = uP * vec4( S0, 1.0 ), c1 = uP * vec4( E, 1.0 );
          float k0 = 1.0 / c0.w, k1 = 1.0 / c1.w;
          vec2 u0 = c0.xy * k0 * 0.5 + 0.5, u1 = c1.xy * k1 * 0.5 + 0.5, du = u1 - u0;
          // cắt đoạn tia theo khung hình để không phí bước ngoài màn hình
          vec2 lim = ( mix( vec2( 0.0 ), vec2( 1.0 ), step( 0.0, du ) ) - u0 ) / ( du + ( step( 0.0, du ) * 2.0 - 1.0 ) * 1e-6 );
          float tm = clamp( min( lim.x, lim.y ), 0.0, 1.0 ), tp = 0.0, hit = -1.0;
          for ( int i = 0; i < uSteps; i ++ ) {
            float q = ( float( i ) + 0.35 + 0.65 * ign ) / float( uSteps ), t = tm * q * mix( q, 1.0, 0.35 );
            float k = mix( k0, k1, t ), z = -1.0 / k, sz = vz( u0 + du * t ), gap = sz - z; // > 0: mặt cảnh nằm trước tia
            float zp = -1.0 / mix( k0, k1, tp );
            if ( gap > 0.0 && gap < 0.35 + abs( z - zp ) * 1.2 - z * 0.012 ) { hit = t; break; }
            tp = t;
          }
          if ( hit < 0.0 ) return;
          float lo = tp, hi = hit;
          for ( int i = 0; i < 5; i ++ ) { float m = 0.5 * ( lo + hi ); if ( vz( u0 + du * m ) + 1.0 / mix( k0, k1, m ) > 0.0 ) hi = m; else lo = m; }
          vec2 h = u0 + du * hi;
          vec4 c = textureLod( tColor, h, 0.0 );
          if ( c.a > 1.9 && dot( R, up ) < 0.05 ) return; // trúng lại chính mặt đường
          vec3 col = min( c.rgb, vec3( 12.0 ) );
          vec2 e = smoothstep( vec2( 0.0 ), vec2( 0.07, 0.05 ), h ) * smoothstep( vec2( 0.0 ), vec2( 0.07, 0.10 ), 1.0 - h );
          float w = e.x * e.y * smoothstep( 1.0, 0.8, hi );
          gl_FragColor = vec4( col * w, w );
        }`,
      depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    });
    this.quad = new FullScreenQuad(this.mat);
  }
  setSize(w, h) { this.rt.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); this.mat.uniforms.uTexel.value.set(1 / w, 1 / h); }
  setSteps(n) { this.mat.uniforms.uSteps.value = n; }
  render(renderer, camera, color, depth, frame) {
    const u = this.mat.uniforms;
    u.tColor.value = color; u.tDepth.value = depth; u.uFrame.value = frame % 8;
    u.uP.value.copy(camera.projectionMatrix); u.uPi.value.copy(camera.projectionMatrixInverse); u.uV.value.copy(camera.matrixWorldInverse); u.uVi.value.copy(camera.matrixWorld);
    renderer.setRenderTarget(this.rt); this.quad.render(renderer);
  }
}

// Kính xe thật (transmission, mức Siêu thực) lấy ảnh cảnh phía sau làm nền; alpha > 1 của mặt đường phải kẹp lại, không thì
// phép hoà màu ra số âm và kính lốm đốm đen.
{
  const C = THREE.ShaderChunk, a = 'material.transmissionAlpha, transmitted.a,';
  if (!C.transmission_fragment.includes(a)) console.warn('[ssr] shader kính của three.js đã đổi');
  C.transmission_fragment = C.transmission_fragment.replace(a, 'material.transmissionAlpha, min( transmitted.a, 1.0 ),');
}

// Chặn điểm ảnh hỏng (NaN / vô cực) ngay khi vật liệu xuất màu: một điểm lọt vào ảnh nền của kính thật là thành cả ô đen 16 × 16,
// lọt vào lớp toả sáng là loang khắp màn hình.
THREE.ShaderChunk.opaque_fragment += '\nif ( any( isnan( gl_FragColor.rgb ) ) || any( isinf( gl_FragColor.rgb ) ) ) gl_FragColor.rgb = vec3( 0.0 );\n';
