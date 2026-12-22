// Các lớp xử lý ảnh riêng của Photo Mode (src/features/photo_mode.js): xoá phông theo ống kính thật, nhoè chuyển động
// theo tốc độ xe, cộng dồn nhiều khung, ghép quầng sáng và 6 tông màu. Chỉ được tạo khi mở Photo Mode lần đầu.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const V2 = () => ({ value: new THREE.Vector2() });
const V4 = () => ({ value: new THREE.Vector4(1, 1, 0, 0) });
const T = () => ({ value: null });
const F = (v = 0) => ({ value: v });

function mat(uniforms, frag, extra = {}) {
  return new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: 'precision highp float; varying vec2 vUv;\n' + frag,
    depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, ...extra,
  });
}

// Độ sâu (0..1) → khoảng cách dọc trục nhìn (m, dương). uP = (P[10], P[14]) của ma trận chiếu.
const LIN = 'uniform highp sampler2D tDepth; uniform vec2 uP; float lin(float d) { return uP.y / (d * 2.0 - 1.0 + uP.x); }\n';

// Vòng tròn nhoè (bán kính, điểm ảnh) theo thấu kính mỏng: r = uK·|d − s| / d, với uK = f² / (N·(s − f)) tính ra điểm ảnh.
// Gom theo đĩa góc vàng 64 mẫu. Mẫu nằm SAU điểm đang xét bị giới hạn theo độ nhoè của chính điểm đó nên hậu cảnh mờ
// không lem lên xe nét; mẫu nằm trước chỉ góp màu nếu vòng nhoè của nó phủ tới đây nên mép xe nét không lem ra nền.
const DOF = LIN + /* glsl */ `
  uniform sampler2D tColor; uniform vec2 uTexel; uniform float uK, uFocus, uMax, uRot, uJit;
  float coc(float z) { return clamp(uK * abs(z - uFocus) / max(z, 0.05), 0.0, uMax); }
  vec3 safe(vec3 c) { return any(isnan(c)) || any(isinf(c)) ? vec3(0.0) : min(c, vec3(200.0)); }
  void main() {
    float z0 = lin(texture2D(tDepth, vUv).r), c0 = coc(z0);
    vec3 col = safe(texture2D(tColor, vUv).rgb);
    float tot = 1.0;
    for (int i = 0; i < 64; i++) {
      float r = sqrt((float(i) + uJit) / 64.0) * uMax, a = float(i) * 2.39996323 + uRot;
      vec2 uv = vUv + vec2(cos(a), sin(a)) * r * uTexel;
      vec3 s = safe(textureLod(tColor, uv, 0.0).rgb);
      float z = lin(textureLod(tDepth, uv, 0.0).r), c = coc(z);
      if (z > z0) c = min(c, c0 * 2.0);
      float m = smoothstep(r - 0.75, r + 0.75, c);
      col += mix(col / tot, s, m);
      tot += 1.0;
    }
    gl_FragColor = vec4(col / tot, 1.0);
  }`;

// Nhoè chuyển động: camera đi cùng xe nên xe đứng yên trong ảnh, còn cảnh trôi ngược lại theo vận tốc xe.
// uMove: quãng đường camera đi trong thời gian mở màn trập, tính trong hệ toạ độ camera. Điểm thuộc hộp bao xe giữ nguyên.
const MOTION = LIN + /* glsl */ `
  uniform sampler2D tColor; uniform mat4 uProj, uInvProj, uToCar;
  uniform vec3 uMove, uBoxMin, uBoxMax; uniform float uJit;
  vec3 viewPos(vec2 uv, float d) { vec4 q = uInvProj * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return q.xyz / q.w; }
  bool isCar(vec3 p) { vec3 l = (uToCar * vec4(p, 1.0)).xyz; return all(greaterThan(l, uBoxMin)) && all(lessThan(l, uBoxMax)); }
  vec2 proj(vec3 p) { p.z = min(p.z, -0.15); vec4 q = uProj * vec4(p, 1.0); return q.xy / q.w * 0.5 + 0.5; }
  void main() {
    vec4 c = texture2D(tColor, vUv);
    vec3 p = viewPos(vUv, texture2D(tDepth, vUv).r);
    if (isCar(p)) { gl_FragColor = c; return; }
    vec2 v = proj(p + uMove * 0.5) - proj(p - uMove * 0.5);
    float len = length(v);
    if (len > 0.25) v *= 0.25 / len;
    vec3 sum = c.rgb; float w = 1.0;
    for (int i = 0; i < 24; i++) {
      vec2 uv = vUv + v * ((float(i) + uJit) / 24.0 - 0.5);
      if (isCar(viewPos(uv, textureLod(tDepth, uv, 0.0).r))) continue;
      sum += textureLod(tColor, uv, 0.0).rgb; w += 1.0;
    }
    gl_FragColor = vec4(sum / w, 1.0);
  }`;

const ADD = /* glsl */ `
  uniform sampler2D tColor, tBloom; uniform vec4 uRect; uniform float uBloom;
  void main() {
    vec3 c = texture2D(tColor, vUv).rgb;
    if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
    gl_FragColor = vec4(c + texture2D(tBloom, vUv * uRect.xy + uRect.zw).rgb * uBloom, 1.0);
  }`;

// 6 tông màu, áp trên ảnh đã nén sáng (sRGB). 0 Tự nhiên, 1 Phim ấm, 2 Lạnh, 3 Chiều vàng, 4 Đen trắng, 5 Forza.
const LOOK = /* glsl */ `
  uniform sampler2D tColor; uniform int uLook; uniform vec4 uRect;
  float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
  vec3 sat(vec3 c, float s) { return mix(vec3(lum(c)), c, s); }
  vec3 curve(vec3 c, float k) { return mix(c, c * c * (3.0 - 2.0 * c), k); }
  void main() {
    vec3 c = clamp(texture2D(tColor, vUv).rgb, 0.0, 1.0);
    float l = lum(c);
    if (uLook == 1) { c = sat(c, 0.90) * vec3(1.05, 1.0, 0.92); c = c * 0.93 + vec3(0.045, 0.035, 0.028); c = curve(clamp(c, 0.0, 1.0), 0.18); }
    else if (uLook == 2) { c = sat(c, 0.88) * mix(vec3(0.90, 0.99, 1.12), vec3(0.96, 1.0, 1.04), l); c = curve(clamp(c, 0.0, 1.0), 0.15); }
    else if (uLook == 3) { c = sat(c, 1.08) * mix(vec3(1.02, 0.94, 0.88), vec3(1.14, 1.02, 0.80), smoothstep(0.1, 0.9, l)); c = curve(clamp(c, 0.0, 1.0), 0.22); }
    else if (uLook == 4) { c = curve(vec3(dot(c, vec3(0.30, 0.60, 0.10))), 0.45); }
    else if (uLook == 5) { c = curve(c, 0.35); c = sat(c, 1.18) * mix(vec3(0.90, 1.02, 1.08), vec3(1.07, 1.0, 0.91), smoothstep(0.15, 0.8, l)); }
    // hạt rất nhẹ theo toạ độ cả khung ảnh, chống vằn dải màu ở trời
    vec2 p = vUv * uRect.xy + uRect.zw;
    c += (fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }`;

const COPY = 'uniform sampler2D tColor; uniform float uA; void main() { gl_FragColor = vec4(texture2D(tColor, vUv).rgb, uA); }';
const PROBE = LIN + 'uniform vec2 uAt; void main() { gl_FragColor = vec4(lin(texture2D(tDepth, uAt).r), 0.0, 0.0, 1.0); }';

export class PhotoShaders {
  constructor() {
    const P = () => ({ tDepth: T(), uP: V2() });
    this.dof = mat({ ...P(), tColor: T(), uTexel: V2(), uK: F(), uFocus: F(5), uMax: F(), uRot: F(), uJit: F(0.5) }, DOF);
    this.motion = mat({ ...P(), tColor: T(), uProj: { value: new THREE.Matrix4() }, uInvProj: { value: new THREE.Matrix4() }, uToCar: { value: new THREE.Matrix4() }, uMove: { value: new THREE.Vector3() }, uBoxMin: { value: new THREE.Vector3() }, uBoxMax: { value: new THREE.Vector3() }, uJit: F(0.5) }, MOTION);
    this.add = mat({ tColor: T(), tBloom: T(), uRect: V4(), uBloom: F(1) }, ADD);
    this.look = mat({ tColor: T(), uLook: { value: 0 }, uRect: V4() }, LOOK);
    this.copy = mat({ tColor: T(), uA: F(1) }, COPY);
    // cộng dồn trung bình: khung thứ k trộn vào với tỉ lệ 1/(k+1)
    this.accum = mat({ tColor: T(), uA: F(1) }, COPY, { blending: THREE.NormalBlending, transparent: true });
    this.probe = mat({ ...P(), uAt: V2() }, PROBE);
    this.quad = new FullScreenQuad(this.copy);
  }

  // Vẽ một lớp vào đích `target` (null = màn hình)
  draw(renderer, material, target) {
    this.quad.material = material;
    renderer.setRenderTarget(target);
    this.quad.render(renderer);
  }
}
