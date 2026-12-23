// Vật liệu một màu trơn (tường, cột, mái dựng tay) trông như nhựa. Ở đây thêm sắc độ loang nhẹ, vệt nước mưa chảy, chân tường bẩn,
// mạch ghép trên mảng tường lớn và độ nhám không đều, tính theo toạ độ thật nên không cần ảnh và không lặp.
import { registerFeature } from '../core/features.js';

const PARS = /* glsl */ `
  varying vec3 vCtP;
  float ctH( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
  float ctN( vec2 p ) { vec2 i = floor( p ), f = fract( p ), u = f * f * ( 3.0 - 2.0 * f ); return mix( mix( ctH( i ), ctH( i + vec2( 1.0, 0.0 ) ), u.x ), mix( ctH( i + vec2( 0.0, 1.0 ) ), ctH( i + vec2( 1.0, 1.0 ) ), u.x ), u.y ); }
  float ctNham;
`;
const MAU = /* glsl */ `
  { vec3 r = vCtP - cameraPosition, n = normalize( cross( dFdx( r ), dFdy( r ) ) + 1e-9 ); float xa = length( r ), gan = 1.0 - smoothstep( 25.0, 90.0, xa ), tb = 1.0 - smoothstep( 160.0, 520.0, xa ), k = 1.0; ctNham = 0.0;
    if ( abs( n.y ) < 0.6 ) {
      vec2 t = normalize( vec2( - n.z, n.x ) ); vec2 p = vec2( dot( vCtP.xz, t ), vCtP.y );
      float l = ctN( p * vec2( 0.16, 0.22 ) ) * 0.6 + ctN( p * vec2( 0.7, 0.9 ) ) * 0.4, c = ctN( vec2( p.x * 2.6, p.y * 0.11 ) ) * ctN( vec2( p.x * 0.7 + 9.0, p.y * 0.05 ) );
      k = 1.0 + ( l - 0.5 ) * 0.20 * tb - smoothstep( 0.30, 0.62, c ) * 0.17 * tb;
      k *= 1.0 + ( ctN( p * 9.0 ) - 0.5 ) * 0.07 * gan;
      k *= 1.0 - 0.26 * smoothstep( 1.1, 0.0, p.y - 0.12 + ( l - 0.5 ) * 0.9 ) * step( 0.0, p.y );
      #ifdef CT_MANG
        vec2 g = abs( fract( p / vec2( 4.2, 3.3 ) ) - 0.5 ) * vec2( 4.2, 3.3 ), e = fwidth( p ) + 0.012; // khoảng cách tới mạch ghép
        vec2 m = 1.0 - smoothstep( vec2( 0.0 ), e, vec2( 2.1, 1.65 ) - g ); k *= 1.0 - 0.22 * max( m.x, m.y ) * ( 1.0 - smoothstep( 60.0, 220.0, xa ) );
        k *= 1.0 + ( ctH( floor( p / vec2( 4.2, 3.3 ) + 0.5 ) ) - 0.5 ) * 0.055;
      #endif
      ctNham = ( l - 0.5 ) * 0.22;
    } else { float l = ctN( vCtP.xz * 0.35 ) * 0.6 + ctN( vCtP.xz * 1.7 ) * 0.4; k = 1.0 + ( l - 0.5 ) * 0.22 * tb; ctNham = ( l - 0.5 ) * 0.2; }
    diffuseColor.rgb *= k; }
`;
const xong = new WeakSet();
export function themChiTiet(root) {
  let n = 0;
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m?.isMeshStandardMaterial || xong.has(m) || m.map || m.transparent || m.metalness > 0.3 || m.roughness < 0.4 || Object.hasOwn(m, 'onBeforeCompile') || (m.emissive.getHex() && m.emissiveIntensity > 0.05)) continue;
      xong.add(m); n++;
      if (!m.vertexColors) { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); if (o.geometry.boundingSphere.radius > 14) m.defines = { ...m.defines, CT_MANG: '' }; }
      m.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCtP;').replace('#include <project_vertex>', '#include <project_vertex>\nvCtP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + PARS).replace('#include <color_fragment>', '#include <color_fragment>\n' + MAU).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp( roughnessFactor + ctNham, 0.12, 1.0 );');
      };
      m.customProgramCacheKey = () => 'chiTiet1'; m.needsUpdate = true;
    }
  });
  return n;
}
registerFeature({ id: 'chi-tiet', order: 98, init(ctx) { if (ctx.map.ntGroup) themChiTiet(ctx.map.ntGroup); } });
