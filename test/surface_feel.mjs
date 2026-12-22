// Thử mặt đường mới không cần trình duyệt: khe co giãn cầu, lề đá dăm (120 Hz, mặt phẳng), nền dưới từng bánh trên đèo.
//   node test/surface_feel.mjs
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

register('./vehicle_hooks.mjs', import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
const RAPIER = (await import('@dimforge/rapier3d-compat')).default;
const THREE = await import('three');
await RAPIER.init();
const { ViosVehicle, VIOS_CONFIG } = await imp('src/physics.js');
const { RoadSurface } = await imp('src/surface_physics.js');
const DT = 1 / 120;
let fail = 0;
const ok = (c, msg) => { console.log(`${c ? 'đạt ' : 'HỎNG'} ${msg}`); if (!c) fail++; };

// xe chạy về -z; lề đất phủ phần x > edge
function run({ kmh, loose = null, joints = null, sec = 8 }) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = DT;
  world.createCollider(RAPIER.ColliderDesc.cuboid(3000, 0.5, 3000).setTranslation(0, -0.5, 0));
  world.step();
  const car = new ViosVehicle(RAPIER, world, new THREE.Scene(), VIOS_CONFIG);
  car.teleport(0, 1.0, 0, 0);
  const road = car.road = new RoadSurface({ inCity: () => false });
  const step = (c) => { car.step(DT, { throttle: 0, brake: 0, clutch: 0, steerAngle: 0, horn: false, ...c }); world.step(); };
  for (let i = 0; i < 240; i++) step({ brake: 1 });
  car.parkingBrake = false; car.transmission = 'Auto'; car.selector = 'D'; car.gear = 1;
  const hold = () => step({ throttle: Math.min(1, Math.max(0, 0.15 + (kmh - car.speedMS * 3.6) * 0.2)) });
  for (let i = 0; i < 25 / DT && car.speedMS * 3.6 < kmh - 1; i++) hold();
  for (let i = 0; i < 2 / DT; i++) hold();
  road.loose = loose; road.joints = joints ? joints(car.body.translation().z) : null;
  const x0 = car.body.translation().x, r = { vy: 0, up: 1, yaw: 0, comp: 0, air: 0, cg: 0, rms: 0, n: 0, drift: 0, finite: true };
  for (let i = 0; i < sec / DT; i++) {
    hold();
    const p = car.body.translation(), v = car.body.linvel(), q = car.body.rotation();
    r.finite &&= Number.isFinite(p.y + v.y + v.x);
    r.vy = Math.max(r.vy, Math.abs(v.y)); r.rms += v.y * v.y; r.n++;
    r.up = Math.min(r.up, 1 - 2 * (q.x * q.x + q.z * q.z));
    r.yaw = Math.max(r.yaw, Math.abs(car.body.angvel().y));
    r.drift = Math.max(r.drift, Math.abs(p.x - x0));
    for (const w of car.wheels) { r.comp = Math.max(r.comp, w.comp); if (!w.grounded) r.air++; r.cg = Math.max(r.cg, Math.abs(w.cgRate || 0)); }
  }
  r.rms = Math.sqrt(r.rms / r.n); r.air /= r.n * 4; r.car = car;
  return r;
}
const show = (name, r) => console.log(`     ${name}: vy tối đa ${r.vy.toFixed(3)} m/s, vy hiệu dụng ${r.rms.toFixed(4)}, nén phuộc tối đa ${r.comp.toFixed(3)} m, bánh hở ${(r.air * 100).toFixed(2)} %, xoay tối đa ${r.yaw.toFixed(3)} rad/s, lệch ngang ${r.drift.toFixed(2)} m, cos nghiêng ${r.up.toFixed(4)}`);

const patch = (edge) => ({ looseBlend: 1, groundKind(x) { const e = x - edge; if (e <= 0) return 0; this.looseBlend = Math.min(1, e / 0.25); return 1; } });
{
  const h = new RoadSurface({ inCity: () => false });
  h.loose = patch(-1e6);
  let lo = 0, hi = 0;
  for (let i = 0; i < 200000; i++) { const v = h.height(i * 0.0137, i * 0.0071, 0); lo = Math.min(lo, v); hi = Math.max(hi, v); }
  ok(hi > 0.025 && hi <= 0.045 && lo < -0.025 && lo >= -0.045, `lề đá dăm gồ ghề ${(lo * 1000).toFixed(1)} … +${(hi * 1000).toFixed(1)} mm`);
}
for (const kmh of [30, 60, 90]) {
  const dry = run({ kmh }), half = run({ kmh, loose: patch(0.1) }), all = run({ kmh, loose: patch(-1e6) });
  show(`${kmh} km/h nhựa`, dry); show(`${kmh} km/h bánh phải trên lề`, half); show(`${kmh} km/h cả xe trên đá dăm`, all);
  for (const r of [half, all]) ok(r.finite && r.vy < 1.2 && r.up > 0.99 && r.air < 0.2 && r.yaw < 0.25 && r.comp < 0.25, `${kmh} km/h ổn định, không văng`);
  ok(half.rms > dry.rms * 2 && all.rms > dry.rms * 2, `${kmh} km/h lề rung rõ hơn nhựa`);
  const k = half.car.wheels.map((w) => w.loose);
  ok(k[0] !== k[1] && k[2] !== k[3], `${kmh} km/h xét riêng từng bánh: ${k.join()}`);
  const bump = run({ kmh, sec: 1.5, joints: (z) => [{ x: 0, z: z - 10, ux: 0, uz: -1, a: -30, b: 30 }] }), flat = run({ kmh, sec: 1.5 });
  show(`${kmh} km/h qua khe co giãn`, bump);
  ok(bump.finite && bump.cg > flat.cg * 2 && bump.vy < 0.5 && bump.air === 0, `${kmh} km/h khe dằn bánh: mặt đường dâng ${flat.cg.toFixed(2)} → ${bump.cg.toFixed(2)} m/s, thân xe vy ${flat.vy.toFixed(3)} → ${bump.vy.toFixed(3)} m/s`);
}

// phanh gấp khi hai bánh phải trên lề: xe không được quay ngang
for (const kmh of [60, 90]) {
  const r = run({ kmh, loose: patch(0.1), sec: 1 }), car = r.car, world0 = car.world;
  let yaw = 0;
  for (let i = 0; i < 6 / DT && car.speedMS > 0.3; i++) { car.step(DT, { throttle: 0, brake: 1, clutch: 0, steerAngle: 0, horn: false }); world0.step(); yaw = Math.max(yaw, Math.abs(car.body.angvel().y)); }
  ok(yaw < 0.35 && car.speedMS <= 0.3, `${kmh} km/h phanh gấp nửa xe trên lề: dừng được, xoay tối đa ${yaw.toFixed(3)} rad/s`);
}

// nền dưới bánh trên hai đường núi thật
const { MountainField, SHOULDER } = await imp('src/mountain_field.js');
const src = fs.readFileSync(path.join(ROOT, 'src/mountain.js'), 'utf8');
const body = src.slice(src.indexOf('  groundKind(x, z) {'), src.indexOf('  offRoad(x, z)'));
const groundKind = new Function('SHOULDER', 'DITCH', `return ({ ${body} }).groundKind`)(SHOULDER, 0.95);
for (const id of ['khanhle', 'honba']) {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, `assets/data/mt_${id}.json`))), bin = fs.readFileSync(path.join(ROOT, `assets/data/mt_${id}.bin`));
  const f = new MountainField(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)), M = { f, off: { x: 0, z: 0 } }, S = f.S;
  let mid = 0, edge = 0, n = 0;
  for (let i = 50; i < S.n - 50; i += 37) for (const sg of [-1, 1]) {
    const at = (lat) => groundKind.call(M, S.x[i] - S.tz[i] * lat * sg, S.z[i] + S.tx[i] * lat * sg);
    n++; if (at(S.w[i] * 0.6) === 0) mid++; if ([1, 2].includes(at(S.w[i] + 0.4))) edge++;
  }
  ok(mid / n > 0.99 && edge / n > 0.9, `${id}: trong làn là nhựa ${(100 * mid / n).toFixed(1)} %, cách mép 0,4 m là lề ${(100 * edge / n).toFixed(1)} %`);
}

// khe co giãn từ dữ liệu cầu thật
const { findJoints } = await imp('src/features/expansion_joints.js').catch(() => ({}));
if (findJoints) {
  const { roadArea } = await imp('src/core/road_area.js');
  const city = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/nt_city.json')));
  const J = findJoints(city.bridges, roadArea(JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/nt_lane_graph.json')))));
  for (const j of J) console.log(`     khe ${j.name} (${j.x.toFixed(0)}, ${j.z.toFixed(0)}) rộng ${(j.b - j.a).toFixed(1)} m`);
  ok(city.bridges.every((b) => J.filter((j) => j.name === b.name).length >= 2), `${J.length} khe, cầu nào cũng có ít nhất 2`);
} else console.log('     (không nạp được expansion_joints.js trong node)');
process.exit(fail ? 1 : 0);
