// XE TRÊN ĐƯỜNG NÚI (đèo Khánh Lê QL.27C, đường Hòn Bà ĐT.657K): cùng mô phỏng làn với phố (lane_sim.js) nhưng đồ thị làn dựng
// ngay trong bộ nhớ từ tim đường của MountainField. Chỉ có tính toán, chạy được trong Node (test/mountain_traffic.mjs).
//  - Một đoạn hai chiều, hai đầu quay đầu xe (chỉ khi người chơi đang nhìn; khuất thì xe biến mất luôn).
//  - Tốc độ theo độ cong (gia tốc ngang ~2 m/s²) và độ dốc: xe tải leo 20–30 km/h, đổ đèo về số thấp, rà phanh.
//  - Gặp người chơi chạy ngược chiều trên đường hẹp: giảm ga, nép sát lề.
//  - Xe chỉ có trong ~700 m đường quanh người chơi, sinh và thu ở chỗ khuất.
import { LaneSim, KINDS } from './lane_sim.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const R = 700; // cửa sổ có xe: mét đường mỗi phía
// spd: tốc độ tối đa (km/h); gap: trung bình bao nhiêu mét đường có một xe mỗi chiều
export const ROADS = {
  khanhle: { spd: 60, gap: 290, mix: { truck: 0.27, bus: 0.19, sedan: 0.14, suv: 0.18, van: 0.07, scooter: 0.15 } },
  honba: { spd: 36, gap: 1250, mix: { scooter: 0.76, suv: 0.14, hatch: 0.10 } },
};
const CRUISE = { sedan: 14.5, hatch: 13.8, suv: 14.5, van: 13, truck: 11, bus: 12.5, scooter: 11 }; // m/s trên đường thẳng, bằng phẳng

export function ruralLaneData(field, off, spd) {
  const S = field.S, flat = new Array(S.n * 3);
  for (let i = 0; i < S.n; i++) { flat[i * 3] = S.x[i] + off.x; flat[i * 3 + 1] = S.z[i] + off.z; flat[i * 3 + 2] = S.y[i]; }
  const end = (i) => [flat[i * 3], flat[i * 3 + 1], 0, 0, 0];
  return { nodes: [end(0), end(S.n - 1)], segs: [[0, 1, 0, field.halfW, spd, 3, 0, 0, 0, flat]], turns: [[1, 0, 1, 0, -1], [0, 0, -1, 0, 1]], phase: {} };
}

export class RuralSim extends LaneSim {
  constructor(mountain, seed = 1) {
    const cfg = ROADS[mountain.id] || ROADS.khanhle, field = mountain.f;
    super(ruralLaneData(field, mountain.off, cfg.spd), seed);
    this.cfg = cfg; this.field = field; this.off = mountain.off;
    this.density = 1; this.ps = null; this.pv = 0; this.pdir = 0; this.plat = 0; this.pOn = false;
    const S = field.S, n = S.n;
    for (const e of this.edges) {
      const dir = e.dir = e.from === 0 ? 1 : -1, at = (j) => (dir > 0 ? j : n - 1 - j);
      e.B = new Float32Array(n); e.gr = new Float32Array(n);
      const light = new Float32Array(n), heavy = new Float32Array(n);
      for (let j = 0; j < n; j++) {
        const i = at(j), a = Math.max(0, j - 3), b = Math.min(n - 1, j + 3), p = Math.max(0, i - 2), q = Math.min(n - 1, i + 2);
        e.B[j] = S.bank[i] * dir;
        e.gr[j] = (e.Y[b] - e.Y[a]) / (e.D[b] - e.D[a] || 1);
        const turn = Math.atan2(S.tx[p] * S.tz[q] - S.tz[p] * S.tx[q], S.tx[p] * S.tx[q] + S.tz[p] * S.tz[q]);
        const k = Math.max(Math.abs(S.k[i]), Math.abs(turn) / ((q - p) * S.ds || 1), 1e-4);
        light[j] = Math.sqrt(2.05 / k); heavy[j] = Math.sqrt(1.75 / k);
      }
      for (const A of [light, heavy]) for (let j = n - 2; j >= 0; j--) A[j] = Math.min(A[j], Math.sqrt(A[j + 1] ** 2 + 2 * 0.8 * (e.D[j + 1] - e.D[j]))); // phanh sớm trước cua
      e.vc = [light, heavy];
      for (const t of e.outs) { t.ang = -Math.PI; t.k = 8; } // quay đầu ở cuối đường: vòng ra phía trước rồi quặt trái
    }
  }

  _idx(e, s) { const D = e.D; let a = 0, b = D.length - 2; while (a < b) { const m = (a + b + 1) >> 1; if (D[m] <= s) a = m; else b = m - 1; } return a; }
  _rs(v) { return v.e.dir > 0 ? v.s : v.e.L - v.s; } // vị trí của xe tính theo mét đường từ chân đèo

  // mặt đường nghiêng ở cua: cộng độ cao theo vị trí ngang
  at(e, s, lat, o) {
    super.at(e, s, lat, o);
    if (e.B) { const i = this.pi; o.y += lat * (e.B[i] + (e.B[i + 1] - e.B[i]) * this.pu); }
    return o;
  }

  // người chơi đang ở mét đường nào, quay mặt về phía nào
  _locate() {
    const p = this.player;
    if (!p) return;
    const f = this.field, S = f.S, D = this.edges[0].D, x = p.x - this.off.x, z = p.z - this.off.z, q = f.near(x, z);
    let ps;
    if (q.d < 60) ps = D[q.i] + clamp(q.s / S.ds - q.i, 0, 1) * (D[q.i + 1] - D[q.i]);
    else if (this.ps === null) { let best = 1e18, k = 0; for (let i = 0; i < S.n; i += 4) { const d = (S.x[i] - x) ** 2 + (S.z[i] - z) ** 2; if (d < best) { best = d; k = i; } } ps = D[k]; }
    else ps = this.ps;
    this.pOn = q.d < q.w + 1.5;
    const along = q.d < 60 ? Math.sin(p.yaw) * S.tx[q.i] + Math.cos(p.yaw) * S.tz[q.i] : 0;
    this.pdir = along > 0.3 ? 1 : along < -0.3 ? -1 : 0;
    this.pv = along * p.v; this.plat = q.d < 60 ? q.lat : 0; this.ps = ps;
  }

  step(dt) { this._locate(); super.step(dt); }

  _cruise(v) {
    const e = v.e, i = this._idx(e, v.s), g = e.gr[i], heavy = v.k === 'truck' || v.k === 'bus';
    let c = Math.min(CRUISE[v.k] * (0.88 + 0.14 * v.r2), e.spd);
    if (v.k === 'truck') { if (g > 0.025) c = Math.min(c, clamp(8.6 - (g - 0.025) * 55, 5.8, 8.6)); else if (g < -0.035) c = Math.min(c, clamp(10 + (g + 0.035) * 50, 6.8, 10)); }
    else if (v.k === 'bus') { if (g > 0.025) c = Math.min(c, clamp(11.5 - (g - 0.025) * 55, 7.2, 11.5)); else if (g < -0.035) c = Math.min(c, clamp(12 + (g + 0.035) * 50, 8.2, 12)); }
    else { if (g > 0.03) c *= 1 - Math.min(0.1, g - 0.03) * 1.8; else if (g < -0.04) c = Math.min(c, clamp(14 + (g + 0.04) * 45, 9.5, 14)); }
    c = Math.min(c, e.vc[heavy ? 1 : 0][i]);
    v.v0 = v.meet ? Math.min(c, v.meet) : c;
    return v.v0;
  }

  // Người chơi chạy ngược lại phía trước mặt: đường hẹp (hoặc họ lấn sang) thì giảm ga, nép lề; qua rồi trở lại giữa làn
  _yield(v) {
    const e = v.e, moto = v.k === 'scooter';
    let meet = 0;
    if (this.pOn && this.pdir === -e.dir) {
      const rel = (this.ps - this._rs(v)) * e.dir, narrow = e.hi < 3.5;
      if (rel > -10 && rel < 75 && (narrow || this.plat * e.dir > -1.0)) meet = narrow ? (rel < 45 ? (moto ? 6 : 4.2) : 7) : 9.5;
    }
    v.meet = meet;
    if (moto) { if (v.prefE !== e) { v.prefE = e; v.pref0 = v.pref; } v.pref = meet ? e.hi - 0.45 : v.pref0; }
    else if (v.stop < 4) v.latT = meet ? e.hi - v.K.wid / 2 - 0.08 : this.carLat(e, 0, v.K.wid);
  }

  _drive(v, dt) {
    if (!v.turning) this._yield(v);
    super._drive(v, dt);
    const g = v.e.gr[this._idx(v.e, v.s)], heavy = v.k === 'truck' || v.k === 'bus';
    if (v.v > v.v0 + 0.3) v.a = Math.min(v.a, Math.max(-3.2, (v.v0 - v.v) * 1.1)); // vào cua, xuống dốc: ghìm về đúng tốc độ
    v.grade = g; v.rpmK = heavy && g < -0.045 ? 1.3 : 1;
    if (g < -0.045 && v.v > 2 && (this.time * (heavy ? 0.13 : 0.22) + v.r1) % 1 < (heavy ? 0.7 : 0.35)) v.brake = Math.max(v.brake, 0.99); // đổ đèo: rà phanh
  }

  _move(v, dt) {
    v.roll = v.lean || 0;
    super._move(v, dt);
    if (v.dead) return;
    v.lean = v.roll; // xe máy ngả theo cua; mọi xe nghiêng theo mặt đường
    v.roll = v.lean - Math.atan(v.e.B[this._idx(v.e, v.s)]);
  }

  // ---------------------------------------------------------------- sinh / thu xe
  _kind(dir) { // loại đang thiếu nhất so với tỉ lệ, có chút ngẫu nhiên
    const mix = this.cfg.mix, have = {};
    let total = 1;
    for (const v of this.cars) { have[v.k] = (have[v.k] || 0) + 1; total++; }
    let best = null, bs = -1e9;
    for (const k of Object.keys(mix)) { const s = mix[k] * total - (have[k] || 0) + this.rand() * 1.2 * (mix[k] + 0.15); if (s > bs) { bs = s; best = k; } }
    return best;
  }
  _place(dir, rs, cx, cz, vis) {
    const e = this.edges[dir > 0 ? 0 : 1], k = this._kind(dir), K = KINDS[k], s = dir > 0 ? rs : e.L - rs;
    if (s < e.t0 + 40 || s > e.t1 - 40) return null;
    for (const o of e.list) if (Math.abs(o.s - s) < (o.K.len + K.len) / 2 + 30) return null;
    const v = this._car(k, e, s), d = Math.hypot(v.x - cx, v.z - cz);
    if (d < 30 || (vis && vis(v.x, v.z, d))) return null;
    e.list.push(v); this.cars.push(v); this.stats.spawned++;
    v.yaw = Math.atan2(v.hx, v.hz); v.v = this._cruise(v) * 0.85;
    this._move(v, 0); // đặt đúng độ dốc, độ nghiêng ngay từ khung đầu
    return v;
  }
  populate(cx, cz, vis, first = false) {
    this._locate();
    if (this.ps === null) return;
    const ps = this.ps, L = this.edges[0].L, have = { 1: 0, '-1': 0 };
    for (const v of this.cars) {
      const rel = this._rs(v) - ps, d = Math.hypot(v.x - cx, v.z - cz), hidden = () => !(vis && vis(v.x, v.z, d));
      const apart = rel * (v.v * v.e.dir - this.pv) > 0; // đang ngày một xa người chơi
      if (Math.abs(rel) > 1150 || (Math.abs(rel) > R + 120 && hidden()) || (Math.abs(rel) > 450 && apart && hidden())
        || (v.e.L - v.s < 45 && d > 60 && hidden()) || (v.stop > 30 && d > 70 && hidden())) this._remove(v);
      else if (Math.abs(rel) < R + 120) have[v.e.dir]++;
    }
    this.cars = this.cars.filter((v) => !v.dead);
    const n = Math.max(1, Math.round((2 * R / this.cfg.gap) * this.density));
    for (const dir of [1, -1]) {
      if (first) { // lần đầu: rải đều cả cửa sổ
        for (let j = have[dir]; j < n; j++) for (let t = 0; t < 8; t++) {
          let rs = ps - R + ((j + 0.15 + this.rand() * 0.7) / n) * 2 * R;
          if (t > 2) rs = ps + (this.rand() * 2 - 1) * R;
          if (Math.abs(rs - ps) < 45) rs = ps + (rs < ps ? -1 : 1) * (50 + this.rand() * 90);
          if (rs < 0 || rs > L) rs = ps + (ps - rs); // sát đầu đường: dồn về phía còn đường
          if (this._place(dir, rs, cx, cz, null)) break;
        }
      } else if (have[dir] < n) for (let t = 0; t < 8; t++) {
        const side = this.rand() < 0.5 ? -1 : 1, far = side * (10 * dir - this.pv) > 0 ? 440 : R; // xe sẽ chạy xa dần thì đừng mọc ở tít ngoài (bị thu lại ngay)
        const rs = ps + side * (170 + this.rand() * (far - 170));
        if (rs > 0 && rs < L && this._place(dir, rs, cx, cz, vis)) break;
      }
    }
  }
}
