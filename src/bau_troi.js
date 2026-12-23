// BẦU TRỜI VÀ MÀU KHÔNG KHÍ dùng chung cho cả game: vòm trời, ảnh phản chiếu, mặt biển, kính nhà và lớp mù xa đều hỏi một hàm
// troiMau(hướng) nên lúc nào cũng khớp nhau: phía mặt trời vàng cam, phía đối diện hồng tím, đỉnh trời xanh.
import * as THREE from 'three';

// 0: hướng nắng, độ âm u · 1: đỉnh trời, độ dốc · 2: chân trời phía đối diện · 3: chân trời phía nắng · 4: quầng nắng · 5: đĩa mặt trời · 6: mặt đất
const u = new Float32Array(28);
export const troiUniforms = { uTroi: { value: u } };
for (const k of ['standard', 'physical']) THREE.ShaderLib[k].uniforms.uTroi = troiUniforms.uTroi;

export const TROI_GLSL = /* glsl */ `
  uniform vec4 uTroi[ 7 ];
  vec3 troiMau( vec3 d, float dia ) {
    float y = max( d.y, 0.0 ), mu = clamp( dot( d, uTroi[ 0 ].xyz ), 0.0, 1.0 );
    float a = 0.5 + 0.5 * dot( normalize( d.xz + 1e-5 ), normalize( uTroi[ 0 ].xz + 1e-5 ) );
    a = pow( clamp( a, 0.0, 1.0 ), 2.2 ) * ( 1.0 - 0.6 * y );
    vec3 h = mix( uTroi[ 2 ].rgb, uTroi[ 3 ].rgb, a );
    vec3 c = mix( h, uTroi[ 1 ].rgb, 1.0 - exp( - y * uTroi[ 1 ].w ) );
    float m4 = mu * mu * mu * mu, m32 = pow( m4, 8.0 );
    c += uTroi[ 4 ].rgb * ( 0.10 * m4 + 0.32 * m32 + 1.1 * pow( m32, 9.0 ) );
    if ( dia > 0.0 ) c += uTroi[ 5 ].rgb * ( dia * smoothstep( 0.99988, 0.99994, mu ) );
    return c;
  }
`;

export const TROI = {
  dawn: { zen: [0.105, 0.190, 0.380], k: 3.4, hor: [0.42, 0.40, 0.43], horSun: [1.10, 0.66, 0.32], quang: [1.25, 0.72, 0.34], dia: [90, 58, 30] },
  noon: { zen: [0.085, 0.205, 0.480], k: 4.2, hor: [0.44, 0.56, 0.68], horSun: [0.62, 0.66, 0.68], quang: [0.55, 0.52, 0.46], dia: [130, 124, 112] },
  sunset: { zen: [0.100, 0.165, 0.290], k: 3.0, hor: [0.46, 0.35, 0.29], horSun: [1.70, 0.80, 0.27], quang: [1.70, 0.72, 0.24], dia: [90, 42, 14] },
  night: { zen: [0.007, 0.011, 0.022], k: 3.0, hor: [0.030, 0.029, 0.034], horSun: [0.030, 0.029, 0.034], quang: [0, 0, 0], dia: [0, 0, 0] },
};
export const troi = { mode: 'dawn', nen: new THREE.Color() }; // nen: độ sáng trung bình của trời (ước lượng ánh sáng trong bóng râm)
export function datTroi(mode, sunDir, dat = [0.1, 0.1, 0.1]) {
  const T = TROI[mode] || TROI.dawn; troi.mode = mode;
  u.set([sunDir.x, sunDir.y, sunDir.z, 0, ...T.zen, T.k, ...T.hor, 0, ...T.horSun, 0, ...T.quang, 0, ...T.dia, 0, ...dat, 0]);
  troi.nen.setRGB(...[0, 1, 2].map((i) => T.zen[i] * 0.5 + T.hor[i] * 0.32 + T.horSun[i] * 0.18));
}
export const troiDat = u;

export function taoVomTroi(env = false) { // env: bản dùng nướng phản chiếu (không có đĩa mặt trời, có mặt đất, bớt xanh)
  const m = new THREE.ShaderMaterial({
    uniforms: { ...troiUniforms }, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); p.z = p.w * 0.999997; gl_Position = p; }',
    fragmentShader: `varying vec3 vD; ${TROI_GLSL}
      void main() { vec3 d = normalize( vD ), c = troiMau( d, ${env ? '0.0' : '1.0'} );
        ${env ? 'c = mix( c, vec3( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), 0.12 ); c = mix( c, uTroi[ 6 ].rgb, smoothstep( 0.02, -0.05, d.y ) );' : 'c += ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) * 0.004;'}
        gl_FragColor = vec4( c, 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  m.name = env ? 'TroiPhanChieu' : 'VomTroi';
  const o = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), m); o.name = m.name; o.frustumCulled = false; o.renderOrder = -12; o.userData.ignoreGTAO = true; return o;
}
