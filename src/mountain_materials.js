// Vật liệu khu đèo: đất rừng 5 lớp (mảng ảnh), mặt đường đèo, lề + rãnh, núi xa.
import * as THREE from 'three';
import { SHOULDER } from './mountain_field.js';
import { addHeadlightRetro } from './city_nt.js';
import { writeReflectivity } from './ssr_pass.js';

const SHOULDER_STR = SHOULDER.toFixed(2);

const NOISE = /* glsl */ `
float mtHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float mtN(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f); return mix(mix(mtHash(i), mtHash(i + vec2(1.0, 0.0)), u.x), mix(mtHash(i + vec2(0.0, 1.0)), mtHash(i + vec2(1.0)), u.x), u.y); }
// thảm rừng nhìn từ xa: từng tán cây tròn ~9 m, kẽ tối, vài sắc xanh
vec4 mtCanopy(vec2 p) {
  vec2 g = p / 9.0, id = floor(g), f = fract(g); float best = 9.0; vec2 bid = id; vec2 bo = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 c = vec2(float(i), float(j)); float h = mtHash(id + c), h2 = mtHash(id + c + 17.3); vec2 o = c + vec2(h, h2) * 0.8 + 0.1 - f; float d = dot(o, o) / (0.55 + 0.75 * h2); if (d < best) { best = d; bid = id + c; bo = o; } }
  float h = mtHash(bid + 5.7), big = mtN(p * 0.006);
  vec3 c = mix(vec3(0.014, 0.030, 0.011), vec3(0.036, 0.058, 0.018), h * 0.7 + big * 0.3);
  c = mix(c, vec3(0.055, 0.068, 0.024), step(0.95, h) * 0.6);
  return vec4(c * mix(1.15, 0.38, smoothstep(0.15, 0.85, best)), 0.0);
}
vec3 mtCanopyN(vec2 p) { float e = 1.4; float a = mtCanopy(p).g, b = mtCanopy(p + vec2(e, 0.0)).g, c = mtCanopy(p + vec2(0.0, e)).g; return vec3(a - b, 0.0, a - c) * 9.0; }
`;
const COMMON = { uWet: 1, uNight: 1, uOff: 1, tC: 1, tN: 1, uTex: 1, uMeters: 1 };
const bind = (sh, U) => { for (const k in COMMON) sh.uniforms[k] = U[k]; };
const HEAD = `uniform float uWet; uniform vec2 uOff; uniform highp sampler2DArray tC; uniform highp sampler2DArray tN; uniform float uTex; uniform float uMeters[5]; varying vec3 vMP;\n`;
const VPOS = '#include <worldpos_vertex>\nvMP = (modelMatrix * vec4(transformed, 1.0)).xyz; vMP.xz -= uOff;';
// nghiêng pháp tuyến hình học theo độ lệch cho trong hệ thế giới
const BUMP_W = 'normal = normalize((viewMatrix * vec4(normalize(_wn + _dn), 0.0)).xyz);';

export function terrainMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  m.name = 'Dat_rung';
  m.onBeforeCompile = (sh) => {
    bind(sh, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uOff; attribute vec4 aG; varying vec4 vG; varying vec3 vMP; varying vec3 vMN;').replace('#include <worldpos_vertex>', VPOS + ' vG = aG; vMN = normal.xyz;');
    if (!sh.vertexShader.includes('vG = aG')) sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvMP = (modelMatrix * vec4(transformed, 1.0)).xyz; vMP.xz -= uOff; vG = aG; vMN = normal.xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${HEAD}varying vec4 vG; varying vec3 vMN;\n${NOISE}
        // một lớp: màu + độ cao (a), pháp tuyến xy + nhám + AO; vách dốc chiếu ngang
        void mtLayer(float k, float steep, vec3 wn, out vec4 c, out vec4 n, out vec3 dn) {
          float s = 1.0 / uMeters[int(k)];
          vec2 a = vMP.xz * s, b = (abs(wn.x) > abs(wn.z) ? vMP.zy : vMP.xy) * s;
          vec2 ax = dFdx(a), ay = dFdy(a), bx = dFdx(b), by = dFdy(b);
          // chống lộ ô lặp: trộn hai lần lấy mẫu lệch nhau theo nhiễu lớn
          float mx = smoothstep(0.35, 0.65, mtN(vMP.xz * 0.23 + k * 7.0));
          vec2 o = vec2(0.37, 0.61); mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
          if (steep < 0.99) {
            // lồi lõm theo góc nhìn (parallax) trong 14 m quanh máy: hòn đất, lá, đá dăm che khuất nhau
            vec3 V = cameraPosition - vec3(vMP.x + uOff.x, vMP.y, vMP.z + uOff.y); float vd = length(V);
            if (vd < 14.0) {
              float dep = (k < 0.5 ? 0.055 : k < 1.5 ? 0.06 : k < 2.5 ? 0.20 : k < 3.5 ? 0.07 : 0.03) * smoothstep(14.0, 8.0, vd) * uTex;
              vec2 pv = V.xz / max(V.y, 0.32 * vd) * dep * s, a0 = a; float h = 1.0 - textureGrad(tC, vec3(a, k), ax, ay).a;
              for (int i = 0; i < 3; i++) { a = a0 - pv * h; h = mix(h, 1.0 - textureGrad(tC, vec3(a, k), ax, ay).a, 0.6); }
              a = a0 - pv * h;
            }
            vec4 c0 = textureGrad(tC, vec3(a, k), ax, ay), n0 = textureGrad(tN, vec3(a, k), ax, ay);
            if (mx > 0.01) { vec2 q = R * a * 0.83 + o; vec4 c1 = textureGrad(tC, vec3(q, k), ax, ay), n1 = textureGrad(tN, vec3(q, k), ax, ay); c0 = mix(c0, c1, mx); n1.xy = (n1.xy * 2.0 - 1.0) * R * 0.5 + 0.5; n0 = mix(n0, n1, mx); }
            vec2 t = n0.xy * 2.0 - 1.0; c = c0; n = n0; dn = vec3(t.x, 0.0, -t.y);
          }
          if (steep > 0.01) {
            vec4 c0 = textureGrad(tC, vec3(b, k), bx, by), n0 = textureGrad(tN, vec3(b, k), bx, by);
            vec2 t = n0.xy * 2.0 - 1.0; vec3 d2 = abs(wn.x) > abs(wn.z) ? vec3(0.0, t.y, t.x) : vec3(t.x, t.y, 0.0);
            if (steep > 0.99) { c = c0; n = n0; dn = d2; } else { c = mix(c, c0, steep); n = mix(n, n0, steep); dn = mix(dn, d2, steep); }
          }
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 _wn = normalize(vMN), _dn = vec3(0.0); float _rough = 0.95, _ao = 1.0, _cd = distance(vMP.xz + uOff, cameraPosition.xz);
        {
          float slope = 1.0 - _wn.y, n1 = mtN(vMP.xz * 0.31), n2 = mtN(vMP.xz * 0.045 + 3.0), n3 = mtN(vMP.xz * 1.7);
          float cut = vG.r, verge = vG.g, dip = vG.b;
          float w[5];
          w[2] = smoothstep(0.24, 0.42, slope + (n1 - 0.5) * 0.18 + (n2 - 0.5) * 0.10) * (0.55 + 0.6 * smoothstep(0.35, 0.6, n2));      // đá
          w[1] = max(cut * smoothstep(0.06, 0.22, slope + n1 * 0.10) * (1.15 - w[2]), smoothstep(0.62, 0.8, n2) * 0.35);                  // đất đỏ
          w[4] = smoothstep(0.55, 1.0, verge) * smoothstep(0.35, 0.75, n1 * 0.6 + n3 * 0.4) * 0.9;                                         // đá dăm lẫn đất
          w[3] = verge * 0.95 * smoothstep(0.42, 0.12, slope) + smoothstep(0.55, 0.75, n1) * 0.35 * (1.0 - slope * 2.0) + cut * 0.35 * n3; // cỏ
          w[0] = 0.62 * smoothstep(0.55, 0.2, slope) + 0.12;                                                                              // lá mục
          if (vG.a < 0.98) {
            int i0 = 0, i1 = 1; for (int i = 1; i < 5; i++) if (w[i] > w[i0]) i0 = i; if (i0 == 1) i1 = 0; for (int i = 0; i < 5; i++) if (i != i0 && w[i] > w[i1]) i1 = i;
            float steep = smoothstep(0.30, 0.46, slope); vec4 ca, na, cb, nb; vec3 da, db;
            mtLayer(float(i0), steep, _wn, ca, na, da);
            float r = w[i1] / max(w[i0], 1e-3);
            if (i0 == 1) ca.rgb = mix(vec3(dot(ca.rgb, vec3(0.33))), ca.rgb, 0.68) * vec3(0.88, 0.86, 0.84); ca.rgb = i0 == 0 ? mix(vec3(dot(ca.rgb, vec3(0.33))), ca.rgb, 0.72) * vec3(0.90, 0.95, 0.92) : ca.rgb; vec4 c = ca, n = na; vec3 d = da;
            if (r > 0.45) { mtLayer(float(i1), steep, _wn, cb, nb, db); float ha = ca.a + 1.0, hb = cb.a + smoothstep(0.45, 1.0, r); float t = clamp((hb - ha + 0.22) / 0.44, 0.0, 1.0); c = mix(ca, cb, t); n = mix(na, nb, t); d = mix(da, db, t); }
            float moss = smoothstep(0.5, 0.8, n2 + dip * 0.35) * (1.0 - cut * 0.7) * smoothstep(0.0, 0.3, slope);
            c.rgb = mix(c.rgb, c.rgb * vec3(0.55, 0.85, 0.35) + vec3(0.004, 0.012, 0.002), moss * 0.55);
            float wet = clamp(uWet * 0.9 + dip * 0.25 - 0.1, 0.0, 1.0), pud = smoothstep(0.55, 0.85, uWet) * smoothstep(0.42, 0.2, c.a) * smoothstep(0.12, 0.03, slope);
            c.rgb *= mix(1.0, 0.55, wet) * (0.78 + 0.34 * n2) * (0.72 + 0.28 * n.a);
            diffuseColor.rgb = mix(vec3(0.07, 0.055, 0.035), c.rgb, uTex); _rough = mix(mix(0.95, n.b, uTex) * mix(1.0, 0.72, wet), 0.07, pud); _ao = mix(1.0, n.a, uTex);
            _dn = d * uTex * mix(1.0, 0.0, pud) * smoothstep(160.0, 30.0, _cd) * 0.9;
          }
          if (vG.a > 0.02) { vec4 k = mtCanopy(vMP.xz); float t = vG.a; diffuseColor.rgb = mix(diffuseColor.rgb, k.rgb, t); _rough = mix(_rough, 0.92, t); _dn = mix(_dn, _cd < 2600.0 ? mtCanopyN(vMP.xz) : vec3(0.0), t); }
          diffuseColor.rgb *= mix(0.72, 1.12, smoothstep(0.75, 0.2, dip));
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = _rough;')
      .replace('#include <normal_fragment_maps>', BUMP_W)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= _ao; reflectedLight.indirectSpecular *= _ao * (0.35 + 0.65 * step(0.2, 1.0 - _rough));');
    addHeadlightRetro(sh, 'vec3(0.016 + 0.10 * diffuseColor.rgb)'); // đèn pha rọi: mặt nhám hắt ngược về phía người lái
  };
  m.customProgramCacheKey = () => 'mtDat3';
  return m;
}

// Đá rời (InstancedMesh): ảnh đá chiếu ba mặt theo toạ độ riêng từng hòn
export function rockMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, color: 0x5d5850 });
  m.name = 'Da_lan';
  m.onBeforeCompile = (sh) => {
    bind(sh, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMP; varying vec3 vMN; varying float vMR;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vMN = normal; vMP = position; vMR = 0.0;
      #ifdef USE_INSTANCING
        vMP = position * length(instanceMatrix[0].xyz) + instanceMatrix[3].xyz * 0.37; vMR = fract(instanceMatrix[3].x * 0.731);
      #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}varying vec3 vMN; varying float vMR;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float _rr = 0.9; vec3 _an = abs(normalize(vMN)); vec2 _u = _an.y > max(_an.x, _an.z) ? vMP.xz : _an.x > _an.z ? vMP.zy : vMP.xy;
        if (uTex > 0.5) { vec4 c = texture(tC, vec3(_u / 2.6, 2.0)); vec4 q = texture(tN, vec3(_u / 2.6, 2.0)); _rr = q.b; diffuseColor.rgb = c.rgb * mix(0.62, 1.0, vMR) * q.a; }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.07, 0.022), smoothstep(0.45, 0.9, vMN.y) * smoothstep(0.3, 0.7, vMR + mtN(_u * 3.0) * 0.5 - 0.2) * 0.75);
        float wet = smoothstep(0.35, 0.95, uWet); diffuseColor.rgb *= mix(1.0, 0.58, wet); _rr *= mix(1.0, 0.55, wet);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = _rr;');
    addHeadlightRetro(sh, 'vec3(0.016 + 0.08 * diffuseColor.rgb)'); // đèn pha rọi: mặt nhám hắt ngược về phía người lái
  };
  m.customProgramCacheKey = () => 'mtDa2';
  return m;
}

export function ridgeMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  m.name = 'Nui_xa';
  m.onBeforeCompile = (sh) => {
    bind(sh, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vMP;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { float a = mtN(vMP.xz * 0.012), b = mtN(vMP.xz * 0.0031 + 4.0), c = mtN(vMP.xz * 0.05); diffuseColor.rgb = mix(vec3(0.016, 0.032, 0.013), vec3(0.038, 0.056, 0.020), a * 0.6 + b * 0.4) * (0.65 + 0.6 * c);
          float low = smoothstep(-60.0, -200.0, vMP.y); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.10, 0.13, 0.045), vec3(0.17, 0.14, 0.08), step(0.6, a)), low * 0.8); }`);
  };
  m.customProgramCacheKey = () => 'mtNui1';
  return m;
}

export function roadMaterial(base, U) {
  const m = base ? base.clone() : new THREE.MeshStandardMaterial({ color: 0x2a2c2f });
  m.name = 'Mat_duong_deo'; m.side = THREE.FrontSide;
  m.onBeforeCompile = (sh) => {
    bind(sh, U); sh.uniforms.uMark = U.uMark; sh.uniforms.uTrack = U.uTrack;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aR; varying vec4 vR; varying vec3 vMP; uniform vec2 uOff;')
      .replace('#include <uv_vertex>', `vR = aR; vec2 _uv = vec2(aR.x, aR.y) / 3.2;
        #ifdef USE_MAP
          vMapUv = _uv;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = _uv;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv = _uv;
        #endif`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMP = (modelMatrix * vec4(position, 1.0)).xyz; vMP.xz -= uOff;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}varying vec4 vR; uniform float uMark, uTrack;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float _rr = 0.86, _pud = 0.0, _lineA = 0.0; vec3 _litN = vec3(0.0); float _lit = 0.0;
        {
          float lat = vR.x, s = vR.y, w = vR.z, e = w - abs(lat);
          float n1 = mtN(vMP.xz * 0.35), n2 = mtN(vMP.xz * 0.07 + 2.0), n3 = mtN(vMP.xz * 2.6), fw = max(fwidth(lat), 1e-4), fs = max(fwidth(s), 1e-4);
          vec3 c = mix(diffuseColor.rgb, vec3(0.062, 0.063, 0.062), 0.45);
          float tr = exp(-pow((abs(abs(lat) - uTrack) - 0.75) / 0.34, 2.0));
          c *= 1.0 - 0.16 * tr + 0.14 * (n2 - 0.5);                                              // vệt bánh sẫm, mảng cũ mới
          float mend = smoothstep(0.70, 0.73, mtN(vec2(lat * 0.21, s * 0.075) + 11.0)); c = mix(c, c * 0.68, mend * 0.8);
          float crack = smoothstep(0.018, 0.0, abs(mtN(vec2(lat * 0.9 + n1 * 1.1, s * 0.6)) - 0.5)) * smoothstep(0.58, 0.72, mtN(vec2(lat * 0.13 + 5.0, s * 0.045))); crack *= smoothstep(0.45, 0.6, mtN(vMP.xz * 1.3 + 9.0)); c *= 1.0 - 0.45 * crack * smoothstep(60.0, 10.0, distance(vMP.xz + uOff, cameraPosition.xz));
          // vạch: tim đường vàng (liền ở khúc cua, đứt 3 m cách 5 m ở đoạn thẳng), hai mép trắng; mòn dần
          float wear = smoothstep(0.18, 0.55, n3 * 0.55 + n1 * 0.6);
          float mid = smoothstep(fw, -fw, abs(lat) - 0.075); float ds = mod(s, 8.0); float dash = smoothstep(-fs, fs, ds) * smoothstep(fs, -fs, ds - 3.0);
          mid *= mix(dash, 1.0, step(0.5, vR.w)) * uMark;
          float ed = smoothstep(fw, -fw, abs(e - 0.28) - 0.075) * uMark;
          c = mix(c, vec3(0.62, 0.38, 0.045), mid * wear * 0.9); c = mix(c, vec3(0.56), ed * wear * 0.82); _lineA = max(mid, ed) * wear;
          // mép đường: bùn đất, rêu, lá rụng gió dồn vào (dùng chính ảnh lá mục của rừng)
          float dirt = smoothstep(0.75, 0.0, e + (n1 - 0.5) * 0.7); c = mix(c, vec3(0.105, 0.075, 0.048), dirt * 0.55);
          if (uTex > 0.5) {
            vec4 l = texture(tC, vec3(vMP.xz / uMeters[0], 0.0)), ln = texture(tN, vec3(vMP.xz / uMeters[0], 0.0));
            float cover = smoothstep(1.3, 0.0, e + (n1 - 0.5) * 1.2) * 0.75 + smoothstep(0.66, 0.9, n2) * 0.30 * (1.0 - tr) + 0.05;
            _lit = smoothstep(1.0 - cover, 1.12 - cover, l.a * 0.8 + n3 * 0.2) * (1.0 - 0.7 * tr);
            c = mix(c, l.rgb * 1.25, _lit); vec2 t = ln.xy * 2.0 - 1.0; _litN = vec3(t.x, 0.0, -t.y) * _lit;
          }
          float wet = smoothstep(0.35, 0.95, uWet); _pud = smoothstep(0.70, 0.95, uWet) * smoothstep(0.52, 0.70, n2 * 0.65 + n1 * 0.35 + tr * 0.12) * (1.0 - _lit);
          c *= mix(1.0, 0.56, wet); _rr = mix(mix(0.88, 0.80, tr), 0.34, wet * 0.85); _rr = mix(_rr, 0.045, _pud); _rr = mix(_rr, 0.75, _lit * (1.0 - wet * 0.5));
          diffuseColor.rgb = c;
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = _rr;')
      .replace('#include <normal_fragment_maps>', `
        { vec3 _wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz); vec3 _dn = _litN * 0.9;
        #ifdef USE_NORMALMAP
          vec2 _t = (texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0) * normalScale * (1.0 - _lit) * (1.0 - _pud) * (1.0 - 0.6 * _lineA); _dn += vec3(_t.x, 0.0, -_t.y) * smoothstep(90.0, 15.0, distance(vMP.xz + uOff, cameraPosition.xz)) * 0.6;
        #endif
        ${BUMP_W} }`);
    writeReflectivity(sh, '(0.02 + 0.98 * pow(1.0 - max(dot(normalize(vViewPosition), normal), 0.0), 5.0)) * (_pud * 0.96 + smoothstep(0.6, 0.95, uWet) * 0.34 * (1.0 - _lit))');
    addHeadlightRetro(sh, 'vec3(mix(0.020, 0.130, _lineA) * (1.0 - 0.85 * _pud))'); // đèn pha rọi: mặt nhám hắt ngược về phía người lái
  };
  m.customProgramCacheKey = () => 'mtDuong4';
  return m;
}

export function sideMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92 });
  m.name = 'Le_ranh';
  m.onBeforeCompile = (sh) => {
    bind(sh, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aS; varying vec4 vS; varying vec3 vMP; uniform vec2 uOff;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = aS; vMP = (modelMatrix * vec4(position, 1.0)).xyz; vMP.xz -= uOff;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}varying vec4 vS;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float _rr = 0.92; vec3 _dn = vec3(0.0);
        {
          float n1 = mtN(vMP.xz * 0.6), n2 = mtN(vMP.xz * 3.1); vec3 grav = vec3(0.15, 0.125, 0.095), lit = vec3(0.05, 0.035, 0.02); float hg = n2, hl = n1;
          if (uTex > 0.5) { vec4 g = texture(tC, vec3(vMP.xz / uMeters[4], 4.0)), l = texture(tC, vec3(vMP.xz / uMeters[0], 0.0)); vec2 t = texture(tN, vec3(vMP.xz / uMeters[4], 4.0)).xy * 2.0 - 1.0; grav = g.rgb; lit = l.rgb; hg = g.a; hl = l.a; _dn = vec3(t.x, 0.0, -t.y) * 0.8; }
          // bê tông rãnh: xám ố, rêu bám, khe nối 2 m
          vec3 con = mix(vec3(0.20, 0.195, 0.18), vec3(0.075, 0.085, 0.055), smoothstep(0.35, 0.75, n1 * 0.7 + n2 * 0.3)) * (0.85 + 0.25 * n2); con *= 1.0 - 0.6 * smoothstep(0.03, 0.0, abs(mod(vS.z, 2.0) - 1.0));
          float k = step(0.5, vS.x) * step(vS.x, 1.5), so = smoothstep(1.5, 1.6, vS.x); vec3 c = mix(grav, con, k); _dn *= 1.0 - k; if (uTex > 0.5) c = mix(c, mix(vec3(dot(texture(tC, vec3(vMP.xz / uMeters[1], 1.0)).rgb, vec3(0.33))), texture(tC, vec3(vMP.xz / uMeters[1], 1.0)).rgb, 0.68) * 0.86, so); else c = mix(c, vec3(0.11, 0.07, 0.04), so);
          float deep = smoothstep(0.3, 0.42, vS.y - ${SHOULDER_STR}) * smoothstep(0.75, 0.6, vS.y - ${SHOULDER_STR}) * k; // lá mục đọng đáy rãnh
          float cover = mix(0.28 + 0.4 * n1, 0.75, deep); float a = smoothstep(1.0 - cover, 1.15 - cover, hl); c = mix(c, lit * 1.1, a);
          float wet = smoothstep(0.35, 0.95, uWet); c *= mix(1.0, 0.55, wet); _rr = mix(0.92, 0.5, wet); _rr = mix(_rr, 0.08, deep * smoothstep(0.7, 0.95, uWet) * (1.0 - a));
          diffuseColor.rgb = c;
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = _rr;')
      .replace('#include <normal_fragment_maps>', `{ vec3 _wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz); ${BUMP_W} }`);
    addHeadlightRetro(sh, 'vec3(0.016 + 0.08 * diffuseColor.rgb)'); // đèn pha rọi: mặt nhám hắt ngược về phía người lái
  };
  m.customProgramCacheKey = () => 'mtLe2';
  return m;
}

// Nạp 5 lớp ảnh đất vào hai mảng ảnh: C = màu + độ cao, N = pháp tuyến xy + nhám + AO
export async function loadGroundTextures(U, assetUrl, renderer) {
  const base = './assets/textures/forest/';
  const info = await fetch(assetUrl(base + 'info.json')).then((r) => { if (!r.ok) throw new Error('thiếu ảnh đất rừng'); return r.json(); });
  const S = 1024, n = info.layers.length, C = new Uint8Array(S * S * 4 * n), D = new Uint8Array(S * S * 4 * n);
  const cv = document.createElement('canvas'); cv.width = cv.height = S; const c2 = cv.getContext('2d', { willReadFrequently: true });
  // tải và giải nén cả 15 ảnh cùng lúc (trước đây lần lượt, máy yếu phải chờ rất lâu mới hết đất trơn)
  const bmps = new Map(info.layers.flatMap((l) => ['c', 'n', 'h'].map((t) => { const u = `${base}${l.name}_${t}.webp`; return [u, fetch(assetUrl(u)).then((r) => r.blob()).then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }))]; })));
  await Promise.all(bmps.values());
  const px = async (u) => { const bmp = await bmps.get(u); c2.drawImage(bmp, 0, 0, S, S); bmp.close?.(); return c2.getImageData(0, 0, S, S).data; };
  for (let k = 0; k < n; k++) {
    const nm = info.layers[k].name, o = k * S * S * 4;
    const c = await px(`${base}${nm}_c.webp`); for (let i = 0; i < c.length; i += 4) { C[o + i] = c[i]; C[o + i + 1] = c[i + 1]; C[o + i + 2] = c[i + 2]; }
    const nn = await px(`${base}${nm}_n.webp`); for (let i = 0; i < nn.length; i += 4) { D[o + i] = nn[i]; D[o + i + 1] = nn[i + 1]; D[o + i + 2] = nn[i + 2]; }
    const h = await px(`${base}${nm}_h.webp`); for (let i = 0; i < h.length; i += 4) { C[o + i + 3] = h[i]; D[o + i + 3] = h[i + 1]; }
    U.uMeters.value[k] = info.layers[k].meters;
  }
  const mk = (d, srgb) => { const t = new THREE.DataArrayTexture(d, S, S, n); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
  U.tC.value = mk(C, true); U.tN.value = mk(D, false); U.uTex.value = 1;
  renderer?.initTexture(U.tC.value); renderer?.initTexture(U.tN.value);
}
