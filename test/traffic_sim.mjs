// Chạy mô phỏng giao thông không cần trình duyệt: đo va chạm, kẹt xe, tốc độ, thời gian tính.
//   node test/traffic_sim.mjs [x z] [giây]
import fs from 'node:fs';
import { LaneSim } from '../src/lane_sim.js';
const data = JSON.parse(fs.readFileSync(new URL('../assets/data/nt_lane_graph.json', import.meta.url)));
const [cx = -50, cz = -40, T = 240] = process.argv.slice(2).map(Number);
const sim = new LaneSim(data, 7);
Object.assign(sim.want, { sedan: 17, hatch: 8, suv: 12, van: 5, truck: 3, bus: 2, scooter: 110 });
sim.populate(cx, cz, null, true);
if (process.env.P) { const [px, pz, yaw] = process.env.P.split(',').map(Number); sim.player = { x: px, z: pz, yaw, v: 0, hl: 2.2, hw: 0.86 }; }
const box = (v, s = 0) => { const hx = Math.sin(v.yaw), hz = Math.cos(v.yaw), l = v.K.len / 2 - s, w = v.K.wid / 2 - s; return [[l, w], [l, -w], [-l, -w], [-l, w]].map(([a, b]) => [v.x + hx * a + hz * b, v.z + hz * a - hx * b]); };
const sat = (A, B) => { for (const P of [A, B]) for (let i = 0; i < 4; i++) { const n = [P[(i + 1) % 4][1] - P[i][1], P[i][0] - P[(i + 1) % 4][0]], pr = (Q) => Q.map((p) => p[0] * n[0] + p[1] * n[1]); const a = pr(A), b = pr(B); if (Math.max(...a) <= Math.min(...b) || Math.max(...b) <= Math.min(...a)) return false; } return true; };
const dt = 1 / 30; let hits = 0, ms = 0, spd = 0, n = 0, jerk = 0, off = 0; const pairs = new Map();
for (let i = 0; i < T / dt; i++) {
  const t0 = performance.now(); sim.step(dt); if (i % 15 === 0) sim.populate(cx, cz, null); ms += performance.now() - t0;
  for (const v of sim.cars) { spd += v.v; n++; if (v.px !== undefined && Math.hypot(v.x - v.px, v.z - v.pz) > v.v * dt + 0.35) { jerk++; if (process.env.J && jerk < 12) console.log('nhảy', v.id, v.k, v.turning, v.e.id, v.s.toFixed(1), v.e.t0.toFixed(1), v.e.t1.toFixed(1), v.lat.toFixed(1), Math.hypot(v.x - v.px, v.z - v.pz).toFixed(2), v.curve && v.curve.L.toFixed(1), v.lat2, v.prevLat); } v.px = v.x; v.pz = v.z; }
  if (i % 10 === 0) for (let a = 0; a < sim.cars.length; a++) for (let b = a + 1; b < sim.cars.length; b++) { const A = sim.cars[a], B = sim.cars[b]; if (Math.hypot(A.x - B.x, A.z - B.z) > 13) continue; if (sat(box(A, 0.06), box(B, 0.06))) { hits++; if (process.env.F && !pairs.has(`${A.id}-${B.id}`) && ![A.k, B.k].includes('scooter')) console.log(i, [A, B].map((q) => `${q.id}${q.k} e${q.e.id}${q.turning ? 'T' : ''} s${q.s.toFixed(1)}/${(q.turning ? q.curve.L : q.e.t1).toFixed(1)} lat${q.lat.toFixed(1)}>${(q.latT ?? 9).toFixed(1)} v${q.v.toFixed(1)} a${q.a.toFixed(1)} pe${q.prevE?.id} cr${(q.creep || 0).toFixed(1)} gh${(q.ghost || 0).toFixed(1)}`)); const k = `${A.id}-${B.id}`; pairs.set(k, { n: (pairs.get(k)?.n || 0) + 1, A: `${A.k}${A.turning ? 'T' : ''}`, B: `${B.k}${B.turning ? 'T' : ''}`, e: A.e === B.e, at: [A, B].map((q) => `${q.e.id}${q.turning ? 'T' + q.prevE.id : ''} s${q.s.toFixed(1)}/${(q.turning ? q.curve.L : q.e.t1).toFixed(0)} t0 ${q.e.t0.toFixed(0)} lat ${q.lat.toFixed(1)} [${q.e.lo},${q.e.hi}] adm${q.adm ? 1 : 0}`), sig: [sim.nodes[A.e.to].sig, A.v.toFixed(1), B.v.toFixed(1), A.stop.toFixed(0), B.stop.toFixed(0)] }); } }
}
if (sim.player) { const p = sim.player; console.log('quanh người chơi:', sim.cars.map((v) => [Math.hypot(v.x - p.x, v.z - p.z), v]).sort((a, b) => a[0] - b[0]).slice(0, 6).map(([d, v]) => `${v.k} ${d.toFixed(1)}m v${v.v.toFixed(1)} đứng ${v.stop.toFixed(0)}s lat ${v.lat.toFixed(1)}`)); }
const cnt = {}; for (const v of sim.cars) cnt[v.k] = (cnt[v.k] || 0) + 1;
console.log({ xe: sim.cars.length, cnt, 'cặp chạm nhau': pairs.size, 'khung chạm': hits, 'tốc độ tb km/h': (spd / n * 3.6).toFixed(1), 'đứng > 60 s': sim.cars.filter((v) => v.stop > 60).length, 'nhảy vị trí': jerk, 'ms/bước': (ms / (T / dt)).toFixed(3), ...sim.stats });
const by = {}; for (const p of pairs.values()) { const k = [p.A, p.B].sort().join('+') + (p.e ? ' cùng đoạn' : ''); by[k] = (by[k] || 0) + p.n; }
console.log(Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 14));
// CI=1: hỏng (mã 1) khi ô tô chồng nhau, xe nhảy vị trí, kẹt quá 60 s hoặc không còn xe chạy
if (process.env.CI_CHECK) {
  const cars = [...pairs.values()].filter((p) => !p.A.startsWith('scooter') && !p.B.startsWith('scooter')).length;
  const bad = cars || jerk || sim.cars.some((v) => v.stop > 60) || sim.cars.length < 100 || pairs.size > 40 || !(spd / n * 3.6 > 10);
  console.log(bad ? 'HỎNG' : 'đạt', `cặp ô tô chồng nhau: ${cars}, cặp chạm có xe máy: ${pairs.size - cars}`);
  if (bad) process.exit(1);
}
if (process.env.V) for (const v of sim.cars.filter((q) => q.stop > 40).slice(0, 12)) console.log(v.id, v.k, v.turning, v.e.id, v.s.toFixed(1), v.e.t1.toFixed(1), 'adm', v.adm, 'nd', v.e.to, sim.nodes[v.e.to].inside.length, v.stop.toFixed(0), v.x.toFixed(0), v.z.toFixed(0));
if (process.env.V) for (const [k, p] of [...pairs].sort((a, b) => b[1].n - a[1].n).slice(0, 22)) console.log(k, JSON.stringify(p));
