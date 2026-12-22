import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { csmUniforms } from './csm_shadows.js';
import { LIGHT_GRID_GLSL, lightGridUniforms } from './light_grid_2d.js';

// KHÔNG KHÍ CÓ THỂ TÍCH, nửa độ phân giải: đi dọc tia nhìn 8–16 bước trong 140 m đầu, mỗi bước hỏi
//  - nắng có tới đó không (đọc thẳng ảnh bóng nhiều tầng) → tia nắng xuyên kẽ lá, khe nhà cao tầng;
//  - đèn đường / đèn xe trong lưới đèn → quầng sáng thật quanh đèn khi sương, mưa; chùm đèn pha của xe mình.
// Xa hơn nữa: thêm 8 bước thưa cho lớp sương thung lũng (biển mây dưới đèo). Kết quả: rgb = ánh sáng thêm, a = phần cảnh còn thấy.
// Lớp mù xa của scene.fog giữ nguyên; ở đây chỉ là phần KHÔNG đều.

export class Volumetrics {
  constructor() {
    this.rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.u = {
      tDepth: { value: null }, uInvVP: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uFrame: { value: 0 }, uTime: { value: 0 },
      tShadow: { value: null }, uSunM: { value: new THREE.Matrix4() }, uHasShadow: { value: 0 }, ...csmUniforms,
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSun: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() },
      uHaze: { value: new THREE.Vector3(0, 0, 0.2) }, // đều (1/m), sát đất (1/m), độ tắt theo cao (1/m)
      uGround: { value: 0 },
      uHor: { value: new THREE.Vector4(0, 0, 0, 0) }, // màu mù chân trời, độ mạnh: núi xa tan vào trời chứ không thành khối trắng
      uSea: { value: new THREE.Vector3(0, 0, 60) }, // sương thung lũng: đặc (1/m), cao độ mặt trên, độ mềm mép (m)
      uCarInv: { value: new THREE.Matrix4() }, uHead: { value: new THREE.Vector2() }, // cường độ cốt, pha
      ...lightGridUniforms,
    };
    this.mat = new THREE.ShaderMaterial({
      defines: { STEPS: 12, LIGHTS: 3 },
      uniforms: this.u,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
      fragmentShader: /* glsl */ `
        precision highp float;
        #include <packing>
        varying vec2 vUv;
        uniform highp sampler2D tDepth, tShadow;
        uniform mat4 uInvVP, uSunM, uCarInv;
        uniform vec3 uCam, uSunDir, uSun, uAmb, uHaze, uSea;
        uniform vec4 uHor;
        uniform vec2 uHead;
        uniform float uFrame, uTime, uHasShadow, uGround;
        uniform vec4 uCsm[ 3 ]; uniform vec4 uCsmInfo[ 2 ];
        ${LIGHT_GRID_GLSL}
        float hash3( vec3 p ) { p = fract( p * 0.1031 ); p += dot( p, p.zyx + 31.32 ); return fract( ( p.x + p.y ) * p.z ); }
        float n3( vec3 p ) {
          vec3 i = floor( p ), f = fract( p ); f *= f * ( 3.0 - 2.0 * f );
          return mix( mix( mix( hash3( i ), hash3( i + vec3( 1, 0, 0 ) ), f.x ), mix( hash3( i + vec3( 0, 1, 0 ) ), hash3( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
                      mix( mix( hash3( i + vec3( 0, 0, 1 ) ), hash3( i + vec3( 1, 0, 1 ) ), f.x ), mix( hash3( i + vec3( 0, 1, 1 ) ), hash3( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
        }
        float sunlit( vec3 w ) {
          if ( uHasShadow < 0.5 ) return 1.0;
          vec3 p = ( uSunM * vec4( w, 1.0 ) ).xyz; int n = int( uCsmInfo[ 0 ].x );
          for ( int i = 0; i < 3; i ++ ) {
            if ( i >= n ) break;
            vec2 q = ( p.xy - uCsm[ i ].xy ) * uCsm[ i ].z;
            if ( max( abs( q.x ), abs( q.y ) ) < 0.47 ) {
              float z = ( p.z - uCsm[ i ].w ) * uCsmInfo[ 0 ].y;
              return step( z - 0.0004, unpackRGBAToDepth( textureLod( tShadow, vec2( ( q.x + 0.5 + float( i ) ) / uCsmInfo[ 0 ].x, q.y + 0.5 ), 0.0 ) ) );
            }
          }
          return 1.0;
        }
        float sea( vec3 p ) {
          if ( uSea.x <= 0.0 ) return 0.0;
          float top = uSea.y + ( n3( vec3( p.xz * 0.0016 + uTime * 0.0012, 3.0 ) ) - 0.5 ) * 150.0 + ( n3( vec3( p.xz * 0.0075 - uTime * 0.004, p.y * 0.006 ) ) - 0.5 ) * 60.0;
          return uSea.x * smoothstep( top + uSea.z, top - uSea.z, p.y );
        }
        float density( vec3 p ) { return uHaze.x + uHaze.y * exp( - max( p.y - uGround, 0.0 ) * uHaze.z ) * ( 0.55 + 0.9 * n3( p * vec3( 0.11, 0.25, 0.11 ) + vec3( uTime * 0.12, 0.0, uTime * 0.05 ) ) ) + sea( p ); }
        float hg( float c, float g ) { float g2 = g * g; return ( 1.0 - g2 ) / ( 12.566 * pow( 1.0 + g2 - 2.0 * g * c, 1.5 ) ); }
        // chùm đèn pha xe mình: hệ trục xe, −z là phía trước
        float beam( vec3 w ) {
          vec3 p = ( uCarInv * vec4( w, 1.0 ) ).xyz - vec3( 0.0, 0.22, -2.08 ); float f = - p.z;
          if ( f < 0.05 || f > 90.0 ) return 0.0;
          float x = ( abs( p.x ) - 0.62 * smoothstep( 14.0, 2.0, f ) ) / f, y = p.y / f;
          float lo = exp( - x * x * 30.0 ) * ( smoothstep( 0.012, -0.014, y ) * exp( - pow( ( y + 0.03 ) * 9.0, 2.0 ) ) ), hi = exp( - x * x * 160.0 - y * y * 700.0 );
          return ( uHead.x * lo + uHead.y * hi ) / ( f * f + 2.5 );
        }
        void main() {
          float d = texture2D( tDepth, vUv ).r;
          vec4 q = uInvVP * vec4( vec3( vUv, d ) * 2.0 - 1.0, 1.0 );
          vec3 ray = q.xyz / q.w; float dist = length( ray ); ray /= dist; // uInvVP tính quanh camera nên không mất chính xác
          if ( d >= 1.0 ) dist = 9000.0;
          float ign = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + uFrame * 5.588238, vec2( 0.06711056, 0.00583715 ) ) ) );
          float cs = dot( ray, uSunDir ), D = min( dist, 140.0 ), T = 1.0;
          vec3 L = vec3( 0.0 ), sun = uSun * ( hg( cs, 0.76 ) * 0.7 + hg( cs, -0.2 ) * 0.3 );
          bool lamps = uLgInfo[ 0 ].w > 0.5;
          float prev = 0.0;
          for ( int i = 0; i < STEPS; i ++ ) {
            float e = ( float( i ) + 1.0 ) / float( STEPS ), t1 = D * e * mix( e, 1.0, 0.3 ), dt = t1 - prev, t = prev + dt * ign; prev = t1;
            vec3 p = uCam + ray * t;
            float s = density( p );
            vec3 S = uAmb;
            if ( uSun.r > 0.002 ) S += sun * sunlit( p );
            if ( uHead.x + uHead.y > 0.0 ) S += vec3( 1.0, 0.93, 0.80 ) * beam( p ) * 0.10;
            if ( lamps ) {
              int c = lgCell( p.xz );
              if ( c >= 0 ) {
                vec4 id = texelFetch( tLg[ 0 ], ivec2( c, 3 ), 0 ); float fd = lgFade( p.xz );
                for ( int k = 0; k < LIGHTS; k ++ ) {
                  if ( id[ k ] < 0.0 ) break;
                  int j = int( id[ k ] );
                  vec4 a = texelFetch( tLg[ 0 ], ivec2( j, 0 ), 0 ), b = texelFetch( tLg[ 0 ], ivec2( j, 1 ), 0 ), dr = texelFetch( tLg[ 0 ], ivec2( j, 2 ), 0 );
                  vec3 v = a.xyz - p; float d2 = dot( v, v ), x = d2 / ( a.w * a.w );
                  if ( x >= 1.0 ) continue;
                  float g = ( 1.0 - x * x ); g *= g / ( d2 + 0.6 + dt * 0.35 );
                  if ( dr.w > -0.99 ) g *= smoothstep( dr.w - 0.1, mix( dr.w, 1.0, 0.45 ), - dot( v, dr.xyz ) * inversesqrt( max( d2, 1e-4 ) ) );
                  S += b.rgb * ( g * b.w * fd * 0.22 );
                }
              }
            }
            float a = exp( - s * dt );
            L += S * ( T * ( 1.0 - a ) ); T *= a;
          }
          if ( uSea.x > 0.0 && dist > D ) { // sương thung lũng ở xa: 8 bước thưa dần
            float E = min( dist, 7000.0 ), r = E / D; prev = D;
            for ( int i = 0; i < 8; i ++ ) {
              float t1 = D * pow( r, ( float( i ) + 1.0 ) / 8.0 ), dt = t1 - prev, t = prev + dt * ign; prev = t1;
              float a = exp( - sea( uCam + ray * t ) * dt );
              L += ( uAmb + sun * 0.8 ) * ( T * ( 1.0 - a ) ); T *= a;
            }
          }
          if ( d >= 1.0 && uHor.w > 0.0 ) { float h = uHor.w * exp( - max( ray.y, 0.0 ) * 9.0 ); L += uHor.rgb * ( T * h ); T *= 1.0 - h; }
          gl_FragColor = vec4( min( L, vec3( 60.0 ) ), T );
        }`,
      depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    });
    this.quad = new FullScreenQuad(this.mat);
    this._m = new THREE.Matrix4();
  }
  setSize(w, h) { this.rt.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); }
  setSteps(n, lights) { const d = this.mat.defines; if (d.STEPS !== n || d.LIGHTS !== lights) { d.STEPS = n; d.LIGHTS = lights; this.mat.needsUpdate = true; } }
  // có gì để vẽ không (trời quang giữa trưa thì bỏ hẳn)
  get active() { const h = this.u.uHaze.value; return h.x + h.y + this.u.uSea.value.x > 1e-5; }
  render(renderer, camera, depth, frame, sun) {
    const u = this.u;
    u.tDepth.value = depth; u.uFrame.value = frame % 8;
    // bỏ phần tịnh tiến của camera: tia tính quanh mắt, chỉ cộng vị trí mắt lúc tra bóng/đèn
    this._m.copy(camera.matrixWorld).setPosition(0, 0, 0);
    u.uInvVP.value.multiplyMatrices(this._m, camera.projectionMatrixInverse);
    u.uCam.value.setFromMatrixPosition(camera.matrixWorld);
    const s = sun?.shadow, map = s?.map?.texture;
    u.tShadow.value = map || null; u.uHasShadow.value = map ? 1 : 0;
    if (map) u.uSunM.value.copy(s.matrix);
    renderer.setRenderTarget(this.rt); this.quad.render(renderer);
  }
}
