// Tua lại (giữ Backspace) và xem lại (F8) 60 giây lái gần nhất.
// Mỗi 1/30 s ghi toàn bộ trạng thái "có trí nhớ" của xe (xem ViosVehicle trong physics.js) vào mảng số dựng sẵn.
// Tua lại = đọc ngược mảng đó; nhả phím = nạp lại đúng trạng thái (cả vận tốc) nên lái tiếp không bị giật.
import * as THREE from 'three';
import { registerFeature } from '../core/features.js';

export const RATE = 30;               // mẫu mỗi giây
export const SECONDS = 60;
const EVERY = 120 / RATE;             // số bước vật lý giữa hai mẫu
const CAP = SECONDS * RATE + 1;
const JUMP = 6;                       // m: hai mẫu cách nhau xa hơn thế là dịch chuyển -> xoá băng

// ── Những gì được ghi ─────────────────────────────────────────────
// Không ghi bộ đếm sự kiện (shiftSeq, crashSeq, stallSeq…) để âm thanh/tay cầm không kêu lại khi tua,
// không ghi cài đặt của người lái (abs, tcs, autoClutch).
const CAR = ('gear engineOn cranking crankTimer rpm engineOmega fuelCut fuelCutT throttle throttleSmooth brakePedal brakePress '
  + 'clutchPedal clutchSlip clutchEngage parkingBrake steerAngle steerCompliance rackAngle speedMS absActive absDump engLoad '
  + 'tcsActive trcCut hacArmed hacActive hacTimer hacHoldF lastDriveForce vscActive vscCut vscRefYaw tireSlip ignitionHeldTime '
  + 'ignitionUsed turnSignal hazard headlightsOn highBeam flashTimer horn shiftCooldown dctGear dctLocked blipping shiftDir '
  + 'drivenSlipLong lastDriveGear frontSlipLong frontSlipLat rearSlipLat steerTorque steerTorqueCol steerTorqueStiff '
  + 'steerFreeAngle frontMz satDrop surfaceGripMult surfaceRollMult visCrushF visCrushR scrapeLevel scrapeSpeed').split(' ');
const WHEEL = ('spin omega steer comp lastComp compVel rawCompVel hub hubVel cgLast cgPrev cgNow cgRate tanA lastFy kappa alpha '
  + 'fz fBody grounded camberGrip discT absOmPrev absP brakeT mzSat slip mu vx vy waterGrip waterDrag aqua').split(' ');
const WHEEL_VEC = ['hitPoint', 'normal', 'anchor'];
const BOOL = new Set(('engineOn cranking fuelCut parkingBrake absActive absDump tcsActive hacArmed hacActive vscActive ignitionUsed '
  + 'hazard headlightsOn highBeam horn dctLocked blipping grounded').split(' '));
const NULLABLE = new Set(['cgLast', 'cgPrev']); // hai biến này dùng null, không phải undefined
const WHOLE = new Set(['gear', 'turnSignal', 'shiftDir', 'dctGear', 'lastDriveGear']); // số nguyên: không nội suy
const SELECTORS = ['P', 'R', 'N', 'D'];

// bố cục một mẫu
const P = 0, Q = 3, LV = 7, AV = 10, BLINK = 13, TRANS = 14, SEL = 15, DCT = 16, VSC = 19, PREV = 23, ABS = 26, CARF = 38;
const WHEELS = CARF + CAR.length, WSIZE = WHEEL.length + WHEEL_VEC.length * 3;
export const STRIDE = WHEELS + WSIZE * 4;

const LERP = new Uint8Array(STRIDE).fill(1);
LERP.fill(0, BLINK, VSC); // nháy xi-nhan, hộp số, ly hợp kép
for (let c = 0; c < 3; c++) LERP[ABS + c * 4] = 0; // pha ABS
CAR.forEach((k, i) => { if (BOOL.has(k) || WHOLE.has(k)) LERP[CARF + i] = 0; });
for (let n = 0; n < 4; n++) LERP[WHEELS + n * WSIZE + WHEEL.indexOf('grounded')] = 0;

const num = (v) => (v === undefined || v === null ? NaN : +v);
const putV = (b, o, v) => { if (v) { b[o] = v.x; b[o + 1] = v.y; b[o + 2] = v.z; } else b[o] = b[o + 1] = b[o + 2] = NaN; };

export function captureState(car, b, o, pos = car.body.translation(), now = performance.now()) {
  const r = car.body.rotation(), v = car.body.linvel(), a = car.body.angvel();
  putV(b, o + P, pos); putV(b, o + LV, v); putV(b, o + AV, a);
  b[o + Q] = r.x; b[o + Q + 1] = r.y; b[o + Q + 2] = r.z; b[o + Q + 3] = r.w;
  b[o + BLINK] = (now - (car.blinkT0 || 0)) % 720;
  b[o + TRANS] = car.transmission === 'Auto' ? 1 : 0;
  b[o + SEL] = SELECTORS.indexOf(car.selector);
  const d = car.dct;
  b[o + DCT] = d ? d.from : NaN; b[o + DCT + 1] = d ? d.to : NaN; b[o + DCT + 2] = d ? d.t : NaN;
  for (let i = 0; i < 4; i++) b[o + VSC + i] = car.vscBrake[i];
  putV(b, o + PREV, car.prevLinVel);
  for (let c = 0; c < 3; c++) {
    const ch = car.absCh[c], k = o + ABS + c * 4;
    b[k] = ch.st; b[k + 1] = ch.p; b[k + 2] = ch.pLock; b[k + 3] = ch.tHold;
  }
  for (let i = 0; i < CAR.length; i++) b[o + CARF + i] = num(car[CAR[i]]);
  for (let n = 0; n < 4; n++) {
    const w = car.wheels[n], k = o + WHEELS + n * WSIZE;
    for (let i = 0; i < WHEEL.length; i++) b[k + i] = num(w[WHEEL[i]]);
    for (let i = 0; i < WHEEL_VEC.length; i++) putV(b, k + WHEEL.length + i * 3, w[WHEEL_VEC[i]]);
  }
}

// Nạp trạng thái nằm giữa mẫu o0 và o1 (k = 0..1). scratch là mảng STRIDE dùng lại.
const scratch = new Float64Array(STRIDE);
const getV = (b, o, cur) => (Number.isNaN(b[o]) ? null : (cur || new THREE.Vector3()).set(b[o], b[o + 1], b[o + 2]));

export function applyState(car, buf, o0, o1 = o0, k = 0, now = performance.now()) {
  const s = scratch;
  for (let i = 0; i < STRIDE; i++) {
    const a = buf[o0 + i], c = buf[o1 + i];
    s[i] = LERP[i] && k > 0 && !Number.isNaN(a) && !Number.isNaN(c) ? a + (c - a) * k : a;
  }
  if (k > 0) THREE.Quaternion.slerpFlat(s, Q, buf, o0 + Q, buf, o1 + Q, k);
  const body = car.body;
  body.resetForces(true); body.resetTorques(true);
  body.setTranslation({ x: s[P], y: s[P + 1], z: s[P + 2] }, true);
  body.setRotation({ x: s[Q], y: s[Q + 1], z: s[Q + 2], w: s[Q + 3] }, true);
  body.setLinvel({ x: s[LV], y: s[LV + 1], z: s[LV + 2] }, true);
  body.setAngvel({ x: s[AV], y: s[AV + 1], z: s[AV + 2] }, true);
  car.blinkT0 = now - s[BLINK];
  car.transmission = s[TRANS] ? 'Auto' : 'Manual';
  if (s[SEL] >= 0) car.selector = SELECTORS[s[SEL]];
  car.dct = Number.isNaN(s[DCT]) ? null : { from: s[DCT], to: s[DCT + 1], t: s[DCT + 2] };
  for (let i = 0; i < 4; i++) car.vscBrake[i] = s[VSC + i];
  car.prevLinVel = getV(s, PREV, car.prevLinVel);
  for (let c = 0; c < 3; c++) {
    const ch = car.absCh[c], j = ABS + c * 4;
    ch.st = s[j]; ch.p = s[j + 1]; ch.pLock = s[j + 2]; ch.tHold = s[j + 3];
  }
  for (let i = 0; i < CAR.length; i++) {
    const key = CAR[i], v = s[CARF + i];
    car[key] = Number.isNaN(v) ? undefined : BOOL.has(key) ? v > 0.5 : v;
  }
  for (let n = 0; n < 4; n++) {
    const w = car.wheels[n], j = WHEELS + n * WSIZE;
    for (let i = 0; i < WHEEL.length; i++) {
      const key = WHEEL[i], v = s[j + i];
      w[key] = Number.isNaN(v) ? (NULLABLE.has(key) ? null : undefined) : BOOL.has(key) ? v > 0.5 : v;
    }
    for (let i = 0; i < WHEEL_VEC.length; i++) {
      const key = WHEEL_VEC[i], o = j + WHEEL.length + i * 3;
      if (key === 'normal' && Number.isNaN(s[o])) continue;
      w[key] = getV(s, o, w[key]);
    }
  }
}

// Sau khi đặt lại trạng thái để LÁI TIẾP: bỏ các điểm chạm cũ của chỗ khác (như teleport).
export function forgetContacts(car) {
  car.crushPairs?.clear();
  car._crSkip = 2;
}

export class Tape {
  constructor() {
    this.data = new Float64Array(CAP * STRIDE);
    this.clear();
  }

  clear() { this.start = 0; this.count = 0; this.tick = 0; this.car = null; }

  offset(i) { return ((this.start + i) % CAP) * STRIDE; }

  // gọi mỗi bước vật lý 120 Hz
  record(car) {
    if (car !== this.car) { this.clear(); this.car = car; }
    if (this.tick++ % EVERY) return;
    const pos = car.body.translation();
    if (this.count) {
      const last = this.offset(this.count - 1), d = this.data;
      if (Math.hypot(pos.x - d[last], pos.y - d[last + 1], pos.z - d[last + 2]) > JUMP) { this.start = 0; this.count = 0; }
    }
    if (this.count === CAP) this.start = (this.start + 1) % CAP; else this.count++;
    captureState(car, this.data, this.offset(this.count - 1), pos);
  }

  // nạp trạng thái tại vị trí u (số thực, 0 = mẫu cũ nhất)
  apply(car, u) {
    const i = Math.max(0, Math.min(this.count - 1, Math.floor(u)));
    const j = Math.min(this.count - 1, i + 1);
    applyState(car, this.data, this.offset(i), this.offset(j), Math.max(0, Math.min(1, u - i)));
  }

  // bỏ mọi thứ sau vị trí u (lái tiếp từ đó)
  truncate(u) {
    this.count = Math.max(1, Math.min(this.count, Math.floor(u) + 1));
    this.tick = 1;
  }
}

// ── Phần chạy trong game ──────────────────────────────────────────
const tape = new Tape();
const live = new Float64Array(STRIDE); // trạng thái thật, giữ trong lúc mở trình xem lại
let ctxRef = null, rewind = null, view = null, pill = null, bar = null, ui = null, volume = 1;

const css = `
#rewind-pill{position:fixed;left:50%;top:64px;transform:translateX(-50%);z-index:70;background:rgba(9,14,24,.9);border:1px solid #38bdf8;border-radius:999px;padding:7px 18px;color:#e2e8f0;font:600 15px system-ui,sans-serif;pointer-events:none;white-space:nowrap}
#replay-bar{position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:70;width:min(760px,96vw);box-sizing:border-box;background:rgba(9,14,24,.9);border:1px solid rgba(148,163,184,.3);border-radius:12px;padding:8px 12px;color:#e2e8f0;font:13px system-ui,sans-serif}
#replay-bar .row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:center}
#replay-bar input{flex:1;min-width:120px}
#replay-bar button{padding:4px 9px;border-radius:8px;border:1px solid rgba(148,163,184,.3);background:#111a2b;color:inherit;font:inherit;cursor:pointer}
#replay-bar button.on{border-color:#38bdf8;background:#10283f}
#rewind-pill[hidden],#replay-bar[hidden]{display:none}
body.replay-mode:not(.photo-mode)>*:not(#canvas-container):not(#replay-bar):not(script){display:none!important}`;

const CAMS = [['follow', 'Theo xe'], ['orbit', 'Quỹ đạo'], ['road', 'Bên đường'], ['free', 'Tự do']];
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _old = new THREE.Vector3();
let ray = null, streamedX = 1e9, streamedZ = 1e9;

// Va chạm mặt đất nạp theo vị trí: đi xa thì nạp ngay, gần thì nạp dần
function stream(x, y, z) {
  const map = ctxRef.map;
  if (Math.hypot(x - streamedX, z - streamedZ) > 60) { map.prepareAt(x, z); streamedX = x; streamedZ = z; } else map.streamPhysics(_b.set(x, y, z), 1);
}

// đưa hình xe tới vị trí u của băng
function show(u) {
  const car = ctxRef.car;
  _old.copy(car.carGroup.position);
  tape.apply(car, u);
  const t = car.body.translation();
  stream(t.x, t.y, t.z);
  ctxRef.moveChaseCam?.(t.x - _old.x, t.y - _old.y, t.z - _old.z); // camera bám đuôi đi theo, không bị tụt lại
}

function castFixed(origin, dir, max) {
  const { RAPIER, world, car } = ctxRef;
  ray ||= new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  ray.origin.x = origin.x; ray.origin.y = origin.y; ray.origin.z = origin.z;
  ray.dir.x = dir.x; ray.dir.y = dir.y; ray.dir.z = dir.z;
  const hit = world.castRay(ray, max, true, RAPIER.QueryFilterFlags?.ONLY_FIXED, undefined, car.chassisCollider, car.body);
  return hit ? (hit.timeOfImpact ?? hit.toi) : null;
}

const DOWN = new THREE.Vector3(0, -1, 0), _g = new THREE.Vector3(), _d = new THREE.Vector3();
// không cho camera chui xuống đất
function aboveGround(pos, refY) {
  _g.set(pos.x, Math.max(pos.y, refY) + 4, pos.z);
  const toi = castFixed(_g, DOWN, 300);
  if (toi !== null && pos.y < _g.y - toi + 0.4) pos.y = _g.y - toi + 0.4;
}

// ── Tua lại ──
function startRewind() {
  const ctx = ctxRef;
  if (view || rewind || ctx.paused || tape.car !== ctx.car || tape.count < 2) return;
  rewind = { u: tape.count - 1, held: 0 };
  volume = ctx.audio.volume ?? 1;
  ctx.audio.setVolume(volume * 0.2);
  pill.hidden = false;
  ctx.freeze = { frame: rewindFrame };
  rewindFrame(0);
}

function rewindFrame(dt) {
  rewind.held += dt;
  const speed = 1.5 + 1.5 * Math.max(0, Math.min(1, (rewind.held - 2) / 0.5)); // 1,5 lần, sau 2 s tăng dần lên 3 lần
  rewind.u = Math.max(0, rewind.u - dt * RATE * speed);
  show(rewind.u);
  const text = `⏪ Tua lại −${Math.round((tape.count - 1 - rewind.u) / RATE)} s${rewind.u === 0 ? ' (hết băng)' : ''}`;
  if (pill.textContent !== text) pill.textContent = text;
}

function endRewind() {
  if (!rewind) return;
  const ctx = ctxRef, car = ctx.car, u = rewind.u;
  rewind = null;
  ctx.freeze = null;
  pill.hidden = true;
  ctx.audio.setVolume(volume);
  const t = car.body.translation();
  ctx.map.prepareAt(t.x, t.z); // mặt đất phải có trước khi vật lý chạy lại
  tape.apply(car, u);
  tape.truncate(u);
  forgetContacts(car);
  { const q = car.body.translation(); ctx.map.traffic?.clearAround?.(q.x, q.z, 7); } // xe khác đang đứng đúng chỗ đó thì nhường
  ctx.world.updateSceneQueries?.();
  car.syncVisuals();
  ctx.head?.reset?.();
  ctx.setSteer?.(car.steerAngle); // vô lăng ảo về đúng góc lúc đó
  ctx.syncTransUi?.();
}

// ── Xem lại ──
function openViewer() {
  const ctx = ctxRef;
  if (view || rewind || ctx.paused) return;
  if (tape.car !== ctx.car || tape.count < 2) { ctx.hud.showToast('Chưa có gì để xem lại, lái một đoạn đã'); return; }
  captureState(ctx.car, live, 0);
  view = { car: ctx.car, u: 0, playing: true, speed: 1, cam: 'follow', yaw: 0.8, pitch: 0.25, dist: 7.5,
    keys: {}, drag: false, snap: true, shots: roadside(), shot: -1, fpos: new THREE.Vector3(), fyaw: 0, fpitch: 0 };
  volume = ctx.audio.volume ?? 1;
  ctx.freeze = { frame: viewFrame };
  if (ctx.gamepad) ctx.gamepad.menu = padNav;
  document.body.classList.add('replay-mode');
  bar.hidden = false;
  ui.slider.max = String(tape.count - 1);
  sync();
  viewFrame(0);
}

function closeViewer() {
  if (!view) return;
  const ctx = ctxRef, car = view.car;
  view = null;
  ctx.freeze = null;
  if (ctx.gamepad?.menu === padNav) ctx.gamepad.menu = null;
  document.body.classList.remove('replay-mode');
  bar.hidden = true;
  ctx.audio.setVolume(volume);
  const x = live[P], y = live[P + 1], z = live[P + 2];
  ctx.map.prepareAt(x, z);
  ctx.moveChaseCam?.(x - car.carGroup.position.x, y - car.carGroup.position.y, z - car.carGroup.position.z);
  applyState(car, live, 0); // trả đúng trạng thái thật
  ctx.world.updateSceneQueries?.();
  car.syncVisuals();
  ctx.setSteer?.(car.steerAngle);
  ctx.syncTransUi?.();
}

// vị trí các máy quay ven đường: cứ 45 m đường đi đặt một máy, lần lượt trái/phải
function roadside() {
  const d = tape.data, along = new Float32Array(tape.count), cams = [];
  for (let i = 1; i < tape.count; i++) {
    const a = tape.offset(i - 1), b = tape.offset(i);
    along[i] = along[i - 1] + Math.hypot(d[b] - d[a], d[b + 2] - d[a + 2]);
  }
  return { along, cams };
}

function shotAt(i) {
  const { along, cams } = view.shots, k = Math.floor(along[i] / 45);
  if (!cams[k]) {
    let j = i;
    while (j < tape.count - 1 && along[j] < (k + 0.6) * 45) j++;
    const d = tape.data, o = tape.offset(j);
    const q = _q.set(d[o + Q], d[o + Q + 1], d[o + Q + 2], d[o + Q + 3]);
    const side = _a.set(k % 2 ? -1 : 1, 0, 0).applyQuaternion(q).setY(0).normalize();
    const from = new THREE.Vector3(d[o], d[o + 1] + 1.4, d[o + 2]);
    stream(from.x, from.y, from.z);
    const toi = castFixed(from, side, 8.5); // có tường/nhà thì đặt máy trước tường
    const pos = from.clone().addScaledVector(side, toi === null ? 8 : Math.max(1.5, toi - 0.5));
    pos.y += 0.6;
    aboveGround(pos, from.y);
    cams[k] = pos;
  }
  return k;
}

function viewFrame(dt) {
  if (view.playing) {
    view.u = Math.min(tape.count - 1, view.u + dt * RATE * view.speed);
    if (view.u >= tape.count - 1) { view.playing = false; sync(); }
  }
  show(view.u);
  const ctx = ctxRef;
  ctx.audio.setVolume(view.playing ? volume * 0.6 : 0);
  ui.slider.value = String(view.u);
  const text = `${(view.u / RATE).toFixed(1)} / ${((tape.count - 1) / RATE).toFixed(1)} s`;
  if (ui.time.textContent !== text) ui.time.textContent = text;
}

// chạy sau camera của main.js nên ghi đè được
function viewCamera(dt) {
  const ctx = ctxRef, cam = ctx.camera, g = view.car.carGroup;
  const car = _p.copy(g.position);
  const k = view.snap ? 1 : 1 - Math.exp(-8 * dt);
  let fov = 55;
  if (view.cam === 'free') {
    const keys = view.keys, v = (keys.ShiftLeft || keys.ShiftRight ? 40 : 10) * Math.min(dt, 0.05);
    cam.rotation.set(view.fpitch, view.fyaw, 0, 'YXZ');
    const f = _a.set(0, 0, -1).applyQuaternion(cam.quaternion), r = _b.set(1, 0, 0).applyQuaternion(cam.quaternion);
    view.fpos.addScaledVector(f, v * ((keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0))).addScaledVector(r, v * ((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0)));
    view.fpos.y += v * ((keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0));
    aboveGround(view.fpos, view.fpos.y);
    cam.position.copy(view.fpos);
    fov = 60;
  } else {
    if (view.cam === 'road') {
      const n = shotAt(Math.round(view.u)), pos = view.shots.cams[n];
      cam.position.copy(pos);
      fov = THREE.MathUtils.clamp(2 * Math.atan(4 / Math.max(1, pos.distanceTo(car))) * 180 / Math.PI, 18, 60); // máy ven đường tự zoom
    } else {
      const want = _a;
      if (view.cam === 'orbit') {
        const c = Math.cos(view.pitch) * view.dist;
        want.set(car.x + Math.sin(view.yaw) * c, car.y + 0.8 + Math.sin(view.pitch) * view.dist, car.z + Math.cos(view.yaw) * c);
      } else {
        const back = want.set(0, 0, 1).applyQuaternion(g.quaternion).setY(0).normalize();
        want.set(car.x + back.x * 6.5, car.y + 2.2, car.z + back.z * 6.5);
      }
      // nhà/tường chắn giữa xe và máy thì kéo máy lại gần
      const from = _b.set(car.x, car.y + 1, car.z), dir = _d.copy(want).sub(from), len = dir.length();
      const toi = castFixed(from, dir.divideScalar(len || 1), len);
      if (toi !== null && toi > 0.5) want.copy(from).addScaledVector(dir, Math.max(1.5, toi - 0.3));
      aboveGround(want, car.y);
      if (view.cam === 'follow') {
        if (view.snap) view.fpos.copy(want); else view.fpos.lerp(want, k);
        cam.position.copy(view.fpos);
      } else cam.position.copy(want);
    }
    cam.lookAt(car.x, car.y + 0.6, car.z);
  }
  view.snap = false;
  if (Math.abs(cam.fov - fov) > 0.02) { cam.fov = fov; cam.updateProjectionMatrix(); }
}

function setCam(id) {
  const cam = ctxRef.camera;
  if (id === 'free') {
    const e = new THREE.Euler().setFromQuaternion(cam.quaternion, 'YXZ');
    view.fpos.copy(cam.position); view.fyaw = e.y; view.fpitch = e.x;
  }
  view.cam = id; view.snap = true; view.keys = {};
  sync();
}

function sync() {
  ui.play.textContent = view.playing ? '⏸ Dừng' : '▶ Phát';
  for (const b of ui.speeds) b.classList.toggle('on', +b.dataset.speed === view.speed);
  for (const b of ui.cams) b.classList.toggle('on', b.dataset.cam === view.cam);
}

function togglePlay() {
  if (!view.playing && view.u >= tape.count - 1) view.u = 0;
  view.playing = !view.playing;
  sync();
}

// tay cầm: A phát/dừng, B thoát, D-pad ←→ lùi/tới 2 giây, ↑↓ đổi góc máy, Y chụp ảnh
function padNav(i) {
  if (!view) return;
  const at = CAMS.findIndex(([id]) => id === view.cam), n = CAMS.length;
  if (i === 0) togglePlay();
  else if (i === 1) closeViewer();
  else if (i === 14 || i === 15) { view.u = Math.max(0, Math.min(tape.count - 1, view.u + (i === 14 ? -2 : 2) * RATE)); view.snap = true; sync(); }
  else if (i === 12 || i === 13) setCam(CAMS[(at + (i === 12 ? n - 1 : 1)) % n][0]);
  else if (i === 3) ctxRef.keymap.downFns.get('photo')?.();
}

function buildUi(ctx) {
  const st = document.createElement('style');
  st.textContent = css;
  document.head.append(st);
  pill = document.createElement('div');
  pill.id = 'rewind-pill'; pill.hidden = true;
  bar = document.createElement('div');
  bar.id = 'replay-bar'; bar.hidden = true;
  bar.innerHTML = `<div class="row"><button data-act="play"></button><input type="range" min="0" step="0.01" aria-label="Thời điểm"><span></span></div>
<div class="row">${[0.25, 0.5, 1, 2].map((s) => `<button data-speed="${s}">${s}x</button>`).join('')}<b>|</b>${CAMS.map(([id, t]) => `<button data-cam="${id}">${t}</button>`).join('')}<b>|</b><button data-act="photo">📷 Chụp (O)</button><button data-act="exit">Thoát (Esc)</button></div>`;
  document.body.append(pill, bar);
  ui = {
    slider: bar.querySelector('input'), time: bar.querySelector('span'), play: bar.querySelector('[data-act="play"]'),
    speeds: [...bar.querySelectorAll('[data-speed]')], cams: [...bar.querySelectorAll('[data-cam]')],
  };
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !view) return;
    b.blur();
    if (b.dataset.act === 'play') togglePlay();
    else if (b.dataset.act === 'exit') closeViewer();
    else if (b.dataset.act === 'photo') ctx.keymap.downFns.get('photo')?.();
    else if (b.dataset.speed) { view.speed = +b.dataset.speed; sync(); } else setCam(b.dataset.cam);
  });
  ui.slider.addEventListener('input', () => { if (view) { view.u = +ui.slider.value; view.playing = false; view.snap = true; sync(); } });

  // Đang xem lại thì mọi phím thuộc về trình xem (chặn ở pha bắt, trước bảng phím của game)
  window.addEventListener('keydown', (e) => {
    if (!view || e.code === 'F3' || document.body.classList.contains('photo-mode')) return;
    e.stopImmediatePropagation();
    if (e.code === 'KeyO') { if (!e.repeat) ctx.keymap.downFns.get('photo')?.(); return; } // chụp ngay khung đang xem
    if (e.code === 'Space' || e.code === 'Escape' || e.code === 'F8') {
      e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'Space') togglePlay(); else closeViewer();
    } else view.keys[e.code] = true;
  }, true);
  window.addEventListener('keyup', (e) => { if (view) view.keys[e.code] = false; }, true);
  window.addEventListener('blur', () => { endRewind(); if (view) view.keys = {}; });

  const canvas = ctx.renderer.domElement;
  canvas.addEventListener('pointerdown', () => { if (view) view.drag = true; });
  window.addEventListener('pointerup', () => { if (view) view.drag = false; });
  window.addEventListener('pointermove', (e) => {
    if (!view?.drag) return;
    if (view.cam === 'free') {
      view.fyaw -= e.movementX * 0.004;
      view.fpitch = THREE.MathUtils.clamp(view.fpitch - e.movementY * 0.004, -1.4, 1.4);
    } else if (view.cam === 'orbit') {
      view.yaw -= e.movementX * 0.008;
      view.pitch = THREE.MathUtils.clamp(view.pitch + e.movementY * 0.006, 0.02, 1.35);
    }
  });
  canvas.addEventListener('wheel', (e) => { if (view) view.dist = THREE.MathUtils.clamp(view.dist * (e.deltaY > 0 ? 1.1 : 0.9), 3, 30); }, { passive: true });
}

export const replayFeature = registerFeature({
  id: 'replay',
  order: 90,
  init(ctx) {
    ctxRef = ctx;
    buildUi(ctx);
    ctx.keymap.on('rewind', startRewind, endRewind);
    ctx.keymap.on('replay', openViewer);
    ctx.replay = { tape, get rewinding() { return rewind; }, get viewer() { return view; }, startRewind, endRewind, openViewer, closeViewer, setCam };
  },
  fixedStep(dt, ctx) { tape.record(ctx.car); },
  update(dt, ctx) { if (view) viewCamera(dt); },
  onVehicleChange() { closeViewer(); endRewind(); tape.clear(); },
  dispose() { closeViewer(); endRewind(); },
});
