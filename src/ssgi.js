import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// ÁNH SÁNG DỘI (GI) THEO ẢNH MÀN HÌNH, nửa độ phân giải. Mỗi điểm ảnh dò quanh nó vài hướng, ghi lại phần nửa vòm bị che bằng mặt nạ
// 32 múi (visibility bitmask): múi nào bị vật khác che thì vừa tối đi (che khuất khe góc), vừa nhận màu của chính vật che đó.
// Nhờ vậy nắng rọi xuống đường hắt ấm lên chân tường, tường đỏ loang đỏ xuống vỉa hè, gầm xe tối sâu. TAA cộng dồn cho mịn.
const rt = () => new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const CHUNG = /* glsl */ `
  precision highp float; precision highp int;
  varying vec2 vUv;
  uniform highp sampler2D tDepth;
  uniform vec4 uP; // P00, P11, lệch x, lệch y
  uniform vec2 uNF, uRes; // uRes: cỡ ảnh nửa độ phân giải
  float lin( float d ) { return uNF.y / ( d * 2.0 - 1.0 + uNF.x ); }
  vec2 nut( vec2 uv ) { vec2 f = vec2( textureSize( tDepth, 0 ) ); return ( floor( uv * f ) + 0.5 ) / f; } // đúng tâm điểm ảnh độ sâu, không thì mặt phẳng cũng tự che
  float zAt( vec2 uv ) { return lin( textureLod( tDepth, uv, 0.0 ).r ); }
  vec3 pos( vec2 uv, float z ) { return vec3( ( uv * 2.0 - 1.0 + uP.zw ) * z / uP.xy, - z ); }
`;

export class SSGI {
  constructor() {
    this.rt = rt(); this.tho = rt();
    this.u = { tColor: { value: null }, tDepth: { value: null }, uP: { value: new THREE.Vector4() }, uNF: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2(1, 1) }, uFrame: { value: 0 }, uTia: { value: 2 }, uBuoc: { value: 6 }, uTran: { value: 6 } };
    const mk = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: CHUNG + fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending });
    this.mat = mk(/* glsl */ `
      uniform sampler2D tColor; uniform float uFrame, uTran; uniform int uTia, uBuoc;
      const float PI = 3.14159265;
      float dem( uint i ) { i = i - ( ( i >> 1u ) & 0x55555555u ); i = ( i & 0x33333333u ) + ( ( i >> 2u ) & 0x33333333u ); return float( ( ( ( i + ( i >> 4u ) ) & 0x0F0F0F0Fu ) * 0x01010101u ) >> 24u ); }
      uint mui( vec2 h ) { // [h.x, h.y] trong 0–1 → các múi bị che
        uint a = uint( clamp( h.x, 0.0, 1.0 ) * 32.0 ), n = uint( ceil( clamp( h.y - h.x, 0.0, 1.0 ) * 32.0 - 0.35 ) );
        if ( n == 0u || a > 31u ) return 0u;
        return ( n >= 32u ? 0xFFFFFFFFu : ( ( 1u << n ) - 1u ) ) << a;
      }
      vec3 phap( vec2 uv, vec3 P, float z ) { // pháp tuyến từ độ sâu, chọn phía ít gãy hơn
        vec2 t = 1.0 / uRes; vec2 r = uv + vec2( t.x, 0.0 ), l = uv - vec2( t.x, 0.0 ), u = uv + vec2( 0.0, t.y ), d = uv - vec2( 0.0, t.y );
        float zr = zAt( r ), zl = zAt( l ), zu = zAt( u ), zd = zAt( d );
        vec3 dx = abs( zr - z ) < abs( zl - z ) ? pos( r, zr ) - P : P - pos( l, zl ), dy = abs( zu - z ) < abs( zd - z ) ? pos( u, zu ) - P : P - pos( d, zd );
        return normalize( cross( dx, dy ) );
      }
      void main() {
        vec2 uv0 = nut( vUv ); float d0 = textureLod( tDepth, uv0, 0.0 ).r;
        if ( d0 >= 1.0 ) { gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 ); return; }
        float z = lin( d0 ); vec3 P = pos( uv0, z ), V = normalize( - P ), N = phap( uv0, P, z );
        float R = 2.2 + z * 0.055, day = 0.35 + z * 0.018; // tầm dò và bề dày vật che (m) lớn dần theo khoảng cách
        float px = clamp( R * uP.y * uRes.y * 0.5 / z, 3.0, uRes.y * 0.33 );
        float ign = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + uFrame * 5.588238, vec2( 0.06711056, 0.00583715 ) ) ) );
        float ign2 = fract( 52.9829189 * fract( dot( gl_FragCoord.yx + uFrame * 3.217 + 17.3, vec2( 0.06711056, 0.00583715 ) ) ) );
        float thoang = 0.0; vec3 il = vec3( 0.0 );
        for ( int s = 0; s < uTia; s ++ ) {
          float phi = PI * ( float( s ) + ign ) / float( uTia ); vec2 w = vec2( cos( phi ), sin( phi ) );
          vec3 dir = vec3( w, 0.0 ), ortho = dir - dot( dir, V ) * V, ax = cross( dir, V ); ax /= max( length( ax ), 1e-4 );
          vec3 pn = N - ax * dot( N, ax ); float ln = max( length( pn ), 1e-4 );
          float n = sign( dot( ortho, pn ) ) * acos( clamp( dot( pn, V ) / ln, -1.0, 1.0 ) );
          uint che = 0u;
          for ( int b = 0; b < 2; b ++ ) {
            float sd = b == 0 ? -1.0 : 1.0;
            for ( int k = 0; k < uBuoc; k ++ ) {
              float t = ( float( k ) + ign2 ) / float( uBuoc ); t = max( t * t * px, float( k ) + 1.0 );
              vec2 q = vUv + sd * w * t / uRes;
              if ( q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0 ) break;
              q = nut( q );
              float dq = textureLod( tDepth, q, 0.0 ).r; if ( dq >= 1.0 ) continue;
              vec3 D = pos( q, lin( dq ) ) - P; float L = length( D ); if ( L < 1e-4 ) continue;
              vec3 l = D / L; if ( dot( N, l ) < 0.035 ) continue;
              vec3 back = normalize( D - V * day );
              vec2 fb = acos( clamp( vec2( dot( l, V ), dot( back, V ) ), -1.0, 1.0 ) );
              fb = clamp( ( sd * - fb - n + 0.5 * PI ) / PI, 0.0, 1.0 ); if ( sd >= 0.0 ) fb = fb.yx;
              uint m = mui( vec2( min( fb.x, fb.y ), max( fb.x, fb.y ) ) ), moi = m & ~ che;
              if ( moi != 0u ) {
                vec3 c = textureLod( tColor, q, 0.0 ).rgb; c = min( c, vec3( uTran ) );
                il += c * ( dem( moi ) / 32.0 * max( dot( N, l ), 0.0 ) * smoothstep( R * 1.6, R * 0.6, L ) );
              }
              if ( L < R * 1.4 ) che |= m;
            }
          }
          thoang += 1.0 - dem( che ) / 32.0;
        }
        vec4 o = vec4( il / float( uTia ), thoang / float( uTia ) );
        gl_FragColor = any( isnan( o ) ) || any( isinf( o ) ) ? vec4( 0.0, 0.0, 0.0, 1.0 ) : o;
      }`, this.u);
    this.min = mk(/* glsl */ `
      uniform sampler2D tTho; uniform float uFrame;
      void main() { // làm mịn có xét độ sâu
        float d0 = textureLod( tDepth, vUv, 0.0 ).r; vec4 c = textureLod( tTho, vUv, 0.0 ); if ( d0 >= 1.0 ) { gl_FragColor = c; return; }
        float z = lin( d0 ), w = 1.0, a0 = 6.2831853 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy + uFrame * 7.13, vec2( 0.06711056, 0.00583715 ) ) ) );
        float gx = zAt( vUv + vec2( 1.0 / uRes.x, 0.0 ) ) - z, gm = z - zAt( vUv - vec2( 1.0 / uRes.x, 0.0 ) ), gu = zAt( vUv + vec2( 0.0, 1.0 / uRes.y ) ) - z, gd = z - zAt( vUv - vec2( 0.0, 1.0 / uRes.y ) );
        vec2 g = vec2( abs( gx ) < abs( gm ) ? gx : gm, abs( gu ) < abs( gd ) ? gu : gd );
        for ( int i = 0; i < 12; i ++ ) {
          float r = sqrt( ( float( i ) + 0.5 ) / 12.0 ) * 6.5, a = float( i ) * 2.3999632 + a0; vec2 o = vec2( cos( a ), sin( a ) ) * r, q = vUv + o / uRes;
          float e = abs( zAt( q ) - z - dot( g, o ) ) / ( 0.02 * z + 0.02 ), k = exp( - e * e ) * exp( - r * r * 0.035 );
          c += textureLod( tTho, q, 0.0 ) * k; w += k;
        }
        gl_FragColor = c / w;
      }`, { tTho: { value: this.tho.texture }, tDepth: this.u.tDepth, uP: this.u.uP, uNF: this.u.uNF, uRes: this.u.uRes, uFrame: this.u.uFrame });
    this.quad = new FullScreenQuad(this.mat);
  }
  setSize(w, h) { w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); this.rt.setSize(w, h); this.tho.setSize(w, h); this.u.uRes.value.set(w, h); }
  setMuc(tia, buoc) { this.u.uTia.value = tia; this.u.uBuoc.value = buoc; }
  render(renderer, camera, color, depth, frame) {
    const u = this.u, e = camera.projectionMatrix.elements;
    u.tColor.value = color; u.tDepth.value = depth; u.uFrame.value = frame % 8; u.uP.value.set(e[0], e[5], e[8], e[9]); u.uNF.value.set(e[10], e[14]);
    this.quad.material = this.mat; renderer.setRenderTarget(this.tho); this.quad.render(renderer);
    this.quad.material = this.min; renderer.setRenderTarget(this.rt); this.quad.render(renderer);
  }
}
