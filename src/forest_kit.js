import * as THREE from 'three';

// BỘ CÂY RỪNG NHIỆT ĐỚI (đèo Khánh Lê). Mọi thứ sinh bằng code.
// - 1 ảnh ghép canvas (lá, vỏ) bù độ phủ alpha theo mip → mỗi cây là MỘT lưới, MỘT vật liệu.
// - Gần: thẻ lục giác nhỏ; vừa: cùng khung tán, thẻ ít mà to; xa: ảnh chụp chính mô hình gần (bake).
// - Chuyển mức bằng nhiễu theo khung (TAA làm mịn), không dùng trong suốt thật.
export { ForestField } from './forest_field.js';

const ALPHA_CUT = 0.4;
const AW = 2048, AH = 1024;
// Ô trong ảnh ghép [x, y, rộng, cao]
const TILE = {
  leafA: [0, 0, 512, 512], leafB: [512, 0, 512, 512], dense: [1024, 0, 512, 512], bamboo: [1536, 0, 512, 512],
  big: [0, 512, 512, 512], needle: [512, 512, 256, 256], litter: [512, 768, 256, 256], vine: [768, 512, 256, 512],
  fern: [1024, 512, 512, 192], one: [1024, 704, 256, 320], white: [1280, 704, 64, 64],
  bark: [1536, 512, 128, 512], pine: [1664, 512, 128, 512], culm: [1792, 512, 128, 512], moss: [1920, 512, 128, 512],
};
const LEAF_TILES = ['leafA', 'leafB', 'dense', 'bamboo', 'big', 'needle', 'litter', 'vine', 'fern', 'one'];

export function rng(seed) {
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

// Một lá: hai nửa sáng/tối, mũi nhọn, gân giữa
function leaf(ctx, x, y, len, wid, ang, h, s, l) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  for (const side of [-1, 1]) {
    ctx.fillStyle = hsl(h, s, l + side * 2.6);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(len * 0.22, side * wid * 1.15, len * 0.68, side * wid * 0.9, len, 0);
    ctx.lineTo(0, 0);
    ctx.fill();
  }
  if (len > 26) {
    ctx.strokeStyle = hsl(h - 8, s, l + 11);
    ctx.lineWidth = Math.max(1, len * 0.02);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len * 0.85, 0); ctx.stroke();
  }
  ctx.restore();
}

function twig(ctx, ax, ay, bx, by, w, c = '#3d3527') {
  ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
}

// Màu lá rừng: xanh đậm nhiều sắc, thỉnh thoảng lá non vàng xanh; lớp vẽ sau (trên) sáng hơn
function green(R, depth) {
  if (R() < 0.035 * depth) return [70 + R() * 10, 48 + R() * 10, 36 + R() * 9];
  return [84 + R() * 42, 30 + R() * 18, 13 + depth * 14 + R() * 9];
}

// Cụm lá: các chùm nhỏ rải trong đĩa mép lởm chởm
function spray(ctx, R, S, { heads, perHead, len, wid, rad = 0.4, jit = 0.11 }) {
  const c = S / 2, pts = [];
  for (let i = 0; i < heads; i++) {
    const a = i * 2.39996 + R() * 0.8, d = Math.sqrt((i + 0.4) / heads) * S * rad * (0.85 + R() * 0.3);
    pts.push([c + Math.cos(a) * d, c + Math.sin(a) * d]);
  }
  for (let i = 0; i < heads; i += 2) twig(ctx, c, c, pts[i][0], pts[i][1], S * 0.008);
  pts.sort(() => R() - 0.5);
  pts.forEach(([x, y], i) => {
    const depth = i / heads, a0 = R() * 6.28;
    for (let k = 0; k < perHead; k++) {
      const [h, s, l] = green(R, depth);
      const L = S * len * (0.7 + R() * 0.6);
      leaf(ctx, x + (R() - 0.5) * S * jit, y + (R() - 0.5) * S * jit, L, L * wid, a0 + k * 6.283 / perHead + (R() - 0.5) * 0.9, h, s, l);
    }
  });
}

const PAINT = {
  leafA: (c, R) => spray(c, R, 512, { heads: 46, perHead: 8, len: 0.115, wid: 0.27 }),
  leafB: (c, R) => spray(c, R, 512, { heads: 80, perHead: 9, len: 0.075, wid: 0.3 }),
  dense: (c, R) => spray(c, R, 512, { heads: 150, perHead: 8, len: 0.068, wid: 0.32, rad: 0.42, jit: 0.07 }),
  big: (c, R) => spray(c, R, 512, { heads: 13, perHead: 7, len: 0.22, wid: 0.3, rad: 0.3, jit: 0.05 }),
  bamboo: (c, R) => {
    for (let i = 0; i < 30; i++) {
      const x = 70 + R() * 372, y = 50 + R() * 340;
      twig(c, 256, 40 + R() * 240, x, y, 3, '#6d7038');
      for (let k = 0; k < 7; k++) {
        const [h, s, l] = green(R, i / 34);
        const L = 70 + R() * 55;
        leaf(c, x, y, L, L * 0.1, 1.57 + (R() - 0.5) * 1.9, h - 10, s + 4, l + 3);
      }
    }
  },
  needle: (c, R) => {
    for (let t = 0; t < 30; t++) {
      const a = t * 2.39996, d = Math.sqrt((t + 0.5) / 30) * 90;
      const x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d;
      for (let k = 0; k < 22; k++) {
        const b = R() * 6.283, L = 20 + R() * 26;
        twig(c, x, y, x + Math.cos(b) * L, y + Math.sin(b) * L, 1.6, hsl(95 + R() * 35, 20 + R() * 14, 13 + (t / 30) * 13 + R() * 9));
      }
    }
  },
  vine: (c, R) => {
    for (let s = 0; s < 7; s++) {
      let x = 40 + R() * 176, y = 0;
      const end = 250 + R() * 250;
      while (y < end) {
        const nx = x + (R() - 0.5) * 24, ny = y + 20 + R() * 12;
        twig(c, x, y, nx, ny, 3, '#39402a');
        for (let k = 0; k < 2; k++) {
          const [h, sa, l] = green(R, R());
          leaf(c, nx, ny, 24 + R() * 24, 11 + R() * 7, (k ? 2.4 : 0.7) + (R() - 0.5), h, sa, l + 2);
        }
        x = nx; y = ny;
      }
    }
  },
  fern: (c, R) => { // lá kép nằm ngang, gốc bên trái
    for (let i = 0; i < 30; i++) {
      const u = i / 29, x = 14 + u * 470, len = 88 * Math.sin(Math.min(1, u * 0.88 + 0.13) * Math.PI) + 6;
      for (const s of [-1, 1]) {
        const h = 90 + R() * 16;
        leaf(c, x, 96, len, len * 0.16 + 3, s * (1.22 - u * 0.45), h, 38, 20 + u * 6 + R() * 4);
      }
    }
    twig(c, 4, 96, 500, 96, 5, '#53602c');
  },
  one: (c, R) => { // một lá to: cuống ở đáy
    leaf(c, 128, 316, 310, 108, -Math.PI / 2, 104, 36, 25);
    for (let i = 1; i < 8; i++) {
      const y = 316 - i * 33;
      for (const s of [-1, 1]) twig(c, 128, y, 128 + s * (78 - Math.abs(i - 3.5) * 11), y - 34, 2, hsl(92, 34, 36));
    }
  },
  litter: (c, R) => { // một lá rụng mục
    leaf(c, 128, 250, 244, 82, -Math.PI / 2, 28, 34, 27);
    for (let i = 0; i < 260; i++) {
      c.fillStyle = `rgba(${R() < 0.5 ? '40,26,12' : '150,120,70'},${0.15 + R() * 0.35})`;
      c.globalCompositeOperation = 'source-atop';
      c.fillRect(R() * 256, R() * 256, 2 + R() * 9, 2 + R() * 9);
    }
    c.globalCompositeOperation = 'source-over';
  },
  white: (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 64, 64); },
  bark: (c, R) => { // xám nâu loang địa y, mảng rêu
    c.fillStyle = '#615a4c'; c.fillRect(0, 0, 128, 512);
    for (let i = 0; i < 420; i++) {
      c.fillStyle = R() < 0.6 ? `rgba(38,30,22,${0.12 + R() * 0.3})` : `rgba(165,155,132,${0.1 + R() * 0.2})`;
      c.fillRect(R() * 128, R() * 512, 1 + R() * 4, 8 + R() * 36);
    }
    for (let i = 0; i < 46; i++) {
      c.fillStyle = R() < 0.55 ? `rgba(160,166,142,${0.18 + R() * 0.32})` : `rgba(66,86,36,${0.25 + R() * 0.45})`;
      const x = R() * 128, y = R() * 512, r = 4 + R() * 16;
      for (let k = 0; k < 9; k++) { c.beginPath(); c.arc(x + (R() - 0.5) * r * 2, y + (R() - 0.5) * r * 2.4, r * (0.2 + R() * 0.45), 0, 7); c.fill(); }
    }
  },
  pine: (c, R) => { // thông ba lá: vảy dọc nâu đỏ, rãnh sẫm
    c.fillStyle = '#54382a'; c.fillRect(0, 0, 128, 512);
    for (let i = 0; i < 1500; i++) {
      c.fillStyle = hsl(14 + R() * 14, 16 + R() * 18, 19 + R() * 16);
      c.fillRect(R() * 128, R() * 512, 2 + R() * 4, 4 + R() * 12);
    }
    for (let i = 0; i < 240; i++) { c.fillStyle = `rgba(28,16,10,${0.35 + R() * 0.35})`; c.fillRect(R() * 128, R() * 512, 1.5 + R() * 2, 8 + R() * 30); }
  },
  culm: (c, R) => {
    c.fillStyle = '#6f7d38'; c.fillRect(0, 0, 128, 512);
    for (let i = 0; i < 220; i++) { c.fillStyle = hsl(52 + R() * 36, 30 + R() * 16, 26 + R() * 24); c.fillRect(R() * 128, R() * 512, 1 + R() * 5, 14 + R() * 60); }
    for (let y = 30; y < 500; y += 128) {
      c.fillStyle = 'rgba(46,44,24,0.8)'; c.fillRect(0, y, 128, 6);
      c.fillStyle = 'rgba(196,190,140,0.75)'; c.fillRect(0, y + 6, 128, 7);
    }
  },
  moss: (c, R) => {
    c.fillStyle = '#4c4232'; c.fillRect(0, 0, 128, 512);
    for (let i = 0; i < 500; i++) { c.fillStyle = `rgba(28,20,12,${0.15 + R() * 0.35})`; c.fillRect(R() * 128, R() * 512, 1 + R() * 3, 8 + R() * 30); }
    for (let i = 0; i < 700; i++) {
      c.fillStyle = hsl(68 + R() * 34, 38 + R() * 20, 18 + R() * 20);
      c.beginPath(); c.arc(R() * 128, R() * 512, 2 + R() * 6, 0, 7); c.fill();
    }
  },
};

// Ghép ảnh + tự tạo mip, nhân alpha ở từng mip để độ phủ giữ như ảnh gốc
function makeAtlas() {
  const data = new Uint8Array(AW * AH * 4);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 512;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  for (const key of Object.keys(TILE)) {
    const [x0, y0, w, h] = TILE[key];
    ctx.clearRect(0, 0, 512, 512);
    PAINT[key](ctx, rng(x0 * 7 + y0 + 5));
    const src = ctx.getImageData(0, 0, w, h).data;
    let r = 0, g = 0, b = 0, sum = 1e-6;
    for (let i = 0; i < src.length; i += 4) { const a = src[i + 3]; r += src[i] * a; g += src[i + 1] * a; b += src[i + 2] * a; sum += a; }
    r /= sum; g /= sum; b /= sum;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, o = ((y0 + y) * AW + x0 + x) * 4, a = src[i + 3];
      data[o] = a > 8 ? src[i] : r; data[o + 1] = a > 8 ? src[i + 1] : g; data[o + 2] = a > 8 ? src[i + 2] : b;
      data[o + 3] = a;
    }
  }

  const cut = ALPHA_CUT * 255;
  const tiles = LEAF_TILES.map((k) => TILE[k]);
  // độ phủ sau khi nhân k (lấy mẫu thưa ở ô lớn cho nhanh)
  const coverage = (img, iw, x, y, w, h, k) => {
    const st = w * h > 40000 ? 2 : 1;
    let n = 0, t = 0;
    for (let j = y; j < y + h; j += st) for (let i = x; i < x + w; i += st) { t++; if (img[(j * iw + i) * 4 + 3] * k > cut) n++; }
    return n / t;
  };
  const base = tiles.map((t) => coverage(data, AW, ...t, 1));
  const mipmaps = [{ data, width: AW, height: AH }];
  let prev = data, w = AW, h = AH;
  for (let level = 1; w > 1 || h > 1; level++) {
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), next = new Uint8Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) {
      const r0 = Math.min(h - 1, y * 2) * w, r1 = Math.min(h - 1, y * 2 + 1) * w;
      for (let x = 0; x < nw; x++) {
        const x0 = Math.min(w - 1, x * 2), x1 = Math.min(w - 1, x * 2 + 1);
        const a = (r0 + x0) * 4, b = (r0 + x1) * 4, c = (r1 + x0) * 4, d = (r1 + x1) * 4, o = (y * nw + x) * 4;
        const wa = prev[a + 3] + 1, wb = prev[b + 3] + 1, wc = prev[c + 3] + 1, wd = prev[d + 3] + 1, ws = 1 / (wa + wb + wc + wd);
        next[o] = (prev[a] * wa + prev[b] * wb + prev[c] * wc + prev[d] * wd) * ws;
        next[o + 1] = (prev[a + 1] * wa + prev[b + 1] * wb + prev[c + 1] * wc + prev[d + 1] * wd) * ws;
        next[o + 2] = (prev[a + 2] * wa + prev[b + 2] * wb + prev[c + 2] * wc + prev[d + 2] * wd) * ws;
        next[o + 3] = (wa + wb + wc + wd - 4) / 4;
      }
    }
    const out = next.slice();
    tiles.forEach((t, ti) => {
      const x = t[0] >> level, y = t[1] >> level, tw = t[2] >> level, th = t[3] >> level;
      if (tw < 4 || th < 4) return;
      let lo = 0.6, hi = 3.5;
      for (let it = 0; it < 6; it++) { const m = (lo + hi) / 2; if (coverage(next, nw, x, y, tw, th, m) > base[ti]) hi = m; else lo = m; }
      for (let j = y; j < y + th; j++) for (let i = x; i < x + tw; i++) {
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
const mix = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;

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
  // Ống qua các điểm; vLen = số mét ứng một lần lặp vỏ
  tube(pts, radii, sides, tile, col, flex = 0) {
    for (let i = 0; i < pts.length - 1; i++) {
      const rings = [i, i + 1].map((k, t) => {
        const d = pts[Math.min(k + 1, pts.length - 1)].clone().sub(pts[Math.max(k - 1, 0)]).normalize();
        const ref = Math.abs(d.x) > 0.9 ? V(0, 0, 1) : V(1, 0, 0);
        const ax = ref.addScaledVector(d, -ref.dot(d)).normalize(), az = ax.clone().cross(d);
        const c = typeof col === 'function' ? col(pts[k]) : col;
        const ring = [];
        for (let j = 0; j <= sides; j++) {
          const a = j / sides * Math.PI * 2;
          const n = ax.clone().multiplyScalar(Math.cos(a)).addScaledVector(az, Math.sin(a));
          ring.push(this.vert(pts[k].clone().addScaledVector(n, radii[k]), n, tile, j / sides, t, c, 0, flex * k / (pts.length - 1)));
        }
        return ring;
      });
      for (let j = 0; j < sides; j++) this.quad(rings[0][j], rings[1][j], rings[1][j + 1], rings[0][j + 1]); // mặt ngoài hướng ra
    }
  }
  // Thẻ lá lục giác (4 tam giác, gập nhẹ cho có khối). `face` = mặt thẻ, `nor` = pháp tuyến bóng (tròn theo tán)
  card(c, size, face, spin, tile, nor, col, flex, bend = 0.16) {
    const u = V(Math.cos(spin), 0, Math.sin(spin));
    u.addScaledVector(face, -u.dot(face));
    if (u.lengthSq() < 1e-4) u.set(1, 0, 0).addScaledVector(face, -face.x);
    u.normalize();
    const v = face.clone().cross(u).normalize();
    const ids = [];
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2, x = Math.cos(a), y = Math.sin(a);
      const p = c.clone().addScaledVector(u, x * size * 0.55).addScaledVector(v, y * size * 0.55)
        .addScaledVector(face, (i % 3 === 0 ? -1 : 0.35) * bend * size);
      const n = nor.clone().addScaledVector(u, x * 0.55).addScaledVector(v, y * 0.55);
      ids.push(this.vert(p, n, tile, clamp(0.5 + x * 0.55, 0, 1), clamp(0.5 + y * 0.55, 0, 1), col, 1, flex));
    }
    const [a, b, d, e, f, g] = ids;
    this.idx.push(a, b, d, a, d, e, a, e, f, a, f, g);
  }
  // Dải lá cong (dương xỉ, dây leo, lá to): cols 2 hoặc 3 cột
  strip(pts, widths, side, tile, col, flex, { cols = 2, lift = 0, leafFlag = 1, flip = false } = {}) {
    let prev = null;
    const n = pts.length - 1;
    for (let k = 0; k <= n; k++) {
      const u = k / n;
      const d = pts[Math.min(n, k + 1)].clone().sub(pts[Math.max(0, k - 1)]).normalize();
      const up = side.clone().cross(d).normalize();
      if (up.y < 0) up.negate();
      const ids = [];
      for (let j = 0; j < cols; j++) {
        const e = j / (cols - 1) * 2 - 1;
        const q = pts[k].clone().addScaledVector(side, e * widths[k]).addScaledVector(up, -Math.abs(e) * widths[k] * lift);
        const nn = up.clone().addScaledVector(side, e * 0.45);
        const ao = 0.62 + 0.45 * u;
        const c = [col[0] * ao, col[1] * ao, col[2] * ao];
        ids.push(flip
          ? this.vert(q, nn, tile, (e + 1) / 2, 1 - u, c, leafFlag, flex * u)
          : this.vert(q, nn, tile, u, (e + 1) / 2, c, leafFlag, flex * u));
      }
      if (prev) for (let j = 0; j < cols - 1; j++) this.quad(prev[j], ids[j], ids[j + 1], prev[j + 1]);
      prev = ids;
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
    g.computeBoundingBox();
    g.computeBoundingSphere();
    g.userData.triangles = this.idx.length / 3;
    return g;
  }
}

// Màu đỉnh lá: ao càng nhỏ càng tối; lệch sắc theo từng thẻ
function leafColor(ao, R) {
  const k = 1.05 * ao * (0.86 + R() * 0.28), y = (R() - 0.5) * 0.26;
  return [k * (1 + y), k, k * (1 - y * 0.9)];
}
const gray = (k) => [k, k, k];
const rvec = (R) => V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(2);

// Múi tán: thẻ rải trên mặt một khối bầu dục, pháp tuyến tròn theo múi + cả tán, lõi tối
function lobe(b, R, { c, r, flat = 0.75, n, size, tile, crown, cr, ch, flexAt = 0.7, face = 0.55, inner = 0.18 }) {
  for (let i = 0; i < n; i++) {
    const deep = i < n * inner;
    const t = (i + 0.5) / n, a = i * 2.39996 + R() * 0.7;
    const dy = clamp(1 - 2 * ((t * 7.31) % 1) * 0.92 + (R() - 0.5) * 0.2, -0.8, 1);
    const s = Math.sqrt(1 - dy * dy);
    const dir = V(Math.cos(a) * s, dy, Math.sin(a) * s);
    const k = deep ? 0.4 : 0.78 + R() * 0.3;
    const p = V(c.x + dir.x * r * k, c.y + dir.y * r * flat * k, c.z + dir.z * r * k);
    const out = V((p.x - crown.x) / cr, (p.y - crown.y) / ch, (p.z - crown.z) / cr);
    const nor = dir.clone().multiplyScalar(0.8).addScaledVector(out, 0.6).addScaledVector(UP, 0.35).normalize();
    const f = dir.clone().addScaledVector(rvec(R), face).addScaledVector(UP, 0.35).normalize();
    const hf = clamp(out.y * 0.5 + 0.5, 0, 1);
    let ao = 0.3 + 0.38 * hf + 0.36 * (dy * 0.5 + 0.5);
    if (deep) ao *= 0.5;
    b.card(p, size * (0.82 + R() * 0.36), f, R() * 6.28, tile, nor, leafColor(ao, R), flexAt);
  }
}

// Cành cong từ a qua mid tới c
function limb(b, a, mid, c, r0, sides, tile, k, flex = 0.4) {
  b.tube([a, mid, c], [r0, r0 * 0.62, r0 * 0.25], sides, tile, gray(k), flex);
}

// ---- loài 0: cây gỗ lớn, thân thẳng có bạnh vè, tán cao
function makeGiant(v, lod) {
  const b = new Builder(), R = rng(100 + v), far = lod > 0;
  const H = v ? 25 : 22.5, fork = v ? 16 : 13.5;
  const lean = V((R() - 0.5) * 0.5, 0, (R() - 0.5) * 0.5);
  const top = V(lean.x, fork, lean.z);
  b.tube(far ? [V(0, -0.6, 0), top, V(lean.x, H - 3, lean.z)] : [V(0, -0.6, 0), V(0, 1.6, 0), V(lean.x * 0.4, fork * 0.45, lean.z * 0.4), top, V(lean.x * 1.2, H - 3.2, lean.z * 1.2)],
    far ? [0.62, 0.36, 0.1] : [0.68, 0.52, 0.43, 0.34, 0.08], far ? 4 : 8, 'bark', (p) => gray(p.y > fork - 0.5 ? 0.55 : p.y < 1 ? 0.8 : 1.05), 0.15);
  if (!far) {
    // bạnh vè: 5 tấm mỏng cong xoè quanh gốc
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2 + R() * 0.6 + v, d = V(Math.cos(a), 0, Math.sin(a)), t = V(-d.z, 0, d.x);
      const L = 0.8 + R() * 0.5, hh = 2.2 + R() * 1.5;
      const pts = [[0.45, hh], [0.56, hh * 0.45], [0.55 + L * 0.3, hh * 0.15], [0.55 + L, -0.35]];
      for (let k = 0; k < pts.length - 1; k++) {
        const ids = [[pts[k][0], pts[k][1]], [pts[k + 1][0], pts[k + 1][1]], [0.3, -0.5], [0.3, -0.5]].map(([x, y], j) =>
          b.vert(d.clone().multiplyScalar(x).setY(y), t.clone().addScaledVector(d, 0.4), 'bark', j < 2 ? 0.2 + j * 0.3 : 0.5, y / 5, gray(j < 2 ? 0.8 : 0.6), 0, 0));
        b.idx.push(ids[0], ids[1], ids[2]);
      }
    }
  }
  const crown = V(lean.x, H - 3.6, lean.z), cr = v ? 6.2 : 7.4, ch = v ? 4.8 : 3.8;
  const spots = v
    ? [[0, 3.1, 0, 3.0], [3.5, 0.8, 1.0, 2.8], [-3.2, 0.9, 1.8, 2.7], [0.4, 0.2, -3.6, 2.9], [-1.4, -1.8, -1.0, 2.4], [1.6, -2.0, 2.6, 2.4], [-0.5, 0.6, 1.0, 3.0]]
    : [[0, 1.8, 0, 3.4], [4.6, 0.1, 0.8, 3.0], [-4.3, 0.3, 1.5, 3.1], [1.2, -0.2, -4.6, 3.0], [-1.0, -0.5, 4.5, 2.9], [3.0, -1.1, 3.0, 2.5], [-2.9, -1.0, -3.0, 2.6]];
  for (const [x, y, z, r] of spots) {
    const c = V(crown.x + x, crown.y + y, crown.z + z);
    if (!far) {
      const a = V(lean.x, fork - 1.4 + R() * 2.6, lean.z);
      limb(b, a, V(mix(a.x, c.x, 0.5), mix(a.y, c.y, 0.75), mix(a.z, c.z, 0.5)), c, 0.21, 4, 'bark', 0.55);
    }
    lobe(b, R, { c, r, n: far ? 5 : 46, size: far ? r * 1.5 : r * 0.68, tile: far ? 'dense' : (v ? 'leafB' : 'leafA'), crown, cr, ch, inner: far ? 0.13 : 0.18 });
  }
  return b.build();
}

// ---- loài 1: cây gỗ vừa, thân cong, nhiều cành, dây leo quấn và rủ
function makeMedium(v, lod) {
  const b = new Builder(), R = rng(210 + v * 7), far = lod > 0;
  const H = v ? 14.5 : 12.5, bx = v ? -1.3 : 1.1, bz = v ? 0.7 : 0.5;
  const trunk = [V(0, -0.4, 0), V(bx * 0.15, H * 0.2, bz * 0.2), V(bx * 0.8, H * 0.42, bz * 0.7), V(bx, H * 0.62, bz), V(bx * 0.7, H * 0.85, bz * 0.5)];
  b.tube(far ? [trunk[0], trunk[2], trunk[4]] : trunk, far ? [0.34, 0.22, 0.07] : [0.36, 0.28, 0.23, 0.16, 0.06], far ? 3 : 7, 'bark', (p) => gray(p.y > H * 0.55 ? 0.55 : 0.95), 0.3);
  const crown = V(bx * 0.7, H * 0.72, bz * 0.6), cr = v ? 4.4 : 5.0, ch = v ? 4.0 : 3.2;
  const spots = v
    ? [[0, 3.2, 0, 2.0], [2.3, 1.4, 0.3, 1.9], [-2.2, 1.6, 0.9, 1.9], [0.3, 1.2, -2.4, 2.0], [0.2, 0.6, 2.3, 1.9], [-1.9, -0.8, -1.2, 1.7], [2.1, -1.2, 1.3, 1.7], [0, -2.6, -0.6, 1.4]]
    : [[0, 2.2, 0, 2.2], [3.2, 0.6, 0.4, 1.9], [-3.1, 0.8, 0.8, 2.0], [0.6, 0.5, -3.1, 2.0], [-0.4, 0.3, 3.2, 1.9], [2.2, -0.9, 2.1, 1.7], [-2.2, -0.7, -2.0, 1.8], [1.4, 1.8, -1.2, 1.8]];
  for (const [x, y, z, r] of spots) {
    const c = V(crown.x + x, crown.y + y, crown.z + z);
    if (!far) {
      const a = trunk[2].clone().lerp(trunk[3], R()).setY(mix(H * 0.38, H * 0.66, R()));
      limb(b, a, a.clone().lerp(c, 0.5).add(V((R() - 0.5), 0.7, (R() - 0.5))), c, 0.12, 4, 'bark', 0.55);
    }
    lobe(b, R, { c, r, n: far ? 5 : 36, size: far ? r * 1.5 : r * 0.74, tile: far ? 'dense' : (v ? 'leafA' : 'leafB'), crown, cr, ch, inner: far ? 0 : 0.18 });
  }
  if (!far) {
    // dây leo quấn thân
    const helix = [], rad = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24, y = t * H * 0.6, a = t * 17 + v;
      const k = y / (H * 0.2);
      const seg = Math.min(2, Math.floor(clamp(k - 0.0, 0, 2.999)));
      const p = trunk[seg].clone().lerp(trunk[seg + 1], clamp((y - trunk[seg].y) / (trunk[seg + 1].y - trunk[seg].y), 0, 1));
      helix.push(V(p.x + Math.cos(a) * 0.34, y, p.z + Math.sin(a) * 0.34)); rad.push(0.035);
    }
    b.tube(helix, rad, 3, 'moss', gray(0.8));
    // dây rủ
    for (let i = 0; i < 9; i++) {
      const a = i * 2.39996, d = 0.6 + R() * (cr - 1.4);
      const top = V(crown.x + Math.cos(a) * d, crown.y - 0.7 + R(), crown.z + Math.sin(a) * d);
      const len = 1.6 + R() * 3.4, side = V(Math.cos(a + 1.6), 0, Math.sin(a + 1.6));
      const pts = [0, 1, 2, 3].map((k) => top.clone().add(V((R() - 0.5) * 0.3, -len * k / 3, (R() - 0.5) * 0.3)));
      b.strip(pts, [0.30, 0.34, 0.28, 0.16], side, 'vine', leafColor(0.8, R), 0.9, { flip: true });
    }
    // chùm lá dây leo bám thân
    for (let i = 0; i < 16; i++) {
      const y = 1 + R() * H * 0.5, a = R() * 6.28;
      const seg = clamp(Math.floor(y / (H * 0.21)), 0, 2);
      const p = trunk[seg].clone().lerp(trunk[seg + 1], clamp((y - trunk[seg].y) / (trunk[seg + 1].y - trunk[seg].y), 0, 1));
      const n = V(Math.cos(a), 0.2, Math.sin(a));
      b.card(p.addScaledVector(n, 0.34), 0.55 + R() * 0.4, n.clone().normalize(), R() * 6, 'leafB', n, leafColor(0.7, R), 0.15);
    }
  }
  return b.build();
}

// ---- loài 2: cây tầng dưới lá to
function makeUnder(lod) {
  const b = new Builder(), R = rng(320), far = lod > 0;
  const crown = V(0, 4.3, 0);
  const spots = [[0.2, 1.5, 0, 1.4], [1.6, 0.3, 0.5, 1.3], [-1.4, 0.5, 0.9, 1.25], [0.1, -0.1, -1.6, 1.3], [-0.3, -1.6, 1.0, 1.0], [0.9, -1.8, -0.6, 1.0]];
  b.tube([V(0, -0.3, 0), V(0.25, 2.2, 0.1), V(0.15, 4.8, 0)], [0.17, 0.12, 0.04], far ? 3 : 6, 'bark', gray(0.75), 0.3);
  for (const [x, y, z, r] of spots) {
    const c = V(crown.x + x, crown.y + y, crown.z + z);
    if (!far) limb(b, V(0.15, Math.max(1.2, c.y - 1.4), 0.05), V(x * 0.4, c.y - 0.2, z * 0.4), c, 0.06, 3, 'bark', 0.55);
    lobe(b, R, { c, r, flat: 0.6, n: far ? 4 : 17, size: far ? r * 1.5 : r * 0.95, tile: far ? 'dense' : 'big', crown, cr: 2.8, ch: 2.4, face: 0.4, inner: 0.1 });
  }
  return b.build();
}

// ---- loài 3: thông ba lá, tán thưa hình ô, thân nâu đỏ
function makePine(lod) {
  const b = new Builder(), R = rng(430), far = lod > 0;
  const H = 18;
  b.tube([V(0, -0.5, 0), V(0.05, 6, 0), V(-0.1, 12, 0.1), V(0.1, H - 0.6, 0)], [0.42, 0.3, 0.2, 0.06], far ? 4 : 8, 'pine', (p) => gray(p.y > 13 ? 0.8 : 1.1), 0.25);
  // tầng cành xoè ngang: [cao, vươn, bán kính đĩa]
  const pads = [[17.7, 0, 1.9], [16.6, 2.2, 1.6], [16.3, 2.5, 1.7], [15.3, 3.1, 1.6], [14.8, 2.7, 1.5], [13.6, 3.3, 1.45], [12.7, 2.5, 1.25], [11.2, 2.2, 0.95], [16.0, 0.9, 1.6]];
  pads.forEach(([y, reach, r], i) => {
    const a = i * 2.39996;
    const c = V(Math.cos(a) * reach, y, Math.sin(a) * reach);
    if (!far && reach > 0) limb(b, V(0, y - 1.1, 0), V(c.x * 0.5, y - 0.35, c.z * 0.5), c.clone().setY(y - 0.1), 0.1, 4, 'pine', 0.6);
    const n = far ? 3 : 17;
    for (let k = 0; k < n; k++) {
      const q = k * 2.39996 + i, d = Math.sqrt((k + 0.3) / n) * r * (far ? 0.6 : 1);
      const p = V(c.x + Math.cos(q) * d, c.y + (R() - 0.5) * 0.6 + 0.35 * (1 - d / r), c.z + Math.sin(q) * d);
      const nor = V((p.x - c.x) / r, 1.0, (p.z - c.z) / r).addScaledVector(c, 0.06).setY(1).normalize();
      const flat = k % 3 !== 0;
      const f = flat ? UP.clone().addScaledVector(rvec(R), 0.45).normalize() : V(Math.cos(q), 0.25, Math.sin(q)).normalize();
      b.card(p, far ? r * 1.6 : 1.3 + R() * 0.45, f, R() * 6.28, 'needle', nor, leafColor(flat ? 0.95 : 0.7, R), 0.6);
    }
  });
  return b.build();
}

// ---- loài 4: cụm tre / nứa, ngọn rủ
function makeBamboo(v, lod) {
  const b = new Builder(), R = rng(540 + v * 3), far = lod > 0;
  const n = far ? 8 : 15, segs = far ? 2 : 4;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + v, base = V(Math.cos(a) * (0.2 + R() * 0.8), -0.3, Math.sin(a) * (0.2 + R() * 0.8));
    const h = (v ? 7.2 : 8.8) * (0.75 + R() * 0.35), bend = (v ? 3.6 : 2.6) * (0.6 + R() * 0.8);
    const d = V(Math.cos(a), 0, Math.sin(a));
    const at = (t) => base.clone().addScaledVector(d, bend * t * t).setY(-0.3 + h * (t - 0.22 * t * t * t * t) * 1.12);
    const pts = Array.from({ length: segs + 1 }, (_, k) => at(k / segs));
    b.tube(pts, pts.map((_, k) => mix(far ? 0.09 : 0.065, 0.015, k / segs)), 3, 'culm', (p) => gray(0.55 + 0.5 * clamp(p.y / 6, 0, 1)), 1.0);
    const m = far ? 3 : 13;
    for (let k = 0; k < m; k++) {
      const t = 0.4 + 0.64 * (k + R() * 0.6) / m;
      const p = at(Math.min(1.04, t)).add(rvec(R).multiplyScalar(far ? 0.4 : 0.55));
      const nor = V(p.x * 0.3, 0.6, p.z * 0.3).normalize();
      const f = V((R() - 0.5) * 1.6, 0.45 + R() * 0.5, (R() - 0.5) * 1.6).normalize();
      b.card(p, (far ? 2.8 : 1.08) * (0.85 + R() * 0.4), f, (R() - 0.5) * 0.9, 'bamboo', nor, leafColor(0.38 + 0.48 * t, R), 1.0, 0.24);
    }
  }
  return b.build();
}

// ---- loài 5: dương xỉ thân gỗ (cây quyết)
function makeTreeFern(lod) {
  const b = new Builder(), R = rng(650), far = lod > 0;
  const top = V(0.18, 2.9, 0.08);
  b.tube([V(0, -0.3, 0), V(0.14, 1.5, 0.02), top], [0.2, 0.13, 0.11], far ? 4 : 6, 'pine', gray(0.42), 0.1);
  const n = far ? 7 : 14, segs = far ? 2 : 5;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996, young = i > n * 0.7;
    const el0 = young ? 1.15 : 0.6 + R() * 0.35, droop = young ? 0.9 : 1.55 + R() * 0.4;
    const len = young ? 1.7 : 2.4 + R() * 0.6;
    const p = top.clone(), pts = [p.clone()];
    for (let s = 1; s <= segs; s++) {
      const el = el0 - droop * ((s - 0.5) / segs);
      p.add(V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)).multiplyScalar(len / segs));
      pts.push(p.clone());
    }
    const side = V(-Math.sin(a), 0, Math.cos(a));
    b.strip(pts, pts.map((_, k) => (far ? 0.6 : 0.5) * Math.max(0.3, Math.sin(Math.PI * (k + 0.6) / (segs + 1.2)))), side, 'fern', leafColor(young ? 1.25 : 0.95, R), 0.9, { cols: far ? 2 : 3, lift: 0.25 });
  }
  return b.build();
}

// ---- loài 6: thân gỗ đổ phủ rêu (nằm dọc trục X)
function makeLog(lod) {
  const b = new Builder(), R = rng(760), far = lod > 0;
  const n = far ? 3 : 7;
  const pts = Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n;
    return V(-4 + 8 * u, 0.32 + Math.sin(u * 7) * 0.1, Math.sin(u * 3.4) * 0.35);
  });
  const rad = pts.map((_, i) => mix(0.5, 0.3, i / n) * (0.9 + R() * 0.2));
  b.tube(pts, rad, far ? 5 : 10, 'bark', [0.42, 0.44, 0.27]); // vỏ mục ngả rêu
  // bịt hai đầu
  [[0, -1], [n, 1]].forEach(([i, s]) => {
    const c = pts[i], r = rad[i], sides = far ? 5 : 10;
    const mid = b.vert(c.clone().add(V(s * 0.12, 0, 0)), V(s, 0, 0), 'white', 0.5, 0.5, [0.09, 0.06, 0.03], 0, 0);
    let prev = null;
    for (let j = 0; j <= sides; j++) {
      const a = j / sides * Math.PI * 2;
      const id = b.vert(c.clone().add(V(0, Math.cos(a) * r, Math.sin(a) * r)), V(s, 0, 0), 'white', 0.5, 0.5, [0.16, 0.11, 0.06], 0, 0);
      if (prev !== null) b.idx.push(mid, prev, id);
      prev = id;
    }
  });
  // cành gãy + đám lá / rêu rủ bám
  if (!far) {
    b.tube([V(-1.2, 0.5, 0.2), V(-0.7, 1.3, 0.8)], [0.15, 0.05], 5, 'bark', gray(0.45));
    b.tube([V(1.8, 0.5, 0.0), V(2.4, 1.1, -0.7)], [0.12, 0.04], 5, 'bark', gray(0.45));
  }
  const m = far ? 8 : 34;
  for (let i = 0; i < m; i++) {
    const x = -3.8 + R() * 7.6, a = (R() - 0.5) * 2.6;
    const p = V(x, 0.32 + Math.cos(a) * 0.42, Math.sin((x + 4) / 8 * 3.4) * 0.35 + Math.sin(a) * 0.48);
    const nor = V(0, Math.cos(a) + 0.3, Math.sin(a)).normalize();
    b.card(p, (far ? 1.1 : 0.55) * (0.8 + R() * 0.6), nor.clone().addScaledVector(rvec(R), 0.35).normalize(), R() * 6, 'leafB', nor, leafColor(0.8, R), 0);
  }
  return b.build();
}

// ---- loài 7: bụi rậm / dây leo phủ sườn
function makeBush(lod) {
  const b = new Builder(), R = rng(870), far = lod > 0;
  const crown = V(0, 0.2, 0);
  const spots = [[0, 0.85, 0, 0.9], [1.2, 0.45, 0.3, 0.8], [-1.15, 0.5, 0.5, 0.82], [0.2, 0.4, -1.2, 0.85], [-0.2, 0.3, 1.3, 0.75], [1.1, 0.2, -0.9, 0.65], [-1.2, 0.15, -0.8, 0.65]];
  for (const [x, y, z, r] of spots) {
    const c = V(x, y, z);
    lobe(b, R, { c, r, flat: 0.8, n: far ? 3 : 15, size: far ? r * 1.6 : r * 0.82, tile: far ? 'dense' : (x > 0 ? 'leafA' : 'leafB'), crown, cr: 2.1, ch: 1.4, flexAt: 0.15, inner: far ? 0 : 0.14 });
  }
  // dải lá bò xoè sát đất
  const m = far ? 4 : 12;
  for (let i = 0; i < m; i++) {
    const a = i / m * Math.PI * 2 + R();
    const d = V(Math.cos(a), 0, Math.sin(a)), side = V(-d.z, 0, d.x);
    const pts = [[0.8, 1.0], [1.5, 0.65], [2.0, 0.22], [2.35, -0.15]].map(([r, y]) => d.clone().multiplyScalar(r).setY(y * (0.8 + R() * 0.4)));
    b.strip(far ? [pts[0], pts[2], pts[3]] : pts, far ? [0.55, 0.5, 0.3] : [0.35, 0.45, 0.4, 0.22], side, 'vine', leafColor(0.85, R), 0.2, { flip: true });
  }
  return b.build();
}

// ---------------------------------------------------------------- cây con / cỏ tầng thấp
// Cỏ: lá là tam giác thật, không cần alpha
function makeGrass() {
  const b = new Builder(), R = rng(910);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.39996, r0 = R() * 0.12;
    const d = V(Math.cos(a), 0, Math.sin(a)), s = V(-d.z, 0, d.x);
    const h = 0.22 + R() * 0.3, bend = 0.08 + R() * 0.22, w = 0.012 + R() * 0.012;
    const base = d.clone().multiplyScalar(r0);
    const mid = base.clone().addScaledVector(d, bend * 0.4).setY(h * 0.7);
    const tip = base.clone().addScaledVector(d, bend).setY(h * (0.8 + R() * 0.3));
    const nor = UP.clone().addScaledVector(d, 0.35);
    const c0 = [0.022, 0.035, 0.01], c1 = [0.05 + R() * 0.04, 0.095 + R() * 0.045, 0.022];
    const v = (p, c, f) => b.vert(p, nor, 'white', 0.5, 0.5, c, 1, f);
    const a0 = v(base.clone().addScaledVector(s, -w).setY(-0.03), c0, 0), a1 = v(base.clone().addScaledVector(s, w).setY(-0.03), c0, 0);
    const m0 = v(mid.clone().addScaledVector(s, -w * 0.8), c1, 0.35), m1 = v(mid.clone().addScaledVector(s, w * 0.8), c1, 0.35);
    const t = v(tip, c1, 0.6);
    b.quad(a0, a1, m1, m0);
    b.idx.push(m0, m1, t);
  }
  return b.build();
}

function makeGroundFern() {
  const b = new Builder(), R = rng(920);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.39996, el = 0.65 + R() * 0.5, len = 0.5 + R() * 0.35;
    const p = V(0, 0.03, 0), pts = [p.clone()];
    for (let s = 1; s <= 3; s++) {
      const e = el - 1.35 * ((s - 0.5) / 3);
      p.add(V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)).multiplyScalar(len / 3));
      pts.push(p.clone());
    }
    b.strip(pts, [0.07, 0.16, 0.14, 0.05], V(-Math.sin(a), 0, Math.cos(a)), 'fern', leafColor(1.0, R), 0.5);
  }
  return b.build();
}

function makeSapling() {
  const b = new Builder(), R = rng(930);
  b.tube([V(0, -0.05, 0), V(0.04, 0.55, 0.02)], [0.012, 0.006], 3, 'moss', gray(0.6), 0.3);
  for (let i = 0; i < 8; i++) {
    const a = i * 2.39996, y = 0.12 + 0.06 * i + R() * 0.05, len = 0.2 + R() * 0.16;
    const d = V(Math.cos(a), 0, Math.sin(a)), side = V(-d.z, 0, d.x);
    const p0 = V(0.02, y, 0.01);
    const p1 = p0.clone().addScaledVector(d, len * 0.55).setY(y + len * 0.28);
    const p2 = p0.clone().addScaledVector(d, len * 1.15).setY(y + len * 0.05);
    b.strip([p0, p1, p2], [len * 0.36, len * 0.36, len * 0.36], side, 'one', leafColor(1.0, R), 0.6, { flip: false });
    // xoay ảnh lá cho cuống nằm ở gốc
    const n = b.uv.length / 2;
    for (let k = n - 6; k < n; k++) {
      const [x, ty, w, h] = TILE.one;
      const j = k - (n - 6), u = Math.floor(j / 2) / 2, e = j % 2;
      b.uv[k * 2] = (x + 1.5 + e * (w - 3)) / AW;
      b.uv[k * 2 + 1] = (ty + 1.5 + (1 - u) * (h - 3)) / AH;
    }
  }
  return b.build();
}

// Lá rụng mục cong, nằm sát đất
function makeLitter() {
  const b = new Builder(), R = rng(940);
  for (let i = 0; i < 7; i++) {
    const cx = (R() - 0.5) * 0.9, cz = (R() - 0.5) * 0.9, a = R() * 6.28, len = 0.06 + R() * 0.07;
    const d = V(Math.cos(a), 0, Math.sin(a)), s = V(-d.z, 0, d.x);
    const k = 0.5 + R() * 0.9, green0 = R() < 0.12;
    const col = green0 ? [0.5, 0.75, 0.4] : [k, k * (0.85 + R() * 0.25), k * 0.8];
    const ids = [];
    for (const [u, lift] of [[0, 0.035], [0.5, 0.006], [1, 0.045]]) {
      for (const e of [-1, 1]) {
        const p = V(cx, 0, cz).addScaledVector(d, (u - 0.5) * len).addScaledVector(s, e * len * 0.34);
        p.y = lift * (0.4 + R()) + (e > 0 ? 0.012 : 0) + 0.008;
        ids.push(b.vert(p, V((R() - 0.5) * 0.5, 1, (R() - 0.5) * 0.5), 'litter', (e + 1) / 2, u, col, 0, 0));
      }
    }
    b.quad(ids[0], ids[1], ids[3], ids[2]);
    b.quad(ids[2], ids[3], ids[5], ids[4]);
  }
  return b.build();
}

// ---------------------------------------------------------------- vật liệu
const NOISE = /* glsl */ `
  float fkNoise(float phase) { return fract(52.9829189 * fract(dot(gl_FragCoord.xy + phase * 5.588238, vec2(0.06711056, 0.00583715)))); }
`;
// Bớt phản quang + nắng xuyên lá (mặt khuất nắng / nhìn ngược nắng ửng vàng xanh)
const LEAF_LIGHT = /* glsl */ `#include <lights_fragment_end>
  if (vLeaf > 0.5) {
    reflectedLight.directSpecular *= 0.18;
    reflectedLight.indirectSpecular *= 0.22;
    #if NUM_DIR_LIGHTS > 0
      vec3 _L = directionalLights[0].direction;
      float _thru = 0.55 * saturate(0.35 - dot(normal, _L)) + 0.6 * pow(saturate(-dot(geometryViewDir, _L)), 4.0);
      reflectedLight.directDiffuse += directionalLights[0].color * diffuseColor.rgb * vec3(0.26, 0.30, 0.08) * _thru;
    #endif
  }`;

function baseMat(map) {
  return new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: ALPHA_CUT, side: THREE.DoubleSide, roughness: 0.92, envMapIntensity: 0.85 });
}

// uFade = (bắt đầu hiện, hiện đủ, bắt đầu tắt, tắt hẳn) theo khoảng cách ngang (m)
// pre = true: bản chỉ ghi độ sâu (không tô màu), vẽ trước cả rừng. Tán lá chồng 5–10 lớp; nhờ biết sẵn lá nào ngoài cùng nên bản tô màu
// (depthWrite tắt) chỉ phải tính ánh sáng 1 lần mỗi điểm ảnh. Đẩy lùi nhẹ bằng polygonOffset để bản tô luôn lọt qua phép so độ sâu.
function makeTreeMaterial(atlas, U, uFade, pre = false) {
  const mat = baseMat(atlas);
  if (pre) { mat.colorWrite = false; mat.polygonOffset = true; mat.polygonOffsetFactor = 1; mat.polygonOffsetUnits = 2; } else mat.depthWrite = false;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uWindTime: U.uWindTime, uWindAmp: U.uWindAmp, uFade: { value: uFade } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aFol;\nuniform float uWindTime;\nuniform float uWindAmp;\nuniform vec4 uFade;\nvarying float vLeaf;\nvarying vec2 vFade;')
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
          float _d = distance(_o.xz, cameraPosition.xz);
          vFade = vec2(smoothstep(uFade.x, uFade.y, _d), smoothstep(uFade.z, uFade.w, _d));
          float _ph = uWindTime * 1.5 + (_o.x + _o.z) * 0.13;
          float _sw = (sin(_ph) + 0.45 * sin(_ph * 2.3 + 1.1)) * uWindAmp * 0.12 * aFol.y;
          float _fl = sin(uWindTime * 5.3 + dot(position, vec3(3.1, 2.3, 4.7))) * uWindAmp * 0.04 * aFol.x * min(aFol.y, 1.0);
          transformed.x += _sw + _fl * 0.5;
          transformed.y += _sw * 0.2 + _fl;
          if (vFade.x <= 0.0 || vFade.y >= 1.0) transformed = vec3(0.0); // ngoài dải: khỏi tô
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uWindTime;\nvarying float vLeaf;\nvarying vec2 vFade;' + NOISE)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        {
          float _n = fkNoise(floor(mod(uWindTime * 60.0, 8.0)));
          if (_n >= vFade.x || _n < vFade.y) discard;
        }`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        if (vLeaf > 0.5) {
          // thẻ lá nhìn xiên cạnh thành vệt dài: bỏ
          vec3 _fn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
          if (abs(dot(_fn, normalize(vViewPosition))) < 0.17) discard;
          normal *= faceDirection; // pháp tuyến tán cầu: không lật theo mặt thẻ
        }${pre ? '\n gl_FragColor = vec4(0.0); return;' : ''}`)
      .replace('#include <lights_fragment_end>', LEAF_LIGHT);
  };
  mat.customProgramCacheKey = () => (pre ? 'fkTree2p' : 'fkTree2');
  return mat;
}

// Cây con / cỏ: co dần ở mép bán kính, rạp xuống khi bánh xe lăn qua (vết hồi lại sau vài giây)
function makeGroundMaterial(atlas, U, uRange) {
  const mat = baseMat(atlas);
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uWindTime: U.uWindTime, uWindAmp: U.uWindAmp, uTrample: U.uTrample, uRange: uRange });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 aFol;
        uniform float uWindTime;
        uniform float uWindAmp;
        uniform vec4 uTrample[24]; // xyz + độ mạnh
        uniform float uRange;
        varying float vLeaf;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        vLeaf = aFol.x;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec3 _o = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float _k = 1.0 - smoothstep(uRange * 0.72, uRange, distance(_o.xz, cameraPosition.xz));
          float _flat = 0.0;
          vec2 _push = vec2(0.0);
          for (int i = 0; i < 24; i++) {
            vec2 _dv = _o.xz - uTrample[i].xz;
            float _l = length(_dv);
            float _w = uTrample[i].w * (1.0 - smoothstep(0.3, 0.55, _l)) * step(abs(_o.y - uTrample[i].y), 1.2);
            if (_w > _flat) { _flat = _w; _push = _dv / max(_l, 0.05); }
          }
          float _ph = uWindTime * 2.4 + (_o.x * 1.7 + _o.z);
          transformed.x += sin(_ph) * uWindAmp * 0.05 * aFol.y;
          transformed.z += cos(_ph * 1.3) * uWindAmp * 0.035 * aFol.y;
          transformed.y *= 1.0 - 0.82 * _flat;
          transformed.xz += _flat * position.y * 0.7 * normalize(transpose(mat2(instanceMatrix[0].xz, instanceMatrix[2].xz)) * _push + 1e-4);
          transformed *= _k;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLeaf;')
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        normal *= faceDirection; // cả hai mặt đều nhận sáng như mặt trên`)
      .replace('#include <lights_fragment_end>', LEAF_LIGHT);
  };
  mat.customProgramCacheKey = () => 'fkGround1';
  return mat;
}

// ---------------------------------------------------------------- ảnh cây ở xa (impostor)
const IMP_N = 8, IMP_PX = 192; // 8×8 ô
const ELEV_TOP = 0.87;         // góc ảnh chéo từ trên (rad)

function makeImpostorMaterial(U, imp) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.85, side: THREE.DoubleSide });
  const uFade = U.uImpFade;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uWindTime: U.uWindTime, uAlb: imp.alb, uNrm: imp.nrm, uImp: imp.info, uFade });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 iPos;   // xyz gốc + cỡ
        attribute vec4 iData;  // yaw, hàng ảnh, màu (tint), là cụm
        uniform vec4 uImp[13]; // cạnh khung (m), cao tâm (m)
        uniform vec4 uFade[2];
        varying vec2 vQ;
        varying vec4 vView;    // ô 0, ô 1, tỉ lệ ô 1, yaw
        varying vec2 vFade;
        varying vec3 vTint;`)
      .replace('#include <begin_vertex>', `
        vec3 transformed;
        {
          int row = int(iData.y + 0.5);
          float S = uImp[row].x * iPos.w;
          vec3 ctr = iPos.xyz + vec3(0.0, uImp[row].y * iPos.w, 0.0);
          vec3 tc = cameraPosition - ctr;
          float h = max(length(tc.xz), 0.001);
          vec2 dir = tc.xz / h;
          float el = atan(tc.y, h);
          // chọn ảnh: trên cao dùng ảnh chéo, ngang thì 1 trong 4 hướng (trộn nhiễu)
          float rnd = fract(iPos.x * 0.317 + iPos.z * 0.731);
          bool top = el > 0.38 + rnd * 0.22;
          float phi = (atan(dir.x, dir.y) - iData.x) / 1.5707963;
          phi = mod(phi, 4.0);
          float i0 = floor(phi), w = smoothstep(0.32, 0.68, phi - i0);
          float base = float(row * 5);
          vView = vec4(base + mod(i0, 4.0), base + mod(i0 + 1.0, 4.0), w, iData.x);
          if (top) vView.xyz = vec3(base + 4.0, base + 4.0, 0.0);
          float tilt = top ? clamp(el, 0.0, 1.45) : clamp(el, 0.0, 0.3);
          vec3 right = vec3(dir.y, 0.0, -dir.x);
          vec3 up = vec3(-dir.x * sin(tilt), cos(tilt), -dir.y * sin(tilt));
          // lật ngẫu nhiên từng cây cho đỡ lặp
          vQ = position.xy + 0.5;
          transformed = ctr + right * position.x * S + up * position.y * S;
          float d = distance(iPos.xz, cameraPosition.xz);
          vec4 f = uFade[int(iData.w + 0.5)];
          vFade = vec2(smoothstep(f.x, f.y, d), smoothstep(f.z, f.w, d));
          if (vFade.x <= 0.0 || vFade.y >= 1.0) transformed = vec3(0.0);
          float t = iData.z;
          float young = step(0.93, t);
          vTint = mix(vec3(0.72, 0.84, 0.92), vec3(1.14, 1.08, 0.82), t) * (1.0 + young * vec3(0.22, 0.2, -0.05));
        }`)
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uAlb;
        uniform sampler2D uNrm;
        uniform float uWindTime;
        varying vec2 vQ;
        varying vec4 vView;
        varying vec2 vFade;
        varying vec3 vTint;` + NOISE)
      .replace('#include <map_fragment>', `
        float _phase = floor(mod(uWindTime * 60.0, 8.0));
        float _n = fkNoise(_phase);
        if (_n >= vFade.x || _n < vFade.y) discard;
        float _tile = fkNoise(_phase + 3.0) < vView.z ? vView.y : vView.x;
        vec2 _cell = vec2(mod(_tile, ${IMP_N}.0), floor(_tile / ${IMP_N}.0));
        vec2 _uv = (_cell + clamp(vQ, 0.004, 0.996)) / ${IMP_N}.0;
        vec2 _dx = dFdx(vQ) / ${IMP_N}.0, _dy = dFdy(vQ) / ${IMP_N}.0;
        vec4 _a = textureGrad(uAlb, _uv, _dx, _dy);
        // bù độ phủ theo mip để tán xa không tan
        float _lod = max(0.0, 0.5 * log2(max(dot(_dx, _dx), dot(_dy, _dy)) * ${(IMP_N * IMP_PX) ** 2}.0));
        if (_a.a * (1.0 + _lod * 0.28) < 0.45) discard;
        vec3 _c = _a.rgb / max(_a.a, 0.001);
        diffuseColor.rgb = _c * _c * vTint;
        vec3 _on = textureGrad(uNrm, _uv, _dx, _dy).rgb / max(_a.a, 0.001) * 2.0 - 1.0;`)
      .replace('#include <normal_fragment_begin>', `
        float _cy = cos(vView.w), _sy = sin(vView.w);
        vec3 normal = normalize((viewMatrix * vec4(_on.x * _cy + _on.z * _sy, _on.y, -_on.x * _sy + _on.z * _cy, 0.0)).xyz);
        vec3 nonPerturbedNormal = normal;`)
      .replace('#include <lights_fragment_end>', LEAF_LIGHT.replace('if (vLeaf > 0.5)', ''));
  };
  mat.customProgramCacheKey = () => 'fkImp1';
  return mat;
}

// Bát giác cắt góc: 6 tam giác mỗi cây
export function makeImpostorGeometry() {
  const p = [-0.2, -0.5, 0.2, -0.5, 0.5, -0.14, 0.5, 0.32, 0.3, 0.5, -0.3, 0.5, -0.5, 0.32, -0.5, -0.14];
  const pos = [];
  for (let i = 0; i < 8; i++) pos.push(p[i * 2], p[i * 2 + 1], 0);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 24 }, (_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]);
  return g;
}

// Vẽ toàn bộ atlas ảnh xa bằng 2 lượt (màu, pháp tuyến): mỗi ô là một bản đặt xoay của mô hình
function bakeImpostors(renderer, kit) {
  const scene = new THREE.Scene();
  const mats = [0, 1].map((mode) => new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { map: { value: kit.atlas }, uMode: { value: mode } },
    vertexShader: `
      attribute vec3 color; attribute vec2 aFol; varying vec2 vUv; varying vec3 vC; varying vec3 vN;
      void main() { vUv = uv; vC = color; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D map; uniform float uMode; varying vec2 vUv; varying vec3 vC; varying vec3 vN;
      void main() {
        vec4 t = texture2D(map, vUv);
        if (t.a < ${ALPHA_CUT}) discard;
        gl_FragColor = uMode < 0.5 ? vec4(sqrt(clamp(t.rgb * vC, 0.0, 1.0)), 1.0) : vec4(normalize(vN) * 0.5 + 0.5, 1.0);
      }`,
  }));
  const q = new THREE.Quaternion(), qx = new THREE.Quaternion(), m = new THREE.Matrix4(), t = new THREE.Matrix4();
  kit.impSources.forEach((src, row) => {
    const info = kit.imp.info.value[row];
    for (let view = 0; view < 5; view++) {
      const tile = row * 5 + view, col = tile % IMP_N, line = Math.floor(tile / IMP_N);
      const az = view < 4 ? view * Math.PI / 2 : 0, el = view < 4 ? 0.06 : ELEV_TOP;
      q.setFromAxisAngle(UP, -az);
      qx.setFromAxisAngle(V(1, 0, 0), el);
      const s = 1 / info.x;
      m.compose(V(col + 0.5, line + 0.5, 0), qx.multiply(q), V(s, s, s)).multiply(t.makeTranslation(0, -info.y, 0));
      const mesh = new THREE.Mesh(src, mats[0]);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(m);
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
  });
  const cam = new THREE.OrthographicCamera(0, IMP_N, IMP_N, 0, -20, 20);
  const size = IMP_N * IMP_PX;
  const oldRT = renderer.getRenderTarget(), oldColor = renderer.getClearColor(new THREE.Color()), oldAlpha = renderer.getClearAlpha();
  const oldAuto = renderer.autoClear, oldShadow = renderer.shadowMap.autoUpdate, oldXr = renderer.xr.enabled;
  renderer.autoClear = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.xr.enabled = false;
  renderer.setClearColor(0x000000, 0);
  for (const [i, key] of ['alb', 'nrm'].entries()) {
    const rt = kit.impRT[i] || (kit.impRT[i] = new THREE.WebGLRenderTarget(size, size, {
      samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true,
    }));
    for (const mesh of scene.children) mesh.material = mats[i];
    renderer.setRenderTarget(rt);
    renderer.render(scene, cam);
    kit.imp[key].value = rt.texture;
  }
  renderer.setRenderTarget(oldRT);
  renderer.setClearColor(oldColor, oldAlpha);
  renderer.autoClear = oldAuto;
  renderer.shadowMap.autoUpdate = oldShadow;
  renderer.xr.enabled = oldXr;
  for (const mt of mats) mt.dispose();
  kit.baked = true;
}

// Gộp nhiều cây thành một "cụm" (chỉ dùng để chụp ảnh cho vùng > 600 m)
function mergeClump(parts) {
  const out = { position: [], normal: [], uv: [], color: [], aFol: [] }, idx = [];
  let base = 0;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  for (const [geo, x, y, z, s, yaw] of parts) {
    const g = geo.clone().applyMatrix4(m.compose(V(x, y, z), q.setFromAxisAngle(UP, yaw), V(s, s, s)));
    for (const k in out) { const a = g.attributes[k].array; for (let i = 0; i < a.length; i++) out[k].push(a[i]); }
    for (let i = 0; i < g.index.count; i++) idx.push(g.index.array[i] + base);
    base += g.attributes.position.count;
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  for (const k in out) g.setAttribute(k, new THREE.Float32BufferAttribute(out[k], k === 'uv' || k === 'aFol' ? 2 : 3));
  g.setIndex(idx);
  g.computeBoundingBox();
  return g;
}

// ---------------------------------------------------------------- bộ cây
// Biến thể: chỉ số trong `variants`. row = hàng ảnh xa (-1 = không có ảnh xa), farMax = vẽ tới đâu (m)
export const SPECIES = [[0, 1], [2, 3], [4], [5], [6, 7], [8], [9], [10]]; // mã k → các biến thể

export function makeForestKit() {
  const t0 = performance.now();
  const atlas = makeAtlas();
  const U = {
    uWindTime: { value: 0 }, uWindAmp: { value: 0.3 },
    uTrample: { value: Array.from({ length: 24 }, () => new THREE.Vector4(0, -1e5, 0, 0)) },
    uImpFade: { value: [new THREE.Vector4(135, 165, 570, 630), new THREE.Vector4(570, 630, 1500, 1600)] },
  };
  const mk = (fn, big, shadow, farMax, row) => ({ near: fn(0), mid: fn(1), big, shadow, farMax, row });
  const variants = [
    mk((l) => makeGiant(0, l), true, true, 9999, 0), mk((l) => makeGiant(1, l), true, true, 9999, 1),
    mk((l) => makeMedium(0, l), true, true, 9999, 2), mk((l) => makeMedium(1, l), true, true, 9999, 3),
    mk(makeUnder, false, true, 300, 4), mk(makePine, true, true, 9999, 5),
    mk((l) => makeBamboo(0, l), true, true, 9999, 6), mk((l) => makeBamboo(1, l), true, true, 9999, 7),
    mk(makeTreeFern, false, false, 0, -1), mk(makeLog, false, false, 0, -1),
    mk(makeBush, false, false, 220, 8),
  ];
  // cụm cho vùng rất xa: hàng 9 rừng lá rộng, 10 thông, 11 tre
  const mids = variants.map((v) => v.mid);
  const clumps = [
    mergeClump([[mids[0], -4, 0, -2, 0.85, 0], [mids[2], 4.5, 0, 1, 1.05, 2], [mids[3], -2, 0, 5, 1, 4], [mids[1], 3, 0, -5, 0.72, 1], [mids[2], -6, 0, 4, 0.85, 5], [mids[4], 6, 0, 6, 1.2, 3], [mids[4], 0, 0, 1, 1.4, 1]]),
    mergeClump([[mids[5], -4, 0, -3, 1, 0], [mids[5], 4, 0, 1, 0.85, 2], [mids[5], -1, 0, 5, 0.92, 4], [mids[5], 5, 0, -5, 0.75, 1], [mids[10], 0, 0, 0, 2, 1]]),
    mergeClump([[mids[6], -4, 0, -2, 1.1, 0], [mids[7], 3, 0, 2, 1.1, 2], [mids[6], 0, 0, 5, 0.9, 4], [mids[7], 4, 0, -4, 1, 1], [mids[6], -5, 0, 4, 0.9, 3]]),
  ];
  const impSources = [...variants.filter((v) => v.row >= 0).sort((a, b) => a.row - b.row).map((v) => v.near), ...clumps];
  // khung chụp: cạnh vuông S, tâm cao cy
  const info = Array.from({ length: 13 }, () => new THREE.Vector4());
  impSources.forEach((g, i) => {
    g.computeBoundingBox();
    const b = g.boundingBox;
    const hw = Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z), h = b.max.y;
    const S = Math.max(2 * hw, h * 1.04, h * 0.65 + 2 * hw * 0.77) * 1.02;
    info[i].set(S, h * 0.5, 0, 0);
  });
  const imp = { alb: { value: null }, nrm: { value: null }, info: { value: info } };
  const nearFade = new THREE.Vector4(-2, -1, 48, 62), midFade = new THREE.Vector4(48, 62, 135, 165);
  const groundRange = { value: 28 }, litterRange = { value: 18 };
  const groundMat = makeGroundMaterial(atlas, U, groundRange);
  const kit = {
    atlas, uniforms: U, variants, impSources, imp, impRT: [null, null], baked: false,
    clumpRow: 9,
    nearFade, midFade, groundRange, litterRange,
    nearMat: makeTreeMaterial(atlas, U, nearFade),
    midMat: makeTreeMaterial(atlas, U, midFade),
    nearPre: makeTreeMaterial(atlas, U, nearFade, true),
    midPre: makeTreeMaterial(atlas, U, midFade, true),
    groundMat,
    litterMat: makeGroundMaterial(atlas, U, litterRange),
    impMat: makeImpostorMaterial(U, imp),
    // rừng trong gương chiếu hậu: ảnh cây từ sát xe tới 300 m, không cần cây nhiều lá
    mirrorMat: makeImpostorMaterial({ ...U, uImpFade: { value: [new THREE.Vector4(-2, -1, 260, 300), new THREE.Vector4(1e6, 2e6, 3e6, 4e6)] } }, imp),
    ground: { grass: makeGrass(), fern: makeGroundFern(), sapling: makeSapling(), litter: makeLitter() },
    buildMs: 0,
    update(time, windAmp, sunDir) {
      U.uWindTime.value = time;
      if (windAmp !== undefined) U.uWindAmp.value = windAmp;
      // sunDir: không cần, ánh sáng lấy từ DirectionalLight của cảnh
    },
    // Gọi một lần lúc nạp (và khi mất ngữ cảnh WebGL)
    bake(renderer) { bakeImpostors(renderer, this); },
    dispose() {
      atlas.dispose();
      for (const v of variants) { v.near.dispose(); v.mid.dispose(); }
      for (const g of clumps) g.dispose();
      for (const g of Object.values(this.ground)) g.dispose();
      for (const m of [this.nearMat, this.midMat, this.nearPre, this.midPre, this.groundMat, this.litterMat, this.impMat, this.mirrorMat]) m.dispose();
      for (const rt of this.impRT) rt?.dispose();
    },
  };
  kit.buildMs = performance.now() - t0;
  return kit;
}
