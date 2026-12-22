import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// KHỬ RĂNG CƯA THEO THỜI GIAN (TAA): mỗi khung hình camera chính lệch đi một phần điểm ảnh (Halton 8 pha), rồi cộng dồn
// các khung trước đã được "dời" về đúng chỗ. Không cần vẽ lại cảnh để lấy vector chuyển động:
//  - cảnh tĩnh: tính lại vị trí từ độ sâu của lượt vẽ chính + ma trận camera khung trước;
//  - xe người chơi: điểm ảnh nào nằm trong hộp bao của xe thì dời theo chuyển động của xe → thân xe và nội thất không nhoè;
//  - vật khác tự chạy (xe AI, lá cây): kẹp màu cũ vào vùng màu lân cận nên không để lại bóng ma rõ.

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
export const JITTER = Array.from({ length: 8 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const COMMON = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;

// Vật trong suốt, mảnh, bay nhanh (mưa, tia nước, khói): không ghi độ sâu nên TAA tưởng là nhiễu và xoá mất.
// Cho chúng ghi "độ mờ" vào kênh alpha của lượt vẽ chính → TAA thấy alpha < 1 thì lấy màu khung hiện tại.
export function markReactive(material) {
  material.blending = THREE.CustomBlending;
  material.blendSrc = THREE.SrcAlphaFactor; material.blendDst = THREE.OneMinusSrcAlphaFactor;
  material.blendSrcAlpha = THREE.ZeroFactor; material.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  return material;
}

export class TAAPass extends Pass {
  constructor(camera) {
    super();
    this.camera = camera;
    this.sceneDepth = null; // PostFX gán mỗi khung
    this.input = null; // ảnh thay cho readBuffer trong khung này (atmosphere_pass.js gán)
    this.jitterUv = new THREE.Vector2();
    this.reset = true;
    this.hist = [null, null];
    this.flip = 0;
    this.size = [1, 1];

    this.prevVP = new THREE.Matrix4();
    this.prevCamPos = new THREE.Vector3();
    this.prevCamQ = new THREE.Quaternion();
    this.dyn = null; // { object, box } vật thể chuyển động có hộp bao (xe người chơi)
    this.prevDyn = new THREE.Matrix4();
    this._vp = new THREE.Matrix4();
    this._inv = new THREE.Matrix4();
    this._pos = new THREE.Vector3();
    this._q = new THREE.Quaternion();

    this.resolveMat = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: null }, tDepth: { value: null }, tHist: { value: null },
        uTexel: { value: new THREE.Vector2() },
        uJitter: { value: this.jitterUv },
        uReproj: { value: new THREE.Matrix4() },
        uReprojDyn: { value: new THREE.Matrix4() },
        uToDyn: { value: new THREE.Matrix4() },
        uBoxMin: { value: new THREE.Vector3(1, 1, 1) },
        uBoxMax: { value: new THREE.Vector3(-1, -1, -1) },
        uReset: { value: 1 },
      },
      vertexShader: VERT,
      fragmentShader: COMMON + /* glsl */ `
        uniform sampler2D tColor, tDepth, tHist;
        uniform vec2 uTexel, uJitter;
        uniform mat4 uReproj, uReprojDyn, uToDyn;
        uniform vec3 uBoxMin, uBoxMax;
        uniform float uReset;

        // Nén HDR (Karis): đốm sáng cực mạnh không còn nhấp nháy
        // và chặn điểm ảnh hỏng (NaN/vô cực): 1 điểm lọt qua là lớp toả sáng loang thành cả màn hình đen
        vec3 squash(vec3 c) {
          if (any(isnan(c)) || any(isinf(c))) return vec3(0.0);
          c = clamp(c, 0.0, 4000.0); return c / (1.0 + luma(c));
        }
        vec3 toYCoCg(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }
        vec3 fromYCoCg(vec3 c) { return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }

        // Lấy mẫu lịch sử Catmull-Rom 5 điểm: giữ nét khi camera di chuyển
        vec3 histSharp(vec2 uv) {
          vec2 sz = 1.0 / uTexel, p = uv * sz, c = floor(p - 0.5) + 0.5, f = p - c;
          vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
          vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
          vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
          vec2 w3 = f * f * (-0.5 + 0.5 * f);
          vec2 w12 = w1 + w2, p0 = (c - 1.0) * uTexel, p3 = (c + 2.0) * uTexel, p12 = (c + w2 / w12) * uTexel;
          vec4 s = vec4(texture2D(tHist, vec2(p12.x, p0.y)).rgb, 1.0) * w12.x * w0.y;
          s += vec4(texture2D(tHist, vec2(p0.x, p12.y)).rgb, 1.0) * w0.x * w12.y;
          s += vec4(texture2D(tHist, p12).rgb, 1.0) * w12.x * w12.y;
          s += vec4(texture2D(tHist, vec2(p3.x, p12.y)).rgb, 1.0) * w3.x * w12.y;
          s += vec4(texture2D(tHist, vec2(p12.x, p3.y)).rgb, 1.0) * w12.x * w3.y;
          return max(s.rgb / s.a, 0.0);
        }

        void main() {
          ivec2 px = ivec2(gl_FragCoord.xy), last = textureSize(tColor, 0) - 1;
          vec3 cur = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), lo = vec3(1e5), hi = vec3(-1e5);
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec3 c = toYCoCg(squash(texelFetch(tColor, clamp(px + ivec2(x, y), ivec2(0), last), 0).rgb));
            m1 += c; m2 += c * c; lo = min(lo, c); hi = max(hi, c);
            if (x == 0 && y == 0) cur = c;
          }
          // Chuyển động lấy theo điểm GẦN nhất quanh đó: viền xe/cột đèn được dời cùng vật, không bị răng cưa
          vec2 duv = vUv;
          float d = texture2D(tDepth, vUv).r;
          for (int i = 0; i < 4; i++) {
            vec2 o = vUv + uTexel * vec2(i < 2 ? -1.0 : 1.0, (i == 0 || i == 2) ? -1.0 : 1.0);
            float dd = texture2D(tDepth, o).r;
            if (dd < d) { d = dd; duv = o; }
          }
          vec4 clip = vec4(duv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
          vec4 loc = uToDyn * clip;
          vec3 l = loc.xyz / loc.w;
          bool dyn = all(greaterThan(l, uBoxMin)) && all(lessThan(l, uBoxMax));
          vec4 pc = (dyn ? uReprojDyn : uReproj) * clip;
          vec2 motion = (duv + uJitter) - (pc.xy / pc.w * 0.5 + 0.5);
          vec2 huv = vUv - motion;

          vec3 outc = cur;
          if (uReset < 0.5 && pc.w > 0.0 && all(greaterThan(huv, vec2(0.0))) && all(lessThan(huv, vec2(1.0)))) {
            float speed = length(motion / uTexel); // điểm ảnh/khung
            vec3 mu = m1 / 9.0, sg = sqrt(max(m2 / 9.0 - mu * mu, 0.0));
            float g = mix(1.35, 1.0, clamp(speed / 6.0, 0.0, 1.0));
            vec3 bmin = max(mu - g * sg, lo), bmax = min(mu + g * sg, hi);
            vec3 h = toYCoCg(histSharp(huv));
            // kéo màu cũ về phía tâm vùng lân cận (không cắt cứng từng kênh nên không lệch màu)
            vec3 ctr = 0.5 * (bmin + bmax), ext = 0.5 * (bmax - bmin) + 1e-4, v = h - ctr, a = abs(v / ext);
            h = ctr + v / max(max(a.x, max(a.y, a.z)), 1.0);
            float k = mix(0.08, 0.16, clamp(speed / 12.0, 0.0, 1.0));
            float react = clamp((1.0 - texelFetch(tColor, px, 0).a) * 3.0, 0.0, 0.9);
            k = max(k, react);
            h = mix(h, cur, react * 0.5);
            outc = mix(h, cur, k);
          }
          gl_FragColor = vec4(max(fromYCoCg(outc), 0.0), 1.0);
        }`,
      depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    });
    this.expandMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: VERT,
      fragmentShader: COMMON + /* glsl */ `
        uniform sampler2D tDiffuse;
        void main() { vec3 c = texture2D(tDiffuse, vUv).rgb; gl_FragColor = vec4(c / max(1.0 - luma(c), 0.004), 1.0); }`,
      depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    });
    this.quad = new FullScreenQuad(this.resolveMat);
  }

  setSize(w, h) {
    this.size = [w, h];
    for (let i = 0; i < 2; i++) {
      this.hist[i]?.dispose();
      this.hist[i] = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    }
    this.resolveMat.uniforms.uTexel.value.set(1 / w, 1 / h);
    this.reset = true;
  }

  // Lệch ma trận chiếu một phần điểm ảnh, gọi ngay trước lượt vẽ chính; trả hàm trả lại nguyên trạng.
  applyJitter(frame) {
    const j = JITTER[frame & 7], P = this.camera.projectionMatrix, e = P.elements;
    const e8 = e[8], e9 = e[9];
    this.jitterUv.set(j[0] / this.size[0], j[1] / this.size[1]);
    e[8] += 2 * this.jitterUv.x; e[9] += 2 * this.jitterUv.y;
    this.camera.projectionMatrixInverse.copy(P).invert();
    return () => { e[8] = e8; e[9] = e9; this.camera.projectionMatrixInverse.copy(P).invert(); };
  }

  render(renderer, writeBuffer, readBuffer) {
    const u = this.resolveMat.uniforms, cam = this.camera;
    // ma trận camera khung này: có lệch (để dựng lại vị trí) và không lệch (để lưu cho khung sau). Tính bằng số thực 64 bit.
    this._inv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert();
    cam.matrixWorld.decompose(this._pos, this._q, _scale);
    if (this._pos.distanceTo(this.prevCamPos) > 5 || this._q.angleTo(this.prevCamQ) > 0.45) this.reset = true; // đổi góc nhìn, dịch chuyển
    u.uReproj.value.multiplyMatrices(this.prevVP, this._inv);
    const o = this.dyn?.object;
    if (o && o.visible) {
      _m.copy(o.matrixWorld).invert();
      u.uToDyn.value.multiplyMatrices(_m, this._inv);
      u.uReprojDyn.value.multiplyMatrices(this.prevDyn, _m).premultiply(this.prevVP).multiply(this._inv);
      u.uBoxMin.value.copy(this.dyn.box.min); u.uBoxMax.value.copy(this.dyn.box.max);
      this.prevDyn.copy(o.matrixWorld);
    } else { u.uBoxMin.value.set(1, 1, 1); u.uBoxMax.value.set(-1, -1, -1); }
    // lưu ma trận KHÔNG lệch
    const e = _p.copy(cam.projectionMatrix).elements;
    e[8] -= 2 * this.jitterUv.x; e[9] -= 2 * this.jitterUv.y;
    this.prevVP.multiplyMatrices(_p, cam.matrixWorldInverse);
    this.prevCamPos.copy(this._pos); this.prevCamQ.copy(this._q);

    const cur = this.hist[this.flip], old = this.hist[1 - this.flip];
    this.flip = 1 - this.flip;
    u.tColor.value = this.input || readBuffer.texture; this.input = null; u.tDepth.value = this.sceneDepth; u.tHist.value = old.texture;
    u.uReset.value = this.reset ? 1 : 0;
    this.reset = false;
    this.quad.material = this.resolveMat;
    renderer.setRenderTarget(cur); this.quad.render(renderer);
    this.expandMat.uniforms.tDiffuse.value = cur.texture;
    this.quad.material = this.expandMat;
    // ảnh đích có thể chính là ảnh đang giữ độ sâu cảnh (kính ướt còn đọc sau đó) → không xoá, không ghi độ sâu
    const ac = renderer.autoClear;
    renderer.autoClear = false;
    this.expandMat.depthTest = this.expandMat.depthWrite = false;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(renderer);
    renderer.autoClear = ac;
  }

  dispose() {
    this.hist.forEach((t) => t?.dispose());
    this.resolveMat.dispose(); this.expandMat.dispose(); this.quad.dispose();
  }
}
const _m = new THREE.Matrix4(), _p = new THREE.Matrix4(), _scale = new THREE.Vector3();
