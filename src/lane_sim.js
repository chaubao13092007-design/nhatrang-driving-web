import { signalState } from './core/signals.js';

// MÔ PHỎNG GIAO THÔNG trên đồ thị làn (assets/data/nt_lane_graph.json, dựng bởi tools/city/build_lane_graph.py).
// Tệp này chỉ có tính toán, không dính three.js, nên chạy thử được bằng Node (test/traffic_sim.mjs).
//  - Dọc đường: mô hình người lái IDM (giữ khoảng cách theo tốc độ, phanh êm).
//  - Ngang đường: ô tô giữ làn, chọn làn theo hướng sắp rẽ; xe máy chạy sát lề phải, luồn khe khi kẹt, dồn lên đầu lúc đèn đỏ.
//  - Ngã tư: muốn vào phải được "cho phép": đèn xanh, có chỗ trống phía bên kia, không cắt mặt xe đang ở trong hoặc xe ưu tiên
//    sắp tới. Đường nhỏ nhường đường lớn. Trong nút, mỗi xe có một "vệt" thân xe; ai vào sau dừng trước vệt cắt ngang của
//    xe vào trước, cùng chiều thì bám đuôi (xem _zone).
//  - Chỉ có xe trong ~320 m quanh người chơi; ra xa thì thu lại, sinh xe mới ở rìa.
// Toạ độ ngang `lat`: mét, dương về bên PHẢI chiều đi, tính từ tim đoạn đường.

export const KINDS = {
  sedan: { len: 4.43, wid: 1.73, wb: 2.6, a: 1.7, b: 2.6, T: 1.15, s0: 1.9, vf: [0.74, 0.98] },
  hatch: { len: 3.97, wid: 1.73, wb: 2.4, a: 1.8, b: 2.6, T: 1.1, s0: 1.8, vf: [0.72, 0.95] },
  suv: { len: 4.62, wid: 1.86, wb: 2.75, a: 1.6, b: 2.5, T: 1.2, s0: 2.0, vf: [0.74, 0.98] },
  van: { len: 5.34, wid: 2.04, wb: 3.1, a: 1.4, b: 2.4, T: 1.3, s0: 2.1, vf: [0.7, 0.9] },
  truck: { len: 5.0, wid: 1.9, wb: 3.4, a: 1.1, b: 2.2, T: 1.4, s0: 2.3, vf: [0.62, 0.8] },
  bus: { len: 11.6, wid: 2.5, wb: 6.0, a: 0.95, b: 2.0, T: 1.5, s0: 2.5, vf: [0.6, 0.76] },
  scooter: { len: 1.92, wid: 0.78, wb: 1.28, a: 2.4, b: 3.2, T: 0.7, s0: 0.7, vf: [0.6, 0.92] },
};
const G = 9.81, LANE = 3.1, DS = 0.7, RES = 3; // DS: bước lấy mẫu vệt xe trong nút
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// Hai khung xe chữ nhật có chồng nhau không, nới thêm m mét (m âm: chỉ tính khi lún sâu). p = xe người chơi { x, z, yaw, hl, hw }
export function boxHit(p, x, z, yaw, hl, hw, m) {
  const dx = x - p.x, dz = z - p.z, ps = Math.sin(p.yaw), pc = Math.cos(p.yaw), s = Math.sin(yaw), c = Math.cos(yaw), C = Math.abs(ps * s + pc * c), S = Math.abs(ps * c - pc * s);
  return Math.abs(dx * ps + dz * pc) < p.hl + hl * C + hw * S + m && Math.abs(dx * pc - dz * ps) < p.hw + hl * S + hw * C + m
    && Math.abs(dx * s + dz * c) < hl + p.hl * C + p.hw * S + m && Math.abs(dx * c - dz * s) < hw + p.hl * S + p.hw * C + m;
}

export class LaneSim {
  constructor(data, seed = 1) {
    this._r = seed >>> 0;
    this.nodes = data.nodes.map(([x, z, sig, r, off], id) => ({ id, x, z, sig, r, off, ins: 0, inside: [], zone: [] }));
    this.edges = [];
    data.segs.forEach(([a, b, ow, hw, spd, rk, moto, ta, tb, flat]) => {
      const n = flat.length / 3, X = new Float64Array(n), Z = new Float64Array(n), Yy = new Float64Array(n), D = new Float64Array(n);
      for (let i = 0; i < n; i++) { X[i] = flat[i * 3]; Z[i] = flat[i * 3 + 1]; Yy[i] = flat[i * 3 + 2]; if (i) D[i] = D[i - 1] + Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]); }
      const L = D[n - 1];
      const mk = (dir) => {
        const ok = dir > 0 ? ow >= 0 : ow <= 0;
        if (!ok) { this.edges.push(null); return; }
        const e = { id: this.edges.length, from: dir > 0 ? a : b, to: dir > 0 ? b : a, L, t0: dir > 0 ? ta : tb, t1: L - (dir > 0 ? tb : ta), lo: ow ? -hw : 0.15, hi: hw, spd: spd / 3.6, rk, moto, sigGrp: -1, outs: [], list: [] };
        if (dir > 0) Object.assign(e, { X, Z, Y: Yy, D });
        else { const rev = (A) => A.slice().reverse(); Object.assign(e, { X: rev(X), Z: rev(Z), Y: rev(Yy), D: rev(D).map((d) => L - d) }); }
        const W = e.hi - e.lo;
        e.strip = W >= 6.4 ? 2.3 : W >= 4.6 ? 1.5 : 0;                       // phần sát lề dành cho xe máy
        e.nl = Math.max(1, Math.floor((W - e.strip) / LANE));
        e.lw = (W - e.strip) / e.nl;
        this.edges.push(e);
      };
      mk(1); mk(-1);
    });
    const arms = new Int16Array(this.nodes.length);
    data.segs.forEach((s) => { arms[s[0]]++; arms[s[1]]++; });
    this.nodes.forEach((n, i) => { n.plain = arms[i] <= 2 && !n.sig; });
    // chỗ đường chỉ đổi bề rộng / số làn: chừa ~18 m để xe chuyển làn từ từ
    for (const e of this.edges) if (e) { if (this.nodes[e.to].plain) e.t1 = Math.min(e.t1, e.L - Math.min(9, e.L * 0.3)); if (this.nodes[e.from].plain) e.t0 = Math.max(e.t0, Math.min(9, e.L * 0.3)); }

    // nút sát nhau (đoạn nối ngắn) là một cụm: chung một danh sách vệt
    const up = this.nodes.map((_, i) => i), root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (const e of this.edges) if (e && e.t1 - e.t0 < 20) up[root(e.from)] = root(e.to);
    this.nodes.forEach((n, i) => { n.zone = this.nodes[root(i)].zone; });

    for (const [node, i, di, j, dj] of data.turns) {
      const a = this.edges[i * 2 + (di > 0 ? 0 : 1)], b = this.edges[j * 2 + (dj > 0 ? 0 : 1)];
      if (!a || !b) continue;
      const h0 = this._headAt(a, a.t1), h1 = this._headAt(b, b.t0);
      const ang = Math.atan2(h0[0] * h1[1] - h0[1] * h1[0], h0[0] * h1[0] + h0[1] * h1[1]); // > 0: rẽ phải (z hướng nam)
      a.outs.push({ node, to: b, ang });
    }
    for (const [k, g] of Object.entries(data.phase)) { const [i, d] = k.split(',').map(Number), e = this.edges[i * 2 + (d > 0 ? 0 : 1)]; if (e) e.sigGrp = g; }
    // lưới tra đoạn đường quanh một điểm (ô 80 m)
    this.grid = new Map();
    for (const e of this.edges) if (e) {
      const seen = new Set();
      for (let s = 0; s <= e.L; s += 30) { this._pt(e, Math.min(s, e.L)); const k = this._cell(this.px, this.pz, 80); if (!seen.has(k)) { seen.add(k); if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(e); } }
    }
    this.cars = [];
    this.zones = new Set(); this.seq = 0;
    this.want = { sedan: 0, hatch: 0, suv: 0, van: 0, truck: 0, bus: 0, scooter: 0 };
    this.time = 0;
    this.hash = new Map();
    this.obstacles = []; // [{ x, z, vx, vz, r }] người đi bộ dưới lòng đường
    this.player = null;  // { x, z, yaw (atan2(dx,dz)), v, hl, hw }
    this.events = [];    // { type: 'horn', x, z, kind }
    this.uid = 0;
    this.tick = 0;
    this.stats = { stuck: 0, spawned: 0, removed: 0 };
  }

  rand() { this._r = (this._r + 0x6d2b79f5) | 0; let t = Math.imul(this._r ^ (this._r >>> 15), 1 | this._r); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  _cell(x, z, s) { return (Math.floor(x / s) + 4096) * 8192 + Math.floor(z / s) + 4096; }

  // ---------------------------------------------------------------- hình học
  _pt(e, s) { // tim đường tại s → px, pz, py
    const D = e.D, n = D.length; let i = 0;
    if (n > 8) { let a = 0, b = n - 2; while (a < b) { const m = (a + b + 1) >> 1; if (D[m] <= s) a = m; else b = m - 1; } i = a; } else while (i < n - 2 && D[i + 1] < s) i++;
    const u = clamp((s - D[i]) / (D[i + 1] - D[i] || 1), i ? 0 : -9, i === n - 2 ? 9 : 1);
    this.px = e.X[i] + (e.X[i + 1] - e.X[i]) * u; this.pz = e.Z[i] + (e.Z[i + 1] - e.Z[i]) * u; this.py = e.Y[i] + (e.Y[i + 1] - e.Y[i]) * clamp(u, 0, 1);
    this.pi = i; this.pu = clamp(u, 0, 1); // đoạn gãy vừa tra (đường núi dùng để lấy độ nghiêng mặt đường)
  }
  _headAt(e, s) { // hướng đã làm mượt ở khúc gãy
    const h = Math.min(3, e.L * 0.45);
    this._pt(e, Math.max(0, s - h)); const x = this.px, z = this.pz; this._pt(e, Math.min(e.L, s + h));
    const dx = this.px - x, dz = this.pz - z, l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  }
  at(e, s, lat, o) { const h = this._headAt(e, s); this._pt(e, s); o.x = this.px - h[1] * lat; o.z = this.pz + h[0] * lat; o.y = this.py; o.hx = h[0]; o.hz = h[1]; return o; }

  // Đường cong qua ngã tư: Bézier bậc 3 từ (mép ra, lat) tới (đầu đoạn mới, lat đích), kèm bảng độ dài
  _curve(e, lat, out, lat2) {
    if (out.hops) return this._chain(e, lat, out, lat2);
    const a = this.at(e, e.t1, lat, {}), b = this.at(out.to, out.to.t0, lat2, {});
    const d = Math.hypot(b.x - a.x, b.z - a.z), k = out.k || d * (Math.abs(out.ang) > 1.1 ? 0.40 : 0.34), N = 12;
    const c = { x: new Float64Array(N + 1), z: new Float64Array(N + 1), d: new Float64Array(N + 1), y0: a.y, y1: b.y, L: 0, R: 1e3 };
    const x1 = a.x + a.hx * k, z1 = a.z + a.hz * k, x2 = b.x - b.hx * k, z2 = b.z - b.hz * k;
    for (let i = 0; i <= N; i++) {
      const t = i / N, q = 1 - t, A = q * q * q, B = 3 * q * q * t, C = 3 * q * t * t, D = t * t * t;
      c.x[i] = A * a.x + B * x1 + C * x2 + D * b.x; c.z[i] = A * a.z + B * z1 + C * z2 + D * b.z;
      if (i) c.d[i] = c.d[i - 1] + Math.hypot(c.x[i] - c.x[i - 1], c.z[i] - c.z[i - 1]);
    }
    c.L = Math.max(0.5, c.d[N]);
    if (Math.abs(out.ang) > 0.12) c.R = c.L / Math.abs(out.ang);
    return c;
  }
  _chain(e, lat, out, lat2) { // cua → đoạn ngắn → cua …, gộp thành một đường
    const X = [], Z = [], a = {};
    let from = e, l = lat, R = 1e3, y1 = 0, y0 = 0;
    out.hops.forEach((h, k) => {
      const last = k === out.hops.length - 1, l2 = last ? lat2 : this._lat2(this._lv, h), c = this._curve(from, l, h, l2);
      if (!k) y0 = c.y0;
      y1 = c.y1; R = Math.min(R, c.R);
      for (let i = k ? 1 : 0; i < c.x.length; i++) { X.push(c.x[i]); Z.push(c.z[i]); }
      if (!last) { const m = h.to; for (let q = 1; ; q++) { const u = m.t0 + q * 1.5; this.at(m, Math.min(u, m.t1), l2, a); X.push(a.x); Z.push(a.z); if (u >= m.t1) break; } }
      from = h.to; l = l2;
    });
    const n = X.length, c = { x: Float64Array.from(X), z: Float64Array.from(Z), d: new Float64Array(n), y0, y1, L: 0, R };
    for (let i = 1; i < n; i++) c.d[i] = c.d[i - 1] + Math.hypot(c.x[i] - c.x[i - 1], c.z[i] - c.z[i - 1]);
    c.L = Math.max(0.5, c.d[n - 1]);
    return c;
  }
  _onCurve(c, s, o) {
    const N = c.d.length - 1; let i = 0; while (i < N - 1 && c.d[i + 1] < s) i++;
    const l = c.d[i + 1] - c.d[i] || 1, u = clamp((s - c.d[i]) / l, i ? 0 : -9, i === N - 1 ? 9 : 1), dx = (c.x[i + 1] - c.x[i]) / l, dz = (c.z[i + 1] - c.z[i]) / l;
    o.x = c.x[i] + dx * l * u; o.z = c.z[i] + dz * l * u; o.y = c.y0 + (c.y1 - c.y0) * clamp(s / c.L, 0, 1); o.hx = dx; o.hz = dz; return o;
  }
  // điểm trên đường sẽ đi, cách tâm xe d mét (âm = phía sau)
  ahead(v, d, o) {
    if (!v.turning) {
      const s = v.s + d;
      if (s < v.e.t0 && v.prevC && v.prevOut === v.e) { // đuôi xe còn trên khúc cua vừa qua
        const q = v.prevC.L + s - v.e.t0;
        return q >= 0 ? this._onCurve(v.prevC, q, o) : this.at(v.prevE, v.prevE.t1 + q, v.prevLat, o);
      }
      if (s <= v.e.t1 || !v.curve) return this.at(v.e, s, v.lat, o);
      const q = s - v.e.t1;
      return q <= v.curve.L ? this._onCurve(v.curve, q, o) : this.at(v.out.to, v.out.to.t0 + q - v.curve.L, v.lat2, o);
    }
    const q = v.s + d;
    if (q < 0) return this.at(v.prevE, v.prevE.t1 + q, v.prevLat, o);
    return q <= v.curve.L ? this._onCurve(v.curve, q, o) : this.at(v.out.to, v.out.to.t0 + q - v.curve.L, v.lat2, o);
  }

  // ---------------------------------------------------------------- làn, hướng rẽ
  carLat(e, lane, wid) { return e.lo + e.lw * (clamp(lane, 0, e.nl - 1) + 0.5) + (e.nl === 1 && e.strip === 0 ? Math.max(0, (e.hi - e.lo - wid) / 2 - 0.7) * 0.6 : 0); }
  _pickOut(v) {
    const o = v.e.outs.filter((t) => (v.k === 'scooter' || !t.to.moto) && !(v.k === 'bus' && t.to.rk < 3));
    v.out = null; v.curve = null; v.adm = false; v.wait = 0;
    if (!o.length) { this._laneFor(v); return; }
    v.out = this._choose(v, o);
    this._laneFor(v);
    // đoạn ra không chứa nổi cả thân xe (cụm nút sát nhau): chọn luôn hướng ở nút kế, đi một mạch, không dừng giữa chừng
    for (let n = 0; n < 4; n++) {
      const out = v.out, m = out.to;
      if (m.t1 - m.t0 >= v.K.len + 2 || this.nodes[m.to].plain) break;
      const next = m.outs.filter((t) => (v.k === 'scooter' || !t.to.moto) && !(v.k === 'bus' && t.to.rk < 3));
      if (!next.length) break;
      const t = this._choose(v, next);
      v.out = { node: out.node, to: t.to, ang: out.ang + t.ang, hops: [...(out.hops || [out]), t] };
    }
  }
  _choose(v, o) {
    let sum = 0;
    const w = o.map((t) => { const q = (Math.abs(t.ang) < 0.5 ? 3.2 : 1) * (0.25 + t.to.rk * (v.k === 'bus' ? 1.5 : 0.8)); sum += q; return q; });
    let r = this.rand() * sum, i = 0;
    while (i < o.length - 1 && (r -= w[i]) > 0) i++;
    return o[i];
  }
  _laneFor(v) {
    const e = v.e, a = v.out ? v.out.ang : 0;
    if (v.k === 'scooter') { v.pref = e.hi - 0.55 - v.r1 * Math.max(0.2, (e.strip || 1.4) - 0.7); if (!v.turning && v.latT === undefined) v.latT = v.pref; return; }
    if (v.k === 'bus' || v.k === 'truck') v.lane = a < -0.6 ? 0 : e.nl - 1;
    else v.lane = a < -0.6 ? 0 : a > 0.6 ? e.nl - 1 : clamp(v.lane ?? Math.floor(v.r1 * e.nl), 0, e.nl - 1);
    v.latT = this.carLat(e, v.lane, v.K.wid);
  }
  _lat2(v, out = v.out) { // vị trí ngang khi vào đoạn mới
    const n = out.to, a = out.ang;
    if (v.k === 'scooter') return clamp(a < -0.6 ? n.hi - 0.7 - v.r1 * Math.max(0.3, (n.hi - n.lo) * 0.4) : n.hi - 0.55 - v.r1 * Math.max(0.2, (n.strip || 1.4) - 0.7), n.lo + 0.5, n.hi - 0.45);
    const same = Math.abs(a) < 0.6 ? Math.min(v.lane ?? 0, n.nl - 1) : a > 0 ? n.nl - 1 : 0;
    return this.carLat(n, same, v.K.wid);
  }

  // ---------------------------------------------------------------- sinh / thu xe
  _spawn(kind, cx, cz, rMin, rMax, vis) {
    for (let tries = 0; tries < 12; tries++) {
      const a = this.rand() * Math.PI * 2, r = rMin + (rMax - rMin) * Math.sqrt(this.rand());
      const list = this.grid.get(this._cell(cx + Math.sin(a) * r, cz + Math.cos(a) * r, 80));
      if (!list) continue;
      const e = list[Math.floor(this.rand() * list.length)];
      if ((kind !== 'scooter' && e.moto) || (kind === 'bus' && e.rk < 3) || (kind === 'truck' && e.rk < 2) || e.t1 - e.t0 < 14) continue;
      if (this.rand() > [0.03, 0.10, 0.26, 0.62, 0.9, 1][e.rk] * (kind === 'scooter' ? 1.15 : 1)) continue;
      const K = KINDS[kind], s = e.t0 + K.len / 2 + this.rand() * (e.t1 - e.t0 - K.len - 2);
      const v = this._car(kind, e, s);
      const d = Math.hypot(v.x - cx, v.z - cz);
      if (d < rMin * 0.8 || d > rMax * 1.1 || (vis && vis(v.x, v.z, d))) continue;
      let clash = false;
      for (const o of e.list) if (Math.abs(o.s - s) < (o.K.len + K.len) / 2 + 5 && Math.abs(o.lat - v.lat) < (o.K.wid + K.wid) / 2 + 0.5) { clash = true; break; }
      if (clash) continue;
      if (this.player && Math.hypot(v.x - this.player.x, v.z - this.player.z) < 18) continue;
      v.v = e.spd * v.vf * 0.7;
      v.yaw = Math.atan2(v.hx, v.hz);
      e.list.push(v); this.cars.push(v); this.stats.spawned++;
      return v;
    }
    return null;
  }
  // tạo một xe đặt tại s trên đoạn e (chưa đưa vào danh sách)
  _car(k, e, s) {
    const K = KINDS[k];
    const v = { id: ++this.uid, k, K, e, s, turning: false, r1: this.rand(), r2: this.rand(), v: 0, a: 0, lane: undefined, latT: undefined, lat: 0, yaw: 0, steer: 0, roll: 0, spin: 0, stop: 0, wait: 0, horn: 0, brake: 0, blink: 0, x: 0, y: 0, z: 0, hx: 0, hz: 1, pitch: 0, adm: false, pick: this.rand(), rec: null, pre: null, zw: null, lo: null, lim: 1e3 };
    v.vf = K.vf[0] + (K.vf[1] - K.vf[0]) * v.r2;
    v.lane = Math.floor(this.rand() * e.nl);
    this._pickOut(v);
    v.lat = v.latT;
    this.at(e, s, v.lat, v);
    return v;
  }
  _cruise(v) { return v.e.spd * v.vf; } // tốc độ muốn chạy trên đường trống (đường núi thay bằng theo cua, dốc)
  _remove(v) {
    const L = v.turning ? null : v.e.list;
    if (L) { const i = L.indexOf(v); if (i >= 0) L.splice(i, 1); }
    if (v.node) { const i = v.node.inside.indexOf(v); if (i >= 0) v.node.inside.splice(i, 1); v.node = null; }
    v.dead = true; this.stats.removed++;
  }
  // vis(x, z, d) → true nếu chỗ đó đang trong tầm nhìn (không được mọc xe)
  populate(cx, cz, vis, first = false) {
    const R1 = 285;
    for (const v of this.cars) { const d = Math.hypot(v.x - cx, v.z - cz); if (d > R1 + 40 || (v.stop > 25 && d > 70 && !(vis && vis(v.x, v.z, d)))) this._remove(v); }
    this.cars = this.cars.filter((v) => !v.dead);
    const n = {}; for (const v of this.cars) n[v.k] = (n[v.k] || 0) + 1;
    let budget = first ? 1e9 : 3;
    for (const k of Object.keys(this.want)) {
      let miss = this.want[k] - (n[k] || 0);
      while (miss-- > 0 && budget-- > 0) this._spawn(k, cx, cz, first ? 14 : 150, first ? 280 : R1, first ? null : vis);
    }
    if (!first) for (const k of Object.keys(this.want)) { // mật độ giảm (đêm, mưa): bớt xe ở xa
      let extra = (n[k] || 0) - this.want[k];
      for (let i = this.cars.length - 1; i >= 0 && extra > 2; i--) { const v = this.cars[i]; if (v.k === k && Math.hypot(v.x - cx, v.z - cz) > 180) { this._remove(v); extra--; } }
    }
    this.cars = this.cars.filter((v) => !v.dead);
  }

  // ---------------------------------------------------------------- khoảng trống phía trước
  // trả về khoảng cách tới vật cản gần nhất; this.lv = tốc độ của nó, this.lo = nó là gì
  _gap(v, lat, look) {
    let g = 1e3; this.lv = 0; this.lo = null;
    const K = v.K, half = K.len / 2, moto = v.k === 'scooter';
    const mar = moto ? 0.14 : 0.28;
    const take = (gap, sp, o) => { if (gap < g && !(v.rec && o.rec && !o.rec.idle && this.nodes[v.rec.e.to].zone === this.nodes[o.rec.e.to].zone)) { g = gap; this.lv = sp; this.lo = o; } };
    if (!v.turning) {
      for (const o of v.e.list) {
        if (o === v || o.s <= v.s) continue;
        const gap = o.s - v.s - half - o.K.len / 2;
        if (gap > look) continue;
        const w = (K.wid + o.K.wid) / 2 + mar;
        if (Math.abs(o.lat - lat) < w || Math.abs(o.lat - v.lat) < w - 0.12) take(gap, o.v, o);
      }
      if (v.out && v.e.t1 - v.s < look) { // cùng sắp vào / vừa qua ngã tư theo hướng của mình
        const rem = v.e.t1 - v.s;
        for (const o of v.out.to.list) { const gap = rem + (v.curve ? v.curve.L : 8) + o.s - v.out.to.t0 - half - o.K.len / 2; if (gap < look && Math.abs(o.lat - (v.lat2 ?? 0)) < (K.wid + o.K.wid) / 2 + mar) take(gap, o.v, o); }
        const nd = this.nodes[v.e.to];
        for (const o of nd.inside) if (o !== v && o.turning && o.prevE === v.e && (o.out === v.out || o.s < K.len + 3)) { const gap = rem + o.s - half - o.K.len / 2; if (gap > -half && Math.abs(o.prevLat - lat) < (K.wid + o.K.wid) / 2 + mar) take(Math.max(0.05, gap), o.v, o); }
      }
    } else {
      const rem = v.curve.L - v.s;
      for (const o of v.out.to.list) { const gap = rem + o.s - v.out.to.t0 - half - o.K.len / 2; if (gap > -half && gap < look && Math.abs(o.lat - v.lat2) < (K.wid + o.K.wid) / 2 + mar) take(Math.max(0.05, gap), o.v, o); }
      const n = v.out.to, run = n.t1 - n.t0; // đoạn ra ngắn: xe trước đã rời đoạn đó sang nút kế, đuôi còn trên đoạn
      if (run < 30) for (const o of this.nodes[n.to].inside) if (o.turning && o.prevE === n && o.s < o.K.len / 2 + 1) { const gap = rem + run + o.s - half - o.K.len / 2; if (gap > -half && gap < look && Math.abs(o.prevLat - v.lat2) < (K.wid + o.K.wid) / 2 + mar) take(Math.max(0.05, gap), o.v, o); }
    }
    // người chơi, người đi bộ: dò theo đúng đường sẽ đi
    const p = this.player;
    if (p && Math.abs(p.x - v.x) < look + 6 && Math.abs(p.z - v.z) < look + 6) this._sweepBox(v, p, look, take);
    for (const o of this.obstacles) if (Math.abs(o.x - v.x) < look && Math.abs(o.z - v.z) < look) this._sweepDot(v, o, Math.min(look, 28), take);
    return g;
  }
  _sweepBox(v, p, look, take) {
    const half = v.K.len / 2, q = this._q || (this._q = {}), c = Math.cos(p.yaw), s = Math.sin(p.yaw), m = v.K.wid / 2 + 0.3;
    for (let d = half; d < half + look; d += 1.0) {
      this.ahead(v, d, q);
      const t = Math.min(1.2, (d - half) / Math.max(2, v.v)), dx = q.x - p.x - s * p.v * t, dz = q.z - p.z - c * p.v * t; // vị trí người chơi lúc mình tới nơi
      if (Math.abs(dx * s + dz * c) < p.hl + 0.4 && Math.abs(dx * c - dz * s) < p.hw + m) { take(Math.max(0.05, d - half - 0.5), (s * q.hx + c * q.hz) * p.v, p); return; }
    }
  }
  _sweepDot(v, o, look, take) {
    const half = v.K.len / 2, q = this._q || (this._q = {}), w = v.K.wid / 2 + 0.55;
    for (let d = half; d < half + look; d += 1.0) {
      this.ahead(v, d, q);
      const t = Math.min(1.6, (d - half) / Math.max(2, v.v));
      for (const tt of [0, t]) { const x = o.x + (o.vx || 0) * tt - q.x, z = o.z + (o.vz || 0) * tt - q.z; if (x * x + z * z < w * w) { take(Math.max(0.05, d - half - 1.0), 0, o); return; } }
    }
  }

  // ---------------------------------------------------------------- vùng nút: giữ khoảng cách thật khi quỹ đạo cắt / nhập nhau
  // Xe được cho phép vào nút có một "vệt" cố định (tư thế thân xe lấy mẫu dọc đường đi, giống hệt _move).
  // Không khoá vòng: mỗi bước xếp lại thứ tự ĐI ĐƯỢC của các xe trong cụm (_order): xe đứng đầu là xe mà đường còn lại không
  // vướng thân ai, bỏ nó ra rồi xét tiếp. Ai cũng chỉ đợi xe đứng trước mình trong thứ tự đó nên không thể đợi vòng. Xe không
  // được lăn tới chỗ làm mất thứ tự (_hard). Không xe nào đi xuyên xe khác.
  _u(r) { // quãng đường đã đi theo vệt: âm = chưa tới vạch; null = xe đã rời nút
    const v = r.v;
    if (v.dead) return null;
    if (v.curve === r.curve) return v.turning ? v.s : v.s - r.e.t1;
    if (v.prevC === r.curve && !v.turning && v.e === r.to) { const u = r.curve.L + v.s - r.to.t0; return u < r.end && !(u > r.curve.L + v.K.len / 2 + 0.3 && this._waiting(v)) ? u : null; } // đuôi đã ra hết mà đang chờ ở nút kế: bỏ vệt cũ
    return null;
  }
  _rec(v, stopOnly) {
    const K = v.K, L = v.curve.L, r = { v, e: v.e, curve: v.curve, to: v.out.to, lat: v.curveLat, lat2: v.lat2, seq: Infinity, pri: 0, idle: false, u: v.s - v.e.t1, u0: v.s - v.e.t1, end: L + K.len / 2 + 2, tab: new Map(), stopOnly };
    const last = stopOnly ? -K.len / 2 : r.end + 2, n = Math.max(2, Math.ceil((last - r.u0) / DS) + 1), h = K.wb / 2, f = {}, b = {};
    const pt = (u, o) => (u < 0 ? this.at(r.e, r.e.t1 + u, r.lat, o) : u <= L ? this._onCurve(r.curve, u, o) : this.at(r.to, r.to.t0 + u - L, r.lat2, o));
    r.n = n; r.p = new Float64Array(n * 4);
    for (let i = 0; i < n; i++) {
      const u = r.u0 + i * DS; pt(u + h, f); pt(u - h, b);
      const dx = f.x - b.x, dz = f.z - b.z, l = Math.hypot(dx, dz) || 1;
      r.p[i * 4] = (f.x + b.x) / 2; r.p[i * 4 + 1] = (f.z + b.z) / 2; r.p[i * 4 + 2] = dx / l; r.p[i * 4 + 3] = dz / l;
    }
    return r;
  }
  _table(a, b) { // với mỗi mẫu i của a: khoảng mẫu j của b mà hai thân xe chạm nhau, tách loại cắt ngang / cùng chiều
    const A = a.v.K, B = b.v.K, bikes = A.wid < 1 && B.wid < 1;
    // xe máy cạnh xe dài: chừa thêm khoảng ngang vì đuôi quét góc
    const m = bikes ? 0.05 : (A.wid < 1 && B.len > 5) || (B.wid < 1 && A.len > 5) ? 0.24 : 0.12;
    const al = A.len / 2 + 0.12, aw = A.wid / 2 + m, bl = B.len / 2 + 0.12, bw = B.wid / 2 + m, far = (Math.hypot(al, aw) + Math.hypot(bl, bw)) ** 2;
    const t = new Int16Array(a.n * 4).fill(-1), mi = new Int16Array(b.n).fill(-1), P = a.p, Q = b.p;
    let any = false;
    for (let i = 0; i < a.n; i++) {
      const x = P[i * 4], z = P[i * 4 + 1], s = P[i * 4 + 2], c = P[i * 4 + 3];
      for (let j = 0; j < b.n; j++) {
        const dx = Q[j * 4] - x, dz = Q[j * 4 + 1] - z;
        if (dx * dx + dz * dz > far) continue;
        const u = Q[j * 4 + 2], w = Q[j * 4 + 3], dot = s * u + c * w, C = Math.abs(dot), S = Math.abs(s * w - c * u);
        if (Math.abs(dx * s + dz * c) > al + bl * C + bw * S || Math.abs(dx * c - dz * s) > aw + bl * S + bw * C
          || Math.abs(dx * u + dz * w) > bl + al * C + aw * S || Math.abs(dx * w - dz * u) > bw + al * S + aw * C) continue;
        const k = i * 4 + (dot < 0.75 ? 0 : 2);
        if (t[k] < 0) t[k] = j;
        t[k + 1] = j; mi[j] = i; any = true;
      }
    }
    return any ? { t, mi } : null; // t: theo mẫu của a; mi[j]: mẫu xa nhất của a còn vướng b đang đứng ở j
  }
  _tab(a, b) { let t = a.tab.get(b); if (t === undefined) a.tab.set(b, (t = this._table(a, b))); return t; }
  _touch(t, i, j) { const k = i * 4; return (t[k] >= 0 && t[k] <= j && t[k + 1] >= j) || (t[k + 2] >= 0 && t[k + 2] <= j && t[k + 3] >= j); }
  // hai xe đã sát sườn nhau: đúng một xe được coi là đi trước (xe kia nằm lùi về sau nó nhiều hơn) và được đi tiếp để gỡ ra
  _leads(a, b) { const p = a.v, q = b.v, d = (q.x - p.x) * p.hx + (q.z - p.z) * p.hz, e = (p.x - q.x) * q.hx + (p.z - q.z) * q.hz; return d < e || (d === e && a.seq < b.seq); }
  _i(r, u = r.u) { const i = Math.round((u - r.u0) / DS); return i < 0 ? 0 : i >= r.n ? r.n - 1 : i; }
  // thân xe b (đang ở mẫu jb) có nằm trên phần đường còn lại của a (từ mẫu ia) không
  _on(a, b, ia = this._i(a), jb = this._i(b)) { if (a.v === b.v || a.idle) return false; /* idle: đuôi xe đang chờ ở nút kế, chỉ còn là cái thân */ const t = this._tab(a, b); return t !== null && t.mi[jb] > ia && !(this._touch(t.t, ia, jb) && this._leads(a, b)); }
  _order(z) { // xếp thứ tự đi được; false nếu có nhóm xe vướng nhau thật (khi đó giữ theo thứ tự vào)
    const n = z.length, done = this._done || (this._done = []);
    done.length = n; done.fill(false);
    let k = 0, ok = true;
    while (k < n) {
      let pick = -1;
      for (let i = 0; i < n && pick < 0; i++) {
        if (done[i]) continue;
        let free = true;
        for (let j = 0; j < n; j++) if (j !== i && !done[j] && this._on(z[i], z[j])) { free = false; break; }
        if (free) pick = i;
      }
      if (pick < 0) { ok = false; for (let i = 0; i < n; i++) if (!done[i]) z[i].pri = k++; break; }
      done[pick] = true; z[pick].pri = k++;
    }
    return ok;
  }
  // khoảng cách tới chỗ phải dừng vì các vệt khác trong nút (phanh êm); this.zlv, this.zo = tốc độ và xe gây ra
  _zone(v, r, look) {
    const zone = this.nodes[r.e.to].zone, iv = this._i(r), end = Math.min(r.n, iv + Math.ceil(look / DS) + 1);
    let best = end;
    this.zo = null; this.zlv = 0;
    for (const o of zone) {
      if (o.v === v || (!r.stopOnly && o.pri > r.pri)) continue;
      const tb = this._tab(r, o);
      if (!tb || (r.stopOnly && (this._ahead(v, o.v) || (this._on(o, r) && !this._on(r, o)) || (v.rec && this._on(o, v.rec))))) continue; // mình đã ở phía trước trên đường nó: cứ đi
      const t = tb.t, jo = this._i(o), jf = o.idle ? jo : jo + Math.ceil((RES + o.v.v * 1.1) / DS); // nhường trước cả đoạn nó sắp tới
      for (let i = iv + 1; i < best; i++) {
        const k = i * 4;
        const cross = t[k] >= 0 && t[k + 1] >= jo && (!o.idle || t[k] <= jo);
        const follow = t[k + 2] >= 0 && t[k + 2] <= jf && t[k + 3] >= jo;
        if (!cross && !follow) continue;
        best = i; this.zo = o.v; this.zlv = cross ? 0 : o.v.v * Math.max(0, r.p[k + 2] * o.v.hx + r.p[k + 3] * o.v.hz);
        break;
      }
    }
    return this.zo ? Math.max(0, (best - iv - 1) * DS) : 1e3;
  }
  // chốt chặn cứng cho bước sắp đi: được lăn tối đa bao nhiêu mét mà không chạm ai và không làm mất thứ tự đi được
  _hard(v, r, step) {
    const zone = this.nodes[r.e.to].zone, iv = this._i(r), jn = this._i(r, r.u + step);
    for (let j = iv + 1; j <= jn; j++) {
      let why = null;
      for (const o of zone) {
        if (o.v === v) continue;
        const t = this._tab(r, o);
        if (!t) continue;
        const jo = this._i(o);
        if (this._touch(t.t, j, jo) && !(this._touch(t.t, iv, jo) && this._leads(r, o))) { why = o; break; } // chạm thân nó
        // nằm chắn đường xe đứng trước mình: chỉ được nếu vẫn còn thứ tự đi được
        if ((r.stopOnly ? !this._ahead(v, o.v) && !(v.rec && this._on(o, v.rec)) : o.pri < r.pri) && this._on(o, r, this._i(o), j) && !this._on(o, r, this._i(o), iv) && (r.stopOnly || !this._safe(zone, r, j))) { why = o; break; }
      }
      if (why) { v.zw = why.v; return Math.max(0, r.u0 + (j - 0.5) * DS - r.u - 0.001); }
    }
    return 1e3;
  }
  _safe(zone, r, j) { // nếu r đứng ở mẫu j thì còn xếp được thứ tự cho cả cụm không
    const u = r.u, list = zone.includes(r) ? zone : [...zone.filter((q) => q.v !== r.v), r];
    r.u = r.u0 + j * DS;
    const pri = list.map((q) => q.pri), ok = this._order(list);
    if (!ok || list !== zone) list.forEach((q, i) => (q.pri = pri[i]));
    r.u = u;
    return ok;
  }
  _standing(v, r) { // có xe chưa vào nút đang đứng ngay trên vệt mình sắp đi (kể cả xe đứng chếch phía trước cùng nhánh)
    const nd = this.nodes[v.e.to];
    for (const o of this._near(nd.x, nd.z, nd.r + 16)) {
      if (o === v || o.rec || (!o.turning && o.e === v.e ? o.s <= v.s : o.v > 1.5) || Math.abs(o.y - v.y) > 3) continue;
      if (this._table(r, { v: o, n: 1, p: [o.x, o.z, o.hx, o.hz] })) return true;
    }
    return false;
  }
  _ahead(v, o) { return !o.turning && o.e === v.e && (o.s < v.s || (o.s === v.s && o.id > v.id)); } // v đứng trước o trên cùng nhánh
  _waiting(v) { return !v.turning && !v.adm && v.out && v.curve && this.nodes[v.e.to].zone.length > 0 && v.e.t1 - v.s - v.K.len / 2 < 14; }
  _enterZone(v, r) {
    const nd = this.nodes[v.e.to], old = v.rec;
    if (old) { const z = this.nodes[old.e.to].zone, i = z.indexOf(old); if (i >= 0) z.splice(i, 1); old.tab.clear(); } // đuôi còn ở nút trước: vệt mới lo luôn
    r.seq = ++this.seq; r.pri = nd.zone.length;
    nd.zone.push(r); v.rec = r; this.zones.add(nd.zone);
  }
  _tidyZones() {
    for (const z of this.zones) {
      let n = 0;
      for (const r of z) { const u = this._u(r); if (u !== null) { r.u = u; r.idle = r.v.curve !== r.curve && this._waiting(r.v); z[n++] = r; } else r.tab.clear(); } // xoá bảng kẻo vệt cũ níu nhau mãi trong bộ nhớ
      z.length = n;
      if (!n) this.zones.delete(z);
      else if (!this._order(z)) this.stats.tangle = (this.stats.tangle || 0) + 1;
    }
  }

  // ---------------------------------------------------------------- ngã tư
  _cross(a, b, sa, sb, w) { // hai đường cong có chạm nhau ở phần CÒN LẠI không → [quãng tới chỗ chạm của a, của b] hoặc null
    let best = null;
    for (let i = 0; i < a.d.length; i++) if (a.d[i] >= sa) for (let j = 0; j < b.d.length; j++) if (b.d[j] >= sb) {
      const x = a.x[i] - b.x[j], z = a.z[i] - b.z[j];
      if (x * x + z * z < w * w && (!best || a.d[i] < best[0])) best = [a.d[i], b.d[j]];
    }
    return best;
  }
  _mayEnter(v, dist) {
    const e = v.e, nd = this.nodes[e.to], K = v.K, moto = v.k === 'scooter', out = v.out;
    // chỗ trống bên kia (không nằm chắn giữa ngã tư)
    let room = 1e3;
    for (const o of out.to.list) if (Math.abs(o.lat - v.lat2) < (K.wid + o.K.wid) / 2 + 0.2) { const q = o.s - o.K.len / 2 - out.to.t0 + (o.v > 3 && (o.adm || o.e.t1 - o.s > 35) ? 12 : 0); if (q < room) room = q; }
    for (const o of nd.inside) if (o !== v && o.out.to === out.to && Math.abs(o.lat2 - v.lat2) < (K.wid + o.K.wid) / 2 + 0.2) room -= o.K.len + 1.5;
    const plain = nd.plain && (!out.hops || out.hops.every((h) => this.nodes[h.to.from].plain));
    // đoạn ra ngắn trước vạch kế: tính sức chứa theo tất cả xe đang ở trên đó và đang tới đó, không chỉ xe đứng cuối
    const run = out.to.t1 - out.to.t0;
    if (run < 45 && !this.nodes[out.to.to].plain) {
      let used = 0;
      const same = (lat) => Math.abs(lat - v.lat2) < (K.wid + 0.8) / 2;
      for (const o of out.to.list) if (same(o.lat) && o.v < 2) used += o.K.len + o.K.s0;
      for (const o of nd.inside) if (o !== v && o.out.to === out.to && same(o.lat2)) used += o.K.len + o.K.s0;
      if (used && used + K.len > run) room = Math.min(room, 0);
    }
    if (room < K.len + 1.2 && !plain) return false;
    if (plain) return true;
    if (nd.sig && e.sigGrp >= 0) {
      const s = signalState(this.time, e.sigGrp, nd.off);
      if (s.c === 'r') return moto && out.ang > 0.9 && v.v < 3 && v.wait > 2 ? this._clear(v, nd, dist, 1) : false; // rẽ phải khi đèn đỏ: xe máy, sau khi nhường
      if (s.c === 'y' && dist > (v.v * v.v) / 5.5) return false;
    }
    return this._clear(v, nd, dist, 0);
  }
  _clear(v, nd, dist, careful) {
    const K = v.K, e = v.e, moto = v.k === 'scooter', vv = Math.max(v.v, moto ? 3.5 : 2.6), pat = Math.max(0.35, 1 - v.wait * 0.045) * (moto ? 0.7 : 1);
    for (const o of nd.inside) {
      const same = (o.turning ? o.prevE : o.e) === e;
      if (o === v || (same && (o.out === v.out || !o.turning))) continue;
      const w = (K.wid + o.K.wid) / 2 + (same ? 0.1 : moto && o.k === 'scooter' ? 0.15 : 0.45), so = o.turning ? o.s : 0;
      const c = this._cross(v.curve, o.curve, 0, Math.max(0, so - o.K.len / 2), w);
      if (!c) continue;
      const to = (c[1] - so + o.K.len / 2 + (o.turning ? 0 : Math.max(0, o.e.t1 - o.s))) / Math.max(o.v, 1.6), tv = (dist + c[0] - K.len / 2) / vv;
      if (tv < to + 0.7 * pat) return false;
    }
    // thân xe nào đang đè lên đường mình sắp đi (đuôi xe buýt chưa ra hết, xe đỗ lấn vạch)
    if (v.wait < 7) for (const o of this._near(nd.x, nd.z, nd.r + 14)) {
      if (o === v || o.e === e || o.node === nd || (!o.turning && o.e === v.out.to)) continue;
      const w = (K.wid + o.K.wid) / 2 + 0.15, l = Math.max(0, (o.K.len - o.K.wid) / 2), C = v.curve;
      for (let i = 0; i < C.d.length; i++) for (let k = -1; k <= 1; k++) { const x = o.x + o.hx * l * k - C.x[i], z = o.z + o.hz * l * k - C.z[i]; if (x * x + z * z < w * w) return false; }
    }
    // xe đang tới từ hướng khác được ưu tiên
    const left = v.out.ang < -0.5;
    for (const o of this._near(nd.x, nd.z, nd.r + 45)) {
      if (o === v || o.turning || o.adm || !o.out || !o.curve || o.e === e || o.e.to !== nd.id) continue;
      const od = o.e.t1 - o.s - o.K.len / 2;
      if (od > 45) continue;
      if (nd.sig && o.e.sigGrp >= 0) { if (signalState(this.time, o.e.sigGrp, nd.off).c === 'r') continue; if (!(left || careful) || o.out.ang < -0.5) continue; }
      else if (!(o.e.rk > e.rk || (o.e.rk === e.rk && (Math.abs(o.out.ang) < 0.5 && left)))) continue;
      if (o.v < 1 && o.stop > 1.5) continue; // nó đang nhường
      const w = (K.wid + o.K.wid) / 2 + 0.4, c = this._cross(v.curve, o.curve, 0, 0, w);
      if (!c) continue;
      const to = (od + c[1]) / Math.max(o.v, 3), tv = (dist + c[0] + K.len) / vv;
      if (to < tv + 0.9 * pat && to > 0.2) return false;
    }
    return true;
  }
  _near(x, z, r) { const out = this._nl || (this._nl = []); out.length = 0; const a = Math.floor((x - r) / 24), b = Math.floor((x + r) / 24), c = Math.floor((z - r) / 24), d = Math.floor((z + r) / 24); for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const l = this.hash.get((i + 4096) * 8192 + j + 4096); if (l) for (const v of l) out.push(v); } return out; }

  // ---------------------------------------------------------------- một bước
  step(dt) {
    this.time += dt; this.tick++;
    this.events.length = 0;
    this.hash.clear();
    for (const v of this.cars) { const k = this._cell(v.x, v.z, 24); const l = this.hash.get(k); if (l) l.push(v); else this.hash.set(k, [v]); }
    this._tidyZones();
    for (const v of this.cars) this._drive(v, dt);
    for (const v of this.cars) this._move(v, dt);
    if (this.tick % 64 === 0) this.stats.stuck = this.cars.filter((v) => v.stop > 60).length;
  }

  _drive(v, dt) {
    const K = v.K, e = v.e, moto = v.k === 'scooter', half = K.len / 2;
    let v0 = this._cruise(v), g, lv, lo;
    const look = clamp(v.v * v.v / 3.2 + 12, 14, 70);
    if (!v.turning) {
      const dist = e.t1 - v.s - half - 0.8; // tới vạch dừng
      if (v.out && dist < look) {
        if (!v.curve || (Math.abs(v.curveLat - v.lat) > 0.25 && !v.adm)) { v.lat2 = this._lat2(v); this._lv = v; v.curve = this._curve(e, v.lat, v.out, v.lat2); v.curveLat = v.lat; }
        const vc = Math.sqrt((moto ? 2.8 : 2.1) * Math.max(3, v.curve.R));
        if (vc < v0) v0 = Math.min(v0, Math.sqrt(vc * vc + 2 * 1.4 * Math.max(0, dist)));
      }
      // ngang: chọn vị trí trong lòng đường
      if (moto) this._weave(v, look, dist);
      else if (v.out && v.stop > 4 && this.lastPlayerBlock === v.id) this._passPlayer(v);
      g = this._gap(v, v.latT, look); lv = this.lv; lo = this.lo;
      if (v.out) {
        if (!v.adm && dist < Math.max(6, v.v * v.v / (2 * K.b) + 7)) {
          const behind = e.list.some((o) => !o.adm && o.s > v.s && Math.abs(o.lat - v.lat) < (K.wid + o.K.wid) / 2 + 0.2); // xe trước chưa được vào thì mình không được vào (kẻo khoá nhau)
          if (!behind && (g + half > dist - 1 || g > dist)) { // không còn ai chắn giữa mình và vạch
            const rec = this._mayEnter(v, Math.max(0, dist)) ? this._rec(v, false) : null;
            if (rec && !this._standing(v, rec) && this._safe(this.nodes[e.to].zone, rec, 0)) { v.adm = true; const nd = this.nodes[e.to]; nd.inside.push(v); v.node = nd; this._enterZone(v, rec); }
          }
        }
        if (!v.adm && dist < look && dist < g) { g = Math.max(0.05, dist); lv = 0; lo = 'stop'; }
      } else if (dist < g) { g = Math.max(0.05, dist + 4); lv = 0; lo = 'end'; }
    } else {
      v0 = Math.min(v0 * 0.9, Math.sqrt((moto ? 2.8 : 2.1) * Math.max(3, v.curve.R)));
      g = this._gap(v, v.lat, Math.min(look, 30)); lv = this.lv; lo = this.lo;
    }
    // vệt trong nút
    let r = v.rec, zg = 1e3;
    if (r && (r.u = this._u(r)) === null) r = v.rec = null;
    v.zw = null;
    if (this._waiting(v)) { // chưa được vào: đừng chờ lấn vào vệt người khác
      r = v.pre;
      if (!r || r.curve !== v.curve) r = v.pre = this._rec(v, true);
      r.u = v.s - e.t1;
    }
    if (r) {
      zg = this._zone(v, r, Math.min(look, 30));
      if (this.zo) { v.zw = this.zo; if (zg + 0.4 < g) { g = zg + 0.4; lv = this.zlv; lo = 'zone'; } }
    }
    v.lo = lo && lo.K ? lo : null;
    v.lim = v.lo && g > 0 ? Math.max(0, g - 0.15) : 1e3; // xe phía trước còn hở: không bao giờ lăn quá đuôi nó
    // IDM
    const s0 = lo === 'stop' ? 0.35 : lo === 'zone' ? 0.4 : K.s0, dv = v.v - lv, ss = s0 + Math.max(0, v.v * K.T + (v.v * dv) / (2 * Math.sqrt(K.a * K.b)));
    let a = K.a * (1 - (v.v / Math.max(0.5, v0)) ** 4 - (ss / Math.max(0.12, g)) ** 2);
    if (lo && lo.K === undefined && typeof lo !== 'string' && g < 3) a = Math.min(a, -6 * (1 - g / 6)); // người, xe người chơi sát mũi: phanh gấp
    a = clamp(a, -7.5, K.a);
    if (g < s0 * 0.6 && v.v < 0.4) a = -4;
    v.a += (a - v.a) * Math.min(1, dt * (a < v.a ? 9 : 4));
    // còi: người chơi chắn đường quá lâu, hoặc phải phanh gấp vì người chơi
    if (lo === this.player && lo) {
      this.lastPlayerBlock = v.id;
      v.horn -= dt;
      if (v.horn <= 0 && ((v.stop > 2.5 + v.r2 * 4 && this.player.v < 1) || (a < -5 && v.v > 4))) { this.events.push({ type: 'horn', x: v.x, z: v.z, kind: v.k, id: v.id }); v.horn = 5 + v.r1 * 7; v.flash = 0.7; }
    }
    if (v.flash > 0) v.flash -= dt;
    v.brake += (((v.a < -0.7 && v.v > 0.3) || v.v < 0.35 ? 1 : 0) - v.brake) * Math.min(1, dt * 12);
  }

  _weave(v, look, dist) {
    if ((this.tick + v.id) % 14 && v.latT !== undefined) return;
    const e = v.e, lo = e.lo + 0.5, hi = e.hi - 0.42;
    let pref = clamp(v.pref, lo, hi);
    if (v.out && v.out.ang < -0.6 && dist < 45) pref = clamp(e.lo + 0.7 + v.r1 * 1.6, lo, hi); // sắp rẽ trái: ép dần ra tim đường
    let best = -1e9, bl = v.latT ?? v.lat;
    for (let i = 0; i < 9; i++) {
      const c = i === 8 ? pref : lo + ((hi - lo) * i) / 7;
      if (Math.abs(c - v.lat) > 3.2) continue;
      if (!this._sideFree(v, c)) continue;
      const keep = v.lat; v.lat = c; const g = Math.min(this._gap(v, c, look), 30); v.lat = keep;
      const sc = g * (v.v < 3 ? 1.6 : 1) - Math.abs(c - pref) * 3.2 - Math.abs(c - v.lat) * 1.2;
      if (sc > best) { best = sc; bl = c; }
    }
    v.latT = bl;
  }
  _sideFree(v, c) {
    const a = Math.min(c, v.lat), b = Math.max(c, v.lat);
    for (const o of v.e.list) {
      if (o === v) continue;
      const ds = o.s - v.s, reach = (o.K.len + v.K.len) / 2;
      if (ds < reach + 0.3 && ds > -reach - Math.max(0.4, (o.v - v.v) * 1.2)) { const w = (o.K.wid + v.K.wid) / 2 + 0.12; if (o.lat > a - w && o.lat < b + w && Math.abs(o.lat - v.lat) >= w * 0.5) return false; }
    }
    return true;
  }
  _passPlayer(v) { // xe người chơi đậu chắn làn: lách sang phần đường còn trống cùng chiều
    const e = v.e; let best = 4, bl = null;
    for (let c = e.lo + v.K.wid / 2 + 0.2; c <= e.hi - v.K.wid / 2 - 0.2; c += 0.5) { if (!this._sideFree(v, c)) continue; const keep = v.lat; v.lat = c; const g = this._gap(v, c, 25); v.lat = keep; if (g - Math.abs(c - v.lat) > best) { best = g - Math.abs(c - v.lat); bl = c; } }
    if (bl !== null) { v.latT = bl; v.creep = 3; }
  }

  _move(v, dt) {
    const K = v.K, moto = v.k === 'scooter', s0 = v.s, lat0 = v.lat, turn0 = v.turning, x0 = v.x, z0 = v.z, yaw0 = v.yaw, drift0 = v.drift || 0;
    v.v = Math.max(0, v.v + v.a * dt);
    if (v.creep > 0) { v.creep -= dt; v.v = Math.max(v.v, 0.7); }
    let zr = this._waiting(v) && v.pre && v.pre.curve === v.curve ? v.pre : v.rec;
    if (zr && (zr.u = this._u(zr) ?? (zr.stopOnly ? v.s - v.e.t1 : null)) === null) zr = null;
    if (zr && v.v > 0) { const lim = this._hard(v, zr, v.v * dt); if (v.v * dt > lim) v.v = lim / dt; } // không bao giờ lăn vào thân xe khác
    if (v.v < 0.05 && v.a <= 0) v.v = 0;
    v.stop = v.v < 0.4 ? v.stop + dt : 0;
    if (!v.adm && !v.turning && v.v < 1.5) v.wait += dt;
    if (v.v * dt > v.lim) v.v = v.lim / dt;
    v.s += v.v * dt;
    v.spin += (v.v / (moto ? 0.24 : v.k === 'bus' ? 0.48 : 0.32)) * dt;
    if (!v.turning) {
      if (v.latT !== undefined && !v.adm && !v.rec) { const d = v.latT - v.lat, m = Math.min(moto ? 1.5 : 1.0, (v.creep > 0 ? 0.35 : 0.06) + v.v * (moto ? 0.35 : 0.14)) * dt; if (moto || this._sideFree(v, v.latT) || Math.abs(d) < 0.3) v.lat += clamp(d, -m, m); }
      if (v.s >= v.e.t1) {
        if (v.out && v.curve && v.adm) {
          const e = v.e, i = e.list.indexOf(v); if (i >= 0) e.list.splice(i, 1);
          v.prevE = e; v.prevLat = v.curveLat; v.turning = true; v.s -= e.t1;
        } else { v.s = v.e.t1; v.v = 0; if (!v.out) this._remove(v); }
      }
    }
    if (v.turning && v.s >= v.curve.L) {
      const nd = v.node; if (nd) { const i = nd.inside.indexOf(v); if (i >= 0) nd.inside.splice(i, 1); v.node = null; }
      v.prevC = v.curve; v.prevOut = v.out.to;
      v.s = v.out.to.t0 + v.s - v.curve.L; v.e = v.out.to; v.turning = false; v.lat = v.lat2; v.latT = undefined;
      v.blink = 0;
      v.e.list.push(v);
      this._pickOut(v);
      if (v.latT === undefined) v.latT = v.lat;
    }
    if (v.rec) { const u = this._u(v.rec); if (u !== null) v.rec.u = u; }
    if (v.dead) return;
    // tư thế: hai trục xe nằm trên đường đi
    const f = this._f || (this._f = {}), r = this._b || (this._b = {}), h = K.wb / 2;
    this.ahead(v, h, f); this.ahead(v, -h, r);
    const dx = f.x - r.x, dz = f.z - r.z, l = Math.hypot(dx, dz) || 1, yaw = Math.atan2(dx, dz);
    let dy = yaw - v.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    const drift = !v.turning && v.latT !== undefined && v.v > 0.5 ? clamp((v.latT - v.lat) * 0.25, -0.12, 0.12) : 0; // mũi xe chếch nhẹ khi đổi làn
    v.drift = (v.drift || 0) + (drift - (v.drift || 0)) * Math.min(1, dt * 4);
    const rate = dt > 0 ? dy / dt : 0;
    v.yaw += clamp(dy, -2.5 * dt, 2.5 * dt);
    v.yawOut = v.yaw - v.drift;
    v.x = (f.x + r.x) / 2; v.z = (f.z + r.z) / 2; v.y = (f.y + r.y) / 2; v.hx = dx / l; v.hz = dz / l;
    // chốt chặn: không bao giờ tự lăn vào xe người chơi (đi ra xa thì được)
    const p = this.player;
    // hoặc tâm xe đi ra xa nhưng hông/đuôi quét vào (bước trước chưa chạm mà bước này chạm)
    if (p && x0 !== 0 && turn0 === v.turning && Math.abs(v.x - p.x) < 9 && Math.abs(v.z - p.z) < 9 && boxHit(p, v.x, v.z, v.yawOut, K.len / 2, K.wid / 2, 0.15)
      && ((v.x - p.x) ** 2 + (v.z - p.z) ** 2 < (x0 - p.x) ** 2 + (z0 - p.z) ** 2 + 1e-9
        || (boxHit(p, v.x, v.z, v.yawOut, K.len / 2, K.wid / 2, 0) && !boxHit(p, x0, z0, yaw0 - drift0, K.len / 2, K.wid / 2, 0)))) { v.s = s0; v.lat = lat0; v.x = x0; v.z = z0; v.yaw = yaw0; v.drift = drift0; v.yawOut = yaw0 - drift0; v.v = 0; v.creep = 0; }
    v.pitch = Math.atan2(f.y - r.y, l);
    const st = v.v > 0.4 ? clamp(Math.atan((-rate * K.wb) / Math.max(v.v, 1)), -0.6, 0.6) : v.steer; // > 0: bẻ sang phải? yaw giảm = quay phải
    v.steer += (st - v.steer) * Math.min(1, dt * 7);
    if (moto) { const ro = clamp(Math.atan((-rate * v.v) / G), -0.6, 0.6); v.roll += (ro - v.roll) * Math.min(1, dt * 5); }
    // xi-nhan: 35 m trước khi rẽ tới khi rẽ xong
    const ang = v.out ? v.out.ang : 0, near = v.turning || v.e.t1 - v.s < 35;
    v.blink = near && Math.abs(ang) > 0.5 && !(moto && v.r2 > 0.7) ? Math.sign(ang) : 0; // vài xe máy quên xi-nhan, đúng như ngoài đời
  }

  // Người đi bộ hỏi: qua đường tại (x, z) theo hướng (dx, dz) lúc này được chưa?
  canCross(x, z, dx, dz) {
    const q = {};
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const e of this.grid.get(this._cell(x + i * 80, z + j * 80, 80)) || []) {
      if (!e || e.sigGrp < 0) continue;
      this.at(e, e.t1, (e.lo + e.hi) / 2, q);
      if (Math.hypot(q.x - x, q.z - z) < 16 && Math.abs(q.hx * dx + q.hz * dz) < 0.5) { const s = signalState(this.time, e.sigGrp, this.nodes[e.to].off); return s.c === 'r' && s.left > 6; }
    }
    for (const v of this.cars) {
      const rx = x + dx * 4 - v.x, rz = z + dz * 4 - v.z, f = rx * v.hx + rz * v.hz;
      if (f > -2 && f < v.v * 4.2 + 3 && Math.abs(rx * v.hz - rz * v.hx) < 9 && v.v > 0.6) return false;
    }
    return true;
  }
}
