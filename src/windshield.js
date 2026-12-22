import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// KÍNH CHẮN GIÓ ƯỚT: giọt nước thật trên mặt kính (khúc xạ cảnh phía sau), nước chảy theo gió, và vệt cần gạt.
// - Toạ độ mặt kính (u, v, h) mét: u = ngang (+ về bên lái), v = dọc kính từ dưới lên, h = nhô khỏi mặt kính. Mặt cong là đa thức
//   khớp từ lưới kính của mô hình (sai số < 1 mm), dùng chung cho giọt nước và cần gạt.
// - "Lượng nước" mỗi điểm = nước đã rơi tới giờ (uWater) − nước lúc điểm đó được gạt lần cuối (ảnh wipe) → không cần mô phỏng
//   từng giọt; giọt mọc dần lại sau mỗi lần gạt.
// - Vẽ sau TAA (giọt không bị nhoè), trước bloom và tông màu (đèn đêm qua giọt nước vẫn chói thật).

// Mặt kính của một xe: gốc O, trục dọc ev, pháp tuyến en, 12 hệ số đa thức K và khung ảnh gạt box
export class GlassSurface {
  constructor(o) { Object.assign(this, o); }
  height(u, v) {
    const K = this.K, a = u * u, b = a * a;
    return (K[0] + v * (K[1] + v * (K[2] + v * K[3]))) + a * (K[4] + v * (K[5] + v * (K[6] + v * K[7]))) + b * (K[8] + v * (K[9] + v * (K[10] + v * K[11])));
  }
  // (u, v, h) → toạ độ mô hình xe
  point(u, v, h, out = new THREE.Vector3()) { const y = this.height(u, v) + h, { O, ev, en } = this; return out.set(u, O.y + ev.y * v + en.y * y, O.z + ev.z * v + en.z * y); }
  // toạ độ mô hình → (u, v, h)
  to(p, out = new THREE.Vector3()) { const { O, ev, en } = this, y = p.y - O.y, z = p.z - O.z, v = y * ev.y + z * ev.z; return out.set(p.x, v, y * en.y + z * en.z - this.height(p.x, v)); }

  // Khớp mặt cong vào kính trước của xe bất kỳ. tris: Float32Array toạ độ mô hình (9 số mỗi tam giác), chỉ gồm kính trước
  static fit(tris) {
    const n = tris.length / 9, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), en = new THREE.Vector3();
    for (let i = 0; i < n; i++) { a.fromArray(tris, i * 9); b.fromArray(tris, i * 9 + 3).sub(a); c.fromArray(tris, i * 9 + 6).sub(a); b.cross(c); if (b.y < 0) b.negate(); en.add(b); }
    en.x = 0; en.normalize();
    const ev = new THREE.Vector3(0, en.z, -en.y); if (ev.y < 0) ev.negate();
    let v0 = 1e9, v1 = -1e9, um = 0, O = null;
    for (let i = 0; i < n * 3; i++) { a.fromArray(tris, i * 3); const v = a.dot(ev); if (Math.abs(a.x) < 0.12 && v < v0) { v0 = v; O = a.clone().setX(0); } um = Math.max(um, Math.abs(a.x)); }
    // bình phương tối thiểu 12 ẩn; lấy thêm trung điểm cạnh và trọng tâm để đều mật độ
    const M = Array.from({ length: 12 }, () => new Float64Array(13)), row = new Float64Array(12);
    const eat = (x, y, z) => { const v = (y - O.y) * ev.y + (z - O.z) * ev.z, h = (y - O.y) * en.y + (z - O.z) * en.z, uu = x * x; v1 = Math.max(v1, v); let k = 0; for (const p of [1, uu, uu * uu]) { let q = p; for (let j = 0; j < 4; j++) { row[k++] = q; q *= v; } } for (let i = 0; i < 12; i++) { for (let j = 0; j < 12; j++) M[i][j] += row[i] * row[j]; M[i][12] += row[i] * h; } };
    for (let i = 0; i < n; i++) { const t = tris, j = i * 9, W = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [1 / 3, 1 / 3, 1 / 3]]; for (const w of W) eat(...[0, 1, 2].map((d) => t[j + d] * w[0] + t[j + 3 + d] * w[1] + t[j + 6 + d] * w[2])); }
    for (let i = 0; i < 12; i++) M[i][i] += 1e-7 * n;
    for (let i = 0; i < 12; i++) { let p = i; for (let r = i + 1; r < 12; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; [M[i], M[p]] = [M[p], M[i]]; for (let r = 0; r < 12; r++) if (r !== i) { const f = M[r][i] / M[i][i]; if (f) for (let j = i; j < 13; j++) M[r][j] -= f * M[i][j]; } }
    const s = new GlassSurface({ O, ev, en, K: M.map((r, i) => r[12] / r[i]), uMax: um, vMax: v1, box: { u0: -um - 0.05, u1: um + 0.05, v0: -0.08, v1: v1 + 0.05 } });
    let err = 0; for (let i = 0; i < n * 3; i++) err = Math.max(err, Math.abs(s.to(a.fromArray(tris, i * 3), b).z)); s.err = err;
    return s;
  }
}
const EN = new THREE.Vector3(0, 0.87389952, 0.48610661);
const K = [0.01393, 0.07778, -0.06537, -0.04004, -0.1076, 0.00212, -0.10327, 0.08896, 0.00966, -0.07097, 0.22797, -0.17807];
export const VIOS_GLASS = new GlassSurface({ O: new THREE.Vector3(0, 0.90, 1.20), ev: new THREE.Vector3(0, 0.48610661, -0.87389952), en: EN, K, box: { u0: -0.72, u1: 0.72, v0: -0.04, v1: 1.0 } });
export const toGlass = (p, out) => VIOS_GLASS.to(p, out);

// Tam giác kính trước (mặt ngoài) của xe có vật liệu kính tên `matName`: thành phần kính lớn nhất ngửa ra trước
export function frontGlass(wrap, isGlass) {
  wrap.updateWorldMatrix(true, true);
  const inv = wrap.matrixWorld.clone().invert(), out = [], v = [0, 1, 2].map(() => new THREE.Vector3()), a = new THREE.Vector3(), b = new THREE.Vector3();
  wrap.traverse((o) => {
    if (!o.isMesh || !isGlass(o)) return;
    const M = inv.clone().multiply(o.matrixWorld), P = o.geometry.attributes.position, I = o.geometry.index, n = I ? I.count : P.count;
    for (let i = 0; i < n; i += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(P, I ? I.getX(i + k) : i + k).applyMatrix4(M);
      a.subVectors(v[1], v[0]).cross(b.subVectors(v[2], v[0])).normalize();
      if (a.z < 0.2 || a.y < 0.25 || Math.abs(a.x) > 0.72) continue; // chỉ mặt ngoài, ngửa lên và ra trước
      out.push(v[0].x, v[0].y, v[0].z, v[1].x, v[1].y, v[1].z, v[2].x, v[2].y, v[2].z);
    }
  });
  return new Float32Array(out);
}

const VERT = /* glsl */ `
attribute vec2 guv;
varying vec2 vG; varying vec4 vClip;
void main() { vG = guv; vClip = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = vClip; }`;

const FRAG = /* glsl */ `
uniform sampler2D tScene, tDepth, tWipe;
uniform vec4 uBox;
uniform float uWater, uDry, uRun, uUp, uTime, uRefract;
uniform vec3 uSky;
varying vec2 vG; varying vec4 vClip;
float h1(vec2 p) { vec3 a = fract(vec3(p.xyx) * 0.1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
vec3 h3(vec2 p) { vec3 a = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); a += dot(a, a.yxz + 33.33); return fract((a.xxy + a.yzz) * a.zyx); }
float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y); }
// nước đọng tại một điểm kính, 0..1+
float amount(vec2 g) { return clamp(uWater - textureLod(tWipe, (g - uBox.xz) / (uBox.yw - uBox.xz), 0.0).r, 0.0, 2.0) * uDry; }

// Một lớp giọt đứng yên: ô cạnh s, bán kính tối đa r. Trả xy = độ dốc mặt nước, z = độ phủ
vec3 beads(vec2 g, float s, float r, float seed, float px, float wet) {
  vec2 q = g / s, id = floor(q);
  vec3 best = vec3(0.0);
  for (int j = 0; j < 4; j++) {
    vec2 c = id + vec2(j & 1, j >> 1) - step(fract(q), vec2(0.5));
    vec3 h = h3(c + seed);
    vec2 o = (c + 0.5 + (h.xy - 0.5) * 0.8) * s;
    float life = uWater * 0.22 + h.z * 7.0, ep = floor(life);
    float k = h1(c + seed + ep * 3.7);                       // mỗi đời giọt một cỡ
    float grow = smoothstep(0.0, 0.25, fract(life)) * smoothstep(k * 0.9, k * 0.9 + 0.35, wet);
    float R = r * (0.35 + 0.65 * k * k) * grow;
    if (R < px * 0.45) continue;
    vec2 d = g - o;
    d *= 1.0 + 0.35 * (vec2(ns(d * 260.0 + c), ns(d * 260.0 + c + 9.0)) - 0.5);  // méo nhẹ, không tròn vo
    d.y *= d.y < 0.0 ? 0.86 : 1.0;                            // bụng giọt trễ xuống
    float t = length(d) / R;
    float cov = smoothstep(1.0 + px / R, 1.0 - px / R, t);
    if (cov > best.z) best = vec3(d / R * smoothstep(0.0, 0.5, t) * cov, cov);
  }
  return best;
}

// Giọt chảy: mỗi cột một giọt, kéo theo vệt nước và rải hạt nhỏ. z = phủ, w = vệt đã quét sạch giọt li ti
vec4 runners(vec2 g, float w, float seed, float px) {
  float c = floor(g.x / w);
  vec3 h = h3(vec2(c, seed));
  if (h.x > 0.62) return vec4(0.0);
  float L = 0.55 + 0.5 * h.y, y0 = g.y / L + h.z + uRun * (0.5 + 0.9 * h.y) / L;
  float cyc = floor(y0), y = (fract(y0) - 0.5) * L;          // > 0: phía trên đầu giọt
  vec3 k = h3(vec2(c + 0.5, cyc + seed));
  float wob = (sin(g.y * 19.0 + k.x * 40.0) * 0.6 + sin(g.y * 47.0 + k.y * 40.0) * 0.4) * w * 0.16;
  vec2 d = vec2(g.x - (c + 0.35 + 0.3 * k.z) * w - wob, y);
  float R = 0.0040 + 0.0028 * k.x;
  float t = length(d * vec2(1.0, 0.72)) / R;
  float cov = smoothstep(1.0 + px / R, 1.0 - px / R, t);
  float back = y * mix(1.0, -1.0, uUp);                       // phía sau giọt theo chiều chảy
  float len = 0.10 + 0.16 * k.y;
  float tr = smoothstep(0.0, 0.004, back) * smoothstep(len, 0.0, back);
  float tw = R * (0.62 - 0.35 * back / len);
  float trail = tr * smoothstep(tw + px, tw - px, abs(d.x));
  vec2 n = cov > 0.02 ? d / R * cov : vec2(d.x / max(tw, 1e-4) * 0.35 * trail, 0.0);
  return vec4(n, max(cov, trail * 0.75), tr * smoothstep(R * 2.2, R * 1.2, abs(d.x)));
}

void main() {
  vec2 uv = vClip.xy / vClip.w * 0.5 + 0.5;
  float px = max(length(dFdx(vG)), length(dFdy(vG)));
  float wet = amount(vG);
  if (wet < 0.002) discard;
  #ifdef COMPOSITE
    // vật trong khoang (gương, táp-lô, cột A) nằm trước kính thì che nước
    if (textureLod(tDepth, uv, 0.0).r < gl_FragCoord.z - 2e-5) discard;
  #endif
  vec4 r1 = runners(vG, 0.052, 3.0, px), r2 = runners(vG + 0.021, 0.083, 41.0, px);
  float keep = smoothstep(0.10, 0.35, wet);
  r1 *= keep; r2 *= keep;
  float clean = 1.0 - max(r1.w, r2.w);
  vec3 b1 = beads(vG, 0.0125, 0.0056, 1.0, px, wet * clean), b2 = beads(vG, 0.0062, 0.0026, 17.0, px, wet * clean * 1.2);
  vec3 b = b1.z > 0.05 ? b1 : b2 * (1.0 - b1.z);
  if (r2.z > 0.05) b = r2.xyz;
  if (r1.z > 0.05) b = r1.xyz;
  // màng nước mỏng + vân cao su để lại ngay sau khi gạt
  vec2 film = (vec2(ns(vG * 95.0 + uRun * 6.0), ns(vG * 95.0 + 31.0 + uRun * 6.0)) - 0.5) * 0.35 * smoothstep(0.0, 0.7, wet);
  float arc = (ns(vec2(length(vG - vec2(0.53, 0.08)) * 420.0, 1.0)) - 0.5) * smoothstep(0.10, 0.012, wet);
  vec2 slope = b.xy + (film + arc * 0.10) * (1.0 - b.z);
  // độ dốc trên kính → hướng trên màn hình (qua đạo hàm nên đúng cả khi quay đầu)
  vec2 du = vec2(dFdx(vG.x), dFdy(vG.x)), dv = vec2(dFdx(vG.y), dFdy(vG.y));
  vec2 dir = (du * slope.x + dv * slope.y) / max(px, 1e-6);
  float rim = smoothstep(0.55, 1.0, length(b.xy)) * b.z;
  float glint = b.z * smoothstep(0.35, 0.85, b.y) * smoothstep(0.98, 0.7, length(b.xy));
  #ifdef COMPOSITE
    vec2 o = dir * mix(0.010, 0.085, b.z) * uRefract;          // giọt như thấu kính: ảnh lộn ngược, góc rộng
    vec2 su = clamp(uv - o, 0.002, 0.998);
    if (textureLod(tDepth, su, 0.0).r < gl_FragCoord.z - 2e-5) su = uv; // tia lệch trúng nội thất → nhìn thẳng
    vec3 col = textureLod(tScene, su, 0.0).rgb;
    if (b.z < 0.5) {                                             // chỗ chỉ có màng nước: hơi nhoè
      vec2 s = vec2(0.0022, 0.0039) * smoothstep(0.15, 1.0, wet);
      col = col * 0.4 + 0.15 * (textureLod(tScene, uv - o + s, 0.0).rgb + textureLod(tScene, uv - o - s, 0.0).rgb
        + textureLod(tScene, uv - o + vec2(s.x, -s.y), 0.0).rgb + textureLod(tScene, uv - o + vec2(-s.x, s.y), 0.0).rgb);
    }
    col = min(col, vec3(60.0));
    col *= 1.0 - 0.42 * rim;
    gl_FragColor = vec4(col + uSky * (0.20 * glint + 0.02 * smoothstep(0.2, 1.0, wet) * (1.0 - b.z)), 1.0);
  #else
    float a = b.z * (0.16 + 0.30 * rim) + 0.25 * glint;
    gl_FragColor = vec4(mix(uSky * 0.25, uSky, clamp(glint * 1.4 + 0.35 * (0.5 - b.y), 0.0, 1.0)), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  #endif
}`;

// Tam giác mặt NGOÀI của kính chắn gió, kèm toạ độ (u, v)
function shieldGeometry(glass, toModel) {
  const P = glass.geometry.attributes.position, I = glass.geometry.index, pos = [], guv = [];
  const v = [0, 1, 2].map(() => new THREE.Vector3()), g = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < I.count; i += 3) {
    for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(P, I.getX(i + k)).applyMatrix4(toModel);
    if (Math.min(v[0].z, v[1].z, v[2].z) < 0.3 || Math.max(Math.abs(v[0].x), Math.abs(v[1].x), Math.abs(v[2].x)) > 0.675) continue;
    if (a.subVectors(v[1], v[0]).cross(b.subVectors(v[2], v[0])).normalize().dot(EN) < 0.5) continue;
    if (v.some((p) => Math.abs(toGlass(p, g).z) > 0.012)) continue;
    for (const p of v) { toGlass(p, g); pos.push(p.x + EN.x * 0.001, p.y + EN.y * 0.001, p.z + EN.z * 0.001); guv.push(g.x, g.y); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('guv', new THREE.Float32BufferAttribute(guv, 2));
  return geo;
}

function triGeometry(tris, s) {
  const n = tris.length / 3, pos = new Float32Array(tris.length), guv = new Float32Array(n * 2), p = new THREE.Vector3(), g = new THREE.Vector3();
  for (let i = 0; i < n; i++) { s.to(p.fromArray(tris, i * 3), g); p.addScaledVector(s.en, 0.001).toArray(pos, i * 3); guv[i * 2] = g.x; guv[i * 2 + 1] = g.y; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('guv', new THREE.BufferAttribute(guv, 2));
  return geo;
}

export class RainGlass {
  // surface + tris: mặt kính đã khớp và tam giác của nó (xe khác Vios); bỏ trống = kính Vios
  constructor({ renderer, postfx, car, layer = 1, surface = VIOS_GLASS, tris = null }) {
    this.renderer = renderer; this.postfx = postfx; this.surface = surface;
    const wrap = car.modelWrap;
    wrap.updateWorldMatrix(true, true);
    let glass = null;
    wrap.traverse((o) => { if (o.name === 'Vios_Glass') glass = o; });
    if (!glass && !tris) throw new Error('không thấy kính xe');
    const geo = tris ? triGeometry(tris, surface) : shieldGeometry(glass, wrap.matrixWorld.clone().invert().multiply(glass.matrixWorld));
    this.tris = geo.attributes.position.count / 3;

    const linear = renderer.extensions.has('OES_texture_float_linear');
    this.wipe = new THREE.WebGLRenderTarget(384, 280, { type: THREE.FloatType, format: THREE.RedFormat, depthBuffer: false, generateMipmaps: false,
      minFilter: linear ? THREE.LinearFilter : THREE.NearestFilter, magFilter: linear ? THREE.LinearFilter : THREE.NearestFilter });
    this.water = 0; this.dry = 1; this.run = 0; this.up = 0; this._clear = true;

    const B = surface.box;
    this.uniforms = {
      tScene: { value: null }, tDepth: { value: null }, tWipe: { value: this.wipe.texture }, uBox: { value: new THREE.Vector4(B.u0, B.u1, B.v0, B.v1) },
      uWater: { value: 0 }, uDry: { value: 1 }, uRun: { value: 0 }, uUp: { value: 0 }, uTime: { value: 0 }, uRefract: { value: 1 }, uSky: { value: new THREE.Color(0.8, 0.85, 0.9) },
    };
    const mk = (composite) => new THREE.ShaderMaterial({ name: composite ? 'KinhUot' : 'KinhUot_Thap', uniforms: this.uniforms, defines: composite ? { COMPOSITE: 1 } : {}, vertexShader: VERT, fragmentShader: FRAG,
      transparent: !composite, depthWrite: false, depthTest: !composite, side: THREE.DoubleSide, toneMapped: !composite });

    // Mức Thấp (không có hậu kỳ): vẽ lớp giọt sáng thẳng vào cảnh, không khúc xạ
    this.lite = new THREE.Mesh(geo, mk(false));
    this.lite.name = 'KinhUot'; this.lite.layers.set(layer); this.lite.renderOrder = 20; this.lite.visible = false;
    wrap.add(this.lite);

    // Các mức khác: một pass riêng
    this.mesh = new THREE.Mesh(geo, mk(true));
    this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.scene.add(this.mesh);
    this.cam = new THREE.Camera(); this.cam.matrixWorldAutoUpdate = false;
    this.wrap = wrap;
    this.pass = new WetGlassPass(this);
    this.pass.enabled = false;

    // dải kính lưỡi gạt vừa quét qua, vẽ vào ảnh wipe
    this.sweep = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(2 * 8 * 6 * 3), 3)),
      new THREE.ShaderMaterial({ uniforms: { uV: { value: 0 } }, vertexShader: 'void main(){ gl_Position = vec4(position, 1.0); }', fragmentShader: 'uniform float uV; void main(){ gl_FragColor = vec4(uV); }', depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    this.sweep.frustumCulled = false;
    this.sweepScene = new THREE.Scene(); this.sweepScene.add(this.sweep);
  }

  get active() { return this.dry > 0.01 && this.water - this._base > 0.01; }

  // rain 0..1, speed m/s
  update(dt, rain, speed, visible, skyColor, exposed = 1) {
    if (this._clear) { this._base = this.water; this._fill(this.water); this._clear = false; }
    if (rain > 0.02) {
      if (!this.active) { this._base = this.water; this._fill(this.water); this.dry = 1; }
      this.dry = Math.min(1, this.dry + dt * 0.5);
      this.water += dt * rain * exposed * (0.30 + 0.010 * Math.abs(speed));
    } else if (this.dry > 0) {
      this.dry = Math.max(0, this.dry - dt * (0.012 + 0.0012 * Math.abs(speed))); // tạnh: giọt khô dần, chạy nhanh khô nhanh
    }
    // chạy chậm nước chảy xuống; trên ~65 km/h gió đẩy ngược lên
    const flow = 0.045 * rain + 0.03 - 0.012 * Math.max(0, Math.abs(speed) - 8) - 0.0010 * speed * speed * 0.2;
    this.run += dt * flow * (0.4 + rain);
    this.up += ((flow < 0 ? 1 : 0) - this.up) * Math.min(1, dt * 3);
    const u = this.uniforms;
    u.uWater.value = this.water; u.uDry.value = this.dry; u.uRun.value = this.run; u.uUp.value = this.up;
    if (skyColor) u.uSky.value.copy(skyColor);
    const on = visible && this.active, low = this.postfx.quality === 'low';
    this.lite.visible = on && low;
    this.pass.enabled = on && !low;
  }

  _fill(v) { // phủ kín ảnh bằng một giá trị
    const p = this.sweep.geometry.attributes.position; p.array.fill(0);
    p.array.set([-1, -1, 0, 3, -1, 0, -1, 3, 0]); p.needsUpdate = true;
    this._draw(v);
  }
  _draw(v) {
    const r = this.renderer, old = r.getRenderTarget(), ac = r.autoClear;
    this.sweep.material.uniforms.uV.value = v;
    r.autoClear = false; r.setRenderTarget(this.wipe); r.render(this.sweepScene, this.cam); r.setRenderTarget(old); r.autoClear = ac;
  }

  // blades: [{ pivot:[u,v], a:[u,v], b:[u,v] (hai đầu lưỡi, so với chốt, lúc nằm), from, to }] góc quay rad
  wipeSweep(blades) {
    const p = this.sweep.geometry.attributes.position, B = this.surface.box, N = 8;
    let i = 0;
    p.array.fill(0);
    const put = (w, e, t) => {
      const c = Math.cos(t), s = Math.sin(t), u = w.pivot[0] + e[0] * c + e[1] * s, v = w.pivot[1] - e[0] * s + e[1] * c;
      p.array[i++] = ((u - B.u0) / (B.u1 - B.u0)) * 2 - 1; p.array[i++] = ((v - B.v0) / (B.v1 - B.v0)) * 2 - 1; i++;
    };
    for (const w of blades) for (let k = 0; k < N; k++) {
      const t0 = w.from + ((w.to - w.from) * k) / N, t1 = w.from + ((w.to - w.from) * (k + 1)) / N;
      put(w, w.a, t0); put(w, w.b, t0); put(w, w.b, t1); put(w, w.a, t0); put(w, w.b, t1); put(w, w.a, t1);
    }
    p.needsUpdate = true;
    this._draw(this.water);
  }
}

// Composer có hai ảnh đổi vai, mỗi ảnh kèm độ sâu riêng; không được đọc độ sâu của chính ảnh đang vẽ. Nên:
//  - ảnh đang có KHÔNG giữ độ sâu cảnh → chép ra bản riêng rồi vẽ kính đè ngay lên nó (không đổi vai);
//  - ngược lại → chép sang ảnh kia, vẽ ở đó rồi đổi vai.
class WetGlassPass extends Pass {
  constructor(owner) {
    super();
    this.o = owner;
    this.tmp = null;
    this.copy = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D t; varying vec2 v; void main(){ gl_FragColor = textureLod(t, v, 0.0); }' }));
  }
  render(renderer, writeBuffer, readBuffer) {
    const o = this.o, cam = o.postfx.camera, j = o.postfx.taa.jitterUv, w = readBuffer.width, h = readBuffer.height;
    this.needsSwap = readBuffer.depthTexture === o.postfx.taa.sceneDepth;
    if (!this.needsSwap) {
      this.tmp ||= new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
      if (this.tmp.width !== w || this.tmp.height !== h) this.tmp.setSize(w, h);
    }
    this.copy.material.uniforms.t.value = readBuffer.texture;
    renderer.setRenderTarget(this.needsSwap ? writeBuffer : this.tmp);
    this.copy.render(renderer);
    // camera không lệch TAA, nếu không giọt nước sẽ run
    o.cam.projectionMatrix.copy(cam.projectionMatrix);
    if (o.postfx.taa.enabled) { o.cam.projectionMatrix.elements[8] -= 2 * j.x; o.cam.projectionMatrix.elements[9] -= 2 * j.y; }
    o.cam.projectionMatrixInverse.copy(o.cam.projectionMatrix).invert();
    o.cam.matrixWorld.copy(cam.matrixWorld); o.cam.matrixWorldInverse.copy(cam.matrixWorldInverse);
    o.mesh.matrixWorld.copy(o.wrap.matrixWorld);
    o.uniforms.tScene.value = (this.needsSwap ? readBuffer : this.tmp).texture;
    o.uniforms.tDepth.value = o.postfx.taa.sceneDepth;
    const ac = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.needsSwap ? writeBuffer : readBuffer);
    renderer.render(o.scene, o.cam);
    renderer.autoClear = ac;
  }
}
