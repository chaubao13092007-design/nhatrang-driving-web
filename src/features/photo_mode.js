// Photo Mode (phím O): đóng băng thế giới, máy ảnh bay tự do, ống kính thật (tiêu cự, khẩu độ, lấy nét), màn trập, chỉnh xe
// và trời, tông màu, chụp PNG 4K bằng cách ghép ô + cộng dồn nhiều khung. Đóng lại thì mọi thứ trở về đúng như trước.
// Vòng lặp chính dừng hẳn khi ctx.freeze có hàm (main.js): ở đây tự vẽ. Đóng Photo Mode thì không tốn gì.
import * as THREE from 'three';
import { registerFeature } from '../core/features.js';
import { PhotoShaders } from '../photo_dof.js';
import { JITTER } from '../taa_pass.js';

const SENSOR_H = 24; // mm: khung phim full-frame
const MAX_DIST = 60, MIN_CLEAR = 0.25;
const GUARD = 128, TILES = 3, SAMPLES = 24, PREVIEW_SAMPLES = 16, W4K = 3840, H4K = 2160;
const STOPS = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16];
const SHUTTERS = [0, 1 / 250, 1 / 125, 1 / 60, 1 / 30, 1 / 15];
const LOOKS = ['Tự nhiên', 'Phim ấm', 'Lạnh', 'Chiều vàng', 'Đen trắng', 'Forza'];
const DEG = Math.PI / 180;
const clamp = THREE.MathUtils.clamp;
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const focalToFov = (f) => (2 * Math.atan(SENSOR_H / 2 / f)) / DEG;

let C = null; // ctx
let S = null; // trạng thái đang mở (null = đóng)
let G = null; // đồ vẽ (tạo lần đầu)
const ui = {};

const _v = new THREE.Vector3(), _f = new THREE.Vector3(), _r = new THREE.Vector3(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _m = new THREE.Matrix4(), _size = new THREE.Vector2();

// ------------------------------------------------------------------ đích vẽ
function makeRT(w, h, type = THREE.HalfFloatType) {
  return new THREE.WebGLRenderTarget(w, h, { type, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
}
function fit(rt, w, h) { if (rt.width !== w || rt.height !== h) rt.setSize(w, h); return rt; }

function graphics() {
  G ||= {
    sh: new PhotoShaders(),
    a: makeRT(2, 2), b: makeRT(2, 2), acc: makeRT(2, 2), hdr: makeRT(2, 2),
    ldr: makeRT(2, 2, THREE.UnsignedByteType), out: makeRT(2, 2, THREE.UnsignedByteType),
    bloom: makeRT(2, 2), ssr: makeRT(2, 2), probe: makeRT(1, 1, THREE.FloatType),
  };
  return G;
}
// trả lại bộ nhớ card khi đóng
function freeTargets() { if (G) for (const k in G) if (G[k].isWebGLRenderTarget) G[k].dispose(); }

// ------------------------------------------------------------------ xe
function spinSteer(tau) {
  const car = C.car, steer = S.p.steer * DEG;
  for (const w of car.wheels) {
    if (w.front) w.steerNode.rotation.y = steer;
    w.spinNode.rotation.x = w.spin - w.omega * tau;
  }
  if (car.steeringSpinner) car.steeringSpinner.rotation.z = steer * car.C.steeringRatio;
}

// Đặt xe + camera tại thời điểm tau (giây) quanh lúc bấm máy: cùng trôi theo vận tốc xe, bánh xe quay tiếp.
function shutterPose(tau) {
  const car = C.car, v = S.vel;
  car.carGroup.position.copy(S.carPos).addScaledVector(v, tau);
  if (car.contactShadow) {
    const e = car.contactShadow.matrix.elements, b = S.shadowAt;
    e[12] = b.x + v.x * tau; e[13] = b.y + v.y * tau; e[14] = b.z + v.z * tau;
    car.contactShadow.matrixWorldNeedsUpdate = true;
  }
  if (car.crushU) {
    const U = car.crushU;
    U.uCrushBody.value.compose(car.carGroup.position, car.carGroup.quaternion, car.carGroup.scale);
    U.uCrushBodyInv.value.copy(U.uCrushBody.value).invert();
  }
  spinSteer(tau);
  car.carGroup.updateMatrixWorld(true);
}

// ------------------------------------------------------------------ máy ảnh
function placeCamera() {
  const cam = C.camera, p = S.p;
  cam.position.copy(S.pos);
  cam.quaternion.setFromEuler(_e.set(p.pitch, p.yaw, p.roll * DEG));
  cam.fov = focalToFov(p.focal);
}

// Không cho chui vào tường/đất (bắn tia dọc đường đi), không xuống dưới mặt đường, không xa xe quá 60 m.
function castDist(from, dir, len) {
  const ray = new C.RAPIER.Ray(from, dir);
  const hit = C.world.castRay(ray, len, true, undefined, undefined, C.car.chassisCollider, C.car.body);
  return hit ? (hit.timeOfImpact ?? hit.toi) : null;
}
function moveCamera(delta) {
  const len = delta.length();
  if (len < 1e-5) return;
  const next = S.pos.clone();
  _r.copy(delta).divideScalar(len);
  const d = castDist(S.pos, _r, len + 0.3);
  next.addScaledVector(_r, d == null ? len : Math.max(0, d - 0.3));
  _v.copy(next).sub(S.anchor);
  if (_v.length() > MAX_DIST) next.copy(S.anchor).addScaledVector(_v.normalize(), MAX_DIST);
  const down = castDist({ x: next.x, y: next.y + 0.8, z: next.z }, { x: 0, y: -1, z: 0 }, 0.8 + MIN_CLEAR);
  if (down != null) next.y = Math.max(next.y, next.y + 0.8 - down + MIN_CLEAR);
  if (C.map.inMountain && C.map.mountain) {
    const g = {};
    C.map.mountain.groundAt(next.x, next.z, g);
    next.y = Math.max(next.y, g.y + MIN_CLEAR);
  } else next.y = Math.max(next.y, Math.min(S.anchor.y - 0.45, S.start.y));
  S.pos.copy(next);
  dirty();
}

// ------------------------------------------------------------------ trời, đèn
function applyEnv() {
  const { map, weather, scene, car, vfx, postfx } = C;
  if (map.sun) map.sun.intensity = map._baseSunIntensity * weather.sunMul + weather.lightningFlash * 9.5;
  if (map.ambient) map.ambient.intensity = map._baseHemi * (map._isNight ? Math.min(1, weather.ambMul) : weather.ambMul) + weather.lightningFlash * 1.2;
  if (scene.fog && map._baseFogDensity) scene.fog.density = map._baseFogDensity * weather.fogMult;
  weather.update(0, S.anchor, S.vel, C.camera, map._timeMode || 'dawn', false, true, Math.max(0, S.anchor.y - 0.55));
  weather.applyScene(map, scene, car);
  map.city?.setWetness?.(weather.wetness, weather.rainIntensity, C.time, weather.sunMul);
  map.skyLayers?.setWeather?.(weather.cloudBoost, weather.darken, weather.rainIntensity);
  vfx.update(0, weather.wetness, !!map._isNight, weather.rainIntensity, true, C.surface);
  postfx.atmos.wet = weather.wetness;
  C.features?.get('lights')?.update(0, C);
  C.features?.get('atmosphere')?.update(60, C);
}

function applyCar() {
  const car = C.car, p = S.p;
  car.headlightsOn = p.head || p.high;
  car.highBeam = p.high;
  car.hazard = p.signal === 'hazard';
  car.turnSignal = p.signal === 'left' ? -1 : p.signal === 'right' ? 1 : 0;
  car.blinkT0 = performance.now(); // đèn xi-nhan đang ở nhịp sáng
  car.brakePedal = p.brake ? 1 : 0;
  car.syncVisuals();
  spinSteer(0);
}

// ------------------------------------------------------------------ vẽ một khung mẫu
// view: { W, H } cỡ cả ảnh; { x, y, w, h } phần cần vẽ (điểm ảnh, gốc trên-trái, có thể lấn ra ngoài ảnh)
function renderSample(view, { jx = 0, jy = 0, tau = 0, blur = 0, k = 0 }) {
  const r = C.renderer, P = C.postfx, cam = C.camera, g = graphics(), sh = g.sh, comp = P.composer;
  const { W, H, x, y, w, h } = view;
  if (comp.renderTarget1.width !== w || comp.renderTarget1.height !== h) comp.setSize(w, h);
  shutterPose(tau);
  placeCamera();
  cam.position.addScaledVector(S.vel, tau);
  cam.aspect = W / H;
  cam.setViewOffset(W, H, x + jx, y + jy, w, h); // tự cập nhật ma trận chiếu
  cam.updateMatrixWorld(true);

  const A = comp.readBuffer, B = comp.writeBuffer;
  P.frame = k;
  r.setRenderTarget(A);
  r.clear();
  P.renderPass.render(r, B, A);
  let src = A;
  if (P.gtao.enabled) { P.gtao.render(r, B, A, 0, false); src = B; }
  if (P.atmos.enabled) {
    P.atmos.render(r, null, src);
    if (P.taa.input) { src = P.atmos.rt; P.taa.input = null; }
  }
  const depth = A.depthTexture, e = cam.projectionMatrix.elements;
  S.lastDepth = depth;
  S.lastP = [e[10], e[14]];
  let tex = src.texture;

  if (S.p.dof) {
    const u = sh.dof.uniforms, f = S.p.focal / 1000, s = Math.max(S.p.focus, f * 4);
    const k0 = 0.5 * (f * f / (S.p.stop * (s - f))) / (SENSOR_H / 1000) * H; // bán kính nhoè ở vô cực (điểm ảnh)
    u.tColor.value = tex; u.tDepth.value = depth; u.uP.value.set(e[10], e[14]); u.uTexel.value.set(1 / w, 1 / h);
    u.uK.value = k0; u.uFocus.value = s; u.uMax.value = Math.min(H * 0.028, Math.max(k0 * 1.5, 1));
    u.uRot.value = k * 2.39996323 / 7; u.uJit.value = (0.5 + k * 0.618034) % 1;
    sh.draw(r, sh.dof, fit(g.a, w, h));
    tex = g.a.texture;
  }
  if (blur > 0 && S.speed > 0.5) {
    const u = sh.motion.uniforms, box = P.taa.dyn?.box;
    u.tColor.value = tex; u.tDepth.value = depth; u.uP.value.set(e[10], e[14]);
    u.uProj.value.copy(cam.projectionMatrix); u.uInvProj.value.copy(cam.projectionMatrixInverse);
    u.uToCar.value.copy(C.car.carGroup.matrixWorld).invert().multiply(cam.matrixWorld);
    u.uMove.value.copy(S.vel).multiplyScalar(blur).applyQuaternion(cam.quaternion.clone().invert());
    if (box && C.car.carGroup.visible) { u.uBoxMin.value.copy(box.min); u.uBoxMax.value.copy(box.max); } else { u.uBoxMin.value.set(1, 1, 1); u.uBoxMax.value.set(-1, -1, -1); }
    u.uJit.value = (0.5 + k * 0.7548777) % 1;
    sh.draw(r, sh.motion, fit(g.b, w, h));
    tex = g.b.texture;
  }
  return { tex };
}

// Khung toàn ảnh cỡ nhỏ: lấy quầng sáng (bloom), phản chiếu mặt đường (SSR) và độ phơi sáng DÙNG CHUNG cho mọi ô,
// nhờ vậy ghép ô không lộ đường nối.
function globals(W, H) {
  const P = C.postfx, r = C.renderer, g = graphics(), sh = g.sh;
  P.atmos.ssrFix = null;
  const { tex } = renderSample({ W, H, x: 0, y: 0, w: W, h: H }, {});
  if (S.needExposure) {
    S.auto ||= new P.auto.constructor();
    S.auto.reset = true;
    S.adapt = S.auto.update(r, tex, 0.016, S.key());
    S.needExposure = false;
  }
  if (P.atmos.enabled && P.atmos.ssrOn && P.atmos._mask) {
    const src = P.atmos.ssr.rt;
    fit(g.ssr, src.width, src.height);
    sh.copy.uniforms.tColor.value = src.texture; sh.copy.uniforms.uA.value = 1;
    sh.draw(r, sh.copy, g.ssr);
    S.hasSsr = true;
  } else S.hasSsr = false;
  S.hasBloom = false;
  if (P.quality !== 'low') {
    const u = sh.copy.uniforms;
    u.tColor.value = tex; u.uA.value = 1;
    sh.draw(r, sh.copy, fit(g.hdr, W, H));
    P.bloom.render(r, null, g.hdr, 0.016, false); // cộng thẳng vào g.hdr; ta chỉ lấy ảnh quầng sáng riêng
    const bt = P.bloom.renderTargetsHorizontal[0];
    u.tColor.value = bt.texture;
    sh.draw(r, sh.copy, fit(g.bloom, bt.width, bt.height));
    S.hasBloom = true;
  }
}

// Chỉnh màu + nén sáng + tông màu cho ảnh HDR `tex` của vùng `view`, ra `target` (null = màn hình)
function develop(view, tex, target) {
  const r = C.renderer, P = C.postfx, g = graphics(), sh = g.sh, p = S.p, { W, H, x, y, w, h } = view;
  const rect = [w / W, h / H, x / W, (H - y - h) / H];
  const a = sh.add.uniforms;
  a.tColor.value = tex; a.tBloom.value = g.bloom.texture; a.uRect.value.set(...rect); a.uBloom.value = S.hasBloom ? 1 : 0;
  sh.draw(r, sh.add, fit(g.hdr, w, h));

  // quầng nắng tính theo camera nguyên khung
  const cam = C.camera;
  placeCamera(); cam.aspect = W / H; cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  P.updateSunGlare(C.map.sunDir, C.map.sunColor);
  const u = P.grading.uniforms, b = S.base;
  u.uSunGlare.value *= C.weather.sunMul * C.weather.sunMul;
  u.uUvRect.value.set(...rect);
  u.uAspect.value = W / H;
  u.uExposure.value = b.exposure * 2 ** p.ev;
  u.uContrast.value = b.contrast * p.contrast;
  u.uSaturation.value = b.sat * p.sat;
  u.uVignette.value = p.vignette;
  u.uSpeedFrac.value = u.uImpactPulse.value = u.uSharpen.value = u.uGrain.value = 0;
  u.tAdapt.value = S.adapt;
  u.tDiffuse.value = g.hdr.texture;
  sh.quad.material = P.grading.material;
  r.setRenderTarget(fit(g.a, w, h));
  sh.quad.render(r);

  P.output.render(r, fit(g.ldr, w, h), g.a);
  const l = sh.look.uniforms;
  l.tColor.value = g.ldr.texture; l.uLook.value = p.look; l.uRect.value.set(...rect);
  sh.draw(r, sh.look, target);
}

function accumulate(tex, k, w, h) {
  const r = C.renderer, g = graphics(), sh = g.sh, ac = r.autoClear;
  fit(g.acc, w, h);
  sh.accum.uniforms.tColor.value = tex;
  sh.accum.uniforms.uA.value = 1 / (k + 1);
  r.autoClear = false;
  sh.draw(r, sh.accum, g.acc);
  r.autoClear = ac;
}

// tham số của mẫu thứ k trong n mẫu
function sampleArgs(k, n) {
  const T = S.speed > 0.5 ? SHUTTERS[S.p.shutter] : 0;
  const j = n <= 8 ? JITTER[k & 7] : [halton(k + 1, 2) - 0.5, halton(k + 1, 3) - 0.5];
  // thời điểm trong lúc mở màn trập: chia đều n phần (đảo thứ tự để xem trước cũng cân hai phía)
  const slot = (k * (n % 7 ? 7 : 5)) % n;
  return { jx: j[0], jy: j[1], k, tau: T * ((slot + 0.5) / n - 0.5), blur: T / n };
}

// ------------------------------------------------------------------ xem trước
function frameRect() {
  const vw = window.innerWidth, vh = window.innerHeight;
  const w = Math.min(vw, Math.round(vh * 16 / 9)), h = Math.min(vh, Math.round(w * 9 / 16));
  return { x: Math.floor((vw - w) / 2), y: Math.floor((vh - h) / 2), w, h };
}
function previewSize() {
  const f = frameRect(), pr = C.renderer.getPixelRatio();
  const w = Math.min(1920, Math.max(64, Math.round(f.w * pr)));
  return { W: w, H: Math.max(36, Math.round(w * 9 / 16)) };
}

function toScreen(tex) {
  const r = C.renderer, g = graphics(), f = frameRect();
  r.setRenderTarget(null);
  r.getSize(_size);
  r.setViewport(0, 0, _size.x, _size.y);
  r.clear();
  r.setViewport(f.x, f.y, f.w, f.h);
  g.sh.copy.uniforms.tColor.value = tex; g.sh.copy.uniforms.uA.value = 1;
  const ac = r.autoClear;
  r.autoClear = false;
  g.sh.draw(r, g.sh.copy, null);
  r.autoClear = ac;
  r.setViewport(0, 0, _size.x, _size.y);
}

// phản chiếu chung đã tính sẵn: khung xem trước / ô ảnh đều đọc lại theo toạ độ cả ảnh
function useSsr(view) {
  const { W, H, x, y, w, h } = view;
  C.postfx.atmos.ssrFix = S.hasSsr ? { tex: graphics().ssr.texture, xf: [w / W, h / H, x / W, (H - y - h) / H] } : null;
}

function preview() {
  const { W, H } = previewSize(), view = { W, H, x: 0, y: 0, w: W, h: H }, g = graphics();
  if (S.dirty) {
    S.dirty = false;
    S.count = 0;
    C.map.update(C.time, S.anchor, (placeCamera(), C.camera.clearViewOffset(), C.camera.updateMatrixWorld(true), C.camera), true);
    globals(W, H);
    useSsr(view);
    const T = S.speed > 0.5 ? SHUTTERS[S.p.shutter] : 0;
    const { tex } = renderSample(view, { blur: T });
    develop(view, tex, fit(g.out, W, H));
    toScreen(g.out.texture);
    return;
  }
  if (S.count >= S.previewSamples) return; // ảnh đã mịn, không vẽ nữa
  useSsr(view);
  const { tex } = renderSample(view, sampleArgs(S.count, S.previewSamples));
  accumulate(tex, S.count, W, H);
  S.count++;
  if (S.count >= Math.min(4, S.previewSamples)) {
    develop(view, g.acc.texture, fit(g.out, W, H));
    toScreen(g.out.texture);
  }
}

// ------------------------------------------------------------------ chụp
// Mỗi khung hình vẽ 1 mẫu của 1 ô; xong ô nào thì chép vào tấm vải 2D cỡ đầy đủ.
function* captureJob({ width, height, samples, tiles, guard }) {
  const cv = document.createElement('canvas');
  cv.width = width; cv.height = height;
  const c2d = cv.getContext('2d');
  const tw = Math.ceil(width / tiles), th = Math.ceil(height / tiles), gd = tiles > 1 ? guard : 0;
  const pv = previewSize();
  const vfxU = C.vfx.smokeMat.uniforms?.uScale;
  C.map.csm.force = true;
  C.map.update(C.time, S.anchor, (placeCamera(), C.camera.clearViewOffset(), C.camera.updateMatrixWorld(true), C.camera), true);
  globals(pv.W, pv.H);
  if (vfxU) vfxU.value = S.smoke * height / Math.max(1, C.renderer.domElement.height);
  let done = 0;
  const total = tiles * tiles * samples;
  const buf = new Uint8Array(tw * th * 4);
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const x0 = tx * tw, y0 = ty * th, cw = Math.min(tw, width - x0), ch = Math.min(th, height - y0);
      const view = { W: width, H: height, x: x0 - gd, y: y0 - gd, w: tw + 2 * gd, h: th + 2 * gd };
      for (let k = 0; k < samples; k++) {
        useSsr(view);
        const { tex } = renderSample(view, sampleArgs(k, samples));
        accumulate(tex, k, view.w, view.h);
        yield ++done / total;
      }
      const g = graphics();
      develop(view, g.acc.texture, fit(g.out, view.w, view.h));
      // gốc WebGL ở dưới-trái: lấy phần lõi (bỏ viền đệm) rồi lật dọc
      const px = buf.subarray(0, cw * ch * 4);
      C.renderer.readRenderTargetPixels(g.out, gd, view.h - gd - ch, cw, ch, px);
      const img = c2d.createImageData(cw, ch);
      for (let row = 0; row < ch; row++) img.data.set(px.subarray((ch - 1 - row) * cw * 4, (ch - row) * cw * 4), row * cw * 4);
      for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
      c2d.putImageData(img, x0, y0);
      toScreen(g.out.texture);
    }
  }
  return cv;
}

const stamp = () => {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

function capture(opt = {}) {
  if (!S || S.job) return false;
  const full = !opt.quick;
  const pv = previewSize();
  const o = {
    width: full ? W4K : pv.W, height: full ? H4K : pv.H, samples: full ? (SHUTTERS[S.p.shutter] ? 32 : SAMPLES) : 8,
    tiles: full ? TILES : 1, guard: GUARD, ...opt,
  };
  S.job = captureJob(o);
  S.jobInfo = `${o.width}×${o.height}`;
  ui.progress.hidden = false;
  ui.bar.style.width = '0%';
  ui.pct.textContent = 'Đang chụp 0%';
  return true;
}

function endCapture(msg) {
  S.job = null;
  ui.progress.hidden = true;
  const vfxU = C.vfx.smokeMat.uniforms?.uScale;
  if (vfxU) vfxU.value = S.smoke;
  dirty();
  if (msg) say(msg);
}

function stepCapture() {
  // mỗi khung đúng 1 mẫu: card yếu không bị dồn lệnh (mất ngữ cảnh), thanh tiến độ và nút Huỷ vẫn nhạy
  const res = S.job.next();
  if (!res.done) {
    const pct = Math.floor(res.value * 100);
    ui.bar.style.width = `${pct}%`;
    ui.pct.textContent = `Đang chụp ${S.jobInfo}: ${pct}%`;
    return;
  }
  const cv = res.value, name = `nhatrang_${stamp()}.png`;
  endCapture('Đang nén ảnh PNG…');
  cv.toBlob((blob) => {
    if (!blob) return say('Không tạo được ảnh (thiếu bộ nhớ?)');
    api.lastBlob = blob;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    say(`Đã lưu ${name} (${cv.width}×${cv.height})`);
  }, 'image/png');
}

// ------------------------------------------------------------------ lấy nét
function focusAt(clientX, clientY) {
  const f = frameRect(), u = (clientX - f.x) / f.w, v = 1 - (clientY - f.y) / f.h;
  if (u < 0 || u > 1 || v < 0 || v > 1 || !S.lastDepth) return;
  const g = graphics(), r = C.renderer, U = g.sh.probe.uniforms, out = new Float32Array(4);
  U.tDepth.value = S.lastDepth; U.uP.value.set(...S.lastP); U.uAt.value.set(u, v);
  g.sh.draw(r, g.sh.probe, g.probe);
  r.readRenderTargetPixels(g.probe, 0, 0, 1, 1, out);
  r.setRenderTarget(null);
  setFocus(out[0]);
}

function focusCar() {
  const car = C.car.carGroup;
  placeCamera(); C.camera.updateMatrixWorld(true);
  const center = car.localToWorld(_v.set(0, 0.25, 0)).clone();
  const dir = center.clone().sub(S.pos).normalize();
  C.camera.getWorldDirection(_f);
  const ray = new THREE.Raycaster(S.pos.clone(), dir, 0.1, MAX_DIST + 10);
  ray.camera = C.camera;
  let hit = null;
  try { hit = ray.intersectObject(car, true).find((h) => h.object.isMesh && h.object.visible); } catch { /* lưới lạ: dùng tâm xe */ }
  const d = hit ? hit.distance : S.pos.distanceTo(center);
  setFocus(d * Math.max(0.2, dir.dot(_f)));
}

function setFocus(d) {
  S.p.focus = clamp(d, 0.3, 200);
  syncUi();
  dirty();
}

// ------------------------------------------------------------------ mở / đóng
function snapshot() {
  const { car, camera, weather, map, postfx } = C, u = postfx.grading.uniforms;
  const uni = {};
  for (const k in u) { const v = u[k].value; uni[k] = v?.isVector2 || v?.isVector3 || v?.isVector4 || v?.isColor ? v.clone() : v; }
  return {
    cam: { pos: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov, aspect: camera.aspect, view: camera.view && { ...camera.view } },
    car: { headlightsOn: car.headlightsOn, highBeam: car.highBeam, hazard: car.hazard, turnSignal: car.turnSignal, blinkT0: car.blinkT0, brakePedal: car.brakePedal, flashTimer: car.flashTimer, contactShadowAlpha: car.contactShadowAlpha },
    wheels: car.wheels.map((w) => [w.steerNode.rotation.y, w.spinNode.rotation.x]),
    spinner: car.steeringSpinner?.rotation.z,
    carPos: car.carGroup.position.clone(),
    shadow: car.contactShadow?.matrix.clone(),
    weather: Object.fromEntries(['mode', 'wetness', 'fogMult', 'cloudBoost', 'darken', 'sunMul', 'ambMul', 'envMul', 'overcast', 'rainIntensity', 'lightningFlash'].map((k) => [k, weather[k]])),
    time: map._timeMode || 'dawn',
    coverage: map.skyLayers?.cloudMat.uniforms.uCoverage.value,
    uni,
    frame: postfx.frame,
    autoReset: postfx.auto.reset,
    atmosWet: postfx.atmos.wet,
  };
}

function restore(s) {
  const { car, camera, weather, map, postfx } = C;
  Object.assign(car, s.car);
  car.syncVisuals();
  car.contactShadowAlpha = s.car.contactShadowAlpha;
  car.wheels.forEach((w, i) => { w.steerNode.rotation.y = s.wheels[i][0]; w.spinNode.rotation.x = s.wheels[i][1]; });
  if (car.steeringSpinner) car.steeringSpinner.rotation.z = s.spinner;
  if (car.contactShadow) { car.contactShadow.matrix.copy(s.shadow); car.contactShadow.matrixWorldNeedsUpdate = true; }
  car.carGroup.updateMatrixWorld(true);

  camera.position.copy(s.cam.pos); camera.quaternion.copy(s.cam.q); camera.fov = s.cam.fov; camera.aspect = window.innerWidth / window.innerHeight;
  camera.view = s.cam.view ? { ...s.cam.view } : null;
  camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);

  if ((map._timeMode || 'dawn') !== s.time) { map.setTimePreset(s.time); postfx.setTimeProfile(s.time); }
  Object.assign(weather, s.weather);
  if (map.skyLayers) map.skyLayers.cloudMat.uniforms.uCoverage.value = s.coverage;
  applyEnv();
  Object.assign(weather, s.weather);
  car.headlightsOn = s.car.headlightsOn;

  const u = postfx.grading.uniforms;
  for (const k in s.uni) { const v = s.uni[k]; if (v?.isVector2 || v?.isVector3 || v?.isVector4 || v?.isColor) u[k].value.copy(v); else u[k].value = v; }
  postfx.frame = s.frame;
  postfx.auto.reset = s.autoReset;
  postfx.atmos.wet = s.atmosWet;
  postfx.atmos.ssrFix = null;
  postfx.setSize(window.innerWidth, window.innerHeight); // trả mọi đích vẽ về cỡ cũ, TAA bắt đầu lại
  map.update(C.time, C.player?.active ? C.player.pos : car.carGroup.position, camera, true);
}

function open() {
  if (S) return;
  document.getElementById('help-panel')?.classList.add('hidden');
  document.getElementById('quick-drawer')?.classList.add('hidden');
  const { car, camera, map, postfx } = C;
  const saved = snapshot();
  _e.setFromQuaternion(camera.quaternion, 'YXZ');
  const lv = car.body.linvel();
  const anchor = (C.player?.active ? C.player.pos : car.carGroup.position).clone();
  S = {
    saved, anchor, pos: camera.position.clone(), start: camera.position.clone(),
    carPos: car.carGroup.position.clone(),
    shadowAt: car.contactShadow ? new THREE.Vector3().setFromMatrixPosition(car.contactShadow.matrix) : null,
    vel: new THREE.Vector3(lv.x, lv.y, lv.z),
    speed: Math.hypot(lv.x, lv.y, lv.z),
    base: { exposure: saved.uni.uExposure, contrast: saved.uni.uContrast, sat: saved.uni.uSaturation },
    adapt: postfx.auto.rt[1 - postfx.auto.flip].texture,
    needExposure: postfx.quality === 'low',
    auto: null,
    key: () => ({ dawn: 0.12, noon: 0.30, sunset: 0.10, night: 0.026 })[map._timeMode] || 0.12,
    smoke: C.vfx.smokeMat.uniforms?.uScale?.value,
    previewSamples: PREVIEW_SAMPLES,
    keys: new Set(), dirty: true, count: 0, job: null,
    p: {
      focal: clamp(SENSOR_H / 2 / Math.tan(camera.fov * DEG / 2), 18, 135),
      yaw: _e.y, pitch: _e.x, roll: clamp(_e.z / DEG, -45, 45),
      dof: true, stop: 2.8, focus: 6, shutter: 0,
      steer: clamp((car.wheels[0].steer + car.wheels[1].steer) / 2 / DEG, -35, 35),
      head: car.headlightsOn, high: car.highBeam, brake: car.brakePedal > 0.05,
      signal: car.hazard ? 'hazard' : car.turnSignal < 0 ? 'left' : car.turnSignal > 0 ? 'right' : 'off',
      time: saved.time, weather: saved.weather.mode, wet: saved.weather.wetness, cloud: saved.coverage ?? 0.4,
      ev: 0, contrast: 1, sat: 1, vignette: saved.uni.uVignette, look: 0, grid: false,
    },
  };
  S.under = C.freeze; // đang mở từ màn xem lại: đóng ảnh thì quay về đó
  C.freeze = tick;
  C.paused = true;
  C.audio?.ctx?.suspend?.();
  S.bodyClass = ['cinema-mode', 'photo-mode'].filter((c) => !document.body.classList.contains(c));
  document.body.classList.add('cinema-mode', 'photo-mode');
  document.getElementById('btn-cinema')?.classList.add('active');
  ui.root.hidden = false;
  ui.panel.classList.remove('gone', 'folded');
  ui.progress.hidden = true;
  focusCar();
  layout();
  say(S.speed > 0.5 ? `Xe đang chạy ${Math.round(S.speed * 3.6)} km/h: chọn màn trập để có vệt nhoè` : 'Kéo chuột để xoay, WASD/QE để bay, bấm vào ảnh để lấy nét');
}

function close() {
  if (!S) return;
  if (S.job) endCapture();
  C.freeze = S.under || null;
  restore(S.saved);
  for (const c of S.bodyClass) document.body.classList.remove(c);
  document.getElementById('btn-cinema')?.classList.remove('active');
  ui.root.hidden = true;
  for (const k in C.keymap.keys) C.keymap.keys[k] = false;
  C.paused = false;
  C.audio?.ctx?.resume?.();
  S = null;
  freeTargets();
}

function dirty() { if (S) S.dirty = true; }

// ------------------------------------------------------------------ vòng lặp khi đang mở
function fly(dt) {
  const K = S.keys, fast = K.has('ShiftLeft') || K.has('ShiftRight') ? 4 : 1;
  let mf = (K.has('KeyW') || K.has('ArrowUp') ? 1 : 0) - (K.has('KeyS') || K.has('ArrowDown') ? 1 : 0);
  let mr = (K.has('KeyD') || K.has('ArrowRight') ? 1 : 0) - (K.has('KeyA') || K.has('ArrowLeft') ? 1 : 0);
  let mu = (K.has('KeyE') ? 1 : 0) - (K.has('KeyQ') ? 1 : 0);
  const pad = Array.from(navigator.getGamepads?.() || []).find((p) => p?.connected);
  if (pad) {
    const dz = (v) => (Math.abs(v || 0) < 0.15 ? 0 : v);
    mr += dz(pad.axes[0]); mf -= dz(pad.axes[1]);
    mu += (pad.buttons[7]?.value || 0) - (pad.buttons[6]?.value || 0);
    const lx = dz(pad.axes[2]), ly = dz(pad.axes[3]);
    if (lx || ly) look(-lx * 1.8 * dt, -ly * 1.3 * dt);
    const b = !!pad.buttons[1]?.pressed;
    if (b && S.padB === false) return close();
    S.padB = b;
  }
  if (!mf && !mr && !mu) return;
  placeCamera(); C.camera.updateMatrixWorld(true);
  C.camera.getWorldDirection(_f);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(C.camera.quaternion);
  const d = _f.clone().multiplyScalar(mf).addScaledVector(right, mr);
  d.y += mu;
  moveCamera(d.multiplyScalar(3 * fast * Math.max(dt, 1 / 120)));
}

function look(dyaw, dpitch) {
  S.p.yaw += dyaw;
  S.p.pitch = clamp(S.p.pitch + dpitch, -1.5, 1.5);
  dirty();
}

function tick(dt) {
  try {
    if (S.job) return stepCapture();
    fly(dt);
    if (S) preview();
  } catch (err) {
    console.error('[photo mode] lỗi khi vẽ:', err);
    if (S?.job) endCapture('Chụp lỗi (xem console)');
    else close();
  }
}

// ------------------------------------------------------------------ giao diện
const css = `
#photo-root[hidden]{display:none}
body.photo-mode>*:not(#canvas-container):not(#photo-root){display:none!important}
#photo-stage{position:fixed;inset:0;z-index:70;cursor:grab;touch-action:none}
#photo-grid{position:fixed;z-index:71;pointer-events:none}
#photo-grid i{position:absolute;background:rgba(255,255,255,.45);box-shadow:0 0 1px rgba(0,0,0,.6)}
#photo-grid i:nth-child(-n+2){top:0;bottom:0;width:1px}
#photo-grid i:nth-child(n+3){left:0;right:0;height:1px}
#photo-grid i:nth-child(1){left:33.333%}#photo-grid i:nth-child(2){left:66.667%}
#photo-grid i:nth-child(3){top:33.333%}#photo-grid i:nth-child(4){top:66.667%}
#photo-panel{position:fixed;top:10px;right:10px;bottom:10px;width:270px;z-index:72;display:flex;flex-direction:column;background:rgba(8,13,24,.86);border:1px solid rgba(56,189,248,.24);border-radius:14px;color:#e2e8f0;font:12px/1.35 system-ui,sans-serif;box-shadow:0 12px 34px rgba(0,0,0,.45)}
#photo-panel.gone{display:none}
#photo-panel.folded{bottom:auto}
#photo-panel.folded .body,#photo-panel.folded .foot{display:none}
#photo-panel header{display:flex;justify-content:space-between;align-items:center;padding:8px 10px;font-weight:700;font-size:13px}
#photo-panel .body{flex:1;overflow-y:auto;padding:0 10px 8px}
#photo-panel h4{margin:10px 0 4px;font-size:11px;color:#38bdf8;text-transform:uppercase;letter-spacing:.06em}
#photo-panel label{display:grid;grid-template-columns:78px 1fr 44px;align-items:center;gap:6px;margin:3px 0}
#photo-panel label b{font-weight:400;text-align:right;color:#94a3b8}
#photo-panel input[type=range]{width:100%;min-width:0;accent-color:#38bdf8}
#photo-panel select{grid-column:2/4;background:#111a2b;color:inherit;border:1px solid rgba(148,163,184,.3);border-radius:6px;padding:2px}
#photo-panel .row{display:flex;flex-wrap:wrap;gap:4px;margin:3px 0}
#photo-panel button{background:#111a2b;color:inherit;border:1px solid rgba(148,163,184,.25);border-radius:8px;padding:4px 8px;font:inherit;cursor:pointer}
#photo-panel button.on{border-color:#38bdf8;background:#10283f}
#photo-panel .foot{padding:8px 10px;border-top:1px solid rgba(148,163,184,.2)}
#photo-panel .foot button{flex:1;padding:8px 4px;font-weight:700}
#photo-panel .msg{margin:6px 0 0;color:#94a3b8;font-size:11px}
#photo-progress{position:fixed;left:50%;bottom:8%;transform:translateX(-50%);z-index:74;width:min(360px,80vw);padding:12px;border-radius:12px;background:rgba(8,13,24,.92);border:1px solid rgba(56,189,248,.3);color:#e2e8f0;font:13px system-ui,sans-serif;text-align:center}
#photo-progress[hidden]{display:none}
#photo-progress .track{height:6px;border-radius:3px;background:#1e293b;margin:8px 0;overflow:hidden}
#photo-progress .track i{display:block;height:100%;background:#38bdf8;width:0}
#photo-progress button{background:#111a2b;color:inherit;border:1px solid rgba(148,163,184,.3);border-radius:8px;padding:4px 14px;cursor:pointer}`;

const RANGES = []; // { key, input, out, fmt, get }
function range(box, key, label, min, max, step, fmt, onChange = dirty, map = null) {
  const l = document.createElement('label');
  l.innerHTML = `<span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}"><b></b>`;
  const input = l.querySelector('input'), out = l.querySelector('b');
  input.dataset.key = key;
  input.addEventListener('input', () => { S.p[key] = map ? map.from(+input.value) : +input.value; out.textContent = fmt(S.p[key]); onChange(); });
  RANGES.push({ key, input, out, fmt, map });
  box.append(l);
}
function select(box, key, label, opts, onChange) {
  const l = document.createElement('label');
  l.innerHTML = `<span>${label}</span><select>${opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>`;
  const s = l.querySelector('select');
  s.dataset.key = key;
  s.addEventListener('change', () => { S.p[key] = typeof opts[0][0] === 'number' ? +s.value : s.value; onChange(); s.blur(); });
  ui.selects.push({ key, s });
  box.append(l);
}
function buttons(box, list) {
  const row = document.createElement('div');
  row.className = 'row';
  for (const [text, fn, mark] of list) {
    const b = document.createElement('button');
    b.type = 'button'; b.tabIndex = -1; b.textContent = text;
    b.addEventListener('click', () => { fn(); b.blur(); syncUi(); });
    if (mark) ui.marks.push([b, mark]);
    row.append(b);
  }
  box.append(row);
}

function syncUi() {
  if (!S) return;
  for (const r of RANGES) { r.input.value = r.map ? r.map.to(S.p[r.key]) : S.p[r.key]; r.out.textContent = r.fmt(S.p[r.key]); }
  for (const { key, s } of ui.selects) s.value = String(S.p[key]);
  for (const [b, mark] of ui.marks) b.classList.toggle('on', mark());
}
function say(msg) { ui.msg.textContent = msg; }
function layout() {
  const f = frameRect();
  Object.assign(ui.grid.style, { left: `${f.x}px`, top: `${f.y}px`, width: `${f.w}px`, height: `${f.h}px` });
  ui.grid.hidden = !S?.p.grid;
}

const setP = (k, v, after = dirty) => () => { S.p[k] = v; after(); };
const carChanged = () => { applyCar(); applyEnv(); dirty(); };

function buildUi() {
  const st = document.createElement('style');
  st.textContent = css;
  document.head.append(st);
  const root = document.createElement('div');
  root.id = 'photo-root';
  root.hidden = true;
  root.innerHTML = '<div id="photo-stage"></div><div id="photo-grid" hidden><i></i><i></i><i></i><i></i></div>'
    + '<div id="photo-panel"><header><span>📷 Photo Mode</span><span class="row"></span></header><div class="body"></div><div class="foot"></div></div>'
    + '<div id="photo-progress" hidden><div class="pct"></div><div class="track"><i></i></div><button type="button">Huỷ (Esc)</button></div>';
  document.body.append(root);
  const q = (s) => root.querySelector(s);
  Object.assign(ui, { root, stage: q('#photo-stage'), grid: q('#photo-grid'), panel: q('#photo-panel'), progress: q('#photo-progress'), pct: q('.pct'), bar: q('.track i'), selects: [], marks: [] });
  buttons(q('header .row'), [['—', () => ui.panel.classList.toggle('folded')], ['✕', () => close()]]);
  q('#photo-progress button').addEventListener('click', () => S?.job && endCapture('Đã huỷ chụp'));

  const body = q('.body');
  const h = (t) => { const e = document.createElement('h4'); e.textContent = t; body.append(e); };

  h('Ống kính');
  buttons(body, [24, 35, 50, 85].map((f) => [`${f} mm`, setP('focal', f), () => Math.abs(S.p.focal - f) < 0.5]));
  range(body, 'focal', 'Tiêu cự', 18, 135, 1, (v) => `${Math.round(v)} mm`, () => { syncUi(); dirty(); });
  range(body, 'stop', 'Khẩu độ', 0, STOPS.length - 1, 1, (v) => `f/${v}`, dirty, { to: (v) => STOPS.indexOf(v), from: (i) => STOPS[i] });
  buttons(body, [['Xoá phông', () => { S.p.dof = !S.p.dof; dirty(); }, () => S.p.dof], ['Lấy nét vào xe', focusCar]]);
  range(body, 'focus', 'Lấy nét', 0, 1, 0.001, (v) => `${v.toFixed(v < 10 ? 1 : 0)} m`, dirty, { to: (v) => Math.log(v / 0.3) / Math.log(200 / 0.3), from: (t) => 0.3 * (200 / 0.3) ** t });
  select(body, 'shutter', 'Màn trập', SHUTTERS.map((t, i) => [i, t ? `1/${Math.round(1 / t)} giây` : 'Tắt (đứng hình)']), dirty);
  range(body, 'roll', 'Nghiêng máy', -45, 45, 0.5, (v) => `${v.toFixed(0)}°`);

  h('Xe');
  range(body, 'steer', 'Bánh trước', -35, 35, 1, (v) => `${Math.round(v)}°`, () => { spinSteer(0); dirty(); });
  buttons(body, [
    ['Đèn cốt', () => { S.p.head = !S.p.head; carChanged(); }, () => S.p.head],
    ['Đèn pha', () => { S.p.high = !S.p.high; if (S.p.high) S.p.head = true; carChanged(); }, () => S.p.high],
    ['Đèn phanh', () => { S.p.brake = !S.p.brake; carChanged(); }, () => S.p.brake],
  ]);
  buttons(body, [['Xi-nhan trái', 'left'], ['Phải', 'right'], ['Khẩn cấp', 'hazard']].map(([t, v]) => [t, () => { S.p.signal = S.p.signal === v ? 'off' : v; carChanged(); }, () => S.p.signal === v]));

  h('Trời');
  select(body, 'time', 'Giờ', [['dawn', 'Bình minh'], ['noon', 'Trưa'], ['sunset', 'Hoàng hôn'], ['night', 'Đêm']], () => {
    C.map.setTimePreset(S.p.time);
    C.postfx.setTimeProfile(S.p.time);
    const u = C.postfx.grading.uniforms;
    S.base = { exposure: u.uExposure.value, contrast: u.uContrast.value, sat: u.uSaturation.value };
    S.p.vignette = u.uVignette.value;
    S.p.cloud = C.map.skyLayers?.cloudMat.uniforms.uCoverage.value ?? S.p.cloud;
    applyEnv(); S.needExposure = true; syncUi(); dirty();
  });
  select(body, 'weather', 'Thời tiết', [['clear', 'Nắng biển'], ['cloudy', 'Mây gió'], ['overcast', 'Âm u'], ['rain', 'Mưa rào'], ['storm', 'Mưa giông']], () => {
    C.weather.setMode(S.p.weather, true);
    S.p.wet = C.weather.wetness;
    applyEnv(); S.needExposure = true; syncUi(); dirty();
  });
  range(body, 'wet', 'Đường ướt', 0, 1, 0.02, (v) => `${Math.round(v * 100)}%`, () => { C.weather.wetness = S.p.wet; applyEnv(); dirty(); });
  range(body, 'cloud', 'Mây', 0, 1, 0.02, (v) => `${Math.round(v * 100)}%`, () => { const m = C.map.skyLayers?.cloudMat; if (m) m.uniforms.uCoverage.value = S.p.cloud; dirty(); });

  h('Màu');
  buttons(body, LOOKS.map((t, i) => [t, setP('look', i), () => S.p.look === i]));
  range(body, 'ev', 'Phơi sáng', -2, 2, 0.1, (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`);
  range(body, 'contrast', 'Tương phản', 0.7, 1.4, 0.02, (v) => `${Math.round(v * 100)}%`);
  range(body, 'sat', 'Độ tươi', 0, 1.8, 0.02, (v) => `${Math.round(v * 100)}%`);
  range(body, 'vignette', 'Tối góc', 0, 0.8, 0.02, (v) => `${Math.round(v * 100)}%`);
  buttons(body, [['Lưới 1/3', () => { S.p.grid = !S.p.grid; layout(); }, () => S.p.grid], ['Màu gốc', () => { Object.assign(S.p, { ev: 0, contrast: 1, sat: 1, look: 0, roll: 0 }); dirty(); }]]);

  const foot = q('.foot');
  buttons(foot, [['Chụp 4K', () => capture()], ['Chụp nhanh', () => capture({ quick: true })]]);
  ui.msg = document.createElement('p');
  ui.msg.className = 'msg';
  foot.append(ui.msg);
  const tip = document.createElement('p');
  tip.className = 'msg';
  tip.textContent = 'H: ẩn/hiện bảng · O hoặc Esc: thoát · Shift: bay nhanh · lăn chuột: tiến/lùi';
  foot.append(tip);

  // chuột/cảm ứng trên ảnh: kéo để xoay, bấm để lấy nét, lăn để tiến lùi. Không để lọt xuống game.
  let drag = null;
  ui.stage.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; ui.stage.setPointerCapture?.(e.pointerId); });
  ui.stage.addEventListener('pointermove', (e) => {
    if (!drag || !S || S.job) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y, k = focalToFov(S.p.focal) * DEG / window.innerHeight;
    drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.moved > 4) look(dx * k, dy * k);
  });
  ui.stage.addEventListener('pointerup', (e) => { if (drag && drag.moved <= 4 && S && !S.job) focusAt(e.clientX, e.clientY); drag = null; });
  ui.stage.addEventListener('wheel', (e) => {
    if (!S || S.job) return;
    placeCamera(); C.camera.updateMatrixWorld(true);
    C.camera.getWorldDirection(_f);
    moveCamera(_f.clone().multiplyScalar(-Math.sign(e.deltaY) * 0.5));
  }, { passive: true });
  for (const ev of ['mousedown', 'mousemove', 'wheel', 'contextmenu']) root.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === 'contextmenu') e.preventDefault(); }, { passive: ev !== 'contextmenu' });
}

// Khi đang mở, mọi phím thuộc về Photo Mode: chặn ở pha bắt (capture) để game không nhận (không dịch chuyển, đổi xe…).
// Phím nhả vẫn cho qua để không bị kẹt phím.
function onKey(e) {
  if (!S) return;
  if (e.ctrlKey || e.metaKey || e.code === 'F5' || e.code === 'F12') return;
  e.stopPropagation();
  if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Slash') e.preventDefault();
  if (e.code === 'Escape') { if (S.job) endCapture('Đã huỷ chụp'); else close(); return; }
  if (e.repeat) return;
  if (e.code === 'KeyO') close();
  else if (e.code === 'KeyH') ui.panel.classList.toggle('gone');
  else S.keys.add(e.code);
}

const api = {
  open, close, capture, focusCar, focusAt, lastBlob: null,
  get active() { return !!S; },
  get busy() { return !!S?.job; },
  get state() { return S; },
  // cho bài thử / công cụ: đặt thông số rồi vẽ lại
  set(values) { if (!S) return; Object.assign(S.p, values); syncUi(); dirty(); },
  moveTo(x, y, z) { if (!S) return; moveCamera(new THREE.Vector3(x, y, z).sub(S.pos)); },
};

registerFeature({
  id: 'photo-mode',
  order: 96,
  init(ctx) {
    C = ctx;
    buildUi();
    ctx.photo = api;
    ctx.keymap.on('photo', () => { ctx.keymap.keys.KeyO = false; if (!ctx.replay?.rewinding) open(); });
    document.getElementById('btn-cinema')?.addEventListener('click', (e) => { e.currentTarget.blur(); if (S) close(); else open(); });
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', (e) => S?.keys.delete(e.code), true);
    window.addEventListener('blur', () => S?.keys.clear());
    window.addEventListener('resize', () => { if (S) { layout(); dirty(); } });
    // mất ngữ cảnh đồ hoạ (card quá tải): bỏ ảnh đang chụp và thoát, game tự dựng lại sau
    ctx.renderer.domElement.addEventListener('webglcontextlost', () => {
      if (!S) return;
      console.warn('[photo mode] mất ngữ cảnh đồ hoạ, đóng Photo Mode');
      if (S.job) endCapture();
      try { close(); } catch (err) { console.warn(err); ctx.freeze = S?.under || null; S = null; ui.root.hidden = true; document.body.classList.remove('cinema-mode', 'photo-mode'); }
    });
  },
});
