// TRẦN PHÚ VỀ ĐÊM: năm quán hải sản vỉa hè (mái tôn, bể kính hải sản, bếp than, bàn nhựa có người ngồi ăn), xe đồ ăn đêm trên
// kè biển, đèn cao áp rọi bãi tắm, thuyền neo và thuyền câu mực có đèn ngoài khơi (vệt đèn trên nước do textures.js vẽ).
import * as THREE from 'three';
import { Bien, Vach, anh } from './dalat_hero.js';
import { NGUOI } from './nguoi_that.js';
import { RaiSap, NguoiCho, dungBong, Mau, h01 } from './sap_cho.js';
import { buildParkedBikes } from './vehicles_ai.js';
import { LAYER_MAIN_ONLY } from './city_nt.js';

const Y = 0.15;
// [chỉ số điểm trên tuyến Trần Phú, cách tim tuyến về phía tây, nửa bề ngang, tên quán, biển phụ, màu biển]
const QUAN = [
  [30, 23.4, 12, 'HẢI SẢN BIỂN ĐÊM', 'TÔM HÙM · CUA · GHẸ · ỐC · SÒ · MỰC NƯỚNG', '#ff3b2f', '#0d3c78'],
  [89, 16.8, 12, 'CÀNG GHẸ RANG ME', 'GHẸ XANH · CUA GẠCH · TÔM TÍCH · SÒ HUYẾT', '#ff8a2a', '#3a1408'],
  [154, 14.6, 13, 'ỐC NƯỚNG 79', 'ỐC HƯƠNG · SÒ ĐIỆP MỠ HÀNH · NHUM · HÀU', '#ffd23a', '#8a1512'],
  [339, 16.4, 13, 'LẨU CÁ BỚP – BÒ NƯỚNG NGÓI', 'HẢI SẢN TƯƠI SỐNG BẮT TẠI HỒ', '#35e07a', '#123f2a'],
  [444, 15.8, 12, 'QUÁN GIÓ BIỂN', 'HẢI SẢN CÂN KÝ · CHẾ BIẾN TẠI CHỖ', '#4fd2ff', '#0c2f55'],
];
const XE_HANG = [16, 52, 64, 76, 118, 133, 172, 199, 220, 241, 262, 361, 379];

// người ngồi ghế thấp: mặt hướng +z, chân gập, tay đặt lên bàn; vài kiểu áo quần
function nguoiNgoi(v) {
  const B = new Mau(), da = [0xc98f6b, 0xb87b57, 0xd8a27e][v % 3], ao = [0x2f5f9a, 0xd9d6cc, 0xa8322a, 0x2b2f36, 0x3f7a5a, 0xd08a3a, 0x7a4a86, 0x5f8fb8][v % 8], quan = [0x23272f, 0x3c4a63, 0x5b5244, 0x1d1f24][v % 4], nu = v % 2, k = h01(v * 3.3), nga = 0.14 + 0.22 * k;
  const cap = (r, l, hex, x, y, z, rx = 0, rz = 0, ry = 0) => B.geo(new THREE.CapsuleGeometry(r, l, 3, 8), hex, x, y, z, ry, rx, rz);
  B.geo(new THREE.CapsuleGeometry(0.15, 0.26, 4, 10).scale(1.12, 1, 0.76), ao, 0, 0.60, 0.03, 0, nga); B.geo(new THREE.SphereGeometry(0.17, 9, 7).scale(1.05, 0.7, 1), quan, 0, 0.36, -0.03);
  const y0 = 0.86, z0 = 0.03 + Math.sin(nga) * 0.3; cap(0.045, 0.06, da, 0, y0, z0); B.geo(new THREE.SphereGeometry(0.098, 10, 9).scale(0.9, 1.15, 1), da, 0, y0 + 0.15, z0 + 0.025, 0, 0.1 + 0.2 * k);
  B.geo(new THREE.SphereGeometry(0.108, 10, 7, 0, 6.283, 0, 1.75).scale(0.93, 1.1, 1.05), [0x17120f, 0x2a1b12, 0x0f0f10][v % 3], 0, y0 + 0.165, z0, 0, -0.28); if (nu) B.geo(new THREE.CapsuleGeometry(0.075, 0.18, 3, 8).scale(1, 1, 0.55), 0x17120f, 0, y0 + 0.02, z0 - 0.085);
  for (const s of [-1, 1]) { cap(0.068, 0.3, quan, s * 0.11, 0.38, 0.19, 1.45, 0, s * 0.12); cap(0.048, 0.26, k < 0.4 ? da : quan, s * 0.135, 0.19, 0.38, 0.08); B.box(0.085, 0.06, 0.22, 0x2a2522, s * 0.135, 0.03, 0.43); cap(0.043, 0.2, ao, s * 0.2, 0.67, 0.12, 0.62, s * 0.18); cap(0.034, 0.2, da, s * 0.155, 0.585, 0.29, 1.35, 0, -s * 0.35); }
  return B.build();
}
function monAn(v) { // nồi lẩu, đĩa, ly bia trên bàn cao 0,52 m
  const B = new Mau(), y = 0.525; if (v !== 1) { B.cyl(0.15, 0.13, 0.09, 14, 0xc9ccce, 0, y + 0.06, 0); B.cyl(0.135, 0.135, 0.012, 14, 0xc4531d, 0, y + 0.1, 0); for (let i = 0; i < 6; i++) B.box(0.05, 0.02, 0.03, [0x5d8a3a, 0xe8c49a, 0xd8452e][i % 3], Math.cos(i * 2.1) * 0.075, y + 0.112, Math.sin(i * 2.1) * 0.075, i); } else { B.box(0.3, 0.05, 0.2, 0x4a3a30, 0, y + 0.03, 0); for (let i = 0; i < 6; i++) B.geo(new THREE.CapsuleGeometry(0.014, 0.1, 2, 6), [0xe0662e, 0xc94a22][i % 2], -0.11 + i * 0.045, y + 0.065, 0, 0, 1.5); }
  for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.6 + v, x = Math.cos(a) * 0.22, z = Math.sin(a) * 0.22; B.cyl(0.066, 0.045, 0.018, 12, 0xf2f1ec, x, y + 0.01, z); B.cyl(0.04, 0.03, 0.02, 8, [0xd86a35, 0x8a5a2c, 0x6f9a3f, 0xe6d3a8][(i + v) % 4], x, y + 0.026, z); const u = Math.cos(a + 0.7) * 0.26, w = Math.sin(a + 0.7) * 0.26; if (i % 2 === v % 2) { B.cyl(0.026, 0.022, 0.1, 9, 0xd9a02a, u, y + 0.05, w); B.cyl(0.027, 0.027, 0.02, 9, 0xf7f3e6, u, y + 0.105, w); } else { B.cyl(0.028, 0.028, 0.11, 9, i > 1 ? 0x1c6b3a : 0xb8bcc0, u, y + 0.055, w); } }
  return B.build();
}
const matBe = () => anh((a, e, w, h, r, i, j) => { // bể kính: nước xanh, bọt khí, tôm hùm / cá / ghẹ / ốc
  const ve = (c, k) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, k ? '#1d6f86' : '#58c2cf'); g.addColorStop(1, k ? '#0a3444' : '#1f7c8e'); c.fillStyle = g; c.fillRect(0, 0, w, h); const loai = Math.floor(h01(r * 31) * 4);
    for (let n = 0; n < (loai === 3 ? 60 : 9); n++) { const x = w * (0.08 + 0.84 * h01(n * 3.1 + r * 9)), y = h * (loai === 1 ? 0.18 + 0.66 * h01(n * 5.7 + r) : 0.6 + 0.32 * h01(n * 5.7 + r)), s = w * 0.085; c.save(); c.translate(x, y); c.rotate((h01(n + r) - 0.5) * (loai === 1 ? 0.5 : 2.6)); if (n % 2) c.scale(-1, 1);
      if (loai === 0) { c.fillStyle = ['#7a2f1c', '#94502a', '#39484a'][n % 3]; c.beginPath(); c.ellipse(0, 0, s, s * 0.3, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(-s, 0); c.lineTo(-s * 1.6, -s * 0.35); c.lineTo(-s * 1.6, s * 0.35); c.fill(); c.strokeStyle = '#c9743c'; c.lineWidth = 1.5; for (const q of [-1, 1]) { c.beginPath(); c.moveTo(s * 0.9, 0); c.quadraticCurveTo(s * 1.7, q * s * 0.7, s * 2.4, q * s * 0.5); c.stroke(); } for (let q = -3; q < 3; q++) { c.beginPath(); c.moveTo(q * s * 0.25, 0); c.lineTo(q * s * 0.3, s * 0.6); c.stroke(); } }
      else if (loai === 1) { c.fillStyle = ['#c9d2d4', '#8fa0a6', '#d98a4a'][n % 3]; c.beginPath(); c.ellipse(0, 0, s, s * 0.38, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(-s * 0.8, 0); c.lineTo(-s * 1.5, -s * 0.45); c.lineTo(-s * 1.5, s * 0.45); c.fill(); c.fillStyle = '#10181a'; c.beginPath(); c.arc(s * 0.65, -s * 0.08, 2, 0, 7); c.fill(); }
      else if (loai === 2) { c.fillStyle = ['#3f6a7a', '#7a4a2c', '#4a5f3c'][n % 3]; c.beginPath(); c.ellipse(0, 0, s * 0.8, s * 0.5, 0, 0, 7); c.fill(); c.strokeStyle = c.fillStyle; c.lineWidth = 3; for (const q of [-1, 1]) for (let m = 0; m < 4; m++) { c.beginPath(); c.moveTo(q * s * 0.5, 0); c.lineTo(q * s * (1.1 + m * 0.08), (m - 1.5) * s * 0.4); c.stroke(); } }
      else { c.fillStyle = ['#c9b089', '#8a6b48', '#5a4636', '#d9cbb0'][n % 4]; c.beginPath(); c.arc(0, h * 0.12, s * 0.28, 0, 7); c.fill(); } c.restore(); }
    c.fillStyle = 'rgba(235,250,255,.75)'; for (let n = 0; n < 34; n++) { c.beginPath(); c.arc(w * 0.12 + 7 * h01(n + r), h * h01(n * 1.9), 1 + 1.6 * h01(n * 7), 0, 7); c.fill(); } c.fillStyle = k ? '#9fe6f2' : '#e9fbff'; c.fillRect(0, 0, w, h * 0.05); }; ve(a, 0); ve(e, 1);
  a.strokeStyle = '#c8ccce'; a.lineWidth = 7; a.strokeRect(0, 0, w, h); e.strokeStyle = '#000'; e.lineWidth = 7; e.strokeRect(0, 0, w, h); }, 'BD_BeHaiSan', 192, 128, 0.18);

export function buildBienDem({ RAPIER, world, parent, tuyen, waterMaterials }) {
  const G = new THREE.Group(), D = new THREE.Group(); G.name = 'NT_BienDem'; D.name = 'NT_BienDem_Dem'; parent.add(G); G.add(D);
  const B = new Mau(), V = new Vach(), S = new Bien(), den = [], bong = [], nguoi = [], ngoi = [], ban = [], xe = [], khoi = [], mBe = matBe();
  const vaHop = (x, y, z, w, h, d, yaw) => world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }).setFriction(0.8));
  const sap = new RaiSap(D, 'NT_BienDem_Xe'); let sd = 500;
  const huong = (i) => { const a = tuyen[i - 1], b = tuyen[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L; return { x: tuyen[i][0], z: tuyen[i][1], tx, tz, nx: tz, nz: -tx }; }; // n: sang phía tây (dãy nhà)

  QUAN.forEach(([idx, o0, U, ten, phu, mau, nen], qi) => {
    const q = huong(idx), yaw = Math.atan2(-q.nx, -q.nz), c = Math.cos(yaw), s = Math.sin(yaw), P = (u, v) => [q.x + q.nx * (o0 + v) + c * u, q.z + q.nz * (o0 + v) - s * u]; // u: dọc phố, v: lùi vào trong
    const hop = (w, h, d, hex, u, y, v, r = 0) => { const p = P(u, v); B.box(w, h, d, hex, p[0], y, p[1], yaw + r); };
    // nhà mái tôn: cột thép, mái hai lớp sóng, tường sau, đèn tuýp
    const v0 = 6.6, v1 = 13, ym = 3.9; const ton = [0x9a2f28, 0x8a4a2a, 0x2c5f94, 0x2f7a56, 0x3f6f9a][qi]; const goc = (u, y, v) => { const p = P(u, v); return [p[0], y, p[1]]; };
    for (let k = 0; k < U * 4; k++) { const u0 = -U + k * 0.5, hx = k % 2 ? ton : new THREE.Color(ton).multiplyScalar(0.8).getHex(); B.quad([goc(u0 + 0.5, ym - 0.35, v0 - 1.3), goc(u0, ym - 0.35, v0 - 1.3), goc(u0, ym + 0.75, v1 + 0.2), goc(u0 + 0.5, ym + 0.75, v1 + 0.2)], hx); }
    hop(U * 2, 0.34, 0.08, ton, 0, ym - 0.45, v0 - 1.3); for (let u = -U + 0.2; u <= U; u += (2 * U - 0.4) / 5) { hop(0.11, ym - 0.2, 0.11, 0xb9bec2, u, (ym - 0.2) / 2 + Y, v0 - 0.9); hop(0.09, ym + 0.4, 0.09, 0xb9bec2, u, (ym + 0.4) / 2 + Y, v1 - 0.1); const a = goc(u, ym - 0.4, v0 - 1.2), b = goc(u, ym + 0.65, v1); B.bar(a, b, 0.04, 0x8f9499); const p = P(u, v0 - 0.9); vaHop(p[0], 1.6, p[1], 0.2, 3.2, 0.2, yaw); }
    hop(U * 2, 1.3, 0.12, 0x6fa79c, 0, 0.8, v1); hop(U * 2, 3.3, 0.1, 0xe9e2cc, 0, 2.9, v1 + 0.05); { const p = P(0, v1); vaHop(p[0], 2, p[1], U * 2, 4, 0.3, yaw); } hop(U * 2, 0.06, v1 - v0 + 1, 0xa6978a, 0, Y + 0.02, (v0 + v1) / 2 - 0.4);
    // bếp sau quầy, tủ lạnh nước, bảng món
    hop(5.5, 0.95, 0.8, 0xcfd3d5, -U + 3.4, 0.62, v1 - 1.6); hop(5.6, 0.05, 0.9, 0xe6e8e9, -U + 3.4, 1.12, v1 - 1.6); for (let k = 0; k < 7; k++) B.cyl(0.17, 0.15, 0.2 + 0.12 * h01(k), 12, [0xb9bdc0, 0x8a8f93][k % 2], ...((p) => [p[0], 1.26, p[1]])(P(-U + 1.2 + k * 0.7, v1 - 1.5 + 0.2 * h01(k * 3))));
    S.dat(S.o('THỰC ĐƠN', { bg: '#17324a', col: '#ffe08a', w: 360, h: 200, sub: 'ỐC 80K · GHẸ 350K/KG · MỰC 250K' }), ...((p) => [p[0], 2.75, p[1]])(P(2.5, v1 - 0.09)), yaw, 3.2, 1.7); S.dat(S.o('BIA LẠNH\nNƯỚC NGỌT', { bg: '#0f5a34', col: '#ffffff', w: 220, h: 300 }), ...((p) => [p[0], 1.35, p[1]])(P(U - 1.4, v1 - 0.83)), yaw, 1.2, 1.9); hop(1.3, 2.1, 0.7, 0xd8dcde, U - 1.4, 1.2, v1 - 0.5);
    // biển hiệu trên mái
    { const [x, z] = P(0, v0 - 1.42); S.dat(S.o(ten, { bg: nen, col: mau, w: 1100, h: 150, vien: mau }), x, 4.62, z, yaw, 14.5, 1.7); S.dat(S.o(phu, { bg: '#f4f0e2', col: '#a3180f', w: 1100, h: 70 }), x, 3.44, z, yaw, 14.5, 0.6); hop(14.7, 2.0, 0.06, 0x50565c, 0, 4.6, v0 - 1.34); for (const u of [-6, 0, 6]) hop(0.08, 1.4, 0.08, 0x777d82, u, 4.6, v0 - 1.2); }
    // bể kính hai tầng + khay đá + rổ ốc
    for (let t = 0; t < 2; t++) { const y0 = 0.55 + t * 0.82, a = P(U - 1.2, v0 - 2.1), b = P(U - 8.4, v0 - 2.1), a2 = P(U - 1.2, v0 - 1.5), b2 = P(U - 8.4, v0 - 1.5); V.add(mBe, [b, a, a2, b2], y0, y0 + 0.62, 6, 5); hop(7.4, 0.06, 0.72, 0xb4b9bc, U - 4.8, y0 - 0.04, v0 - 1.8); hop(7.2, 0.02, 0.58, 0x3aa3b4, U - 4.8, y0 + 0.6, v0 - 1.8); }
    for (let k = 0; k < 5; k++) for (const v of [v0 - 2.13, v0 - 1.47]) hop(0.05, 2, 0.05, 0x9aa0a4, U - 1.2 - k * 1.8, 1.12, v); { const p = P(U - 4.8, v0 - 1.8); vaHop(p[0], 1, p[1], 7.4, 2, 0.8, yaw); }
    hop(4.6, 0.7, 0.95, 0xd8dcde, -U + 8.6, 0.5, v0 - 1.9); hop(4.4, 0.07, 0.8, 0xeaf4f8, -U + 8.6, 0.88, v0 - 1.9); for (let k = 0; k < 26; k++) { const p = P(-U + 6.6 + (k % 13) * 0.33, v0 - 2.12 + Math.floor(k / 13) * 0.4); B.geo(new THREE.CapsuleGeometry(0.045, 0.2, 2, 7).scale(0.6, 1, 1), [0xb9c4c8, 0x8597a0, 0xc96a4a, 0xd9c9c0][k % 4], p[0], 0.95, p[1], yaw + 0.3 * h01(k), 1.57); } { const p = P(-U + 8.6, v0 - 1.9); vaHop(p[0], 0.5, p[1], 4.6, 0.9, 0.95, yaw); }
    for (let k = 0; k < 8; k++) { const p = P(-U + 6.4 + k * 0.62, v0 - 2.95 + 0.1 * (k % 2)); B.cyl(0.27, 0.2, 0.2, 12, [0xc0392b, 0x2e6da4, 0x2f8f5b][k % 3], p[0], 0.26, p[1]); for (let m = 0; m < 16; m++) { const a = m * 2.4, r = 0.055 * Math.sqrt(m); B.geo(new THREE.IcosahedronGeometry(0.05, 0), [[0xd8c39a, 0xb8986a], [0x4a4038, 0x6b5a48], [0xe6dcc8, 0xc9b8a0], [0x3b5a58, 0x54706a]][k % 4][m % 2], p[0] + Math.cos(a) * r, 0.39 - r * 0.15, p[1] + Math.sin(a) * r, m); } }
    // lò nướng than
    { const [x, z] = P(-U + 3, v0 - 2.6); B.box(1.7, 0.18, 0.5, 0x3a3d40, x, 0.86, z, yaw); for (const u of [-0.75, 0.75]) hop(0.05, 0.8, 0.4, 0x55595c, -U + 3 + u, 0.5, v0 - 2.6); B.box(1.6, 0.01, 0.42, 0x8a8f92, x, 0.985, z, yaw); for (let k = 0; k < 12; k++) { const p = P(-U + 2.3 + k * 0.125, v0 - 2.6); B.geo(new THREE.CapsuleGeometry(0.03, 0.22, 2, 6), [0xc9622b, 0xe6d2b0, 0xb23f1d][k % 3], p[0], 1.02, p[1], yaw, 1.57); } khoi.push([x, 1.0, z]); for (let k = 0; k < 9; k++) { const p = P(-U + 2.3 + k * 0.17, v0 - 2.6 + 0.12 * (h01(k) - 0.5)); bong.push([p[0], 0.93, p[1], 2]); } vaHop(x, 0.6, z, 1.7, 1.1, 0.6, yaw); den.push({ x, y: 1.3, z, r: 5, c: [16, 6, 1.6], fog: 0 }); const e = P(-U + 3, v0 - 1.8); nguoi.push({ x: e[0], y: Y, z: e[1], yaw, seed: 40 + qi, st: 1, talk: 0 }); }
    // đèn: dây bóng trước hiên, đèn tuýp dưới mái
    for (let k = 0; k <= 26; k++) { const t = k / 26, u = -U + 2 * U * t, p = P(u, 0.7), y = 3.35 - 0.5 * Math.sin((t * 5 % 1) * Math.PI); bong.push([p[0], y, p[1], k % 3 === 1 ? 3 : 0]); if (k < 26) { const u2 = -U + 2 * U * (k + 1) / 26, p2 = P(u2, 0.7), y2 = 3.35 - 0.5 * Math.sin(((k + 1) / 26 * 5 % 1) * Math.PI); B.bar([p[0], y + 0.06, p[1]], [p2[0], y2 + 0.06, p2[1]], 0.008, 0x1a1c1e, 3); } }
    for (let k = 0; k <= 5; k++) hop(0.06, 3.3, 0.06, 0x8f9499, -U + 2 * U * k / 5, 1.75, 0.7);
    for (const u of [-U * 0.62, 0, U * 0.62]) { for (let m = -5; m <= 5; m++) { const p = P(u + m * 0.11, v0 + 2.6); bong.push([p[0], 3.62, p[1], 3]); } hop(1.4, 0.05, 0.1, 0xf4f4f0, u, 3.7, v0 + 2.6); const p = P(u, v0 + 2.2); den.push({ x: p[0], y: 3.3, z: p[1], r: 13, c: [30, 29, 25], fog: 0.4 }); }
    { const p = P(-U * 0.5, 1.6), e = P(U * 0.5, 1.6); for (const w of [p, e]) den.push({ x: w[0], y: 3.1, z: w[1], r: 11, c: [22, 14, 6.5], fog: 0.5 }); }
    // bàn ăn: hai hàng ngoài hiên, hai hàng trong nhà
    for (const [v, a, b] of [[1.2, -U + 1.2, U - 1], [v0 + 0.9, -U + 1.2, U - 1.2], [v0 + 3.1, -U + 1.2, U - 1.2]]) for (let u = a; u <= b; u += 2.35) { sd++; if (h01(sd * 2.3) < 0.1) continue; const [x, z] = P(u + 0.3 * (h01(sd) - 0.5), v + 0.4 * (h01(sd * 3) - 0.5)), y = v > 5 ? Y + 0.05 : Y, r = sd * 1.7; ban.push({ x, y, z, yaw: r, seed: qi * 7.3 + 1 }); vaHop(x, 0.4, z, 0.6, 0.6, 0.6, r); const dong = h01(sd * 7.7) < 0.78; if (!dong) continue; for (let i = 0; i < 5; i++) { if (h01(sd * 5.1 + i) < 0.3) continue; const t = i * 1.2566 + 0.3, lx = Math.cos(t) * 0.7, lz = Math.sin(t) * 0.7, cx = Math.cos(r), sx = Math.sin(r), wx = cx * lx + sx * lz, wz = -sx * lx + cx * lz; ngoi.push({ x: x + wx, y, z: z + wz, yaw: Math.atan2(-wx, -wz) + 0.4 * (h01(sd + i) - 0.5), k: Math.floor(h01(sd * 1.3 + i * 5) * 8) }); } }
    for (let k = 0; k < 5; k++) { const p = P(-U + 2 + h01(qi * 9 + k) * (U * 2 - 4), k < 2 ? v0 + 2 : 3 + 0.4 * k); nguoi.push({ x: p[0], y: Y, z: p[1], yaw: h01(k + qi * 3) * 6.28, seed: 77 + qi * 10 + k, st: k % 2, talk: k % 3 === 0 }); }
    nguoi.push({ duong: [P(-U, -1.3), P(U, -1.3)], y: Y, off: 0, s: 3, v: 0.8, seed: 300 + qi, st: 0 }, { duong: [P(-U, 5.2), P(U * 0.2, 5.2)], y: Y, off: 0, s: 1, v: -0.9, seed: 330 + qi, st: 1 });
    for (const [a, b] of [[-U, -U + 6.5], [U - 6.5, U]]) for (let u = a; u < b; u += 0.62) { const p = P(u, -0.55); if (h01(u * 3 + qi) < 0.15) continue; xe.push({ x: p[0], y: Y, z: p[1], yaw: yaw + Math.PI + 0.35 + 0.15 * (h01(u) - 0.5), seed: 60 + u * 7 + qi * 31 }); }
  });

  // xe đồ ăn đêm trên kè biển: bánh tráng nướng, hột vịt lộn, kem, nước dừa
  XE_HANG.forEach((idx, i) => { const q = huong(idx), o = -9.2, x = q.x + q.nx * o, z = q.z + q.nz * o, yaw = Math.atan2(-q.nx, -q.nz); sap.them('xe', x, Y, z, yaw, 11 + i * 3); sap.them('du', x, Y, z, i, 40 + i); const W = (a, b) => [x + Math.cos(yaw) * a + Math.sin(yaw) * b, z - Math.sin(yaw) * a + Math.cos(yaw) * b]; const e = W(0.3, 0.3); bong.push([e[0], 2.15, e[1], 3]); den.push({ x: e[0], y: 2.2, z: e[1], r: 9, c: [30, 25, 17], dir: [0, -1, 0], cos: -0.1, fog: 0.2 }); vaHop(x, 0.9, z, 1.7, 1.6, 0.8, yaw).dem = 1; const g = W(0.2, -0.95); nguoi.push({ x: g[0], y: Y, z: g[1], yaw, seed: 500 + i, st: 1, talk: 1 }); for (let k = 0; k < 2; k++) { const w = W(-1 + k * 2.1, 2.4 + 0.3 * k), r = i + k * 2; ban.push({ x: w[0], y: Y, z: w[1], yaw: r, seed: i * 2.1 }); for (let m = 0; m < 5; m++) if (h01(i * 9 + k * 5 + m) < 0.5) { const t = m * 1.2566 + 0.3, lx = Math.cos(t) * 0.7, lz = Math.sin(t) * 0.7, wx = Math.cos(r) * lx + Math.sin(r) * lz, wz = -Math.sin(r) * lx + Math.cos(r) * lz; ngoi.push({ x: w[0] + wx, y: Y, z: w[1] + wz, yaw: Math.atan2(-wx, -wz), k: Math.floor(h01(i + m * 3 + k) * 8) }); } } if (i % 2) { const w = W(-1.4, 1.2); nguoi.push({ x: w[0], y: Y, z: w[1], yaw: yaw + 2.6, seed: 540 + i, st: 0 }); } });
  sap.dung();

  // đèn cao áp rọi bãi tắm
  const bo = (z) => 36 + z * 0.138 + Math.max(0, z - 220) * 0.145 + Math.max(0, -450 - z) * 0.04 + Math.sin(z * 0.022) * 3.8 + Math.cos(z * 0.058) * 1.9;
  for (let z = -640; z <= 260; z += 90) { const x = bo(z) - 13; B.cyl(0.1, 0.17, 12, 8, 0xb8bdc1, x, 6, z); B.box(0.12, 0.12, 1.5, 0x9aa0a4, x, 11.9, z); for (const k of [-0.5, 0, 0.5]) { B.box(0.18, 0.3, 0.38, 0x3a3f44, x + 0.12, 11.9, z + k); for (const u of [-0.1, 0.1]) bong.push([x + 0.26, 11.88, z + k + u, 3]); } world.createCollider(RAPIER.ColliderDesc.cylinder(3, 0.18).setTranslation(x, 3, z)); den.push({ x: x + 0.6, y: 11.6, z, r: 46, c: [820, 780, 670], dir: [0.66, -0.75, 0], cos: 0.18, fog: 0.5 }); }

  // thuyền: neo gần bờ (cùng công thức street_life.js) và thuyền câu mực ngoài khơi
  const vet = [], TH = []; for (let i = 0; i < 14; i += 2) { const z = -620 + i * 86 + (h01(i * 8.3) - 0.5) * 35, x = 72 + z * 0.138 + Math.max(0, z - 220) * 0.145 + Math.max(0, -450 - z) * 0.04 + 68 + h01(i * 5.7) * 145; TH.push([x, 3.1, z, 0.2, 0]); vet.push([x, 3.1, z, i % 4 ? 0.5 : -0.6]); }
  for (let i = 0; i < 7; i++) { const a = -0.62 + i * 0.27 + 0.1 * h01(i * 3), r = 2300 + 1500 * h01(i * 7), x = 150 + Math.cos(a) * r, z = -200 + Math.sin(a) * r; for (let k = 0; k < 4; k++) TH.push([x + (k - 1.5) * 5, 9 + k % 2 * 3, z + (k - 1.5) * 4, 4.2, 1]); vet.push([x, 9, z, 1.5]); }
  { const O = new THREE.Object3D(), c = new THREE.Color(), m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }), TH.length); m.name = m.material.name = 'BD_DenThuyen'; TH.forEach(([x, y, z, r, k], i) => { O.position.set(x, y, z); O.scale.setScalar(r); O.updateMatrix(); m.setMatrixAt(i, O.matrix); m.setColorAt(i, k ? c.setRGB(16, 20, 18) : c.setRGB(8, 5.5, 2.6)); }); m.frustumCulled = false; m.layers.set(LAYER_MAIN_ONLY); D.add(m); }
  for (const w of waterMaterials) if (w.uniforms.uDenBien && w.uniforms.uCoastalNT?.value > 0.5) vet.forEach((v, i) => w.uniforms.uDenBien.value[i].set(...v));

  // khói bếp
  const kh = (() => { const n = 14, g = new THREE.BufferGeometry(), p = [], a = []; for (const [x, y, z] of khoi) for (let i = 0; i < n; i++) { p.push(x, y, z); a.push(i / n); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('t', new THREE.Float32BufferAttribute(a, 1)); const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uH: { value: 540 } }, vertexShader: 'attribute float t; uniform float uT, uH; varying float vA; void main() { float k = fract(t + uT * 0.16); vec3 q = position + vec3(sin(t * 40.0 + uT * 0.7) * 0.25 * k + k * 0.7, k * 2.6, cos(t * 23.0) * 0.35 * k); vec4 w = viewMatrix * vec4(q, 1.0); vA = (1.0 - k) * smoothstep(0.0, 0.12, k); gl_Position = projectionMatrix * w; gl_PointSize = (0.35 + 1.3 * k) * uH / max(-w.z, 0.5); }', fragmentShader: 'varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.17, 0.155, 0.135), vA * 0.17 * pow(max(0.0, 1.0 - r), 1.6)); }' }); m.name = 'BD_KhoiBep'; const o = new THREE.Points(g, m); o.name = 'BD_KhoiBep'; o.frustumCulled = false; o.layers.set(LAYER_MAIN_ONLY); D.add(o); return m; })();

  const vc = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide }); vc.name = 'BD_Quan'; const nha = new THREE.Mesh(B.build(), vc); nha.name = 'NT_QuanHaiSan'; nha.castShadow = nha.receiveShadow = true; G.add(nha); V.build(G); const bien = S.build(G); dungBong(D, bong, 'NT_BienDem_Bong');
  // bàn ghế, món ăn, người ngồi: chỉ vẽ trong 120 m quanh camera (gom theo cụm quán)
  const O = new THREE.Object3D(), C_ = new THREE.Color(), cum = []; const them = (geo, list, m, ten, mau, cha) => { if (!list.length) return; const o = new THREE.InstancedMesh(geo, m, list.length); o.name = ten; list.forEach((p, i) => { O.position.set(p.x, p.y, p.z); O.rotation.set(0, p.yaw, 0); O.scale.setScalar(p.s || 1); O.updateMatrix(); o.setMatrixAt(i, O.matrix); if (mau) o.setColorAt(i, C_.setHex(mau(p))); }); o.receiveShadow = true; o.castShadow = ten === 'BD_Ngoi'; o.computeBoundingSphere(); cha.add(o); cum.push(o); return o; };
  const nhom = (l) => { const m = new Map(); for (const p of l) { const k = Math.floor(p.z / 90); if (!m.has(k)) m.set(k, []); m.get(k).push(p); } return [...m.values()]; };
  const cuNgoi = []; // người ngồi kiểu cũ: chỉ dùng ở mức Thấp hoặc khi người thật chưa nạp xong
  const gBan = [], r0 = new RaiSap(G, 'tam'); r0.them('ban', 0, 0, 0, 0, 1); r0.dung(); gBan.push(r0.group.children[0].geometry); G.remove(r0.group);
  const gMon = [0, 1, 2].map(monAn), gNgoi = Array.from({ length: 8 }, (_, i) => nguoiNgoi(i));
  for (const l of nhom(ban)) { them(gBan[0], l, vc, 'BD_BanGhe', (p) => (h01(p.seed) < 0.5 ? 0xb81f1f : 0x1f56b0), G); for (let k = 0; k < 3; k++) them(gMon[k], l.filter((_, i) => i % 3 === k), vc, 'BD_MonAn', null, D); }
  for (const l of nhom(ngoi)) for (let k = 0; k < 8; k++) cuNgoi.push(them(gNgoi[k], l.filter((p) => p.k === k), vc, 'BD_Ngoi', null, D));
  const bikes = buildParkedBikes({ parent: G, placements: xe, palette: [0xb3261e, 0xe8ecef, 0x1c232d, 0x1d3f9e, 0x59636f, 0x0f5f57, 0x202020], layer: LAYER_MAIN_ONLY });
  const people = new NguoiCho(parent, nguoi, 60), khach = new NguoiCho(parent, ngoi.map((p, i) => ({ x: p.x, y: p.y, z: p.z, yaw: p.yaw, seed: 900 + i * 13 + p.k, st: i % 3 ? 1 : 0, sit: 2 })), 220); let night = null, muc = 60;
  return {
    group: G, den, soNgoi: ngoi.length, soBan: ban.length,
    setNight(on) { on = !!on; if (on === night) return; night = on; D.visible = on; bien.emissiveIntensity = on ? (bien.userData.dem ?? 0.8) * 0.6 : 0; mBe.emissiveIntensity = on ? 1.25 : 0.1; people.t = khach.t = 9; if (!on) { people.an(); khach.an(); } },
    setLevel(n) { muc = n; },
    update(dt, time, cam, xe_, v, mua) {
      if (cam.z > 700 || cam.z < -2400 || Math.abs(cam.x) > 500) { if (this.gan) { this.gan = false; people.an(); khach.an(); } return; } this.gan = true;
      kh.uniforms.uT.value = time % 1000; kh.uniforms.uH.value = innerHeight; for (const o of cum) { const s = o.boundingSphere.center; o.visible = (s.x - cam.x) ** 2 + (s.z - cam.z) ** 2 < 130 * 130; }
      const that = NGUOI.ready && NGUOI.bat; if (that) for (const o of cuNgoi) if (o) o.visible = false;
      sap.update(cam); bikes.update(cam); if (night) people.update(dt, time, cam, xe_, v, Math.round(muc * (mua > 0.3 ? 0.4 : 1)));
      if (night && that) khach.update(dt, time, cam, { x: 1e6, z: 1e6 }, 0, muc * 3 + 40);
    },
  };
}
