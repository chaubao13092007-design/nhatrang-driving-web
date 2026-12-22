// Xe trên đèo Khánh Lê và đường Hòn Bà, chạy không cần trình duyệt: chồng xe, lấn khỏi mặt nhựa, sai cao độ, tốc độ, thời gian tính.
//   node test/mountain_traffic.mjs [giây]
// Bốn kịch bản mỗi đường: đứng ngoài quan sát (người chơi ở lề xa), lái lẫn trong dòng xe, đứng ở cuối đường, đỗ chắn giữa làn.
import fs from 'node:fs';
import { MountainField } from '../src/mountain_field.js';
import { RuralSim } from '../src/lane_rural.js';

const T = +(process.argv[2] || 600), dt = 1 / 30;
const box = (v, m = 0) => { const hx = Math.sin(v.yaw), hz = Math.cos(v.yaw), l = v.K.len / 2 - m, w = v.K.wid / 2 - m; return [[l, w], [l, -w], [-l, -w], [-l, w]].map(([a, b]) => [v.x + hx * a + hz * b, v.z + hz * a - hx * b]); };
const sat = (A, B) => { for (const P of [A, B]) for (let i = 0; i < 4; i++) { const n = [P[(i + 1) % 4][1] - P[i][1], P[i][0] - P[(i + 1) % 4][0]], pr = (Q) => Q.map((p) => p[0] * n[0] + p[1] * n[1]); const a = pr(A), b = pr(B); if (Math.max(...a) <= Math.min(...b) || Math.max(...b) <= Math.min(...a)) return false; } return true; };
let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log('  HỎNG:', msg); } };

for (const [id, off] of [['khanhle', { x: -12000, z: 12000 }], ['honba', { x: -12400, z: -13500 }]]) {
  const A = new URL(`../assets/data/mt_${id}`, import.meta.url), meta = JSON.parse(fs.readFileSync(A.pathname + '.json')), bin = fs.readFileSync(A.pathname + '.bin');
  const field = new MountainField(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)), S = field.S;
  for (const mode of ['quan sát', 'lái lẫn', 'cuối đường', 'đỗ giữa làn']) {
    const sim = new RuralSim({ id, f: field, off }, 11);
    const drive = mode === 'lái lẫn', pkmh = id === 'honba' ? 28 : 40;
    const park = mode === 'đỗ giữa làn';
    let s = mode === 'cuối đường' ? S.len - 120 : drive ? 1500 : 3000, dir = 1;
    const player = { x: 0, z: 0, yaw: 0, v: 0, hl: 2.21, hw: 0.87 };
    const move = (v) => {
      s += v * dir * dt; if (s > S.len - 60) dir = -1; if (s < 60) dir = 1;
      const i = Math.min(S.n - 2, Math.floor(s / S.ds)), u = s / S.ds - i, L = (a) => a[i] + (a[i + 1] - a[i]) * u;
      const lat = mode === 'quan sát' ? 25 : mode === 'cuối đường' ? 8 : field.halfW * 0.48 * dir;
      player.x = L(S.x) - S.tz[i] * lat + off.x; player.z = L(S.z) + S.tx[i] * lat + off.z; player.yaw = Math.atan2(S.tx[i] * dir, S.tz[i] * dir); player.v = v;
      return { i, lat };
    };
    move(0); sim.player = player; sim.populate(player.x, player.z, null, true);
    const spd = {}, up = [], down = [], pairs = new Set(), hitP = new Set(); let ms = 0, worst = 0, steps = 0, maxEdge = -9, maxDy = 0, maxLatA = 0, cnt = 0, cntN = 0, jump = 0, pop = 0, uturn = 0, met = 0, squeeze = 0, pstop = 0;
    for (let k = 0; k < T / dt; k++) {
      // người chơi giảm tốc khi có xe cùng chiều chắn trước mặt (không lái xuyên qua xe)
      let pv = mode === 'cuối đường' || park ? 0 : pkmh / 3.6;
      if (drive) for (const v of sim.cars) { const rs = sim._rs(v), rel = (rs - s) * dir; if (rel > 0 && rel < 14 && v.e.dir === dir) pv = Math.min(pv, rel < 8 ? 0 : v.v); }
      move(pv); if (drive && pv < 0.5) pstop++;
      const before = new Set(sim.cars);
      const t0 = performance.now(); sim.step(dt); if (k % 12 === 0) sim.populate(player.x, player.z, (x, z, d) => d < 250); const el = performance.now() - t0; ms += el; steps++; if (k > 300) worst = Math.max(worst, el);
      for (const v of sim.cars) if (!before.has(v) && Math.hypot(v.x - player.x, v.z - player.z) < 100) pop++;
      for (const v of sim.cars) {
        (spd[v.k] ||= []).push(v.v);
        if (v.k === 'truck' && !v.turning) { if (v.grade > 0.05 && v.v > 2) up.push(v.v); else if (v.grade < -0.05 && v.v > 2) down.push(v.v); }
        if (v.px !== undefined && Math.hypot(v.x - v.px, v.z - v.pz) > v.v * dt + 0.6) jump++;
        v.px = v.x; v.pz = v.z;
        if (v.turning) { if (!v.wasTurning) uturn++; v.wasTurning = true; continue; }
        v.wasTurning = false;
        const rs = sim._rs(v); if (rs < 30 || rs > S.len - 30) continue;
        const q = field.near(v.x - off.x, v.z - off.z);
        if (Math.abs(rs - q.s * sim.edges[0].L / S.len) > 40) continue; // khúc cua tay áo: điểm gần nhất nhảy sang nhánh kia
        maxEdge = Math.max(maxEdge, Math.abs(v.lat) + v.K.wid / 2 - field.halfW);
        maxDy = Math.max(maxDy, Math.abs(v.y - field.roadY(q)));
        if (k % 15 === 0) { const i = q.i; maxLatA = Math.max(maxLatA, v.v * v.v * Math.abs(S.k[i])); }
        if (drive && v.meet) { met++; if (Math.abs(v.lat) > Math.abs(sim.carLat(v.e, 0, v.K.wid)) + 0.15) squeeze++; }
      }
      if (k % 6 === 0) {
        for (let a = 0; a < sim.cars.length; a++) {
          const P = sim.cars[a];
          for (let b = a + 1; b < sim.cars.length; b++) { const Q = sim.cars[b]; if (Math.hypot(P.x - Q.x, P.z - Q.z) < 13 && Math.abs(P.y - Q.y) < 3 && sat(box(P, 0.05), box(Q, 0.05))) pairs.add(`${P.id}-${Q.id} ${P.k}${P.turning ? 'T' : ''}+${Q.k}${Q.turning ? 'T' : ''}`); }
          if ((drive || park) && Math.hypot(P.x - player.x, P.z - player.z) < 10 && sat(box(P, 0.1), box({ ...player, K: { len: 4.42, wid: 1.74 } }))) hitP.add(`${P.id} ${P.k} v${P.v.toFixed(1)}`);
        }
        let c = 0; for (const v of sim.cars) if (Math.abs(sim._rs(v) - s) < 700) c++; cnt += c; cntN++;
      }
    }
    const mean = (a) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length * 3.6).toFixed(1) : '—');
    console.log(`\n${id} · ${mode}: ${(cnt / cntN).toFixed(1)} xe trong ±700 m (một xe mỗi ${(1400 / (cnt / cntN / 2)).toFixed(0)} m mỗi chiều), sinh ${sim.stats.spawned} thu ${sim.stats.removed}`);
    console.log('  tốc độ tb km/h:', Object.entries(spd).map(([k, a]) => `${k} ${mean(a)}`).join(', '), `| xe tải leo dốc ${mean(up)}, đổ dốc ${mean(down)}`);
    console.log(`  chồng xe ${pairs.size}, mép xe vượt mép nhựa ${maxEdge.toFixed(2)} m, lệch cao độ ${maxDy.toFixed(2)} m, gia tốc ngang lớn nhất ${maxLatA.toFixed(1)} m/s², nhảy vị trí ${jump}, mọc sát người chơi ${pop}, quay đầu ${uturn}`);
    if (park) console.log(`  đụng xe người chơi đang đỗ ${hitP.size}`);
    if (drive) console.log(`  đụng người chơi ${hitP.size}, mẫu gặp xe ngược chiều ${met} (đã nép ${squeeze}), người chơi phải dừng ${(pstop * dt).toFixed(0)} s`);
    console.log(`  ${(ms / steps).toFixed(3)} ms/bước (lớn nhất ${worst.toFixed(1)})`);
    if (pairs.size) console.log('  ', [...pairs].slice(0, 6));
    if (hitP.size) console.log('  ', [...hitP].slice(0, 6));
    check(pairs.size === 0, 'xe chồng nhau'); check(maxEdge <= 0, 'lấn khỏi mặt nhựa'); check(maxDy < 0.2, 'sai cao độ'); check(ms / steps < 0.3, 'bước tính chậm'); check(jump === 0, 'xe nhảy vị trí'); check(pop === 0, 'xe mọc sát người chơi'); check(hitP.size === 0, 'đụng người chơi');
  }
}
console.log(fail ? `\n${fail} mục HỎNG` : '\nĐạt cả.');
process.exit(fail ? 1 : 0);
