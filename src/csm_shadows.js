import * as THREE from 'three';

// BÓNG ĐỔ NHIỀU TẦNG (cascaded shadow maps) cho mặt trời / mặt trăng.
// 1 đèn, 1 ảnh bóng dạng dải ngang gồm tối đa 3 ô: ô 0 sát xe (~1,4 cm/điểm ảnh), ô 1 cả con phố, ô 2 cao ốc ở xa.
// Dùng cơ chế nhiều khung nhìn sẵn có của LightShadow (như đèn điểm) nên không thêm đèn, không phải sửa từng vật liệu:
// chỉ thay 2 đoạn shader chung của three.js. Mọi vật liệu (kể cả vật liệu có onBeforeCompile) tự nhận.
// Lấy mẫu bằng textureLod (không cần đạo hàm): trình biên dịch D3D trên Windows khỏi bung vòng lặp, vào game không bị khựng.
// Mép bóng mềm dần theo khoảng cách tới vật che (PCSS) như bóng nắng thật; hạt nhiễu do TAA làm mịn.

const MAX = 3;
const BACK = 460, FRONT = 260, RANGE = BACK + FRONT; // m dọc tia nắng: phía mặt trời / phía sau (nắng thấp, cao ốc đổ bóng rất dài)

// Mảng Float32Array không bị three.js nhân bản theo từng vật liệu → cả game dùng chung 1 bộ số
const uCsm = new Float32Array(MAX * 4); // mỗi ô: tâm x, tâm y (m, hệ trục nắng), 1/cạnh, độ sâu gốc
const uInfo = new Float32Array(8); // [số ô, 1/RANGE, số mẫu, pha nhiễu, tan(góc nắng) (0 = không PCSS), bán kính tối thiểu (điểm ảnh), nửa bóng tối đa (m), 0]

export const csmUniforms = { uCsm: { value: uCsm }, uCsmInfo: { value: uInfo } };
for (const k of ['standard', 'physical', 'lambert', 'phong', 'toon']) {
  const u = THREE.ShaderLib[k].uniforms;
  u.uCsm = { value: uCsm };
  u.uCsmInfo = { value: uInfo };
}

const PARS = /* glsl */ `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  uniform vec4 uCsm[ ${MAX} ];
  uniform vec4 uCsmInfo[ 2 ];
  float csmShadow( sampler2D map, vec2 tile, float strength, float unusedBias, float unusedRadius, vec4 sc ) {
    vec3 p = sc.xyz;
    // độ nghiêng mặt nhận bóng so với tia nắng, để bù độ sâu chính xác cho từng mẫu (hết vằn sọc mà bóng không hở chân)
    vec3 nn = cross( dFdx( p ), dFdy( p ) );
    vec2 grad = abs( nn.z ) > 1e-12 ? clamp( - nn.xy / nn.z, vec2( -5.0 ), vec2( 5.0 ) ) : vec2( 0.0 );
    float ign = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + uCsmInfo[ 0 ].w * 5.588238, vec2( 0.06711056, 0.00583715 ) ) ) );
    int count = int( uCsmInfo[ 0 ].x ), c = -1;
    vec4 cc = vec4( 0.0 );
    float edge = 0.0;
    for ( int i = 0; i < ${MAX}; i ++ ) {
      if ( i >= count ) break;
      vec2 q = ( p.xy - uCsm[ i ].xy ) * uCsm[ i ].z;
      edge = max( abs( q.x ), abs( q.y ) ) * 2.0;
      if ( edge < 0.96 - 0.10 * ign ) { c = i; cc = uCsm[ i ]; break; } // ranh giới 2 tầng trộn bằng nhiễu
    }
    if ( c < 0 ) return 1.0;
    float z = ( p.z - cc.w ) * uCsmInfo[ 0 ].y;
    if ( z >= 1.0 ) return 1.0;
    float texel = 1.0 / ( cc.z * tile.x ); // m
    float bias = ( 0.008 + texel * ( 0.9 + 1.3 * length( grad ) ) ) * uCsmInfo[ 0 ].y;
    vec2 base = ( p.xy - cc.xy ) * cc.z + 0.5;
    vec2 lo = vec2( 1.5 ) / tile, hi = 1.0 - lo;
    float radius = uCsmInfo[ 1 ].y * texel;
    float phi = ign * 6.2831853;
    if ( uCsmInfo[ 1 ].x > 0.0 ) {
      float wide = min( uCsmInfo[ 1 ].z, 0.0085 / cc.z ); // tầng sát xe dò hẹp thôi, không thì khoang lái bị lấm tấm
      float sr = max( wide, 2.0 * texel ), sum = 0.0, hit = 0.0;
      for ( int i = 0; i < 8; i ++ ) {
        float r = sqrt( ( float( i ) + 0.5 ) / 8.0 ) * sr, a = float( i ) * 2.3999632 + phi;
        vec2 o = vec2( cos( a ), sin( a ) ) * r;
        vec2 uv = clamp( base + o * cc.z, lo, hi );
        float d = unpackRGBAToDepth( textureLod( map, vec2( ( uv.x + float( c ) ) / uCsmInfo[ 0 ].x, uv.y ), 0.0 ) );
        if ( d < z + dot( o, grad ) * uCsmInfo[ 0 ].y - bias ) { sum += d; hit += 1.0; }
      }
      if ( hit < 0.5 ) return 1.0;
      radius = clamp( ( z - sum / hit ) / uCsmInfo[ 0 ].y * uCsmInfo[ 1 ].x, radius, max( wide, radius ) );
    }
    float n = uCsmInfo[ 0 ].z, lit = 0.0;
    for ( int i = 0; i < 16; i ++ ) {
      if ( float( i ) >= n ) break;
      float r = sqrt( ( float( i ) + 0.5 ) / n ) * radius, a = float( i ) * 2.3999632 + phi;
      vec2 o = vec2( cos( a ), sin( a ) ) * r;
      vec2 uv = clamp( base + o * cc.z, lo, hi );
      float d = unpackRGBAToDepth( textureLod( map, vec2( ( uv.x + float( c ) ) / uCsmInfo[ 0 ].x, uv.y ), 0.0 ) );
      lit += step( z + dot( o, grad ) * uCsmInfo[ 0 ].y - bias, d );
    }
    lit /= n;
    if ( c == count - 1 ) lit = mix( lit, 1.0, smoothstep( 0.75, 0.86, edge ) ); // hết tầng cuối thì bóng nhạt dần
    return mix( 1.0, lit, strength );
  }
#endif
`;

function patchChunks() {
  const C = THREE.ShaderChunk;
  if (C.shadowmap_pars_fragment.includes('csmShadow')) return;
  C.shadowmap_pars_fragment += PARS;
  const call = 'getShadow( directionalShadowMap[ i ]';
  if (!C.lights_fragment_begin.includes(call)) throw new Error('csm: shader three.js đã đổi, cần xem lại csm_shadows.js');
  // Lưới phố OSM không có pháp tuyến → phép chuẩn hoá ra NaN và cả mặt đường mất bóng. Bù lệch đã làm trong csmShadow, bỏ ở đây.
  const off = 'worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0 )';
  if (!C.shadowmap_vertex.includes(off)) throw new Error('csm: shader three.js đã đổi, cần xem lại csm_shadows.js');
  C.shadowmap_vertex = C.shadowmap_vertex.replace(off, 'worldPosition');
  C.lights_fragment_begin = C.lights_fragment_begin.replace(call, 'csmShadow( directionalShadowMap[ i ]');
}
patchChunks();

// Tầng xa chỉ vẽ khối lớn (nhà, tháp, tán cây gộp), bỏ xe cộ, đồ vỉa hè
class FarFrustum extends THREE.Frustum {
  intersectsObject(o) {
    if (o.userData.noFarShadow) return false;
    const g = o.geometry;
    if (!o.isInstancedMesh && g) {
      if (g.boundingSphere === null) g.computeBoundingSphere();
      if (g.boundingSphere && g.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() < 9) return false;
    }
    return super.intersectsObject(o);
  }
}

const _o = new THREE.Vector3(), _c = new THREE.Vector3(), _pv = new THREE.Matrix4();

export class CascadedSun {
  constructor(light, renderer) {
    this.light = light;
    this.renderer = renderer;
    this.frame = 0;
    this.cas = Array.from({ length: MAX }, (_, i) => ({
      half: 50, ahead: 0, x: 0, y: 0, z: 0, // tâm (m) theo trục nắng tuyệt đối
      cam: Object.assign(new THREE.OrthographicCamera(), { matrixAutoUpdate: false, matrixWorldAutoUpdate: false }),
      frustum: i === 2 ? new FarFrustum() : new THREE.Frustum(),
    }));
    this.count = 1;
    this.axX = new THREE.Vector3(1, 0, 0); this.axY = new THREE.Vector3(0, 1, 0); this.L = new THREE.Vector3(0, 0, 1);
    this.origin = new THREE.Vector3();
    this.force = true;
    this.drawn = 1;
    const s = light.shadow;
    s.normalBias = 0; s.bias = 0;
    // three.js hỏi lần lượt: getFrameExtents → (xoá ảnh) → getViewportCount → với mỗi ô: getViewport, updateMatrices, getFrustum, camera
    s.getFrameExtents = () => { this._armClear(); return this._extents; };
    s.getViewportCount = () => { this._disarmClear(); this.drawn = this._due; return this._due; };
    s.getViewport = (i) => this._views[i];
    s.getFrustum = () => this._cur.frustum;
    s.updateMatrices = (l, i) => this._matrices(s, i);
    this._extents = new THREE.Vector2(1, 1);
    this._views = [0, 1, 2].map((i) => new THREE.Vector4(i, 0, 1, 1));
    this._cur = this.cas[0];
  }

  // cascades: [{ half, ahead }], tile: cỡ ô, samples, pcss
  configure({ cascades, tile, samples = 8, pcss = false, temporal = true, softTexels = 1.6 }) {
    const s = this.light.shadow;
    this.count = cascades.length;
    cascades.forEach((c, i) => { this.cas[i].half = this.cas[i].baseHalf = c.half; this.cas[i].ahead = c.ahead; });
    this._extents.set(this.count, 1);
    s.mapSize.set(tile, tile);
    if (s.map) { s.map.dispose(); s.map = null; }
    this.temporal = temporal;
    uInfo[0] = this.count; uInfo[1] = 1 / RANGE; uInfo[2] = samples;
    uInfo[4] = pcss ? 0.022 : 0; uInfo[5] = softTexels; uInfo[6] = 0.45;
    this.force = true;
  }

  // Gọi mỗi khung: focus = xe/người, fwd = hướng nhìn ngang, scale > 1 khi camera bay cao
  update(focus, fwd, lightDir, scale = 1) {
    this.frame++;
    if (lightDir.distanceToSquared(this.L) > 1e-9) {
      this.L.copy(lightDir).normalize();
      this.axX.set(0, 1, 0).cross(this.L);
      if (this.axX.lengthSq() < 1e-8) this.axX.set(1, 0, 0);
      this.axX.normalize();
      this.axY.copy(this.L).cross(this.axX).normalize();
      this.force = true;
    }
    this.origin.copy(focus);
    this._focus = focus; this._fwd = fwd;
    if (scale !== this._scale) { this._scale = scale; this.force = true; }
    // ô xa vẽ lại mỗi 3 khung (bóng cao ốc gần như đứng yên)
    this._due = this.count === 3 && !this.force && this.frame % 3 ? 2 : this.count;
    const tile = this.light.shadow.mapSize.x;
    for (let i = 0; i < this._due; i++) {
      const c = this.cas[i];
      c.half = c.baseHalf * (i === this.count - 1 && this.count === 3 ? 1 : scale);
      _c.copy(focus).addScaledVector(fwd, scale > 1 ? 0 : c.ahead);
      const t = (2 * c.half) / tile; // nhảy đúng bước điểm ảnh để bóng không lấp lánh khi xe chạy
      c.x = Math.round(_c.dot(this.axX) / t) * t;
      c.y = Math.round(_c.dot(this.axY) / t) * t;
      c.z = -_c.dot(this.L) - BACK; // độ sâu gốc, tăng dần theo chiều tia nắng
    }
    this.force = false;
    // Vật liệu nhận toạ độ tính bằng mét quanh `origin` để không mất chính xác khi xa gốc bản đồ
    const ox = _o.copy(this.origin).dot(this.axX), oy = _o.dot(this.axY), oz = -_o.dot(this.L);
    for (let i = 0; i < this.count; i++) {
      const c = this.cas[i];
      uCsm[i * 4] = c.x - ox; uCsm[i * 4 + 1] = c.y - oy; uCsm[i * 4 + 2] = 1 / (2 * c.half); uCsm[i * 4 + 3] = c.z - oz;
    }
    uInfo[3] = this.temporal ? this.frame % 8 : 0;
    const X = this.axX, Y = this.axY, Z = this.L;
    this.light.shadow.matrix.set(X.x, X.y, X.z, -ox, Y.x, Y.y, Y.z, -oy, -Z.x, -Z.y, -Z.z, -oz, 0, 0, 0, 1);
    this.light.target.position.copy(focus);
    this.light.position.copy(focus).addScaledVector(this.L, 180);
  }

  _matrices(s, i) {
    const c = this.cas[i], cam = c.cam;
    this._cur = c;
    // vị trí camera nắng: tâm ô, lùi về phía mặt trời
    const d = -c.z; // = tâm·L + BACK
    cam.position.copy(this.axX).multiplyScalar(c.x).addScaledVector(this.axY, c.y).addScaledVector(this.L, d);
    cam.matrixWorld.makeBasis(this.axX, this.axY, this.L).setPosition(cam.position);
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    cam.left = -c.half; cam.right = c.half; cam.top = c.half; cam.bottom = -c.half; cam.near = 0; cam.far = RANGE;
    cam.updateProjectionMatrix();
    s.camera = cam;
    c.frustum.setFromProjectionMatrix(_pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  }

  // Khung nào không vẽ ô xa thì chỉ xoá 2 ô đầu, giữ nguyên ô xa của khung trước
  _armClear() {
    if (this._due === undefined) this._due = this.count;
    if (!this.light.shadow.map) this._due = this.count;
    if (this._due === this.count || this._origClear) return;
    const r = this.renderer, gl = r.getContext(), t = this.light.shadow.mapSize.x, w = this._due * t;
    this._origClear = r.clear;
    r.clear = (...a) => {
      gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, w, t);
      this._origClear.apply(r, a);
      gl.disable(gl.SCISSOR_TEST);
      r.state.scissor(_all.set(0, 0, w, t)); // báo bộ nhớ trạng thái của three.js biết khung cắt đã đổi
    };
  }

  _disarmClear() {
    if (this._origClear) { this.renderer.clear = this._origClear; this._origClear = null; }
  }
}
const _all = new THREE.Vector4();
