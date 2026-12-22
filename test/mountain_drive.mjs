// Lái hết một tuyến đèo bằng vật lý thật (không cần trình duyệt): tìm chỗ xe va, xóc, trượt khỏi đường hoặc cua không lọt.
//   node test/mountain_drive.mjs honba|khanhle [km/h] [down]
import fs from 'node:fs';
import { register } from 'node:module';
register('./vehicle_hooks.mjs', import.meta.url);
const el = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'data' ? new Uint8ClampedArray(4) : el()), apply: () => el(), set: () => true });
globalThis.document = { createElement: el, getElementById: () => null, createElementNS: el }; globalThis.window = globalThis; globalThis.self = globalThis;
const RAPIER = (await import('@dimforge/rapier3d-compat')).default, THREE = await import('three'); await RAPIER.init();
const { ViosVehicle, VIOS_CONFIG } = await import('../src/physics.js'), { MountainField } = await import('../src/mountain_field.js'), { Mountain } = await import('../src/mountain.js');
const [id = 'honba', kmh = '34', down] = process.argv.slice(2), A = new URL(`../assets/data/mt_${id}`, import.meta.url);
const meta = JSON.parse(fs.readFileSync(A.pathname + '.json')), bin = fs.readFileSync(A.pathname + '.bin');
const field = new MountainField(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }), DT = 1 / 120; world.timestep = DT;
const M = new Mountain({ id, field, parent: new THREE.Group(), RAPIER, world, offset: { x: id === 'honba' ? -12400 : -12000, z: id === 'honba' ? -13500 : 12000 }, asphaltMat: null });
const car = new ViosVehicle(RAPIER, world, new THREE.Scene(), VIOS_CONFIG), S = field.S, dir = down ? -1 : 1, L = S.len;
let s = dir > 0 ? 20 : L - 40; const a = M.at(s, field.halfW * 0.45 * dir, dir); M.streamPhysics(a, 99); car.teleport(a.x, a.y + 0.6, a.z, a.yaw); car.parkingBrake = false; car.gear = 0;
const bad = [], V = +kmh / 3.6; let lastV = null, t = 0, maxLat = 0, stuck = 0, step = 0, worst = 0;
const note = (k, x) => { const q = bad.find((b) => b[0] === k && Math.abs(b[1] - s) < 40); if (!q) bad.push([k, Math.round(s), +x.toFixed(1)]); else q[2] = Math.max(q[2], +x.toFixed(1)); };
while (dir > 0 ? s < L - 12 : s > 12) {
  const p = { ...car.body.translation() }, r = car.body.rotation(), v = car.body.linvel(), q = { ...field.near(p.x - M.off.x, p.z - M.off.z) };
  s = q.s; const lat = q.lat, sp = Math.hypot(v.x, v.y, v.z), k = Math.abs(S.k[Math.min(S.n - 1, Math.max(0, q.i + 3 * dir))]), want = Math.min(V, Math.sqrt(3.2 / Math.max(k, 1e-3)));
  const look = 4.5 + sp * 0.35, g = M.at(s + look * dir, field.halfW * 0.42 * dir, dir), fx = -2 * (r.x * r.z + r.w * r.y), fz = -(1 - 2 * (r.x * r.x + r.y * r.y)), tx = g.x - p.x, tz = g.z - p.z, d = Math.hypot(tx, tz) || 1;
  const sin = (fz * tx - fx * tz) / d, st = Math.max(-36, Math.min(36, Math.atan(2 * 2.55 * sin / d) * 180 / Math.PI * 1.05));
  if (sp < want) { const m = car.body.mass(), fy = 2 * (r.w * r.x - r.y * r.z); car.body.applyImpulse({ x: fx * m * 3.6 * DT, y: fy * m * 3.6 * DT, z: fz * m * 3.6 * DT }, true); }
  car.step(DT, { throttle: 0, brake: sp > want + 0.4 ? Math.min(0.5, (sp - want) * 0.25) : 0, clutch: 1, steerAngle: st, horn: false, ignitionHeld: false }, { wetness: 0, surface: 'asphalt' }); world.step(); t += DT; step++;
  if (step % 12 === 0) M.streamPhysics(p, 2);
  if (process.env.D && s > +process.env.D && step % 30 === 0) console.log(s.toFixed(1), 'y', p.y.toFixed(2), 'đường', q.y.toFixed(2), 'lat', lat.toFixed(2), 'v', sp.toFixed(1), 'khúc', M.pieces.filter((x) => x.body).map((x) => x.i0 / 60).join());
  if (t > 3) {
    if (lastV) { const az = Math.abs(v.y - lastV.y) / DT, ah = Math.hypot(v.x - lastV.x, v.z - lastV.z) / DT; if (ah > 30) note('va', ah); if (az > 25) note('xóc', az); }
    if (Math.abs(lat) > q.w + 0.6) note('lệch đường', Math.abs(lat)); maxLat = Math.max(maxLat, Math.abs(lat)); if (sp < 0.5) { if (++stuck > 600) { note('kẹt', lat); break; } } else stuck = 0; if (p.y < q.y - 3) { note('rơi', q.y - p.y); break; }
    worst = Math.max(worst, Math.abs(st));
  }
  lastV = { x: v.x, y: v.y, z: v.z };
}
console.log(`${meta.name} ${down ? 'xuống' : 'lên'}: tới ${(s / 1000).toFixed(2)}/${(L / 1000).toFixed(2)} km, ${(t / 60).toFixed(1)} phút, TB ${(Math.abs(s - (dir > 0 ? 20 : L)) / t * 3.6).toFixed(0)} km/h, lệch tim lớn nhất ${maxLat.toFixed(1)} m, góc lái lớn nhất ${worst.toFixed(0)}°`);
console.log(bad.length ? bad.map((b) => b.join(' ')).join(' | ') : 'không va, không xóc');
