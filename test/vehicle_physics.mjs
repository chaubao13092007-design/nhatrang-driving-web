// Đo vật lý xe không cần trình duyệt: mặt phẳng khô, 120 Hz, người lái theo kịch bản cố định.
//   node test/vehicle_physics.mjs                      đo Vios + GT Flat-6, in số liệu
//   node test/vehicle_physics.mjs --log a.json         ghi vết lái Vios (mỗi 10 bước)
//   node test/vehicle_physics.mjs --root DIR --log b.json   chạy physics.js ở DIR/src (bản gốc để so)
//   node test/vehicle_physics.mjs --diff a.json b.json  sai lệch lớn nhất giữa hai vết
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

register('./vehicle_hooks.mjs', import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (k) => { const i = process.argv.indexOf(k); return i < 0 ? null : process.argv[i + 1]; };

if (arg('--diff')) {
  const i = process.argv.indexOf('--diff');
  const [a, b] = [process.argv[i + 1], process.argv[i + 2]].map((f) => JSON.parse(fs.readFileSync(f)));
  let worst = 0, rel = 0, where = '', n = 0;
  for (const k of Object.keys(a)) {
    if (!b[k] || a[k].length !== b[k].length) { console.log('khác độ dài:', k, a[k]?.length, b[k]?.length); process.exit(1); }
    a[k].forEach((row, r) => row.forEach((v, c) => {
      const d = Math.abs(v - b[k][r][c]); n++;
      if (d > worst) { worst = d; where = `${k}[${r}][${c}]`; }
      rel = Math.max(rel, d / Math.max(1, Math.abs(v)));
    }));
  }
  console.log(`so ${n} số: lệch tuyệt đối lớn nhất ${worst} ${where}; lệch tương đối lớn nhất ${(rel * 100).toFixed(6)} %`);
  process.exit(rel < 0.001 ? 0 : 1);
}

const root = arg('--root') || path.join(HERE, '..');
const imp = (p) => import(pathToFileURL(path.join(root, p)).href);
const RAPIER = (await import('@dimforge/rapier3d-compat')).default;
const THREE = await import('three');
await RAPIER.init();
const { ViosVehicle, VIOS_CONFIG } = await imp('src/physics.js');

const DT = 1 / 120, DEG = Math.PI / 180;
const up = new THREE.Vector3(), fwd = new THREE.Vector3(), q = new THREE.Quaternion();

function make(config, ground = 6000) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = DT;
  world.createCollider(RAPIER.ColliderDesc.cuboid(ground, 0.5, ground).setTranslation(0, -0.5, 0));
  world.step();
  const car = new ViosVehicle(RAPIER, world, new THREE.Scene(), config);
  car.teleport(0, 1.0, 0, 0);
  const trace = [];
  let n = 0;
  const S = {
    car, world, trace, t: 0,
    step(c = {}) {
      car.step(DT, { throttle: 0, brake: 0, clutch: 0, steerAngle: 0, horn: false, ...c });
      world.step();
      S.t += DT;
      if (n++ % 10 === 0) {
        const p = car.body.translation(), r = car.body.rotation(), v = car.body.linvel();
        trace.push([p.x, p.y, p.z, r.x, r.y, r.z, r.w, v.x, v.y, v.z, car.rpm, car.gear, ...car.wheels.map((w) => w.omega), ...car.wheels.map((w) => w.comp), car.steerTorque]);
      }
    },
    run(sec, c) { for (let i = 0; i < sec / DT; i++) S.step(typeof c === 'function' ? c(i * DT) : c); },
    get kmh() { return car.speedMS * 3.6; },
    pos() { const p = car.body.translation(); return new THREE.Vector3(p.x, p.y, p.z); },
    yawRate() { const a = car.body.angvel(); return a.y; },
    // góc trượt thân (độ): hướng vận tốc so với mũi xe
    beta() { const r = car.body.rotation(); q.set(r.x, r.y, r.z, r.w); fwd.set(0, 0, -1).applyQuaternion(q); const v = car.body.linvel(); return Math.atan2(v.x * -fwd.z + v.z * fwd.x, v.x * fwd.x + v.z * fwd.z) / DEG; },
  };
  S.run(2, { brake: 1 });
  car.parkingBrake = false;
  return S;
}

// lên số theo vòng tua (hộp số sàn, hỗ trợ côn; xe ly hợp kép ở D tự sang)
function drive(S, thr = 1, steer = 0) {
  const car = S.car, C = car.C;
  if (car.transmission === 'Manual' && car.gear >= 1 && car.gear < C.gears.length && car.rpm > C.redlineRPM - 500 && car.clutchSlip < 0.05 && S.t - (S.tShift || 0) > 0.6) { car.shiftUp(); S.tShift = S.t; }
  S.step({ throttle: thr, steerAngle: steer });
}
function setup(S, mode) {
  const car = S.car;
  if (mode === 'auto') { car.transmission = 'Auto'; car.selector = 'D'; car.gear = 1; }
  else { car.transmission = 'Manual'; car.autoClutch = true; car.gear = 1; }
}
function accelTo(S, kmh, max = 60) {
  const t0 = S.t;
  while (S.kmh < kmh && S.t - t0 < max) drive(S, 1);
  return S.kmh >= kmh ? S.t - t0 : NaN;
}
function brakeToStop(S) {
  const p0 = S.pos(), t0 = S.t;
  while (S.kmh > 0.3 && S.t - t0 < 20) S.step({ brake: 1 });
  return S.pos().distanceTo(p0);
}
// giữ tốc độ bằng ga đơn giản
const hold = (S, kmh, steer) => drive(S, Math.min(1, Math.max(0, 0.15 + (kmh - S.kmh) * 0.2)), steer);

function metrics(config, mode) {
  const out = {};
  let S = make(config); setup(S, mode);
  out['0-100 s'] = accelTo(S, 100);
  accelTo(S, 101.5);
  while (S.kmh > 100) S.step({ brake: 0 });
  out['100-0 m'] = brakeToStop(S);
  // bám ngang: giữ 60 km/h, đánh lái tăng dần
  S = make(config); setup(S, mode); accelTo(S, 60);
  let best = 0; const win = [];
  for (let i = 0; i < 16 / DT; i++) {
    const t = i * DT;
    hold(S, 60, Math.min(14, t * 1.2) * DEG);
    win.push(Math.abs(S.yawRate() * S.car.speedMS) / 9.81); if (win.length > 60) win.shift();
    if (win.length === 60) best = Math.max(best, win.reduce((a, b) => a + b) / 60);
  }
  out['bám ngang g (60 km/h)'] = best;
  return { out, S };
}

// vết lái Vios: phủ cả số sàn (côn tay + hỗ trợ), số tự động, slalom, nhả ga trong cua, phanh tay, phanh trong cua
function viosTrace() {
  const logs = {};
  const rec = (name, fn, mode) => { const S = make(VIOS_CONFIG); if (mode) setup(S, mode); fn(S); logs[name] = S.trace; };
  rec('tang_toc_phanh', (S) => { accelTo(S, 100); brakeToStop(S); }, 'manual');
  rec('so_tu_dong', (S) => { accelTo(S, 100); brakeToStop(S); }, 'auto');
  rec('con_tay', (S) => {
    S.car.shiftUp(1);
    S.run(6, (t) => ({ throttle: 0.4, clutch: Math.max(0, 1 - t / 2.5) }));
  });
  rec('slalom', (S) => { accelTo(S, 70); for (let i = 0; i < 10 / DT; i++) hold(S, 70, 4 * DEG * Math.sin(i * DT * 2.5)); }, 'manual');
  rec('cua_nha_ga', (S) => { accelTo(S, 80); for (let i = 0; i < 4 / DT; i++) hold(S, 80, 5 * DEG); S.run(3, { steerAngle: 5 * DEG }); S.run(3, { steerAngle: 5 * DEG, brake: 1 }); }, 'manual');
  rec('phanh_tay', (S) => { accelTo(S, 50); S.car.parkingBrake = true; S.run(3, { steerAngle: 10 * DEG }); }, 'manual');
  return logs;
}

if (arg('--log')) {
  fs.writeFileSync(arg('--log'), JSON.stringify(viosTrace()));
  process.exit(0);
}

const fmt = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, +v.toFixed(3)]));
// --ci <vios|supercar_gt|gt_v8>: đo một xe, hỏng (mã 1) nếu ra ngoài khoảng hợp lý
const CI_RANGES = { // [thấp, cao] cho 0-100 s, 100-0 m, bám ngang g
  vios: [[9, 13.5], [37, 48], [0.7, 0.9]],
  supercar_gt: [[2.9, 4.1], [27, 36], [1.2, 1.6]],
  gt_v8: [[3.0, 4.6], [27, 37], [1.1, 1.6]],
};
if (arg('--ci')) {
  const id = arg('--ci'), { VEHICLES } = await imp('src/vehicles_db.js');
  const m = metrics(id === 'vios' ? VIOS_CONFIG : VEHICLES[id].config, id === 'vios' ? 'manual' : 'auto').out;
  let bad = 0;
  Object.entries(m).forEach(([k, v], i) => {
    const [lo, hi] = CI_RANGES[id][i], ok = v >= lo && v <= hi;
    if (!ok) bad++;
    console.log(`${ok ? 'đạt ' : 'HỎNG'} ${id} ${k}: ${v.toFixed(3)} (khoảng ${lo}..${hi})`);
  });
  process.exit(bad ? 1 : 0);
}
if (!arg('--set')) console.log('Vios  ', fmt(metrics(VIOS_CONFIG, 'manual').out));

const db = await imp('src/vehicles_db.js').catch((e) => (console.log('chưa có vehicles_db:', e.message), null));
if (db) {
  // --set '{"grip":1.5}' : thử nhanh thông số GT khi cân chỉnh
  const C = { ...(arg('--car') ? db.VEHICLES[arg('--car')] : db.SUPERCAR_SPEC).config, ...JSON.parse(arg('--set') || '{}') };
  const m = metrics(C, 'auto').out;
  console.log('GT    ', fmt(m));
  if (process.argv.includes('--brief')) process.exit(0);

  // nhả ga giữa cua ở ~90 km/h: xoay thêm bao nhiêu, rồi cứu bằng trả lái
  for (const tcs of [true, false]) {
    const S = make(C); setup(S, 'auto'); S.car.tcs = tcs; accelTo(S, 90);
    const steer = 4.2 * DEG;
    for (let i = 0; i < 4 / DT; i++) hold(S, 90, steer);
    const r0 = S.yawRate(), b0 = S.beta(), v0 = S.car.speedMS;
    let rMax = 0, bMax = 0;
    for (let i = 0; i < 1.2 / DT; i++) { S.step({ steerAngle: steer }); rMax = Math.max(rMax, Math.abs(S.yawRate()) * S.car.speedMS / v0); bMax = Math.max(bMax, Math.abs(S.beta())); }
    S.run(3, { steerAngle: 0, throttle: 0.15 });
    console.log(`nhả ga trong cua (ổn định ${tcs ? 'bật' : 'tắt'}): ngang ${(Math.abs(r0) * v0 / 9.81).toFixed(2)} g; xoay/v tăng ×${(rMax / Math.abs(r0)).toFixed(2)}; góc trượt thân ${b0.toFixed(1)}° → ${bMax.toFixed(1)}°; sau trả lái còn xoay ${Math.abs(S.yawRate()).toFixed(3)} rad/s`);
  }
  // chạy thẳng 250 km/h: xô lái nhẹ 1° trong 0,3 s rồi thả
  {
    const S = make(C, 9000); setup(S, 'auto');
    const t = accelTo(S, 250, 60);
    for (let i = 0; i < 2 / DT; i++) hold(S, 250, 0);
    const x0 = S.pos();
    let straight = 0;
    for (let i = 0; i < 3 / DT; i++) { hold(S, 250, 0); straight = Math.max(straight, Math.abs(S.yawRate())); }
    for (let i = 0; i < 0.3 / DT; i++) hold(S, 250, 1 * DEG);
    let peak = 0;
    for (let i = 0; i < 3 / DT; i++) { hold(S, 250, 0); if (i * DT > 1.5) peak = Math.max(peak, Math.abs(S.yawRate())); }
    console.log(`250 km/h: tới sau ${t.toFixed(1)} s; tốc độ xoay khi đi thẳng ${straight.toFixed(4)} rad/s; 1,5 s sau cú xô còn ${peak.toFixed(4)} rad/s; góc trượt ${S.beta().toFixed(2)}°; số ${S.car.gear}; ${Math.round(S.car.rpm)} v/p; comp ${S.car.wheels.map((w) => w.comp.toFixed(3))}`);
    for (let i = 0; i < 50 / DT; i++) { drive(S, 1); if (process.argv.includes("--vlog") && i % 600 === 0) console.log("  v", S.kmh.toFixed(0), S.pos().toArray().map((v) => v.toFixed(1)).join(), S.car.gear, Math.round(S.car.rpm), S.beta().toFixed(1)); }
    console.log(`Vmax: ${S.kmh.toFixed(0)} km/h, số ${S.car.gear}, ${Math.round(S.car.rpm)} v/p`);
    const S2 = make(C); setup(S2, 'auto'); accelTo(S2, 200); while (S2.kmh > 200) S2.step({});
    console.log(`200-0: ${brakeToStop(S2).toFixed(1)} m`);
  }
  // hộp số ly hợp kép: D đứng phanh / bò, lùi, sang số tay, về số, ga lớn khi đang cua
  {
    let S = make(C); setup(S, 'auto'); S.run(3, { brake: 1 });
    const a = `D đạp phanh ${Math.round(S.car.rpm)} v/p ${S.kmh.toFixed(1)} km/h`;
    S.run(5, {});
    console.log(`${a}; nhả phanh bò ${S.kmh.toFixed(1)} km/h; máy ${S.car.engineOn ? 'còn nổ' : 'CHẾT'}`);
    S = make(C); S.car.selector = 'R'; S.run(3, { throttle: 0.4 });
    console.log(`lùi: ${S.kmh.toFixed(1)} km/h`);
    S = make(C); S.car.transmission = 'Manual'; S.car.gear = 1; S.run(1.6, { throttle: 1 });
    const acc = () => { const v = S.car.speedMS; S.run(0.1, { throttle: 1 }); return (S.car.speedMS - v) / 0.1 / 9.81; };
    const before = acc(), r0 = S.car.rpm; S.car.shiftUp(); let minA = 9; for (let i = 0; i < 3; i++) { const v = S.car.speedMS; S.run(0.025, { throttle: 1 }); minA = Math.min(minA, (S.car.speedMS - v) / 0.025 / 9.81); }
    console.log(`lên số tay: ${before.toFixed(2)} g, trong lúc sang thấp nhất ${minA.toFixed(2)} g, sau ${acc().toFixed(2)} g; ${Math.round(r0)} → ${Math.round(S.car.rpm)} v/p số ${S.car.gear}`);
    S.run(3, { throttle: 1 }); S.car.shiftUp(); S.run(1.5, { throttle: 0.3 });
    const r1 = S.car.rpm; S.car.shiftDown(); S.run(0.08, {});
    console.log(`về số: ${Math.round(r1)} → ${Math.round(S.car.rpm)} v/p (số ${S.car.gear}), nhả ga`);
    S.run(12, { brake: 0.5 });
    console.log(`phanh tới đứng ở số ${S.car.gear}: ${S.kmh.toFixed(1)} km/h, máy ${S.car.engineOn ? 'còn nổ' : 'CHẾT'} ${Math.round(S.car.rpm)} v/p`);
    for (const tcs of [true, false]) {
      S = make(C); setup(S, 'auto'); S.car.tcs = tcs; accelTo(S, 50);
      for (let i = 0; i < 2 / DT; i++) hold(S, 50, 6 * DEG);
      let b = 0; for (let i = 0; i < 2 / DT; i++) { S.step({ throttle: 1, steerAngle: 6 * DEG }); b = Math.max(b, Math.abs(S.beta())); }
      console.log(`đạp lút ga giữa cua 50 km/h (ổn định ${tcs ? 'bật' : 'tắt'}): góc trượt lớn nhất ${b.toFixed(1)}°; trượt bánh sau ${S.car.drivenSlipLong.toFixed(2)}`);
    }
  }
}
