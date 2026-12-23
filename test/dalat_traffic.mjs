// Xe cộ khu chợ Đà Lạt, chạy không cần trình duyệt: node test/dalat_traffic.mjs [giây] [hạt]. V=1 in chi tiết chỗ kẹt / chồng nhau.
import fs from 'node:fs';
import { LaneSim, boxHit } from '../src/lane_sim.js';
import { dalatLaneData } from '../src/dalat_lanes.js';
import { fixUTurn, DALAT_WANT } from '../src/dalat_lanes.js';
const b = fs.readFileSync(new URL('../assets/data/dalat_cho.bin', import.meta.url)), D = JSON.parse(b.subarray(8, 8 + b.readUInt32LE(4)).toString());
const T = +(process.argv[2] || 300), sim = new LaneSim(dalatLaneData(D, { x: 0, y: 0, z: 0 }), +(process.argv[3] || 7)); fixUTurn(sim);
const E = sim.edges.filter(Boolean), cut = E.filter((e) => !e.outs.length); console.log('đoạn', E.length, 'nút', sim.nodes.length, 'đoạn cụt', cut.length, 'đoạn quá ngắn', E.filter((e) => e.t1 - e.t0 < 2).length);
Object.assign(sim.want, DALAT_WANT(2, 1)); sim.populate(0, 60, null, true); const dt = 1 / 30, pairs = new Map(), ket = new Map(), qua = new Map(); let spd = 0, n = 0, jump = 0;
for (let i = 0; i < T / dt; i++) { sim.step(dt); if (i % 15 === 0) sim.populate(0, 60, null); for (const v of sim.cars) { spd += v.v; n++; if (v.px !== undefined && Math.hypot(v.x - v.px, v.z - v.pz) > v.v * dt + 0.35) jump++; v.px = v.x; v.pz = v.z; if (v.stop > 40) ket.set(v.id, [v.k, v.e.id, v.s.toFixed(0) + '/' + v.e.t1.toFixed(0), v.x.toFixed(0), v.z.toFixed(0), v.adm, v.stop.toFixed(0)]); const k = v.e.id; if (v.le !== k) { v.le = k; qua.set(k, (qua.get(k) || 0) + 1); } }
  if (i % 10 === 0) for (let a = 0; a < sim.cars.length; a++) for (let c = a + 1; c < sim.cars.length; c++) { const A = sim.cars[a], B = sim.cars[c]; if (Math.hypot(A.x - B.x, A.z - B.z) < 6 && boxHit({ x: A.x, z: A.z, yaw: A.yaw, hl: A.K.len / 2 - 0.06, hw: A.K.wid / 2 - 0.06 }, B.x, B.z, B.yaw, B.K.len / 2 - 0.06, B.K.wid / 2 - 0.06, 0)) pairs.set(A.id + '-' + B.id, [A.k, B.k, A.x.toFixed(0), A.z.toFixed(0)]); } }
const oto = [...pairs.values()].filter((p) => p[0] !== 'scooter' && p[1] !== 'scooter').length, dung = sim.cars.filter((v) => v.stop > 60).length, km = spd / n * 3.6;
console.log({ xe: sim.cars.length, 'km/h': km.toFixed(1), 'ô tô chồng': oto, 'có xe máy chồng': pairs.size - oto, 'nhảy': jump, 'từng đứng > 40 s': ket.size, 'đang kẹt > 60 s': dung, 'đoạn không ai qua': E.filter((e) => !qua.has(e.id)).length });
if (process.env.V) { console.log([...ket.entries()].slice(0, 14)); console.log([...pairs].slice(0, 14)); }
const bad = cut.length || oto > 2 || jump || dung || km < 9; console.log(bad ? 'HỎNG' : 'đạt'); if (process.env.CI_CHECK && bad) process.exit(1);
