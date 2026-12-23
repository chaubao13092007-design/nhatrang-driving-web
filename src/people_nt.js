import * as THREE from 'three';
import { NGUOI, NguoiThat, chonNguoi, buocThat, napNguoi } from './nguoi_that.js';

// NGƯỜI ĐI BỘ NHA TRANG: lưới người dựng bằng code + hoạt ảnh xương nướng vào DataTexture.
// - 1 lưới gần + 1 lưới xa + 1 bóng tiếp xúc = 3 lệnh vẽ cho cả đám đông (chưa kể bóng đổ).
// - Một lưới chứa đủ mọi trang phục; đỉnh thuộc phần người đó không mặc thì co về 0 trong vertex shader.
// - Hoạt ảnh: mỗi khung là phép biến đổi (quaternion + tịnh tiến) của 13 xương; bàn chân tính bằng IK nên khi đứng trụ
//   nó lùi đúng bằng quãng người tiến (không trượt) nếu pha tăng = tốc độ / cycleLength().
// Quy ước: mặt hướng +Z khi yaw = 0 (yaw = atan2(dx, dz)), gốc ở mặt đất giữa hai chân, cao chuẩn 1,65 m.

const BASE_H = 1.65;
const WALK_L = 1.28, RUN_L = 2.2;          // chiều dài 1 chu kỳ (2 bước) ở người cao 1,65 m
const FR = 32;                              // số khung mỗi hoạt ảnh
const A_WALK = 0, A_RUN = 1, A_IDLE = 2, A_TALK = 3, ANIMS = 4;
const BONES = 13;
const LOD_IN = 37, LOD_OUT = 43, HIDE = 220, BLOB_FAR = 90;
const IDLE_T = 4.6;                         // s: chu kỳ đứng/nói

// ------------------------------------------------------------------ bộ xương
const [PELVIS, CHEST, HEAD, UAL, FAL, UAR, FAR, THL, SHL, FTL, THR, SHR, FTR] = [...Array(BONES).keys()];
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const HIP_X = 0.088, KNEE_X = 0.084, ANK_X = 0.082, ANK_Y = 0.075;
const L1 = 0.42, L2 = 0.405;
const REST = [
  V(0, 0.9, 0), V(0, 1.05, 0), V(0, 1.43, 0),
  V(0.172, 1.355, 0), V(0.205, 1.08, -0.005), V(-0.172, 1.355, 0), V(-0.205, 1.08, -0.005),
  V(HIP_X, 0.9, 0), V(KNEE_X, 0.48, 0), V(ANK_X, ANK_Y, 0),
  V(-HIP_X, 0.9, 0), V(-KNEE_X, 0.48, 0), V(-ANK_X, ANK_Y, 0),
];
const WRIST = V(0.228, 0.825, 0.012);

// ------------------------------------------------------------------ dựng lưới
// Ô màu
const S_SKIN = 0, S_TOP = 1, S_BOT = 2, S_SHOE = 3, S_HAIR = 4, S_HAT = 5, S_BAG = 6, S_SLEEVE = 7, S_LEG = 8, S_DARK = 9, S_LIP = 10, S_WHITE = 11;
// Phần tuỳ chọn (bit trong mặt nạ của từng người); 0 = luôn có
const P_SHORTHAIR = 1, P_LONGHAIR = 2, P_NONLA = 3, P_BRIMHAT = 4, P_CAP = 5, P_PACK = 6, P_HANDBAG = 7, P_SKIRT = 8, P_AODAI = 9, P_BUN = 10, P_MASK = 11, P_THIGH = 12;
const bit = (p) => 1 << (p - 1);

class Builder {
  constructor() { this.pos = []; this.nor = []; this.part = []; this.bones = []; this.wts = []; this.idx = []; this.n = 0; }

  vert(p, n, slot, part, sk, shade = 1) {
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.part.push(slot, part, shade);
    this.bones.push(sk[0], sk[2] ?? sk[0], sk[4] ?? sk[0]);
    const w1 = sk[1], w2 = sk[2] === undefined ? 0 : sk[3], w3 = sk[4] === undefined ? 0 : sk[5];
    this.wts.push(w1, w2, w3);
    return this.n++;
  }

  // Ống theo các vòng cắt. ring: { c:[x,y,z], rx, rf (bán kính phía trước / phía +y), rb, slot, sk:[b0,w0,b1,w1], shade }
  // axis 'y': vòng nằm ngang, xếp từ dưới lên; axis 'z': vòng đứng, xếp từ sau ra trước. slot của vòng i tô dải i→i+1.
  loft(rings, sides, { axis = 'y', part = 0, cap0 = false, cap1 = false, e = 1, open = false, th0 = 0, th1 = Math.PI * 2 } = {}) {
    const cols = open ? sides + 1 : sides;
    const pts = rings.map((r) => {
      const row = [];
      for (let j = 0; j < cols; j++) {
        const t = th0 + (th1 - th0) * j / sides;
        const s = Math.sin(t), c = Math.cos(t);
        const se = Math.sign(s) * Math.abs(s) ** e, ce = Math.sign(c) * Math.abs(c) ** e;
        const rb = r.rb ?? r.rf;
        if (axis === 'y') row.push([r.c[0] + r.rx * se, r.c[1] + (r.dy ? r.dy(t) : 0), r.c[2] + (c >= 0 ? r.rf : rb) * ce]);
        else row.push([r.c[0] + r.rx * ce, r.c[1] + (s >= 0 ? r.rf : rb) * se, r.c[2]]);
      }
      return row;
    });
    const R = rings.length;
    const nrm = pts.map((row) => row.map(() => [0, 0, 0]));
    const addN = (i, j, n) => { const t = nrm[i][j]; t[0] += n[0]; t[1] += n[1]; t[2] += n[2]; };
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const faces = open ? cols - 1 : cols;
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < faces; j++) {
      const k = (j + 1) % cols;
      const n = cross(sub(pts[i + 1][k], pts[i][j]), sub(pts[i + 1][j], pts[i][k]));
      // đường chéo: (a, b, d, c) → pháp tuyến tứ giác hướng ra ngoài
      for (const [ii, jj] of [[i, j], [i, k], [i + 1, j], [i + 1, k]]) addN(ii, jj, n);
    }
    for (const row of nrm) for (const n of row) { const L = Math.hypot(...n) || 1; n[0] /= L; n[1] /= L; n[2] /= L; }
    let prev = null, prevSlot = -1;
    for (let i = 0; i < R - 1; i++) {
      const slot = rings[i].slot;
      const emit = (ri) => pts[ri].map((p, j) => this.vert(p, nrm[ri][j], slot, part, rings[ri].sk, rings[ri].shade ?? 1));
      const lo = prev && prevSlot === slot ? prev : emit(i);
      const hi = emit(i + 1);
      for (let j = 0; j < faces; j++) {
        const k = (j + 1) % cols;
        this.idx.push(lo[j], lo[k], hi[j], lo[k], hi[k], hi[j]);
      }
      prev = hi; prevSlot = slot;
    }
    const cap = (ri, dir, slot) => {
      const r = rings[ri];
      const n = axis === 'y' ? [0, dir, 0] : [0, 0, dir];
      const ctr = this.vert(r.c, n, slot, part, r.sk, r.shade ?? 1);
      const ring = pts[ri].map((p, j) => this.vert(p, nrm[ri][j], slot, part, r.sk, r.shade ?? 1));
      for (let j = 0; j < faces; j++) {
        const k = (j + 1) % cols;
        if (dir > 0) this.idx.push(ring[j], ring[k], ctr); else this.idx.push(ring[k], ring[j], ctr);
      }
    };
    if (cap0) cap(0, -1, rings[0].slot);
    if (cap1) cap(R - 1, 1, rings[R - 2].slot);
  }

  // Mảng phẳng nhiều góc (mắt, miệng, quai cặp…): pts theo chiều ngược kim đồng hồ khi nhìn từ ngoài
  poly(pts, slot, part, sk, shade = 1) {
    const a = pts[0], b = pts[1], c = pts[2];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const L = Math.hypot(...n) || 1;
    const ids = pts.map((p) => this.vert(p, [n[0] / L, n[1] / L, n[2] / L], slot, part, sk, shade));
    for (let i = 1; i < ids.length - 1; i++) this.idx.push(ids[0], ids[i], ids[i + 1]);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 3));
    g.setAttribute('aBone', new THREE.Float32BufferAttribute(this.bones, 3));
    g.setAttribute('aWgt', new THREE.Float32BufferAttribute(this.wts, 3));
    g.setIndex(this.idx);
    return g;
  }
}

const one = (b) => [b, 1];
const two = (a, wa, b) => [a, wa, b, 1 - wa];
const ring = (x, y, z, rx, rf, rb, slot, sk, shade) => ({ c: [x, y, z], rx, rf, rb, slot, sk, shade });

function buildNearGeometry() {
  const B = new Builder();
  const ch = one(CHEST), pv = one(PELVIS), hd = one(HEAD);
  // ---- thân: mông → eo → ngực → vai → chân cổ (áo phủ từ cạp quần)
  B.loft([
    ring(0, 0.830, -0.008, 0.090, 0.052, 0.072, S_BOT, pv, 0.85),
    ring(0, 0.875, -0.010, 0.150, 0.074, 0.108, S_BOT, pv),
    ring(0, 0.940, -0.006, 0.148, 0.086, 0.105, S_BOT, pv),
    ring(0, 0.990, 0.000, 0.136, 0.089, 0.089, S_TOP, two(PELVIS, 0.7, CHEST)),
    ring(0, 1.090, 0.002, 0.128, 0.088, 0.082, S_TOP, two(PELVIS, 0.15, CHEST)),
    ring(0, 1.235, 0.003, 0.156, 0.114, 0.098, S_TOP, ch),
    ring(0, 1.345, -0.006, 0.186, 0.088, 0.095, S_TOP, ch),
    ring(0, 1.400, -0.008, 0.128, 0.062, 0.072, S_TOP, ch),
    ring(0, 1.428, -0.006, 0.064, 0.048, 0.052, S_TOP, ch),
  ], 12, { e: 0.85 });
  // cổ
  B.loft([
    ring(0, 1.405, -0.004, 0.050, 0.046, 0.048, S_SKIN, ch, 0.85),
    ring(0, 1.450, 0.000, 0.042, 0.042, 0.042, S_SKIN, two(CHEST, 0.4, HEAD), 0.8),
    ring(0, 1.500, 0.002, 0.044, 0.044, 0.044, S_SKIN, hd, 0.85),
  ], 8);
  // ---- đầu: cằm → hàm → má → trán → đỉnh
  B.loft([
    ring(0, 1.452, 0.040, 0.020, 0.022, 0.016, S_SKIN, hd, 0.95),
    ring(0, 1.468, 0.020, 0.052, 0.058, 0.040, S_SKIN, hd),
    ring(0, 1.497, 0.008, 0.069, 0.075, 0.066, S_SKIN, hd),
    ring(0, 1.530, 0.004, 0.078, 0.080, 0.084, S_SKIN, hd),
    ring(0, 1.565, 0.002, 0.080, 0.082, 0.092, S_SKIN, hd),
    ring(0, 1.600, 0.000, 0.074, 0.076, 0.088, S_SKIN, hd),
    ring(0, 1.640, -0.006, 0.038, 0.036, 0.048, S_SKIN, hd),
  ], 12, { cap0: true, cap1: true });
  // mặt: mũi, mắt, lông mày, miệng, tai
  const nose = [[0, 1.545, 0.083], [-0.014, 1.512, 0.084], [0, 1.515, 0.100], [0.014, 1.512, 0.084]];
  B.poly([nose[0], nose[1], nose[2]], S_SKIN, 0, hd, 0.95);
  B.poly([nose[0], nose[2], nose[3]], S_SKIN, 0, hd, 0.95);
  B.poly([nose[1], nose[3], nose[2]], S_SKIN, 0, hd, 0.7);
  for (const s of [-1, 1]) {
    const q = (x0, x1, y0, y1, z0, z1, slot, shade) => {
      const a = Math.min(s * x0, s * x1), b = Math.max(s * x0, s * x1);
      const za = a === s * x0 ? z0 : z1, zb = a === s * x0 ? z1 : z0;
      B.poly([[a, y0, za], [b, y0, zb], [b, y1, zb], [a, y1, za]], slot, 0, hd, shade);
    };
    q(0.022, 0.040, 1.5370, 1.5455, 0.0825, 0.0782, S_DARK, 1);
    q(0.016, 0.048, 1.5565, 1.5605, 0.0840, 0.0764, S_HAIR, 1);
    // tai
    const e = [[s * 0.078, 1.515, 0.000], [s * 0.092, 1.532, -0.016], [s * 0.088, 1.562, -0.010], [s * 0.078, 1.553, 0.006]];
    B.poly(s > 0 ? e : [...e].reverse(), S_SKIN, 0, hd, 0.9);
  }
  B.poly([[-0.026, 1.494, 0.0772], [0, 1.4855, 0.0835], [0.026, 1.494, 0.0772], [0, 1.4975, 0.0845]], S_LIP, 0, hd);

  // ---- tóc ngắn: chỏm ôm đầu, mép trước cao (trán), sau phủ tới gáy
  const hair = (part, front) => B.loft([
    { ...ring(0, 1.500, -0.006, 0.072, 0.010, 0.085, S_HAIR, hd, 0.8) },
    { ...ring(0, 1.545, -0.006, 0.0865, 0.020, 0.103, S_HAIR, hd, 0.9) },
    { ...ring(0, 1.585, -0.002, 0.0865, front, 0.103, S_HAIR, hd) },
    ring(0, 1.615, 0.000, 0.0785, 0.083, 0.094, S_HAIR, hd),
    ring(0, 1.645, -0.004, 0.056, 0.059, 0.070, S_HAIR, hd),
    ring(0, 1.660, -0.006, 0.026, 0.028, 0.034, S_HAIR, hd),
  ], 10, { part, cap1: true });
  hair(P_SHORTHAIR, 0.060);
  // tóc dài xoã qua vai (mở phía mặt)
  B.loft([
    ring(0, 1.262, -0.082, 0.040, 0.015, 0.032, S_HAIR, ch, 0.8),
    ring(0, 1.345, -0.072, 0.100, 0.030, 0.056, S_HAIR, two(CHEST, 0.8, HEAD), 0.85),
    ring(0, 1.450, -0.024, 0.094, 0.050, 0.092, S_HAIR, two(CHEST, 0.25, HEAD), 0.9),
    ring(0, 1.545, -0.006, 0.092, 0.050, 0.107, S_HAIR, hd),
    ring(0, 1.600, -0.002, 0.088, 0.070, 0.104, S_HAIR, hd),
  ], 10, { part: P_LONGHAIR, open: true, th0: Math.PI * 0.42, th1: Math.PI * 1.58 });
  // búi tóc
  B.loft([
    ring(0, 1.500, -0.108, 0.018, 0.018, 0.018, S_HAIR, hd),
    ring(0, 1.522, -0.112, 0.046, 0.042, 0.042, S_HAIR, hd),
    ring(0, 1.556, -0.110, 0.042, 0.038, 0.038, S_HAIR, hd),
    ring(0, 1.578, -0.100, 0.016, 0.015, 0.015, S_HAIR, hd),
  ], 8, { part: P_BUN, cap0: true, cap1: true });
  // khẩu trang chống nắng
  B.loft([
    ring(0, 1.455, 0.012, 0.052, 0.074, 0.02, S_HAT, hd),
    ring(0, 1.490, 0.010, 0.074, 0.091, 0.02, S_HAT, hd),
    ring(0, 1.530, 0.008, 0.083, 0.092, 0.02, S_HAT, hd),
  ], 8, { part: P_MASK, open: true, th0: -Math.PI * 0.5, th1: Math.PI * 0.5 });
  // nón lá (chóp)
  B.loft([
    ring(0, 1.585, 0.000, 0.235, 0.235, 0.235, S_HAT, hd, 1),
    ring(0, 1.648, -0.002, 0.120, 0.120, 0.120, S_HAT, hd, 1),
    ring(0, 1.722, -0.004, 0.004, 0.004, 0.004, S_HAT, hd, 1),
  ], 14, { part: P_NONLA });
  // mũ rộng vành
  B.loft([
    ring(0, 1.590, 0.000, 0.155, 0.160, 0.160, S_HAT, hd, 0.8),
    ring(0, 1.605, 0.000, 0.092, 0.096, 0.104, S_HAT, hd),
    ring(0, 1.650, -0.004, 0.084, 0.086, 0.094, S_HAT, hd),
    ring(0, 1.678, -0.006, 0.062, 0.064, 0.072, S_HAT, hd),
  ], 12, { part: P_BRIMHAT, cap1: true });
  // mũ lưỡi trai
  B.loft([
    ring(0, 1.590, -0.002, 0.088, 0.090, 0.104, S_HAT, hd),
    ring(0, 1.635, -0.004, 0.078, 0.078, 0.092, S_HAT, hd),
    ring(0, 1.668, -0.006, 0.044, 0.044, 0.052, S_HAT, hd),
  ], 10, { part: P_CAP, cap1: true });
  B.poly([[-0.068, 1.596, 0.074], [-0.050, 1.578, 0.150], [0.050, 1.578, 0.150], [0.068, 1.596, 0.074]], S_HAT, P_CAP, hd);

  // ---- chân, tay
  for (const s of [1, -1]) {
    const th = s > 0 ? THL : THR, sh = s > 0 ? SHL : SHR, ft = s > 0 ? FTL : FTR;
    const ua = s > 0 ? UAL : UAR, fa = s > 0 ? FAL : FAR;
    const x = (v) => v * s;
    // đùi trên (ẩn khi mặc váy) và đùi dưới + cẳng chân
    B.loft([
      ring(x(0.083), 0.640, 0.001, 0.064, 0.066, 0.066, S_BOT, one(th)),
      ring(x(0.085), 0.770, 0.000, 0.075, 0.073, 0.080, S_BOT, one(th)),
      ring(x(0.081), 0.865, -0.010, 0.076, 0.067, 0.092, S_BOT, two(th, 0.6, PELVIS)),
      ring(x(0.070), 0.925, -0.012, 0.066, 0.060, 0.082, S_BOT, pv),
    ], 8, { part: P_THIGH });
    B.loft([
      ring(x(0.081), 0.085, -0.002, 0.040, 0.044, 0.042, S_LEG, one(sh)),
      ring(x(0.083), 0.340, -0.012, 0.056, 0.050, 0.069, S_LEG, one(sh)),
      ring(x(0.083), 0.430, -0.002, 0.050, 0.053, 0.050, S_LEG, two(sh, 0.85, th)),
      ring(x(0.084), 0.480, 0.004, 0.052, 0.058, 0.049, S_LEG, two(th, 0.5, sh)),
      ring(x(0.084), 0.530, 0.002, 0.056, 0.059, 0.054, S_BOT, two(th, 0.85, sh)),
      ring(x(0.083), 0.645, 0.001, 0.064, 0.066, 0.066, S_BOT, one(th)),
    ], 8);
    // cổ chân + giày
    B.loft([
      ring(x(0.080), 0.045, -0.004, 0.031, 0.035, 0.035, S_SKIN, one(ft)),
      ring(x(0.080), 0.115, -0.002, 0.031, 0.035, 0.034, S_SKIN, two(ft, 0.6, sh)),
    ], 6);
    B.loft([
      ring(x(0.080), 0.030, -0.062, 0.030, 0.030, 0.028, S_SHOE, one(ft), 0.9),
      ring(x(0.081), 0.040, -0.038, 0.045, 0.042, 0.040, S_SHOE, one(ft)),
      ring(x(0.082), 0.040, 0.030, 0.048, 0.044, 0.040, S_SHOE, one(ft)),
      ring(x(0.084), 0.028, 0.110, 0.050, 0.030, 0.028, S_SHOE, one(ft)),
      ring(x(0.084), 0.020, 0.170, 0.040, 0.022, 0.020, S_SHOE, one(ft)),
      ring(x(0.083), 0.018, 0.190, 0.018, 0.010, 0.015, S_SHOE, one(ft), 0.9),
    ], 7, { axis: 'z', cap0: true, cap1: true, e: 0.8 });
    // tay: vai tròn → khuỷu → cổ tay (vòng xếp từ dưới lên)
    B.loft([
      ring(x(0.228), 0.825, 0.012, 0.025, 0.030, 0.028, S_SLEEVE, one(fa)),
      ring(x(0.213), 1.010, -0.002, 0.038, 0.040, 0.039, S_SLEEVE, one(fa)),
      ring(x(0.205), 1.080, -0.006, 0.036, 0.037, 0.039, S_SLEEVE, two(fa, 0.5, ua)),
      ring(x(0.200), 1.130, -0.005, 0.040, 0.042, 0.042, S_TOP, one(ua)),
      ring(x(0.190), 1.245, -0.003, 0.045, 0.049, 0.049, S_TOP, one(ua)),
      ring(x(0.176), 1.318, -0.004, 0.044, 0.054, 0.054, S_TOP, two(ua, 0.65, CHEST)),
      ring(x(0.146), 1.368, -0.006, 0.040, 0.042, 0.046, S_TOP, ch),
    ], 7, { cap1: true });
    // bàn tay (mu bàn tay quay ra ngoài) + ngón cái
    B.loft([
      ring(x(0.229), 0.668, 0.022, 0.008, 0.016, 0.016, S_SKIN, one(fa), 0.9),
      ring(x(0.231), 0.710, 0.022, 0.014, 0.034, 0.030, S_SKIN, one(fa)),
      ring(x(0.231), 0.765, 0.017, 0.019, 0.042, 0.035, S_SKIN, one(fa)),
      ring(x(0.229), 0.828, 0.012, 0.020, 0.026, 0.025, S_SKIN, one(fa)),
    ], 6, { cap0: true });
    B.loft([
      ring(x(0.216), 0.730, 0.066, 0.007, 0.008, 0.008, S_SKIN, one(fa)),
      ring(x(0.222), 0.790, 0.036, 0.011, 0.014, 0.014, S_SKIN, one(fa)),
    ], 4, { cap0: true });
  }

  // ---- ba lô / cặp: hộp bo góc sau lưng + 2 quai
  B.loft([
    ring(0, 1.040, -0.145, 0.085, 0.040, 0.040, S_BAG, ch, 0.8),
    ring(0, 1.070, -0.150, 0.118, 0.055, 0.068, S_BAG, ch, 0.95),
    ring(0, 1.230, -0.150, 0.122, 0.055, 0.072, S_BAG, ch),
    ring(0, 1.330, -0.130, 0.105, 0.045, 0.058, S_BAG, ch),
    ring(0, 1.375, -0.110, 0.060, 0.025, 0.030, S_BAG, ch),
  ], 8, { part: P_PACK, e: 0.6, cap0: true, cap1: true });
  for (const s of [-1, 1]) {
    const strap = [[0.080, 1.150, 0.108], [0.096, 1.285, 0.119], [0.103, 1.380, 0.082], [0.097, 1.425, -0.004], [0.090, 1.385, -0.092]];
    for (let i = 0; i < strap.length - 1; i++) {
      const [ax, ay, az] = strap[i], [bx, by, bz] = strap[i + 1];
      const p = [[s * (ax - 0.016), ay, az], [s * (ax + 0.016), ay, az], [s * (bx + 0.016), by, bz], [s * (bx - 0.016), by, bz]];
      B.poly(s > 0 ? p : [p[1], p[0], p[3], p[2]], S_BAG, P_PACK, ch);
    }
  }
  // túi xách đeo vai phải
  B.loft([
    ring(-0.245, 0.835, 0.000, 0.040, 0.085, 0.085, S_BAG, pv, 0.85),
    ring(-0.245, 0.985, 0.000, 0.040, 0.100, 0.100, S_BAG, pv),
    ring(-0.240, 1.030, 0.000, 0.022, 0.085, 0.085, S_BAG, pv),
  ], 8, { part: P_HANDBAG, e: 0.5, cap0: true, cap1: true });
  for (const z of [0.05, -0.06]) { // quai túi: dải mỏng trước và sau vai
    const up = [[-0.232, 1.02, z * 0.7], [-0.214, 1.02, z * 0.7], [-0.128, 1.415, z * 0.6], [-0.150, 1.415, z * 0.6]];
    B.poly(up, S_BAG, P_HANDBAG, ch);
  }

  // ---- váy tới gối: nửa dưới theo đùi mỗi bên
  const skirtSk = (x, k) => {
    const side = Math.max(0, Math.min(1, 0.5 + x / 0.16));
    return [PELVIS, 1 - k, THL, k * side, THR, k * (1 - side)];
  };
  const clothLoft = (spec, sides, part, opts, kOf) => {
    const start = B.n;
    B.loft(spec, sides, { part, ...opts });
    for (let v = start; v < B.n; v++) {
      const sk = skirtSk(B.pos[v * 3], kOf(B.pos[v * 3 + 1]));
      B.bones.splice(v * 3, 3, sk[0], sk[2], sk[4]);
      B.wts.splice(v * 3, 3, sk[1], sk[3], sk[5]);
    }
  };
  const kSkirt = (y) => Math.max(0, Math.min(0.92, (0.93 - y) / 0.30));
  clothLoft([
    ring(0, 0.500, 0.004, 0.178, 0.135, 0.142, S_BOT, pv, 0.9),
    ring(0, 0.640, 0.000, 0.172, 0.120, 0.135, S_BOT, pv),
    ring(0, 0.770, -0.004, 0.170, 0.108, 0.128, S_BOT, pv),
    ring(0, 0.875, -0.008, 0.163, 0.098, 0.118, S_BOT, pv),
    ring(0, 0.995, 0.000, 0.142, 0.094, 0.094, S_BOT, pv),
  ], 12, P_SKIRT, { e: 0.9 }, kSkirt);
  // tà áo dài trước + sau (xẻ hai bên), tới giữa ống chân
  const tail = (dir) => clothLoft([
    ring(0, 0.330, 0.016 * dir, 0.122, 0.142, 0.142, S_TOP, pv, 0.95),
    ring(0, 0.560, 0.008 * dir, 0.138, 0.134, 0.134, S_TOP, pv),
    ring(0, 0.740, 0.000, 0.156, 0.122, 0.132, S_TOP, pv),
    ring(0, 0.880, -0.006, 0.172, 0.108, 0.128, S_TOP, pv),
    ring(0, 1.000, 0.000, 0.142, 0.094, 0.094, S_TOP, pv),
  ], 5, P_AODAI, { open: true, th0: dir > 0 ? -1.15 : Math.PI - 1.15, th1: dir > 0 ? 1.15 : Math.PI + 1.15, e: 0.9 },
  (y) => Math.max(0, Math.min(0.95, (0.96 - y) / 0.24)));
  tail(1); tail(-1);

  return B.geometry();
}

function buildFarGeometry() {
  const B = new Builder();
  const ch = one(CHEST), pv = one(PELVIS), hd = one(HEAD);
  B.loft([
    ring(0, 0.850, -0.006, 0.150, 0.095, 0.110, S_BOT, pv),
    ring(0, 1.000, 0.000, 0.135, 0.090, 0.090, S_TOP, two(PELVIS, 0.6, CHEST)),
    ring(0, 1.290, 0.000, 0.180, 0.112, 0.100, S_TOP, ch),
    ring(0, 1.420, -0.006, 0.090, 0.055, 0.060, S_TOP, ch),
  ], 6);
  B.loft([
    ring(0, 1.420, 0.000, 0.040, 0.040, 0.040, S_SKIN, ch),
    ring(0, 1.490, 0.008, 0.074, 0.078, 0.072, S_SKIN, hd),
    ring(0, 1.585, 0.000, 0.090, 0.090, 0.104, S_HAIR, hd),
    ring(0, 1.660, -0.006, 0.030, 0.030, 0.036, S_HAIR, hd),
  ], 4);
  B.loft([ring(0, 1.585, 0, 0.235, 0.235, 0.235, S_HAT, hd), ring(0, 1.722, 0, 0.004, 0.004, 0.004, S_HAT, hd)], 6, { part: P_NONLA });
  for (const s of [1, -1]) {
    const th = s > 0 ? THL : THR, sh = s > 0 ? SHL : SHR, ft = s > 0 ? FTL : FTR;
    const ua = s > 0 ? UAL : UAR, fa = s > 0 ? FAL : FAR;
    B.loft([
      ring(s * 0.083, 0.015, 0.075, 0.040, 0.060, 0.090, S_SHOE, one(ft)),
      ring(s * 0.080, 0.100, 0.000, 0.040, 0.042, 0.042, S_LEG, one(sh)),
      ring(s * 0.084, 0.480, 0.000, 0.050, 0.052, 0.048, S_BOT, two(th, 0.5, sh)),
      ring(s * 0.080, 0.900, -0.006, 0.078, 0.076, 0.085, S_BOT, two(th, 0.5, PELVIS)),
    ], 4);
    B.loft([
      ring(s * 0.229, 0.700, 0.016, 0.018, 0.028, 0.028, S_SKIN, one(fa)),
      ring(s * 0.205, 1.080, -0.004, 0.034, 0.036, 0.036, S_TOP, two(fa, 0.5, ua)),
      ring(s * 0.170, 1.370, -0.004, 0.050, 0.055, 0.055, S_TOP, two(ua, 0.5, CHEST)),
    ], 4);
  }
  // váy (người mặc áo dài cũng dùng phần này ở xa)
  const start = B.n;
  B.loft([ring(0, 0.500, 0, 0.175, 0.130, 0.140, S_BOT, pv), ring(0, 0.990, 0, 0.142, 0.096, 0.100, S_BOT, pv)], 4, { part: P_SKIRT });
  for (let v = start; v < B.n; v++) {
    if (B.pos[v * 3 + 1] > 0.7) continue;
    const side = Math.max(0, Math.min(1, 0.5 + B.pos[v * 3] / 0.16));
    B.bones.splice(v * 3, 3, PELVIS, THL, THR);
    B.wts.splice(v * 3, 3, 0.15, 0.85 * side, 0.85 * (1 - side));
  }
  return B.geometry();
}

// ------------------------------------------------------------------ hoạt ảnh
const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const hermite = (p0, p1, m0, m1, s) => {
  const s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * m1;
};
const HEEL_Z = -0.05, BALL_Z = 0.13;   // điểm tì ở đế so với cổ chân

// Cổ chân khi bàn chân xoay quanh gót (th > 0, mũi ngóc) hoặc quanh ức bàn chân (th < 0, gót nhấc)
function ankleOnPivot(zFlat, th) {
  const pz = th > 0 ? HEEL_Z : BALL_Z;
  const rz = -pz, ry = ANK_Y, c = Math.cos(th), s = Math.sin(th);
  return { z: zFlat + pz + rz * c - ry * s, y: rz * s + ry * c };
}

const GAITS = {
  walk: { L: WALK_L, stance: 0.6, z0: 0.33, strike: 0.31, off: -0.70, roll: 0.1, heelUp: 0.38, lift: 0.04, liftPow: 1 },
  run: { L: RUN_L, stance: 0.34, z0: 0.29, strike: 0.09, off: -0.80, roll: 0.06, heelUp: 0.17, lift: 0.27, liftPow: 0.75 },
};

// Quỹ đạo 1 bàn chân tại pha u (0 = gót chạm đất) trong hệ của người: { z, y, th (>0: mũi ngóc) }
function footPath(g, u) {
  u -= Math.floor(u);
  const pitch = (v) => v < g.roll ? g.strike * (1 - v / g.roll) : v < g.heelUp ? 0 : g.off * smooth((v - g.heelUp) / (g.stance - g.heelUp));
  if (u <= g.stance) {
    const th = pitch(u);
    const a = ankleOnPivot(g.z0 - g.L * u, th);
    return { z: a.z, y: a.y, th };
  }
  const s = (u - g.stance) / (1 - g.stance);
  const from = ankleOnPivot(g.z0 - g.L * g.stance, g.off), to = ankleOnPivot(g.z0, g.strike);
  const span = 1 - g.stance;
  return {
    z: hermite(from.z, to.z, -0.25 * g.L * span, -0.6 * g.L * span, s),
    y: from.y + (to.y - from.y) * smooth(s) + g.lift * Math.sin(Math.PI * s ** g.liftPow),
    th: g.off + (g.strike - g.off) * smooth(Math.min(1, s * 1.15)),
  };
}

const AX = V(1, 0, 0), AY = V(0, 1, 0), AZ = V(0, 0, 1);
const euler = (rx, ry = 0, rz = 0) => new THREE.Quaternion().setFromAxisAngle(AY, ry)
  .multiply(new THREE.Quaternion().setFromAxisAngle(AZ, rz)).multiply(new THREE.Quaternion().setFromAxisAngle(AX, rx));

function frameQ(dir) { // khung trực chuẩn của một đoạn chân: trục dọc = dir, mặt trước hướng +Z
  const y = dir.clone().normalize().negate();
  const z = AZ.clone().addScaledVector(y, -y.z).normalize();
  const x = y.clone().cross(z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

// Trả về [ { q, j } ] cho 13 xương
function pose(anim, u) {
  const P = REST[PELVIS].clone();
  let pq, cq, hq;
  const arm = [null, null], fore = [null, null], foot = [null, null];
  const TAU = Math.PI * 2;
  if (anim === A_WALK) {
    P.y = 0.871 - 0.024 * Math.cos(2 * TAU * u);
    P.x = 0.02 * Math.sin(TAU * u);
    pq = euler(0.02, -0.085 * Math.cos(TAU * u), 0.035 * Math.sin(TAU * u));
    cq = euler(0.055, 0.07 * Math.cos(TAU * u), -0.01 * Math.sin(TAU * u));
    hq = euler(0.02, 0, 0);
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, c = Math.cos(TAU * (u + i * 0.5)); // c = 1: chân cùng bên đang ở trước → tay ra sau
      arm[i] = { rx: 0.34 * c + 0.03, rz: s * 0.035 };
      fore[i] = -0.22 - 0.3 * smooth(0.5 - 0.5 * c);
      const f = footPath(GAITS.walk, u + i * 0.5);
      foot[i] = { x: s * 0.092, y: f.y, z: f.z, th: f.th };
    }
  } else if (anim === A_RUN) {
    P.y = 0.835 - 0.032 * Math.cos(2 * TAU * (u - 0.17));
    P.x = 0.012 * Math.sin(TAU * u);
    pq = euler(0.09, -0.12 * Math.cos(TAU * u), 0.03 * Math.sin(TAU * u));
    cq = euler(0.17, 0.13 * Math.cos(TAU * u), 0);
    hq = euler(0.05);
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, c = Math.cos(TAU * (u + i * 0.5));
      arm[i] = { rx: 0.65 * c + 0.12, rz: s * 0.09 };
      fore[i] = -1.45 + 0.2 * c;
      const f = footPath(GAITS.run, u + i * 0.5);
      foot[i] = { x: s * 0.062, y: f.y, z: f.z, th: f.th };
    }
  } else {
    const talk = anim === A_TALK;
    const sway = Math.sin(TAU * u), breathe = Math.sin(TAU * 2 * u);
    P.y = 0.888 + 0.002 * breathe - 0.004 * Math.abs(sway);
    P.x = 0.03 * sway;
    pq = euler(0, 0.02 * sway, 0.045 * sway);
    cq = euler(0.012 + 0.008 * breathe + (talk ? 0.02 : 0), 0.03 * sway, -0.025 * sway);
    hq = talk ? euler(0.04 + 0.07 * Math.sin(TAU * 3 * u), 0.16 * Math.sin(TAU * u + 1)) : euler(0.02, 0.28 * Math.sin(TAU * u + 2));
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1;
      arm[i] = { rx: 0.015 + 0.012 * breathe, rz: s * (0.045 + 0.008 * breathe) };
      fore[i] = -0.14;
      foot[i] = { x: s * 0.098, y: ANK_Y, z: i ? -0.035 : 0.035, th: 0, yaw: s * 0.14 };
    }
    if (talk) { // tay phải đưa lên diễn tả, tay trái thỉnh thoảng chêm
      arm[1] = { rx: -0.22 - 0.12 * Math.sin(TAU * 2 * u), rz: -0.09 };
      fore[1] = -1.15 - 0.4 * Math.sin(TAU * 3 * u);
      const k = smooth(Math.sin(TAU * u - 1));
      arm[0] = { rx: -0.14 * k, rz: 0.06 };
      fore[0] = -0.14 - 0.9 * k;
    }
  }
  const out = new Array(BONES);
  const child = (pj, pqq, bone, parent) => REST[bone].clone().sub(REST[parent]).applyQuaternion(pqq).add(pj);
  out[PELVIS] = { q: pq, j: P };
  const cj = child(P, pq, CHEST, PELVIS);
  out[CHEST] = { q: cq, j: cj };
  out[HEAD] = { q: hq, j: child(cj, cq, HEAD, CHEST) };
  for (let i = 0; i < 2; i++) {
    const ua = i ? UAR : UAL, fa = i ? FAR : FAL;
    const uq = cq.clone().multiply(euler(arm[i].rx, 0, arm[i].rz));
    const sj = child(cj, cq, ua, CHEST);
    out[ua] = { q: uq, j: sj };
    out[fa] = { q: uq.clone().multiply(euler(fore[i])), j: child(sj, uq, fa, ua) };
    const th = i ? THR : THL, sh = i ? SHR : SHL, ft = i ? FTR : FTL;
    const hip = child(P, pq, th, PELVIS);
    const ank = V(foot[i].x, foot[i].y, foot[i].z);
    const d = ank.clone().sub(hip);
    const len = Math.min(d.length(), L1 + L2 - 1e-4);
    d.normalize();
    const a = (L1 * L1 - L2 * L2 + len * len) / (2 * len);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const fwd = AZ.clone().addScaledVector(d, -d.z).normalize();
    const knee = hip.clone().addScaledVector(d, a).addScaledVector(fwd, h);
    const ankle = hip.clone().addScaledVector(d, len);
    const bend = (from, to, b0, b1) => frameQ(to.clone().sub(from)).multiply(frameQ(REST[b1].clone().sub(REST[b0])).invert());
    out[th] = { q: bend(hip, knee, th, sh), j: hip };
    out[sh] = { q: bend(knee, ankle, sh, ft), j: knee };
    out[ft] = { q: euler(-foot[i].th, foot[i].yaw || 0), j: ankle };
  }
  return out;
}

function bakeBoneTexture() {
  const W = BONES * 2, H = ANIMS * FR;
  const data = new Uint16Array(W * H * 4);
  const h = THREE.DataUtils.toHalfFloat;
  const prevQ = [];
  for (let a = 0; a < ANIMS; a++) {
    for (let f = 0; f < FR; f++) {
      const p = pose(a, f / FR);
      for (let b = 0; b < BONES; b++) {
        const { q, j } = p[b];
        // cùng bán cầu với khung trước để nội suy không đi đường vòng
        if (f > 0 && q.dot(prevQ[b]) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        else if (f === 0 && q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        prevQ[b] = q;
        const t = j.clone().sub(REST[b].clone().applyQuaternion(q));
        const o = ((a * FR + f) * W + b * 2) * 4;
        data.set([h(q.x), h(q.y), h(q.z), h(q.w), h(t.x), h(t.y), h(t.z), 0], o);
      }
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// ------------------------------------------------------------------ màu + dáng theo seed
const PALETTE = [
  // 0-4 da
  0xe2b595, 0xd4a07c, 0xc38d68, 0xad7856, 0xe9c3a6,
  // 5-8 tóc: đen, đen nâu, nâu nhuộm, muối tiêu
  0x141110, 0x231a15, 0x4a2f20, 0x77726c,
  // 9-22 áo
  0xeeebe3, 0xd9d3c6, 0xa9c0d4, 0x2b4162, 0x8b9096, 0x2a2c30, 0xc8b597, 0x6b7356, 0x93ab98, 0xb0664f, 0xc99a9c, 0xb99752, 0x4f7f82, 0x8d3f3f,
  // 23-29 quần/váy
  0x222b3d, 0x1b1c1f, 0x9d8b6a, 0x4a6285, 0x5d6066, 0x584537, 0xdedbd2,
  // 30-33 nón: lá, be, xanh đậm, trắng
  0xd9c58e, 0xc7b491, 0x2f3b52, 0xe4e1da,
  // 34-37 túi
  0x1d1f23, 0x24344f, 0x6a3b30, 0x4d5340,
  // 38 mắt, 39 môi, 40 trắng, 41-42 giày
  0x1c1412, 0xab6259, 0xf2f0ea, 0x3a2c22, 0xc9c5bd,
];
const NPAL = PALETTE.length;

function hash(seed, k) {
  let t = Math.imul((seed | 0) ^ Math.imul(k + 1, 0x9e3779b1), 0x85ebca6b);
  t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
}
const pick = (r, a, n) => a + Math.min(n - 1, (r * n) | 0);
const TOPS_CASUAL = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];
const TOPS_LOCAL = [9, 11, 12, 13, 14, 15, 16, 12, 11, 17];
const TOPS_WOMAN = [9, 10, 11, 17, 18, 19, 21, 22, 12, 15];
const AODAI = [9, 10, 19, 11, 21, 22, 17];
const from = (arr, r) => arr[Math.min(arr.length - 1, (r * arr.length) | 0)];

// Kết quả dùng lại (không cấp phát khi gọi mỗi khung)
const LOOK = { female: false, height: 1.65, width: 1, top: 9, bot: 23, hat: 30, bag: 34, skin: 0, hair: 5, mask: 0, longSleeve: false, bareLegs: false, shoe: 41 };

function computeLook(style, seed, o = LOOK) {
  const r = (k) => hash(seed, k + style * 31);
  o.female = style === 3 || r(0) < (style === 0 ? 0.5 : style === 1 ? 0.45 : 0.5);
  o.height = o.female ? 1.53 + r(1) * 0.13 : 1.62 + r(1) * 0.14;
  if (style === 2) o.height -= 0.02;
  o.width = (o.female ? 0.9 : 0.99) + r(2) * 0.1;
  o.skin = from([0, 1, 1, 2, 2, 4, 0, 3], r(3));
  o.hair = r(4) < 0.72 ? 5 : r(4) < 0.9 ? 6 : 7;
  o.bag = pick(r(5), 34, 4);
  o.hat = pick(r(6), 31, 3);
  o.shoe = from([41, 42, 34, 41, 40], r(7));
  o.longSleeve = false; o.bareLegs = false;
  let m = bit(P_THIGH);
  const a = r(8), b = r(9), c = r(10);
  if (style === 0) { // du khách
    o.top = from(TOPS_CASUAL, r(11)); o.bot = from([24, 25, 26, 27, 29, 23], r(12)); o.bareLegs = true;
    m |= o.female ? (b < 0.7 ? bit(P_LONGHAIR) | bit(P_SHORTHAIR) : bit(P_BUN) | bit(P_SHORTHAIR)) : bit(P_SHORTHAIR);
    if (a < 0.3) m |= bit(P_BRIMHAT); else if (a < 0.55) m |= bit(P_CAP);
    if (c < 0.55) m |= bit(P_PACK); else if (c < 0.75 && o.female) m |= bit(P_HANDBAG);
  } else if (style === 1) { // dân địa phương
    o.top = from(TOPS_LOCAL, r(11)); o.bot = from([23, 24, 27, 28, 24], r(12));
    o.longSleeve = r(13) < 0.55;
    if (r(14) < 0.14) o.hair = 8;
    m |= o.female ? (b < 0.5 ? bit(P_BUN) : b < 0.75 ? bit(P_LONGHAIR) : 0) | bit(P_SHORTHAIR) : bit(P_SHORTHAIR);
    if (a < (o.female ? 0.45 : 0.22)) { m |= bit(P_NONLA); o.hat = 30; } else if (a < 0.62) m |= bit(P_CAP);
    if (o.longSleeve && r(15) < (o.female ? 0.6 : 0.25)) m |= bit(P_MASK);
    if (c < 0.2 && o.female) m |= bit(P_HANDBAG);
  } else if (style === 2) { // học sinh, sinh viên
    o.top = 40; o.bot = from([23, 24, 23], r(12)); o.bag = from([34, 35, 35, 36], r(5));
    if (o.female && a < 0.18) { o.longSleeve = true; o.bot = 40; m |= bit(P_AODAI); }
    m |= o.female ? (b < 0.8 ? bit(P_LONGHAIR) : bit(P_BUN)) | bit(P_SHORTHAIR) : bit(P_SHORTHAIR);
    if (c < 0.8) m |= bit(P_PACK);
  } else { // phụ nữ: váy / áo dài / đồ bộ
    o.top = from(TOPS_WOMAN, r(11));
    m |= (b < 0.55 ? bit(P_LONGHAIR) : bit(P_BUN)) | bit(P_SHORTHAIR);
    if (a < 0.45) { // váy
      m = (m & ~bit(P_THIGH)) | bit(P_SKIRT); o.bareLegs = true;
      o.bot = r(16) < 0.5 ? o.top : from([23, 24, 25, 28], r(12));
      if (r(17) < 0.25) m |= bit(P_BRIMHAT);
      if (c < 0.6) m |= bit(P_HANDBAG);
    } else if (a < 0.65) { // áo dài
      o.top = from(AODAI, r(11)); o.bot = r(12) < 0.7 ? 40 : 24; o.longSleeve = true; m |= bit(P_AODAI);
      if (r(17) < 0.3) { m |= bit(P_NONLA); o.hat = 30; }
    } else { // đồ bộ
      o.bot = o.top; o.longSleeve = r(13) < 0.25;
      if (r(17) < 0.4) { m |= bit(P_NONLA); o.hat = 30; } else if (c < 0.3) m |= bit(P_HANDBAG);
    }
  }
  o.mask = m;
  // người thật: chọn người mẫu, màu vải, đồ đội/đeo tương ứng
  o.aoDai = m & bit(P_AODAI) ? PALETTE[o.top] : 0;
  chonNguoi(style, seed, o);
  o.ram = style === 0 ? 0.08 + 0.25 * r(20) : 0.3 + 0.5 * r(20);
  const deo = [];
  if (m & bit(P_NONLA)) deo.push('non'); else if (m & (bit(P_CAP) | bit(P_BRIMHAT))) deo.push('mu');
  if (m & bit(P_PACK)) deo.push('balo');
  if (m & bit(P_MASK)) deo.push('kt');
  o.deo = deo.length ? deo : null;
  o.mDeo = from([0x23262c, 0x24344f, 0x7a4a3a, 0x4d5340, 0xd8d4c8, 0x8a2f2f], r(21));
  return o;
}

// ------------------------------------------------------------------ shader
const VERT_PARS = /* glsl */ `
attribute vec3 aPart;
attribute vec3 aBone;
attribute vec3 aWgt;
attribute vec4 iAnim;   // khung A, khung B, trọng số B, mờ LOD
attribute vec4 iColA;   // áo, quần, nón, túi
attribute vec4 iColB;   // da, tóc, mặt nạ phần, cờ (1 tay dài, 2 chân trần) + 4 * màu giày
uniform highp sampler2D tBones;
uniform vec3 uPal[${NPAL}];
varying vec3 vPCol;
varying float vLodFade;
vec4 ppQ; vec3 ppT;
void ppBone( int bone, float frame ) {
  float base = floor( frame / ${FR}.0 ) * ${FR}.0;
  float f = frame - base;
  float f0 = floor( f );
  float k = f - f0;
  int r0 = int( base + f0 ), r1 = int( base + mod( f0 + 1.0, ${FR}.0 ) );
  int x = bone * 2;
  ppQ = mix( texelFetch( tBones, ivec2( x, r0 ), 0 ), texelFetch( tBones, ivec2( x, r1 ), 0 ), k );
  ppT = mix( texelFetch( tBones, ivec2( x + 1, r0 ), 0 ).xyz, texelFetch( tBones, ivec2( x + 1, r1 ), 0 ).xyz, k );
}
vec3 ppRot( vec4 q, vec3 v ) { return v + 2.0 * cross( q.xyz, cross( q.xyz, v ) + q.w * v ); }
bool ppHidden() {
  int part = int( aPart.y + 0.5 );
  return part > 0 && ( int( iColB.z + 0.5 ) & ( 1 << ( part - 1 ) ) ) == 0;
}
void ppSkin( vec3 p, vec3 n, out vec3 op, out vec3 on ) {
  op = vec3( 0.0 ); on = vec3( 0.0 );
  for ( int i = 0; i < 3; i ++ ) {
    float w = aWgt[ i ];
    if ( w <= 0.001 ) continue;
    int bone = int( aBone[ i ] + 0.5 );
    ppBone( bone, iAnim.x );
    vec4 q = normalize( ppQ );
    vec3 sp = ppRot( q, p ) + ppT, sn = ppRot( q, n );
    if ( iAnim.z > 0.001 ) {
      ppBone( bone, iAnim.y );
      q = normalize( ppQ );
      sp = mix( sp, ppRot( q, p ) + ppT, iAnim.z );
      sn = mix( sn, ppRot( q, n ), iAnim.z );
    }
    op += sp * w; on += sn * w;
  }
}
void ppColor() {
  int slot = int( aPart.x + 0.5 );
  int flags = int( iColB.w + 0.5 );
  float idx = iColB.x;
  if ( slot == ${S_TOP} ) idx = iColA.x;
  else if ( slot == ${S_BOT} ) idx = iColA.y;
  else if ( slot == ${S_SHOE} ) idx = float( flags / 4 );
  else if ( slot == ${S_HAIR} ) idx = iColB.y;
  else if ( slot == ${S_HAT} ) idx = iColA.z;
  else if ( slot == ${S_BAG} ) idx = iColA.w;
  else if ( slot == ${S_SLEEVE} ) idx = ( flags & 1 ) != 0 ? iColA.x : iColB.x;
  else if ( slot == ${S_LEG} ) idx = ( flags & 2 ) != 0 ? iColB.x : iColA.y;
  else if ( slot == ${S_DARK} ) idx = 38.0;
  else if ( slot == ${S_LIP} ) idx = 39.0;
  else if ( slot == ${S_WHITE} ) idx = 40.0;
  vPCol = uPal[ int( idx + 0.5 ) ] * aPart.z;
  vLodFade = iAnim.w;
}
`;

function patchVertex(sh, uniforms, depth) {
  Object.assign(sh.uniforms, uniforms);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PARS}`);
  if (!depth) {
    sh.vertexShader = sh.vertexShader
      .replace('#include <beginnormal_vertex>', `vec3 ppP, objectNormal;
        ppSkin( position, normal, ppP, objectNormal );
        objectNormal = normalize( objectNormal );
        ppColor();`)
      .replace('#include <begin_vertex>', 'vec3 transformed = ppHidden() ? vec3( 0.0 ) : ppP;');
  } else {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `vec3 ppP, ppN;
      ppSkin( position, normal, ppP, ppN );
      vec3 transformed = ppHidden() ? vec3( 0.0 ) : ppP;`);
  }
}

function blobTexture() {
  const N = 32, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const r = Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2) / (N / 2);
    d.set([0, 0, 0, Math.round(255 * Math.max(0, 1 - r) ** 1.6)], (y * N + x) * 4);
  }
  const t = new THREE.DataTexture(d, N, N);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export class PeopleRenderer {
  constructor({ parent, layer, max = 300 }) {
    this.max = max;
    this.boneTex = bakeBoneTexture();
    const uniforms = {
      tBones: { value: this.boneTex },
      uPal: { value: PALETTE.map((c) => new THREE.Color(c)) },
      uJit: { value: 0 },
    };
    this.uniforms = uniforms;

    const mat = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.8 });
    mat.onBeforeCompile = (sh) => {
      patchVertex(sh, uniforms, false);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPCol;\nvarying float vLodFade;\nuniform float uJit;')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          {
            float _n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + uJit * 5.588238, vec2( 0.06711056, 0.00583715 ) ) ) );
            if ( vLodFade >= 0.0 ? _n < vLodFade : _n >= - vLodFade ) discard;
          }`)
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vPCol;');
    };
    mat.customProgramCacheKey = () => 'ntPeople1';
    this.material = mat;
    const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    depthMat.onBeforeCompile = (sh) => patchVertex(sh, uniforms, true);
    depthMat.customProgramCacheKey = () => 'ntPeopleDepth1';

    this.group = new THREE.Group();
    this.group.name = 'NT_People';
    this.group.userData.dynamicMotion = true;
    parent.add(this.group);

    const make = (geo, material, cast) => {
      const im = new THREE.InstancedMesh(geo, material, max);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.count = 0;
      im.visible = false;
      im.frustumCulled = false;
      im.castShadow = cast;
      im.receiveShadow = true;
      im.userData.dynamicMotion = true;
      im.userData.ignoreGTAO = true;
      if (layer !== undefined) im.layers.set(layer);
      this.group.add(im);
      return im;
    };
    const lod = (geo, cast) => {
      const attr = {};
      for (const n of ['iAnim', 'iColA', 'iColB']) {
        attr[n] = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute(n, attr[n]);
      }
      const mesh = make(geo, mat, cast);
      mesh.customDepthMaterial = depthMat;
      return { mesh, n: 0, anim: attr.iAnim, colA: attr.iColA, colB: attr.iColB };
    };
    this.near = lod(buildNearGeometry(), true);
    this.far = lod(buildFarGeometry(), false);
    this.near.mesh.name = 'NT_PeopleNear';
    this.far.mesh.name = 'NT_PeopleFar';

    const blobGeo = new THREE.PlaneGeometry(0.78, 0.78).rotateX(-Math.PI / 2);
    const blobMat = new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.blob = make(blobGeo, blobMat, false);
    this.blob.name = 'NT_PeopleBlob';
    this.blob.receiveShadow = false;
    this.blob.renderOrder = 2;
    this.blobN = 0;
    this.cx = 0; this.cz = 0; this.time = 0; this.frame = 0;
    this.that = new NguoiThat(this.group, layer, max);
    if (NGUOI.bat) napNguoi();
  }

  // Trang phục theo (style, seed); truyền `out` để dùng lại đối tượng. Gán p.look thì add() khỏi tính lại mỗi khung.
  static look(style, seed, out = { ...LOOK }) { return computeLook(style, seed, out); }
  static heightFor(style, seed) { return computeLook(style, seed).height; }
  static scaleFor(style, seed) { return computeLook(style, seed).height / BASE_H; }
  // Chiều dài 1 chu kỳ bước: bên gọi tăng phase += speed * dt / cycleLength(speed, scale)
  static cycleLength(speed, scale = 1, look = null) { const L = look && NGUOI.ready && NGUOI.bat ? buocThat(look, speed, scale) : 0; if (L) return L; return (WALK_L + (RUN_L - WALK_L) * smooth((speed - 2) / 0.6)) * scale; }

  begin(camPos) {
    this.cx = camPos.x; this.cz = camPos.z;
    this.near.n = this.far.n = this.blobN = 0;
    this.dungThat = NGUOI.bat && NGUOI.ready; this.that.begin(this.cx, this.cz);
  }

  // p = { x, y, z, yaw, speed, phase (chu kỳ), style 0..3, seed, scale, talk }
  add(p) {
    const dx = p.x - this.cx, dz = p.z - this.cz;
    const d2 = dx * dx + dz * dz;
    if (d2 > HIDE * HIDE) return;
    const d = Math.sqrt(d2);
    const look = p.look || computeLook(p.style | 0, p.seed | 0);
    const s = p.scale ?? look.height / BASE_H;
    const sp = p.speed || 0;
    if (this.dungThat && look.av && this.that.add(p, look, this.time)) {
      if (d < BLOB_FAR && this.blobN < this.max) this._matrix(this.blob.instanceMatrix.array, this.blobN++, p.x, p.y + 0.012, p.z, Math.cos(p.yaw), Math.sin(p.yaw), s, s);
      return;
    }
    // khung hoạt ảnh
    let a, b = 0, w = 0;
    if (sp < 0.5) {
      const t = this.time / IDLE_T + hash(p.seed | 0, 77);
      a = ((p.talk ? A_TALK : A_IDLE) + (t - Math.floor(t))) * FR;
      if (sp > 0.05) {
        b = (A_WALK + (p.phase - Math.floor(p.phase))) * FR;
        w = smooth((sp - 0.05) / 0.45);
      }
    } else {
      const u = (p.phase - Math.floor(p.phase)) * FR;
      const run = smooth((sp - 2) / 0.6);
      if (run >= 1) a = A_RUN * FR + u;
      else { a = A_WALK * FR + u; b = A_RUN * FR + u; w = run; }
    }
    const f = d <= LOD_IN ? 0 : d >= LOD_OUT ? 1 : (d - LOD_IN) / (LOD_OUT - LOD_IN);
    const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw);
    const sx = s * look.width;
    if (f < 1) this._put(this.near, p, cy, sy, sx, s, a, b, w, f, look);
    if (f > 0) this._put(this.far, p, cy, sy, sx, s, a, b, w, -f, look);
    if (d < BLOB_FAR && this.blobN < this.max) this._matrix(this.blob.instanceMatrix.array, this.blobN++, p.x, p.y + 0.012, p.z, cy, sy, s, s);
  }

  _matrix(m, i, x, y, z, cy, sy, sx, s) {
    const o = i * 16;
    m[o] = cy * sx; m[o + 1] = 0; m[o + 2] = -sy * sx; m[o + 3] = 0;
    m[o + 4] = 0; m[o + 5] = s; m[o + 6] = 0; m[o + 7] = 0;
    m[o + 8] = sy * sx; m[o + 9] = 0; m[o + 10] = cy * sx; m[o + 11] = 0;
    m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
  }

  _put(l, p, cy, sy, sx, s, a, b, w, fade, look) {
    if (l.n >= this.max) return;
    const i = l.n++, o = i * 4;
    this._matrix(l.mesh.instanceMatrix.array, i, p.x, p.y, p.z, cy, sy, sx, s);
    let v = l.anim.array;
    v[o] = a; v[o + 1] = b; v[o + 2] = w; v[o + 3] = fade;
    v = l.colA.array;
    v[o] = look.top; v[o + 1] = look.bot; v[o + 2] = look.hat; v[o + 3] = look.bag;
    v = l.colB.array;
    let mask = look.mask;
    if (l === this.far && (mask & bit(P_AODAI))) mask |= bit(P_SKIRT); // xa: tà áo dài = váy
    v[o] = look.skin; v[o + 1] = look.hair; v[o + 2] = mask;
    v[o + 3] = (look.longSleeve ? 1 : 0) + (look.bareLegs ? 2 : 0) + 4 * look.shoe;
  }

  end(time) {
    this.time = time;
    this.uniforms.uJit.value = (this.frame = (this.frame + 1) & 7);
    for (const l of [this.near, this.far]) {
      l.mesh.count = l.n;
      l.mesh.visible = l.n > 0;
      if (l.n) l.mesh.instanceMatrix.needsUpdate = l.anim.needsUpdate = l.colA.needsUpdate = l.colB.needsUpdate = true;
    }
    this.that.end(this.uniforms.uJit.value);
    this.blob.count = this.blobN;
    this.blob.visible = this.blobN > 0;
    if (this.blobN) this.blob.instanceMatrix.needsUpdate = true;
  }

  // Thử nghiệm: vị trí (hệ người, chưa nhân scale) của một điểm lưới nghỉ gắn cứng vào xương, giải từ đúng dữ liệu nửa chính xác
  samplePoint(anim, u, bone, rest) {
    const W = BONES * 2, data = this.boneTex.image.data, h = THREE.DataUtils.fromHalfFloat;
    const f = (u - Math.floor(u)) * FR, f0 = Math.floor(f) % FR, f1 = (f0 + 1) % FR, k = f - Math.floor(f);
    const tx = (x, row) => { const o = (row * W + x) * 4; return [0, 1, 2, 3].map((i) => h(data[o + i])); };
    const mix = (x) => { const a = tx(x, anim * FR + f0), b = tx(x, anim * FR + f1); return a.map((v, i) => v + (b[i] - v) * k); };
    const q = new THREE.Quaternion(...mix(bone * 2)).normalize(), t = mix(bone * 2 + 1);
    return new THREE.Vector3(...rest).applyQuaternion(q).add(new THREE.Vector3(t[0], t[1], t[2]));
  }

  stats() {
    const tri = (g) => g.index.count / 3;
    const g = this.near.mesh.geometry, part = g.getAttribute('aPart'), idx = g.index.array;
    const visible = (style, seed) => {
      const m = computeLook(style, seed).mask;
      let n = 0;
      for (let i = 0; i < idx.length; i += 3) { const p = part.getY(idx[i]); if (!p || (m & bit(p))) n++; }
      return n;
    };
    return { nearBuffer: tri(g), far: tri(this.far.mesh.geometry), visible };
  }

  dispose() {
    this.that.dispose();
    this.group.removeFromParent();
    for (const m of [this.near.mesh, this.far.mesh, this.blob]) { m.geometry.dispose(); m.dispose(); }
    this.material.dispose();
    this.blob.material.map.dispose();
    this.blob.material.dispose();
    this.boneTex.dispose();
  }
}
