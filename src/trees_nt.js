import * as THREE from 'three';

// CÂY NHA TRANG: cây phố (bàng, phượng/me, sao đen/viết) và dừa. Mọi thứ sinh bằng code, không tải tài sản ngoài.
// - 1 ảnh ghép (atlas) vẽ bằng canvas: cụm lá, tàu dừa, vỏ cây, vôi gốc → mỗi cây (thân + cành + lá + bồn đất) là MỘT
//   lưới, MỘT vật liệu: mỗi ô phố tốn 3 lệnh vẽ cây phố gần + 1 xa, dừa 2 gần + 1 xa.
// - Mip của atlas được bù độ phủ alpha để lá không "tan" ở xa (bóng đổ dùng chung ảnh này nên cũng đúng).
// - Gần (< ~90 m) ≤ 900 tam giác, xa ≤ 150; vùng chuyển 80–100 m trộn bằng nhiễu (TAA làm mịn) nên không nhảy hình.

const LOD_IN = 80, LOD_OUT = 100;   // m: dải trộn giữa bản gần và bản xa
const LOD_STEP = 3;                 // m: camera đi quá ngần này mới xếp lại danh sách
const ALPHA_CUT = 0.4;
const AW = 1024, AH = 2048;

// Ô trong atlas [x, y, rộng, cao] (điểm ảnh)
const TILE = {
  bang: [0, 0, 512, 512], phuong: [512, 0, 512, 512], sao: [0, 512, 512, 512], far: [512, 512, 512, 512],
  frond: [0, 1024, 1024, 256], dry: [0, 1280, 1024, 256],
  bark: [0, 1536, 256, 448], lime: [256, 1536, 256, 448], palm: [512, 1536, 256, 448], palmLime: [768, 1536, 256, 448],
  white: [0, 1984, 64, 64],
};

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- ảnh ghép
const hsl = (h, s, l) => `hsl(${h.toFixed(0)},${s.toFixed(0)}%,${l.toFixed(0)}%)`;

// Một lá: hai nửa sáng/tối + gân giữa. `fat` > 0.5 = phình về phía ngọn (lá bàng)
function leaf(ctx, x, y, len, wid, ang, h, s, l, fat = 0.5) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  for (const side of [-1, 1]) {
    ctx.fillStyle = hsl(h, s, l + side * 2.5);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * fat, side * wid, len, 0);
    ctx.lineTo(0, 0);
    ctx.fill();
  }
  if (len > 30) {
    ctx.strokeStyle = hsl(h - 8, s, l + 13);
    ctx.lineWidth = Math.max(1, len * 0.018);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len * 0.86, 0); ctx.stroke();
  }
  ctx.restore();
}

function twig(ctx, ax, ay, bx, by, w) {
  ctx.strokeStyle = '#4e4334';
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
}

// Điểm ngẫu nhiên trong đĩa bán kính r quanh tâm ô 512
function inDisc(R, r) {
  const a = R() * Math.PI * 2, d = Math.sqrt(R()) * r;
  return [256 + Math.cos(a) * d, 256 + Math.sin(a) * d];
}

function paintBang(ctx, R) {
  // lá to hình trứng ngược, mọc thành hoa thị ở đầu cành
  const heads = [[256, 256]];
  for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + R() * 0.5; heads.push([256 + Math.cos(a) * (115 + R() * 25), 256 + Math.sin(a) * (115 + R() * 25)]); }
  for (const [hx, hy] of heads) twig(ctx, 256, 256, hx, hy, 7);
  for (const [hx, hy] of heads) {
    const n = 8 + (R() * 3 | 0), a0 = R() * 6.28;
    for (let k = 0; k < n; k++) {
      const red = R() < 0.003;
      leaf(ctx, hx, hy, 72 + R() * 42, 36 + R() * 14, a0 + k * 6.283 / n + (R() - 0.5) * 0.5,
        red ? 22 + R() * 20 : 76 + R() * 22, red ? 55 : 36 + R() * 12, red ? 34 : 17 + R() * 26, 0.68);
    }
  }
}

function paintPhuong(ctx, R) {
  // lá kép lông chim hai lần: rất nhiều lá chét li ti
  for (let i = 0; i < 46; i++) {
    const [x, y] = inDisc(R, 150);
    const a = R() * 6.28, L = 70 + R() * 55, h = 74 + R() * 20, l = 21 + R() * 27;
    const c = Math.cos(a), s = Math.sin(a);
    twig(ctx, x, y, x + c * L, y + s * L, 2);
    for (let k = 1; k < 10; k++) {
      const u = k / 10, px = x + c * L * u, py = y + s * L * u, len = 22 - u * 7;
      for (const side of [-1, 1]) leaf(ctx, px, py, len, len * 0.36, a + side * 1.25, h, 42, l + (R() - 0.5) * 7);
    }
  }
}

function paintSao(ctx, R) {
  for (let i = 0; i < 12; i++) { const [x, y] = inDisc(R, 160); twig(ctx, 256, 256, x, y, 4); }
  for (let i = 0; i < 190; i++) {
    const [x, y] = inDisc(R, 190);
    const a = Math.atan2(y - 256, x - 256) + (R() - 0.5) * 2.6;
    leaf(ctx, x, y, 44 + R() * 24, 18 + R() * 7, a, 82 + R() * 24, 30 + R() * 12, 15 + R() * 26);
  }
}

function paintFar(ctx, R) {
  for (let i = 0; i < 520; i++) {
    const [x, y] = inDisc(R, 210);
    leaf(ctx, x, y, 34 + R() * 26, 16 + R() * 9, R() * 6.28, 78 + R() * 22, 34 + R() * 10, 22 + R() * 17);
  }
}

function paintFrond(ctx, R, dry) {
  const col = (dl) => dry ? hsl(30 + R() * 12, 34 + R() * 14, 33 + R() * 15 + dl) : hsl(70 + R() * 18, 38 + R() * 12, 23 + R() * 14 + dl);
  const N = 46;
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1);
    const x = 44 + u * 930;
    const len = 150 * (0.55 + 0.45 * Math.sin(Math.min(1, u * 1.15 + 0.1) * Math.PI)) * (u > 0.85 ? 1 - (u - 0.85) * 3.2 : 1);
    for (const s of [-1, 1]) {
      if (R() < (dry ? 0.18 : 0.04)) continue;
      const ex = x + len * (0.55 + u * 0.3) + (R() - 0.5) * 18, ey = 128 + s * Math.min(122, len * (0.82 - u * 0.2) + R() * 10);
      ctx.fillStyle = col(s * 2);
      ctx.beginPath();
      ctx.moveTo(x - 11, 128);
      ctx.quadraticCurveTo((x + ex) / 2 + 4, (128 + ey) / 2 + s * 6, ex, ey);
      ctx.quadraticCurveTo((x + ex) / 2 - 17, (128 + ey) / 2, x + 11, 128);
      ctx.fill();
    }
  }
  ctx.strokeStyle = dry ? '#8a6b3c' : '#8c8a3e';
  ctx.lineCap = 'round';
  for (const [x0, x1, w] of [[4, 330, 13], [330, 700, 8], [700, 1008, 4]]) {
    ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(x0, 128); ctx.lineTo(x1, 128); ctx.stroke();
  }
}

// Vỏ cây phố: nâu xám, rãnh dọc, đốm địa y. limeTop = chiều cao (tỉ lệ ô, tính từ đáy) lớp vôi quét gốc
function paintBark(ctx, R, limeTop) {
  const W = 256, H = 448;
  ctx.fillStyle = '#6b6154'; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) {
    const x = R() * W, y = R() * H;
    ctx.fillStyle = R() < 0.55 ? `rgba(40,32,24,${0.12 + R() * 0.3})` : `rgba(170,160,138,${0.08 + R() * 0.22})`;
    ctx.fillRect(x, y, 2 + R() * 5, 8 + R() * 34);
  }
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `rgba(150,156,132,${0.15 + R() * 0.2})`;
    ctx.beginPath(); ctx.ellipse(R() * W, R() * H, 6 + R() * 20, 4 + R() * 14, R() * 3, 0, 7); ctx.fill();
  }
  if (!limeTop) return;
  // vôi: ngà đục, mép trên lởm chởm, bám không đều
  const y0 = H * (1 - limeTop);
  ctx.fillStyle = 'rgba(196,192,178,0.93)';
  ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 8) ctx.lineTo(x, y0 + Math.sin(x * 0.07) * 7 + (R() - 0.5) * 22);
  ctx.lineTo(W, H); ctx.fill();
  for (let i = 0; i < 420; i++) {
    const y = y0 + R() * (H - y0);
    ctx.fillStyle = R() < 0.6 ? `rgba(95,86,72,${0.1 + R() * 0.25})` : `rgba(218,214,200,${0.2 + R() * 0.3})`;
    ctx.fillRect(R() * W, y, 2 + R() * 4, 4 + R() * 16);
  }
  for (let i = 0; i < 90; i++) { // chân bám đất bẩn
    ctx.fillStyle = `rgba(105,88,66,${0.15 + R() * 0.25})`;
    ctx.fillRect(R() * W, H - R() * R() * 60, 6 + R() * 18, 3 + R() * 9);
  }
}

// Vỏ dừa: xám nâu nhạt, vân ngang mảnh (sẹo bẹ lá) + nứt dọc nhỏ
function paintPalmBark(ctx, R, limeTop) {
  const W = 256, H = 448;
  ctx.fillStyle = '#8f897f'; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 700; i++) {
    ctx.fillStyle = R() < 0.5 ? `rgba(72,62,50,${0.08 + R() * 0.2})` : `rgba(190,182,166,${0.08 + R() * 0.2})`;
    ctx.fillRect(R() * W, R() * H, 2 + R() * 3, 5 + R() * 18);
  }
  for (let y = 10; y < H - 6; y += 30 + R() * 16) {
    const ph = R() * 6.28;
    for (const [dy, w, c] of [[0, 4, 'rgba(66,56,44,0.62)'], [5, 4, 'rgba(196,188,170,0.55)']]) {
      ctx.strokeStyle = c; ctx.lineWidth = w;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 16) ctx[x ? 'lineTo' : 'moveTo'](x, y + dy + Math.sin(x / W * 12.566 + ph) * 3.5);
      ctx.stroke();
    }
  }
  if (!limeTop) return;
  const y0 = H * (1 - limeTop);
  ctx.fillStyle = 'rgba(194,190,177,0.85)';
  ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 8) ctx.lineTo(x, y0 + (R() - 0.5) * 24);
  ctx.lineTo(W, H); ctx.fill();
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(100,90,74,${0.1 + R() * 0.22})`;
    ctx.fillRect(R() * W, y0 + R() * (H - y0), 3 + R() * 9, 2 + R() * 6);
  }
}

// Ghép ảnh + tự tạo mip. Mỗi ô lá: nhân alpha ở từng mip để tỉ lệ điểm vượt ngưỡng giữ như ảnh gốc.
function makeAtlas() {
  const data = new Uint8Array(AW * AH * 4);
  const cv = document.createElement('canvas');
  const paint = (key, fn) => {
    const [x0, y0, w, h] = TILE[key];
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    fn(ctx, rng(x0 * 7 + y0 + 11));
    const src = ctx.getImageData(0, 0, w, h).data;
    // điểm trong suốt nhận màu trung bình của ô để mip không viền đen
    let r = 0, g = 0, b = 0, sum = 0;
    for (let i = 0; i < src.length; i += 4) { const a = src[i + 3]; r += src[i] * a; g += src[i + 1] * a; b += src[i + 2] * a; sum += a; }
    r /= sum; g /= sum; b /= sum;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, o = ((y0 + y) * AW + x0 + x) * 4, a = src[i + 3];
      data[o] = a > 8 ? src[i] : r; data[o + 1] = a > 8 ? src[i + 1] : g; data[o + 2] = a > 8 ? src[i + 2] : b;
      data[o + 3] = a;
    }
  };
  paint('bang', paintBang);
  paint('phuong', paintPhuong);
  paint('sao', paintSao);
  paint('far', paintFar);
  paint('frond', (c, R) => paintFrond(c, R, false));
  paint('dry', (c, R) => paintFrond(c, R, true));
  paint('bark', (c, R) => paintBark(c, R, 0));
  paint('lime', (c, R) => paintBark(c, R, 0.74));
  paint('palm', (c, R) => paintPalmBark(c, R, 0));
  paint('palmLime', (c, R) => paintPalmBark(c, R, 0.72));
  paint('white', (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 64, 64); });

  const cut = ALPHA_CUT * 255;
  const leafTiles = ['bang', 'phuong', 'sao', 'far', 'frond', 'dry'].map((k) => TILE[k]);
  const coverage = (img, iw, [x, y, w, h], k) => {
    let n = 0;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (img[(j * iw + i) * 4 + 3] * k > cut) n++;
    return n / (w * h);
  };
  const base = leafTiles.map((t) => coverage(data, AW, t, 1));
  const mipmaps = [{ data, width: AW, height: AH }];
  let prev = data, w = AW, h = AH;
  for (let level = 1; w > 1 || h > 1; level++) {
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), next = new Uint8Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      const o = (y * nw + x) * 4;
      let r = 0, g = 0, b = 0, a = 0, ws = 0;
      for (let k = 0; k < 4; k++) {
        const i = (Math.min(h - 1, y * 2 + (k >> 1)) * w + Math.min(w - 1, x * 2 + (k & 1))) * 4;
        const wt = prev[i + 3] + 1;
        r += prev[i] * wt; g += prev[i + 1] * wt; b += prev[i + 2] * wt; a += prev[i + 3]; ws += wt;
      }
      next[o] = r / ws; next[o + 1] = g / ws; next[o + 2] = b / ws; next[o + 3] = a / 4;
    }
    const out = next.slice();
    leafTiles.forEach((t, ti) => {
      const r = t.map((v) => Math.floor(v / (1 << level)));
      if (r[2] < 4 || r[3] < 4) return;
      let lo = 0.5, hi = 4;
      for (let it = 0; it < 8; it++) { const m = (lo + hi) / 2; if (coverage(next, nw, r, m) > base[ti]) hi = m; else lo = m; }
      for (let j = r[1]; j < r[1] + r[3]; j++) for (let i = r[0]; i < r[0] + r[2]; i++) {
        const o = (j * nw + i) * 4 + 3;
        out[o] = Math.min(255, next[o] * lo);
      }
    });
    mipmaps.push({ data: out, width: nw, height: nh });
    prev = next; w = nw; h = nh;
  }
  const tex = new THREE.DataTexture(data, AW, AH, THREE.RGBAFormat);
  tex.mipmaps = mipmaps;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------- hình khối
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const WHITE = [1, 1, 1];

class Builder {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.fol = []; this.idx = []; }
  // s: ngang 0..1, t: 0 = đáy ô, 1 = đỉnh ô
  vert(p, n, tile, s, t, col, leafFlag, flex) {
    const [x, y, w, h] = TILE[tile];
    const l = n.lengthSq() > 1e-10 ? n.clone().normalize() : UP;
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(l.x, l.y, l.z);
    this.uv.push((x + 1.5 + s * (w - 3)) / AW, (y + 1.5 + (1 - t) * (h - 3)) / AH);
    this.col.push(col[0], col[1], col[2]);
    this.fol.push(leafFlag, flex);
    return this.pos.length / 3 - 1;
  }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  // Ống loft qua các điểm, mỗi đoạn lấy trọn chiều cao ô (vân lặp theo đoạn)
  tube(pts, radii, sides, tiles, col = WHITE, flex = 0) {
    for (let i = 0; i < pts.length - 1; i++) {
      const tile = Array.isArray(tiles) ? tiles[Math.min(i, tiles.length - 1)] : tiles;
      const rings = [i, i + 1].map((k, t) => {
        const d = pts[Math.min(k + 1, pts.length - 1)].clone().sub(pts[Math.max(k - 1, 0)]).normalize();
        const ax = V(1, 0, 0).addScaledVector(d, -d.x).normalize(), az = ax.clone().cross(d);
        const ring = [];
        for (let j = 0; j <= sides; j++) {
          const a = j / sides * Math.PI * 2;
          const n = ax.clone().multiplyScalar(Math.cos(a)).addScaledVector(az, Math.sin(a));
          const c = typeof col === 'function' ? col(pts[k]) : col;
          ring.push(this.vert(pts[k].clone().addScaledVector(n, radii[k]), n, tile, j / sides, t, c, 0, flex * k / (pts.length - 1)));
        }
        return ring;
      });
      for (let j = 0; j < sides; j++) this.quad(rings[0][j], rings[0][j + 1], rings[1][j + 1], rings[1][j]);
    }
  }
  // Thẻ lá vuông cạnh `size`, hướng mặt `face`, xoay `spin`; pháp tuyến bóng = `nor` (bẻ theo hình cầu tán)
  card(c, size, face, spin, tile, nor, col, flex) {
    const u = V(1, 0, 0).applyAxisAngle(UP, spin);
    u.addScaledVector(face, -u.dot(face)).normalize();
    const v = face.clone().cross(u).normalize();
    const ids = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => this.vert(
      c.clone().addScaledVector(u, a * size / 2).addScaledVector(v, b * size / 2), nor, tile, (a + 1) / 2, (b + 1) / 2, col, 1, flex));
    this.quad(...ids);
  }
  // Bồn đất + bó vỉa đá quanh gốc (chỉ mặt nhìn thấy)
  pit() {
    const flat = (x0, z0, x1, z1, y, col) => this.quad(...[[x0, z1], [x1, z1], [x1, z0], [x0, z0]].map(([x, z]) => this.vert(V(x, y, z), UP, 'white', 0.5, 0.5, col, 0, 0)));
    const soil = [0.05, 0.037, 0.025], curb = [0.36, 0.37, 0.37];
    flat(-0.56, -0.56, 0.56, 0.56, 0.02, soil);
    for (const [x0, z0, x1, z1] of [[-0.64, 0.56, 0.64, 0.64], [-0.64, -0.64, 0.64, -0.56], [0.56, -0.56, 0.64, 0.56], [-0.64, -0.56, -0.56, 0.56]]) flat(x0, z0, x1, z1, 0.07, curb);
    for (let k = 0; k < 4; k++) {
      const n = V(0, 0, 1).applyAxisAngle(UP, k * Math.PI / 2), t = V(1, 0, 0).applyAxisAngle(UP, k * Math.PI / 2);
      this.quad(...[[-1, 0], [1, 0], [1, 0.07], [-1, 0.07]].map(([a, y]) => this.vert(n.clone().multiplyScalar(0.64).addScaledVector(t, a * 0.64).setY(y), n, 'white', 0.5, 0.5, curb, 0, 0)));
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aFol', new THREE.Float32BufferAttribute(this.fol, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

// Màu đỉnh của lá: tối ở dưới + trong lõi tán (AO), lệch sắc nhẹ theo từng cụm
function leafColor(ao, R) {
  const k = 0.78 * ao * (0.9 + R() * 0.2), y = (R() - 0.5) * 0.22;
  return [k * (1 + y), k, k * (1 - y * 0.8)];
}

// Cụm lá: n thẻ quanh tâm `c`, pháp tuyến hướng ra từ tâm tán
function clump(b, R, o) {
  const { c, n, spread, flat, size, tile, center, ry, rx, tilt, aoY0, aoY1 } = o;
  for (let i = 0; i < n; i++) {
    const p = V(c.x + (R() - 0.5) * 2 * spread, c.y + (R() - 0.5) * 2 * spread * flat, c.z + (R() - 0.5) * 2 * spread);
    const out = V((p.x - center.x) / rx, (p.y - center.y) / ry, (p.z - center.z) / rx);
    const radial = Math.min(1, out.length());
    const nor = out.normalize().addScaledVector(UP, 0.3).add(V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(0.5));
    const face = V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(tilt).add(UP).normalize();
    const hf = THREE.MathUtils.clamp((p.y - aoY0) / (aoY1 - aoY0), 0, 1);
    const ao = 0.26 + 0.6 * hf + 0.34 * radial * radial;
    b.card(p, size * (0.8 + R() * 0.4), face, R() * 6.28, tile, nor, leafColor(ao, R), THREE.MathUtils.clamp((p.y - 2.5) * 0.3, 0, 1.2));
  }
}

// Cành 2 đoạn cong từ a tới đỉnh c
function limb(b, a, mid, c, r0, sides = 4) {
  b.tube([a, mid, c], [r0, r0 * 0.66, r0 * 0.28], sides, 'bark', (p) => {
    const k = p.y > 3.6 ? 0.34 : 0.55; // cành nằm trong tán thì tối
    return [k, k, k];
  }, 0.5);
}

function trunk(b, top, r = 0.22) {
  b.tube([V(0, 0, 0), V(0.0, 1.5, 0.0), V(top.x * 0.5, (1.5 + top.y) / 2, top.z * 0.5), top],
    [0.245, r * 0.94, r * 0.82, r * 0.68], 8, ['lime', 'bark', 'bark'], (p) => {
      const k = p.y > 3 ? 0.7 : 1;
      return [k, k, k];
    });
}

// Bàng: thân thẳng, cành ngang xếp tầng, lá to
function makeBang() {
  const b = new Builder(), R = rng(101);
  trunk(b, V(0.05, 4.4, 0.02));
  b.tube([V(0.05, 4.4, 0.02), V(0, 5.9, 0)], [0.15, 0.05], 5, 'bark', [0.55, 0.55, 0.55], 0.4);
  const tiers = [[3.35, 2.75, 5, 120], [4.6, 2.3, 4, 98], [5.75, 1.45, 3, 58]];
  tiers.forEach(([y, rad, nb, cards], ti) => {
    const center = V(0, y - 0.55, 0);
    const spot = [];
    for (let k = 0; k < nb; k++) {
      const a = k / nb * Math.PI * 2 + ti * 1.1 + R() * 0.4;
      const end = V(Math.cos(a) * rad * 0.85, y + 0.12, Math.sin(a) * rad * 0.85);
      limb(b, V(0, y - 0.55, 0), V(end.x * 0.45, y - 0.18, end.z * 0.45), end, ti ? 0.07 : 0.1);
      spot.push(end, V(end.x * 0.58 - end.z * 0.3, y + 0.05, end.z * 0.58 + end.x * 0.3));
    }
    spot.push(V(0, y + 0.3, 0));
    const per = Math.round(cards / spot.length);
    for (const c of spot) clump(b, R, { c, n: per, spread: rad * 0.27 + 0.12, flat: 0.34, size: 0.96, tile: 'bang', center, rx: rad, ry: 0.9, tilt: 1.7, aoY0: y - 0.45, aoY1: y + 0.45 });
  });
  b.pit();
  return b.build();
}

// Phượng / me: thân chẻ thấp, tán dù rộng, lá li ti
function makePhuong() {
  const b = new Builder(), R = rng(202);
  const fork = V(0.06, 2.75, 0);
  trunk(b, fork, 0.23);
  const center = V(0, 4.3, 0);
  for (let k = 0; k < 6; k++) {
    const a = k / 6 * Math.PI * 2 + R() * 0.5, rr = 2.3 + R() * 0.5;
    const end = V(Math.cos(a) * rr, 5.0 + R() * 0.4, Math.sin(a) * rr);
    limb(b, fork, V(end.x * 0.38, 4.25 + R() * 0.3, end.z * 0.38), end, 0.11);
  }
  for (let i = 0; i < 34; i++) {
    const a = i * 2.39996, r = Math.sqrt((i + 0.5) / 34) * 3.15;
    const c = V(Math.cos(a) * r, 4.65 + 1.35 * (1 - (r / 3.3) ** 2) + (R() - 0.5) * 0.6, Math.sin(a) * r);
    clump(b, R, { c, n: 9, spread: 0.52, flat: 0.4, size: 1.14, tile: 'phuong', center, rx: 3.4, ry: 1.6, tilt: 1.5, aoY0: 4.5, aoY1: 6.1 });
  }
  b.pit();
  return b.build();
}

// Sao đen / viết: thân thẳng cao, tán bầu dục đứng
function makeSao() {
  const b = new Builder(), R = rng(303);
  trunk(b, V(0, 4.8, 0), 0.22);
  b.tube([V(0, 4.8, 0), V(0.04, 6.4, 0.03), V(0, 8.0, 0)], [0.15, 0.09, 0.03], 5, 'bark', [0.5, 0.5, 0.5], 0.6);
  const center = V(0, 5.9, 0);
  for (let k = 0; k < 7; k++) {
    const y = 3.3 + k * 0.52, a = k * 2.4, rr = 1.55 - Math.abs(k - 2.5) * 0.14;
    const end = V(Math.cos(a) * rr, y + 0.85, Math.sin(a) * rr);
    limb(b, V(0, y, 0), V(end.x * 0.5, y + 0.3, end.z * 0.5), end, 0.075);
  }
  for (let i = 0; i < 36; i++) {
    const t = (i + 0.5) / 36, cy = 1 - 2 * t, a = i * 2.39996;
    const s = Math.sqrt(1 - cy * cy), k = i % 4 ? 0.8 : 0.4;
    const c = V(Math.cos(a) * s * 1.95 * k, 5.95 + cy * 2.6 * (i % 4 ? 0.95 : 0.6), Math.sin(a) * s * 1.95 * k);
    clump(b, R, { c, n: 8, spread: 0.43, flat: 0.75, size: 0.9, tile: 'sao', center, rx: 1.9, ry: 2.8, tilt: 2.6, aoY0: 3.4, aoY1: 8.3 });
  }
  b.pit();
  return b.build();
}

// Bản xa dùng chung cho 3 dáng: tâm tán (0, 5, 0), bán kính 2,8 × 1,8 — co giãn theo từng dáng bằng ma trận
function makeFarTree() {
  const b = new Builder(), R = rng(404);
  b.tube([V(0, 0, 0), V(0, 1.2, 0), V(0, 4.4, 0)], [0.24, 0.2, 0.13], 5, ['lime', 'bark']);
  for (let k = 0; k < 3; k++) {
    const a = k * 2.1;
    b.tube([V(0, 3.0, 0), V(Math.cos(a) * 1.5, 4.7, Math.sin(a) * 1.5)], [0.1, 0.05], 3, 'bark', [0.6, 0.6, 0.6]);
  }
  const center = V(0, 4.6, 0);
  for (let i = 0; i < 40; i++) {
    const t = (i + 0.5) / 40, cy = 1 - 2 * t, a = i * 2.39996, s = Math.sqrt(1 - cy * cy), k = i % 3 ? 0.72 : 0.4;
    const c = V(Math.cos(a) * s * 2.8 * k, 5 + cy * 1.8 * 0.8, Math.sin(a) * s * 2.8 * k);
    clump(b, R, { c, n: 1, spread: 0.1, flat: 0.5, size: 2.05, tile: 'far', center, rx: 2.8, ry: 1.8, tilt: 2.2, aoY0: 3.4, aoY1: 6.6 });
  }
  return b.build();
}

// Dáng → (tỉ lệ ngang, tỉ lệ đứng) của bản xa
const FAR_SCALE = [[0.98, 0.93], [1.18, 1.02], [0.72, 1.32]];

// ---------------- dừa
const PALM_H = 7.75;

function frond(b, top, az, el0, droop, len, halfW, segs, tile, col, R) {
  const side = V(-Math.sin(az), 0, Math.cos(az));
  const roll = (R() - 0.5) * 0.7;
  const p = top.clone();
  let prev = null;
  for (let s = 0; s <= segs; s++) {
    const u = s / segs;
    const el = el0 - droop * Math.pow(u, 1.25);
    const dir = V(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    const up = side.clone().cross(dir).normalize();
    if (up.y < 0) up.negate();
    const wid = halfW * (u < 0.15 ? 0.45 + u * 3.6 : 1);
    const ids = [-1, 0, 1].map((k) => {
      const q = p.clone();
      if (k) q.addScaledVector(side, k * wid * 0.9).addScaledVector(up, -wid * (0.42 - k * roll * 0.5));
      const nor = up.clone().multiplyScalar(0.8).addScaledVector(side, k * 0.35).addScaledVector(q.clone().sub(top).normalize(), 0.45);
      const ao = 0.6 + 0.45 * Math.min(1, u * 1.6);
      return b.vert(q, nor, tile, u, (k + 1) / 2, [col[0] * ao, col[1] * ao, col[2] * ao], 1, u * u * 1.4);
    });
    if (prev) { b.quad(prev[0], ids[0], ids[1], prev[1]); b.quad(prev[1], ids[1], ids[2], prev[2]); }
    prev = ids;
    p.addScaledVector(dir, len / segs);
  }
}

function makePalm(seed, lean, nFronds, far) {
  const b = new Builder(), R = rng(seed);
  const at = (t) => V(lean * t * t + Math.sin(t * Math.PI) * 0.12 * (seed & 1 ? 1 : -1), t * PALM_H, 0);
  const hs = far ? [0, 0.12, 0.55, 1] : [0, 0.03, 0.075, 0.14, 0.27, 0.41, 0.55, 0.7, 0.85, 1];
  const rad = (t) => (t < 0.14 ? 0.165 + 0.13 * ((0.14 - t) / 0.14) ** 2 : 0.165 - 0.05 * (t - 0.14));
  // 3 đoạn gốc chung 1 lượt vôi (chỉ đoạn thấp nhất có vôi)
  b.tube(hs.map(at), hs.map(rad), far ? 4 : 8, far ? ['palmLime', 'palm'] : ['palmLime', 'palmLime', 'palm'], WHITE);
  const top = at(1);
  if (!far) {
    b.tube([top.clone().setY(PALM_H - 0.15), top.clone().add(V(0.02, 0.4, 0)), top.clone().add(V(0.04, 0.85, 0))], [0.15, 0.2, 0.05], 6, 'bark', [1.15, 1.2, 0.8]);
  }
  const crown = top.clone().add(V(0, 0.35, 0));
  for (let i = 0; i < nFronds; i++) {
    const age = i / (nFronds - 1);
    const az = i * 2.39996 + (R() - 0.5) * 0.3;
    const dry = age > 0.87, yellow = !dry && age > 0.72;
    const el = THREE.MathUtils.lerp(1.35, -0.3, Math.pow(age, 0.9)) + (R() - 0.5) * 0.25;
    const droop = THREE.MathUtils.lerp(1.0, 1.35, age) + R() * 0.25;
    const len = (age < 0.15 ? 3.0 : 3.7) + R() * 0.7;
    frond(b, crown.clone().add(V(Math.cos(az) * 0.12, -age * 0.3, Math.sin(az) * 0.12)), az, dry ? -0.55 : el, dry ? 0.85 : droop,
      len, far ? 1.1 : 0.86, far ? 3 : 6, dry ? 'dry' : 'frond', yellow ? [1.4, 1.08, 0.6] : [0.82, 0.92, 0.85], R);
  }
  if (!far) {
    // chùm quả nhỏ nép dưới cổ tán
    const ico = new THREE.IcosahedronGeometry(1, 0), p = ico.attributes.position;
    for (let c = 0; c < 6; c++) {
      const a = c * 1.15 + (c > 2 ? 2.2 : 0), r = 0.11 + R() * 0.03;
      const o = top.clone().add(V(Math.cos(a) * 0.25, -0.02 - (c % 3) * 0.13, Math.sin(a) * 0.25));
      const col = c % 3 ? [0.14, 0.19, 0.035] : [0.24, 0.16, 0.035];
      for (let k = 0; k < p.count; k += 3) {
        const ids = [0, 1, 2].map((j) => {
          const n = V(p.getX(k + j), p.getY(k + j), p.getZ(k + j));
          return b.vert(o.clone().add(n.clone().multiply(V(r, r * 1.2, r))), n, 'white', 0.5, 0.5, col, 0, 0);
        });
        b.idx.push(...ids);
      }
    }
    ico.dispose();
    b.pit();
  }
  return b.build();
}

// ---------------------------------------------------------------- vật liệu
// lodDir: +1 bản gần (biến mất dần khi ra xa), -1 bản xa (hiện dần). Gió: uniform do city.setWind cập nhật.
function makeTreeMaterial(atlas, windUniforms, lodDir) {
  const mat = new THREE.MeshStandardMaterial({ map: atlas, vertexColors: true, alphaTest: ALPHA_CUT, side: THREE.DoubleSide, roughness: 0.85, envMapIntensity: 0.8 });
  const uLodDir = { value: lodDir };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWindTime = windUniforms.uWindTime;
    sh.uniforms.uWindAmp = windUniforms.uWindAmp;
    sh.uniforms.uLodDir = uLodDir;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aFol;\nuniform float uWindTime;\nuniform float uWindAmp;\nvarying float vLeaf;\nvarying float vLodFade;')
      .replace('#include <color_vertex>', `#include <color_vertex>
        vLeaf = aFol.x;
        #ifdef USE_INSTANCING_COLOR
          if (aFol.x < 0.5) vColor.rgb /= instanceColor; // sắc riêng từng cây chỉ áp cho lá
        #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec4 _o = vec4(0.0, 0.0, 0.0, 1.0);
          #ifdef USE_INSTANCING
            _o = instanceMatrix * _o;
          #endif
          _o = modelMatrix * _o;
          vLodFade = smoothstep(${LOD_IN.toFixed(1)}, ${LOD_OUT.toFixed(1)}, distance(_o.xz, cameraPosition.xz));
          float _ph = uWindTime * 1.9 + (_o.x + _o.z) * 0.18;
          float _sw = (sin(_ph) + 0.45 * sin(_ph * 2.3 + 1.1)) * uWindAmp * 0.09 * aFol.y;
          float _fl = sin(uWindTime * 6.3 + dot(position, vec3(3.1, 2.3, 4.7))) * uWindAmp * 0.035 * aFol.x * min(aFol.y, 1.0);
          transformed.x += _sw + _fl * 0.5;
          transformed.y += _sw * 0.25 + _fl;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uLodDir;\nuniform float uWindTime;\nvarying float vLeaf;\nvarying float vLodFade;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        {
          // nhiễu đổi theo thời gian để TAA hoà mịn hai bản
          float _n = fract(52.9829189 * fract(dot(gl_FragCoord.xy + floor(mod(uWindTime * 60.0, 8.0)) * 5.588238, vec2(0.06711056, 0.00583715))));
          if (uLodDir > 0.0 ? _n >= 1.0 - vLodFade : _n < 1.0 - vLodFade) discard;
        }`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        if (vLeaf > 0.5) {
          // thẻ lá nhìn gần như xiên cạnh thành vệt dài: bỏ luôn
          vec3 _fn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
          float _edge = abs(dot(_fn, normalize(vViewPosition)));
          if (_edge < 0.3) discard;
        }
        if (vLeaf > 0.5) normal *= faceDirection; // pháp tuyến tán cầu: không lật theo mặt thẻ`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        if (vLeaf > 0.5) {
          reflectedLight.directSpecular *= 0.3;
          reflectedLight.indirectSpecular *= 0.35;
          #if NUM_DIR_LIGHTS > 0
            // nắng xuyên lá: mặt khuất nắng và nhìn ngược nắng thì lá ửng vàng xanh
            vec3 _L = directionalLights[0].direction;
            float _thru = 0.55 * saturate(0.35 - dot(normal, _L)) + 0.6 * pow(saturate(-dot(geometryViewDir, _L)), 4.0);
            reflectedLight.directDiffuse += directionalLights[0].color * diffuseColor.rgb * vec3(0.26, 0.30, 0.08) * _thru;
          #endif
        }`);
  };
  mat.customProgramCacheKey = () => 'ntTree1';
  return mat;
}

export function makeTreeKit() {
  const windUniforms = { uWindTime: { value: 0 }, uWindAmp: { value: 0.35 } };
  const atlas = makeAtlas();
  return {
    windUniforms,
    nearMat: makeTreeMaterial(atlas, windUniforms, 1),
    farMat: makeTreeMaterial(atlas, windUniforms, -1),
    street: [makeBang(), makePhuong(), makeSao()],
    streetFar: makeFarTree(),
    palm: [makePalm(11, 1.15, 23, false), makePalm(12, 0.55, 20, false)],
    palmFar: makePalm(13, 0.85, 10, true),
  };
}

// ---------------------------------------------------------------- đặt cây theo ô + LOD
// Dáng cây theo ô 70 m để một đoạn phố trồng cùng loài như ngoài đời
export function speciesAt(x, z) {
  let h = (Math.imul(Math.floor(x / 70), 73856093) ^ Math.imul(Math.floor(z / 70), 19349663)) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 0x5bd1e995) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return h % 3;
}

const hash01 = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };

// items: [{ x, z, v (biến thể gần), m, fm (ma trận gần/xa), c (màu) }]
function makeLodSet(kit, items, nearGeos, farGeo, { castShadow, layer }) {
  const mesh = (geo, mat, count) => {
    const im = new THREE.InstancedMesh(geo, mat, count);
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3);
    im.castShadow = castShadow;
    im.userData.ignoreGTAO = true;
    if (layer !== undefined) im.layers.set(layer);
    return im;
  };
  const near = nearGeos.map((g, v) => {
    const n = items.filter((it) => it.v === v).length;
    return n ? mesh(g, kit.nearMat, n) : null;
  });
  const far = mesh(farGeo, kit.farMat, items.length);
  // hộp bao tính một lần theo đủ số cây (sau đó số cây vẽ chỉ ít đi)
  const fill = near.map(() => 0);
  items.forEach((it, i) => {
    if (near[it.v]) near[it.v].setMatrixAt(fill[it.v]++, it.m);
    far.setMatrixAt(i, it.fm);
    far.setColorAt(i, it.c);
  });
  for (const m of [...near, far]) if (m) { m.computeBoundingSphere(); m.boundingSphere.radius += 1; }
  for (const m of near) if (m) { m.count = 0; m.visible = false; } // 0 cây mà vẫn hiện thì vẫn tốn một lệnh vẽ
  return { items, near, far, meshes: [...near, far].filter(Boolean), x: Infinity, z: Infinity, allFar: true };
}

export function updateTreeLOD(set, cx, cz) {
  if (Math.abs(cx - set.x) < LOD_STEP && Math.abs(cz - set.z) < LOD_STEP) return;
  set.x = cx; set.z = cz;
  const inR = (LOD_IN - LOD_STEP * 1.5) ** 2, outR = (LOD_OUT + LOD_STEP * 1.5) ** 2;
  let anyNear = false;
  for (const it of set.items) {
    const d = (it.x - cx) ** 2 + (it.z - cz) ** 2;
    it.isNear = d < outR;
    it.isFar = d > inR;
    if (it.isNear) anyNear = true;
  }
  if (!anyNear && set.allFar) return;
  set.allFar = !anyNear;
  const counts = set.near.map(() => 0);
  let nf = 0;
  for (const it of set.items) {
    if (it.isNear) {
      const m = set.near[it.v], k = counts[it.v]++;
      m.setMatrixAt(k, it.m);
      m.setColorAt(k, it.c);
    }
    if (it.isFar || !anyNear) { set.far.setMatrixAt(nf, it.fm); set.far.setColorAt(nf, it.c); nf++; }
  }
  set.near.forEach((m, v) => {
    if (!m) return;
    m.count = counts[v]; m.visible = m.count > 0 && !m.userData.off;
    m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
  });
  set.far.count = nf; set.far.visible = nf > 0 && !set.far.userData.off;
  set.far.instanceMatrix.needsUpdate = set.far.instanceColor.needsUpdate = true;
}

// Cây phố / cây công viên. list: [[x, z, s]]. oneSpecies: cả ô một dáng (cây công viên, đỡ lệnh vẽ)
export function buildStreetTrees(kit, parent, list, { castShadow = true, layer, oneSpecies = false } = {}) {
  if (!list.length) return null;
  const d = new THREE.Object3D();
  const tileSpecies = speciesAt(list[0][0], list[0][1]);
  const items = list.map(([x, z, s, y = 0.15]) => {
    const v = oneSpecies ? tileSpecies : speciesAt(x, z);
    const t = hash01(x, z), t2 = hash01(z, x);
    const hy = s * (0.9 + 0.22 * t2);
    d.position.set(x, y, z);
    d.rotation.set(0, t * 6.283, 0);
    d.scale.set(s, hy, s);
    d.updateMatrix();
    const m = d.matrix.clone();
    d.scale.set(s * FAR_SCALE[v][0], hy * FAR_SCALE[v][1], s * FAR_SCALE[v][0]);
    d.updateMatrix();
    // xanh ô liu: cây ngả vàng, cây ngả đậm
    const c = new THREE.Color(0.82 + 0.38 * t2, 0.9 + 0.18 * t2, 0.95 - 0.2 * t);
    return { x, z, v, m, fm: d.matrix.clone(), c };
  });
  const set = makeLodSet(kit, items, kit.street, kit.streetFar, { castShadow, layer });
  parent.add(...set.meshes);
  return set;
}

// Dừa. list: [[x, z, s, i]] (i = số thứ tự toàn cục)
export function buildCoconutPalms(kit, parent, list) {
  if (!list.length) return null;
  const d = new THREE.Object3D();
  const items = list.map(([x, z, s, i]) => {
    const t = hash01(x, z);
    d.position.set(x, 0.15, z);
    d.rotation.set(0.03 * (t - 0.5), i * 1.15 + t * 6.283, (hash01(z, x) - 0.5) * 0.1);
    d.scale.set(s, s * (0.86 + 0.28 * t), s);
    d.updateMatrix();
    const m = d.matrix.clone();
    return { x, z, v: i % kit.palm.length, m, fm: m, c: new THREE.Color(0.92 + 0.2 * t, 0.96 + 0.08 * t, 0.95 - 0.1 * t) };
  });
  const set = makeLodSet(kit, items, kit.palm, kit.palmFar, { castShadow: true });
  parent.add(...set.meshes);
  return set;
}
