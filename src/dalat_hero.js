// CÔNG TRÌNH CHÍNH KHU CHỢ ĐÀ LẠT dựng tay theo ảnh thật: nhà Chợ Đà Lạt (mặt cong), cầu thang lớn, cầu bộ hành, tượng + bồn hoa,
// khách sạn Thanh Bình, dãy khách sạn trắng cửa vòm, tháp Colline, rạp Hòa Bình, cổng chợ đêm, biển hiệu.
// Toạ độ: gốc = tâm vòng xoay chợ, x đông, z nam, y so với mặt vòng xoay (assets/data/dalat_cho.bin).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const h01 = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const _c = new THREE.Color(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

// Gom hình đơn giản có màu đỉnh vào một lưới
export class Mau {
  constructor() { this.list = []; }
  geo(g, hex, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) {
    const n = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k);
    if (!n.attributes.normal) n.computeVertexNormals();
    _m.compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s)); n.applyMatrix4(_m);
    const a = new Float32Array(n.attributes.position.count * 3); _c.set(hex);
    for (let i = 0; i < a.length; i += 3) { a[i] = _c.r; a[i + 1] = _c.g; a[i + 2] = _c.b; }
    n.setAttribute('color', new THREE.BufferAttribute(a, 3)); this.list.push(n); return this;
  }
  box(w, h, d, hex, x, y, z, ry = 0, rx = 0, rz = 0) { return this.geo(new THREE.BoxGeometry(w, h, d), hex, x, y, z, ry, rx, rz); }
  cyl(r0, r1, h, n, hex, x, y, z, ry = 0, rx = 0, rz = 0) { return this.geo(new THREE.CylinderGeometry(r0, r1, h, n), hex, x, y, z, ry, rx, rz); }
  bar(a, b, r, hex, n = 5) { // thanh nối hai điểm
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B), g = new THREE.CylinderGeometry(r, r, L, n, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize())); return this.geo(g, hex, (A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  }
  quad(p, hex) { // 4 điểm ngược chiều kim đồng hồ
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...p[0], ...p[1], ...p[2], ...p[0], ...p[2], ...p[3]], 3)); return this.geo(g, hex);
  }
  get empty() { return !this.list.length; }
  build() { const g = mergeGeometries(this.list); this.list.length = 0; g.computeBoundingSphere(); return g; }
}

// ---------------------------------------------------------------- đa giác
export const huong = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a < 0 ? p.slice().reverse() : p; };
export function noi(p, d, kin = true) { // nới đa giác ra ngoài d mét (đa giác thuận: pháp tuyến ngoài = (dz, -dx))
  const n = p.length, N = [];
  for (let i = 0; i < (kin ? n : n - 1); i++) { const a = p[i], b = p[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; N.push([(b[1] - a[1]) / L, -(b[0] - a[0]) / L]); }
  return p.map((q, i) => { const a = N[kin ? (i - 1 + n) % n : Math.max(0, i - 1)], b = N[kin ? i : Math.min(n - 2, i)], k = 1 / Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]); return [q[0] + (a[0] + b[0]) * d * k, q[1] + (a[1] + b[1]) * d * k]; });
}
export const mai = (B, p, y, hex) => { // mặt nằm
  const s = new THREE.Shape(p.map((q) => new THREE.Vector2(q[0], -q[1]))), g = new THREE.ShapeGeometry(s); g.rotateX(-Math.PI / 2); B.geo(g, hex, 0, y, 0);
};
export const tuong = (B, p, y0, y1, hex, kin = true) => { for (let i = 0; i < (kin ? p.length : p.length - 1); i++) { const a = p[i], b = p[(i + 1) % p.length]; B.quad([[b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]]], hex); } };
export const dai = (B, p, y0, y1, d, hex, kin = true) => { // gờ nhô d mét quanh nhà (đáy + mặt đứng + nắp)
  const o = noi(p, d, kin); tuong(B, o, y0, y1, hex, kin);
  for (let i = 0; i < (kin ? p.length : p.length - 1); i++) { const j = (i + 1) % p.length, a = p[i], b = p[j], c = o[j], e = o[i]; B.quad([[a[0], y1, a[1]], [b[0], y1, b[1]], [c[0], y1, c[1]], [e[0], y1, e[1]]], hex); B.quad([[b[0], y0, b[1]], [a[0], y0, a[1]], [e[0], y0, e[1]], [c[0], y0, c[1]]], hex); }
  if (!kin) for (const [i, f] of [[0, 1], [p.length - 1, 0]]) { const a = p[i], c = o[i], q = [[a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]]]; B.quad(f ? q.reverse() : q, hex); }
};

// Tường dán ảnh lặp: gom theo vật liệu
export class Vach {
  constructor() { this.m = new Map(); }
  add(mat, p, y0, y1, uM, vM, kin = true, u0 = 0) {
    let b = this.m.get(mat); if (!b) this.m.set(mat, b = { p: [], n: [], u: [], i: [] });
    let u = u0;
    for (let i = 0; i < (kin ? p.length : p.length - 1); i++) {
      const a = p[i], c = p[(i + 1) % p.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 0.02) continue;
      const nx = (c[1] - a[1]) / L, nz = -(c[0] - a[0]) / L, k = b.p.length / 3, bays = kin ? Math.max(1, Math.round(L / uM * 8)) / 8 : L / uM, u1 = u + bays;
      b.p.push(c[0], y0, c[1], a[0], y0, a[1], a[0], y1, a[1], c[0], y1, c[1]);
      for (let q = 0; q < 4; q++) b.n.push(nx, 0, nz);
      const v = (y1 - y0) / vM; b.u.push(-u1, 0, -u, 0, -u, v, -u1, v); b.i.push(k, k + 1, k + 2, k, k + 2, k + 3); u = u1;
    }
    return this;
  }
  build(parent) {
    for (const [mat, b] of this.m) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); g.setIndex(b.i);
      const o = new THREE.Mesh(g, mat); o.name = mat.name; o.castShadow = o.receiveShadow = true; parent.add(o);
    }
  }
}

// ---------------------------------------------------------------- ảnh mặt tiền: 8 nhịp × 4 tầng, kèm ảnh phát sáng
export function anh(ve, name, cw = 128, ch = 128, rough = 0.8) {
  const mk = () => { const c = document.createElement('canvas'); c.width = cw * 8; c.height = ch * 4; return c; };
  const A = mk(), E = mk(), a = A.getContext('2d'), e = E.getContext('2d'); e.fillStyle = '#000'; e.fillRect(0, 0, E.width, E.height);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 8; i++) { a.save(); e.save(); a.translate(i * cw, j * ch); e.translate(i * cw, j * ch); a.beginPath(); a.rect(0, 0, cw, ch); a.clip(); ve(a, e, cw, ch, h01(i * 13.7 + j * 71.3 + name.length), i, j); a.restore(); e.restore(); }
  const g = a.getImageData(0, 0, A.width, A.height), d = g.data; for (let k = 0; k < d.length; k += 4) { const n = (h01(k * 0.37) - 0.5) * 9; d[k] += n; d[k + 1] += n; d[k + 2] += n; } a.putImageData(g, 0, 0);
  const T = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
  const m = new THREE.MeshStandardMaterial({ map: T(A), emissiveMap: T(E), emissive: 0xffffff, emissiveIntensity: 0, roughness: rough }); m.name = 'DL_' + name; m.userData.dem = 0.95; return m;
}
const AM = ['#ffd08a', '#ffe2b0', '#f6f1e2', '#cfe3ff'];
export function cua(a, e, x, y, w, h, r, { khung = '#4a3328', kinh = '#26313a', sang = 0.35, vom = false, giua = true, mau } = {}) {
  const lit = r < sang, col = mau || AM[Math.floor(h01(r * 991) * 4)], path = (c, p) => { c.beginPath(); if (vom) { c.moveTo(x - p, y + h + p); c.lineTo(x - p, y + w / 2); c.arc(x + w / 2, y + w / 2, w / 2 + p, Math.PI, 0); c.lineTo(x + w + p, y + h + p); } else c.rect(x - p, y - p, w + 2 * p, h + 2 * p); c.closePath(); };
  a.fillStyle = khung; path(a, 3); a.fill(); const g = a.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#5d6d78'); g.addColorStop(1, kinh); a.fillStyle = g; path(a, 0); a.fill();
  if (lit) { e.save(); path(e, 0); e.clip(); const q = e.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, col); q.addColorStop(1, '#6b4a22'); e.fillStyle = q; e.globalAlpha = 0.45 + 0.5 * h01(r * 77); e.fillRect(x, y, w, h); e.globalAlpha = 1; if (h01(r * 55) < 0.6) { e.fillStyle = 'rgba(60,40,24,.8)'; e.fillRect(h01(r * 5) < 0.5 ? x : x + w * 0.6, y, w * 0.4, h); } e.restore(); }
  for (const c of [a, e]) { c.fillStyle = c === a ? khung : '#000'; if (giua) c.fillRect(x + w / 2 - 2, y, 4, h); c.fillRect(x, y + h * 0.3, w, 3); }
}
function vatLieu() {
  const nen = (a, w, h, c, bong = 0.1) => { a.fillStyle = c; a.fillRect(0, 0, w, h); const g = a.createLinearGradient(0, 0, 0, h); g.addColorStop(0, `rgba(0,0,0,${bong})`); g.addColorStop(0.2, 'rgba(0,0,0,0)'); a.fillStyle = g; a.fillRect(0, 0, w, h); };
  const vet = (a, w, h, r) => { a.fillStyle = 'rgba(70,60,48,.10)'; for (let k = 0; k < 3; k++) a.fillRect(h01(r + k) * w, h * 0.72, 2 + 5 * h01(r + k + 9), h * 0.28); };
  return {
    thanhbinh: anh((a, e, w, h, r) => { nen(a, w, h, '#e6e4de'); a.fillStyle = '#c9c6bd'; a.fillRect(0, h - 7, w, 7); cua(a, e, w * 0.2, h * 0.2, w * 0.6, h * 0.52, r, { sang: 0.3 }); a.fillStyle = '#b9b5aa'; a.fillRect(w * 0.16, h * 0.75, w * 0.68, 5); vet(a, w, h, r); }, 'KS_ThanhBinh'),
    vom: anh((a, e, w, h, r, i, j) => { nen(a, w, h, '#ddd6d6'); a.fillStyle = '#c7bfc0'; a.fillRect(0, h - 9, w, 9); a.fillRect(0, 0, 9, h); cua(a, e, w * 0.31, h * 0.2, w * 0.38, h * 0.56, r, { vom: j % 2 === 1, khung: '#f1eeec', sang: 0.24 }); a.strokeStyle = '#efeaea'; a.lineWidth = 5; a.strokeRect(w * 0.27, h * 0.78, w * 0.46, 3); }, 'KS_CuaVom'),
    vang: anh((a, e, w, h, r) => { nen(a, w, h, '#d8bd7e'); a.fillStyle = '#5e4b33'; a.fillRect(w * 0.08, h * 0.16, w * 0.84, h * 0.6); e.fillStyle = '#7a5a24'; e.fillRect(w * 0.08, h * 0.16, w * 0.84, h * 0.6); cua(a, e, w * 0.2, h * 0.22, w * 0.6, h * 0.54, r, { sang: 0.6, khung: '#e8dcc0', mau: '#ffd488' }); a.fillStyle = '#e2cf9d'; a.fillRect(0, h * 0.76, w, h * 0.24); a.fillStyle = '#b89d63'; for (let k = 0; k < 9; k++) a.fillRect(k * w / 9 + 5, h * 0.6, 3, h * 0.17); }, 'KS_Vang'),
    colline: anh((a, e, w, h, r) => { nen(a, w, h, '#33383f'); a.fillStyle = '#4a5058'; a.fillRect(0, h - 12, w, 12); cua(a, e, w * 0.08, h * 0.12, w * 0.84, h * 0.7, r, { khung: '#1b1e23', kinh: '#101820', sang: 0.34, mau: h01(r * 31) < 0.4 ? '#b48cff' : '#ffc877' }); }, 'Thap_Colline', 128, 96, 0.5),
    kinhtoi: anh((a, e, w, h, r) => { nen(a, w, h, '#555250'); cua(a, e, 6, h * 0.12, w - 12, h * 0.66, r, { khung: '#8d8a84', kinh: '#16262a', sang: 0.45, mau: '#bfe6dc' }); a.fillStyle = '#77736e'; a.fillRect(0, h * 0.8, w, h * 0.2); }, 'Khoi_KinhToi', 128, 128, 0.5),
    thuong: anh((a, e, w, h, r) => { nen(a, w, h, r < 0.5 ? '#ddd6c8' : '#e2ddd2'); cua(a, e, w * 0.24, h * 0.2, w * 0.52, h * 0.5, r, { khung: '#cfcabf', sang: 0.36 }); a.fillStyle = '#b7b0a2'; a.fillRect(0, h - 8, w, 8); vet(a, w, h, r); }, 'Nha_Khoi'),
    // dải cửa lá sách của nhà chợ: kính tối phía trên, lam bê tông trắng ngang phía dưới, trụ mảnh
    lam: anh((a, e, w, h, r) => { a.fillStyle = '#5b564e'; a.fillRect(0, 0, w, h); const g = a.createLinearGradient(0, 0, 0, h * 0.48); g.addColorStop(0, '#3a4a52'); g.addColorStop(1, '#1c2a33'); a.fillStyle = g; a.fillRect(0, 0, w, h * 0.48); if (r < 0.6) { e.fillStyle = r < 0.3 ? '#9fc6b8' : '#8a7a52'; e.globalAlpha = 0.5; e.fillRect(0, 0, w, h * 0.46); e.globalAlpha = 1; } for (let k = 0; k < 6; k++) { a.fillStyle = '#d9d5c9'; a.fillRect(0, h * (0.5 + k * 0.083), w, h * 0.05); a.fillStyle = '#8d887c'; a.fillRect(0, h * (0.55 + k * 0.083), w, 3); } a.fillStyle = '#e6e2d8'; a.fillRect(0, 0, 9, h); a.fillStyle = '#9b968a'; a.fillRect(9, 0, 3, h); a.fillStyle = '#4b4a47'; a.fillRect(0, h * 0.2, w, 3); e.fillStyle = '#000'; e.fillRect(0, 0, 12, h); }, 'Cho_LamGio', 64, 128),
    gach: anh((a, e, w, h, r) => { a.fillStyle = '#ddd9cf'; a.fillRect(0, 0, w, h); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const v = 205 + 22 * h01(r * 97 + y * 7 + x); a.fillStyle = `rgb(${v + 6},${v + 3},${v - 6})`; a.fillRect(x * w / 4 + 1, y * h / 4 + 1, w / 4 - 2, h / 4 - 2); } if (r < 0.3) { a.fillStyle = 'rgba(80,66,48,.14)'; a.fillRect(w * r * 2, 0, 8, h); } }, 'Cho_GachMen', 64, 64, 0.45),
    dat: anh((a, e, w, h, r) => { a.fillStyle = '#a0573f'; a.fillRect(0, 0, w, h); for (let k = 0; k < 90; k++) { a.fillStyle = `rgba(${40 + 60 * h01(r * 9 + k)},20,14,.16)`; a.fillRect(h01(r + k) * w, h01(r * 3 + k * 2) * h, 2, 3 + 5 * h01(k)); } a.fillStyle = 'rgba(40,16,10,.4)'; a.fillRect(0, 0, 1, h); }, 'Cho_DaRua', 64, 64),
    gachdo: anh((a, e, w, h, r) => { a.fillStyle = '#b8a58e'; a.fillRect(0, 0, w, h); for (let y = 0; y < 8; y++) for (let x = -1; x < 4; x++) { const v = h01(r * 41 + y * 5 + x); a.fillStyle = `rgb(${150 + 50 * v},${84 + 34 * v},${54 + 24 * v})`; a.fillRect((x + (y % 2) / 2) * w / 4 + 1, y * h / 8 + 1, w / 4 - 2, h / 8 - 2); } }, 'Tuong_GachDo', 64, 64),
    kinhquan: anh((a, e, w, h, r) => { a.fillStyle = '#231a12'; a.fillRect(0, 0, w, h); const g = a.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#6a4a22'); g.addColorStop(1, '#2a1c10'); a.fillStyle = g; a.fillRect(6, 6, w - 12, h - 12); const q = e.createRadialGradient(w / 2, h * 0.25, 4, w / 2, h * 0.4, w * 0.8); q.addColorStop(0, '#ffd58a'); q.addColorStop(1, '#7a4310'); e.fillStyle = q; e.fillRect(6, 6, w - 12, h - 12); e.fillStyle = 'rgba(30,14,4,.75)'; for (let k = 0; k < 4; k++) e.fillRect(8 + h01(r + k) * (w - 30), h * (0.45 + 0.13 * k), 16, h); }, 'Quan_Kinh', 96, 96, 0.3),
  };
}

// ---------------------------------------------------------------- biển hiệu: một ảnh 2048² cho mọi biển
export class Bien {
  constructor() { const c = this.cv = document.createElement('canvas'); c.width = c.height = 2048; this.c = c.getContext('2d'); this.x = 0; this.y = 0; this.rowH = 0; this.q = { p: [], n: [], u: [], i: [] }; this.cache = new Map(); }
  // o: { bg, col, w, h (px), sub, font, doc (chữ dọc), vien }
  o(text, o = {}) {
    const key = text + JSON.stringify(o); let r = this.cache.get(key); if (r) return r;
    const w = o.w || 512, h = o.h || 128, c = this.c;
    if (this.x + w > 2048) { this.x = 0; this.y += this.rowH + 4; this.rowH = 0; }
    const x = this.x, y = this.y; this.x += w + 4; this.rowH = Math.max(this.rowH, h);
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
    if (o.bg) { const g = c.createLinearGradient(x, y, x, y + h); g.addColorStop(0, o.bg); g.addColorStop(1, o.bg2 || o.bg); c.fillStyle = g; c.fillRect(x, y, w, h); if (o.vien) { c.strokeStyle = o.vien; c.lineWidth = 6; c.strokeRect(x + 5, y + 5, w - 10, h - 10); } }
    c.textAlign = 'center'; c.textBaseline = 'middle'; const f = o.font || '900 {}px Arial, "Segoe UI", sans-serif';
    if (o.doc) { const t = [...text], s = Math.min(h / (t.length + 0.6), w * 0.8); c.fillStyle = o.col || '#fff'; c.font = f.replace('{}', s * 0.95); t.forEach((k, i) => c.fillText(k, x + w / 2, y + s * (i + 0.8))); }
    else { const L = text.split('\n'), sub = o.sub ? 1 : 0, s0 = h / (L.length + sub * 0.55) * 0.74; let s = s0; c.font = f.replace('{}', s); const m = Math.max(...L.map((t) => c.measureText(t).width)); if (m > w * 0.93) { s *= w * 0.93 / m; c.font = f.replace('{}', s); }
      const H = h / (L.length + sub * 0.55); L.forEach((t, i) => { if (o.net) { c.strokeStyle = o.net; c.lineWidth = s * 0.14; c.lineJoin = 'round'; c.strokeText(t, x + w / 2, y + H * (i + 0.54)); } c.fillStyle = Array.isArray(o.col) ? o.col[i % o.col.length] : o.col || '#fff'; c.fillText(t, x + w / 2, y + H * (i + 0.54)); });
      if (sub) { c.font = `600 ${H * 0.34}px Arial`; c.fillText(o.sub, x + w / 2, y + H * (L.length + 0.22)); } }
    c.restore();
    r = [x / 2048 + 0.0005, 1 - (y + h) / 2048 + 0.0005, (x + w) / 2048 - 0.0005, 1 - y / 2048 - 0.0005]; this.cache.set(key, r); return r;
  }
  // tâm (x, y, z), mặt nhìn theo hướng yaw (0 = nam), rộng w cao h
  dat(r, x, y, z, yaw, w, h, hai = false) {
    const q = this.q, ux = Math.cos(yaw), uz = -Math.sin(yaw), nx = Math.sin(yaw), nz = Math.cos(yaw);
    for (const f of hai ? [1, -1] : [1]) { const k = q.p.length / 3, a = w / 2 * f, o = 0.03; for (const [s, t, u, v] of [[-1, -1, 0, 1], [1, -1, 2, 1], [1, 1, 2, 3], [-1, 1, 0, 3]]) { q.p.push(x + ux * a * s + nx * o * f, y + h / 2 * t, z + uz * a * s + nz * o * f); q.n.push(nx * f, 0, nz * f); q.u.push(r[u], r[v]); } q.i.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  }
  // dán theo đường gấp khúc p (mặt ngoài), từ mét s0 tới s1
  daiCong(r, p, s0, s1, y0, y1, d = 0.05) {
    const q = this.q; let s = 0; for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), u0 = Math.max(s0, s), u1 = Math.min(s1, s + L);
      if (u1 > u0 + 0.01) { const nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L, P = (t) => [a[0] + (b[0] - a[0]) * (t - s) / L + nx * d, a[1] + (b[1] - a[1]) * (t - s) / L + nz * d], A = P(u0), B = P(u1), U = (t) => r[2] + (r[0] - r[2]) * (t - s0) / (s1 - s0), k = q.p.length / 3; q.p.push(B[0], y0, B[1], A[0], y0, A[1], A[0], y1, A[1], B[0], y1, B[1]); for (let j = 0; j < 4; j++) q.n.push(nx, 0, nz); q.u.push(U(u1), r[1], U(u0), r[1], U(u0), r[3], U(u1), r[3]); q.i.push(k, k + 1, k + 2, k, k + 2, k + 3); }
      s += L; }
  }
  build(parent) {
    const t = new THREE.CanvasTexture(this.cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.1, roughness: 0.5, alphaTest: 0.35 }); m.name = 'DL_BienHieu'; m.userData.dem = 1.7; m.userData.ngay = 0.08;
    const q = this.q, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(q.u, 2)); g.setIndex(q.i);
    const o = new THREE.Mesh(g, m); o.name = 'DL_BienHieu'; o.receiveShadow = false; parent.add(o); return m;
  }
}

// ---------------------------------------------------------------- tượng giữa vòng xoay: nhóm phụ nữ + em bé dưới tán thông cách điệu, bệ đá thô
function tuong_dai(B) {
  const da = 0x8d8f8a, da2 = 0x9b9d97, y0 = 0.25;
  const be = new THREE.CylinderGeometry(1.35, 2.05, 2.5, 9, 3), p = be.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.13 * Math.sin(a * 5 + p.getY(i) * 2.1) + 0.05 * Math.sin(a * 11); if (Math.abs(p.getX(i)) + Math.abs(p.getZ(i)) > 0.1) p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k); } be.computeVertexNormals(); B.geo(be, da, 0, y0 + 1.25, 0);
  B.cyl(3.4, 3.6, 0.35, 8, 0xa7a59c, 0, y0, 0, 0.2);
  const Y = y0 + 2.45, vay = [[0, 0], [0.44, 0], [0.47, 0.12], [0.36, 0.55], [0.30, 0.95], [0.34, 1.22], [0.43, 1.36], [0.30, 1.52], [0.20, 1.72], [0.25, 1.96], [0.27, 2.12], [0.16, 2.28], [0.075, 2.34], [0.07, 2.46], [0, 2.46]].map((q) => new THREE.Vector2(q[0], q[1]));
  for (let k = 0; k < 3; k++) {
    const a = k * 2.094 + 0.5, x = Math.sin(a) * 0.52, z = Math.cos(a) * 0.52, g = new THREE.LatheGeometry(vay, 18), q = g.attributes.position;
    for (let i = 0; i < q.count; i++) { const t = Math.atan2(q.getZ(i), q.getX(i)), f = q.getY(i) < 1.45 ? 1 + 0.13 * Math.sin(t * 7 + k) * (1 - q.getY(i) / 1.6) : 1; q.setXYZ(i, q.getX(i) * f, q.getY(i), q.getZ(i) * f * 0.82); } g.computeVertexNormals();
    B.geo(g, da2, x, Y, z, a, 0.05); const d = new THREE.SphereGeometry(0.155, 12, 9); d.scale(0.92, 1.18, 1); B.geo(d, da2, x * 1.12, Y + 2.62, z * 1.12); B.geo(new THREE.SphereGeometry(0.17, 10, 6, 0, 6.3, 0, 1.9), da, x * 1.02, Y + 2.66, z * 1.02);
    for (const s of [-1, 1]) { const S = [x + Math.cos(a) * 0.27 * s, Y + 2.1, z - Math.sin(a) * 0.27 * s], E = [x * 1.5 + Math.cos(a) * 0.42 * s, Y + (s > 0 ? 2.45 : 1.7), z * 1.5 - Math.sin(a) * 0.42 * s], H = [x * 1.25 + Math.cos(a) * 0.3 * s, Y + (s > 0 ? 3.0 : 1.62), z * 1.25 - Math.sin(a) * 0.3 * s]; B.bar(S, E, 0.075, da2, 7); B.bar(E, H, 0.06, da2, 7); }
  }
  const be2 = new THREE.SphereGeometry(0.2, 10, 8); be2.scale(1, 1.4, 0.9); B.geo(be2, da2, 0.35, Y + 2.95, 0.5); B.geo(new THREE.SphereGeometry(0.13, 10, 8), da2, 0.36, Y + 3.32, 0.52);
  B.cyl(0.2, 0.42, 3.9, 9, da, 0, Y + 3.3, 0);
  // bốn tầng tán: mỗi tầng một vòng "vỏ sò" xếp chồng
  [[2.9, 1.62, 11], [3.75, 1.3, 9], [4.5, 1.0, 8], [5.2, 0.66, 6]].forEach(([y, R, n], t) => {
    for (let ring = 0; ring < 2; ring++) for (let i = 0; i < n - ring * 3; i++) {
      const a = (i + ring * 0.5 + t * 0.3) / (n - ring * 3) * 6.283, r = R * (ring ? 0.5 : 0.92), g = new THREE.CylinderGeometry(0.52 * (0.62 + 0.3 * R / 1.6), 0.08, 0.34, 9, 1), q = g.attributes.position;
      for (let k = 0; k < q.count; k++) { const b = Math.atan2(q.getZ(k), q.getX(k)), f = q.getY(k) > 0 ? 1 + 0.12 * Math.cos(b * 8) : 1; q.setXYZ(k, q.getX(k) * f, q.getY(k) + (q.getY(k) > 0 ? 0.05 * Math.cos(b * 8) : 0), q.getZ(k) * f); } g.computeVertexNormals();
      B.geo(g, ring ? da2 : da, Math.cos(a) * r, Y + y + ring * 0.24, Math.sin(a) * r, 0, Math.sin(a) * 0.34, -Math.cos(a) * 0.34);
    }
    B.cyl(R * 0.62, R * 0.3, 0.3, 10, da, 0, Y + y - 0.06, 0);
  });
  B.cyl(0.02, 0.03, 1.6, 4, 0x555555, 0, Y + 6.2, 0);
}

function bon_hoa(B) { // 4 thảm cỏ hình cánh, viền cây cắt tỉa, luống hoa cong ở giữa
  const cung = (r0, r1, a0, a1, y0, y1, hex) => { const n = Math.max(3, Math.ceil((a1 - a0) * r1 / 0.9)); for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * i / n, b = a0 + (a1 - a0) * (i + 1) / n, P = (r, t, y) => [Math.cos(t) * r, y, Math.sin(t) * r];
    B.quad([P(r1, a, y1), P(r0, a, y1), P(r0, b, y1), P(r1, b, y1)], hex); B.quad([P(r1, a, y0), P(r1, a, y1), P(r1, b, y1), P(r1, b, y0)], hex); B.quad([P(r0, b, y0), P(r0, b, y1), P(r0, a, y1), P(r0, a, y0)], hex); } };
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + 0.16, b = (k + 1) * Math.PI / 2 - 0.16;
    cung(4.6, 13.6, a, b, 0.15, 0.24, 0x1f3a12); cung(13.1, 13.7, a, b, 0.2, 0.62, 0x28481a); cung(4.5, 5.0, a, b, 0.2, 0.55, 0x28481a);
    for (const t of [a, b]) { const c = Math.cos(t), s = Math.sin(t), g = new THREE.BoxGeometry(8.6, 0.4, 0.45); B.geo(g, 0x28481a, c * 9.1, 0.4, s * 9.1, -t); }
    for (const [r0, r1, m] of [[6.2, 7.4, 0], [8.4, 9.8, 1], [10.8, 12.2, 2]]) for (let r = r0; r < r1; r += 0.24) for (let t = a + 0.12 + 1.1 / r; t < b - 0.12 - 1.1 / r; t += 0.25 / r) { const s = r * 91.7 + t * 517, c = [[0xc2263a, 0xd8503f], [0xe0a62c, 0xe9c65a], [0xb8357a, 0xe7dfe2]][(m + k) % 3][h01(s) < 0.6 ? 0 : 1], q = new THREE.OctahedronGeometry(0.10 + 0.05 * h01(s + 1), 0); B.geo(q, h01(s + 2) < 0.3 ? 0x2f5a1d : c, Math.cos(t) * r, 0.30 + 0.07 * h01(s + 3), Math.sin(t) * r, h01(s) * 6); }
  }
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + 0.26; B.box(1.7, 0.08, 0.42, 0xc9c5bb, Math.cos(a) * 16.4, 0.6, Math.sin(a) * 16.4, -a + Math.PI / 2); for (const s of [-0.6, 0.6]) B.box(0.14, 0.42, 0.36, 0x9a968c, Math.cos(a) * 16.4 - Math.sin(a) * s, 0.36, Math.sin(a) * 16.4 + Math.cos(a) * s, -a + Math.PI / 2); }
}

// ---------------------------------------------------------------- dựng tất cả
export function dungCongTrinh({ D, parent, hAt, va }) {
  const M = vatLieu(), V = new Vach(), B = new Mau(), chao = new Mau(), S = new Bien(), den = [], bong = [], K = D.khoi, P = (i) => huong(K[i].p);
  const sang = (x, y, z, r, c, o = {}) => den.push({ x, y, z, r, c, ...o });
  const san = (p, y0, y1) => va.tuong(p, y0, y1);

  B.sang = chao; D._chao = chao; // chao đèn thông: tự sáng ban đêm

  // 1. NHÀ CHỢ ĐÀ LẠT
  {
    const p = P(23), y0 = -0.2, yT = 17.2; san(p, -1, 12);
    V.add(M.kinhtoi, noi(p, -1.6), y0, 4.6, 16, 18); // tầng trệt lùi vào, sáng đèn
    for (let i = 0, a = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length], L = Math.hypot(r[0] - q[0], r[1] - q[1]); for (; a < L; a += 5) B.box(0.5, 4.8, 0.5, 0xcfcabd, q[0] + (r[0] - q[0]) * a / L, 2.2, q[1] + (r[1] - q[1]) * a / L); a -= L; }
    dai(B, p, 4.5, 4.9, 2.4, 0xc9c5ba); V.add(M.gach, p, 4.9, 8.2, 4.8, 2.4); dai(B, p, 8.1, 8.35, 1.5, 0xb7b2a6);
    const o = noi(p, 1.1); V.add(M.dat, o, 8.35, 10.0, 6, 3); dai(B, p, 9.95, 10.05, 1.1, 0x9d5a42); V.add(M.lam, noi(p, 0.35), 10.05, 13.6, 7.2, 14.2); dai(B, p, 13.55, 13.75, 0.9, 0xd5d1c6); V.add(M.gach, noi(p, 0.75), 13.75, yT, 4.8, 2.4);
    mai(B, noi(p, 0.7), yT - 0.5, 0x6d6a64); dai(B, noi(p, 0.75), yT, yT + 0.12, 0.12, 0xe3dfd4); mai(B, noi(p, 1.4), 8.36, 0x8d8a82); mai(B, noi(p, 2.3), 4.91, 0x7d7a72);
    // mặt cong nhìn ra vòng xoay: các đỉnh có z lớn nhất về phía nam
    let f = p.map((q, i) => [i, q]).filter(([, q]) => q[1] > -46 && Math.hypot(q[0] + 13, q[1] + 40) < 30).map(([i]) => i); const st = f.find((i) => !f.includes((i + 1) % p.length) ? false : !f.includes((i - 1 + p.length) % p.length)); f = f.map((_, k) => p[(st + k) % p.length]).slice(0, f.length);
    const dl = (g) => g.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - g[i][0], q[1] - g[i][1]), 0), len = dl(f), up = noi(f, 0.8, false), bd = noi(f, 1.55, false), bl = noi(f, 2.45, false);
    S.daiCong(S.o('CHỢ ĐÀ LẠT', { w: 1024, h: 150, col: '#ff2a1c', font: '900 {}px Georgia, "Times New Roman", serif' }), up, dl(up) * 0.36, dl(up) * 0.64, 14.5, 16.5, 0.22);
    [['Ferroli', '#e9edf2', '#c8191f'], ['BÌNH NÓNG LẠNH', '#c8301f', '#fff'], ['Ferroli', '#e9edf2', '#c8191f'], ['ĐẶC SẢN ĐÀ LẠT', '#0f6a3b', '#fff'], ['ATISO', '#1a7d48', '#ffe9a8']].forEach(([t, bg, col], i, A) => { const w = dl(bd) / A.length; S.daiCong(S.o(t, { bg, col, w: 512, h: 100 }), bd, w * i + 0.15, w * (i + 1) - 0.15, 8.45, 9.95 + 0.0, 0.05); });
    [['TRUNG TÂM ĐIỆN THOẠI', '#1c8fc4', '#fff', 'MÁY TÍNH BẢNG • PHỤ KIỆN'], ['MỨT & TRÀ ĐÀ LẠT', '#7b1f55', '#ffe08a', 'DÂU • HỒNG TREO GIÓ • ATISO'], ['LEN ĐAN ĐÀ LẠT', '#d9d2c2', '#7b2d18', 'ÁO LEN • KHĂN • MŨ'], ['TRỒNG RĂNG IMPLANT', '#1f57a8', '#fff', 'NHA KHOA']].forEach(([t, bg, col, sub], i, A) => { const w = dl(bl) / A.length; S.daiCong(S.o(t, { bg, col, sub, w: 640, h: 180 }), bl, w * i + 0.5, w * (i + 1) - 0.5, 5.0, 7.5, 0.05); });
    // quán cà phê sân thượng: mái bạt xanh, dây đèn
    for (let i = 0; i < f.length - 1; i++) { const a = noi(f, -1.5, false)[i], b = noi(f, -1.5, false)[i + 1], c = noi(f, -6.5, false), y = yT + 2.5; B.quad([[b[0], y, b[1]], [a[0], y, a[1]], [c[i][0], y + 0.9, c[i][1]], [c[i + 1][0], y + 0.9, c[i + 1][1]]], 0x1d56a8); B.bar([a[0], yT - 0.5, a[1]], [a[0], y, a[1]], 0.05, 0xcccccc); const L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let s = 0; s < L; s += 0.55) bong.push([a[0] + (b[0] - a[0]) * s / L, y - 0.05 - 0.12 * Math.sin(s * 1.9) ** 2, a[1] + (b[1] - a[1]) * s / L, s % 1.1 < 0.5 ? 1 : 2]); }
    for (let s = 3; s < len; s += 9) { let t = s, i = 0; const g = noi(f, 3.4, false); while (i < f.length - 2 && t > Math.hypot(f[i + 1][0] - f[i][0], f[i + 1][1] - f[i][1])) { t -= Math.hypot(f[i + 1][0] - f[i][0], f[i + 1][1] - f[i][1]); i++; } const k = t / Math.hypot(f[i + 1][0] - f[i][0], f[i + 1][1] - f[i][1]), x = g[i][0] + (g[i + 1][0] - g[i][0]) * k, z = g[i][1] + (g[i + 1][1] - g[i][1]) * k; sang(x, 8.2, z, 13, [34, 33, 30], { dir: [0, 1, 0], cos: -0.2, fog: 0.2 }); sang(x, 3.9, z, 10, [20, 21, 22]); }
    let u = f[Math.floor(f.length / 2)]; sang(u[0] + 2, 16.2, u[1] + 4, 12, [26, 3, 1.5], { fog: 0.6 });
  }

  // 2. KHÁCH SẠN THANH BÌNH (mặt nhìn thẳng ra vòng xoay)
  {
    const p = huong([[24.3, -32.3], [37.2, -7.6], [57.5, -25.5], [45.4, -50.2]]), y = 0.1, H = 4.4 + 4 * 3.5; san(p, -1, 12);
    V.add(M.kinhquan, noi(p, -0.4), y, 4.2, 14, 14); V.add(M.thanhbinh, p, 4.4, H, 25.6, 14); dai(B, p, 4.1, 4.5, 1.3, 0xd8d5cc); dai(B, p, H, H + 0.9, 0.25, 0xe9e7e0); mai(B, p, H + 0.3, 0x77746d);
    const a = [24.3, -32.3], b = [37.2, -7.6], L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L, yaw = Math.atan2(nx, nz), at = (t, o) => [a[0] + (b[0] - a[0]) * t + nx * o, a[1] + (b[1] - a[1]) * t + nz * o];
    let q = at(0.5, 0.35); S.dat(S.o('Thanh Bình Hotel', { w: 1000, h: 150, col: '#3f7dff', net: '#bcd2ff', font: 'italic 900 {}px Arial' }), q[0], H + 1.9, q[1], yaw, 13.5, 1.9);
    [["L'angfarm", '#15110c', '#ffd98a', 'ĐẶC SẢN ĐÀ LẠT'], ['PHARMACY', '#0e6d3a', '#fff', 'NHÀ THUỐC'], ['MỨT DÂU • TRÀ', '#8a1c22', '#ffe6a0', 'QUÀ ĐÀ LẠT']].forEach(([t, bg, col, sub], i) => { const c = at((i + 0.5) / 3, 1.4); S.dat(S.o(t, { bg, col, sub, w: 520, h: 110 }), c[0], 5.05, c[1], yaw, L / 3 - 0.3, 1.25); });
    for (let s = 0.01; s < 1; s += 0.016) { const c = at(s, 1.45); bong.push([c[0], 5.78, c[1], 0], [c[0], 4.2, c[1], 0]); }
    for (const t of [0.17, 0.5, 0.83]) { const c = at(t, 3); sang(c[0], 3.6, c[1], 11, [38, 27, 14]); } q = at(0.5, 3); sang(q[0], H + 1.6, q[1], 14, [4, 9, 26], { fog: 0.6 }); for (const t of [0.2, 0.8]) { q = at(t, 5); sang(q[0], 9, q[1], 13, [20, 20, 20], { fog: 0.1 }); }
  }

  // 3. DÃY KHÁCH SẠN TRẮNG CỬA VÒM (cong theo Lê Thị Hồng Gấm)
  for (const [i, h, t] of [[26, 28.5, 1], [37, 24, 0]]) {
    const p = P(i), y = Math.min(0, K[i].y); san(p, y - 1, 12); V.add(M.kinhtoi, p, y, 11, 26, 14.6); dai(B, p, 10.9, 11.4, 0.7, 0xe6e1df); V.add(M.vom, noi(p, -0.6), 11.4, h, 28.8, 14.4); dai(B, noi(p, -0.6), h, h + 1.1, 0.35, 0xeae5e3); mai(B, p, h + 0.2, 0x7a7672); mai(B, noi(p, 0.6), 11.41, 0x8a8580);
    if (t) { const q = p.reduce((a, b) => (b[0] - b[1] * 0.2 < a[0] - a[1] * 0.2 ? b : a)); S.dat(S.o('TTC HOTEL', { w: 600, h: 120, col: '#ffd34a' }), 78, h + 2.6, -29, Math.atan2(-0.8, 0.6) + 0.35, 11, 2.2); }
    for (let k = 0; k < p.length; k += 4) { const q = noi(p, 6)[k]; sang(q[0], 13, q[1], 20, [26, 23, 26], { fog: 0.1 }); }
  }
  // 4. DALAT CENTER + THÁP COLLINE
  {
    const p = P(10), y = K[10].y; san(p, y - 1, y + 14); V.add(M.kinhtoi, p, y - 0.2, y + 11, 26, 15); dai(B, p, y + 11, y + 12, 0.4, 0x8d8a85); mai(B, p, y + 11.4, 0x5c5a56);
    const t = huong([[104, -146], [124, -161], [147, -129], [127, -113.5]]), T = y + 11.4 + 10 * 3.4; V.add(M.colline, t, y + 11.4, T, 32, 13.6); dai(B, t, T, T + 0.8, 0.3, 0x30343a); mai(B, t, T + 0.2, 0x2b2e33);
    const a = Math.atan2(-0.8, 0.6); S.dat(S.o('HÔTEL COLLINE', { w: 900, h: 120, col: '#ffedc4' }), 115.5, T + 2.2, -129.8, a, 17, 2.4); S.dat(S.o('DALAT CENTER', { w: 700, h: 120, col: '#ff5a8a' }), 96, y + 13.4, -139.5, a, 12, 1.9);
    sang(110, T + 1.5, -126, 22, [30, 26, 16], { fog: 0.7 }); sang(88, y + 7, -134, 16, [24, 20, 26]);
  }
  // 5. NHÀ CẠNH CẦU THANG (shop thời trang, bãi xe): ba tầng giật cấp, bảng hiệu lớn
  {
    const p = P(30), y = K[30].y; san(p, -1, 13); V.add(M.kinhquan, p, y - 0.3, 3.8, 14, 14); dai(B, p, 3.7, 4.1, 1.6, 0xcbc7bd); V.add(M.gach, p, 4.1, 6.3, 4.8, 2.4); V.add(M.lam, noi(p, -0.8), 6.3, 9.2, 8, 11.6); dai(B, p, 6.2, 6.4, 0.6, 0xd9d5ca); dai(B, noi(p, -0.8), 9.2, 10.6, 0.4, 0xd6d1c5); mai(B, p, 9.4, 0x6f6c66); mai(B, noi(p, 0.5), 6.41, 0x817e77);
    const q = huong(noi(p, -5)); V.add(M.kinhtoi, q, 9.4, 12.6, 20, 13); dai(B, q, 12.6, 13, 1.4, 0xe0dcd2); mai(B, noi(q, 1.4), 13.01, 0x4c5a5e);
    const a = [-50.1, -30.1], b = [-46.8, 1.5], yaw = Math.atan2(1, -0.104); S.dat(S.o('Thời Trang Đà Lạt', { bg: '#e9e4d6', col: '#5d2f86', w: 720, h: 150, sub: 'ÁO LEN • ÁO KHOÁC • KHĂN', font: 'italic 800 {}px Georgia' }), -46.5, 5.3, -12, yaw, 17, 2.1); S.dat(S.o('GÀ RÁN\nPIZZA', { bg: '#1d2a7a', col: ['#ff4d2e', '#ffd23f'], w: 256, h: 300 }), -46.6, 4.2, 0.5, yaw, 3.4, 4.2); S.dat(S.o('ĐẶC SẢN • MỨT • RƯỢU VANG', { bg: '#0b6b52', col: '#fff', w: 700, h: 120 }), -47.7, 5.2, -24.6, yaw, 9, 1.7);
    for (const z of [-26, -17, -8, 0]) sang(-43.6, 3.6, z, 10, [30, 24, 16]); sang(-44, 7.5, -12, 11, [22, 22, 22], { fog: 0.1 });
  }
  // 6. CẦU THANG LỚN lên Khu Hòa Bình
  {
    const A = new THREE.Vector2(...D.thang.a), Bv = new THREE.Vector2(...D.thang.b), d = Bv.clone().sub(A), L = d.length(); d.divideScalar(L); const n = [-d.y, d.x], w = 8.1, yaw = Math.atan2(d.x, d.y), H = 8.75;
    const N = 52, seq = []; let s = 5, y = 0.05; for (let i = 0; i < N; i++) { if (i && i % 13 === 0) s += 2.6; y += H / N; seq.push([s, y]); s += (L - 5 - 1.5 - 7.8) / N; }
    seq.forEach(([a, h], i) => { const b = i + 1 < N ? seq[i + 1][0] : L + 1, c = [A.x + d.x * (a + b) / 2, A.y + d.y * (a + b) / 2]; B.box(w * 2, 0.5, b - a + 0.02, i % 2 ? 0xa39c90 : 0x9b9488, c[0], h - 0.25, c[1], yaw); B.box(w * 2, 0.03, 0.05, 0xc7c1b4, A.x + d.x * (a + 0.02), h + 0.005, A.y + d.y * (a + 0.02), yaw); });
    va.doc([seq[0][0] - 0.3, 0.02], [L + 0.4, H + 0.05], A, d, n, w);
    for (const k of [-1, 1]) for (let i = 0; i < seq.length - 1; i += 4) { const a = seq[i], b = seq[Math.min(seq.length - 1, i + 4)], o = (w + 0.25) * k, X = (q, h) => [A.x + d.x * q + n[0] * o, h, A.y + d.y * q + n[1] * o]; B.bar(X(a[0], a[1] + 0.95), X(b[0], b[1] + 0.95), 0.045, 0x2f6b3c); B.bar(X(a[0], a[1] - 0.2), X(a[0], a[1] + 0.95), 0.035, 0x2f6b3c); const C1 = X(a[0], 0), C2 = X(b[0], 0); for (const f of [0.18, -0.18]) { const e = [n[0] * f, n[1] * f]; const q = [[C1[0] + e[0], a[1] - 3, C1[2] + e[1]], [C2[0] + e[0], b[1] - 3, C2[2] + e[1]], [C2[0] + e[0], b[1] + 0.25, C2[2] + e[1]], [C1[0] + e[0], a[1] + 0.25, C1[2] + e[1]]]; B.quad(f * 1 > 0 ? q.slice().reverse() : q, 0xb7b0a0); } B.quad([[C1[0] - n[0] * 0.18, a[1] + 0.25, C1[2] - n[1] * 0.18], [C1[0] + n[0] * 0.18, a[1] + 0.25, C1[2] + n[1] * 0.18], [C2[0] + n[0] * 0.18, b[1] + 0.25, C2[2] + n[1] * 0.18], [C2[0] - n[0] * 0.18, b[1] + 0.25, C2[2] - n[1] * 0.18]], 0xc4bdad); }
    for (const [q, k] of [[2, -1], [2, 1], [14, -1], [14, 1], [26, -1], [26, 1], [38, -1], [38, 1]]) denThong(B, bong, sang, A.x + d.x * q + n[0] * (w - 0.7) * k, (seq.find((t) => t[0] >= q) || seq[N - 1])[1] - (q < 5 ? 0.1 : 0), A.y + d.y * q + n[1] * (w - 0.7) * k);
    D._thang = { A, d, n, w, seq, L };
  }
  // 7. QUÁN GẠCH ĐỎ mái ngói cạnh cây thông lớn (nam cầu thang)
  {
    const p = huong([[-61, 24.4], [-41.5, 20], [-39.6, 28.4], [-46, 30], [-59.4, 32.6]]), y = 0.1; san(p, -1, 8); V.add(M.gachdo, p, y - 1, 3.4, 3.2, 3.2); V.add(M.kinhquan, noi(p, 0.06), 3.5, 6.2, 9, 11); dai(B, p, 3.3, 3.6, 0.5, 0x6b4a34); dai(B, p, 6.2, 6.5, 0.9, 0x5a3c28);
    const c = p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length], [0, 0]), o = noi(p, 1.1); for (let i = 0; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length]; B.quad([[b[0], 6.4, b[1]], [a[0], 6.4, a[1]], [c[0] + (a[0] - c[0]) * 0.35, 8.6, c[1] + (a[1] - c[1]) * 0.35], [c[0] + (b[0] - c[0]) * 0.35, 8.6, c[1] + (b[1] - c[1]) * 0.35]], 0x6e4a38); for (let s = 0; s < 1; s += 0.035) bong.push([a[0] + (b[0] - a[0]) * s, 6.3, a[1] + (b[1] - a[1]) * s, 0]); }
    mai(B, p.map((a) => [c[0] + (a[0] - c[0]) * 0.36, c[1] + (a[1] - c[1]) * 0.36]), 8.58, 0x5e3f31);
    S.dat(S.o('Thái Bảo', { bg: '#0f7a4d', col: '#fff', sub: 'ẨM THỰC ĐÀ LẠT', w: 400, h: 200, vien: '#ffe9a0' }), -40.0, 9.2, 23.6, Math.atan2(0.97, 0.22), 4.6, 2.3, true); sang(-38, 4.8, 23, 11, [40, 25, 10]); sang(-50, 5.4, 18.5, 11, [34, 22, 9]); sang(-38.4, 9.2, 23.2, 9, [6, 16, 9], { fog: 0.4 });
  }
  // 8. RẠP HÒA BÌNH
  {
    const p = P(17), y = K[17].y; san(p, y - 1, y + 14); V.add(M.kinhquan, p, y, y + 4, 18, 16); dai(B, p, y + 3.9, y + 4.3, 1.8, 0xd9cfb4); V.add(M.thuong, p, y + 4.3, y + 11.2, 25.6, 13.8); dai(B, p, y + 11.2, y + 12, 0.4, 0xe9dfc6); mai(B, p, y + 11.6, 0x8a4a36);
    B.box(5, 19, 5, 0xe7dcc0, -101, y + 9.5, -122); S.dat(S.o('RẠP 3/4', { col: '#ff3b2a', doc: 1, w: 150, h: 620 }), -98.3, y + 11.5, -121.4, Math.PI / 2 - 0.23, 2.6, 10); const Yaw = Math.PI / 2 - 0.23; S.dat(S.o('KHU HÒA BÌNH', { w: 700, h: 120, col: '#ffcf4a' }), -98.6, y + 13.4, -92, Yaw, 13, 2.2); S.dat(S.o('CÀ PHÊ • KEM BƠ', { bg: '#6a3418', col: '#ffe1b0', w: 640, h: 110 }), -98.0, y + 5.2, -92, Yaw, 11, 1.6);
    for (const z of [-114, -98, -82, -70]) sang(-92 - (z + 120) * 0.24, y + 3.4, z, 11, [32, 23, 12]);
  }
  // 9. Các khối còn lại
  const con = { 28: [4, 'thuong'], 33: 0, 34: [3, 'thuong'], 35: [3, 'vang'], 40: 0, 42: [3, 'thuong'], 47: [4, 'vang'], 48: [6, 'thanhbinh'], 53: [2, 'kinhtoi'], 60: [6, 'thanhbinh'], 64: [3, 'thuong'], 46: [4, 'vom'], 49: [4, 'thuong'], 41: [4, 'vang'], 39: [3, 'thuong'], 25: [2, 'thuong'], 27: [3, 'vang'], 52: [4, 'thuong'], 20: [3, 'thuong'] };
  for (const [i, o] of Object.entries(con)) { if (!o || !K[i]) continue; const p = P(i), y = K[i].y, [n, m] = o, H = y + n * 3.5 + 0.6, mt = M[m]; san(p, y - 2, y + 9); V.add(mt, p, y, H, { thanhbinh: 25.6, vom: 28.8, vang: 28, kinhtoi: 26, thuong: 27 }[m], 14); tuong(B, p, y - 4, y, 0x8a857b); dai(B, p, H, H + 0.8, 0.3, m === 'vang' ? 0xd2b87c : 0xdbd6ca); mai(B, p, H + 0.25, i === '53' ? 0x3c3f42 : 0x74716a); }
  S.dat(S.o('GOLF HOTEL', { w: 512, h: 110, col: '#ffe08a' }), 63, K[48].y + 23.4, 90, -Math.PI / 2 - 0.24, 9, 1.8); S.dat(S.o('NGỌC LAN HOTEL', { w: 640, h: 110, col: '#7fd0ff' }), -40, K[60].y + 23.4, 218, Math.PI / 2 - 0.1, 11, 1.8);
  // mặt khách sạn vàng hắt sáng
  for (const [x, z] of [[4, 62], [8, 80], [11, 97]]) sang(x, 4, z, 13, [40, 29, 12], { fog: 0.1 });

  // 10. CẦU BỘ HÀNH từ Khu Hòa Bình sang tầng trên nhà chợ
  {
    const a = [-54.4, hAt(-54.4, -111.6) + 0.2, -111.6], b = [-15.5, 7.0, -63.6], n = 14, L = Math.hypot(b[0] - a[0], b[2] - a[2]), t = [(b[0] - a[0]) / L, (b[2] - a[2]) / L], yaw = Math.atan2(t[0], t[1]), nx = -t[1], nz = t[0]; a[1] = Math.max(a[1], 8.4);
    for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, x = a[0] + (b[0] - a[0]) * u, z = a[2] + (b[2] - a[2]) * u, y = a[1] + (b[1] - a[1]) * u; B.box(3.6, 0.45, L / n + 0.05, 0xb9b4a8, x, y - 0.2, z, yaw); for (const s of [-1, 1]) { B.box(0.08, 0.06, L / n + 0.05, 0x3d6f9a, x + nx * 1.75 * s, y + 1.05, z + nz * 1.75 * s, yaw); B.box(0.05, 0.05, L / n, 0x3d6f9a, x + nx * 1.75 * s, y + 0.55, z + nz * 1.75 * s, yaw); B.box(0.07, 1.1, 0.07, 0x3d6f9a, x + nx * 1.75 * s, y + 0.55, z + nz * 1.75 * s, yaw); } }
    for (const u of [0.36, 0.7]) { const x = a[0] + (b[0] - a[0]) * u, z = a[2] + (b[2] - a[2]) * u, g = hAt(x, z), y = a[1] + (b[1] - a[1]) * u; if (y - g < 2) continue; B.box(0.7, y - g, 0.7, 0xa9a498, x, (y + g) / 2 - 0.3, z, yaw); va.hop(x, (y + g) / 2, z, 0.7, y - g, 0.7, yaw); }
    va.hop((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.2, (a[2] + b[2]) / 2, 3.6, 0.45, L, yaw, Math.atan2(a[1] - b[1], L));
  }
  // 11. CỔNG CHỢ ĐÊM ở đầu phía hồ
  {
    const q = D.tim.ntmk_nam, i = Math.round(q.length * 0.86), [x, z, y] = q[i], r = q[i + 2], yaw = Math.atan2(r[0] - x, r[1] - z), c = Math.cos(yaw), s = -Math.sin(yaw), w = 7.6;
    for (const k of [-1, 1]) { B.box(0.9, 5.2, 0.9, 0xb9463a, x + c * w * k, y + 2.6, z + s * w * k, yaw); B.box(1.2, 0.35, 1.2, 0xe3c98a, x + c * w * k, y + 5.3, z + s * w * k, yaw); va.hop(x + c * w * k, y + 2.6, z + s * w * k, 0.9, 5.2, 0.9, yaw); }
    for (let j = 0; j < 16; j++) { const a = -1 + j / 8, b = a + 0.125, f = (t) => y + 5.5 + 2.0 * (1 - t * t); B.bar([x + c * w * a, f(a), z + s * w * a], [x + c * w * b, f(b), z + s * w * b], 0.12, 0xc9c4b8); B.bar([x + c * w * a, f(a) - 0.7, z + s * w * a], [x + c * w * b, f(b) - 0.7, z + s * w * b], 0.09, 0xc9c4b8); B.bar([x + c * w * a, f(a) - 0.7, z + s * w * a], [x + c * w * b, f(b), z + s * w * b], 0.05, 0xc9c4b8); for (const o of [0, 0.5]) { const t = a + 0.125 * o; bong.push([x + c * w * t, f(t) + 0.16, z + s * w * t, j % 3]); } }
    S.dat(S.o('CHỢ ĐÊM ĐÀ LẠT', { bg: '#7c1010', col: '#ffd94a', w: 900, h: 150, vien: '#ffd94a' }), x, y + 6.45, z, yaw, 8.6, 1.35, true); sang(x, y + 5.6, z, 13, [36, 22, 8], { fog: 0.5 });
  }
  // 12. Tượng, bồn hoa, vòng xoay bờ hồ
  const Bt = new Mau(); Bt.sang = chao; tuong_dai(Bt); bon_hoa(Bt); va.tru(0, 0, 14.4, -1, 1.1);
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; sang(Math.cos(a) * 3.9, 0.7, Math.sin(a) * 3.9, 11, [30, 24, 14], { dir: [-Math.cos(a) * 0.45, 0.88, -Math.sin(a) * 0.45], cos: 0.2, fog: 0.5 }); bong.push([Math.cos(a) * 4, 0.55, Math.sin(a) * 4, 0]); }
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + 0.39; denThong(B, bong, sang, Math.cos(a) * 17.6, 0.12, Math.sin(a) * 17.6, 0.75); }
  {
    const [x, z] = D.hoTam, y = hAt(x, z); va.tru(x, z, 7.6, y - 1, y + 1.2); B.cyl(7.5, 7.6, 0.55, 40, 0xb8b2a4, x, y + 0.3, z); B.cyl(6.4, 6.4, 0.1, 40, 0x10222c, x, y + 0.55, z); B.cyl(1.2, 1.8, 1.2, 12, 0xa8a295, x, y + 0.9, z);
    for (let i = 0; i < 42; i++) { const a = i / 42 * 6.283, r = 2.2 + (i % 3) * 1.4; for (let k = 0; k < 6; k++) { const t = k / 6, u = t + 1 / 6, f = (q) => y + 0.6 + (3.4 - r * 0.35) * 4 * q * (1 - q); B.bar([x + Math.cos(a) * (0.5 + (r - 0.5) * t), f(t), z + Math.sin(a) * (0.5 + (r - 0.5) * t)], [x + Math.cos(a) * (0.5 + (r - 0.5) * u), f(u), z + Math.sin(a) * (0.5 + (r - 0.5) * u)], 0.02, 0xaecbe0, 3); } }
    for (let i = 0; i < 6; i++) { const a = i * 1.047; sang(x + Math.cos(a) * 4.5, y + 1, z + Math.sin(a) * 4.5, 10, i % 2 ? [6, 10, 34] : [26, 6, 30], { fog: 0.8 }); }
  }
  // Biển dọc trước nhà phố
  const ten = [['TIỆM VÀNG', '#c99a1a', '#7a0f0f'], ['PHARMACY', '#c41320', '#fff'], ['KHÁCH SẠN', '#0e4fa8', '#fff'], ['LEN ĐÀ LẠT', '#f0e7d2', '#8a1f3a'], ['ATISO', '#17653a', '#fff2b0'], ['CÀ PHÊ', '#3b2415', '#ffd58a'], ['NHÀ NGHỈ', '#5a1f86', '#fff'], ['MỨT DÂU', '#b81f3f', '#fff'], ['PHỞ BÒ', '#d8a21e', '#a11212'], ['KARAOKE', '#1b1030', '#ff5ad0'], ['HOTEL', '#101b33', '#6fc3ff'], ['VÀNG BẠC', '#f2c531', '#a01616']];
  D.nha.forEach((g, i) => { if (i % 2 || h01(i * 3.7) > (i < D.hang ? 0.85 : 0.35)) return; const [t, bg, col] = ten[Math.floor(h01(i * 9.1) * ten.length)], W = g[4], u = h01(i) < 0.5 ? 0.35 : W - 0.35, nx = -g[3], nz = g[2], o = 0.75, y = g[8] + 6.4 + h01(i + 5) * 1.4; if (g[6] < 9) return; S.dat(S.o(t, { bg, col, doc: 1, w: 90, h: 400 }), g[0] + g[2] * u + nx * o, y, g[1] + g[3] * u + nz * o, Math.atan2(g[2], g[3]), 0.85, 3.6, true); });

  const vc = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }); vc.name = 'DL_CongTrinh'; const vt = vc.clone(); vt.name = 'DL_TuongDai'; vt.roughness = 0.9; vt.side = THREE.DoubleSide;
  for (const [b, m, n] of [[B, vc, 'DL_CongTrinh'], [Bt, vt, 'DL_TuongDai']]) { const o = new THREE.Mesh(b.build(), m); o.name = n; o.castShadow = o.receiveShadow = true; parent.add(o); }
  V.build(parent); const bienMat = S.build(parent);
  return { mats: [...Object.values(M), bienMat], den, bong };
}

// Cột đèn cảnh: ba chao đèn hình cây thông vàng
export function denThong(B, bong, sang, x, y, z, k = 1) {
  B.cyl(0.05, 0.09, 3.1 * k, 7, 0x2d5a34, x, y + 1.55 * k, z); B.cyl(0.16, 0.2, 0.3, 8, 0x24482a, x, y + 0.15, z);
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.4, px = x + Math.cos(a) * 0.42 * k, pz = z + Math.sin(a) * 0.42 * k, h = y + (i ? 2.75 : 3.15) * k; B.bar([x, h - 0.15, z], [px, h, pz], 0.025, 0x2d5a34, 4); for (let j = 0; j < 3; j++) (B.sang || B).geo(new THREE.ConeGeometry((0.24 - j * 0.055) * k, 0.2 * k, 7, 1, true), 0xe8c46a, px, h + 0.12 + j * 0.13 * k, pz); bong.push([px, h + 0.04, pz, 0]); }
  sang(x, y + 2.9 * k, z, 9, [17 * k, 11.5 * k, 4.5 * k], { fog: 0.5 });
}
