// =====================================================================================
// [PHASE 3] BỘ ĐO VẬT LÝ KHÔNG CẦN TRÌNH DUYỆT (headless) cho xe trong physics.js
// -------------------------------------------------------------------------------------
// Dựng một thế giới Rapier chỉ có mặt đất phẳng (hoặc dốc), thả xe vào, "lái" bằng các bài thử cố định
// (tăng tốc chuyển số, phanh 100–0, slalom, đỗ dốc, chết máy...) và ghi lại số đo + một "dấu vân tay" của cả
// quỹ đạo. Chạy y hệt nhau mỗi lần (không có số ngẫu nhiên), nên trước/sau khi sửa code có thể so khớp từng bit.
//
// Dùng:  deno run --allow-read test/physics/harness.js            → in kết quả JSON
//        deno run --allow-read --allow-write test/physics/harness.js --save test/physics/baseline_vios.json
// =====================================================================================
import * as THREE from 'three';
import RAPIER from '../../vendor/rapier.es.js';
import * as PHYS from '../../src/physics.js';
import { makeVehicle } from '../../src/vehicles_db.js';

export const DT = 1 / 120;
let rapierReady = null;
export function initRapier() {
  if (!rapierReady) rapierReady = RAPIER.init();
  return rapierReady;
}

/** Thế giới chỉ có mặt đất: grade = độ dốc (0,2 = 20%). grade > 0: xe đặt yaw = 0 (đi về −Z) là đang XUỐNG dốc; grade < 0: lên dốc. */
export function makeWorld(grade = 0, half = 3000) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = DT;
  const ang = Math.atan(grade); // nghiêng quanh trục X
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -ang);
  const g = RAPIER.ColliderDesc.cuboid(half, 0.5, half)
    .setTranslation(0, -0.5, 0)
    .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
    .setFriction(0.9);
  world.createCollider(g);
  return world;
}

/** Tạo xe: mặc định ViosVehicle; Phase 3 có SimVehicle + spec. */
export function makeCar(world, opts = {}) {
  const scene = new THREE.Scene();
  let car;
  if (opts.specId) car = makeVehicle(RAPIER, world, scene, opts.specId);
  else car = new PHYS.ViosVehicle(RAPIER, world, scene);
  if (opts.surfacePhysics !== undefined && typeof car.setSurfacePhysics === 'function') car.setSurfacePhysics(opts.surfacePhysics);
  world.step();
  car.teleport(0, opts.y ?? 0, 0, 0);
  return car;
}

const CTL = (o = {}) => ({ throttle: 0, brake: 0, clutch: 0, steerAngle: 0, horn: false, ignitionHeld: false, ...o });

/** Vân tay quỹ đạo: cộng dồn vị trí/vận tốc/vòng tua mỗi bước với trọng số theo bước (đổi 1 bit là lệch). */
class Print {
  constructor() { this.a = 0; this.b = 0; this.n = 0; }
  add(car) {
    const t = car.body.translation(), v = car.body.linvel(), r = car.body.rotation();
    this.n++;
    const k = 1 + (this.n % 97) * 1e-3;
    this.a += k * (t.x * 1.1 + t.y * 1.3 + t.z * 1.7 + r.x * 2.3 + r.y * 2.9 + r.z * 3.1);
    this.b += k * (v.x + v.y * 0.7 + v.z * 0.3 + car.rpm * 1e-4 + car.wheels[0].omega * 1e-2 + car.wheels[3].omega * 1e-2);
  }
  value() { return [this.a, this.b]; }
}

function stepN(world, car, n, ctl, env, print, each) {
  for (let i = 0; i < n; i++) {
    const c = typeof ctl === 'function' ? ctl(i) : ctl;
    car.step(DT, c, env);
    world.step();
    if (print) print.add(car);
    if (each && each(i) === false) return i + 1;
  }
  return n;
}
const kmh = (car) => car.speedMS * 3.6;
const pos = (car) => { const t = car.body.translation(); return { x: t.x, y: t.y, z: t.z }; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const r4 = (v) => Math.round(v * 1e4) / 1e4;

/** Đặt xe đang chạy thẳng v (m/s) ở số đã chọn: vận tốc thân + vòng bánh + vòng tua máy khớp nhau. */
export function setRolling(car, v, gear = 0) {
  const q = car.body.rotation();
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w));
  car.body.setLinvel({ x: f.x * v, y: f.y * v, z: f.z * v }, true);
  for (const w of car.wheels) w.omega = v / car.C.wheelRadius;
  car.gear = gear;
  car.speedMS = v;
  if (gear > 0) {
    const rpm = car.rpmInGear(gear);
    car.rpm = rpm; car.engineOmega = rpm * Math.PI * 2 / 60;
  }
}

// ---------------------------------------------------------------- các bài thử
export const SCENARIOS = {
  // Tăng tốc hết ga, sang số ở 6000 v/p (đạp côn 0,25 s, sang số, nhả côn 0,3 s) tới 30 s
  launch(opts) {
    const world = makeWorld(); const car = makeCar(world, opts); const env = opts.env || null; const P = new Print();
    stepN(world, car, 60, CTL(), env, P); // xe ổn định
    // đạp côn, vào số 1
    stepN(world, car, 30, CTL({ clutch: 1 }), env, P); car.shiftUp(1);
    let t = 0, t50 = null, t100 = null, t0 = null; const shifts = []; const p0 = pos(car);
    let phase = 'launch', ph = 0, peakRpm = 0;
    stepN(world, car, 120 * 30, (i) => {
      t = i * DT;
      if (phase === 'launch') { // nhả côn trong 0,8 s với ga 60%
        ph += DT; return CTL({ throttle: 0.6, clutch: Math.max(0, 1 - ph / 0.8) });
      }
      if (phase === 'run') return CTL({ throttle: 1 });
      if (phase === 'cin') { ph += DT; return CTL({ throttle: 0, clutch: 1 }); }
      if (phase === 'cout') { ph += DT; return CTL({ throttle: 1, clutch: Math.max(0, 1 - ph / 0.3) }); }
      return CTL();
    }, env, P, () => {
      if (t0 === null && car.speedMS > 0.05) t0 = t;
      peakRpm = Math.max(peakRpm, car.rpm);
      if (t50 === null && kmh(car) >= 50) t50 = t;
      if (t100 === null && kmh(car) >= 100) t100 = t;
      if (phase === 'launch' && ph >= 0.8) phase = 'run';
      else if (phase === 'run' && car.rpm > 6000 && car.gear < car.C.gears.length) { phase = 'cin'; ph = 0; }
      else if (phase === 'cin' && ph >= 0.25) { car.shiftUp(1); shifts.push([car.gear, r4(t), r4(kmh(car))]); phase = 'cout'; ph = 0; }
      else if (phase === 'cout' && ph >= 0.3) phase = 'run';
    });
    return { t50: t50 && r4(t50), t100: t100 && r4(t100), v30: r4(kmh(car)), distance: r4(dist(p0, pos(car))), shifts, engineOn: car.engineOn, peakRpm: r4(peakRpm), print: P.value() };
  },

  // Phanh gấp từ 100 km/h (N, đạp côn) — có ABS và không ABS
  brake100(opts) {
    const out = {};
    for (const abs of [true, false]) {
      const world = makeWorld(); const car = makeCar(world, opts); const env = opts.env || null; const P = new Print();
      car.abs = abs;
      stepN(world, car, 60, CTL(), env, P);
      setRolling(car, 100 / 3.6, 0);
      stepN(world, car, 2, CTL({ clutch: 1 }), env, P);
      const p0 = pos(car); let n = 0;
      n = stepN(world, car, 120 * 12, CTL({ brake: 1, clutch: 1 }), env, P, () => Math.abs(car.speedMS) > 0.05);
      out[abs ? 'abs' : 'noAbs'] = { distance: r4(dist(p0, pos(car))), time: r4(n * DT), print: P.value() };
    }
    return out;
  },

  // Slalom 60 km/h số 3: vô lăng sin ±4° bánh xe chu kỳ 2,4 s trong 9,6 s, rồi một cú đánh lái bậc thang
  slalom(opts) {
    const world = makeWorld(); const car = makeCar(world, opts); const env = opts.env || null; const P = new Print();
    stepN(world, car, 60, CTL(), env, P);
    setRolling(car, 60 / 3.6, 3);
    let maxYaw = 0, maxLat = 0;
    const p0 = pos(car);
    stepN(world, car, 120 * 9.6, (i) => CTL({ throttle: 0.32, steerAngle: THREE.MathUtils.degToRad(4) * Math.sin((2 * Math.PI * i * DT) / 2.4) }), env, P, () => {
      const av = car.body.angvel(); maxYaw = Math.max(maxYaw, Math.abs(av.y));
      maxLat = Math.max(maxLat, Math.abs(pos(car).x - p0.x));
    });
    // đánh lái bậc 3° và đo thời gian tới 63% tốc độ xoay ổn định
    const yaws = [];
    stepN(world, car, 120 * 3, CTL({ throttle: 0.32, steerAngle: THREE.MathUtils.degToRad(3) }), env, P, () => { yaws.push(car.body.angvel().y); });
    const ss = yaws[yaws.length - 1]; let t63 = null;
    for (let i = 0; i < yaws.length; i++) if (t63 === null && Math.abs(yaws[i]) >= Math.abs(ss) * 0.63) t63 = i * DT;
    return { maxYawRate: r4(maxYaw), maxLateral: r4(maxLat), yawSteady: r4(ss), stepT63: t63 && r4(t63), end: pos(car), v: r4(kmh(car)), print: P.value() };
  },

  // Đỗ dốc 20%: (a) phanh tay, tắt máy, số N; (b) tắt máy cài số 1; (c) tắt máy cài số R; 10 s không đạp gì
  hill(opts) {
    const out = {};
    for (const mode of ['handbrakeN', 'engineOff1', 'engineOffR']) {
      const world = makeWorld(0.2); const car = makeCar(world, opts); const env = opts.env || null; const P = new Print();
      car.engineOn = false; car.rpm = 0; car.engineOmega = 0;
      car.parkingBrake = mode === 'handbrakeN';
      car.gear = mode === 'engineOff1' ? 1 : mode === 'engineOffR' ? -1 : 0;
      stepN(world, car, 120, CTL({ brake: 1, clutch: mode === 'handbrakeN' ? 0 : 0 }), env, P); // giữ phanh 1 s
      const p0 = pos(car);
      stepN(world, car, 120 * 10, CTL(), env, P);
      out[mode] = { moved_m: r4(dist(p0, pos(car))), print: P.value() };
    }
    return out;
  },

  // Chết máy: số 1, nhả côn trong 0,15 s không ga; và nhả côn chậm 2,5 s không ga (phải bò được, không chết)
  stall(opts) {
    const out = {};
    for (const [name, rel] of [['fastRelease', 0.15], ['slowRelease', 2.5]]) {
      const world = makeWorld(); const car = makeCar(world, opts); const env = opts.env || null; const P = new Print();
      stepN(world, car, 60, CTL({ clutch: 1 }), env, P); car.shiftUp(1);
      let stallT = null, ph = 0;
      stepN(world, car, 120 * 6, () => { ph += DT; return CTL({ clutch: Math.max(0, 1 - ph / rel) }); }, env, P, (i) => {
        if (stallT === null && !car.engineOn) stallT = i * DT;
      });
      out[name] = { stallT: stallT && r4(stallT), v: r4(kmh(car)), rpm: r4(car.rpm), print: P.value() };
    }
    return out;
  },

  // Thả trôi số N từ 80 km/h 15 s; và phanh động cơ số 3 từ 80 km/h 8 s
  coast(opts) {
    const out = {};
    for (const [name, g] of [['neutral', 0], ['engineBrake3', 3]]) {
      const world = makeWorld(); const car = makeCar(world, opts); const env = opts.env || null; const P = new Print();
      stepN(world, car, 60, CTL(), env, P);
      setRolling(car, 80 / 3.6, g);
      stepN(world, car, 120 * (g ? 8 : 15), CTL({ clutch: 0 }), env, P);
      out[name] = { v: r4(kmh(car)), rpm: r4(car.rpm), print: P.value() };
    }
    return out;
  },

  // Hộp số tự động: D, hết ga 15 s
  autoLaunch(opts) {
    const world = makeWorld(); const car = makeCar(world, opts); const env = opts.env || null; const P = new Print();
    car.transmission = 'Auto'; car.selector = 'D'; car.gear = 1;
    stepN(world, car, 60, CTL({ brake: 1 }), env, P);
    let t100 = null;
    stepN(world, car, 120 * 15, CTL({ throttle: 1 }), env, P, (i) => { if (t100 === null && kmh(car) >= 100) t100 = i * DT; });
    return { t100: t100 && r4(t100), v: r4(kmh(car)), gear: car.gear, print: P.value() };
  },

  // Đường ướt (mưa) và cát: phanh 80–0 có ABS
  weather(opts) {
    const out = {};
    for (const [name, env] of [['wet', { wetness: 1, surface: 'asphalt' }], ['sand', { wetness: 0, surface: 'sand' }]]) {
      const world = makeWorld(); const car = makeCar(world, opts); const P = new Print();
      stepN(world, car, 60, CTL(), env, P);
      setRolling(car, 80 / 3.6, 0);
      const p0 = pos(car);
      const n = stepN(world, car, 120 * 12, CTL({ brake: 1, clutch: 1 }), env, P, () => Math.abs(car.speedMS) > 0.05);
      out[name] = { distance: r4(dist(p0, pos(car))), time: r4(n * DT), print: P.value() };
    }
    return out;
  },
};

export async function runAll(opts = {}) {
  await initRapier();
  const res = {};
  for (const [name, fn] of Object.entries(SCENARIOS)) {
    const t0 = performance.now();
    res[name] = fn(opts);
    res[name].ms = Math.round(performance.now() - t0);
  }
  return res;
}

if (import.meta.main) {
  const args = Deno.args;
  const opts = {};
  const sp = args.indexOf('--surface');
  if (sp >= 0) opts.surfacePhysics = args[sp + 1] === 'on';
  const sid = args.indexOf('--spec');
  if (sid >= 0) opts.specId = args[sid + 1];
  const res = await runAll(opts);
  const i = args.indexOf('--save');
  const txt = JSON.stringify(res, null, 1);
  if (i >= 0) { await Deno.writeTextFile(args[i + 1], txt + '\n'); console.log('saved', args[i + 1]); }
  else console.log(txt);
}
