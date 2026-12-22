import * as THREE from 'three';

// LƯỚI ĐÈN 2.5D: hàng trăm đèn nhỏ (đèn đường, đèn tín hiệu, đèn xe, cửa hàng) chiếu sáng THẬT lên mọi vật liệu mà không phải
// thêm PointLight nào (three.js tính mọi đèn cho mọi điểm ảnh). Mặt bằng 240 × 240 m quanh xe chia 16 × 16 ô, mỗi ô nhớ tối đa
// 8 đèn mạnh nhất; mỗi điểm ảnh chỉ xét đèn của ô mình. Dữ liệu nằm trong 1 ảnh số thực 512 × 5 nên chỉ tốn 1 ô ảnh/vật liệu.
//   hàng 0: xyz vị trí, w tầm sáng (m)      hàng 1: rgb cường độ (cd theo thang đêm của game), w phần toả trong sương (0–1)
//   hàng 2: xyz hướng chiếu, w cos góc mép nón (−1 = toả tròn)
//   hàng 3–4 (256 cột đầu): ô c = 16·hàng + cột: 8 số thứ tự đèn (−1 = trống), mạnh trước yếu sau
// Dùng: grid.setStatic(danh sách) một lần; mỗi khung grid.begin(); grid.add(...); grid.commit(x, z).

export const GRID = 16, CELL = 15, PER_CELL = 8, MAX_LIGHTS = 512;
const HALF = (GRID * CELL) / 2, W = MAX_LIGHTS, H = 5, BUCKET = 60;

const uInfo = new Float32Array(8); // [gốc x, gốc z, 1/CELL, bật (0/1), tâm mờ x, tâm mờ z, số đèn xét mỗi điểm, mức ướt (dự phòng)]
const data = new Float32Array(W * H * 4);
const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType);
tex.minFilter = tex.magFilter = THREE.NearestFilter;
tex.needsUpdate = true;
const texArr = [tex]; // để trong mảng: three.js nhân bản ảnh đơn theo từng vật liệu, còn mảng thì giữ nguyên tham chiếu

export const lightGridUniforms = { uLgInfo: { value: uInfo }, tLg: { value: texArr } };

export const LIGHT_GRID_GLSL = /* glsl */ `
  uniform vec4 uLgInfo[ 2 ];
  uniform highp sampler2D tLg[ 1 ];
  // số ô chứa điểm; -1 nếu ngoài lưới
  int lgCell( vec2 xz ) {
    vec2 g = ( xz - uLgInfo[ 0 ].xy ) * uLgInfo[ 0 ].z;
    if ( any( lessThan( g, vec2( 0.0 ) ) ) || any( greaterThanEqual( g, vec2( ${GRID}.0 ) ) ) ) return -1;
    return int( g.y ) * ${GRID} + int( g.x );
  }
  float lgFade( vec2 xz ) { return 1.0 - smoothstep( 88.0, 112.0, distance( xz, uLgInfo[ 1 ].xy ) ); }
  // Ánh sáng của đèn i tới điểm p: trả màu × suy giảm, L = hướng tới đèn
  vec3 lgLight( int i, vec3 p, out vec3 L, out float scatter ) {
    vec4 a = texelFetch( tLg[ 0 ], ivec2( i, 0 ), 0 ), b = texelFetch( tLg[ 0 ], ivec2( i, 1 ), 0 );
    vec3 d = a.xyz - p; float d2 = dot( d, d );
    L = d * inversesqrt( max( d2, 1e-4 ) ); scatter = b.w;
    float q = d2 / ( a.w * a.w );
    if ( q >= 1.0 ) return vec3( 0.0 );
    vec4 c = texelFetch( tLg[ 0 ], ivec2( i, 2 ), 0 );
    float k = 1.0 - q * q;
    k *= k / ( d2 + 0.12 );
    if ( c.w > -0.99 ) k *= smoothstep( c.w, mix( c.w, 1.0, 0.45 ), -dot( L, c.xyz ) );
    return b.rgb * k;
  }
`;

const APPLY = /* glsl */ `
#if defined( RE_Direct )
  if ( uLgInfo[ 0 ].w > 0.5 ) {
    vec3 lgP = cameraPosition + ( - vViewPosition ) * mat3( viewMatrix ); // hàng nhân ma trận = nhân ma trận chuyển vị
    int lgC = lgCell( lgP.xz );
    float lgF = lgFade( lgP.xz );
    if ( lgC >= 0 && lgF > 0.0 ) {
      vec4 lgA = texelFetch( tLg[ 0 ], ivec2( lgC, 3 ), 0 ), lgB = texelFetch( tLg[ 0 ], ivec2( lgC, 4 ), 0 );
      int lgN = int( uLgInfo[ 1 ].z );
      for ( int k = 0; k < lgN; k ++ ) { // số vòng lấy từ uniform: D3D không bung vòng lặp, biên dịch nhanh
        float id = k < 4 ? lgA[ k ] : lgB[ k - 4 ];
        if ( id < 0.0 ) break;
        vec3 lgL; float lgS;
        vec3 lgCol = lgLight( int( id ), lgP, lgL, lgS ) * lgF;
        #ifdef LG_CABIN
          lgCol *= smoothstep( 0.80, 0.50, lgL.y ); // trong xe: nóc xe che đèn trên cao, chỉ lọt qua kính
        #endif
        directLight.color = lgCol;
        directLight.direction = normalize( mat3( viewMatrix ) * lgL );
        directLight.visible = true;
        if ( lgCol.r + lgCol.g + lgCol.b > 1e-4 ) RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
      }
    }
  }
#endif
`;

(function patch() {
  for (const k of ['standard', 'physical', 'lambert', 'phong', 'toon']) Object.assign(THREE.ShaderLib[k].uniforms, lightGridUniforms);
  const C = THREE.ShaderChunk, at = '#if defined( RE_IndirectDiffuse )';
  if (!C.lights_fragment_begin.includes(at)) throw new Error('light_grid: shader three.js đã đổi, cần xem lại light_grid_2d.js');
  C.lights_fragment_begin = C.lights_fragment_begin.replace(at, APPLY + at);
  // Đèn pha tắt (ban ngày) hoặc điểm nằm ngoài chùm: nhảy qua cả khối tính ánh sáng thay vì nhân với 0
  const call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  for (const k of ['getPointLightInfo( pointLight', 'getSpotLightInfo( spotLight']) {
    const i = C.lights_fragment_begin.indexOf(k), j = C.lights_fragment_begin.indexOf(call, i);
    if (i < 0 || j < 0) throw new Error('light_grid: shader three.js đã đổi');
    C.lights_fragment_begin = C.lights_fragment_begin.slice(0, j) + 'if ( directLight.color.r + directLight.color.g + directLight.color.b > 1e-5 ) { ' + call + ' }' + C.lights_fragment_begin.slice(j + call.length);
  }
  C.lights_pars_begin += LIGHT_GRID_GLSL;
})();

// Vùng lưới đèn phủ tới thì quầng sáng giả dán trên đường tắt dần (chỗ xa vẫn dùng quầng giả)
export function fadeOutsideGrid(material) {
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uLgInfo = lightGridUniforms.uLgInfo;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLgXZ;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 lgW = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          lgW = instanceMatrix * lgW;
        #endif
        vLgXZ = ( modelMatrix * lgW ).xz;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLgXZ;\nuniform vec4 uLgInfo[ 2 ];')
      .replace('#include <opaque_fragment>', 'if ( uLgInfo[ 0 ].w > 0.5 ) diffuseColor.a *= smoothstep( 88.0, 112.0, distance( vLgXZ, uLgInfo[ 1 ].xy ) );\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => 'lgFade1';
  return material;
}

export class LightGrid {
  constructor() {
    this.enabled = false;
    this.perPixel = PER_CELL;
    this.buckets = new Map();
    this.n = 0; this.nStatic = 0;
    this.gx = NaN; this.gz = NaN;
    this.idx = new Float32Array(GRID * GRID * PER_CELL).fill(-1);
    this.score = new Float32Array(GRID * GRID * PER_CELL);
    this.idxS = this.idx.slice(); this.scoreS = this.score.slice();
    this.dyn = [];
    this.stats = { lights: 0, ms: 0 };
    uInfo[2] = 1 / CELL; uInfo[6] = PER_CELL;
  }

  setEnabled(on, perPixel = PER_CELL) { this.enabled = !!on; uInfo[3] = on ? 1 : 0; uInfo[6] = perPixel; }

  // list: [{ x, y, z, r, c: [r, g, b], dir?: [x, y, z], cos?: số, fog?: 0–1 }]
  setStatic(list) {
    this.buckets.clear();
    for (const l of list) this.addStatic(l);
  }
  addStatic(l) {
    const k = Math.floor(l.x / BUCKET) + ',' + Math.floor(l.z / BUCKET);
    let b = this.buckets.get(k);
    if (!b) this.buckets.set(k, b = []);
    b.push(l);
    this.gx = NaN; // dựng lại phần đèn đứng yên
  }

  begin() { this.dyn.length = 0; }
  add(l) { this.dyn.push(l); }

  _write(i, l) {
    let o = i * 4;
    data[o] = l.x; data[o + 1] = l.y; data[o + 2] = l.z; data[o + 3] = l.r;
    o += W * 4;
    data[o] = l.c[0]; data[o + 1] = l.c[1]; data[o + 2] = l.c[2]; data[o + 3] = l.fog ?? 1;
    o += W * 4;
    const d = l.dir;
    data[o] = d ? d[0] : 0; data[o + 1] = d ? d[1] : -1; data[o + 2] = d ? d[2] : 0; data[o + 3] = d ? l.cos ?? 0.2 : -1;
  }

  // xếp đèn vào các ô nó chạm tới, giữ 8 đèn mạnh nhất mỗi ô
  _insert(i, l) {
    const ox = uInfo[0], oz = uInfo[1], r = l.r, lum = l.c[0] * 0.3 + l.c[1] * 0.6 + l.c[2] * 0.1 + 0.15 * Math.max(l.c[0], l.c[1], l.c[2]);
    const x0 = Math.max(0, Math.floor((l.x - r - ox) / CELL)), x1 = Math.min(GRID - 1, Math.floor((l.x + r - ox) / CELL));
    const z0 = Math.max(0, Math.floor((l.z - r - oz) / CELL)), z1 = Math.min(GRID - 1, Math.floor((l.z + r - oz) / CELL));
    for (let b = z0; b <= z1; b++) for (let a = x0; a <= x1; a++) {
      const cx = ox + a * CELL, cz = oz + b * CELL;
      const dx = Math.max(cx - l.x, 0, l.x - cx - CELL), dz = Math.max(cz - l.z, 0, l.z - cz - CELL), d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (l.dir && l.cos > 0.3) { // đèn chiếu ngang: bỏ ô nằm hẳn sau lưng
        const mx = cx + CELL / 2 - l.x, mz = cz + CELL / 2 - l.z;
        if (mx * l.dir[0] + mz * l.dir[2] < -CELL * 0.75) continue;
      }
      const s = lum * (1 - d2 / (r * r)) / (d2 + 30), base = (b * GRID + a) * PER_CELL;
      let k = PER_CELL - 1;
      if (this.idx[base + k] >= 0 && this.score[base + k] >= s) continue;
      for (; k > 0 && (this.idx[base + k - 1] < 0 || this.score[base + k - 1] < s); k--) { this.idx[base + k] = this.idx[base + k - 1]; this.score[base + k] = this.score[base + k - 1]; }
      this.idx[base + k] = i; this.score[base + k] = s;
    }
  }

  // fx, fz: vị trí xe; gọi cuối khung sau khi add() xong
  commit(fx, fz) {
    if (!this.enabled) return;
    const t0 = performance.now();
    const gx = Math.floor(fx / CELL), gz = Math.floor(fz / CELL);
    uInfo[4] = fx; uInfo[5] = fz;
    if (gx !== this.gx || gz !== this.gz) {
      this.gx = gx; this.gz = gz;
      uInfo[0] = (gx - GRID / 2) * CELL; uInfo[1] = (gz - GRID / 2) * CELL;
      this.idx.fill(-1); this.score.fill(0);
      const near = [], R = HALF + 30, b0 = Math.floor((fx - R) / BUCKET), b1 = Math.floor((fx + R) / BUCKET), c0 = Math.floor((fz - R) / BUCKET), c1 = Math.floor((fz + R) / BUCKET);
      for (let a = b0; a <= b1; a++) for (let b = c0; b <= c1; b++) for (const l of this.buckets.get(a + ',' + b) || []) {
        const d = Math.hypot(l.x - fx, l.z - fz);
        if (d < 116 + l.r) near.push([d, l]);
      }
      near.sort((p, q) => p[0] - q[0]);
      const n = Math.min(near.length, MAX_LIGHTS - 64); // chừa 64 chỗ cho đèn di động
      for (let i = 0; i < n; i++) { this._write(i, near[i][1]); this._insert(i, near[i][1]); }
      this.nStatic = n;
      this.idxS.set(this.idx); this.scoreS.set(this.score);
    } else { this.idx.set(this.idxS); this.score.set(this.scoreS); }
    let n = this.nStatic;
    for (const l of this.dyn) { if (n >= MAX_LIGHTS) break; this._write(n, l); this._insert(n, l); n++; }
    for (let c = 0; c < GRID * GRID; c++) for (let k = 0; k < PER_CELL; k++) data[((k < 4 ? 3 : 4) * W + c) * 4 + (k & 3)] = this.idx[c * PER_CELL + k];
    tex.needsUpdate = true;
    this.n = n;
    this.stats.lights = n; this.stats.ms = performance.now() - t0;
  }
}
