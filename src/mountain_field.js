// ĐỊA HÌNH ĐÈO: độ cao thật (Copernicus 30 m, tools/biome/build_mountain.py) + con đường khoét vào sườn núi.
// Tệp này chỉ tính toán (không dính three.js): cao độ tại mọi điểm, tìm chỗ gần nhất trên đường, loại mặt đất.
//  - Sườn tự nhiên: nội suy bậc 3 từ lưới 15 m, cộng khe rãnh và gồ ghề nhỏ hơn 30 m mà vệ tinh không thấy.
//  - Quanh đường: đào taluy dương dốc ~50°, đắp taluy âm ~36°, rãnh thoát nước phía núi, như nền đường đèo thật.
// Toạ độ: mét, gốc ở tâm khu (X đông, Z nam), Y = độ cao thật − y0.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const HALF_W = 4.15;     // nửa bề rộng mặt nhựa (m)
export const SHOULDER = 0.85;   // lề đá dăm
export const DITCH = 0.95;      // rãnh thoát nước phía núi
const REACH = 64;               // đường ảnh hưởng địa hình tới chừng này (m)
const GC = 32;                  // ô lưới tra đường

function hash2(ix, iz) { let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
}

export class MountainField {
  constructor(meta, buf) {
    this.meta = meta;
    const N = meta.near, F = meta.far, nn = N.n * N.n, nf = F.n * F.n;
    const dec = (off, n, g) => { const u = new Uint16Array(buf, off, n), o = new Float32Array(n), k = (g.hi - g.lo) / 65535; for (let i = 0; i < n; i++) o[i] = g.lo + u[i] * k - meta.y0; return o; };
    this.H = dec(0, nn, N); this.far = dec(nn * 2, nf, F);
    const off = (nn + nf) * 2, rb = off % 4 ? buf.slice(off) : buf, r = new Float32Array(rb, off % 4 ? 0 : off, meta.road.n * 3);
    this.halfW = meta.road.halfW || HALF_W; this.half = N.half; this.pads = meta.pads || [];
    this._road(r, meta.road.n, meta.road.ds);
    this._q = { d: 1e9, lat: 0, s: 0, i: 0, y: 0, w: HALF_W, d2: 1e9, y2: 0, lat2: 0, w2: HALF_W, i2: 0, bank: 0, bank2: 0 };
  }

  _road(r, n, ds) {
    const S = this.S = { n, ds, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), tx: new Float32Array(n), tz: new Float32Array(n), k: new Float32Array(n), w: new Float32Array(n), bank: new Float32Array(n), hill: new Float32Array(n), solid: new Uint8Array(n) };
    for (let i = 0; i < n; i++) { S.x[i] = r[i * 3]; S.y[i] = r[i * 3 + 1]; S.z[i] = r[i * 3 + 2]; }
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = S.x[b] - S.x[a], dz = S.z[b] - S.z[a], l = Math.hypot(dx, dz) || 1;
      S.tx[i] = dx / l; S.tz[i] = dz / l;
    }
    const raw = new Float32Array(n);
    for (let i = 1; i < n - 1; i++) raw[i] = (S.tx[i - 1] * S.tz[i + 1] - S.tz[i - 1] * S.tx[i + 1]) / (2 * ds); // > 0: cua phải
    for (let i = 0; i < n; i++) { let s = 0, m = 0; for (let j = -5; j <= 5; j++) { const q = i + j; if (q >= 0 && q < n) { s += raw[q]; m++; } } S.k[i] = s / m; }
    for (let i = 0; i < n; i++) {
      const ak = Math.abs(S.k[i]);
      S.w[i] = this.halfW + clamp((ak - 0.008) * 34, 0, this.halfW < 3.5 ? 1.7 : 1.15);          // cua gắt thì nới rộng mặt đường
      S.bank[i] = clamp(-S.k[i] * 1.5, -0.055, 0.055);              // siêu cao: nghiêng vào phía trong cua (lat dương = bên phải)
    }
    // vạch tim liền = đoạn cấm vượt: cua R < 111 m (cách mép ~4 m thì nhìn xa < 60 m), kéo thêm 40 m mỗi đầu,
    // đoạn đứt ngắn hơn 120 m giữa hai cua thì nối liền. S.zones: [[đầu, cuối], ...] theo chỉ số (biển P.125 đọc ở đây)
    const zones = this.S.zones = [];
    for (let i = 0; i < n; i++) if (Math.abs(S.k[i]) > 0.009) {
      const a = Math.max(0, i - 10), b = Math.min(n - 1, i + 10), z = zones[zones.length - 1];
      if (z && a - z[1] < 30) z[1] = b; else zones.push([a, b]);
    }
    for (const [a, b] of zones) S.solid.fill(1, a, b + 1);
    S.len = (n - 1) * ds;
    // phía núi: so độ cao tự nhiên hai bên
    for (let i = 0; i < n; i++) { const px = -S.tz[i], pz = S.tx[i]; S.hill[i] = this.dem(S.x[i] + px * 12, S.z[i] + pz * 12) - this.dem(S.x[i] - px * 12, S.z[i] - pz * 12); }
    const h2 = S.hill.slice(); for (let i = 0; i < n; i++) { let s = 0, m = 0; for (let j = -4; j <= 4; j++) { const q = i + j; if (q >= 0 && q < n) { s += h2[q]; m++; } } S.hill[i] = s / m; }
    this.grid = new Map();
    for (let i = 0; i < n - 1; i++) {
      const x0 = Math.floor((S.x[i] - REACH) / GC), x1 = Math.floor((S.x[i] + REACH) / GC), z0 = Math.floor((S.z[i] - REACH) / GC), z1 = Math.floor((S.z[i] + REACH) / GC);
      for (let a = x0; a <= x1; a++) for (let b = z0; b <= z1; b++) { const k = (a + 512) * 1024 + b + 512; let l = this.grid.get(k); if (!l) this.grid.set(k, l = []); l.push(i); }
    }
  }

  // độ cao vệ tinh (Catmull-Rom); ra ngoài lưới gần thì lấy lưới xa
  dem(x, z) {
    const g = this.meta.near, u = (x + g.half) / g.cell, v = (z + g.half) / g.cell, n = g.n;
    const e = Math.min(u, v, n - 1 - u, n - 1 - v);
    if (e < 1.01) return this.demFar(x, z);
    const h = this._cubic(this.H, n, u, v);
    if (e > 14) return h;
    const t = smooth(1, 14, e);
    return h * t + this.demFar(x, z) * (1 - t);
  }
  demFar(x, z) {
    const g = this.meta.far, n = g.n, u = clamp((x + g.half) / g.cell, 1.01, n - 2.02), v = clamp((z + g.half) / g.cell, 1.01, n - 2.02);
    return this._cubic(this.far, n, u, v);
  }
  _cubic(H, n, u, v) {
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    const a2 = a * a, a3 = a2 * a, b2 = b * b, b3 = b2 * b;
    const x0 = -0.5 * a3 + a2 - 0.5 * a, x1 = 1.5 * a3 - 2.5 * a2 + 1, x2 = -1.5 * a3 + 2 * a2 + 0.5 * a, x3 = 0.5 * a3 - 0.5 * a2;
    const z0 = -0.5 * b3 + b2 - 0.5 * b, z1 = 1.5 * b3 - 2.5 * b2 + 1, z2 = -1.5 * b3 + 2 * b2 + 0.5 * b, z3 = 0.5 * b3 - 0.5 * b2;
    let k = (j - 1) * n + i - 1;
    const r0 = H[k] * x0 + H[k + 1] * x1 + H[k + 2] * x2 + H[k + 3] * x3; k += n;
    const r1 = H[k] * x0 + H[k + 1] * x1 + H[k + 2] * x2 + H[k + 3] * x3; k += n;
    const r2 = H[k] * x0 + H[k + 1] * x1 + H[k + 2] * x2 + H[k + 3] * x3; k += n;
    const r3 = H[k] * x0 + H[k + 1] * x1 + H[k + 2] * x2 + H[k + 3] * x3;
    return r0 * z0 + r1 * z1 + r2 * z2 + r3 * z3;
  }

  // Điểm gần nhất trên đường (và nhánh thứ hai nếu đường lượn lại gần). Trả đối tượng dùng chung!
  // lat > 0: bên phải chiều đi lên đèo
  near(x, z) {
    const q = this._q; q.d = q.d2 = 1e9;
    const l = this.grid.get((Math.floor(x / GC) + 512) * 1024 + Math.floor(z / GC) + 512);
    if (!l) return q;
    const S = this.S; let b1 = 1e9, i1 = -1, t1 = 0, b2 = 1e9, i2 = -1, t2 = 0;
    for (let m = 0; m < l.length; m++) {
      const i = l[m], ax = S.x[i], az = S.z[i], dx = S.x[i + 1] - ax, dz = S.z[i + 1] - az, px = x - ax, pz = z - az;
      const t = clamp((px * dx + pz * dz) / (dx * dx + dz * dz), 0, 1), ex = px - dx * t, ez = pz - dz * t, d = ex * ex + ez * ez;
      if (d < b1) { if (i1 >= 0 && Math.abs(i - i1) > 28) { b2 = b1; i2 = i1; t2 = t1; } b1 = d; i1 = i; t1 = t; } else if (d < b2 && Math.abs(i - i1) > 28) { b2 = d; i2 = i; t2 = t; }
    }
    if (i2 >= 0 && Math.abs(i2 - i1) <= 28) i2 = -1;
    const put = (i, t, s) => {
      const j = i + 1, L = (a) => a[i] + (a[j] - a[i]) * t, tx = L(S.tx), tz = L(S.tz), lat = (x - S.x[i] - (S.x[j] - S.x[i]) * t) * -tz + (z - S.z[i] - (S.z[j] - S.z[i]) * t) * tx;
      if (s) { q.i2 = i; q.d2 = Math.sqrt(b2); q.lat2 = lat; q.y2 = L(S.y); q.w2 = L(S.w); q.bank2 = L(S.bank); }
      else { q.i = i; q.s = (i + t) * S.ds; q.d = Math.sqrt(b1); q.lat = lat; q.y = L(S.y); q.w = L(S.w); q.bank = L(S.bank); }
    };
    if (i1 >= 0) put(i1, t1, false);
    if (i2 >= 0) put(i2, t2, true);
    return q;
  }

  // cao độ mặt nhựa tại vị trí ngang lat
  roadY(q) { return q.y + clamp(q.lat, -q.w - 1, q.w + 1) * q.bank; }

  // khe rãnh và gồ ghề nhỏ
  detail(x, z) {
    const a = vnoise(x * 0.021 + 7.3, z * 0.021), r = 1 - Math.abs(a * 2 - 1);
    return (r * r - 0.4) * 5.0 + (vnoise(x * 0.063, z * 0.063 + 3.1) - 0.5) * 3.2 + (vnoise(x * 0.17 + 1.7, z * 0.17) - 0.5) * 1.3 + (vnoise(x * 0.47, z * 0.47 + 9.2) - 0.5) * 0.42;
  }

  // giới hạn đào / đắp của một nhánh đường tại khoảng cách ad (tính từ tim)
  _bounds(ad, w, y, cut, jag) {
    const e = w + SHOULDER + (cut ? DITCH : 0.25), t = Math.max(0, ad - e);
    const u = Math.max(0, t - 1.3); // 1,3 m đầu là dải nối thẳng với lưới lề đường
    this._up = y + (cut ? 0 : -0.05) + Math.min(t, 1.3) * 0.8 + u * (1.24 + jag * 0.6) - (t > 9 ? (t - 9) * 0.35 : 0);
    this._lo = y - 0.12 - t * 0.70 - u * jag * 0.12;
    return t;
  }

  // sân bằng (bãi đỗ cuối đường): 1 = trong sân, 0 = ngoài hẳn
  padAt(x, z) { let k = 0; for (const p of this.pads) { const d = Math.hypot(x - p[0], z - p[1]); if (d < p[2] + 16) { const t = smooth(p[2] + 16, p[2], d); if (t > k) { k = t; this._padY = p[3] - 0.14; } } } return k; }

  // Cao độ mặt đất. cell = cỡ ô lưới đang dựng (ô to thì hạ đất sâu hơn dưới mặt đường để không trồi lên)
  height(x, z, cell = 1) {
    let h = this.dem(x, z);
    const pad = this.pads.length ? this.padAt(x, z) : 0, padY = this._padY;
    const q = this.near(x, z);
    if (q.d > REACH) { h += this.detail(x, z) * (1 - pad); return pad ? h + (padY - h) * pad : h; }
    const damp = smooth(3, 34, q.d - q.w);
    h += this.detail(x, z) * (0.12 + 0.88 * damp) * (1 - pad);
    if (pad) h += (padY - h) * pad;
    const S = this.S, jag = vnoise(x * 0.11 + 4.4, z * 0.11) - 0.35 + (vnoise(x * 0.4, z * 0.4) - 0.5) * 0.5;
    const cut = S.hill[q.i] * q.lat > 0;
    this._bounds(q.d, q.w, this.roadY(q), cut, jag);
    let lo = this._lo, up = this._up;
    if (q.d2 < REACH) {
      const cut2 = S.hill[q.i2] * q.lat2 > 0, y2 = q.y2 + clamp(q.lat2, -q.w2 - 1, q.w2 + 1) * q.bank2;
      this._bounds(q.d2, q.w2, y2, cut2, jag);
      const lo2 = Math.max(lo, this._lo), up2 = Math.min(up, this._up);
      if (lo2 > up2) { const a = Math.max(0, q.d - q.w - 2), b = Math.max(0, q.d2 - q.w2 - 2), t = smooth(0.12, 0.88, a / (a + b + 1e-3)); lo = up = this.roadY(q) * (1 - t) + y2 * t; } else { lo = lo2; up = up2; }
    }
    h = clamp(h, lo, up);
    // dưới mặt đường và lề: chìm hẳn xuống, phần nhìn thấy do lưới đường lo
    const edge = q.w + SHOULDER + (cut ? DITCH : 0) - 0.15, k = q.d - edge;
    const under = 0.65 + (cell > 1 ? cell * 0.75 : 0);
    if (k < under) h = Math.min(h, this.roadY(q) - (cut ? 0.62 : 0.55) - (cell > 1 ? cell * 0.3 : 0));
    return h;
  }

  // Loại đất cho rải cây và âm thanh: 0 rừng, 1 đá / vách, 2 lề đường cỏ thấp, 3 không mọc gì (mặt đường, rãnh)
  kind(x, z, ny) {
    if (this.pads.length && this.padAt(x, z) > 0.55) return 3;
    const q = this.near(x, z), e = q.d - q.w - SHOULDER;
    if (e < 0.35) return 3;
    const cut = this.S.hill[q.i] * q.lat > 0;
    if (cut && e < DITCH + 0.3) return 3;
    if (e < 4.5 && ny > 0.8) return 2;
    if (ny < 0.62) return 1;
    return e < 3.0 ? 2 : 0;
  }
}

export async function loadMountain(url, assetUrl) {
  const [meta, buf] = await Promise.all([fetch(assetUrl(url + '.json')).then((r) => r.json()), fetch(assetUrl(url + '.bin')).then((r) => r.arrayBuffer())]);
  return new MountainField(meta, buf);
}
