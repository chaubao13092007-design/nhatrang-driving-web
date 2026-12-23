// CHỢ ĐÊM: sạp quần áo, len mũ, xe đồ ăn, bàn ghế nhựa, dù, bạt, dây bóng đèn, người đi chợ, xe đỗ quanh vòng xoay chợ Đà Lạt.
// Sạp chỉ bày ban đêm (setNight); ban ngày còn dù và hàng nông sản dưới chân chợ. Toạ độ như dalat_hero.js.
import * as THREE from 'three';
import { Mau, h01, denThong } from './dalat_hero.js';
import { PeopleRenderer } from './people_nt.js';
import { buildParkedBikes, makeVehicleGeometry, makeVehicleMesh, setParkedInstance } from './vehicles_ai.js';
import { makeUtilityPoleGeo } from './street_life.js';
import { LAYER_MAIN_ONLY } from './city_nt.js';

const AO = [0x1d2b4a, 0x20242b, 0x8d1f2b, 0xc9b28e, 0x3d5a80, 0xd9d4c8, 0x5b3a29, 0x274d3a, 0xb8442f, 0x6e6a78, 0xc98a2b, 0x7a2f55, 0x2f6f8f, 0xe3b7b0, 0x3a3a3a, 0x4a63a8];
const thep = 0xa9adb0;

function aoTreo(B, hex, x, y, z, s, seed) { // một chiếc áo treo: hình áo hai mặt, vai xuôi, vạt lượn
  const w = 0.24 * s, L = (0.62 + 0.28 * h01(seed)) * s, t = 0.09 * (h01(seed + 1) - 0.5), P = [[-0.05, 0], [0.05, 0], [w, -0.07], [w + 0.13 * s, -0.42 * s], [w + 0.04 * s, -0.45 * s], [w * 0.93, -0.2], [w * 1.02, -L], [-w * 1.02, -L], [-w * 0.93, -0.2], [-w - 0.04 * s, -0.45 * s], [-w - 0.13 * s, -0.42 * s], [-w, -0.07]];
  const V = P.map(([a, b]) => [x + t * a * 2 + 0.03 * Math.sin(a * 13 + seed), y + b, z + a]); for (const [a, b, c] of [[0, 7, 6], [0, 6, 1], [1, 6, 5], [1, 5, 2], [2, 5, 4], [2, 4, 3], [0, 8, 7], [0, 11, 8], [11, 9, 8], [11, 10, 9]]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...V[a], ...V[b], ...V[c]], 3)); B.geo(g, hex); }
}
const tron = (r, d) => { const g = new THREE.IcosahedronGeometry(r, d); g.setAttribute('normal', g.attributes.position.clone()); g.normalizeNormals(); return g; }; // cầu ít cạnh nhưng bóng tròn
const banhang = (B, w, d, h, hex) => { B.box(w, 0.05, d, hex, 0, h, 0); B.box(w - 0.06, h - 0.1, 0.03, hex, 0, h / 2, d / 2 - 0.02); for (const a of [-1, 1]) for (const b of [-1, 1]) B.box(0.04, h, 0.04, thep, a * (w / 2 - 0.05), h / 2, b * (d / 2 - 0.05)); };

// Trục sạp: +z quay ra lối đi, rộng 2,6 m theo x
export function sapAo(v) {
  const B = new Mau(); let n = v * 57 + 3;
  for (const [x, k] of [[-0.95, 0], [0.05, 1], [1.02, 2]]) { // ba thanh treo vuông góc lối đi
    for (const z of [-1.05, 1.05]) B.bar([x, 0, z], [x, 1.86, z], 0.018, thep); B.bar([x, 1.84, -1.1], [x, 1.84, 1.1], 0.018, thep);
    const tone = AO[Math.floor(h01(n + k * 9) * AO.length)]; for (let i = 0; i < 17; i++) { n++; const c = h01(n) < 0.35 ? tone : AO[Math.floor(h01(n * 1.7) * AO.length)]; const G = new Mau(); aoTreo(G, c, 0, 0, 0, 0.86 + 0.2 * h01(n + 2), n); G.list.forEach((g) => { g.rotateY(Math.PI / 2 + (h01(n + 3) - 0.5) * 0.35); g.translate(x, 1.82, -0.98 + i * 0.12); B.list.push(g); }); }
  }
  for (const x of [-1.3, 1.3]) for (const z of [-1.2, 1.2]) B.bar([x, 0, z], [x, 2.35, z], 0.022, thep); for (const z of [-1.2, 1.2]) B.bar([-1.3, 2.33, z], [1.3, 2.33, z], 0.02, thep); for (const x of [-1.3, 1.3]) B.bar([x, 2.33, -1.2], [x, 2.33, 1.2], 0.02, thep);
  for (let i = 0; i < 4; i++) { n++; aoTreo(B, AO[Math.floor(h01(n * 2.3) * AO.length)], 0, 0, 0, 1.1, n); const L = B.list.splice(-10); L.forEach((g) => { g.rotateY(Math.PI / 2); g.translate(-0.95 + i * 0.63, 2.28, 1.22); B.list.push(g); }); } // áo treo mặt ngoài
  return B.build();
}
export function sapLen(v) { // bàn mũ len, khăn, túi: khay dốc nhiều hàng
  const B = new Mau(); banhang(B, 2.5, 1.3, 0.72, [0x7b2030, 0x27406b, 0x3c5a3a][v]); let n = v * 91;
  for (let j = 0; j < 5; j++) for (let i = 0; i < 11; i++) { n++; const g = new THREE.SphereGeometry(0.105, 6, 3, 0, 6.29, 0, 1.6); g.scale(1, 1.15, 1); const c = AO[Math.floor(h01(n * 3.1 + v) * AO.length)]; B.geo(g, c, -1.12 + i * 0.224, 0.78 + j * 0.1, 0.5 - j * 0.24); if (h01(n) < 0.6) B.geo(new THREE.IcosahedronGeometry(0.035, 0), h01(n + 1) < 0.5 ? 0xf0ede6 : c, -1.12 + i * 0.224, 0.92 + j * 0.1, 0.5 - j * 0.24); }
  B.box(2.4, 0.36, 0.04, 0x6b5a48, 0, 0.95, -0.62); for (const x of [-1.2, 1.2]) B.bar([x, 0, -0.65], [x, 2.3, -0.65], 0.02, thep); B.bar([-1.2, 2.28, -0.65], [1.2, 2.28, -0.65], 0.02, thep);
  for (let i = 0; i < 6; i++) { n++; const k = B.list.length; if (i % 3 === 1) for (let j = 0; j < 4; j++) B.box(0.13, 0.62 + 0.2 * h01(n + j), 0.03, AO[Math.floor(h01(n * 5.3 + j) * AO.length)], -1.08 + i * 0.43 + (j - 1.5) * 0.09, 1.86 - 0.1 * h01(n + j), -0.6 + j * 0.015); else { aoTreo(B, AO[Math.floor(h01(n * 5.3) * AO.length)], 0, 0, 0, 0.95, n); B.list.splice(k).forEach((g) => { g.rotateY(Math.PI / 2 + 0.2 * (h01(n) - 0.5)); g.translate(-1.08 + i * 0.43, 2.24, -0.62); B.list.push(g); }); } }
  return B.build();
}
export function xeDoAn(v) { // xe đẩy: tủ kính, bếp than, chảo, đồ xếp trên mặt
  const B = new Mau(); B.box(1.7, 0.75, 0.75, [0xb9bec2, 0xb8362c, 0x2e6f9e][v], 0, 0.62, 0); B.box(1.78, 0.04, 0.83, 0xd7dadc, 0, 1.01, 0); for (const x of [-0.55, 0.55]) for (const z of [-0.38, 0.38]) B.geo(new THREE.TorusGeometry(0.2, 0.035, 5, 12), 0x1a1a1a, x, 0.23, z);
  for (const x of [-0.8, 0.02]) for (const z of [-0.36, 0.36]) B.box(0.025, 0.62, 0.025, 0xc5c9cc, x, 1.33, z); B.box(0.86, 0.03, 0.76, 0xc5c9cc, -0.39, 1.65, 0); B.box(0.82, 0.015, 0.7, 0xc5c9cc, -0.39, 1.33, 0);
  let n = v * 37; const mon = [[0xd98b35, 0xb5562a, 0xe2b04c], [0xc4442c, 0xe07a3a, 0x7a2d1c], [0xe9e2cf, 0xd8c08a, 0x8b5a2b]][v]; for (const y of [1.06, 1.37]) for (let i = 0; i < 7; i++) for (let j = 0; j < 5; j++) { n++; const g = v === 0 ? new THREE.SphereGeometry(0.05, 6, 4) : v === 1 ? new THREE.CapsuleGeometry(0.02, 0.09, 1, 5) : new THREE.CylinderGeometry(0.05, 0.05, 0.03, 7); if (v === 1) g.rotateZ(1.57); B.geo(g, mon[n % 3], -0.74 + i * 0.115, y, -0.26 + j * 0.13, h01(n) * 3); }
  B.cyl(0.26, 0.2, 0.09, 12, 0x24262a, 0.48, 1.08, 0); B.cyl(0.24, 0.24, 0.02, 12, 0xff6a1e, 0.48, 1.1, 0); for (let i = 0; i < 6; i++) B.box(0.05, 0.03, 0.3, mon[i % 3], 0.32 + i * 0.065, 1.14, 0, 0.1);
  B.cyl(0.11, 0.11, 0.26, 9, 0xd9d9d4, 0.8, 1.16, 0.2); B.cyl(0.05, 0.06, 0.2, 7, 0xc22f1f, 0.76, 1.12, -0.24); B.cyl(0.05, 0.06, 0.2, 7, 0xd8921e, 0.62, 1.12, -0.3);
  return B.build();
}
export function sapNong(v) { // sạp nông sản: khay dốc đầy dâu, hồng, bơ, khoai lang, atiso, mứt
  const B = new Mau(); banhang(B, 2.4, 1.2, 0.6, [0x2f6d3a, 0x9a5a22, 0x2b5b8c][v]); let n = v * 53; const loai = [[0xc11f2c, 0.035], [0xe0782a, 0.062], [0x3f6b28, 0.07], [0x8a2f4a, 0.06], [0x5d8a3a, 0.075], [0xd8b13a, 0.05]];
  for (let c = 0; c < 4; c++) { const [hex, r] = loai[(c + v * 2) % 6], X = -0.9 + c * 0.6; B.box(0.56, 0.1, 1.06, 0xcab58d, X, 0.72, 0, 0, 0.22); const m = Math.floor(0.46 / (r * 2)); for (let i = 0; i <= m; i++) for (let j = 0; j < Math.floor(0.94 / (r * 2)); j++) { n++; const z = -0.46 + j * r * 2, g = tron(r * (0.9 + 0.25 * h01(n)), r > 0.05 ? 1 : 0), k = new THREE.Color(hex).multiplyScalar(0.75 + 0.5 * h01(n + 4)); B.geo(g, k.getHex(), X - 0.23 + i * r * 2, 0.79 - z * 0.22 + 0.02 * h01(n), z); } }
  for (let i = 0; i < 9; i++) { n++; B.box(0.2, 0.26, 0.12, [0xb5202a, 0xe6c15a, 0x7a3a1c, 0xd8d2c4][n % 4], -1.05 + i * 0.26, 0.96, -0.52); }
  return B.build();
}
// bản nhẹ khi nhìn xa (> 45 m): khối màu cùng dáng, vài chục tới ~200 tam giác
export function sapXa(k, v) {
  const B = new Mau(); let n = v * 57 + 3; const mau = () => AO[Math.floor(h01(++n * 1.7) * AO.length)];
  if (k === 'ao') { for (const x of [-0.95, 0.05, 1.02]) for (let i = 0; i < 5; i++) B.box(0.5, 0.72, 0.36, mau(), x, 1.4, -0.84 + i * 0.42); for (const x of [-1.3, 1.3]) for (const z of [-1.2, 1.2]) B.box(0.05, 2.35, 0.05, thep, x, 1.17, z); }
  else if (k === 'len') { B.box(2.5, 0.72, 1.3, [0x7b2030, 0x27406b, 0x3c5a3a][v], 0, 0.36, 0); for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) B.box(0.38, 0.16, 0.5, mau(), -1.0 + i * 0.4, 0.85 + j * 0.24, 0.3 - j * 0.6); for (let i = 0; i < 6; i++) B.box(0.36, 0.7, 0.05, mau(), -1.05 + i * 0.42, 1.8, -0.62); }
  else if (k === 'xe') { B.box(1.7, 0.8, 0.75, [0xb9bec2, 0xb8362c, 0x2e6f9e][v], 0, 0.62, 0); B.box(0.8, 0.08, 0.6, [0xd98b35, 0xc4442c, 0xe9e2cf][v], -0.39, 1.08, 0); B.box(0.8, 0.08, 0.6, [0xb5562a, 0xe07a3a, 0xd8c08a][v], -0.39, 1.4, 0); B.box(0.86, 0.03, 0.76, 0xc5c9cc, -0.39, 1.65, 0); B.box(0.5, 0.1, 0.5, 0x24262a, 0.48, 1.08, 0); }
  else { B.box(2.4, 0.6, 1.2, [0x2f6d3a, 0x9a5a22, 0x2b5b8c][v], 0, 0.3, 0); const c = [0xc11f2c, 0xe0782a, 0x3f6b28, 0x8a2f4a, 0x5d8a3a, 0xd8b13a]; for (let i = 0; i < 4; i++) B.box(0.5, 0.12, 1.0, c[(i + v * 2) % 6], -0.9 + i * 0.6, 0.77, 0, 0, 0.22); }
  return B.build();
}
export function bobanGhe() { const B = new Mau(); B.box(0.62, 0.035, 0.62, 0xffffff, 0, 0.5, 0); for (const a of [-1, 1]) for (const b of [-1, 1]) B.box(0.05, 0.48, 0.05, 0xffffff, a * 0.26, 0.24, b * 0.26); for (let i = 0; i < 5; i++) { const a = i * 1.2566 + 0.3, x = Math.cos(a) * 0.68, z = Math.sin(a) * 0.68; B.box(0.27, 0.03, 0.27, 0xffffff, x, 0.3, z, a); B.cyl(0.13, 0.19, 0.29, 4, 0xe2e2e2, x, 0.145, z, a + 0.78); } return B.build(); }
export function duChe(r = 1.35) { const B = new Mau(); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, b = (i + 1) / 8 * 6.283, p = (t, R, y) => [Math.cos(t) * R, y, Math.sin(t) * R], hex = i % 2 ? 0xffffff : 0xd0d0d0; B.quad([p(b, r, 2.12), p(a, r, 2.12), p(a, 0.02, 2.62), p(b, 0.02, 2.62)], hex); B.quad([p(b, r, 1.95), p(a, r, 1.95), p(a, r, 2.12), p(b, r, 2.12)], hex); } B.cyl(0.02, 0.02, 2.6, 5, 0x9a9a9a, 0, 1.3, 0); return B.build(); }
export function bat() { // bạt che võng nhẹ 2,9 × 2,9 m
  const B = new Mau(), n = 7, f = (i, j) => { const u = i / n, v = j / n; return [(u - 0.5) * 2.9, 2.72 - v * 0.42 - 0.2 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI) + 0.03 * Math.sin(u * 9 + v * 5), (v - 0.5) * 2.9]; };
  const pg = new THREE.PlaneGeometry(1, 1, n, n), pp = pg.attributes.position; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pp.setXYZ(j * (n + 1) + i, ...f(i, j)); pg.computeVertexNormals(); B.geo(pg, 0xffffff); for (const x of [-1.4, 1.4]) for (const [z, h] of [[-1.4, 2.7], [1.4, 2.3]]) B.bar([x, 0, z], [x, h, z], 0.022, thep); return B.build();
}
function bongBay() { const B = new Mau(); B.cyl(0.015, 0.015, 1.9, 4, 0x888888, 0, 0.95, 0); for (let i = 0; i < 26; i++) { const g = new THREE.SphereGeometry(0.15, 8, 6), a = i * 2.4, r = 0.42 * Math.sqrt(h01(i)); g.scale(1, 1.15, 1); B.geo(g, [0xe0353f, 0xf0c02f, 0x3d8fe0, 0xef7fb5, 0x4fbf5a, 0xf5f2ea][i % 6], Math.cos(a) * r, 1.7 + 1.0 * h01(i + 9), Math.sin(a) * r); } return B.build(); }

export function dungCho({ D, parent, hAt, va, hero, den, bong }) {
  const G = new THREE.Group(); G.name = 'DL_ChoDem'; parent.add(G); const N = new THREE.Group(); N.name = 'DL_ChoNgay'; parent.add(N);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide }); mat.name = 'DL_Sap'; const matBat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, emissive: 0x223040, emissiveIntensity: 0 }); matBat.name = 'DL_Bat';
  const at = (name, s, off) => { const q = D.tim[name], i = Math.max(0, Math.min(q.length - 2, Math.floor(s / 2))), a = q[i], b = q[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = (s - i * 2) / 2, tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L; return { x: a[0] + (b[0] - a[0]) * t - tz * off, z: a[1] + (b[1] - a[1]) * t + tx * off, tx, tz }; };
  const dai = (name) => (D.tim[name].length - 1) * 2, gan = (x, z, bo) => { let m = 99; for (const [n, q] of Object.entries(D.tim)) { if (n === bo) continue; const hw = D.hw[n][0]; for (let i = 0; i < q.length; i += 1) { const d = Math.hypot(q[i][0] - x, q[i][1] - z) - hw; if (d < m) m = d; } } return m; };
  const L = { ao: [], len: [], xe: [], nong: [], ban: [], du: [], bat: [], bay: [] }, cot = [], nguoi = [], ngay = { nong: [], du: [] };
  const them = (k, o, day) => (day ? ngay : L)[k].push(o);
  const sap = (x, z, yaw, seed, kieu, day = false) => {
    const y = hAt(x, z) + 0.13, o = { x, y, z, yaw, seed }, c = Math.cos(yaw), s = Math.sin(yaw), W = (a, b) => [x + c * a + s * b, z - s * a + c * b];
    them(kieu, o, day); if (!day) cot.push([x, y + 0.9, z, kieu === 'ao' || kieu === 'nong' || kieu === 'len' ? 2.5 : 1.7, 1.8, kieu === 'ao' ? 2.3 : 1.1, yaw]);
    const r = h01(seed + 41); if (kieu === 'xe' || kieu === 'nong') { them('du', { x: W(0, -0.1)[0], y, z: W(0, -0.1)[1], yaw: r * 6, seed: seed + 5 }, day); } else if (r < 0.62 && !day) them('bat', { ...o, seed: seed + 7 }, day);
    if (day) return;
    const hy = kieu === 'xe' ? 1.95 : 2.2; for (const a of kieu === 'xe' ? [0] : [-0.8, 0.8]) { const p = W(a, 0.75); bong.push([p[0], y + hy - 0.1 * h01(seed + a), p[1], 3]); } if (h01(seed + 3) < 0.35) for (let i = 0; i < 9; i++) { const p = W(-1.25 + i * 0.31, 1.25); bong.push([p[0], y + 2.3 - 0.05 * Math.sin(i * 0.4), p[1], 0]); }
    const p = W(0, 0.9); if (seed % 3 === 0) /* một đèn soi ba sạp: mỗi ô lưới đèn chỉ giữ 8 đèn */ den.push({ x: p[0], y: y + 2.1, z: p[1], r: 10.5, c: h01(seed) < 0.35 ? [56, 45, 30] : [47, 51, 54], dir: [0, -1, 0], cos: -0.12, fog: 0.4, cho: 1 });
    const b = W((h01(seed + 8) - 0.5) * 1.4, kieu === 'ao' ? 0.2 : -1.0); nguoi.push({ x: b[0], z: b[1], yaw: yaw + (h01(seed + 9) - 0.5) * 0.8, dung: 1, seed, talk: 1, st: 1 });
    const m = Math.floor(h01(seed + 10) * 3.2); for (let i = 0; i < m; i++) { const q = W((h01(seed + 11 + i) - 0.5) * 2.4, 1.75 + 0.5 * h01(seed + 15 + i)); nguoi.push({ x: q[0], z: q[1], yaw: yaw + Math.PI + (h01(seed + 20 + i) - 0.5) * 1.1, dung: 1, seed: seed * 3 + i, talk: h01(seed + i) < 0.4, st: 0 }); }
  };
  // sạp hai bên các phố chợ
  let sd = 1;
  for (const [n, s0, s1, bo] of [['ntmk_nam', 38, dai('ntmk_nam') * 0.84, 1.75], ['ntmk_tay', 22, dai('ntmk_tay') - 9, 1.45], ['ntmk_dong', 9, dai('ntmk_dong') - 24, 1.45]]) for (const side of [1, -1]) {
    for (let s = s0; s < s1; s += 2.95) { sd++; const o = D.hw[n][0] + bo, p = at(n, s, o * side); if (Math.hypot(p.x, p.z) < 35.5 || gan(p.x, p.z, n) < 2.2 || D.tim[n].some((q) => Math.hypot(q[0] - p.x, q[1] - p.z) < o - 0.35) || h01(sd * 7.7) < 0.07) { s += 1.2; continue; }
      const r = h01(sd * 3.3); sap(p.x, p.z, Math.atan2(p.tz * side, -p.tx * side), sd, n === 'ntmk_nam' ? (r < 0.42 ? 'ao' : r < 0.62 ? 'len' : r < 0.82 ? 'xe' : 'nong') : r < 0.7 ? 'ao' : r < 0.86 ? 'len' : 'nong'); }
  }
  // vành sạp quanh quảng trường
  for (let a = 0; a < 6.283; a += 0.098) { sd++; const R = 31, x = Math.cos(a) * R, z = Math.sin(a) * R; if (gan(x, z) < 2.4) continue; const th = (a > 2.62 && a < 3.32), cho = z < -12 && x < 14 && x > -30; if (th) continue; sap(x, z, Math.atan2(-x, -z), sd, h01(sd * 5.1) < (cho ? 0.6 : 0.35) ? 'nong' : h01(sd * 2.9) < 0.6 ? 'xe' : 'len'); if (cho && sd % 2) sap(Math.cos(a) * 34.5, Math.sin(a) * 34.5, Math.atan2(-x, -z), sd + 900, 'nong', true); }
  // bàn ghế nhựa đỏ, xanh: bãi trước cầu thang và rải quanh vành
  for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) { const a = 2.60 + i * 0.105, r = 25.4 + j * 1.95; if (r < 25 || h01(i * 5 + j * 11) < 0.12) continue; const x = Math.cos(a) * r + 0.4 * (h01(i + j * 7) - 0.5), z = Math.sin(a) * r; L.ban.push({ x, y: hAt(x, z) + 0.01, z, yaw: h01(i * 3 + j) * 3, seed: i < 4 ? 1 : 2 }); if (h01(i * 9 + j) < 0.62) for (let k = 0; k < 2; k++) { const b = h01(i + j * 3 + k * 5) * 6.28; nguoi.push({ x: x + Math.cos(b) * 0.85, z: z + Math.sin(b) * 0.85, yaw: Math.atan2(-Math.cos(b), -Math.sin(b)), dung: 1, seed: i * 31 + j * 7 + k, talk: 1, st: 0 }); } }
  for (const [x, z, k] of [[-27.5, 6.5, 0], [-28.5, 13, 1], [-26, 18, 2], [-30.5, 2.5, 1]]) { sd++; L.xe.push({ x, y: hAt(x, z), z, yaw: Math.PI / 2, seed: k * 0.34 + 0.1, v: k }); L.du.push({ x: x + 0.1, y: hAt(x, z), z, yaw: 0, seed: sd }); bong.push([x + 0.3, hAt(x, z) + 1.95, z, 3]); den.push({ x: x + 0.4, y: 2.1, z, r: 8, c: [24, 23, 20], fog: 0.4, cho: 1 }); cot.push([x, 0.9, z, 1.7, 1.8, 0.9, Math.PI / 2]); }
  for (let i = 0; i < 7; i++) { const a = [2.4, 1.1, 0.3, 5.9, 3.45, 1.9, 4.75][i], r = i % 2 ? 27.5 : 17.4; L.bay.push({ x: Math.cos(a) * r, y: hAt(Math.cos(a) * r, Math.sin(a) * r) + (r < 18 ? 0.15 : 0), z: Math.sin(a) * r, yaw: a, seed: i }); nguoi.push({ x: Math.cos(a) * r + 0.35, z: Math.sin(a) * r + 0.2, yaw: -a, dung: 1, seed: i + 700, st: 1 }); }
  // gánh hàng + người ngồi đứng trên cầu thang
  const T = D._thang; if (T) { const P = (s, o) => { const y = (T.seq.filter((q) => q[0] <= s).pop() || [0, 0.0])[1]; return [T.A.x + T.d.x * s + T.n[0] * o, y, T.A.y + T.d.y * s + T.n[1] * o]; };
    for (let i = 0; i < 66; i++) { const s = 1 + 40 * h01(i * 3.3), o = (h01(i * 5.9) - 0.5) * 14.6, [x, y, z] = P(s, o); nguoi.push({ x, y, z, yaw: Math.atan2(-T.d.x, -T.d.y) + (h01(i) < 0.75 ? 0 : Math.PI) + (h01(i + 3) - 0.5) * 1.3, dung: 1, seed: i + 300, talk: h01(i * 2) < 0.5, st: i % 9 === 0 ? 1 : 0 }); }
    for (const [s, o, v] of [[13.2, 6, 0], [13.4, -6, 1], [24.6, 6.2, 2], [24.8, -6.1, 0], [35.6, 5.8, 1], [3, 6.8, 2], [3, -6.8, 1]]) { const [x, y, z] = P(s, o); L.xe.push({ x, y, z, yaw: Math.atan2(-T.d.x, -T.d.y), v, seed: v * 0.34 + 0.1 }); L.du.push({ x, y, z, yaw: 0, seed: s }); bong.push([x, y + 1.95, z, 3]); den.push({ x, y: y + 2.1, z, r: 8, c: [22, 20, 16], fog: 0.4, cho: 1 }); } }
  // người trên viền bồn hoa
  for (let i = 0; i < 34; i++) { const a = i / 34 * 6.283 + h01(i) * 0.1, r = 15.6 + 2.2 * h01(i * 3); nguoi.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, yaw: h01(i * 7) * 6.28, dung: 1, seed: i + 500, talk: h01(i) < 0.6, st: 0, ngay: 1 }); }
  // người đi bộ: chạy theo tuyến, qua lại
  const di = (n, s0, s1, o0, o1, dk, st = 0) => { for (let s = s0; s < s1; s += dk) { sd++; nguoi.push({ tuyen: n, s0, s1, s, off: o0 + (o1 - o0) * h01(sd * 1.9), v: (0.65 + 0.5 * h01(sd * 2.7)) * (h01(sd) < 0.5 ? 1 : -1), seed: sd, st: h01(sd * 4) < 0.25 ? 1 : h01(sd * 5) < 0.2 ? 2 : st, ngay: h01(sd * 8) < 0.35 }); if (h01(sd * 6) < 0.45) { const q = { ...nguoi[nguoi.length - 1], off: nguoi[nguoi.length - 1].off + 0.55, seed: sd + 5000 }; nguoi.push(q); } } };
  for (const k of [1, -1]) { di('ntmk_nam', 36, dai('ntmk_nam') * 0.86, 2.75 * k, 4.0 * k, 1.5); di('ntmk_tay', 20, dai('ntmk_tay') - 6, 2.7 * k, 3.7 * k, 2.1); di('ntmk_dong', 6, dai('ntmk_dong') - 22, 2.7 * k, 3.7 * k, 2.3); di('ledaihanh', 60, 330, 6.2 * k, 7.4 * k, 11); di('honggam', 20, 330, 5.2 * k, 6.4 * k, 16); di('phanboichau', 10, 300, 5.5 * k, 6.8 * k, 14); di('khb_tay', 10, 150, 5 * k, 6.2 * k, 12); }
  for (let i = 0; i < 110; i++) { sd++; nguoi.push({ vong: 1, R: 26.4 + 2.9 * h01(sd * 1.3), a: i / 110 * 6.283, v: (0.6 + 0.5 * h01(sd * 2.1)) * (i % 2 ? 1 : -1), seed: sd, st: h01(sd) < 0.2 ? 1 : 0, ngay: i % 4 === 0 }); }

  // ---- dựng lưới
  const O = new THREE.Object3D(), C = new THREE.Color(), TAU = { du: [0xb9202a, 0x1f5fae, 0x1c7a4a, 0xe0a020, 0xd8d8d2, 0xc84a1a], bat: [0x1f4fa8, 0x2a62b8, 0x1f6b52, 0x35699e, 0x9a9f9a, 0xa8301f], ban: [0, 0xb81f1f, 0x1f46b0] };
  const luoi = (g, list, m, name, to, tau, bong_ = false) => { if (!list.length) return; const o = new THREE.InstancedMesh(g, m, list.length); o.name = name; o.castShadow = bong_; o.receiveShadow = true; list.forEach((p, i) => { O.position.set(p.x, p.y, p.z); O.rotation.set(0, p.yaw, 0); O.updateMatrix(); o.setMatrixAt(i, O.matrix); if (tau) { C.setHex(tau.length === 3 ? tau[p.seed] : tau[Math.floor(h01(p.seed * 1.37) * tau.length)]); o.setColorAt(i, C); } }); o.computeBoundingSphere(); to.add(o); };
  // sạp: gần vẽ đủ chi tiết, xa vẽ bản nhẹ; chia lại khi camera đi quá 6 m
  const lod = [], sapLod = (g, gx, list, name, bongDo) => { if (!list.length) return; const mk = (geo, n) => { const o = new THREE.InstancedMesh(geo, mat, list.length); o.name = name + n; o.receiveShadow = true; o.castShadow = bongDo && !n; o.frustumCulled = false; o.count = 0; G.add(o); return o; }; const m = list.map((p) => { O.position.set(p.x, p.y, p.z); O.rotation.set(0, p.yaw, 0); O.updateMatrix(); return O.matrix.clone(); }); lod.push({ list, m, near: mk(g, ''), far: mk(gx, '_xa') }); };
  const chiaLod = (cam) => { for (const L of lod) { let a = 0, b = 0; L.list.forEach((p, i) => { const d = (p.x - cam.x) ** 2 + (p.z - cam.z) ** 2; if (d < 45 * 45) L.near.setMatrixAt(a++, L.m[i]); else if (d < 260 * 260) L.far.setMatrixAt(b++, L.m[i]); }); L.near.count = a; L.far.count = b; L.near.visible = a > 0; L.far.visible = b > 0; L.near.instanceMatrix.needsUpdate = L.far.instanceMatrix.needsUpdate = true; } };
  const chia = (list, n) => { const r = Array.from({ length: n }, () => []); list.forEach((p) => r[p.v ?? Math.floor(h01(p.seed * 2.77) * n)].push(p)); return r; };
  chia(L.ao, 4).forEach((l, v) => sapLod(sapAo(v), sapXa('ao', v), l, 'DL_SapAo', true)); chia(L.len, 3).forEach((l, v) => sapLod(sapLen(v), sapXa('len', v), l, 'DL_SapLen', false)); chia(L.xe, 3).forEach((l, v) => sapLod(xeDoAn(v), sapXa('xe', v), l, 'DL_XeDoAn', true)); const gN = [0, 1, 2].map(sapNong); chia(L.nong, 3).forEach((l, v) => sapLod(gN[v], sapXa('nong', v), l, 'DL_SapNong', false)); chia(ngay.nong, 3).forEach((l, v) => luoi(gN[v], l, mat, 'DL_SapNongNgay', N, null, false));
  luoi(bobanGhe(), L.ban, mat, 'DL_BanGhe', G, TAU.ban); const gd = duChe(); luoi(gd, L.du, matBat, 'DL_Du', G, TAU.du, true); luoi(gd, ngay.du, matBat, 'DL_DuNgay', N, TAU.du); luoi(bat(), L.bat, matBat, 'DL_BatChe', G, TAU.bat, true); luoi(bongBay(), L.bay, mat, 'DL_BongBay', G);
  // bóng đèn: màu > 1 để toả quầng
  const mb = new THREE.MeshBasicMaterial({ toneMapped: false }), ob = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.055, 0), mb, bong.length); mb.name = 'DL_BongDen'; ob.name = 'DL_BongDen';
  const MB = [[7, 4.2, 1.7], [1.6, 2.6, 9], [6.5, 1.6, 7], [9, 9.6, 10]]; bong.forEach((b, i) => { const k = b[3] === 3 ? 1.35 : 0.75; O.position.set(b[0], b[1], b[2]); O.rotation.set(0, 0, 0); O.scale.setScalar(k); O.updateMatrix(); ob.setMatrixAt(i, O.matrix); ob.setColorAt(i, C.setRGB(...MB[b[3]])); }); O.scale.setScalar(1); ob.computeBoundingSphere(); ob.layers.set(LAYER_MAIN_ONLY); G.add(ob);

  // cột điện + dây chằng chịt trên các phố chợ
  { const P = [], B = new Mau(); for (const [n, k, s0, s1] of [['ntmk_tay', 1, 30, dai('ntmk_tay') - 6], ['ntmk_dong', -1, 6, dai('ntmk_dong') - 26], ['ntmk_nam', 1, 40, dai('ntmk_nam') - 30], ['phanboichau', -1, 12, dai('phanboichau') - 8], ['honggam', 1, 12, dai('honggam') - 12], ['ledaihanh', -1, 20, dai('ledaihanh') - 40], ['chithanh', 1, 14, dai('chithanh') - 10], ['khb_tay', 1, 12, dai('khb_tay') - 20]]) {
      let q = null; for (let s = s0; s < s1; s += 27) { const o = (D.hw[n][0] + D.hw[n][1] - 0.35) * k, p = at(n, s, o), y = hAt(p.x, p.z) + 0.1; if (gan(p.x, p.z, n) < 0.6 || Math.hypot(p.x, p.z) < 37) { q = null; continue; } P.push({ x: p.x, y, z: p.z, yaw: Math.atan2(p.tx, p.tz), seed: 1 }); va.hop(p.x, y + 2, p.z, 0.3, 4, 0.3, 0);
        if (q) for (let w = 0; w < 9; w++) { const lat = w < 3 ? (w - 1) * 0.72 : 0.12 + 0.05 * (w % 3), h = w < 3 ? 8.3 : 7.5 - w * 0.2, sag = 0.5 + 0.7 * h01(w * 7 + s), r = w < 3 ? 0.009 : [0.03, 0.018, 0.012][w % 3], A = [q.x - q.tz * lat, q.y + h, q.z + q.tx * lat], E = [p.x - p.tz * lat, y + h, p.z + p.tx * lat]; let u = A; for (let i = 1; i <= 7; i++) { const t = i / 7, v = [A[0] + (E[0] - A[0]) * t, A[1] + (E[1] - A[1]) * t - 4 * sag * t * (1 - t), A[2] + (E[2] - A[2]) * t]; B.bar(u, v, r, 0x141618, 3); u = v; } }
        for (let w = 0; w < 4; w++) { const e = [p.x + p.tz * k * 0 - p.tz * 3.2 * k + p.tx * (h01(s + w) - 0.5) * 16, y + 4.8 + 1.5 * h01(s + w + 3), p.z + p.tx * 3.2 * k + p.tz * (h01(s + w) - 0.5) * 16]; B.bar([p.x, y + 7.2, p.z], e, 0.01, 0x141618, 3); }
        if (n.startsWith('ntmk')) for (let w = 0; w < 2; w++) { const c = at(n, s + 4 + 9 * w, -o); B.bar([p.x, y + 7, p.z], [c.x, y + 6.2, c.z], 0.012, 0x141618, 3); } // dây băng ngang phố
        q = { ...p, y }; } }
    luoi(makeUtilityPoleGeo(), P, new THREE.MeshStandardMaterial({ color: 0x8f9499, roughness: 0.9 }), 'DL_CotDien', parent); const m = new THREE.Mesh(B.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })); m.name = 'DL_DayDien'; m.layers.set(LAYER_MAIN_ONLY); m.userData.ignoreGTAO = true; parent.add(m); }
  // cột đèn thông vàng quanh quảng trường
  { const B = new Mau(); B.sang = D._chao; const b2 = [], sg = (x, y, z, r, c, o) => den.push({ x, y, z, r, c, ...o }); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + 0.2, x = Math.cos(a) * 36, z = Math.sin(a) * 36; if (gan(x, z) < 1) continue; denThong(B, b2, sg, x, hAt(x, z) + 0.1, z); } if (!B.empty) { const m = new THREE.Mesh(B.build(), mat); m.name = 'DL_DenThong'; m.castShadow = true; parent.add(m); }
    const mc = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), o = new THREE.Mesh(D._chao.build(), mc); mc.name = o.name = 'DL_ChaoDen'; parent.add(o); D._mChao = mc; }

  // xe máy, ô tô đỗ
  const bk = []; const hang = (n, k, s0, s1, off, p) => { for (let s = s0; s < s1; s += 0.8) { sd++; if (h01(sd * 1.1) > p) continue; const q = at(n, s, off * k); if (gan(q.x, q.z, n) < 1 || Math.hypot(q.x, q.z) < 38) continue; bk.push({ x: q.x, y: hAt(q.x, q.z) + 0.15, z: q.z, yaw: Math.atan2(q.tz * k, -q.tx * k) + 0.25, seed: sd }); } };
  hang('ledaihanh', 1, 60, 300, 6.4, 0.24); hang('phanboichau', 1, 10, 290, 5.8, 0.26); hang('phanboichau', -1, 10, 290, 5.8, 0.18); hang('honggam', -1, 20, 330, 5.4, 0.16); hang('khb_tay', 1, 8, 150, 5.2, 0.3); hang('chithanh', 1, 20, 300, 4.6, 0.14); hang('tranquoctoan', -1, 20, 200, 7.4, 0.12); hang('ntmk_nam', -1, dai('ntmk_nam') * 0.87, dai('ntmk_nam') - 12, 5.6, 0.9); hang('ntmk_nam', 1, dai('ntmk_nam') * 0.87, dai('ntmk_nam') - 12, 5.6, 0.9);
  const bai = (z) => -76.6 - (z + 98) * 0.186; for (let i = 0; i < 44; i++) { const z = -28 - Math.floor(i / 2) * 0.78, x = bai(z) + (i % 2 ? 1.3 : -1.2); bk.push({ x, y: hAt(x, z) + 0.15, z, yaw: 1.4, seed: i + 60 }); } // bãi giữ xe Khu Hòa Bình
  const bikes = buildParkedBikes({ parent, placements: bk, palette: [0xb3261e, 0xe8ecef, 0x1c232d, 0x1d3f9e, 0x59636f, 0x0f5f57, 0x202020, 0x7f1a1a], layer: LAYER_MAIN_ONLY });
  const oto = []; const dat = (type, x, z, yaw) => { oto.push({ type, x, z, yaw, y: hAt(x, z) + (type === 'x' ? 0.15 : 0) }); }; const ds = ['sedan', 'suv', 'van', 'hatch', 'suv', 'sedan'];
  for (let i = 0; i < 12; i++) { const z = -92 + i * 3.3; if (z > -50) break; const x = bai(z); oto.push({ type: ds[i % 6], x, z, yaw: 1.38, y: hAt(x, z) + 0.15 }); }
  for (const [n, k, s, o, i] of [['ledaihanh', -1, 96, 3.9, 0], ['ledaihanh', -1, 104, 3.9, 1], ['ledaihanh', -1, 150, 3.9, 2], ['tranquoctoan', 1, 60, 4.8, 3], ['tranquoctoan', 1, 68, 4.8, 4], ['tranquoctoan', 1, 118, 4.8, 5], ['honggam', 1, 180, 3.2, 1], ['honggam', 1, 188, 3.2, 0], ['phanboichau', 1, 150, 3.5, 2], ['phanboichau', 1, 158, 3.5, 3]]) { const q = at(n, s, (D.hw[n][0] - 0.2) * k); oto.push({ type: ds[i], x: q.x, y: hAt(q.x, q.z) + 0.06, z: q.z, yaw: Math.atan2(q.tx * k, q.tz * k) + (k > 0 ? 0 : 0) }); }
  const mauXe = [0xe9ecee, 0x1c1f24, 0x8f979e, 0x7a1c20, 0x24406e, 0xd9d4c8];
  for (const t of new Set(oto.map((q) => q.type))) { const l = oto.filter((q) => q.type === t); for (const near of [true, false]) { const m = makeVehicleMesh(makeVehicleGeometry(t, !near), l.length); l.forEach((p, i) => { O.position.set(p.x, p.y, p.z); O.rotation.set(0, p.yaw, 0); O.updateMatrix(); setParkedInstance(m, i, O.matrix, C.setHex(mauXe[Math.floor(h01(p.x * 3.1 + p.z) * 6)]), Math.abs(p.x + p.z * 3), near); }); m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); m.boundingSphere.radius += 4; m.castShadow = near; m.name = 'DL_OtoDo'; m.layers.set(LAYER_MAIN_ONLY); parent.add(m); } l.forEach((p) => va.hop(p.x, p.y + 0.7, p.z, 1.75, 1.4, 4.3, p.yaw)); }

  // va chạm của sạp: chỉ bật ban đêm
  const vaSap = cot.map(([x, y, z, w, h, d, yaw]) => va.hop(x, y, z, w, h, d, yaw));

  // ---- người
  const people = new PeopleRenderer({ parent, layer: LAYER_MAIN_ONLY, max: 300 });
  for (const p of nguoi) { p.style = p.st; p.look = PeopleRenderer.look(p.st, p.seed | 0); if (h01(p.seed * 1.9) < 0.86) { p.look.longSleeve = true; p.look.bareLegs = false; } p.scale = p.look.height / 1.65; p.phase = h01(p.seed); p.speed = 0; p.dx = p.dz = 0; p.y ??= p.dung ? hAt(p.x, p.z) + (Math.hypot(p.x, p.z) < 18.6 ? 0.15 : 0) : 0; p.talk = !!p.talk; if (p.dung && p.y !== undefined) { const r = Math.hypot(p.x, p.z); if (r > 38 && gan(p.x, p.z) > 0.05) p.y += 0.13; p.x0 = p.x; p.z0 = p.z; p.yaw0 = p.yaw; } }
  let night = false, max = 130, chon = [], tick = 9, lx = 1e9, lz = 1e9; const cx = { x: 0, z: 0 };
  return {
    people, bikes, group: G, soNguoi: nguoi.length, soSap: cot.length,
    setMax(n) { max = n; tick = 9; },
    setNight(on) { night = on; G.visible = on; N.visible = !on; matBat.emissiveIntensity = on ? 0.35 : 0; D._mChao.color.setRGB(...(on ? [2.6, 2.1, 1.5] : [0.8, 0.8, 0.8])); vaSap.forEach((c) => c.setEnabled(on)); tick = 9; },
    // cam, xe: toạ độ trong khu
    update(dt, time, cam, xe, vXe, mua) {
      tick += dt; const n = Math.round(max * (night ? 1 : 0.4) * (mua > 0.3 ? 0.55 : 1));
      if (tick > 0.4 || Math.hypot(cam.x - cx.x, cam.z - cx.z) > 8) { tick = 0; cx.x = cam.x; cx.z = cam.z; const l = []; for (const p of nguoi) { if (!night && !p.ngay) continue; vitri(p, 0); const d = (p.x - cam.x) ** 2 + (p.z - cam.z) ** 2; if (d < 190 * 190) l.push([d, p]); } l.sort((a, b) => a[0] - b[0]); chon = l.slice(0, n).map((q) => q[1]); if (night && Math.hypot(cam.x - lx, cam.z - lz) > 6) { lx = cam.x; lz = cam.z; chiaLod(cam); } }
      for (const p of nguoi) if (!p.dung) { if (p.vong) p.a += p.v * dt / p.R; else { p.s += p.v * dt; if (p.s > p.s1 || p.s < p.s0) { p.v = -p.v; p.s = Math.max(p.s0, Math.min(p.s1, p.s)); } } }
      people.begin(cam); const f = Math.min(1, dt * 5);
      for (const p of chon) { vitri(p, dt); // tránh xe người chơi
        const ax = p.x - xe.x, az = p.z - xe.z, d = Math.hypot(ax, az) || 1, R = 2.5 + Math.min(2.2, vXe * 0.35); let wx = 0, wz = 0; if (d < R) { const k = R - d; wx = ax / d * k; wz = az / d * k; }
        p.dx += (wx - p.dx) * f; p.dz += (wz - p.dz) * f; p.x += p.dx; p.z += p.dz; people.add(p); }
      people.end(time); bikes.update(cam);
    },
  };
  function vitri(p, dt) {
    if (p.dung) { p.x = p.x0; p.z = p.z0; p.speed = 0; return; }
    if (p.vong) { p.x = Math.cos(p.a) * p.R; p.z = Math.sin(p.a) * p.R; const k = Math.sign(p.v); p.yaw = Math.atan2(-Math.sin(p.a) * k, Math.cos(p.a) * k); p.y = 0; }
    else { const q = at(p.tuyen, p.s, p.off), k = Math.sign(p.v), hw = D.hw[p.tuyen][0]; p.x = q.x; p.z = q.z; p.yaw = Math.atan2(q.tx * k, q.tz * k); p.y = hAt(q.x, q.z) + (Math.abs(p.off) > hw ? 0.15 : 0); }
    p.speed = Math.abs(p.v); p.phase += p.speed * dt / PeopleRenderer.cycleLength(p.speed, p.scale, p.look);
  }
}
