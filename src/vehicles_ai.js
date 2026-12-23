import * as THREE from 'three';
import { NGUOI, NguoiThat, chonLai, datKhung, trongKhung } from './nguoi_that.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

// XE GIAO THÔNG dựng bằng mã (loft mặt cắt, vòm bánh thật, đèn/biển số ép theo vỏ xe).
// Mỗi loại 1 lưới gộp + 1 vật liệu dùng chung; đỉnh mang mã bộ phận, thông số từng xe qua thuộc tính instance.
// Hệ toạ độ lưới: mũi xe +Z, bên TRÁI là +X, gốc ở mặt đất giữa xe. Đơn vị mét.

// ---------------------------------------------------------------- mã bộ phận
const P = {
  PAINT: 0, GLASS: 1, PLASTIC: 2, CHROME: 3, TYRE: 4, RIM: 5, HEAD: 6, TAIL: 7, TURN_L: 8, TURN_R: 9,
  PLATE: 10, SKIN: 11, HELMET: 12, TOP: 13, PANTS: 14, TOP2: 15, MATTE: 16, COAT: 17, HELMET2: 18,
  SIGN: 19, FOREARM: 20, FOREARM2: 21, PLATE2: 22,
};
// nhóm tuỳ chọn (ẩn/hiện theo từng xe)
const G_ALL = 0, G_PILLION = 1, G_PACK = 2, G_TAXI = 3, G_PACK2 = 4;
const F_PILLION = 1, F_PACK = 2, F_TAXI = 4, F_PACK2 = 8;

// màu cố định (linear)
const lin = (hex) => new THREE.Color(hex).toArray();
const C_BLACK = lin(0x17181a), C_DARK = lin(0x08090a), C_GLOSS = lin(0x0c0d10), C_CHROME = lin(0xd5dade),
  C_TYRE = lin(0x151618), C_RIM = lin(0xaeb4ba), C_WHITE = lin(0xe9ebee), C_SEAT = lin(0x141416),
  C_SHOE = lin(0x1d1b1a), C_PACK = lin(0x23262d), C_PACK2 = lin(0x4a2f2a), C_ENGINE = lin(0x55585c),
  C_STRIPE = lin(0x1b2a44), C_RED = lin(0x7a0a0a), C_MUD = lin(0x0e0e0f);

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const smooth = (a, b, t) => { const k = clamp01((t - a) / (b - a)); return k * k * (3 - 2 * k); };
// nội suy tuyến tính theo bảng [[x, y], ...] x tăng dần
function tab(t, x) {
  if (x <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) {
    if (x <= t[i][0]) return lerp(t[i - 1][1], t[i][1], (x - t[i - 1][0]) / (t[i][0] - t[i - 1][0]));
  }
  return t[t.length - 1][1];
}

// ---------------------------------------------------------------- bộ gom tam giác
class Builder {
  constructor() { this.pos = []; this.uv = []; this.info = []; this.col = []; this.axis = []; this.ax = null; }
  // đỉnh: Vector3, uv tuỳ chọn
  tri(a, b, c, part, col = C_BLACK, group = 0, ua, ub, uc) {
    const e1x = b.x - a.x, e1y = b.y - a.y, e1z = b.z - a.z, e2x = c.x - a.x, e2y = c.y - a.y, e2z = c.z - a.z;
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    if (nx * nx + ny * ny + nz * nz < 1e-11) return; // bỏ tam giác suy biến
    const ax = this.ax || [0, 0, 0, 0];
    for (const [p, u] of [[a, ua], [b, ub], [c, uc]]) {
      this.pos.push(p.x, p.y, p.z);
      this.uv.push(u ? u[0] : 0, u ? u[1] : 0);
      this.info.push(part, group);
      this.col.push(col[0], col[1], col[2]);
      this.axis.push(ax[0], ax[1], ax[2], ax[3]);
    }
  }
  quad(a, b, c, d, part, col, group, uv) {
    this.tri(a, b, c, part, col, group, uv?.[0], uv?.[1], uv?.[2]);
    this.tri(a, c, d, part, col, group, uv?.[0], uv?.[2], uv?.[3]);
  }
  build(crease = 38) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('aUv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(this.info, 2));
    g.setAttribute('aCol', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aAxis', new THREE.Float32BufferAttribute(this.axis, 4));
    const out = toCreasedNormals(g, (crease * Math.PI) / 180);
    out.computeBoundingSphere();
    out.userData.triangles = this.pos.length / 9;
    return out;
  }
}

// hộp bo (8 đỉnh, mặt trên thu nhỏ) — cho chi tiết nhỏ
function box(B, cx, cy, cz, sx, sy, sz, part, col, group = 0, taper = 1) {
  const x = sx / 2, y = sy / 2, z = sz / 2, t = taper;
  const p = [
    V(cx - x, cy - y, cz - z), V(cx + x, cy - y, cz - z), V(cx + x, cy - y, cz + z), V(cx - x, cy - y, cz + z),
    V(cx - x * t, cy + y, cz - z * t), V(cx + x * t, cy + y, cz - z * t), V(cx + x * t, cy + y, cz + z * t), V(cx - x * t, cy + y, cz + z * t),
  ];
  for (const [a, b, c, d] of [[0, 1, 2, 3], [4, 7, 6, 5], [3, 2, 6, 7], [1, 0, 4, 5], [2, 1, 5, 6], [0, 3, 7, 4]]) {
    B.quad(p[a], p[b], p[c], p[d], part, col, group);
  }
}

// nối các vòng điểm kín (cùng số điểm) thành ống/khối; capA/capB: bịt hai đầu
function loftRings(B, rings, part, col, group = 0, capA = true, capB = true) {
  const n = rings[0].length;
  const cen = (r) => r.reduce((s, p) => s.add(p), V(0, 0, 0)).divideScalar(r.length);
  // chiều quay: pháp tuyến phải hướng ra ngoài
  const axis = cen(rings[rings.length - 1]).sub(cen(rings[0]));
  const c0 = cen(rings[0]);
  const nr = V(0, 0, 0);
  for (let j = 0; j < n; j++) nr.add(V(0, 0, 0).subVectors(rings[0][j], c0).cross(V(0, 0, 0).subVectors(rings[0][(j + 1) % n], c0)));
  const flip = nr.dot(axis) < 0;
  const q = (a, b, c, d) => (flip ? B.quad(a, d, c, b, part, col, group) : B.quad(a, b, c, d, part, col, group));
  for (let i = 0; i < rings.length - 1; i++) {
    const r = rings[i], s = rings[i + 1];
    for (let j = 0; j < n; j++) { const k = (j + 1) % n; q(r[j], r[k], s[k], s[j]); }
  }
  const cap = (r, rev) => {
    const c = cen(r);
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      if (rev !== flip) B.tri(c, r[k], r[j], part, col, group); else B.tri(c, r[j], r[k], part, col, group);
    }
  };
  if (capA) cap(rings[0], true);
  if (capB) cap(rings[rings.length - 1], false);
}

// vòng siêu elip: tâm, 2 trục u/v (vector bán trục), số điểm, số mũ (1 = tròn, <1 = vuông bo)
let GIAM = 1; // < 1: bớt cạnh cho xe đỗ (có hàng trăm chiếc)
function ring(c, u, v, n, e = 1) {
  if (GIAM < 1) n = Math.max(5, Math.round(n * GIAM));
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    const cs = Math.cos(a), sn = Math.sin(a);
    const x = Math.sign(cs) * Math.pow(Math.abs(cs), e), y = Math.sign(sn) * Math.pow(Math.abs(sn), e);
    out.push(V(c.x + u.x * x + v.x * y, c.y + u.y * x + v.y * y, c.z + u.z * x + v.z * y));
  }
  return out;
}

// ống theo đường gấp khúc, bán kính từng điểm
function tube(B, pts, radii, n, part, col, group = 0, caps = true) {
  const rings = [];
  for (let i = 0; i < pts.length; i++) {
    const d = V(0, 0, 0).subVectors(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    let u = V(1, 0, 0);
    if (Math.abs(d.x) > 0.9) u = V(0, 0, 1);
    u.sub(d.clone().multiplyScalar(u.dot(d))).normalize();
    const v = V(0, 0, 0).crossVectors(d, u);
    const r0 = radii[i] ?? radii[radii.length - 1], r = Array.isArray(r0) ? r0 : [r0, r0];
    rings.push(ring(pts[i], u.multiplyScalar(r[0]), v.multiplyScalar(r[1]), n));
  }
  loftRings(B, rings, part, col, group, caps, caps);
}

function ellipsoid(B, c, rx, ry, rz, nu, nv, part, col, group = 0, from = -1) {
  const rings = [];
  for (let i = 0; i <= nv; i++) {
    const t = lerp(Math.asin(from), Math.PI / 2, i / nv);
    const s = Math.max(0.04, Math.cos(t));
    rings.push(ring(V(c.x, c.y + Math.sin(t) * ry, c.z), V(rx * s, 0, 0), V(0, 0, rz * s), nu));
  }
  loftRings(B, rings, part, col, group, true, true);
}

// ---------------------------------------------------------------- chiếu chi tiết lên vỏ xe (decal)
function rayHit(tris, o, d) {
  let best = Infinity;
  for (let i = 0; i < tris.length; i += 9) {
    const ax = tris[i], ay = tris[i + 1], az = tris[i + 2];
    const e1x = tris[i + 3] - ax, e1y = tris[i + 4] - ay, e1z = tris[i + 5] - az;
    const e2x = tris[i + 6] - ax, e2y = tris[i + 7] - ay, e2z = tris[i + 8] - az;
    const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-9) continue;
    const inv = 1 / det;
    const tx = o.x - ax, ty = o.y - ay, tz = o.z - az;
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < -1e-4 || u > 1.0001) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (d.x * qx + d.y * qy + d.z * qz) * inv;
    if (v < -1e-4 || u + v > 1.0001) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (t > 0 && t < best) best = t;
  }
  return best;
}

// dir: hướng nhìn vào vỏ ('f' từ trước, 'b' từ sau, 'l' từ bên +X, 'r' từ bên -X, 't' từ trên).
// pts: 4 góc trong mặt phẳng chiếu theo thứ tự [dưới-trái, dưới-phải, trên-phải, trên-trái] (nhìn từ ngoài vào)
const DIRS = {
  f: { d: V(0, 0, -1), at: (a, b) => V(a, b, 20) },
  b: { d: V(0, 0, 1), at: (a, b) => V(a, b, -20) },
  l: { d: V(-1, 0, 0), at: (a, b) => V(20, b, a) },
  r: { d: V(1, 0, 0), at: (a, b) => V(-20, b, a) },
  t: { d: V(0, -1, 0), at: (a, b) => V(a, 20, b) },
};
function decal(B, shell, dir, pts, nu, nv, part, col, off = 0.012, group = 0) {
  const { d, at } = DIRS[dir];
  const [p0, p1, p2, p3] = pts;
  const cx = (p0[0] + p1[0] + p2[0] + p3[0]) / 4, cy = (p0[1] + p1[1] + p2[1] + p3[1]) / 4;
  const grid = [];
  const tc = rayHit(shell, at(cx, cy), d), maxT = tc + 0.42; // bỏ tia chui quá sâu (gầm, hốc bánh)
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      let a = lerp(lerp(p0[0], p1[0], u), lerp(p3[0], p2[0], u), v);
      let b = lerp(lerp(p0[1], p1[1], u), lerp(p3[1], p2[1], u), v);
      let t = Infinity;
      for (let k = 0; k < 12; k++) {
        t = rayHit(shell, at(a, b), d);
        if (t < maxT) break;
        t = Infinity;
        a = lerp(a, cx, 0.12); b = lerp(b, cy, 0.12);
      }
      const o = at(a, b);
      grid.push(o.addScaledVector(d, (t < Infinity ? t : tc < Infinity ? tc : 20) - off));
    }
  }
  // chiều quay mặt: pháp tuyến hướng ngược tia chiếu
  const W = nu + 1;
  const n0 = V(0, 0, 0).subVectors(grid[nu], grid[0]).cross(V(0, 0, 0).subVectors(grid[nv * W + nu], grid[0]));
  const flip = n0.dot(d) > 0;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const k = j * W + i;
      const a = grid[k], b = grid[k + 1], c = grid[k + W + 1], e = grid[k + W];
      const ua = [i / nu, j / nv], ub = [(i + 1) / nu, j / nv], uc = [(i + 1) / nu, (j + 1) / nv], ue = [i / nu, (j + 1) / nv];
      if (flip) B.quad(a, e, c, b, part, col, group, [ua, ue, uc, ub]);
      else B.quad(a, b, c, e, part, col, group, [ua, ub, uc, ue]);
    }
  }
}
const rect = (cx, cy, w, h) => [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]];
// đối xứng trái-phải (đảo thứ tự góc để uv vẫn đọc đúng)
const mir = (p) => [[-p[1][0], p[1][1]], [-p[0][0], p[0][1]], [-p[3][0], p[3][1]], [-p[2][0], p[2][1]]];

// ---------------------------------------------------------------- bánh xe (tiện quanh trục X)
function wheel(B, { x, z, R, width, seg = 16, side, front, rimR = 0.66, far = false }) {
  const ring2 = (dx, r) => {
    const out = [];
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      out.push(V(x + side * dx, R + Math.cos(a) * r, z + Math.sin(a) * r));
    }
    return out;
  };
  B.ax = [x, R, z, front ? 2 : 1];
  const hw = width / 2;
  const q = (ra, rb, part, col) => {
    for (let i = 0; i < seg; i++) {
      const k = (i + 1) % seg;
      if (side > 0) B.quad(ra[i], ra[k], rb[k], rb[i], part, col);
      else B.quad(ra[i], rb[i], rb[k], ra[k], part, col);
    }
  };
  if (far) {
    const a = ring2(hw, R);
    const c = V(x + side * hw, R, z);
    for (let i = 0; i < seg; i++) {
      const k = (i + 1) % seg;
      if (side > 0) B.tri(c, a[i], a[k], P.TYRE, C_TYRE); else B.tri(c, a[k], a[i], P.TYRE, C_TYRE);
    }
    B.ax = null;
    return;
  }
  const t0 = ring2(-hw * 0.8, R * 0.98), t2 = ring2(hw * 0.82, R * 0.98), lip = ring2(hw * 0.93, R * rimR);
  const rimEdge = ring2(hw * 0.62, R * rimR * 0.9);
  q(t0, t2, P.TYRE, C_TYRE); q(t2, lip, P.TYRE, C_TYRE);
  q(lip, rimEdge, P.RIM, C_RIM);
  // mặt mâm: uv phẳng để shader vẽ chấu
  const c = V(x + side * hw * 0.78, R, z);
  const uvOf = (p) => [(p.z - z) / (R * rimR * 0.9), (p.y - R) / (R * rimR * 0.9)];
  for (let i = 0; i < seg; i++) {
    const k = (i + 1) % seg;
    const a = rimEdge[i], b = rimEdge[k];
    if (side > 0) B.tri(c, a, b, P.RIM, C_RIM, 0, [0, 0], uvOf(a), uvOf(b));
    else B.tri(c, b, a, P.RIM, C_RIM, 0, [0, 0], uvOf(b), uvOf(a));
  }
  B.ax = null;
}

// ---------------------------------------------------------------- vỏ xe 4 bánh (loft mặt cắt theo trục Z)
// s: { len, belt, top (đường nóc / nắp máy), w (nửa rộng), bot, tumble, axF, axR, R, arch,
//      side: [z0, z1] vùng kính hông, pillars: [[z0,z1]], glass: [[z0,z1]] vùng kính trên (lái, hậu) }
function profileAt(s, z) {
  const w = tab(s.w, z), belt = tab(s.belt, z), top = Math.max(tab(s.top, z), belt + 0.005);
  const yb = tab(s.bot, z);
  let yl = yb;
  for (const a of [s.axF, s.axR]) {
    const dz = z - a;
    if (Math.abs(dz) < s.arch) yl = Math.max(yl, s.R + Math.sqrt(s.arch * s.arch - dz * dz));
  }
  const inArch = yl > yb + 0.002;
  const wIn = Math.max(0.1, w - 0.32);
  const ymid = Math.min(belt - 0.1, Math.max(yl + 0.09, lerp(yb, belt, 0.56)));
  const sh = Math.max(ymid + 0.02, belt - 0.11);
  const g = clamp01((top - belt) / (s.roofH - belt)); // 0 = vai, 1 = nóc
  const wb = w - (s.shoulder ?? 0.06);
  const xAt = lerp(wb - 0.02, w - s.tumble, g);
  const k = smooth(0.02, 0.2, top - belt); // 0 = nắp capô/cốp, 1 = nhà kính
  const rr = s.roofR ?? 0.09;
  const dh = top - belt;
  const flat = [[wb - 0.03, belt + 0.006], [w - 0.17, belt + dh * 0.45], [w - 0.27, belt + dh * 0.8], [w * 0.4, top - 0.004]];
  const glass = [
    [wb - 0.022, belt + 0.022],
    [xAt, Math.max(belt + 0.03, top - rr)],
    [xAt - rr * 0.8, Math.max(belt + 0.035, top - rr * 0.32)],
    [(xAt - rr) * 0.62, top - 0.006],
  ];
  const pts = [
    [0, yb], [wIn, yb], [wIn, Math.max(yl, yb)], [w - 0.03, yl], [w, yl + (s.cladding ? 0.13 : 0.07)],
    [w + 0.008, ymid], [w - 0.012, sh], [wb, belt],
    ...flat.map((f, i) => [lerp(f[0], glass[i][0], k), lerp(f[1], glass[i][1], k)]),
    [0, top],
  ];
  return { pts, inArch, g: top - belt };
}

const inR = (list, z) => !!list && list.some(([a, b]) => z > a && z < b);

function carShell(B, s, { far = false } = {}) {
  const z0 = -s.len / 2, z1 = s.len / 2;
  let zs = [z0, z1];
  const keys = [];
  for (const t of [s.belt, s.top, s.w, s.bot]) for (const [z] of t) keys.push(z);
  for (const list of [s.pillars, s.glass, [s.side]]) if (list) for (const [a, b] of list) keys.push(a, b);
  if (far) {
    zs = [z0, z0 + 0.14, ...s.farZ, z1 - 0.14, z1];
  } else {
    for (const a of [s.axF, s.axR]) {
      const n = 6;
      for (let i = 0; i <= n; i++) zs.push(a - s.arch * Math.cos((i / n) * Math.PI) * 0.999);
      zs.push(a - s.arch - 0.004, a + s.arch + 0.004);
    }
    zs.push(...keys);
  }
  zs = zs.filter((z) => z >= z0 && z <= z1).sort((a, b) => a - b);
  const gap = s.len > 8 ? 0.06 : 0.045;
  const kept = [zs[0]];
  for (const z of zs) if (z - kept[kept.length - 1] > gap) kept.push(z);
  zs = kept;
  if (zs[zs.length - 1] < z1 - 1e-6) zs.push(z1);
  const idx = far ? [0, 3, 5, 7, 9, 11, 12] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const prof = zs.map((z) => profileAt(s, z));
  const at = (i, j, sx) => V(prof[i].pts[j][0] * sx, prof[i].pts[j][1], zs[i]);
  const low = s.cladding ? P.PLASTIC : P.PAINT; // ốp nhựa đen quanh chân xe
  const partOf = (j, z, arch, gh, cap) => {
    if (cap) {
      if (j <= 2) return P.PLASTIC;
      if (j === 3) return low;
      const glassCap = cap > 0 ? s.capGlassF : s.capGlassR;
      if (glassCap && j >= glassCap[0] && j <= glassCap[1]) return P.GLASS;
      return P.PAINT;
    }
    if (j <= 1) return P.PLASTIC;
    if (j === 2) return arch ? P.PLASTIC : low;
    if (j === 3) return s.sill === false ? P.PAINT : P.PLASTIC;
    if (j === 4) return P.PAINT;
    if (j <= 7) return P.PAINT;
    if (j === 8) {
      if (gh > 0.13 && z > s.side[0] && z < s.side[1]) return inR(s.pillars, z) ? -1 : P.GLASS;
      return P.PAINT;
    }
    if (j === 9) return P.PAINT;
    return inR(s.glass, z) ? P.GLASS : P.PAINT;
  };
  const col = (p) => (p === P.PLASTIC ? C_BLACK : p === -1 ? C_GLOSS : C_WHITE);
  for (let i = 0; i < zs.length - 1; i++) {
    const zm = (zs[i] + zs[i + 1]) / 2;
    const pm = profileAt(s, zm);
    for (let jj = 0; jj < idx.length - 1; jj++) {
      const j = idx[jj], j2 = idx[jj + 1];
      let part = partOf(far ? Math.max(j, j2 - 1) : j, zm, pm.inArch, pm.g, 0);
      if (far && j === 0) part = P.PLASTIC;
      const c = col(part);
      const pp = part < 0 ? P.PLASTIC : part;
      if (pp === P.GLASS) B.ax = s.driver;
      if (far && j === 0) continue; // gầm không nhìn thấy
      B.quad(at(i, j, 1), at(i, j2, 1), at(i + 1, j2, 1), at(i + 1, j, 1), pp, c);
      B.quad(at(i, j, -1), at(i + 1, j, -1), at(i + 1, j2, -1), at(i, j2, -1), pp, c);
      B.ax = null;
    }
  }
  // bịt đầu / đuôi
  const capIdx = far ? idx : [0, ...idx];
  for (const [i, sgn] of [[0, -1], [zs.length - 1, 1]]) {
    for (let jj = 0; jj < capIdx.length - 1; jj++) {
      const j = capIdx[jj], j2 = capIdx[jj + 1];
      const part = partOf(far ? Math.max(j, j2 - 1) : j, zs[i], false, 0, sgn);
      if (part === P.GLASS) B.ax = s.driver;
      const a = at(i, j, 1), b = at(i, j2, 1), c = at(i, j2, -1), d = at(i, j, -1);
      if (sgn > 0) B.quad(a, b, c, d, part, col(part)); else B.quad(d, c, b, a, part, col(part));
      B.ax = null;
    }
  }
}

function shellTris(B) { return Float32Array.from(B.pos); }

function addWheels(B, s, far) {
  const x = s.track, w = s.tyreW;
  for (const side of [-1, 1]) {
    wheel(B, { x: side * x, z: s.axF, R: s.R, width: w, side, front: true, far, seg: far ? 8 : s.wseg ?? 12, rimR: s.rimR ?? 0.66 });
    wheel(B, { x: side * (s.dual ? x - 0.04 : x), z: s.axR, R: s.R, width: s.dual ? w * 1.7 : w, side, front: false, far, seg: far ? 8 : s.wseg ?? 12, rimR: s.rimR ?? 0.66 });
  }
}

function mirrorsCar(B, z, y, w, big = 1) {
  for (const s of [-1, 1]) {
    const x = s * (w + 0.11 * big);
    loftRings(B, [
      ring(V(x - s * 0.085 * big, y, z), V(0, 0.045 * big, 0), V(0, 0, 0.035), 8, 0.7),
      ring(V(x, y + 0.01, z - 0.01), V(0, 0.068 * big, 0), V(0, 0, 0.055), 8, 0.6),
      ring(V(x + s * 0.075 * big, y + 0.015, z - 0.025), V(0, 0.048 * big, 0), V(0, 0, 0.03), 8, 0.7),
    ], P.PAINT, C_WHITE);
    tube(B, [V(s * (w - 0.08), y - 0.04, z + 0.01), V(x - s * 0.07 * big, y - 0.02, z)], [0.022, 0.022], 4, P.PLASTIC, C_BLACK, 0, false);
    // mặt gương nhìn về sau
    const a = x - 0.065 * big, b = x + 0.065 * big, zr = z - 0.072;
    B.quad(V(b, y - 0.035, zr), V(a, y - 0.035, zr), V(a, y + 0.045, zr), V(b, y + 0.045, zr), P.CHROME, C_CHROME);
  }
}

// ---------------------------------------------------------------- định nghĩa từng loại
const DEF = {};
{
  // Sedan hạng B
  const len = 4.43, R = 0.31, axF = 1.34, axR = -1.21;
  DEF.sedan = {
    len, wid: 1.73, hei: 1.48, R, axF, axR, arch: 0.375, track: 0.755, tyreW: 0.2, rimR: 0.68,
    roofH: 1.48, tumble: 0.27,
    belt: [[-2.215, 0.9], [-2.15, 1.0], [-1.95, 1.055], [-1.45, 1.045], [-0.3, 0.985], [0.75, 0.93], [1.05, 0.91], [1.6, 0.84], [2.05, 0.735], [2.215, 0.66]],
    top: [[-2.215, 0.93], [-2.14, 1.055], [-1.9, 1.105], [-1.55, 1.11], [-1.2, 1.265], [-0.88, 1.42], [-0.45, 1.48], [-0.05, 1.46], [0.22, 1.405], [0.62, 1.19], [1.06, 0.945], [1.6, 0.885], [2.05, 0.77], [2.215, 0.68]],
    w: [[-2.215, 0.66], [-2.17, 0.765], [-2.02, 0.835], [-1.6, 0.862], [1.45, 0.862], [1.88, 0.83], [2.1, 0.76], [2.215, 0.63]],
    bot: [[-2.215, 0.47], [-2.05, 0.33], [-1.7, 0.24], [1.8, 0.21], [2.1, 0.23], [2.215, 0.29]],
    side: [-1.2, 0.93], pillars: [[-0.2, -0.11], [-0.86, -0.81]], glass: [[0.22, 1.06], [-1.55, -0.88]],
    farZ: [-1.55, -0.88, -0.45, 0.22, 1.06, 1.7], driver: [0.37, 1.13, 0.0, 0],
  };
  // Hatchback điện cỡ nhỏ
  DEF.hatch = {
    len: 3.97, wid: 1.73, hei: 1.58, R: 0.32, axF: 1.25, axR: -1.26, arch: 0.39, track: 0.75, tyreW: 0.2, rimR: 0.7,
    roofH: 1.58, tumble: 0.25, cladding: true,
    belt: [[-1.985, 0.93], [-1.9, 1.04], [-1.4, 1.075], [-0.3, 1.02], [0.8, 0.965], [1.35, 0.89], [1.8, 0.79], [1.985, 0.68]],
    top: [[-1.985, 0.96], [-1.93, 1.12], [-1.78, 1.33], [-1.52, 1.505], [-0.8, 1.58], [-0.1, 1.555], [0.25, 1.49], [0.7, 1.24], [1.1, 0.99], [1.5, 0.915], [1.85, 0.815], [1.985, 0.7]],
    w: [[-1.985, 0.72], [-1.93, 0.81], [-1.75, 0.855], [-1.2, 0.868], [1.25, 0.862], [1.7, 0.83], [1.9, 0.76], [1.985, 0.64]],
    bot: [[-1.985, 0.45], [-1.85, 0.31], [-1.5, 0.25], [1.6, 0.23], [1.9, 0.25], [1.985, 0.32]],
    side: [-1.5, 0.98], pillars: [[-0.26, -0.16], [-1.14, -1.04]], glass: [[0.25, 1.1], [-1.9, -1.52]],
    capGlassR: null, farZ: [-1.78, -1.52, -0.6, 0.25, 1.1, 1.6], driver: [0.37, 1.18, 0.05, 0],
  };
  // SUV/CUV 5–7 chỗ
  DEF.suv = {
    len: 4.62, wid: 1.86, hei: 1.72, R: 0.365, axF: 1.41, axR: -1.33, arch: 0.45, track: 0.8, tyreW: 0.23, rimR: 0.68,
    roofH: 1.7, tumble: 0.25, cladding: true, roofR: 0.1,
    belt: [[-2.31, 1.02], [-2.23, 1.14], [-1.6, 1.17], [-0.3, 1.12], [0.8, 1.07], [1.5, 0.99], [2.1, 0.9], [2.31, 0.79]],
    top: [[-2.31, 1.05], [-2.27, 1.2], [-2.16, 1.45], [-1.98, 1.625], [-1.2, 1.7], [-0.2, 1.685], [0.2, 1.63], [0.68, 1.37], [1.12, 1.095], [1.6, 1.03], [2.12, 0.93], [2.31, 0.82]],
    w: [[-2.31, 0.76], [-2.26, 0.86], [-2.05, 0.915], [-1.4, 0.93], [1.4, 0.925], [1.95, 0.9], [2.2, 0.83], [2.31, 0.7]],
    bot: [[-2.31, 0.55], [-2.15, 0.38], [-1.8, 0.29], [1.9, 0.27], [2.2, 0.3], [2.31, 0.38]],
    side: [-1.9, 0.99], pillars: [[-0.24, -0.14], [-1.24, -1.14]], glass: [[0.2, 1.12], [-2.27, -1.98]],
    farZ: [-2.16, -1.98, -0.9, 0.2, 1.12, 1.9], driver: [0.4, 1.3, 0.05, 0],
  };
  // Minivan 16 chỗ (kiểu một khối)
  DEF.van = {
    len: 5.34, wid: 2.04, hei: 2.34, R: 0.345, axF: 1.78, axR: -1.42, arch: 0.43, track: 0.86, tyreW: 0.23, rimR: 0.62,
    roofH: 2.34, tumble: 0.17, cladding: true, roofR: 0.16, shoulder: 0.03,
    belt: [[-2.67, 1.16], [-2.6, 1.24], [1.5, 1.24], [2.0, 1.16], [2.45, 1.02], [2.67, 0.82]],
    top: [[-2.67, 2.16], [-2.57, 2.3], [-2.2, 2.34], [0.6, 2.34], [1.15, 2.22], [1.45, 2.02], [2.12, 1.22], [2.45, 1.08], [2.67, 0.85]],
    w: [[-2.67, 0.88], [-2.6, 0.97], [-2.4, 1.005], [1.7, 1.005], [2.3, 0.965], [2.55, 0.88], [2.67, 0.74]],
    bot: [[-2.67, 0.46], [-2.4, 0.34], [2.3, 0.32], [2.67, 0.4]],
    side: [-2.45, 1.95], pillars: [[-1.42, -1.33], [-0.2, -0.11], [0.98, 1.08]], glass: [[1.45, 2.14]],
    capGlassR: [8, 9], farZ: [-2.57, 0.6, 1.45, 2.12, 2.45], driver: [0.48, 1.62, 1.1, 0],
  };
  // Xe khách 45 chỗ
  DEF.bus = {
    len: 11.6, wid: 2.5, hei: 3.45, R: 0.5, axF: 3.55, axR: -2.55, arch: 0.62, track: 1.06, tyreW: 0.3, rimR: 0.6, wseg: 14,
    roofH: 3.4, tumble: 0.1, roofR: 0.2, shoulder: 0.012, sill: false,
    belt: [[-5.8, 1.52], [5.2, 1.52], [5.55, 1.36], [5.8, 1.24]],
    top: [[-5.8, 3.18], [-5.7, 3.34], [-5.35, 3.4], [5.0, 3.4], [5.45, 3.3], [5.68, 3.12], [5.8, 2.95]],
    w: [[-5.8, 1.1], [-5.73, 1.2], [-5.5, 1.245], [5.1, 1.245], [5.55, 1.19], [5.72, 1.1], [5.8, 0.98]],
    bot: [[-5.8, 0.55], [-5.6, 0.4], [5.5, 0.38], [5.8, 0.48]],
    side: [-5.1, 5.2], pillars: [[-3.72, -3.64], [-2.28, -2.2], [-0.84, -0.76], [0.6, 0.68], [2.04, 2.12], [3.48, 3.56], [4.6, 4.68]],
    glass: [], capGlassF: [7, 9], capGlassR: [8, 9], farZ: [-5.35, -2.0, 2.0, 5.0, 5.55], driver: [0.7, 2.05, 5.1, 0],
  };
}

// ---------------------------------------------------------------- mặt trước / sau / hông
const R4 = rect;
function seam(B, sh, dir, a, b, c, d, t = 0.014, n = 4) {
  // khe hở từ (a,b) tới (c,d) trong mặt phẳng chiếu
  const L = Math.hypot(c - a, d - b) || 1;
  const nx = (-(d - b) / L) * t * 0.5, ny = ((c - a) / L) * t * 0.5;
  decal(B, sh, dir, [[a - nx, b - ny], [c - nx, d - ny], [c + nx, d + ny], [a + nx, b + ny]], n, 1, P.PLASTIC, C_DARK, 0.007);
}
function archTrim(B, sh, s, width, part, col) {
  // ốp vòm bánh: dải cong theo vòm
  for (const az of [s.axF, s.axR]) {
    for (const [dir, side] of [['l', 1], ['r', -1]]) {
      const n = 6, r0 = s.arch + 0.004, r1 = s.arch + width;
      let prev = null;
      for (let i = 0; i <= n; i++) {
        const a = lerp(0.04, Math.PI - 0.04, i / n);
        const pt = [r0, r1].map((r) => {
          const z = az + Math.cos(a) * r, y = Math.max(tab(s.bot, z) + 0.02, s.R + Math.sin(a) * r);
          const t = rayHit(sh, DIRS[dir].at(z, y + (r === r0 ? 0.012 : 0)), DIRS[dir].d);
          const x = t < Infinity ? 20 - t : tab(s.w, z) - 0.03;
          return V(side * (x + 0.014), y, z);
        });
        if (prev) {
          if (side > 0) B.quad(prev[0], prev[1], pt[1], pt[0], part, col);
          else B.quad(pt[0], pt[1], prev[1], prev[0], part, col);
        }
        prev = pt;
      }
    }
  }
}
function sideDetails(B, sh, s, { doors, handles, strip = true }) {
  for (const [dir] of [['l'], ['r']]) {
    for (const z of doors) seam(B, sh, dir, z, tab(s.bot, z) + 0.17, z, tab(s.belt, z) - 0.015, 0.012, 3);
    for (const z of handles) decal(B, sh, dir, R4(z, tab(s.belt, z) - 0.12, 0.17, 0.035), 1, 1, P.CHROME, C_CHROME, 0.014);
    if (strip) decal(B, sh, dir, [[s.side[0], tab(s.belt, s.side[0]) - 0.008], [s.side[1], tab(s.belt, s.side[1]) - 0.008], [s.side[1], tab(s.belt, s.side[1]) + 0.014], [s.side[0], tab(s.belt, s.side[0]) + 0.014]], 5, 1, P.PLASTIC, C_DARK, 0.008);
  }
}
function lampPair(B, sh, dir, pts, nu, nv, part, off, group) {
  const o = off + 0.008, n = nu > 1 ? nu + 1 : nu;
  decal(B, sh, dir, pts, n, nv, part, C_WHITE, o, group);
  decal(B, sh, dir, mir(pts), n, nv, part, C_WHITE, o, group);
}
// xi-nhan: nhìn từ trước, bên +X (trái xe) nằm bên phải màn hình; nhìn từ sau thì ngược lại
function turns(B, sh, dir, cx, cy, w, h, off = 0.02) {
  decal(B, sh, dir, rect(cx, cy, w, h), 2, 1, P.TURN_L, C_WHITE, off + 0.01);
  decal(B, sh, dir, rect(-cx, cy, w, h), 2, 1, P.TURN_R, C_WHITE, off + 0.01);
}
function plate(B, sh, dir, y, w, h, part) {
  decal(B, sh, dir, rect(0, y, w + 0.03, h + 0.025), 4, 1, P.PLASTIC, C_DARK, 0.016);
  // đảo u ở mặt sau để chữ đọc đúng
  const p = rect(0, y, w, h);
  decal(B, sh, dir, dir === 'b' ? [p[1], p[0], p[3], p[2]] : p, 4, 1, part, C_WHITE, 0.022);
}

const BUILD = {
  sedan(B, s, sh) {
    // đầu xe
    decal(B, sh, 'f', R4(0, 0.535, 0.74, 0.15), 6, 2, P.PLASTIC, C_DARK);
    for (const y of [0.5, 0.56]) decal(B, sh, 'f', R4(0, y, 0.7, 0.012), 6, 1, P.CHROME, C_CHROME, 0.018);
    decal(B, sh, 'f', R4(0, 0.625, 0.8, 0.022), 6, 1, P.CHROME, C_CHROME, 0.018);
    decal(B, sh, 'f', [[-0.56, 0.3], [0.56, 0.3], [0.46, 0.41], [-0.46, 0.41]], 5, 1, P.PLASTIC, C_DARK);
    lampPair(B, sh, 'f', [[0.38, 0.585], [0.7, 0.615], [0.74, 0.725], [0.37, 0.668]], 4, 2, P.HEAD, 0.016);
    turns(B, sh, 'f', 0.65, 0.555, 0.16, 0.035);
    plate(B, sh, 'f', 0.42, 0.47, 0.105, P.PLATE);
    // đuôi xe: đèn hậu nằm ngang, cản, biển số, khe cốp
    lampPair(B, sh, 'b', [[-0.76, 0.83], [-0.36, 0.855], [-0.36, 0.965], [-0.75, 0.985]], 5, 2, P.TAIL, 0.018);
    turns(B, sh, 'b', 0.47, 0.885, 0.15, 0.036, 0.028);
    decal(B, sh, 'b', R4(0, 0.945, 0.68, 0.026), 6, 1, P.CHROME, C_CHROME, 0.016);
    plate(B, sh, 'b', 0.82, 0.34, 0.215, P.PLATE2);
    seam(B, sh, 'b', -0.73, 0.79, 0.73, 0.79, 0.012, 10);
    seam(B, sh, 'b', -0.56, 0.79, -0.6, 1.04, 0.012, 3);
    seam(B, sh, 'b', 0.56, 0.79, 0.6, 1.04, 0.012, 3);
    seam(B, sh, 'b', -0.8, 0.68, 0.8, 0.68, 0.01, 10);
    decal(B, sh, 'b', [[-0.66, 0.34], [0.66, 0.34], [0.72, 0.52], [-0.72, 0.52]], 8, 2, P.PLASTIC, C_BLACK);
    for (const x of [-0.56, 0.56]) decal(B, sh, 'b', R4(x, 0.565, 0.2, 0.035), 2, 1, P.MATTE, C_RED, 0.018);
    // đèn phanh trên cao trong kính hậu
    decal(B, sh, 't', R4(0, -0.93, 0.26, 0.05), 2, 1, P.TAIL, C_WHITE, 0.014);
    // gạt mưa + khe capô
    for (const x of [0.28, -0.22]) tube(B, [V(x + 0.22, 0.958, 1.05), V(x - 0.2, 0.99, 0.985)], [0.011, 0.008], 4, P.PLASTIC, C_DARK, 0, false);
    sideDetails(B, sh, s, { doors: [0.9, -0.16, -1.03], handles: [0.04, -0.82] });
    mirrorsCar(B, 0.86, 1.0, 0.83);
    box(B, 0, 1.5, -0.66, 0.045, 0.075, 0.2, P.PAINT, C_WHITE, 0, 0.35);
    box(B, 0, 1.55, -0.2, 0.34, 0.13, 0.17, P.SIGN, C_WHITE, G_TAXI, 0.82);
  },
  hatch(B, s, sh) {
    // mặt trước kín của xe điện + dải LED ngang
    decal(B, sh, 'f', R4(0, 0.675, 0.94, 0.03), 8, 1, P.HEAD, C_WHITE, 0.014);
    lampPair(B, sh, 'f', [[0.45, 0.56], [0.69, 0.565], [0.69, 0.645], [0.45, 0.635]], 3, 2, P.HEAD, 0.016);
    turns(B, sh, 'f', 0.6, 0.52, 0.17, 0.035);
    decal(B, sh, 'f', [[-0.6, 0.33], [0.6, 0.33], [0.46, 0.5], [-0.46, 0.5]], 6, 2, P.PLASTIC, C_DARK);
    plate(B, sh, 'f', 0.45, 0.46, 0.1, P.PLATE);
    lampPair(B, sh, 'b', [[-0.78, 0.9], [-0.56, 0.93], [-0.54, 1.09], [-0.73, 1.08]], 2, 3, P.TAIL, 0.018);
    decal(B, sh, 'b', R4(0, 1.025, 1.06, 0.035), 8, 1, P.TAIL, C_WHITE, 0.016);
    turns(B, sh, 'b', 0.64, 0.95, 0.12, 0.04, 0.028);
    plate(B, sh, 'b', 0.77, 0.34, 0.215, P.PLATE2);
    decal(B, sh, 'b', [[-0.72, 0.33], [0.72, 0.33], [0.78, 0.6], [-0.78, 0.6]], 8, 2, P.PLASTIC, C_BLACK);
    decal(B, sh, 'b', R4(0, 0.42, 0.7, 0.05), 6, 1, P.CHROME, C_CHROME, 0.018);
    seam(B, sh, 'b', -0.64, 0.64, 0.64, 0.64, 0.012, 10);
    seam(B, sh, 'b', -0.64, 0.64, -0.7, 1.12, 0.012, 4);
    seam(B, sh, 'b', 0.64, 0.64, 0.7, 1.12, 0.012, 4);
    box(B, 0, 1.53, -1.64, 1.0, 0.045, 0.24, P.PAINT, C_WHITE, 0, 0.82);
    box(B, 0, 1.5, -1.765, 0.24, 0.035, 0.03, P.TAIL, C_WHITE);
    tube(B, [V(-0.05, 1.19, -1.93), V(0.34, 1.23, -1.91)], [0.012, 0.009], 4, P.PLASTIC, C_DARK, 0, false);
    sideDetails(B, sh, s, { doors: [0.93, -0.21, -1.09], handles: [0.0, -0.93] });
    archTrim(B, sh, s, 0.055, P.PLASTIC, C_BLACK);
    mirrorsCar(B, 0.9, 1.04, 0.835);
    box(B, 0, 1.64, -0.3, 0.34, 0.13, 0.17, P.SIGN, C_WHITE, G_TAXI, 0.82);
  },
  suv(B, s, sh) {
    decal(B, sh, 'f', [[-0.4, 0.55], [0.4, 0.55], [0.47, 0.77], [-0.47, 0.77]], 6, 2, P.PLASTIC, C_DARK);
    for (const y of [0.6, 0.66, 0.72]) decal(B, sh, 'f', R4(0, y, 0.76, 0.016), 6, 1, P.CHROME, C_CHROME, 0.019);
    lampPair(B, sh, 'f', [[0.47, 0.7], [0.79, 0.71], [0.8, 0.825], [0.46, 0.785]], 4, 2, P.HEAD, 0.017);
    lampPair(B, sh, 'f', R4(0.66, 0.53, 0.14, 0.11), 2, 2, P.HEAD, 0.016);
    turns(B, sh, 'f', 0.66, 0.635, 0.2, 0.04);
    decal(B, sh, 'f', [[-0.66, 0.39], [0.66, 0.39], [0.52, 0.52], [-0.52, 0.52]], 6, 1, P.PLASTIC, C_DARK);
    decal(B, sh, 'f', R4(0, 0.405, 0.64, 0.04), 5, 1, P.CHROME, C_CHROME, 0.019);
    plate(B, sh, 'f', 0.515, 0.46, 0.1, P.PLATE);
    lampPair(B, sh, 'b', [[-0.84, 0.97], [-0.45, 1.01], [-0.45, 1.115], [-0.84, 1.14]], 5, 2, P.TAIL, 0.018);
    decal(B, sh, 'b', R4(0, 1.07, 0.9, 0.028), 8, 1, P.TAIL, C_WHITE, 0.016);
    turns(B, sh, 'b', 0.69, 1.025, 0.19, 0.035, 0.028);
    plate(B, sh, 'b', 0.88, 0.34, 0.215, P.PLATE2);
    decal(B, sh, 'b', [[-0.78, 0.4], [0.78, 0.4], [0.86, 0.7], [-0.86, 0.7]], 8, 2, P.PLASTIC, C_BLACK);
    decal(B, sh, 'b', [[-0.45, 0.43], [0.45, 0.43], [0.4, 0.52], [-0.4, 0.52]], 4, 1, P.CHROME, C_CHROME, 0.019);
    seam(B, sh, 'b', -0.72, 0.74, 0.72, 0.74, 0.012, 10);
    seam(B, sh, 'b', -0.72, 0.74, -0.78, 1.22, 0.012, 4);
    seam(B, sh, 'b', 0.72, 0.74, 0.78, 1.22, 0.012, 4);
    box(B, 0, 1.655, -2.07, 1.15, 0.05, 0.28, P.PAINT, C_WHITE, 0, 0.82);
    box(B, 0, 1.625, -2.215, 0.26, 0.035, 0.03, P.TAIL, C_WHITE);
    tube(B, [V(-0.05, 1.31, -2.245), V(0.4, 1.35, -2.23)], [0.013, 0.009], 4, P.PLASTIC, C_DARK, 0, false);
    for (const x of [-0.6, 0.6]) tube(B, [V(x, 1.66, 0.0), V(x, 1.75, -0.18), V(x, 1.755, -1.35), V(x, 1.69, -1.55)], [0.016, 0.022, 0.022, 0.016], 4, P.CHROME, C_ENGINE, 0, true);
    sideDetails(B, sh, s, { doors: [0.98, -0.19, -1.19], handles: [0.04, -0.98] });
    archTrim(B, sh, s, 0.065, P.PLASTIC, C_BLACK);
    mirrorsCar(B, 0.9, 1.16, 0.9, 1.1);
    box(B, 0, 1.77, -0.3, 0.34, 0.13, 0.17, P.SIGN, C_WHITE, G_TAXI, 0.82);
  },
  van(B, s, sh) {
    decal(B, sh, 'f', [[-0.48, 0.62], [0.48, 0.62], [0.55, 0.86], [-0.55, 0.86]], 6, 2, P.PLASTIC, C_DARK);
    for (const y of [0.68, 0.74, 0.8]) decal(B, sh, 'f', R4(0, y, 0.9, 0.02), 6, 1, P.CHROME, C_CHROME, 0.019);
    lampPair(B, sh, 'f', [[0.58, 0.72], [0.84, 0.75], [0.83, 0.95], [0.59, 0.89]], 3, 3, P.HEAD, 0.017);
    turns(B, sh, 'f', 0.72, 0.66, 0.2, 0.055);
    decal(B, sh, 'f', [[-0.7, 0.42], [0.7, 0.42], [0.58, 0.56], [-0.58, 0.56]], 6, 1, P.PLASTIC, C_DARK);
    plate(B, sh, 'f', 0.56, 0.47, 0.105, P.PLATE);
    lampPair(B, sh, 'b', [[-0.92, 0.78], [-0.76, 0.78], [-0.77, 1.38], [-0.92, 1.36]], 2, 5, P.TAIL, 0.018);
    turns(B, sh, 'b', 0.84, 0.86, 0.13, 0.09, 0.024);
    plate(B, sh, 'b', 0.86, 0.34, 0.215, P.PLATE2);
    decal(B, sh, 'b', [[-0.94, 0.4], [0.94, 0.4], [0.97, 0.62], [-0.97, 0.62]], 10, 2, P.PLASTIC, C_BLACK);
    seam(B, sh, 'b', -0.73, 0.68, -0.75, 2.2, 0.014, 8);
    seam(B, sh, 'b', 0.73, 0.68, 0.75, 2.2, 0.014, 8);
    seam(B, sh, 'b', -0.73, 0.68, 0.73, 0.68, 0.014, 10);
    decal(B, sh, 'b', R4(0, 1.08, 0.24, 0.05), 2, 1, P.PLASTIC, C_DARK, 0.02);
    box(B, 0, 2.245, -2.655, 0.3, 0.045, 0.04, P.TAIL, C_WHITE);
    tube(B, [V(-0.08, 1.36, -2.7), V(0.38, 1.42, -2.69)], [0.014, 0.01], 4, P.PLASTIC, C_DARK, 0, false);
    sideDetails(B, sh, s, { doors: [1.98, 0.93, -0.3, -1.45], handles: [1.13, -0.1] });
    for (const d of ['l', 'r']) seam(B, sh, d, -2.35, 1.14, -0.3, 1.14, 0.03, 8); // ray cửa lùa
    archTrim(B, sh, s, 0.055, P.PLASTIC, C_BLACK);
    mirrorsCar(B, 1.85, 1.4, 0.99, 1.35);
  },
  bus(B, s, sh) {
    // đầu: đèn, cản, biển số, bảng tuyến
    decal(B, sh, 'f', R4(0, 3.0, 1.3, 0.2), 4, 1, P.PLASTIC, C_DARK, 0.016);
    decal(B, sh, 'f', R4(0, 0.82, 1.1, 0.26), 6, 1, P.PLASTIC, C_DARK);
    lampPair(B, sh, 'f', [[0.66, 0.78], [1.02, 0.82], [1.0, 1.06], [0.65, 1.0]], 4, 3, P.HEAD, 0.017);
    turns(B, sh, 'f', 0.86, 0.69, 0.3, 0.08);
    plate(B, sh, 'f', 0.6, 0.47, 0.105, P.PLATE);
    for (const x of [-0.5, 0.5]) tube(B, [V(x - 0.4, 1.42, 5.83), V(x + 0.15, 2.0, 5.83)], [0.018, 0.013], 4, P.PLASTIC, C_DARK, 0, false);
    // đuôi: cụm đèn dọc, khoang máy có khe gió
    lampPair(B, sh, 'b', [[-1.06, 0.95], [-0.88, 0.95], [-0.88, 1.62], [-1.06, 1.62]], 2, 6, P.TAIL, 0.018);
    turns(B, sh, 'b', 0.97, 0.83, 0.18, 0.14, 0.024);
    decal(B, sh, 'b', R4(0, 1.18, 1.44, 0.6), 6, 2, P.PLASTIC, C_BLACK);
    for (let i = 0; i < 6; i++) decal(B, sh, 'b', R4(0, 0.95 + i * 0.09, 1.34, 0.028), 6, 1, P.PLASTIC, C_DARK, 0.018);
    plate(B, sh, 'b', 0.7, 0.34, 0.215, P.PLATE2);
    decal(B, sh, 'b', R4(0, 0.5, 2.1, 0.14), 8, 1, P.PLASTIC, C_BLACK);
    seam(B, sh, 'b', -0.82, 0.88, -0.82, 1.56, 0.014, 4);
    seam(B, sh, 'b', 0.82, 0.88, 0.82, 1.56, 0.014, 4);
    lampPair(B, sh, 'b', R4(0.86, 3.2, 0.2, 0.06), 2, 1, P.TAIL, 0.018);
    // hông: dải trang trí, khoang hành lý, cửa lên xuống (bên phải xe)
    for (const d of ['l', 'r']) {
      decal(B, sh, d, [[-5.5, 1.3], [5.3, 1.06], [5.3, 1.17], [-5.5, 1.41]], 9, 1, P.COAT, C_STRIPE, 0.01);
      decal(B, sh, d, [[-5.5, 1.19], [5.3, 0.96], [5.3, 1.02], [-5.5, 1.25]], 9, 1, P.COAT, C_WHITE, 0.01);
      for (const z of [-1.5, -0.35, 0.8, 1.95, 2.85]) seam(B, sh, d, z, 0.55, z, 1.08, 0.018, 3);
      seam(B, sh, d, -1.5, 1.08, 2.85, 1.08, 0.016, 10);
      seam(B, sh, d, -5.3, 0.9, -3.3, 0.9, 0.016, 5);
    }
    decal(B, sh, 'r', R4(4.62, 1.5, 0.86, 2.0), 3, 6, P.GLASS, C_WHITE, 0.014);
    for (const z of [4.19, 4.62, 5.05]) seam(B, sh, 'r', z, 0.5, z, 2.5, 0.035, 6);
    // nóc: giàn lạnh
    loftRings(B, [
      ring(V(0, 3.42, -2.7), V(0.82, 0, 0), V(0, 0.05, 0), 10, 0.4),
      ring(V(0, 3.45, -2.4), V(0.95, 0, 0), V(0, 0.13, 0), 10, 0.4),
      ring(V(0, 3.45, 1.4), V(0.95, 0, 0), V(0, 0.13, 0), 10, 0.4),
      ring(V(0, 3.42, 1.9), V(0.78, 0, 0), V(0, 0.05, 0), 10, 0.4),
    ], P.COAT, C_WHITE);
    // gương "râu" trước xe
    for (const x of [-1, 1]) {
      tube(B, [V(x * 1.12, 2.95, 5.6), V(x * 1.34, 2.9, 5.98), V(x * 1.36, 2.55, 6.02)], [0.035, 0.03, 0.028], 6, P.PLASTIC, C_BLACK);
      box(B, x * 1.36, 2.3, 6.02, 0.2, 0.46, 0.12, P.PLASTIC, C_BLACK, 0, 0.8);
    }
    archTrim(B, sh, s, 0.08, P.PLASTIC, C_BLACK);
  },
};

function farLamps(B, sh, s) {
  const h = s.hei;
  const ty = s.len > 8 ? 1.3 : h > 2 ? 1.1 : h * 0.62;
  const tx = tab(s.w, -s.len / 2 + 0.1) - 0.2;
  lampPair(B, sh, 'b', rect(tx, ty, 0.3, s.len > 8 ? 0.5 : 0.13), 1, 1, P.TAIL, 0.03);
  lampPair(B, sh, 'f', rect(tx - 0.05, s.len > 8 ? 0.95 : h * 0.45, 0.3, 0.12), 1, 1, P.HEAD, 0.03);
  turns(B, sh, 'b', tx, ty - (s.len > 8 ? 0.36 : 0.12), 0.2, 0.08, 0.035);
}

function makeCar(type, far) {
  const s = DEF[type];
  const B = new Builder();
  carShell(B, s, { far });
  const sh = shellTris(B);
  if (far) farLamps(B, sh, s); else BUILD[type](B, s, sh);
  if (!far) {
    const y = tab(s.bot, s.axR - s.arch) + 0.02, z = -s.len / 2 + 0.2, z2 = s.axR - s.R * 0.6;
    box(B, 0, y + 0.08, (z + z2) / 2, (s.track - s.tyreW) * 2 - 0.02, 0.18, z2 - z, P.PLASTIC, C_DARK);
    if (type !== 'hatch') tube(B, [V(-s.track * 0.62, y, z + 0.12), V(-s.track * 0.62, y, z - 0.13)], [0.035, 0.038], 6, P.CHROME, C_ENGINE);
  }
  addWheels(B, s, far);
  return B.build(36);
}

// ---------------------------------------------------------------- tải nhẹ thùng kín
const TRUCK = { len: 5.0, wid: 1.9, hei: 2.68, R: 0.34, axF: 1.72, axR: -1.02, arch: 0.42, track: 0.77, tyreW: 0.2 };
const TRUCK_CAB = {
  len: 1.7, R: 0.34, axF: 0.02, axR: -99, arch: 0.42, roofH: 2.18, tumble: 0.13, roofR: 0.14, shoulder: 0.025, sill: false,
  belt: [[-0.85, 1.32], [0.62, 1.32], [0.85, 1.2]],
  top: [[-0.85, 2.12], [-0.75, 2.18], [0.25, 2.18], [0.45, 2.08], [0.78, 1.45], [0.85, 1.22]],
  w: [[-0.85, 0.9], [-0.78, 0.93], [0.6, 0.93], [0.78, 0.89], [0.85, 0.8]],
  bot: [[-0.85, 0.5], [0.65, 0.48], [0.85, 0.55]],
  side: [-0.7, 0.72], pillars: [[-0.26, -0.18]], glass: [[0.45, 0.8]], farZ: [0.25, 0.45, 0.78], driver: [0.46, 1.66, 1.7, 0],
};

function makeTruck(far) {
  const s = TRUCK, B = new Builder();
  const cz = 1.65; // tâm cabin
  // cabin dựng quanh gốc riêng rồi dời tới đầu xe
  const cab = new Builder();
  const cs = { ...TRUCK_CAB, axF: s.axF - cz, driver: [s.track * 0.6, 1.66, 1.7 - cz, 0] };
  carShell(cab, cs, { far });
  const sh = shellTris(cab);
  if (!far) {
    decal(cab, sh, 'f', rect(0, 0.93, 1.2, 0.24), 6, 2, P.PLASTIC, C_DARK);
    for (const y of [0.88, 0.95]) decal(cab, sh, 'f', rect(0, y, 1.1, 0.022), 6, 1, P.CHROME, C_CHROME, 0.019);
    lampPair(cab, sh, 'f', [[0.64, 0.82], [0.82, 0.83], [0.82, 1.06], [0.64, 1.05]], 2, 2, P.HEAD, 0.017);
    turns(cab, sh, 'f', 0.73, 1.12, 0.17, 0.06);
    decal(cab, sh, 'f', rect(0, 0.62, 1.66, 0.2), 8, 1, P.PLASTIC, C_BLACK);
    plate(cab, sh, 'f', 0.65, 0.47, 0.105, P.PLATE);
    for (const d of ['l', 'r']) {
      for (const z of [0.66, -0.55]) seam(cab, sh, d, z, 0.72, z, 1.3, 0.014, 3);
      decal(cab, sh, d, rect(-0.34, 1.19, 0.17, 0.035), 1, 1, P.PLASTIC, C_DARK);
    }
    for (const x of [-0.45, 0.35]) tube(cab, [V(x - 0.16, 1.4, 0.842), V(x + 0.26, 1.52, 0.79)], [0.012, 0.009], 4, P.PLASTIC, C_DARK, 0, false);
    archTrim(cab, sh, { ...cs, axR: cs.axF }, 0.05, P.PLASTIC, C_BLACK);
    for (const x of [-1, 1]) {
      tube(cab, [V(x * 0.9, 1.3, 0.62), V(x * 1.08, 1.36, 0.74), V(x * 1.08, 1.82, 0.72), V(x * 0.88, 1.9, 0.58)], [0.018, 0.018, 0.018, 0.018], 5, P.PLASTIC, C_BLACK, 0, false);
      box(cab, x * 1.09, 1.55, 0.74, 0.12, 0.34, 0.09, P.PLASTIC, C_BLACK, 0, 0.8);
    }
  }
  for (let i = 0; i < cab.pos.length; i += 3) { cab.pos[i + 2] += cz; if (cab.axis[(i / 3) * 4 + 3] === 0 && cab.info[(i / 3) * 2] === P.GLASS) cab.axis[(i / 3) * 4 + 2] += cz; }
  for (const k of ['pos', 'uv', 'info', 'col', 'axis']) for (const v of cab[k]) B[k].push(v);
  // thùng kín: vỏ bo cạnh
  const bx = 0.95, y0 = 0.82, y1 = 2.68, za = -2.5, zb = 0.72;
  const sect = (z, k) => ring(V(0, (y0 + y1) / 2, z), V(bx * k, 0, 0), V(0, ((y1 - y0) / 2) * k, 0), far ? 8 : 20, far ? 0.25 : 0.12);
  loftRings(B, far ? [sect(za, 1), sect(zb, 1)] : [sect(za, 0.985), sect(za + 0.035, 1), sect(zb - 0.035, 1), sect(zb, 0.985)], P.COAT, C_WHITE);
  const flat = (cx, cy, w, h, part, col, z) => B.quad(V(cx + w / 2, cy - h / 2, z), V(cx - w / 2, cy - h / 2, z), V(cx - w / 2, cy + h / 2, z), V(cx + w / 2, cy + h / 2, z), part, col, 0, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  const zr = za - 0.012;
  flat(0.68, 0.66, 0.3, 0.14, P.TAIL, C_WHITE, far ? za - 0.03 : za - 0.075);
  flat(-0.68, 0.66, 0.3, 0.14, P.TAIL, C_WHITE, far ? za - 0.03 : za - 0.075);
  flat(0.44, 0.66, 0.13, 0.12, P.TURN_L, C_WHITE, far ? za - 0.03 : za - 0.075);
  flat(-0.44, 0.66, 0.13, 0.12, P.TURN_R, C_WHITE, far ? za - 0.03 : za - 0.075);
  if (!far) {
    for (const x of [-1, 1]) box(B, x * 0.6, 0.66, za - 0.04, 0.5, 0.18, 0.06, P.PLASTIC, C_BLACK);
    // cửa thùng sau: khe, bản lề, thanh khoá
    for (const x of [-0.89, 0, 0.89]) flat(x, 1.75, 0.018, 1.74, P.PLASTIC, C_DARK, zr);
    for (const y of [0.9, 2.6]) flat(0, y, 1.8, 0.018, P.PLASTIC, C_DARK, zr);
    for (const x of [-0.45, -0.12, 0.12, 0.45]) box(B, x, 1.75, za - 0.025, 0.022, 1.68, 0.025, P.CHROME, C_CHROME);
    for (const x of [-0.87, 0.87]) for (const y of [1.15, 1.75, 2.35]) box(B, x, y, za - 0.02, 0.09, 0.05, 0.025, P.CHROME, C_CHROME);
    for (const x of [-0.29, 0.29]) box(B, x, 1.35, za - 0.04, 0.26, 0.028, 0.025, P.CHROME, C_CHROME);
    // hông thùng: gân dưới và nẹp trên
    for (const x of [-1, 1]) {
      box(B, x * (bx + 0.006), 0.9, (za + zb) / 2, 0.02, 0.09, zb - za - 0.06, P.CHROME, C_ENGINE);
      box(B, x * (bx + 0.004), 2.6, (za + zb) / 2, 0.014, 0.05, zb - za - 0.06, P.CHROME, C_ENGINE);
      box(B, x * 0.78, 0.53, 0.3, 0.14, 0.3, 0.75, P.PLASTIC, C_BLACK, 0, 0.9); // bình dầu / hộp đồ
      box(B, x * 0.78, 0.45, -1.5, 0.3, 0.42, 0.025, P.PLASTIC, C_MUD); // chắn bùn
      box(B, x * 0.8, 0.77, -1.02, 0.34, 0.035, 0.8, P.PLASTIC, C_BLACK);
    }
    box(B, 0, 0.46, za + 0.01, 1.7, 0.08, 0.09, P.PLASTIC, C_BLACK); // cản chui
    for (const x of [-0.55, 0.55]) box(B, x, 0.6, za + 0.02, 0.07, 0.28, 0.07, P.PLASTIC, C_BLACK);
    // biển số sau
    const zp = za - 0.085;
    box(B, 0, 0.63, za - 0.05, 0.38, 0.25, 0.05, P.PLASTIC, C_DARK);
    B.quad(V(0.17, 0.52, zp), V(-0.17, 0.52, zp), V(-0.17, 0.74, zp), V(0.17, 0.74, zp), P.PLATE2, C_WHITE, 0, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
  // khung gầm
  for (const x of [-0.42, 0.42]) box(B, x, 0.66, -0.5, 0.11, 0.22, 3.9, P.PLASTIC, C_DARK);
  addWheels(B, { ...s, dual: true, rimR: 0.6, wseg: 14 }, far);
  return B.build(36);
}

// ---------------------------------------------------------------- xe hai bánh
const BIKE = { R: 0.265, zf: 0.66, zr: -0.62 };

function twoWheel(B, z, front, far, spokes) {
  const { R } = BIKE;
  const seg = far ? 6 : 10;
  B.ax = [0, R, z, front ? 2 : 1];
  const circle = (x, r) => {
    const out = [];
    for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2; out.push(V(x, R + Math.cos(a) * r, z + Math.sin(a) * r)); }
    return out;
  };
  const q = (ra, rb, part, col) => { for (let i = 0; i < seg; i++) { const k = (i + 1) % seg; B.quad(ra[i], ra[k], rb[k], rb[i], part, col); } };
  if (far) {
    for (const s of [1, -1]) {
      const a = circle(s * 0.045, R), c = V(s * 0.045, R, z);
      for (let i = 0; i < seg; i++) { const k = (i + 1) % seg; if (s > 0) B.tri(c, a[i], a[k], P.TYRE, C_TYRE); else B.tri(c, a[k], a[i], P.TYRE, C_TYRE); }
    }
    B.ax = null;
    return;
  }
  const li = circle(-0.03, R * 0.7), tl = circle(-0.056, R * 0.95), tr = circle(0.056, R * 0.95), ri = circle(0.03, R * 0.7);
  q(li, tl, P.TYRE, C_TYRE); q(tl, tr, P.TYRE, C_TYRE); q(tr, ri, P.TYRE, C_TYRE);
  // mâm đúc 2 mặt, uv phẳng để shader vẽ chấu
  for (const s of [1, -1]) {
    const e = s > 0 ? ri : li, c = V(s * 0.04, R, z);
    const uvOf = (p) => [((p.z - z) / (R * 0.7)) * (spokes || 1), (p.y - R) / (R * 0.7)];
    for (let i = 0; i < seg; i++) {
      const k = (i + 1) % seg;
      if (s > 0) B.tri(c, e[i], e[k], P.RIM, C_ENGINE, 0, [0, 0], uvOf(e[i]), uvOf(e[k]));
      else B.tri(c, e[k], e[i], P.RIM, C_ENGINE, 0, [0, 0], uvOf(e[k]), uvOf(e[i]));
    }
  }
  B.ax = null;
}

// khối vỏ xe máy: các mặt cắt dọc trục Z [z, y0, y1, nửa rộng, x bù]
function shellZ(B, list, part, col, n = 10, e = 0.6) {
  loftRings(B, list.map(([z, y0, y1, w]) => ring(V(0, (y0 + y1) / 2, z), V(w, 0, 0), V(0, (y1 - y0) / 2, 0), n, e)), part, col);
}
// khối dựng theo chiều cao [y, z giữa, nửa dày, nửa rộng]
function shellY(B, list, part, col, n = 10, e = 0.6) {
  loftRings(B, list.map(([y, z, d, w]) => ring(V(0, y, z), V(w, 0, 0), V(0, 0, d), n, e)), part, col);
}

// nội suy trơn (Catmull-Rom) giữa các mặt cắt để vỏ xe cong đều, không gãy khúc
function muot(rows, k) {
  if (GIAM < 1) k = Math.max(1, Math.round(k * 0.5));
  const out = [], at = (i) => rows[Math.max(0, Math.min(rows.length - 1, i))];
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < k; j++) {
    const t = j / k, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    out.push(b.map((_, q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t)));
  }
  out.push(rows[rows.length - 1]); return out;
}

// bánh xe máy nhìn gần: lốp bo tròn có rãnh, vành, đĩa phanh / tang trống, moay-ơ
function banhXe(B, z, front) {
  const { R } = BIKE, S = GIAM < 1 ? 14 : 26, w = front ? 0.044 : 0.05;
  B.ax = [0, R, z, front ? 2 : 1];
  const vong = (x, r) => Array.from({ length: S }, (_, i) => { const a = (i / S) * Math.PI * 2; return V(x, R + Math.cos(a) * r, z + Math.sin(a) * r); });
  const noi = (a, b, part, col) => { for (let i = 0; i < S; i++) { const k = (i + 1) % S; B.quad(a[i], a[k], b[k], b[i], part, col); } };
  const mat = [[-w * 0.72, 0.7], [-w * 1.05, 0.82], [-w * 0.92, 0.935], [-w * 0.45, 0.99], [0, 1], [w * 0.45, 0.99], [w * 0.92, 0.935], [w * 1.05, 0.82], [w * 0.72, 0.7]].map(([x, r]) => vong(x, R * r));
  for (let i = 0; i < mat.length - 1; i++) noi(mat[i], mat[i + 1], P.TYRE, C_TYRE);
  for (const s of [1, -1]) {
    const e = mat[s > 0 ? mat.length - 1 : 0], c = V(s * w * 0.62, R, z), uvOf = (p) => [(p.z - z) / (R * 0.7), (p.y - R) / (R * 0.7)];
    for (let i = 0; i < S; i++) { const k = (i + 1) % S; if (s > 0) B.tri(c, e[i], e[k], P.RIM, C_RIM, 0, [0, 0], uvOf(e[i]), uvOf(e[k])); else B.tri(c, e[k], e[i], P.RIM, C_RIM, 0, [0, 0], uvOf(e[k]), uvOf(e[i])); }
    tube(B, [V(s * w * 0.5, R, z), V(s * w * 1.35, R, z)], [0.036, 0.028], 12, P.CHROME, C_ENGINE);
  }
  if (front) tube(B, [V(0.054, R, z), V(0.058, R, z)], [0.105, 0.105], 24, P.CHROME, C_CHROME); // đĩa phanh trước
  else tube(B, [V(-0.05, R, z), V(-0.066, R, z)], [0.075, 0.07], 18, P.CHROME, C_ENGINE);
  B.ax = null;
}

// Xe tay ga nhìn gần (dáng Vision / Air Blade): vỏ cong trơn, nẹp đen, cụm đèn, gương, sàn, máy, pô có ốp chắn nóng
function xeGa(B, parked) {
  const { R, zf, zr } = BIKE, sY = 0.765;
  banhXe(B, zf, true); banhXe(B, zr, false);
  // sườn sau sơn màu, phía dưới ốp nhựa đen
  shellZ(B, muot([[-0.9, 0.655, 0.715, 0.045], [-0.8, 0.58, 0.752, 0.1], [-0.62, 0.5, 0.768, 0.155], [-0.42, 0.44, 0.768, 0.18], [-0.22, 0.42, 0.76, 0.172], [-0.06, 0.42, 0.72, 0.15], [0.02, 0.44, 0.64, 0.125]], 3), P.PAINT, C_WHITE, 18, 0.72);
  shellZ(B, muot([[-0.6, 0.4, 0.52, 0.12], [-0.4, 0.34, 0.5, 0.168], [-0.2, 0.3, 0.5, 0.166], [0, 0.26, 0.46, 0.15], [0.1, 0.26, 0.4, 0.14]], 3), P.PLASTIC, C_BLACK, 14, 0.6);
  // nẹp bạc chạy dọc sườn
  for (const x of [-1, 1]) tube(B, muot([[-0.03, 0.56, 0.158], [-0.25, 0.575, 0.181], [-0.5, 0.63, 0.172], [-0.76, 0.69, 0.112]], 4).map(([z, y, w]) => V(x * w, y, z)), muot([[0.004], [0.007], [0.007], [0.003]], 4).map(([r]) => [r * 0.6, r]), 5, P.CHROME, C_CHROME);
  // yên hai tầng, chỉ khâu
  shellZ(B, muot([[-0.72, sY + 0.012, sY + 0.05, 0.07], [-0.62, sY - 0.01, sY + 0.083, 0.118], [-0.46, sY - 0.015, sY + 0.088, 0.135], [-0.36, sY - 0.02, sY + 0.062, 0.138], [-0.2, sY - 0.025, sY + 0.05, 0.138], [-0.04, sY - 0.03, sY + 0.05, 0.112], [0.045, sY - 0.045, sY + 0.02, 0.07]], 3), P.MATTE, C_SEAT, 16, 0.62);
  // sàn để chân + thảm cao su gân
  shellZ(B, muot([[0.0, 0.25, 0.37, 0.155], [0.2, 0.245, 0.35, 0.185], [0.36, 0.26, 0.37, 0.165], [0.46, 0.3, 0.42, 0.12]], 3), P.PLASTIC, C_BLACK, 14, 0.42);
  for (let i = 0; i < 6; i++) box(B, 0, 0.353, 0.08 + i * 0.045, 0.27, 0.008, 0.016, P.MATTE, C_DARK);
  for (const x of [-1, 1]) tube(B, muot([[-0.02, 0.33, 0.158], [0.2, 0.315, 0.19], [0.38, 0.34, 0.165]], 4).map(([z, y, w]) => V(x * w, y, z)), Array(9).fill([0.012, 0.022]), 6, P.PAINT, C_WHITE);
  // yếm trước: mặt sơn cong, mặt trong đen có hộc đồ
  shellY(B, muot([[0.3, 0.435, 0.045, 0.1], [0.4, 0.465, 0.06, 0.165], [0.54, 0.505, 0.068, 0.212], [0.7, 0.53, 0.07, 0.226], [0.84, 0.515, 0.062, 0.195], [0.95, 0.475, 0.05, 0.12], [1.0, 0.45, 0.03, 0.07]], 3), P.PAINT, C_WHITE, 20, 0.7);
  shellY(B, muot([[0.34, 0.39, 0.02, 0.1], [0.55, 0.43, 0.03, 0.175], [0.75, 0.455, 0.03, 0.185], [0.93, 0.425, 0.025, 0.1]], 3), P.PLASTIC, C_BLACK, 14, 0.6);
  shellY(B, muot([[0.52, 0.562, 0.02, 0.05], [0.66, 0.59, 0.022, 0.085], [0.78, 0.582, 0.02, 0.06]], 3), P.PLASTIC, C_GLOSS, 14, 0.8); // mặt nạ đen bóng
  box(B, 0, 0.7, 0.614, 0.05, 0.012, 0.006, P.CHROME, C_CHROME); // logo
  for (const x of [-1, 1]) { // đèn xi-nhan + dải đèn ngày trên yếm
    const part = x > 0 ? P.TURN_L : P.TURN_R;
    ellipsoid(B, V(x * 0.15, 0.79, 0.555), 0.038, 0.05, 0.022, 12, 6, part, C_WHITE);
    tube(B, [V(x * 0.075, 0.72, 0.598), V(x * 0.13, 0.76, 0.583), V(x * 0.185, 0.835, 0.54)], [0.007, 0.009, 0.004], 6, P.HEAD, C_WHITE);
  }
  // chắn bùn trước, phuộc, ngàm phanh
  B.ax = [0, R, zf, 3];
  const chan = (z, a0, a1, r, w, part, k) => loftRings(B, Array.from({ length: 11 }, (_, i) => { const u = i / 10, a = lerp(a0, a1, u), m = 0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, u * 1.15 + 0.12)); return ring(V(0, R + Math.cos(a) * r, z + Math.sin(a) * r), V(w * m, 0, 0), V(0, Math.cos(a) * k, Math.sin(a) * k), 12, 0.7); }), part, part === P.PAINT ? C_WHITE : C_BLACK);
  chan(zf, -0.95, 1.12, R + 0.045, 0.07, P.PAINT, 0.03);
  for (const x of [-0.078, 0.078]) { tube(B, [V(x, R - 0.02, zf), V(x, R + 0.16, zf - 0.035)], [0.026, 0.026], 9, P.PLASTIC, C_DARK); tube(B, [V(x, R + 0.15, zf - 0.033), V(x * 0.95, 0.66, 0.545)], [0.018, 0.018], 9, P.CHROME, C_CHROME, 0, false); }
  box(B, 0.07, R + 0.09, zf - 0.075, 0.03, 0.075, 0.04, P.CHROME, C_ENGINE);
  // đầu xe: ốp ghi-đông, đèn pha, mặt đồng hồ
  shellZ(B, muot([[0.33, 0.965, 1.055, 0.07], [0.42, 0.93, 1.09, 0.125], [0.5, 0.92, 1.085, 0.128], [0.57, 0.93, 1.05, 0.1], [0.605, 0.955, 1.015, 0.06]], 3), P.PAINT, C_WHITE, 18, 0.75);
  shellZ(B, [[0.555, 0.93, 1.03, 0.088], [0.6, 0.938, 1.022, 0.08], [0.617, 0.955, 1.005, 0.06]], P.HEAD, C_WHITE, 16, 0.75);
  shellZ(B, [[0.35, 1.05, 1.085, 0.06], [0.42, 1.07, 1.105, 0.075], [0.47, 1.075, 1.1, 0.05]], P.PLASTIC, C_GLOSS, 12, 0.7);
  for (const x of [-1, 1]) {
    tube(B, [V(x * 0.1, 1.015, 0.43), V(x * 0.22, 1.03, 0.41)], [0.024, 0.017], 9, P.PLASTIC, C_BLACK);
    tube(B, [V(x * 0.22, 1.03, 0.41), V(x * 0.245, 1.029, 0.406), V(x * 0.36, 1.02, 0.383)], [0.026, 0.017, 0.017], 10, P.MATTE, C_BLACK);
    tube(B, [V(x * 0.36, 1.02, 0.383), V(x * 0.375, 1.019, 0.38)], [0.02, 0.018], 10, P.CHROME, C_ENGINE);
    tube(B, [V(x * 0.19, 1.035, 0.45), V(x * 0.27, 1.02, 0.465), V(x * 0.355, 1.005, 0.445)], [0.008, 0.007, 0.006], 6, P.CHROME, C_CHROME); // tay phanh
    tube(B, [V(x * 0.185, 1.045, 0.425), V(x * 0.22, 1.13, 0.43), V(x * 0.3, 1.185, 0.42)], [0.007, 0.0065, 0.006], 6, P.PLASTIC, C_BLACK, 0, false);
    loftRings(B, [ring(V(x * 0.33, 1.2, 0.44), V(0.03, 0, 0), V(0, 0.022, 0), 16, 0.8), ring(V(x * 0.33, 1.2, 0.428), V(0.066, 0, 0), V(0, 0.043, 0), 16, 0.8), ring(V(x * 0.33, 1.2, 0.41), V(0.068, 0, 0), V(0, 0.045, 0), 16, 0.8)], P.PLASTIC, C_BLACK, 0, true, false);
    loftRings(B, [ring(V(x * 0.33, 1.2, 0.4105), V(0.062, 0, 0), V(0, 0.039, 0), 16, 0.8), ring(V(x * 0.33, 1.2, 0.409), V(0.062, 0, 0), V(0, 0.039, 0), 16, 0.8)], P.CHROME, C_CHROME);
    // xi-nhan sau liền cụm đèn hậu
    ellipsoid(B, V(x * 0.088, 0.672, -0.868), 0.034, 0.026, 0.026, 10, 5, x > 0 ? P.TURN_L : P.TURN_R, C_WHITE);
    // gác chân sau
    tube(B, [V(x * 0.15, 0.4, -0.27), V(x * 0.235, 0.4, -0.29)], [0.017, 0.015], 8, P.MATTE, C_BLACK);
  }
  B.ax = null;
  shellZ(B, [[-0.925, 0.66, 0.7, 0.045], [-0.9, 0.645, 0.715, 0.062], [-0.86, 0.64, 0.72, 0.07]], P.TAIL, C_WHITE, 14, 0.75);
  tube(B, muot([[-0.135, sY + 0.0, -0.56], [-0.128, sY + 0.05, -0.72], [-0.07, sY + 0.068, -0.82], [0, sY + 0.07, -0.835], [0.07, sY + 0.068, -0.82], [0.128, sY + 0.05, -0.72], [0.135, sY + 0.0, -0.56]], 3).map((p) => V(...p)), Array(19).fill(0.013), 8, P.CHROME, C_ENGINE);
  chan(zr, -1.05, 0.25, R + 0.06, 0.08, P.PLASTIC, 0.022);
  tube(B, [V(0, 0.62, -0.86), V(0, 0.52, -0.935), V(0, 0.4, -0.985)], [[0.06, 0.016], [0.085, 0.01], [0.075, 0.007]], 10, P.PLASTIC, C_BLACK);
  { const a = V(0.095, 0.425, -0.985), b = V(-0.095, 0.425, -0.985), c = V(-0.095, 0.56, -0.93), d = V(0.095, 0.56, -0.93); B.quad(a, b, c, d, P.PLATE2, C_WHITE, 0, [[0, 0], [1, 0], [1, 1], [0, 1]]); }
  // máy + hộp số bên trái, pô bên phải, giảm xóc lò xo
  shellZ(B, muot([[-0.7, 0.2, 0.33, 0.03], [-0.5, 0.19, 0.36, 0.045], [-0.25, 0.18, 0.37, 0.05], [-0.08, 0.2, 0.34, 0.035]], 2).map((r) => r), P.PLASTIC, C_DARK, 12, 0.6);
  tube(B, [V(0.1, 0.275, -0.12), V(0.105, 0.27, -0.4), V(0.1, R, zr)], [[0.028, 0.085], [0.03, 0.09], [0.026, 0.08]], 12, P.CHROME, C_ENGINE);
  tube(B, [V(-0.07, 0.26, -0.08), V(-0.13, 0.21, -0.28), V(-0.15, 0.235, -0.42)], [0.016, 0.016, 0.018], 8, P.CHROME, C_ENGINE);
  tube(B, [V(-0.155, 0.25, -0.42), V(-0.165, 0.29, -0.5), V(-0.175, 0.35, -0.8), V(-0.175, 0.365, -0.87)], [0.035, 0.056, 0.058, 0.036], 14, P.PLASTIC, C_DARK);
  tube(B, [V(-0.205, 0.315, -0.52), V(-0.213, 0.36, -0.74)], [[0.012, 0.04], [0.01, 0.036]], 8, P.CHROME, C_CHROME); // ốp chắn nóng
  for (const x of [-0.115, 0.12]) { tube(B, [V(x, 0.31, -0.6), V(x, 0.6, -0.53)], [0.012, 0.012], 7, P.CHROME, C_CHROME, 0, false); for (let i = 0; i < 6; i++) { const t = 0.25 + i * 0.12; tube(B, [V(x, lerp(0.31, 0.6, t), lerp(-0.6, -0.53, t)), V(x, lerp(0.31, 0.6, t + 0.05), lerp(-0.6, -0.53, t + 0.05))], [0.027, 0.027], 8, P.PAINT, C_WHITE); } }
  if (parked) { tube(B, [V(0.1, 0.28, -0.08), V(0.27, 0.045, -0.12)], [0.014, 0.012], 7, P.PLASTIC, C_BLACK); box(B, 0.28, 0.038, -0.12, 0.06, 0.014, 0.05, P.PLASTIC, C_BLACK); }
}

// kind: 'ga' (tay ga) | 'so' (xe số)
function bikeBody(B, kind, far, parked) {
  if (!far && kind === 'ga') { GIAM = parked ? 0.5 : 1; xeGa(B, parked); GIAM = 1; return; }
  const { R, zf, zr } = BIKE;
  twoWheel(B, zf, true, far, 1);
  twoWheel(B, zr, false, far, 1);
  const so = kind === 'so';
  const seatY = so ? 0.75 : 0.765;
  if (far) {
    shellZ(B, [[-0.86, 0.6, 0.74, 0.07], [-0.55, 0.46, seatY, 0.17], [0.02, 0.36, so ? 0.66 : seatY, 0.17], [0.14, 0.3, 0.42, 0.14]], P.PAINT, C_WHITE, 5);
    shellY(B, [[0.3, 0.42, 0.07, 0.12], [0.66, 0.5, 0.09, so ? 0.14 : 0.2], [0.98, 0.45, 0.06, 0.1]], P.PAINT, C_WHITE, 5);
    box(B, 0, seatY + 0.035, -0.3, 0.26, 0.07, 0.68, P.MATTE, C_SEAT);
    box(B, 0, 1.0, 0.42, 0.66, 0.05, 0.06, P.PLASTIC, C_BLACK);
    box(B, 0, 0.66, -0.875, 0.14, 0.08, 0.03, P.TAIL, C_WHITE);
    box(B, 0, 0.96, 0.53, 0.13, 0.08, 0.03, P.HEAD, C_WHITE);
    return;
  }
  // thân sau + đuôi vuốt
  shellZ(B, so
    ? [[-0.88, 0.66, 0.72, 0.05], [-0.72, 0.57, 0.755, 0.1], [-0.45, 0.46, seatY, 0.135], [-0.15, 0.44, seatY - 0.02, 0.125], [0.1, 0.4, 0.62, 0.09]]
    : [[-0.88, 0.63, 0.71, 0.055], [-0.74, 0.52, 0.755, 0.125], [-0.5, 0.4, seatY, 0.19], [-0.24, 0.35, seatY, 0.185], [-0.04, 0.3, seatY - 0.04, 0.165], [0.08, 0.29, 0.5, 0.14]],
  P.PAINT, C_WHITE, 9, 0.65);
  // yên
  shellZ(B, [[-0.68, seatY - 0.015, seatY + 0.035, 0.085], [-0.52, seatY - 0.02, seatY + 0.06, 0.13], [-0.25, seatY - 0.03, seatY + 0.05, 0.135], [-0.02, seatY - 0.03, seatY + 0.04, 0.1], [0.06, seatY - 0.045, seatY, 0.05]], P.MATTE, C_SEAT, 8, 0.75);
  if (so) {
    // xe số: ống khung thấp, máy lộ, bình/yếm mỏng
    tube(B, [V(0, 0.86, 0.45), V(0, 0.55, 0.22), V(0, 0.46, -0.02), V(0, 0.55, -0.28)], [[0.06, 0.06], [0.085, 0.07], [0.09, 0.075], [0.07, 0.06]], 8, P.PAINT, C_WHITE);
    shellY(B, [[0.2, 0.05, 0.1, 0.09], [0.3, 0.06, 0.16, 0.115], [0.43, 0.04, 0.13, 0.1], [0.48, 0.02, 0.07, 0.06]], P.CHROME, C_ENGINE, 8, 0.7);
    for (const x of [-1, 1]) {
      // cánh yếm
      const a = V(x * 0.09, 0.9, 0.5), b = V(x * 0.21, 0.8, 0.52), c = V(x * 0.19, 0.42, 0.34), d = V(x * 0.08, 0.34, 0.26);
      if (x > 0) { B.quad(a, d, c, b, P.PAINT, C_WHITE); B.quad(a, b, c, d, P.PLASTIC, C_BLACK); }
      else { B.quad(a, b, c, d, P.PAINT, C_WHITE); B.quad(a, d, c, b, P.PLASTIC, C_BLACK); }
      tube(B, [V(x * 0.07, 0.3, 0.02), V(x * 0.2, 0.29, 0.02)], [0.018, 0.018], 5, P.PLASTIC, C_BLACK);
    }
    shellY(B, [[0.5, 0.56, 0.03, 0.05], [0.72, 0.555, 0.055, 0.1], [0.9, 0.5, 0.05, 0.08]], P.PAINT, C_WHITE, 10, 0.6);
  } else {
    // tay ga: sàn để chân + yếm trước liền khối
    shellZ(B, [[0.02, 0.25, 0.36, 0.165], [0.22, 0.24, 0.34, 0.18], [0.4, 0.26, 0.38, 0.14]], P.PLASTIC, C_BLACK, 10, 0.45);
    shellY(B, [[0.29, 0.42, 0.055, 0.12], [0.45, 0.47, 0.07, 0.2], [0.66, 0.525, 0.078, 0.23], [0.84, 0.505, 0.07, 0.19], [0.97, 0.45, 0.05, 0.1]], P.PAINT, C_WHITE, 10, 0.62);
    shellY(B, [[0.34, 0.385, 0.02, 0.1], [0.7, 0.45, 0.025, 0.17], [0.92, 0.415, 0.025, 0.1]], P.PLASTIC, C_BLACK, 8, 0.6);
  }
  // chắn bùn trước / sau
  B.ax = [0, R, zf, 3];
  const fender = (z, a0, a1, r, w, part, col) => {
    const rings = [];
    for (let i = 0; i <= 4; i++) {
      const a = lerp(a0, a1, i / 4);
      const k = i === 0 || i === 4 ? 0.6 : 1;
      rings.push(ring(V(0, R + Math.cos(a) * r, z + Math.sin(a) * r), V(w * k, 0, 0), V(0, Math.cos(a) * 0.022, Math.sin(a) * 0.022), 6, 0.6));
    }
    loftRings(B, rings, part, col);
  };
  fender(zf, -1.0, 1.1, R + 0.05, 0.075, P.PAINT, C_WHITE);
  // phuộc
  for (const x of [-0.075, 0.075]) tube(B, [V(x, R, zf), V(x * 0.95, 0.66, 0.545)], [0.024, 0.028], 4, P.CHROME, C_ENGINE, 0, false);
  // đầu xe: ốp ghi-đông + đèn pha
  shellZ(B, [[0.34, 0.95, 1.06, 0.075], [0.45, 0.92, 1.09, 0.125], [0.55, 0.93, 1.05, 0.085], [0.585, 0.95, 1.02, 0.05]], P.PAINT, C_WHITE, 9, 0.65);
  box(B, 0, 0.99, 0.585, 0.11, 0.065, 0.03, P.HEAD, C_WHITE, 0, 0.8);
  for (const x of [-1, 1]) {
    tube(B, [V(x * 0.09, 1.01, 0.43), V(x * 0.24, 1.025, 0.41), V(x * 0.34, 1.02, 0.39)], [0.018, 0.018, 0.018], 4, P.CHROME, C_ENGINE, 0, false);
    tube(B, [V(x * 0.25, 1.025, 0.41), V(x * 0.36, 1.02, 0.385)], [0.026, 0.026], 5, P.PLASTIC, C_BLACK);
    tube(B, [V(x * 0.19, 1.04, 0.43), V(x * 0.3, 1.17, 0.42)], [0.008, 0.008], 4, P.PLASTIC, C_BLACK, 0, false);
    ellipsoid(B, V(x * 0.33, 1.19, 0.415), 0.062, 0.038, 0.022, 5, 1, P.PLASTIC, C_GLOSS);
    // xi-nhan trước trên yếm
    box(B, x * (so ? 0.13 : 0.155), so ? 0.82 : 0.8, 0.578, 0.06, 0.09, 0.025, x > 0 ? P.TURN_L : P.TURN_R, C_WHITE, 0, 0.6);
    // xi-nhan sau
    box(B, x * 0.09, 0.655, -0.872, 0.05, 0.045, 0.04, x > 0 ? P.TURN_L : P.TURN_R, C_WHITE, 0, 0.7);
  }
  B.ax = null;
  // đèn hậu, tay dắt, chắn bùn sau + biển số
  box(B, 0, 0.675, -0.882, 0.13, 0.07, 0.035, P.TAIL, C_WHITE, 0, 0.8);
  tube(B, [V(-0.12, seatY - 0.02, -0.6), V(-0.1, seatY + 0.035, -0.76), V(0, seatY + 0.04, -0.8), V(0.1, seatY + 0.035, -0.76), V(0.12, seatY - 0.02, -0.6)], [0.016, 0.016, 0.016, 0.016, 0.016], 5, P.CHROME, C_ENGINE, 0, false);
  fender(zr, -0.95, 0.5, R + 0.075, 0.085, P.PLASTIC, C_BLACK);
  tube(B, [V(0, 0.62, -0.85), V(0, 0.5, -0.93)], [[0.05, 0.02], [0.04, 0.015]], 4, P.PLASTIC, C_BLACK, 0, false);
  {
    const a = V(0.095, 0.42, -0.958), b = V(-0.095, 0.42, -0.958), c = V(-0.095, 0.555, -0.925), d = V(0.095, 0.555, -0.925);
    B.quad(a, b, c, d, P.PLATE2, C_WHITE, 0, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
  // ống xả bên phải, động cơ, giảm xóc
  tube(B, [V(-0.09, 0.27, -0.1), V(-0.17, 0.27, -0.35), V(-0.175, 0.33, -0.55), V(-0.175, 0.39, -0.84)], [0.025, 0.03, 0.055, 0.047], 5, P.CHROME, C_ENGINE);
  tube(B, [V(0.085, 0.3, -0.1), V(0.085, R, zr)], [0.06, 0.045], 6, P.PLASTIC, C_BLACK);
  tube(B, [V(0.11, 0.32, -0.56), V(0.12, 0.6, -0.5)], [0.024, 0.024], 5, P.CHROME, C_CHROME, 0, false);
  if (!so) shellZ(B, [[-0.3, 0.2, 0.34, 0.08], [-0.1, 0.19, 0.36, 0.1], [0.04, 0.22, 0.33, 0.07]], P.PLASTIC, C_BLACK, 8, 0.7);
  if (parked) {
    // chân chống nghiêng bên trái
    tube(B, [V(0.1, 0.28, -0.08), V(0.27, 0.045, -0.12)], [0.018, 0.016], 5, P.PLASTIC, C_BLACK);
    box(B, 0.28, 0.038, -0.12, 0.06, 0.014, 0.05, P.PLASTIC, C_BLACK);
  }
}

// người ngồi: o = { hip, sh (vai), head, knee (x, y, z), foot, hand, group, top, fore, helmet, packGroup }
function person(B, o) {
  const g = o.group;
  const hip = V(0, o.hip[0], o.hip[1]), sh = V(0, o.sh[0], o.sh[1]);
  const mid = hip.clone().lerp(sh, 0.5);
  tube(B, [hip.clone().add(V(0, -0.04, -0.01)), mid, sh.clone().lerp(mid, 0.12), sh.clone().add(V(0, 0.055, 0.005))],
    [[0.155, 0.115], [0.155, 0.115], [0.205, 0.125], [0.1, 0.08]], 7, o.top, C_WHITE, g);
  const hd = V(0, o.head[0], o.head[1]);
  tube(B, [sh.clone().add(V(0, 0.04, 0)), hd.clone().add(V(0, -0.07, 0))], [0.05, 0.048], 5, P.SKIN, C_WHITE, g, false);
  // mặt + khẩu trang
  ellipsoid(B, V(0, hd.y - 0.02, hd.z + 0.012), 0.083, 0.11, 0.095, 7, 3, P.SKIN, C_WHITE, g);
  box(B, 0, hd.y - 0.062, hd.z + 0.095, 0.11, 0.065, 0.035, o.fore === P.FOREARM ? P.TOP2 : P.PANTS, C_WHITE, g, 0.75);
  // mũ bảo hiểm nửa đầu + vành
  ellipsoid(B, V(0, hd.y + 0.035, hd.z - 0.008), 0.132, 0.11, 0.145, 10, 4, o.helmet, C_WHITE, g, -0.25);
  tube(B, [V(0, hd.y + 0.012, hd.z + 0.11), V(0, hd.y - 0.002, hd.z + 0.165)], [[0.095, 0.012], [0.07, 0.006]], 4, P.PLASTIC, C_DARK, g);
  for (const x of [-1, 1]) {
    const S = V(x * 0.175, sh.y - 0.015, sh.z), E = V(x * o.elbow[0], o.elbow[1], o.elbow[2]), H = V(x * o.hand[0], o.hand[1], o.hand[2]);
    tube(B, [S, E], [0.058, 0.043], 5, o.top, C_WHITE, g);
    tube(B, [E, H], [0.042, 0.029], 5, o.fore, C_WHITE, g, false);
    box(B, H.x, H.y, H.z, 0.065, 0.055, 0.085, P.SKIN, C_WHITE, g, 0.7);
    const Hp = V(x * 0.09, hip.y - 0.01, hip.z), K = V(x * o.knee[0], o.knee[1], o.knee[2]), F = V(x * o.foot[0], o.foot[1], o.foot[2]);
    tube(B, [Hp, Hp.clone().lerp(K, 0.45), K], [0.092, 0.078, 0.062], 5, P.PANTS, C_WHITE, g);
    tube(B, [K, F], [0.062, 0.042], 5, P.PANTS, C_WHITE, g, false);
    tube(B, [V(F.x, F.y - 0.02, F.z - 0.06), V(F.x, F.y - 0.035, F.z + 0.13)], [[0.05, 0.04], [0.045, 0.028]], 4, P.MATTE, C_SHOE, g);
  }
  // balô
  const back = mid.clone().lerp(sh, 0.35).add(V(0, 0, -0.165));
  tube(B, [back.clone().add(V(0, -0.17, 0.01)), back.clone().add(V(0, -0.05, -0.02)), back.clone().add(V(0, 0.1, 0.0)), back.clone().add(V(0, 0.155, 0.04))],
    [[0.11, 0.05], [0.13, 0.08], [0.12, 0.07], [0.07, 0.03]], 6, P.MATTE, o.packGroup === G_PACK ? C_PACK : C_PACK2, o.packGroup);
}

function makeScooter(far, trong = false) { // trong: chỉ có xe, người do nguoi_that.js vẽ
  const B = new Builder();
  bikeBody(B, 'ga', far, false);
  if (trong) return B.build(50);
  if (far) {
    const body = (part, hip, sh, head, group, helmet) => {
      tube(B, [V(0, hip[0], hip[1]), V(0, sh[0], sh[1])], [[0.15, 0.11], [0.19, 0.11]], 5, part, C_WHITE, group);
      ellipsoid(B, V(0, head[0], head[1]), 0.13, 0.13, 0.14, 5, 2, helmet, C_WHITE, group);
      for (const x of [-0.11, 0.11]) tube(B, [V(x, hip[0], hip[1]), V(x * 1.3, hip[0] - 0.06, hip[1] + 0.34), V(x * 1.4, 0.36, hip[1] + 0.42)], [0.085, 0.07, 0.05], 3, P.PANTS, C_WHITE, group, false);
    };
    body(P.TOP, [0.86, -0.2], [1.31, -0.07], [1.54, -0.02], 0, P.HELMET);
    body(P.TOP2, [0.91, -0.5], [1.34, -0.41], [1.57, -0.37], G_PILLION, P.HELMET2);
    for (const x of [-1, 1]) tube(B, [V(x * 0.19, 1.29, -0.07), V(x * 0.29, 1.03, 0.38)], [0.055, 0.035], 3, P.TOP, C_WHITE, 0, false);
    return B.build(50);
  }
  person(B, { hip: [0.875, -0.2], sh: [1.33, -0.085], head: [1.52, -0.04], elbow: [0.25, 1.08, 0.13], hand: [0.3, 1.035, 0.385], knee: [0.15, 0.82, 0.17], foot: [0.14, 0.4, 0.3], group: 0, top: P.TOP, fore: P.FOREARM, helmet: P.HELMET, packGroup: G_PACK });
  person(B, { hip: [0.905, -0.5], sh: [1.355, -0.45], head: [1.545, -0.41], elbow: [0.23, 1.12, -0.36], hand: [0.14, 1.02, -0.22], knee: [0.205, 0.83, -0.22], foot: [0.215, 0.42, -0.27], group: G_PILLION, top: P.TOP2, fore: P.FOREARM2, helmet: P.HELMET2, packGroup: G_PACK2 });
  return B.build(50);
}

// Xe máy đỗ (không người): [{near, far}] cho tay ga và xe số
export function makeParkedBikeGeometries() {
  const fb = new Builder();
  bikeBody(fb, 'ga', true, true);
  const far = fb.build(45);
  return ['ga', 'so'].map((kind) => {
    const B = new Builder();
    bikeBody(B, kind, false, true);
    return { near: B.build(45), far };
  });
}

// ---------------------------------------------------------------- kích thước
export const VEHICLE_DIMS = {};
for (const t of ['sedan', 'hatch', 'suv', 'van', 'bus']) {
  const s = DEF[t];
  VEHICLE_DIMS[t] = { len: s.len, wid: s.wid, hei: s.hei, wheelbase: +(s.axF - s.axR).toFixed(2), wheelR: s.R };
}
VEHICLE_DIMS.truck = { len: TRUCK.len, wid: TRUCK.wid, hei: TRUCK.hei, wheelbase: +(TRUCK.axF - TRUCK.axR).toFixed(2), wheelR: TRUCK.R };
VEHICLE_DIMS.scooter = { len: 1.92, wid: 0.78, hei: 1.72, wheelbase: +(BIKE.zf - BIKE.zr).toFixed(2), wheelR: BIKE.R };

export function makeVehicleGeometry(type, far = false) {
  if (type === 'scooter') return makeScooter(far);
  if (type === 'truck') return makeTruck(far);
  return makeCar(type, far);
}

// ---------------------------------------------------------------- atlas biển số (79 Khánh Hoà; ở Đà Lạt: 49 Lâm Đồng, lẫn vài biển 79)
function makePlateAtlas(tinh = '79') {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 512;
  const c = cv.getContext('2d');
  let seed = 7;
  const dau = (i) => (i % 5 === 3 ? '79' : tinh);
  const rnd = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; };
  const digits = () => `${rnd(9)}${rnd(10)}${rnd(10)}.${rnd(10)}${rnd(10)}`;
  const letter = () => 'ACDEFGH'[rnd(7)];
  const face = (x, y, w, h, yellow) => {
    c.fillStyle = yellow ? '#f2c318' : '#eef0f2';
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#15171a';
    c.lineWidth = 3;
    c.strokeRect(x + 3, y + 3, w - 6, h - 6);
    c.fillStyle = '#101114';
  };
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  // 12 biển dài (0–7 trắng, 8–11 vàng)
  for (let i = 0; i < 12; i++) {
    const x = (i % 2) * 256, y = Math.floor(i / 2) * 54;
    face(x, y, 256, 54, i >= 8);
    c.font = 'bold 42px "Arial Narrow", Arial, sans-serif';
    c.fillText(`${dau(i)}${letter()}-${digits()}`, x + 128, y + 29, 236);
  }
  // 8 biển vuông hai dòng (0–5 trắng, 6–7 vàng)
  for (let i = 0; i < 8; i++) {
    const x = (i % 4) * 128, y = 324 + Math.floor(i / 4) * 94;
    face(x, y, 128, 92, i >= 6);
    c.font = 'bold 36px "Arial Narrow", Arial, sans-serif';
    c.fillText(`${dau(i)}${letter()}`, x + 64, y + 27, 112);
    c.fillText(digits(), x + 64, y + 68, 112);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---------------------------------------------------------------- vật liệu dùng chung
const bien = {};
export function setPlateProvince(tinh) { uniforms.uPlate.value = bien[tinh] ||= makePlateAtlas(tinh); }
const uniforms = { uNight: { value: 0 }, uBlink: { value: 0 }, uFrame: { value: 0 }, uPlate: { value: null } };

const VERT_PARS = /* glsl */ `
attribute vec4 aAxis;
attribute vec2 aInfo;
attribute vec2 aUv;
attribute vec3 aCol;
attribute vec4 iState;  // quay bánh, bẻ lái, phanh, xi-nhan (bit 1 trái, 2 phải), bit 4: nháy pha
attribute vec4 iMisc;   // fade LOD, cờ tuỳ chọn, số ngẫu nhiên, số biển
attribute vec3 iColor;
flat varying vec4 vState;
flat varying vec4 vMisc;
flat varying vec3 vPaint;
varying vec3 vFix;
varying vec3 vObj;
varying vec3 vCamObj;
varying vec3 vSeat;
varying vec2 vUvV;
varying float vPart;
varying float vFade;
vec3 vehRot(vec3 p, vec3 piv, float kind, float isDir) {
  if (kind < 0.5 || abs(aInfo.x - 1.0) < 0.5) return p;
  vec3 q = p - piv * (1.0 - isDir);
  if (kind < 2.5) {
    float c = cos(iState.x), s = sin(iState.x);
    q = vec3(q.x, q.y * c - q.z * s, q.y * s + q.z * c);
  }
  if (kind > 1.5) {
    float c = cos(iState.y), s = sin(iState.y);
    q = vec3(q.x * c + q.z * s, q.y, -q.x * s + q.z * c);
  }
  return q + piv * (1.0 - isDir);
}
// fade: > 0 giữ khi nhiễu < fade; < 0 giữ phần còn lại; |x| = 2: tự tính theo khoảng cách (xe đỗ)
float vehFade() {
  float f = iMisc.x;
  if (abs(f) < 1.5) return f;
  #ifdef USE_INSTANCING
    float d = distance((modelMatrix * instanceMatrix[3]).xz, cameraPosition.xz);
  #else
    float d = 0.0;
  #endif
  float nearF = 1.0 - smoothstep(44.0, 54.0, d);
  if (f > 0.0) return nearF;
  float farCut = smoothstep(235.0, 262.0, d);
  return nearF > 0.999 || farCut > 0.999 ? 0.0 : -max(nearF, 0.001) - farCut * (1.0 - nearF);
}
bool vehHidden() {
  int g = int(aInfo.y + 0.5);
  if (g == 0) return false;
  int bit = g == 1 ? 1 : g == 2 ? 2 : g == 3 ? 4 : 8;
  return (int(iMisc.y + 0.5) & bit) == 0;
}
`;

const FRAG_PARS = /* glsl */ `
uniform float uNight;
uniform float uBlink;
uniform float uFrame;
uniform sampler2D uPlate;
flat varying vec4 vState;
flat varying vec4 vMisc;
flat varying vec3 vPaint;
varying vec3 vFix;
varying vec3 vObj;
varying vec3 vCamObj;
varying vec3 vSeat;
varying vec2 vUvV;
varying float vPart;
varying float vFade;
float vehHash(float k) { return fract(sin(vMisc.z * 91.345 + k * 47.853) * 43758.5453); }
vec3 vehCloth(float h) {
  int i = int(h * 10.0);
  if (i == 0) return vec3(0.02, 0.04, 0.11);
  if (i == 1) return vec3(0.42, 0.18, 0.21);
  if (i == 2) return vec3(0.55, 0.57, 0.6);
  if (i == 3) return vec3(0.09, 0.22, 0.32);
  if (i == 4) return vec3(0.13, 0.15, 0.09);
  if (i == 5) return vec3(0.018, 0.018, 0.022);
  if (i == 6) return vec3(0.33, 0.04, 0.03);
  if (i == 7) return vec3(0.38, 0.3, 0.19);
  if (i == 8) return vec3(0.2, 0.17, 0.3);
  return vec3(0.16, 0.17, 0.19);
}
vec3 vehHelmet(float h) {
  int i = int(h * 7.0);
  if (i == 0) return vec3(0.7, 0.7, 0.72);
  if (i == 1) return vec3(0.015);
  if (i == 2) return vec3(0.4, 0.02, 0.02);
  if (i == 3) return vec3(0.02, 0.09, 0.3);
  if (i == 4) return vec3(0.65, 0.3, 0.36);
  if (i == 5) return vec3(0.6, 0.45, 0.04);
  return vec3(0.08, 0.1, 0.11);
}
// tia mắt trong toạ độ xe cắt elipxôit (người lái, tựa đầu sau kính)
// tia cắt khối bầu dục: trả khoảng cách tới mặt trước (1e6 = trượt), n = pháp tuyến gần đúng
float vehEll(vec3 ro, vec3 rd, vec3 c, vec3 r, out vec3 n) {
  vec3 o = (ro - c) / r, d = rd / r;
  float b = dot(o, d), a = dot(d, d), h = b * b - a * (dot(o, o) - 1.0);
  n = vec3(0.0, 1.0, 0.0);
  if (h <= 0.0 || b >= 0.0) return 1e6;
  float t = (-b - sqrt(h)) / a;
  n = normalize((o + d * t) / r);
  return t;
}
`;

const FRAG_SURF = /* glsl */ `
int part = int(vPart + 0.5);
vec3 vehAlb = vFix;
float vehRough = 0.55, vehMetal = 0.0, vehCoat = 0.0;
vec3 vehEm = vec3(0.0);
{
  int blink = int(vState.w + 0.5);
  float brake = vState.z;
  vec2 u = vUvV;
  if (part == 0) { vehAlb = vPaint; vehRough = 0.34; vehMetal = 0.42; vehCoat = 1.0; }
  else if (part == 1) {
    vehAlb = vec3(0.012, 0.017, 0.022); vehRough = 0.04; vehMetal = 0.25; vehCoat = 1.0;
    vec3 rd = normalize(vObj - vCamObj);
    if (vSeat.y > 0.0) {
      // người lái + hai ghế trước, lấy vật GẦN mắt nhất (nhìn từ sau thì lưng ghế che người)
      vec3 s = vSeat, n, c = vec3(0.0), nn = vec3(0.0, 1.0, 0.0);
      float tb = 1e5, t;
      t = vehEll(vCamObj, rd, s + vec3(0.0, 0.07, 0.0), vec3(0.082, 0.118, 0.1), n);
      if (t < tb) { tb = t; nn = n; c = n.z > 0.15 && n.y < 0.6 ? vec3(0.055, 0.032, 0.022) : vec3(0.004); }
      t = vehEll(vCamObj, rd, s + vec3(0.0, -0.3, 0.0), vec3(0.23, 0.2, 0.11), n);
      if (t < tb) { tb = t; nn = n; c = vehCloth(vehHash(9.0)) * 0.10 + 0.002; }
      for (int i = 0; i < 2; i++) {
        vec3 q = s + vec3(i == 0 ? 0.0 : -2.0 * s.x, 0.0, -0.17);
        t = vehEll(vCamObj, rd, q + vec3(0.0, 0.02, 0.0), vec3(0.13, 0.085, 0.05), n);
        if (t < tb) { tb = t; nn = n; c = vec3(0.007); }
        t = vehEll(vCamObj, rd, q + vec3(0.0, -0.42, 0.0), vec3(0.26, 0.38, 0.08), n);
        if (t < tb) { tb = t; nn = n; c = vec3(0.006); }
      }
      t = vehEll(vCamObj, rd, s + vec3(-s.x, -0.34, 0.38), vec3(0.75, 0.1, 0.28), n);
      if (t < tb) { tb = t; nn = n; c = vec3(0.004); }
      if (tb < 1e5) vehAlb = c * (0.45 + 0.55 * nn.y * nn.y + 0.35 * abs(nn.x)) + vec3(0.003, 0.004, 0.005);
    }
  }
  else if (part == 2) { vehRough = 0.55; }
  else if (part == 3) { vehRough = 0.2; vehMetal = 0.9; }
  else if (part == 4) { vehRough = 0.9; }
  else if (part == 5) {
    vehRough = 0.3; vehMetal = 0.85;
    float r = length(u);
    if (r > 0.02) {
      float a = atan(u.y, u.x);
      float spoke = smoothstep(-0.15, 0.25, cos(a * 5.0));
      float hole = (1.0 - spoke) * smoothstep(0.27, 0.34, r) * (1.0 - smoothstep(0.86, 0.93, r));
      vehAlb = mix(vehAlb, vec3(0.004), hole);
      vehMetal *= 1.0 - hole; vehRough = mix(vehRough, 0.9, hole);
    }
  }
  else if (part == 6) {
    // đèn pha: nền chrome + bi chiếu
    vec2 q = (u - vec2(0.5)) * vec2(2.0, 1.0);
    float lens = 1.0 - smoothstep(0.26, 0.34, length(vec2(q.x * 1.3, q.y * 1.2)));
    float rib = smoothstep(0.5, 0.9, cos(u.x * 38.0));
    float drl = smoothstep(0.74, 0.8, u.y) * (1.0 - smoothstep(0.9, 0.94, u.y));
    vehAlb = mix(vec3(0.6, 0.64, 0.68) * (1.0 - 0.45 * rib), vec3(0.04, 0.05, 0.06), lens); vehRough = 0.08; vehMetal = 0.75; vehCoat = 1.0;
    vehEm = vec3(1.0, 0.93, 0.8) * (uNight * (1.2 + 7.0 * lens) + drl * (0.55 + uNight));
    if ((blink & 4) != 0) vehEm += vec3(1.0, 0.96, 0.88) * (5.0 + 9.0 * lens) * (1.0 + 0.6 * uNight); // nháy pha: ngày cũng thấy
  }
  else if (part == 7) {
    // đèn hậu: kính đỏ, dải LED, viền tối
    float edge = smoothstep(0.0, 0.07, u.x) * smoothstep(0.0, 0.07, 1.0 - u.x) * smoothstep(0.0, 0.14, u.y) * smoothstep(0.0, 0.14, 1.0 - u.y);
    float bar = smoothstep(0.55, 0.61, u.y) * (1.0 - smoothstep(0.76, 0.82, u.y));
    bar = max(bar, (1.0 - smoothstep(0.17, 0.22, min(u.x, 1.0 - u.x))) * step(u.y, 0.7));
    vehAlb = mix(vec3(0.05, 0.001, 0.001), vec3(0.27, 0.004, 0.004), edge) + bar * edge * vec3(0.12, 0.003, 0.002);
    vehRough = 0.14; vehMetal = 0.1; vehCoat = 0.7;
    float run = uNight * (0.1 + 0.55 * bar) * edge;
    float stop = brake * (0.5 + 0.75 * bar + uNight * (1.4 + 1.2 * bar)) * (0.3 + 0.7 * edge);
    vehEm = vec3(1.0, 0.004, 0.0) * (run + stop);
  }
  else if (part == 8 || part == 9) {
    float on = (blink & (part == 8 ? 1 : 2)) != 0 ? uBlink : 0.0;
    vehAlb = vec3(0.3, 0.13, 0.035); vehRough = 0.12; vehMetal = 0.3; vehCoat = 1.0;
    vehEm = vec3(1.0, 0.24, 0.0) * on * (1.8 + 1.2 * uNight);
  }
  else if (part == 10 || part == 22) {
    float id = floor(vMisc.w + 0.5);
    vec2 cell, size;
    if (part == 10) { cell = vec2(mod(id, 2.0) * 256.0, floor(id / 2.0) * 54.0); size = vec2(256.0, 54.0); }
    else {
      float k = id >= 8.0 ? 6.0 + mod(id, 2.0) : mod(id, 6.0);
      cell = vec2(mod(k, 4.0) * 128.0, 324.0 + floor(k / 4.0) * 94.0); size = vec2(128.0, 92.0);
    }
    vec2 px = cell + vec2(u.x, 1.0 - u.y) * size;
    vehAlb = texture2D(uPlate, vec2(px.x / 512.0, 1.0 - px.y / 512.0)).rgb;
    vehRough = 0.35; vehMetal = 0.1;
    vehEm = vehAlb * uNight * 0.12;
  }
  else if (part == 11) { vehAlb = mix(vec3(0.46, 0.24, 0.14), vec3(0.3, 0.14, 0.08), vehHash(1.0)); vehRough = 0.62; }
  else if (part == 12 || part == 18) { vehAlb = vehHelmet(vehHash(part == 12 ? 2.0 : 3.0)); vehRough = 0.28; vehCoat = 0.8; }
  else if (part == 13 || part == 15) { vehAlb = vehCloth(vehHash(part == 13 ? 4.0 : 5.0)); vehRough = 0.82; }
  else if (part == 14) { float h = vehHash(6.0); vehAlb = h < 0.45 ? vec3(0.025, 0.045, 0.085) : h < 0.75 ? vec3(0.012) : vec3(0.12, 0.1, 0.075); vehRough = 0.85; }
  else if (part == 16) { vehRough = 0.72; }
  else if (part == 17) { vehRough = 0.32; vehMetal = 0.12; vehCoat = 0.7; }
  else if (part == 19) { vehAlb = vec3(0.75, 0.72, 0.6); vehRough = 0.3; vehCoat = 1.0; vehEm = vec3(1.0, 0.85, 0.5) * uNight * 1.2; }
  else if (part == 20 || part == 21) {
    // cẳng tay: áo chống nắng (dài) hoặc áo cộc tay (lộ da)
    bool shortS = vehHash(part == 20 ? 7.0 : 8.0) < 0.35;
    vehAlb = shortS ? vec3(0.4, 0.2, 0.115) : vehCloth(vehHash(part == 20 ? 4.0 : 5.0)); vehRough = 0.75;
  }
}
if (abs(vMisc.x) > 1.5) vehEm = vec3(0.0); // xe đỗ: tắt đèn
diffuseColor.rgb = vehAlb;
`;

const FRAG_DITHER = /* glsl */ `
{
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uFrame * 5.588238, vec2(0.06711056, 0.00583715))));
  if (vFade >= 0.0 ? n >= vFade : n < -vFade) discard;
}
`;

function patchVertex(shader) {
  return shader
    .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      objectNormal = vehRot(objectNormal, aAxis.xyz, aAxis.w, 1.0);`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed = vehRot(transformed, aAxis.xyz, aAxis.w, 0.0);`)
    .replace('#include <project_vertex>', `#include <project_vertex>
      vState = iState; vMisc = iMisc; vPaint = iColor; vFix = aCol; vUvV = aUv; vPart = aInfo.x;
      vObj = transformed;
      vSeat = abs(aInfo.x - 1.0) < 0.5 ? aAxis.xyz : vec3(0.0);
      vFade = vehFade();
      {
        mat4 _m = modelMatrix;
        #ifdef USE_INSTANCING
          _m = modelMatrix * instanceMatrix;
        #endif
        vCamObj = transpose(mat3(_m)) * (cameraPosition - _m[3].xyz);
      }
      if (vehHidden() || vFade == 0.0) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);`);
}

let shared = null;
function sharedMaterials() {
  if (shared) return shared;
  uniforms.uPlate.value = bien['79'] ||= makePlateAtlas();
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.06, envMapIntensity: 1.15 });
  mat.name = 'NT_Vehicle';
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = patchVertex(sh.vertexShader);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FRAG_DITHER}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_SURF}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vehRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vehMetal;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vehEm;')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= vehCoat;
        #endif`);
  };
  mat.customProgramCacheKey = () => 'ntVehicle3';

  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (sh) => { sh.vertexShader = patchVertex(sh.vertexShader); };
  depth.customProgramCacheKey = () => 'ntVehicleDepth2';
  shared = { mat, depth };
  return shared;
}

// InstancedMesh xe với đủ thuộc tính từng xe (geometry được nhân bản nông để mỗi lưới có buffer riêng)
export function makeVehicleMesh(geometry, count) {
  const { mat, depth } = sharedMaterials();
  const g = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(geometry.attributes)) g.setAttribute(k, a);
  g.boundingSphere = geometry.boundingSphere?.clone() ?? null;
  g.boundingBox = geometry.boundingBox?.clone() ?? null;
  const n = Math.max(1, count);
  const attr = (size) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size);
    a.setUsage(THREE.DynamicDrawUsage);
    return a;
  };
  g.setAttribute('iState', attr(4));
  g.setAttribute('iMisc', attr(4));
  g.setAttribute('iColor', attr(3));
  g.userData.triangles = geometry.userData.triangles;
  const m = new THREE.InstancedMesh(g, mat, n);
  m.customDepthMaterial = depth;
  m.count = count;
  return m;
}

// đặt một xe đỗ (tĩnh) vào lưới; near = bản gần (tự đổi sang xa theo khoảng cách trong shader)
export function setParkedInstance(mesh, i, matrix, color, seed, near) {
  mesh.setMatrixAt(i, matrix);
  const g = mesh.geometry;
  g.attributes.iColor.setXYZ(i, color.r, color.g, color.b);
  const r = Math.abs(Math.sin(seed * 12.9898) * 43758.5453) % 1;
  g.attributes.iMisc.setXYZW(i, near ? 2 : -2, 0, r, Math.floor(r * 977) % 8);
  g.attributes.iState.setXYZW(i, 0, 0, 0, 0);
}

// ---------------------------------------------------------------- vệt sáng đèn pha trên đường
function makeBeamPool(count) {
  const N = 64, data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N * 2 - 1, t = (y + 0.5) / N; // t = 0 sát đầu xe, 1 xa nhất
    const w = 0.28 + 0.62 * Math.sqrt(t), a = Math.exp(-((u / w) ** 2) * 2.6) * Math.min(1, t / 0.10) * Math.pow(1 - t, 1.25) * (1 - smooth(0.8, 1, Math.abs(u)));
    data.fill(Math.round(255 * Math.min(1, a * 1.15)), (y * N + x) * 4, (y * N + x) * 4 + 4);
  }
  const tex = new THREE.DataTexture(data, N, N);
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(Math.PI / 2); geo.scale(1, -1, 1); // v = 0 ở phía đuôi (−Z), v = 1 phía trước (+Z)
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.0, 0.86, 0.66).multiplyScalar(0.16), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  mat.userData.keepBasic = true;
  const m = new THREE.InstancedMesh(geo, mat, count);
  m.name = 'NT_HeadlightPool'; m.renderOrder = 3; m.count = 0; m.frustumCulled = false; m.visible = false;
  m.userData.dynamicMotion = true;
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return m;
}

const GLARE_MAX = 32;
function makeGlare(count) {
  const N = 64, data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N * 2 - 1, t = (y + 0.5) / N * 2 - 1, r = Math.hypot(u, t);
    const a = (Math.exp(-r * r * 14) + 0.35 * Math.exp(-r * 4) + 0.3 * Math.exp(-Math.abs(t) * 26) * (1 - Math.abs(u))) * (1 - smooth(0.8, 1, r));
    data.fill(Math.round(255 * Math.min(1, a)), (y * N + x) * 4, (y * N + x) * 4 + 4);
  }
  const tex = new THREE.DataTexture(data, N, N);
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geo.setDrawRange(0, 0);
  const mat = new THREE.PointsMaterial({ map: tex, color: new THREE.Color(1.0, 0.95, 0.85).multiplyScalar(3), size: 30, sizeAttenuation: false, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
  mat.userData.keepBasic = true;
  const m = new THREE.Points(geo, mat);
  m.name = 'NT_HeadlightGlare'; m.renderOrder = 4; m.frustumCulled = false; m.visible = false;
  m.userData.dynamicMotion = true; m.userData.ignoreGTAO = true;
  return m;
}

// ---------------------------------------------------------------- bóng tiếp xúc dưới gầm
function makeContactShadow(count) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const c = cv.getContext('2d');
  const img = c.createImageData(64, 64);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const u = Math.abs((x + 0.5) / 32 - 1), v = Math.abs((y + 0.5) / 32 - 1);
      const d = Math.pow(Math.pow(u, 4) + Math.pow(v, 4), 0.25);
      const i = (y * 64 + x) * 4;
      // gầm tối đều ra tới sát lốp rồi mới tan nhanh ở mép; đậm thêm ở bốn góc, chỗ lốp chạm đường
      const tyre = Math.exp(-(((u - 0.72) / 0.13) ** 2) - ((v - 0.60) / 0.13) ** 2);
      img.data[i + 3] = Math.round(Math.min(235, 178 * (1 - smooth(0.70, 1.0, d)) + 75 * tyre));
    }
  }
  c.putImageData(img, 0, 0);
  const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mat.userData.keepBasic = true;
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.InstancedMesh(geo, mat, count);
  m.name = 'NT_VehicleContactShadow';
  m.renderOrder = 2;
  m.userData.ignoreGTAO = true;
  return m;
}

// ---------------------------------------------------------------- xe máy đỗ vỉa hè (chia ô, 2 mức chi tiết)
const PARK_CELL = 150, PARK_NEAR = 76, PARK_FAR = 264, PARK_LEAN = -0.14; // chống nghiêng ~8° bên trái

// placements: [{ x, z, yaw, seed }] — giữ nguyên vị trí; trả về { update(camPos), meshes }
export function buildParkedBikes({ parent, placements, y = 0.15, palette, layer = 0 }) {
  const geos = makeParkedBikeGeometries();
  const cells = new Map();
  for (const p of placements) {
    const key = `${Math.floor(p.x / PARK_CELL)},${Math.floor(p.z / PARK_CELL)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(p);
  }
  const d = new THREE.Object3D(), col = new THREE.Color(), list = [], meshes = [];
  const add = (m, name) => {
    m.name = name;
    m.receiveShadow = !m.userData.ignoreGTAO;
    m.layers.set(layer);
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    m.boundingSphere.radius += 1.5;
    m.visible = false;
    parent.add(m);
    meshes.push(m);
    return m;
  };
  const fill = (m, items, near) => items.forEach((p, i) => {
    d.position.set(p.x, p.y ?? y, p.z);
    d.rotation.set(0, p.yaw, PARK_LEAN);
    d.updateMatrix();
    col.setHex(palette[Math.floor(frac(Math.sin(p.seed * 127.1 + 311.7) * 43758.5453) * palette.length)]);
    setParkedInstance(m, i, d.matrix, col, p.seed, near);
  });
  for (const items of cells.values()) {
    const cell = { near: [], far: null, box: new THREE.Box2() };
    for (const p of items) cell.box.expandByPoint(new THREE.Vector2(p.x, p.z));
    const byKind = [[], []];
    for (const p of items) byKind[frac(Math.sin(p.seed * 45.17) * 9631.7) < 0.55 ? 0 : 1].push(p);
    cell.kind = byKind;
    const far = makeVehicleMesh(geos[0].far, items.length);
    fill(far, items, false);
    cell.far = add(far, 'NT_ParkedBike_far');
    const sh = makeContactShadow(items.length);
    items.forEach((p, i) => {
      d.position.set(p.x, (p.y ?? y) + 0.012, p.z);
      d.rotation.set(0, p.yaw, 0);
      d.scale.set(0.8, 1, 2.05);
      d.updateMatrix();
      sh.setMatrixAt(i, d.matrix);
      d.scale.set(1, 1, 1);
    });
    cell.near.push(add(sh, 'NT_ParkedBikeShadow'));
    list.push(cell);
  }
  const CAP = 140, gan = geos.slice(0, 2).map((g, k) => { const m = makeVehicleMesh(g.near, CAP); m.name = `NT_ParkedBike_${k ? 'so' : 'ga'}`; m.receiveShadow = true; m.userData.noFarShadow = true; m.layers.set(layer); m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 70); m.visible = false; m.count = 0; parent.add(m); meshes.push(m); return m; });
  const chon = [[], []], cu = new THREE.Vector3(1e9, 0, 0), cuM = new Float32Array(3);
  const datGan = (cam) => {
    if (Math.hypot(cam.x - cu.x, cam.z - cu.z) > 3) { cu.set(cam.x, 0, cam.z); chon[0].length = chon[1].length = 0; cuM[0] = 9;
      for (const c of list) if (c.dmin < 60) for (let k = 0; k < 2; k++) for (const p of c.kind[k]) { const q = Math.hypot(p.x - cam.x, p.z - cam.z); if (q < 58) { p._d = q; chon[k].push(p); } }
      for (const l of chon) l.sort((a, b) => a._d - b._d); }
    const e = NGUOI.camera?.matrixWorld.elements; if (e && Math.abs(e[8] - cuM[0]) + Math.abs(e[9] - cuM[1]) + Math.abs(e[10] - cuM[2]) < 0.02) return; if (e) { cuM[0] = e[8]; cuM[1] = e[9]; cuM[2] = e[10]; datKhung(); }
    const g = gan[0].matrixWorld.elements; // Đà Lạt đặt lệch gốc
    for (let k = 0; k < 2; k++) { const l = chon[k].filter((p) => trongKhung(p.x + g[12], (p.y ?? y) + g[13], p.z + g[14], p._d)).slice(0, CAP), m = gan[k]; m.count = l.length; m.visible = l.length > 0; if (l.length) { m.boundingSphere.center.set(cam.x, l[0].y ?? y, cam.z); fill(m, l, true); flush(m, l.length); } }
  };
  return {
    meshes,
    update(cam) {
      for (const c of list) {
        const { min, max } = c.box;
        const nx = Math.max(min.x - cam.x, 0, cam.x - max.x), nz = Math.max(min.y - cam.z, 0, cam.z - max.y);
        const fx = Math.max(Math.abs(cam.x - min.x), Math.abs(cam.x - max.x)), fz = Math.max(Math.abs(cam.z - min.y), Math.abs(cam.z - max.y));
        const dmin = Math.hypot(nx, nz), dmax = Math.hypot(fx, fz);
        c.dmin = dmin; for (const m of c.near) m.visible = dmin < PARK_NEAR;
        c.far.visible = dmin < PARK_FAR && dmax > 42;
      }
      datGan(cam);
    },
  };
}

// ---------------------------------------------------------------- đội xe
const TYPES = ['sedan', 'hatch', 'suv', 'van', 'truck', 'bus', 'scooter'];
const NEAR_A = 40, NEAR_B = 50, FAR_A = 380, FAR_B = 420;

export class VehicleFleet {
  constructor({ parent, layer = 0, max = {} }) {
    this.group = new THREE.Group();
    this.group.name = 'NT_VehicleFleet';
    parent.add(this.group);
    this.dims = VEHICLE_DIMS;
    this._cam = new THREE.Vector3();
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler(0, 0, 0, 'YXZ');
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3(1, 1, 1);
    this._c = new THREE.Color();
    this.sets = {};
    let total = 0;
    for (const type of TYPES) {
      const n = max[type] | 0;
      if (!n) continue;
      total += n;
      const mk = (far) => {
        const m = makeVehicleMesh(makeVehicleGeometry(type, far), n);
        m.name = `NT_Veh_${type}${far ? '_far' : ''}`;
        m.count = 0;
        m.frustumCulled = false;
        m.castShadow = !far;
        m.receiveShadow = !far;
        m.userData.dynamicMotion = true;
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        if (far) { m.layers.set(layer); m.userData.noFarShadow = true; }
        this.group.add(m);
        return m;
      };
      if (type === 'scooter') { // xe máy trống + người thật ngồi trên (khi đã nạp xong)
        const m = this.xeTrong = makeVehicleMesh(makeScooter(false, true), n); m.name = 'NT_Veh_scooter_trong'; m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = m.receiveShadow = true;
        m.userData.dynamicMotion = m.userData.noFarShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); this.nTrong = 0;
        this.lai = new NguoiThat(this.group, layer, n * 2); this.dangLai = new Map();
      }
      this.sets[type] = { max: n, near: mk(false), far: mk(true), total: 0, nNear: 0, nFar: 0, dim: VEHICLE_DIMS[type] };
    }
    this.shadow = makeContactShadow(Math.max(1, total));
    this.shadow.count = 0;
    this.shadow.frustumCulled = false;
    this.shadow.layers.set(layer);
    this.shadow.userData.dynamicMotion = true;
    this.shadow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.shadow);
    // vệt sáng đèn pha trên mặt đường ban đêm (không phải đèn thật nên gần như không tốn gì)
    this.beam = makeBeamPool(Math.max(1, total));
    this.beam.layers.set(layer);
    this.beam.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, total) * 3).fill(1), 3);
    this.beam.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.beam);
    this._nBeam = 0; this._night = 0;
    this.glare = makeGlare(GLARE_MAX); // quầng chói khi xe AI nháy pha (đèn xa vài chục mét chỉ còn vài điểm ảnh)
    this.glare.layers.set(layer);
    this.group.add(this.glare);
    this._nGlare = 0;
    this._nShadow = 0;
    this._frame = 0;
    this._list = Object.values(this.sets);
  }

  // số tam giác mỗi loại [gần, xa]
  get triangles() {
    const out = {};
    for (const [t, s] of Object.entries(this.sets)) out[t] = [s.near.geometry.userData.triangles, s.far.geometry.userData.triangles];
    return out;
  }

  begin(camPos) {
    this._cam.copy(camPos);
    for (const s of this._list) s.total = s.nNear = s.nFar = 0;
    this._nShadow = this._nBeam = this._nGlare = 0;
    if (this.lai) { this.nTrong = 0; this.lai.begin(camPos.x, camPos.z); this.coLai = NGUOI.ready && NGUOI.bat; }
  }

  // v: { x, y, z, yaw, pitch, roll, spin, steer, brake, left, right, color, seed, id, taxi? }
  // pitch/roll theo quy ước Euler 'YXZ' của three.js (pitch > 0: mũi chúc xuống); steer > 0: rẽ trái
  add(type, v) {
    const s = this.sets[type];
    if (!s || s.total >= s.max) return false;
    const dx = v.x - this._cam.x, dz = v.z - this._cam.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d >= FAR_B) return false;
    s.total++;
    this._e.set(v.pitch || 0, v.yaw || 0, v.roll || 0, 'YXZ');
    this._q.setFromEuler(this._e);
    this._m.compose(this._p.set(v.x, v.y, v.z), this._q, this._s.set(1, 1, 1));

    const seed = (v.seed ?? v.id ?? 0) + 0.5;
    const h1 = frac(Math.sin(seed * 12.9898) * 43758.5453);
    const h2 = frac(Math.sin(seed * 78.233) * 24634.6345);
    const h3 = frac(Math.sin(seed * 39.425) * 17431.123);
    let flags = 0, pl;
    if (type === 'scooter') {
      if (h1 < 0.5) flags |= F_PILLION;
      if (!(flags & F_PILLION) && h2 < 0.3) flags |= F_PACK;
      if (flags & F_PILLION && h2 < 0.35) flags |= F_PACK2;
      pl = (h3 * 6) | 0;
    } else {
      const car = type === 'sedan' || type === 'hatch' || type === 'suv';
      const taxi = car && (v.taxi ?? h1 < 0.2);
      if (taxi) flags |= F_TAXI;
      pl = !car || taxi ? 8 + ((h3 * 4) | 0) : (h3 * 8) | 0;
    }
    this._c.set(v.color ?? 0xdddddd);
    const blink = (v.left ? 1 : 0) | (v.right ? 2 : 0) | (v.flash ? 4 : 0);
    const spin = (v.spin || 0) % (Math.PI * 2);

    const nearF = 1 - smooth(NEAR_A, NEAR_B, d);
    const farCut = smooth(FAR_A, FAR_B, d);
    if (nearF > 0 && type === 'scooter' && this.coLai && !trongKhung(v.x, v.y, v.z, d)) { /* ngoài khung nhìn */ } else if (nearF > 0 && type === 'scooter' && this.coLai) {
      const mo = nearF >= 1 ? 1 : nearF, hai = !!(flags & F_PILLION), k = v.seed ?? v.id ?? 0;
      this._put(this.xeTrong, this.nTrong++, spin, v.steer || 0, v.brake || 0, blink, mo, flags, h2, pl);
      let L = this.dangLai.get(k); if (!L) { if (this.dangLai.size > 400) this.dangLai.clear(); L = [chonLai(k * 7919 | 0, false), chonLai(k * 7919 | 0, true)]; if (flags & F_PACK) L[0].deo.push('balo'); if (flags & F_PACK2) L[1].deo.push('balo'); this.dangLai.set(k, L); }
      this.lai.addLai(this._m, 'lai', L[0], d, mo < 1 ? 1 - mo : 0); if (hai) this.lai.addLai(this._m, 'sau', L[1], d, mo < 1 ? 1 - mo : 0);
    } else if (nearF > 0) this._put(s.near, s.nNear++, spin, v.steer || 0, v.brake || 0, blink, nearF >= 1 ? 1 : nearF, flags, h2, pl);
    if (nearF < 1) this._put(s.far, s.nFar++, spin, v.steer || 0, v.brake || 0, blink, nearF > 0 ? -nearF : 1 - farCut, flags, h2, pl);

    if (v.flash && this._nGlare + 2 <= GLARE_MAX) {
      const e = this._m.elements;
      if (e[8] * (this._cam.x - v.x) + e[10] * (this._cam.z - v.z) > 0.35 * d) { // chỉ chói khi mắt ở phía trước mũi xe
        const bike = type === 'scooter', w = bike ? 0.03 : s.dim.wid * 0.31, h = bike ? 0.95 : type === 'bus' || type === 'truck' ? 1.0 : 0.72, f = s.dim.len / 2 + 0.06;
        const a = this.glare.geometry.attributes.position.array;
        for (let side = -1; side <= 1; side += 2) {
          const o = this._nGlare++ * 3;
          a[o] = e[12] + e[0] * w * side + e[4] * h + e[8] * f; a[o + 1] = e[13] + e[1] * w * side + e[5] * h + e[9] * f; a[o + 2] = e[14] + e[2] * w * side + e[6] * h + e[10] * f;
        }
      }
    }

    if (this._night && d < 260) {
      this.beam.instanceColor.array.fill(v.flash ? 3.2 : v.lit ? 0.25 : 1, this._nBeam * 3, this._nBeam * 3 + 3); // xe đã có đèn thật thì vệt giả mờ đi
      const e = this._m.elements, a = this.beam.instanceMatrix.array, o = this._nBeam++ * 16, bike = type === 'scooter';
      const w = bike ? 3.4 : 7.2, l = bike ? 9 : 15, f = s.dim.len / 2 + l / 2 - 0.4;
      a[o] = e[0] * w; a[o + 1] = e[1] * w; a[o + 2] = e[2] * w; a[o + 3] = 0;
      a[o + 4] = e[4]; a[o + 5] = e[5]; a[o + 6] = e[6]; a[o + 7] = 0;
      a[o + 8] = e[8] * l; a[o + 9] = e[9] * l; a[o + 10] = e[10] * l; a[o + 11] = 0;
      a[o + 12] = e[12] + e[8] * f; a[o + 13] = e[13] + e[9] * f + 0.035; a[o + 14] = e[14] + e[10] * f; a[o + 15] = 1;
    }

    if (d < 160) {
      const i = this._nShadow++;
      const e = this._m.elements, w = s.dim.wid, l = s.dim.len;
      const bike = type === 'scooter';
      const sx = bike ? 0.85 : w * 1.22, sz = bike ? l * 1.1 : l * 1.12;
      const a = this.shadow.instanceMatrix.array, o = i * 16;
      a[o] = e[0] * sx; a[o + 1] = e[1] * sx; a[o + 2] = e[2] * sx; a[o + 3] = 0;
      a[o + 4] = e[4]; a[o + 5] = e[5]; a[o + 6] = e[6]; a[o + 7] = 0;
      a[o + 8] = e[8] * sz; a[o + 9] = e[9] * sz; a[o + 10] = e[10] * sz; a[o + 11] = 0;
      a[o + 12] = e[12]; a[o + 13] = e[13] + 0.02; a[o + 14] = e[14]; a[o + 15] = 1;
    }
    return true;
  }

  _put(mesh, i, spin, steer, brake, blink, fade, flags, rnd, pl) {
    mesh.setMatrixAt(i, this._m);
    const at = mesh.geometry.attributes, c = this._c;
    at.iState.setXYZW(i, spin, steer, brake, blink);
    at.iMisc.setXYZW(i, fade, flags, rnd, pl);
    at.iColor.setXYZ(i, c.r, c.g, c.b);
  }

  end({ night = false, time = 0 } = {}) {
    uniforms.uNight.value = +night;
    uniforms.uBlink.value = (time * 1.4) % 1 < 0.55 ? 1 : 0;
    uniforms.uFrame.value = (this._frame = (this._frame + 1) % 8);
    for (const s of this._list) {
      flush(s.near, s.nNear);
      flush(s.far, s.nFar);
    }
    if (this.lai) { flush(this.xeTrong, this.nTrong); this.lai.end(uniforms.uFrame.value); }
    this._night = +night;
    this.beam.count = this._nBeam; this.beam.visible = this._nBeam > 0;
    if (this._nBeam) this.beam.instanceMatrix.needsUpdate = this.beam.instanceColor.needsUpdate = true;
    this.glare.geometry.setDrawRange(0, this._nGlare);
    this.glare.visible = this._nGlare > 0;
    if (this._nGlare) this.glare.geometry.attributes.position.needsUpdate = true;
    this.shadow.count = this._nShadow;
    this.shadow.visible = this._nShadow > 0;
    if (this._nShadow) this.shadow.instanceMatrix.needsUpdate = true;
  }
}

function frac(x) { return x - Math.floor(x); }
function flush(m, n) {
  m.count = n;
  m.visible = n > 0;
  if (!n) return;
  const at = m.geometry.attributes;
  m.instanceMatrix.needsUpdate = true;
  at.iState.needsUpdate = true;
  at.iMisc.needsUpdate = true;
  at.iColor.needsUpdate = true;
}
