// Kiểm tra tua lại: chụp trạng thái giữa vòng lái, lái tiếp 3 s, nạp lại, lái lại đúng như cũ -> phải trùng.
//   node test/replay_state.mjs
import { register } from 'node:module';

register('./vehicle_hooks.mjs', import.meta.url);
const RAPIER = (await import('@dimforge/rapier3d-compat')).default;
const THREE = await import('three');
await RAPIER.init();
const { ViosVehicle } = await import('../src/physics.js');
const { VEHICLES } = await import('../src/vehicles_db.js');
const { captureState, applyState, forgetContacts, Tape, STRIDE } = await import('../src/features/replay.js');

const DT = 1 / 120, DEG = Math.PI / 180;
let failed = 0;
const check = (ok, text) => { if (!ok) failed++; console.log(`${ok ? 'đạt ' : 'HỎNG'} ${text}`); };

// người lái theo kịch bản, t tính từ lúc bắt đầu
const script = (t) => ({
  throttle: t < 9 || (t > 10.5 && t < 11.5) ? 0.8 : 0,
  brake: t > 9.2 && t < 10.2 ? 1 : 0,
  clutch: 0, horn: false,
  steerAngle: (t > 3 ? 5 * Math.sin((t - 3) * 1.7) : 0) * DEG,
});

for (const [id, spec] of Object.entries(VEHICLES)) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = DT;
  world.createCollider(RAPIER.ColliderDesc.cuboid(3000, 0.5, 3000).setTranslation(0, -0.5, 0));
  world.step();
  const car = new ViosVehicle(RAPIER, world, new THREE.Scene(), spec.config);
  car.teleport(0, 1, 0, 0);
  const tape = new Tape();
  let n = 0;
  const step = (c) => {
    if (car.transmission === 'Manual' && car.gear >= 1 && car.gear < car.C.gears.length && car.rpm > car.C.redlineRPM - 500 && n % 90 === 0) car.shiftUp();
    n++;
    car.step(DT, c); world.step(); tape.record(car);
  };
  for (let i = 0; i < 240; i++) step({ throttle: 0, brake: 1, clutch: 0, steerAngle: 0 });
  car.parkingBrake = false;
  if (!car.C.dct) { car.autoClutch = true; car.gear = 1; }

  for (const at of [6, 8.9, 9.6]) { // đang tăng tốc đánh lái, sát lúc đạp phanh, đang phanh có ABS
    let t = 0;
    if (at !== 6) { car.teleport(0, 1, 0, 0); if (!car.C.dct) car.gear = 1; car.parkingBrake = false; }
    for (; t < at; t += DT) step(script(t));
    const snap = new Float64Array(STRIDE), n0 = n, t0 = t;
    captureState(car, snap, 0);
    const v0 = car.body.linvel();
    const run = () => {
      const out = [];
      for (let i = 0; i < 360; i++) {
        step(script(t0 + i * DT));
        const p = car.body.translation(), v = car.body.linvel();
        out.push([p.x, p.y, p.z, v.x, v.y, v.z, car.rpm, car.gear]);
      }
      return out;
    };
    const a = run();
    applyState(car, snap, 0);
    forgetContacts(car);
    n = n0;
    const v1 = car.body.linvel();
    const b = run();
    let dp = 0, dv = 0, jump = 0, prev = [v0.x, v0.y, v0.z];
    a.forEach((r, i) => {
      dp = Math.max(dp, Math.hypot(r[0] - b[i][0], r[1] - b[i][1], r[2] - b[i][2]));
      dv = Math.max(dv, Math.hypot(r[3] - b[i][3], r[4] - b[i][4], r[5] - b[i][5]));
      jump = Math.max(jump, Math.hypot(b[i][3] - prev[0], b[i][4] - prev[1], b[i][5] - prev[2]));
      prev = [b[i][3], b[i][4], b[i][5]];
    });
    const dv0 = Math.hypot(v1.x - v0.x, v1.y - v0.y, v1.z - v0.z);
    check(dp < 0.05 && dv < 0.2 && dv0 < 1e-3 && jump < 0.5,
      `${id} t=${at}s (${(Math.hypot(v0.x, v0.z) * 3.6).toFixed(0)} km/h): lệch vị trí ${(dp * 100).toFixed(3)} cm, lệch vận tốc ${dv.toFixed(4)} m/s, nhảy vận tốc lúc nạp ${dv0.toExponential(1)}, đổi lớn nhất mỗi bước ${jump.toFixed(3)} m/s`);
  }

  // băng: đủ 60 s, nội suy giữa hai mẫu rồi lái tiếp không giật; dịch chuyển xa thì xoá
  car.teleport(0, 1, 0, 0);
  for (let i = 0; i < 120 * 70; i++) step({ throttle: 0.25, brake: 0, clutch: 0, steerAngle: 8 * DEG });
  check(tape.count === 1801, `${id} băng giữ ${tape.count} mẫu (60 s)`);
  tape.apply(car, 1500.5); tape.truncate(1500.5); forgetContacts(car);
  let prev = car.body.linvel(), jump = 0;
  for (let i = 0; i < 120; i++) {
    step({ throttle: 0.25, brake: 0, clutch: 0, steerAngle: 8 * DEG });
    const v = car.body.linvel();
    jump = Math.max(jump, Math.hypot(v.x - prev.x, v.y - prev.y, v.z - prev.z));
    prev = v;
  }
  check(jump < 0.3 && tape.count === 1501 + 30, `${id} nạp giữa hai mẫu: đổi vận tốc lớn nhất mỗi bước ${jump.toFixed(3)} m/s, băng còn ${tape.count}`);
  car.teleport(500, 1, 500, 0);
  for (let i = 0; i < 4; i++) step({ throttle: 0, brake: 1, clutch: 0, steerAngle: 0 });
  check(tape.count === 1, `${id} dịch chuyển xa thì xoá băng (${tape.count} mẫu)`);

  // chi phí ghi
  const N = 120000, t1 = performance.now();
  for (let i = 0; i < N; i++) tape.record(car);
  const ms = (performance.now() - t1) / N;
  check(ms < 0.05, `${id} ghi: ${(ms * 1000).toFixed(2)} µs mỗi bước vật lý`);
}
process.exit(failed ? 1 : 0);
