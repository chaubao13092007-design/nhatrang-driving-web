// CHỢ ĐẦM NHA TRANG dựng lại theo ảnh chụp thẳng từ trên cao: nhà chợ tròn (1972) mái xếp ly đỏ, chợ mới ba tầng mái pin mặt trời ôm phía
// bắc, hai chung cư cũ (một cong, một thẳng), dãy mái tôn đỏ, chợ tươi sống mái xanh, sân chợ đầy sạp bạt. Hình nhà: © OpenStreetMap.
import * as THREE from 'three';
import { dungBui, dungCo } from './bui_cay.js';
import { Vach, Bien, anh, cua, noi, huong, mai, tuong, dai } from './dalat_hero.js';
import { RaiSap, NguoiCho, dungBong, Mau, h01 } from './sap_cho.js';
import { buildParkedBikes } from './vehicles_ai.js';
import { LAYER_MAIN_ONLY } from './city_nt.js';

const Y = 0.15, C = [-560, -1594], S = 0.36, R = [-0.33, -0.944], D = [0.944, -0.33];
// điểm trên ảnh chụp thẳng (tâm nhà tròn ở 515, 527; 0,36 m mỗi điểm ảnh; bên phải ảnh = bắc) → toạ độ thế giới
const P = (px, py) => { const a = (px - 515) * S, b = (py - 527) * S; return [C[0] + a * R[0] + b * D[0], C[1] + a * R[1] + b * D[1]]; };
const cung = (r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return P(515 + r * Math.cos(a), 527 + r * Math.sin(a)); });
export const CHO_DAM = { x: C[0], z: C[1] };

function vatLieu() {
  const nen = (a, w, h, c) => { a.fillStyle = c; a.fillRect(0, 0, w, h); };
  return {
    // chợ mới: tường trắng, hai hàng vòm; vòm có song trắng, trong tối
    vomcho: anh((a, e, w, h, r, i, j) => { nen(a, w, h, '#e9e7e1'); const x = w * 0.16, W = w * 0.68, top = h * 0.16, g = a.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#45525a'); g.addColorStop(1, '#23292d'); const ve = (c, f) => { c.fillStyle = f; c.beginPath(); c.moveTo(x, h * 0.88); c.lineTo(x, top + W / 2); c.arc(x + W / 2, top + W / 2, W / 2, Math.PI, 0); c.lineTo(x + W, h * 0.88); c.closePath(); c.fill(); }; a.strokeStyle = '#c9c6bd'; a.lineWidth = 7; ve(a, g); a.stroke(); if (r < 0.35) { e.globalAlpha = 0.5; ve(e, r < 0.18 ? '#ffe2ae' : '#d9ecff'); e.globalAlpha = 1; } for (const c of [a, e]) { c.fillStyle = c === a ? '#dedbd2' : '#000'; for (let k = 1; k < 4; k++) c.fillRect(x + W * k / 4 - 2, top + 8, 4, h * 0.88 - top - 8); c.fillRect(x, h * 0.55, W, 5); } a.fillStyle = '#d3d0c6'; a.fillRect(0, h * 0.94, w, h * 0.06); a.fillStyle = 'rgba(90,80,64,.12)'; a.fillRect(w * h01(r), h * 0.3, 4, h * 0.6); }, 'CD_Vom'),
    // chung cư cũ: lan can bê tông chạy dài, cửa gỗ, quần áo phơi, cục nóng, vệt mốc
    chungcu: anh((a, e, w, h, r, i) => { nen(a, w, h, '#8f8b80'); a.fillStyle = '#4b4a46'; a.fillRect(0, h * 0.06, w, h * 0.6); const t = h01(r * 77); a.fillStyle = ['#5a4a36', '#3f5a52', '#6b6a62', '#49596b'][Math.floor(t * 4)]; a.fillRect(w * 0.1, h * 0.16, w * 0.26, h * 0.5); cua(a, e, w * 0.46, h * 0.2, w * 0.4, h * 0.28, r, { khung: '#7b7a72', sang: 0.45, kinh: '#22292c' }); a.fillStyle = '#c4bda8'; a.fillRect(0, h * 0.64, w, h * 0.28); a.fillStyle = '#8b8575'; a.fillRect(0, h * 0.92, w, h * 0.08); for (let k = 0; k < 6; k++) { a.fillStyle = 'rgba(38,34,28,.22)'; a.fillRect(h01(r * 9 + k) * w, h * (0.64 + 0.1 * h01(k + r)), 3 + 9 * h01(r + k), h * 0.3); } if (t < 0.55) for (let k = 0; k < 5; k++) { a.fillStyle = ['#d8d4cc', '#b8433f', '#3d6aa8', '#e0b84a', '#4d8a6a', '#2e2f36'][Math.floor(h01(r * 31 + k) * 6)]; a.fillRect(w * (0.42 + k * 0.1), h * 0.44, w * 0.08, h * (0.14 + 0.06 * h01(k + r * 3))); } if (h01(r * 19) < 0.4) { a.fillStyle = '#cfcdc6'; a.fillRect(w * 0.72, h * 0.68, w * 0.22, h * 0.16); a.fillStyle = '#6a6a68'; a.beginPath(); a.arc(w * 0.8, h * 0.76, h * 0.055, 0, 7); a.fill(); } a.fillStyle = '#7f7b71'; a.fillRect(0, 0, 5, h); }, 'CD_ChungCu', 128, 112),
    vangkem: anh((a, e, w, h, r) => { nen(a, w, h, '#d9cba6'); a.fillStyle = '#6b604a'; a.fillRect(w * 0.06, h * 0.1, w * 0.88, h * 0.5); cua(a, e, w * 0.16, h * 0.16, w * 0.68, h * 0.44, r, { khung: '#efe6cc', sang: 0.4 }); a.fillStyle = '#e8dcb8'; a.fillRect(0, h * 0.62, w, h * 0.3); a.fillStyle = '#b9a97f'; for (let k = 0; k < 7; k++) a.fillRect(k * w / 7 + 6, h * 0.66, 4, h * 0.22); a.fillRect(0, h * 0.92, w, h * 0.08); }, 'CD_VangKem'),
    // tầng trệt: ki-ốt, cửa cuốn, hàng treo kín
    kiot: anh((a, e, w, h, r) => {
      nen(a, w, h, '#77736a'); const t = h01(r * 53), X = 6, W = w - 12, mau = (k) => { const v = h01(k * 7.3 + r * 13), m = [[0, 0, 82], [215, 34, 38], [352, 58, 40], [205, 22, 62], [38, 48, 58], [160, 26, 36], [0, 0, 22], [22, 40, 34]][Math.floor(v * 8)]; return `hsl(${m[0]} ${m[1]}% ${m[2]}%)`; };
      if (t < 0.28) { a.fillStyle = ['#5d6f7d', '#7d8a86', '#7a6a5a'][Math.floor(h01(r * 7) * 3)]; a.fillRect(X, h * 0.22, W, h * 0.78); a.fillStyle = 'rgba(0,0,0,.2)'; for (let k = 0; k < 14; k++) a.fillRect(X, h * (0.24 + k * 0.055), W, 2); }
      else {
        a.fillStyle = '#231f1a'; a.fillRect(X, h * 0.2, W, h * 0.8); const g = a.createRadialGradient(w / 2, h * 0.3, 4, w / 2, h * 0.45, w * 0.7); g.addColorStop(0, 'rgba(255,226,170,.42)'); g.addColorStop(1, 'rgba(255,226,170,0)'); a.fillStyle = g; a.fillRect(X, h * 0.2, W, h * 0.8); e.fillStyle = '#4a3b22'; e.fillRect(X, h * 0.2, W, h * 0.8);
        const ve = (f) => { f(a); e.globalAlpha = 0.42; f(e); e.globalAlpha = 1; };
        if (t < 0.68) for (const [y0, n, s] of [[0.27, 9, 0.2], [0.52, 8, 0.24]]) { a.fillStyle = '#8c8c88'; a.fillRect(X, h * y0 - 3, W, 2); for (let k = 0; k < n; k++) { const x = X + (k + 0.1) * W / n, b = W / n * 0.86, y = h * y0, H = h * s * (0.8 + 0.3 * h01(k + r * 9)); ve((c) => { c.fillStyle = mau(k + y0 * 50); c.beginPath(); c.moveTo(x + b * 0.32, y); c.lineTo(x + b * 0.68, y); c.lineTo(x + b, y + H * 0.24); c.lineTo(x + b * 0.84, y + H * 0.34); c.lineTo(x + b * 0.84, y + H); c.lineTo(x + b * 0.16, y + H); c.lineTo(x + b * 0.16, y + H * 0.34); c.lineTo(x, y + H * 0.24); c.closePath(); c.fill(); }); a.fillStyle = 'rgba(0,0,0,.18)'; a.fillRect(x + b * 0.6, y + H * 0.2, b * 0.24, H * 0.8); } }
        else for (let y = 0; y < 4; y++) { a.fillStyle = '#9a8a6c'; a.fillRect(X, h * (0.42 + y * 0.145), W, 3); let x = X + 3; for (let k = 0; x < X + W - 12 && k < 20; k++) { const b = 7 + 11 * h01(k * 3.1 + y + r), H = h * (0.06 + 0.055 * h01(k + y * 7 + r * 5)); ve((c) => { c.fillStyle = mau(k + y * 21); c.fillRect(x, h * (0.42 + y * 0.145) - H, b, H); }); a.fillStyle = 'rgba(255,255,255,.35)'; a.fillRect(x + 2, h * (0.42 + y * 0.145) - H * 0.65, b - 4, 2); x += b + 1.5; } }
        for (let k = 0; k < 5; k++) { a.fillStyle = ['#2f5f9a', '#b03a2e', '#8b6a3f', '#3f7a52', '#c8c2b4'][Math.floor(h01(k * 3 + r * 17) * 5)]; a.fillRect(X + k * W / 5 + 2, h * 0.87, W / 5 - 4, h * 0.13); a.fillStyle = 'rgba(255,255,255,.2)'; a.fillRect(X + k * W / 5 + 2, h * 0.87, W / 5 - 4, 3); }
      }
      const b = ['#8d2a24', '#22517f', '#2c6b4b', '#b98a2a', '#4a4f57', '#7a3b63'][Math.floor(h01(r * 41) * 6)]; a.fillStyle = b; a.fillRect(0, 0, w, h * 0.2); a.fillStyle = '#efe9d8'; const c0 = Math.floor(3 + 3 * h01(r)); for (let k = 0; k < c0; k++) a.fillRect(w * (0.12 + k * 0.76 / c0), h * 0.06, w * 0.66 / c0, h * 0.06); a.fillRect(w * 0.3, h * 0.145, w * 0.4, 3); e.fillStyle = b; e.globalAlpha = 0.7; e.fillRect(0, 0, w, h * 0.2); e.globalAlpha = 1; a.fillStyle = '#8f8b80'; a.fillRect(0, 0, 5, h);
    }, 'CD_KiOt'),
    pin: (() => { const m = anh((a, e, w, h, r) => { a.fillStyle = '#8d9296'; a.fillRect(0, 0, w, h); for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { const v = h01(r * 9 + x + y * 2); a.fillStyle = `rgb(${20 + 10 * v},${34 + 12 * v},${66 + 18 * v})`; a.fillRect(x * w / 2 + 3, y * h / 2 + 3, w / 2 - 6, h / 2 - 6); a.fillStyle = 'rgba(150,175,205,.35)'; for (let k = 1; k < 4; k++) a.fillRect(x * w / 2 + 3 + k * (w / 2 - 6) / 4, y * h / 2 + 3, 1, h / 2 - 6); } }, 'CD_PinMatTroi', 64, 96, 0.28); m.userData.dem = 0; return m; })(),
  };
}

function maiPin(B, parent, mat, quads, y) { // mặt phẳng dán ảnh pin
  const p = [], n = [], u = [], ix = []; for (const q of quads) { const k = p.length / 3, W = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), H = Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]); q.forEach((v, i) => { p.push(v[0], y, v[1]); n.push(0, 1, 0); u.push(i === 1 || i === 2 ? W / 16 : 0, i > 1 ? H / 13.6 : 0); }); ix.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); const m = new THREE.Mesh(g, mat.clone()); m.material.side = THREE.DoubleSide; m.name = m.material.name = 'CD_PinMatTroi'; m.receiveShadow = true; parent.add(m);
}

function nhaTron(B, S_, V, M) {
  const [cx, cz] = C, vong = (r, y0, y1, hex, n = 48) => { const p = Array.from({ length: n }, (_, i) => { const a = i / n * 6.2832; return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]; }); tuong(B, huong(p), y0, y1, hex); return huong(p); };
  const vanh = (r0, y0, r1, y1, hex, n = 72, f = null) => { for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, Q = (r, y, t) => [cx + Math.cos(t) * r, y, cz + Math.sin(t) * r]; B.quad([Q(r0, y0, a), Q(r1, y1, a), Q(r1, y1, b), Q(r0, y0, b)], f ? f(i) : hex); } };
  // thân: tường gạch thông gió + cột, cửa lớn 8 hướng
  const than = vong(29.5, Y, 6.2, 0xb9b3a4); V.add(M.kiot, noi(than, 0.08), Y, 3.6, 20, 14); dai(B, than, 3.5, 3.75, 2.2, 0xa9a598);
  for (let i = 0; i < 32; i++) { const a = i / 32 * 6.2832; B.cyl(0.26, 0.3, 6.4, 8, 0xcfcabd, cx + Math.cos(a) * 32.2, Y + 3.2, cz + Math.sin(a) * 32.2); B.box(3.4, 0.35, 0.3, 0xa39d8e, cx + Math.cos(a) * 30.8, 6.3, cz + Math.sin(a) * 30.8, -a); }
  for (let i = 0; i < 64; i++) { const a = (i + 0.5) / 64 * 6.2832; for (let k = 0; k < 4; k++) B.box(0.1, 0.3, 2.2, 0x8f897b, cx + Math.cos(a) * 29.65, 4.2 + k * 0.5, cz + Math.sin(a) * 29.65, -a); }
  // vành mái ngoài: viền bê tông nâu cũ, rồi tôn xanh nhạt loang
  vanh(33.6, 6.35, 33.6, 7.15, 0x8b7a63); vanh(33.6, 7.15, 30.8, 7.5, 0x857660, 72, (i) => [0x857660, 0x75695a, 0x927f66][i % 3]); vanh(30.8, 7.5, 21.4, 9.2, 0, 72, (i) => { const t = h01(Math.floor(i / 6) * 3.1); return t < 0.4 ? 0xb9c9a8 : t < 0.7 ? 0xc9d2bd : t < 0.88 ? 0x9fbb8c : 0xaeb6a6; });
  vanh(33.6, 6.35, 29.5, 6.2, 0x9b9486); // trần hiên
  // cổ mái răng cưa trắng + mái xếp ly đỏ 24 múi
  vanh(20.6, 9.0, 20.6, 10.6, 0x3b3a36);
  const N = 24, r1 = 21.8, r0 = 7.2, H = (i) => (i % 2 ? 10.1 : 12.2), Q = (r, y, i) => { const a = i / (2 * N) * 6.2832; return [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]; };
  for (let i = 0; i < 2 * N; i++) { const a = i, b = i + 1, y0 = 12.55 + (a % 2 ? -0.25 : 0.1), y1 = 12.55 + (b % 2 ? -0.25 : 0.1), hex = [0x8e3a2c, 0x9c4634, 0x7d3226, 0xa24c38][Math.floor(h01(i * 3.7) * 4)]; B.quad([Q(r1, H(a), a), Q(r0, y0, a), Q(r0, y1, b), Q(r1, H(b), b)], hex); B.quad([Q(r1, 9.4, b), Q(r1 - 0.05, 9.4, a), Q(r1 - 0.05, H(a) - 0.12, a), Q(r1, H(b) - 0.12, b)], 0xd9d6cc); }
  vanh(7.3, 12.4, 7.3, 13.4, 0x8d8a82); vanh(7.3, 13.4, 1.2, 14.4, 0x7d7a73, 36); B.cyl(1.2, 1.2, 0.6, 14, 0x6d6a64, cx, 14.5, cz);
  const a = Math.atan2(-R[0], -R[1]); S_.dat(S_.o('CHỢ ĐẦM', { w: 800, h: 170, col: '#ff3322', net: '#7a0f0a' }), cx - R[0] * 33.8, 9.0, cz - R[1] * 33.8, a, 13, 2.8);
  S_.dat(S_.o('TRUNG TÂM THƯƠNG MẠI NHA TRANG', { bg: '#a31515', col: '#ffe9b0', w: 1024, h: 90 }), cx - R[0] * 33.75, 6.78, cz - R[1] * 33.75, a, 15, 0.8);
}

export function buildChoDam({ RAPIER, world, parent }) {
  const G = new THREE.Group(); G.name = 'NT_ChoDam'; parent.add(G);
  const M = vatLieu(), V = new Vach(), B = new Mau(), S_ = new Bien(), den = [], bong = [], sang = (x, y, z, r, c, o = {}) => den.push({ x, y, z, r, c, fog: 0.3, ...o });
  const vaTuong = (p, y1) => { const v = [], t = []; p.forEach((a, i) => { const b = p[(i + 1) % p.length], k = v.length / 3; v.push(a[0], -1, a[1], b[0], -1, b[1], b[0], y1, b[1], a[0], y1, a[1]); t.push(k, k + 1, k + 2, k, k + 2, k + 3); }); world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(v), new Uint32Array(t)).setFriction(0.8)); };
  const vaHop = (x, y, z, w, h, d, yaw) => world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }).setFriction(0.8));
  // hiên bạt liền dãy trước ki-ốt
  const hien = (p, h, o, kin = true, mau = [0x2f9c8a, 0x3a6ea8, 0x7fa8a2, 0x4f8f86, 0x8a8f8e, 0x2a5f9a]) => { const q = noi(p, o, kin); for (let i = 0; i < (kin ? p.length : p.length - 1); i++) { const a = p[i], b = p[(i + 1) % p.length], c = q[(i + 1) % p.length], d = q[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 4)); for (let k = 0; k < n; k++) { const T = (u, v, t) => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t], A = T(a, b, k / n), A2 = T(a, b, (k + 0.96) / n), E = T(d, c, k / n), E2 = T(d, c, (k + 0.96) / n), s = h01(A[0] * 3.1 + A[1]), y = h + 0.3 * (s - 0.5), hex = mau[Math.floor(h01(s * 91) * mau.length)]; if (s < 0.1) continue; B.quad([[E2[0], y - 0.7, E2[1]], [E[0], y - 0.7, E[1]], [A[0], y, A[1]], [A2[0], y, A2[1]]], hex); B.quad([[E2[0], y - 0.95, E2[1]], [E[0], y - 0.95, E[1]], [E[0], y - 0.7, E[1]], [E2[0], y - 0.7, E2[1]]], hex); } } };

  nhaTron(B, S_, V, M); world.createCollider(RAPIER.ColliderDesc.cylinder(6, 29.6).setTranslation(C[0], 6, C[1]).setFriction(0.8));

  // chợ mới
  { const p = huong([P(524, 380), P(718, 363), P(734, 376), P(732, 692), P(722, 703), P(522, 690), ...cung(100, 82, -82, 18)]), H = 12.6; vaTuong(p, 14); V.add(M.kiot, noi(p, 0.05), Y, 3.7, 30, 14); V.add(M.vomcho, p, 3.7, 8.4, 34, 18.8); V.add(M.vomcho, p, 8.4, H, 34, 16.8); dai(B, p, 3.6, 3.85, 0.7, 0xd9d6cd); dai(B, p, 8.3, 8.5, 0.35, 0xdedbd2); dai(B, p, H, H + 0.9, 0.35, 0xe6e4dd); mai(B, p, H + 0.3, 0x9c9a92);
    hien(p, 3.7, 2.6);
    maiPin(B, G, M.pin, [[P(530, 388), P(640, 380), P(640, 430), P(545, 422)], [P(640, 380), P(728, 374), P(728, 520), P(640, 520)], [P(610, 520), P(728, 520), P(728, 690), P(610, 690)], [P(530, 634), P(610, 606), P(610, 690), P(530, 684)], [P(600, 440), P(640, 430), P(640, 520), P(622, 520)]], H + 0.75);
    for (const [y0, y1] of [[410, 494], [568, 648]]) { const q = huong([P(648, y0), P(689, y0), P(689, y1), P(648, y1)]); tuong(B, q, H + 0.3, H + 2.2, 0xd9d9d4); mai(B, q, H + 2.2, 0xdfe3e4); for (let k = 0; k < 3; k++) mai(B, huong([P(652 + k * 12, y0 + 3), P(658 + k * 12, y0 + 3), P(658 + k * 12, y1 - 3), P(652 + k * 12, y1 - 3)]), H + 2.24, 0x33476a); }
    for (const [x, y] of [[524, 384], [728, 368], [728, 698], [524, 688]]) { const [a, b] = P(x, y); B.cyl(4.2, 4.2, H + 1.4, 20, 0xe9e7e1, a, (H + 1.4) / 2, b); B.geo(new THREE.ConeGeometry(4.6, 2.6, 20), 0xc9c6bd, a, H + 2.6, b); for (let k = 0; k < 8; k++) { const t = k * 0.785, U = (u, y, r) => [a + Math.sin(t) * r + Math.cos(t) * u, y, b + Math.cos(t) * r - Math.sin(t) * u]; // cửa sổ vòm nhọn
        B.quad([U(-0.7, 5, 4.22), U(0.7, 5, 4.22), U(0.7, 9.3, 4.22), U(-0.7, 9.3, 4.22)], 0x3a474e); B.quad([U(-0.7, 9.3, 4.22), U(0.7, 9.3, 4.22), U(0.02, 10.7, 4.22), U(-0.02, 10.7, 4.22)], 0x3a474e); for (const u of [-0.78, 0, 0.78]) B.box(u ? 0.16 : 0.07, 4.4, 0.16, 0xf3f1ec, ...U(u, 7.15, 4.24), t); for (const y of [5, 6.4, 7.8, 9.25]) B.box(1.6, y === 5 ? 0.22 : 0.07, 0.18, 0xf3f1ec, ...U(0, y, 4.24), t); }
      for (const y of [3.9, 11.6]) B.cyl(4.4, 4.4, 0.3, 20, 0xd9d6cd, a, y, b); }
    const [x, z] = P(600, 703), yaw = Math.atan2(D[0], D[1]); S_.dat(S_.o('CHỢ ĐẦM NHA TRANG', { w: 900, h: 130, col: '#c8161d', net: '#fff' }), ...[x + D[0] * 0.6, 14.6, z + D[1] * 0.6], yaw, 17, 2.4); for (const px of [540, 600, 660, 715]) { const [a, b] = P(px, 716); sang(a, 3.4, b, 13, [24, 22, 17]); } }

  // chung cư cũ: hai khối, mái xi măng xám tách đôi bởi khe giếng trời
  const trong = (x, z, q) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > z) !== (q[j][1] > z) && x < (q[j][0] - q[i][0]) * (z - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) c = !c; return c; };
  const loang = (p, y) => { const t = noi(p, -1.6), xs = p.map((q) => q[0]), zs = p.map((q) => q[1]), x0 = Math.min(...xs), z0 = Math.min(...zs), W = Math.max(...xs) - x0, L = Math.max(...zs) - z0, M_ = [0x5a5751, 0x86827a, 0x7d6f5f, 0x4c4a46, 0x97938a, 0x6b5648, 0x9aa09c]; for (let i = 0; i < W * L / 9; i++) { const a = h01(i * 3.17 + x0), x = x0 + a * W, z = z0 + h01(i * 7.31 + z0) * L, w = 1.2 + 2.6 * h01(i * 1.7), d = 1.2 + 3.4 * h01(i * 2.9), ya = 0.42 * (x0 < -640 ? 1 : 0) + (x0 >= -640 ? (x + 565) * 0.012 : 0); if (![[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([u, v]) => trong(x + u * w / 2, z + v * d / 2, t))) continue; B.box(w, 0.03 + 0.02 * h01(i), d, M_[i % 7], x, y + 0.02, z, ya); if (i % 23 === 0) { B.cyl(0.55, 0.55, 1.2, 12, i % 2 ? 0x9fb4c0 : 0x2f5f9a, x, y + 1.3, z); B.box(1.2, 0.7, 1.2, 0x77736a, x, y + 0.35, z); } } };
  const cc = (p, khe) => { const H = 14.4; p = huong(p); V.add(M.kiot, noi(p, 0.22), Y, 3.9, 30, 15.6); V.add(M.chungcu, noi(p, 0.22), 3.9, H, 32, 14); dai(B, noi(p, 0.2), H, H + 0.7, 0.25, 0x86827a); mai(B, noi(p, 0.2), H + 0.35, 0x6f6c66); loang(p, H + 0.37); hien(noi(p, 0.2), 3.8, 2.8); for (let i = 0; i < khe.length - 1; i++) { const a = khe[i], b = khe[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = Math.atan2(b[0] - a[0], b[1] - a[1]), nx = Math.cos(yaw), nz = -Math.sin(yaw), x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2; B.box(2.6, 0.12, L + 0.3, 0x23221f, x, H + 0.42, z, yaw); for (const k of [-1, 1]) { B.box(0.25, 1.1, L + 0.3, 0x7d7971, x + nx * 1.5 * k, H + 0.8, z + nz * 1.5 * k, yaw); for (let s = -L / 2 + 1; s < L / 2; s += 3.4) B.box(0.9, 1.3, 0.25, 0x8a867d, x + nx * 2.2 * k + Math.sin(yaw) * s, H + 0.9, z + nz * 2.2 * k + Math.cos(yaw) * s, yaw); } } };
  cc([[-634.5, -1519.2], [-617.6, -1505.7], [-595, -1494.3], [-574.6, -1487], [-552.2, -1483.8], [-530.4, -1487.1], [-512.4, -1492.8], [-525.5, -1516.6], [-539.8, -1513.3], [-564.6, -1512.5], [-585.9, -1517.6], [-599.2, -1524.9], [-614.3, -1537]], [[-619, -1523], [-606, -1513], [-590, -1505], [-570, -1499.4], [-552, -1498], [-530, -1501]]);
  cc([[-689.2, -1628.2], [-665.2, -1639.5], [-623.4, -1551.7], [-647.5, -1540.4]], [[-673.5, -1625], [-639.5, -1553.5]]);
  // dãy năm tầng mái tôn đỏ bạc
  { const p = huong([[-466, -1573.3], [-477.1, -1519.4], [-483.9, -1515.4], [-494.3, -1532.8], [-488.7, -1581.4], [-477.4, -1580.1]]), H = 17.5; V.add(M.kiot, noi(p, 0.2), Y, 4, 28, 16); V.add(M.vangkem, noi(p, 0.2), 4, H, 30, 13.6); hien(noi(p, 0.2), 3.9, 2.4); const t = noi(p, -5.5); for (let i = 0; i < p.length; i++) { const o = noi(p, 0.7), a = o[i], b = o[(i + 1) % p.length], c = t[(i + 1) % p.length], d = t[i]; B.quad([[b[0], H, b[1]], [a[0], H, a[1]], [d[0], H + 2, d[1]], [c[0], H + 2, c[1]]], i % 2 ? 0xa85a4c : 0xc98a7c); } mai(B, t, H + 0.4, 0x8a857b); tuong(B, t.slice().reverse(), H + 0.4, H + 2, 0xb9a98a); }
  // chợ tươi sống một tầng mái xanh nhạt
  { const p = huong([P(781, 405), P(833, 412), P(835, 480), P(808, 576), P(783, 573), P(773, 550)]), c = [P(800, 420), P(805, 560)]; V.add(M.kiot, noi(p, 0.3), Y, 4.6, 28, 18); hien(noi(p, 0.3), 4.2, 2.6); const o = noi(p, 1.2); o.forEach((a, i) => { const b = o[(i + 1) % o.length], g = (q) => { const t = Math.max(0.05, Math.min(0.95, ((q[0] - c[0][0]) * (c[1][0] - c[0][0]) + (q[1] - c[0][1]) * (c[1][1] - c[0][1])) / ((c[1][0] - c[0][0]) ** 2 + (c[1][1] - c[0][1]) ** 2))); return [c[0][0] + (c[1][0] - c[0][0]) * t, 8.6, c[0][1] + (c[1][1] - c[0][1]) * t]; }, A = g(a), E = g(b); B.quad([[b[0], 7.6, b[1]], [a[0], 7.6, a[1]], A, E], 0xbcd6cb); }); vaTuong(p, 6); }

  // bồn cây giữa đường trước chợ
  { const p = huong([P(243, 588), P(252, 578), P(292, 575), P(303, 586), P(293, 598), P(254, 604)]); tuong(B, p, 0, 0.4, 0xc9c5ba); mai(B, p, 0.38, 0x4d7a2a); { const bui = [], co = []; for (let i = 0; i < 110; i++) { const [x, z] = P(251 + 45 * h01(i * 3.1), 581 + 16 * h01(i * 7.7)); bui.push({ x, y: 0.4, z, r: 0.45 + 0.35 * h01(i), cao: 0.42 + 0.35 * h01(i * 2), mau: [0x6f9a3c, 0xd8b83a, 0x5f8f35, 0xd07a35, 0x86a83e, 0xc8527c][i % 6] }); } for (let i = 0; i < 700; i++) { const [x, z] = P(248 + 50 * h01(i * 1.7), 578 + 22 * h01(i * 4.7)); co.push({ x, y: 0.4, z, c: 0.17 }); } dungBui(parent, bui, 'CD_Bui'); dungCo(parent, co, 'CD_Co'); } vaTuong(p, 0.5); }

  // ---- sạp trong sân
  const ngay = new RaiSap(G, 'NT_ChoDam_Sap'), dem = new RaiSap(G, 'NT_ChoDam_Dem'), nguoi = [], cot = []; let sd = 0;
  const sap = (R_, x, z, yaw, k, an) => { sd++; const c = Math.cos(yaw), s = Math.sin(yaw), W = (a, b) => [x + c * a + s * b, z - s * a + c * b]; R_.them(k, x, Y, z, yaw, sd); if (k === 'xe') R_.them('du', x, Y, z, sd, sd + 5); else if (h01(sd * 3.9) < 0.8) R_.them('bat', x, Y, z, yaw, sd + 7); else R_.them('du', x, Y, z, sd, sd + 5); cot.push(vaHop(x, Y + 0.8, z, k === 'xe' ? 1.7 : 2.5, 1.6, k === 'ao' ? 2.2 : 1.1, yaw)); cot[cot.length - 1].dem = an;
    const b = W((h01(sd * 1.7) - 0.5) * 1.4, k === 'ao' ? 0.2 : -1); nguoi.push({ x: b[0], y: Y, z: b[1], yaw: yaw + (h01(sd) - 0.5) * 0.7, seed: sd, st: 1, talk: 1, dem: an }); for (let i = 0; i < Math.floor(h01(sd * 5.3) * 3); i++) { const q = W((h01(sd + i * 11) - 0.5) * 2.4, 1.7 + 0.6 * h01(sd * 2 + i)); nguoi.push({ x: q[0], y: Y, z: q[1], yaw: yaw + Math.PI + (h01(sd * 3 + i) - 0.5) * 1.1, seed: sd * 7 + i, st: h01(sd + i) < 0.5 ? 1 : 0, talk: h01(i + sd) < 0.4, dem: an }); } return W; };
  const day = (pts, k, buoc, loai) => { const q = pts.map((p) => P(...p)); for (let i = 0; i < q.length - 1; i++) { const a = q[i], b = q[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L; for (let s = buoc / 2; s < L; s += buoc) { if (h01(sd * 6.1 + s) < 0.05) { sd++; continue; } const r = h01(sd * 4.3 + 1); sap(ngay, a[0] + tx * s, a[1] + tz * s, Math.atan2(-tz * k, tx * k), loai[Math.floor(r * loai.length)], false); } } };
  const A = ['nong', 'nong', 'nong', 'len', 'ao'], AO = ['ao', 'len', 'ao', 'nong'];
  day([[506, 384], [445, 392], [398, 425], [362, 478], [346, 536]], 1, 3, A); day([[504, 398], [452, 407], [412, 438], [378, 488], [364, 536]], -1, 3, AO); // hai hàng lưng tựa lưng theo vòng cung
  day([[352, 602], [402, 634], [450, 652], [502, 664]], -1, 3, A); day([[348, 616], [398, 648], [446, 667], [500, 679]], 1, 3, AO); day([[432, 452], [462, 432], [500, 422]], 1, 3, ['nong', 'len']);
  // khu ăn đêm: vài xe đồ ăn, bàn ghế ở sân trước nhà tròn
  for (let i = 0; i < 9; i++) { const [x, z] = P(392 + 5 * Math.sin(i * 2), 470 + i * 16), W = sap(dem, x, z, Math.atan2(R[0], R[1]), 'xe', true); const q = W(0, 0.7); bong.push([q[0], 2.1, q[1], 3]); if (i % 2 === 0) sang(q[0], 2.2, q[1], 11, [44, 36, 24], { dir: [0, -1, 0], cos: -0.1 }); for (let j = 0; j < 2; j++) { const w = W((h01(i) - 0.5) * 1.5, 3 + j * 1.9); dem.them('ban', w[0], Y, w[1], i + j, i * 3 + j); if (h01(i * 5 + j) < 0.6) nguoi.push({ x: w[0] + 0.8, y: Y, z: w[1], yaw: -1.57, seed: 900 + i * 3 + j, st: 0, talk: 1, dem: true }); } }
  ngay.dung(); dem.dung();
  // người đi lại trong sân và quanh chợ
  const di = (pts, n, w) => { const q = pts.map((p) => P(...p)); for (let i = 0; i < n; i++) { sd++; nguoi.push({ duong: q, y: Y, off: (h01(sd * 1.9) - 0.5) * w, s: h01(sd * 7.1) * 60, v: (0.6 + 0.55 * h01(sd * 2.7)) * (h01(sd) < 0.5 ? 1 : -1), seed: sd + 3000, st: h01(sd * 4) < 0.55 ? 1 : h01(sd * 5) < 0.4 ? 3 : 0 }); } };
  di([[506, 409], [456, 420], [418, 448], [388, 495], [378, 548], [392, 594], [440, 628], [508, 650]], 46, 3.2); di([[520, 704], [600, 710], [716, 714]], 14, 1.2); di([[352, 536], [340, 480], [380, 410], [440, 374], [506, 368]], 18, 1); di([[742, 380], [745, 520], [742, 690]], 16, 1.4); di([[332, 612], [400, 666], [500, 694]], 12, 1);
  const people = new NguoiCho(parent, nguoi, 160);

  // xe máy đỗ kín mép chợ
  const bk = []; const xep = (x0, y0, x1, y1, n) => { const a = P(x0, y0), b = P(x1, y1), yaw = Math.atan2(b[0] - a[0], b[1] - a[1]) + 1.35; for (let i = 0; i < n; i++) { if (h01(i * 3.3 + x0) < 0.12) continue; const t = i / n; bk.push({ x: a[0] + (b[0] - a[0]) * t, y: Y, z: a[1] + (b[1] - a[1]) * t, yaw: yaw + (h01(i) - 0.5) * 0.2, seed: i + x0 * 3 }); } };
  xep(741, 385, 741, 520, 44); xep(741, 560, 741, 688, 42); xep(415, 495, 408, 570, 26); xep(420, 495, 414, 566, 24);
  const bikes = buildParkedBikes({ parent: G, placements: bk, palette: [0xb3261e, 0xe8ecef, 0x1c232d, 0x1d3f9e, 0x59636f, 0x0f5f57, 0x202020, 0x7f1a1a], layer: LAYER_MAIN_ONLY });

  const [mx, mz] = P(330, 640); sang(mx, 3, mz, 12, [20, 18, 13]); for (const [x, y] of [[470, 392], [400, 440], [360, 520], [420, 640], [300, 545], [270, 420], [340, 350]]) { const [a, b] = P(x, y); sang(a, 7.5, b, 22, [70, 50, 28], { dir: [0, -1, 0], cos: 0.2 }); B.cyl(0.07, 0.1, 7.6, 7, 0x8f9499, a, 3.9, b); B.box(0.6, 0.12, 0.25, 0xdddddd, a, 7.65, b); }
  const vc = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, side: THREE.DoubleSide }); vc.name = 'CD_CongTrinh'; const m = new THREE.Mesh(B.build(), vc); m.name = 'NT_ChoDam_Nha'; m.castShadow = m.receiveShadow = true; G.add(m); V.build(G); const bien = S_.build(G), bongM = dungBong(dem.group, bong, 'NT_ChoDam_Bong'), mats = [M.vomcho, M.chungcu, M.vangkem, M.kiot, bien];
  let night = null;
  return {
    group: G, den, bongM, soSap: cot.length, soNguoi: nguoi.length,
    setNight(on) { on = !!on; if (on === night) return; night = on; for (const q of mats) q.emissiveIntensity = on ? (q.userData.dem ?? 0.8) * (q === M.kiot ? 0.45 : q === M.vomcho ? 0.6 : 1) : q.userData.ngay || 0; ngay.group.visible = !on; dem.group.visible = on; for (const c of cot) c.setEnabled(c.dem === on); for (const p of nguoi) p.an = p.duong ? false : p.dem !== on; people.t = 9; },
    setLevel(n) { people.muc = n; },
    update(dt, time, cam, xe, vXe, mua) {
      const d = Math.hypot(cam.x - C[0], cam.z - C[1]); if (d > 330) { if (this.gan) { this.gan = false; people.an(); } return; } this.gan = true;
      (night ? dem : ngay).update(cam); bikes.update(cam); people.update(dt, time, cam, xe, vXe, Math.round((people.muc || 100) * (night ? 0.5 : 1) * (mua > 0.3 ? 0.5 : 1)));
    },
  };
}
