// Đồ thị làn khu chợ Đà Lạt cho LaneSim, dựng trong bộ nhớ từ tim đường (assets/data/dalat_cho.bin). Chỉ có tính toán, chạy được trong
// Node (test/dalat_traffic.mjs). Hai vòng xoay (chợ, bờ hồ) là vòng một chiều ngược kim đồng hồ; các phố bị rào ở cuối thì xe AI không vào.
const R_CHO = 22.2, R_HO = 14.2;
// nửa bề rộng phần xe chạy (đã chừa chỗ xe đỗ, người đi chợ), tốc độ km/h, cấp đường (cao hơn được ưu tiên)
const DUONG = {
  ntmk_nam: [2.5, 18, 2], ntmk_tay: [2.5, 18, 2], ntmk_dong: [2.5, 18, 2], ledaihanh: [3.7, 36, 3], phanboichau: [3.3, 34, 3], honggam: [3.0, 32, 3],
  khb_tay: [3.4, 28, 2], khb_ngang: [2.9, 24, 2], tranquoctoan: [4.8, 42, 3],
};

export function dalatLaneData(D, off, hAt = null) {
  const nodes = [], segs = [], turns = [], arms = []; // arms[node] = [{ seg, dir (chiều ĐI RA khỏi nút), hx, hz, hw, ring }]
  const nut = (x, z, r = 9) => { nodes.push([x + off.x, z + off.z, 0, r, 0]); arms.push([]); return nodes.length - 1; };
  const vong = [{ c: [0, 0], R: R_CHO, hw: 3.0, spd: 20, rk: 3, n: [] }, { c: D.hoTam, R: R_HO, hw: 3.6, spd: 28, rk: 4, n: [] }];
  const tuyen = {}; for (const k of Object.keys(DUONG)) tuyen[k] = D.tim[k].map((p) => p.slice());

  // cắt phần nằm trong vòng xoay: đầu tuyến đặt đúng trên tim vòng
  const cuts = {}; for (const k of Object.keys(DUONG)) cuts[k] = [];
  for (const k of Object.keys(tuyen)) for (const V of vong) for (const dau of [true, false]) {
    const q = dau ? tuyen[k] : tuyen[k].slice().reverse(), d = (p) => Math.hypot(p[0] - V.c[0], p[1] - V.c[1]); if (d(q[0]) > V.R + 9) continue;
    let i = 0; while (i < q.length - 2 && d(q[i]) < V.R + 3) i++;
    const a = Math.atan2(q[i][1] - V.c[1], q[i][0] - V.c[0]), p = [V.c[0] + Math.cos(a) * V.R, V.c[1] + Math.sin(a) * V.R, q[i][2]], id = nut(p[0], p[1], 7), r = [p, ...q.slice(i)];
    V.n.push({ a, id, y: p[2] }); tuyen[k] = dau ? r : r.reverse(); cuts[k].push([dau ? 0 : 1e9, id]);
  }
  // chỗ gặp nhau: [toạ độ, các tuyến đi qua]
  const gap = [[[-73.75, -125], ['ledaihanh', 'phanboichau', 'khb_tay']], [[-131.9, -50.6], ['khb_tay', 'khb_ngang']], [[-101, -41], ['ledaihanh', 'khb_ngang']], [[-97, 5.6], ['ledaihanh', 'khb_tay']], [[206.9, -96.9], ['phanboichau', 'honggam']], [[101.5, 246], ['honggam', 'tranquoctoan']], [[82.5, -151.2], ['ntmk_tay', 'ntmk_dong']]];
  for (const [[x, z], ks] of gap) {
    const id = nut(x, z), at = []; for (const k of ks) { const q = tuyen[k]; let b = 0, bd = 1e9; q.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - z); if (d < bd) { bd = d; b = i; } }); if (b < 5) b = 0; if (b > q.length - 6) b = q.length - 1; at.push(q[b]); cuts[k].push([b, id]); }
    nodes[id][0] = at.reduce((s, p) => s + p[0], 0) / at.length + off.x; nodes[id][1] = at.reduce((s, p) => s + p[1], 0) / at.length + off.z;
  }
  { const q = tuyen.tranquoctoan; q.length -= 9; cuts.tranquoctoan.push([1e9, nut(q[q.length - 1][0], q[q.length - 1][1], 4)]); } // đầu đông: quay đầu trước chỗ nối sang đèo
  const quay = nodes.length - 1;

  const them = (a, b, ow, hw, spd, rk, pts, thuc, ring = null) => {
    const flat = []; for (const p of pts) flat.push(p[0] + off.x, p[1] + off.z, (hAt ? hAt(p[0], p[1]) : p[2]) + off.y);
    const i = segs.length, n = pts.length, h = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; }, k = Math.min(3, n - 1);
    segs.push([a, b, ow, hw, spd, rk, 0, 0, 0, flat]); const A = h(pts[0], pts[k]), B = h(pts[n - 1], pts[n - 1 - k]);
    arms[a].push({ seg: i, dir: 1, h: A, hw: thuc, ring }); arms[b].push({ seg: i, dir: -1, h: B, hw: thuc, ring });
  };
  for (const [k, [hw, spd, rk]] of Object.entries(DUONG)) {
    const q = tuyen[k], c = cuts[k].map(([i, id]) => [Math.min(i, q.length - 1), id]).sort((a, b) => a[0] - b[0]);
    for (let j = 0; j + 1 < c.length; j++) if (c[j + 1][0] - c[j][0] > 3) them(c[j][1], c[j + 1][1], 0, hw, spd, rk, q.slice(c[j][0], c[j + 1][0] + 1), D.hw[k][0]);
  }
  for (const V of vong) { V.n.sort((p, q) => q.a - p.a); V.n.forEach((p, i) => { const q = V.n[(i + 1) % V.n.length]; let da = p.a - q.a; if (da <= 0) da += 2 * Math.PI; const n = Math.max(3, Math.ceil(da * V.R / 2)), pts = []; for (let j = 0; j <= n; j++) { const a = p.a - da * j / n; pts.push([V.c[0] + Math.cos(a) * V.R, V.c[1] + Math.sin(a) * V.R, p.y + (q.y - p.y) * j / n]); } them(p.id, q.id, 1, V.hw, V.spd, V.rk, pts, V.hw, V); }); }

  // vạch dừng: lùi khỏi nút vừa đủ để hai nhánh cạnh nhau không chạm; rồi nối các hướng đi được
  arms.forEach((A, node) => {
    for (const a of A) {
      let t = node === quay ? 6 : 4; for (const b of A) if (b !== a && !(a.ring && b.ring)) { const th = Math.acos(Math.max(-1, Math.min(1, a.h[0] * b.h[0] + a.h[1] * b.h[1]))); t = Math.max(t, Math.min(17, (a.hw + b.hw) / 2 / Math.tan(Math.max(0.12, th / 2)) + 1.5)); }
      const S = segs[a.seg], L = S[9].reduce((s, _, i, f) => (i % 3 === 0 && i ? s + Math.hypot(f[i] - f[i - 3], f[i + 1] - f[i - 2]) : s), 0); if (a.ring) t = Math.min(t, 4.5); t = Math.min(t, L * 0.36); S[a.dir > 0 ? 7 : 8] = t;
      if (a.ring && a.dir > 0) continue; // vòng xoay: chỉ vào nút từ cuối đoạn vòng
      for (const b of A) { if (b === a ? node !== quay : b.ring && b.dir < 0) continue; if (b !== a && a.h[0] * b.h[0] + a.h[1] * b.h[1] > 0.93) continue; turns.push([node, a.seg, -a.dir, b.seg, b.dir]); }
    }
  });
  return { nodes, segs, turns, phase: {}, quay };
}

// Đầu đông Trần Quốc Toản: vòng ra trước rồi quặt trái (như cuối đường núi trong lane_rural.js)
export function fixUTurn(sim) { for (const e of sim.edges) if (e) for (const t of e.outs) if (t.to.from === e.to && t.to.to === e.from && Math.abs(Math.abs(t.ang) - Math.PI) < 0.4) { t.ang = -Math.PI; t.k = 9; } }

// Số xe theo mức đồ hoạ 0..3 (khu nhỏ ~500 m). Trung tâm Đà Lạt đông cả buổi tối nên không giảm theo giờ như Nha Trang.
export function DALAT_WANT(level, wetK) { const big = [14, 22, 30, 36][level], bike = [22, 44, 62, 76][level] * (0.6 + 0.4 * wetK); return { sedan: Math.round(big * 0.34), hatch: Math.round(big * 0.2), suv: Math.round(big * 0.3), van: Math.round(big * 0.16), truck: 0, bus: 0, scooter: Math.round(bike) }; }
