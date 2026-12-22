// ĐỈNH HÒN BÀ: sân cuối đường ĐT.657K và nhà làm việc của bác sĩ Alexandre Yersin (dựng theo ảnh chụp):
// nhà gỗ hai tầng sẫm màu, hiên trước hai tầng lan can chữ X, mái dốc thấp, chái bên, bệ đá; tượng bán thân, biển vàng, đèn sân.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const R_SLAB = 27; // bán kính sân lát đá
const comma = (v) => String(v).replace('.', ',');
export const HONBA_TEXT = { L: ({ km, slope, top }) => ({
  NAME: [['ĐƯỜNG HÒN BÀ', 56], [`dài ${km} km`, 46], [`dốc tới ${slope} %`, 46]],
  NAME2: [['ĐỈNH HÒN BÀ', 58], [`cao ${comma(top)} m`, 52], ['về Suối Cát', 46]],
  TOP: [['NHÀ BÁC SĨ', 58], ['YERSIN', 74], ['đi thẳng', 46]],
}) };

const rnd = (() => { let s = 657; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
function canvas(w, h, draw, rep = null) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const planks = () => canvas(512, 512, (c, w, h) => { // ván dọc 16 tấm, gỗ sẫm ám khói, vệt nước chảy
  for (let i = 0; i < 16; i++) {
    const v = 34 + rnd() * 20; c.fillStyle = `rgb(${v + 6},${v},${v - 5})`; c.fillRect(i * 32, 0, 32, h);
    for (let k = 0; k < 26; k++) { const a = rnd() * 0.16; c.fillStyle = rnd() < 0.5 ? `rgba(12,9,8,${a})` : `rgba(120,108,96,${a * 0.6})`; c.fillRect(i * 32 + rnd() * 30, rnd() * h, 1 + rnd() * 2, 40 + rnd() * 300); }
    c.fillStyle = 'rgba(6,5,4,.85)'; c.fillRect(i * 32, 0, 2, h);
  }
  const g = c.createLinearGradient(0, h, 0, h * 0.7); g.addColorStop(0, 'rgba(74,86,58,.35)'); g.addColorStop(1, 'rgba(74,86,58,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); // chân tường phủ rêu
}, true);
const tin = () => canvas(256, 256, (c, w, h) => { for (let x = 0; x < w; x++) { const s = 0.5 + 0.5 * Math.sin(x / w * Math.PI * 2 * 10), v = 58 + s * 46; c.fillStyle = `rgb(${v + 4},${v},${v - 4})`; c.fillRect(x, 0, 1, h); } for (let k = 0; k < 60; k++) { c.fillStyle = `rgba(96,52,30,${rnd() * 0.22})`; c.fillRect(rnd() * w, rnd() * h, 4 + rnd() * 22, 10 + rnd() * 70); } }, true);
const paving = () => canvas(1024, 1024, (c, w, h) => { // đá lát lớn không đều, mạch rêu
  c.fillStyle = '#4a5140'; c.fillRect(0, 0, w, h);
  for (let j = 0; j < 8; j++) { let x = -rnd() * 90; while (x < w) { const L = 96 + rnd() * 110, v = 118 + rnd() * 34; c.fillStyle = `rgb(${v + 3},${v},${v - 8})`; c.fillRect(x + 3, j * 128 + 3, L - 6, 122); for (let k = 0; k < 40; k++) { c.fillStyle = `rgba(${rnd() < 0.5 ? '60,58,50' : '170,168,158'},${rnd() * 0.12})`; c.fillRect(x + 3 + rnd() * (L - 14), j * 128 + 3 + rnd() * 114, 2 + rnd() * 9, 2 + rnd() * 9); } x += L; } }
  for (let k = 0; k < 46; k++) { const r = 20 + rnd() * 90, x = rnd() * w, y = rnd() * h, g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(58,70,40,${0.10 + rnd() * 0.2})`); g.addColorStop(1, 'rgba(58,70,40,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r); }
}, true);
const stone = () => canvas(512, 512, (c, w, h) => { // đá chẻ xây mạch vữa, viên to nhỏ không đều
  c.fillStyle = '#57544b'; c.fillRect(0, 0, w, h);
  for (let j = 0; j < 8; j++) { let x = -rnd() * 60; while (x < w) { const L = 46 + rnd() * 62, v = 84 + rnd() * 50, q = () => (rnd() - 0.5) * 9, y = j * 64; c.fillStyle = `rgb(${v + 5},${v},${v - 9})`; c.beginPath(); c.moveTo(x + 6 + q(), y + 5 + q() / 2); c.lineTo(x + L * 0.5, y + 4 + q() / 2); c.lineTo(x + L - 5 + q(), y + 6 + q() / 2); c.lineTo(x + L - 4 + q() / 2, y + 34 + q()); c.lineTo(x + L - 6 + q(), y + 59 + q() / 2); c.lineTo(x + L * 0.5, y + 61 + q() / 2); c.lineTo(x + 5 + q(), y + 59 + q() / 2); c.closePath(); c.fill(); for (let k = 0; k < 9; k++) { c.fillStyle = `rgba(${rnd() < 0.5 ? '40,38,32' : '165,160,146'},${rnd() * 0.16})`; c.fillRect(x + 8 + rnd() * (L - 22), y + 8 + rnd() * 44, 3 + rnd() * 14, 2 + rnd() * 7); } x += L; } }
}, true);
const board = () => canvas(1024, 640, (c, w, h) => {
  c.fillStyle = '#d9c06a'; c.fillRect(0, 0, w, h); c.strokeStyle = '#5a4312'; c.lineWidth = 14; c.strokeRect(22, 22, w - 44, h - 44); c.fillStyle = '#4a2a10'; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const [t, y, s] of [['NHÀ LÀM VIỆC CỦA BÁC SĨ', 150, 76], ['ALEXANDRE YERSIN', 280, 96], ["Dr. Alexandre Yersin's workplace", 440, 56]]) { c.font = `700 ${s}px "Times New Roman",Georgia,serif`; c.fillText(t, w / 2, y, w - 90); }
});
const label = () => canvas(512, 256, (c, w, h) => { c.fillStyle = '#8d8f8e'; c.fillRect(0, 0, w, h); c.fillStyle = '#23211d'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 52px "Times New Roman",serif'; c.fillText('BÁC SĨ', w / 2, 58); c.fillText('ALEXANDRE YERSIN', w / 2, 128, 470); c.fillText('1863 – 1943', w / 2, 200); });

export function buildHonBaSite(M, RAPIER, world) {
  const f = M.f, S = f.S, n = S.n - 1, [px, pz, , py] = f.pads[0];
  const T = new THREE.Vector2(S.x[n] - S.x[n - 3], S.z[n] - S.z[n - 3]).normalize(); // hướng xe đi vào sân
  const yaw = Math.atan2(-T.x, -T.y), site = new THREE.Group(); // +Z của khuôn viên quay ra phía đường
  site.name = 'Dinh_Hon_Ba'; site.position.set(px, py - 0.015, pz); site.rotation.y = yaw;
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const wood = std({ map: planks(), roughness: 0.86 }), beam = std({ color: 0x2b2420, roughness: 0.84 }), roof = std({ map: tin(), roughness: 0.62, metalness: 0.25, side: THREE.DoubleSide });
  const rock = std({ map: stone(), roughness: 0.95 }), slab = std({ map: paving(), roughness: 0.9 }), granite = std({ color: 0x8f9291, roughness: 0.55 }), bronze = std({ color: 0xaeb1ae, roughness: 0.62 });
  const door = std({ color: 0x4a3524, roughness: 0.7 }), glass = std({ color: 0x0c1012, roughness: 0.12, metalness: 0.1 }), white = std({ color: 0xd8d8d2, roughness: 0.55 });
  const globe = std({ color: 0xf3efe2, roughness: 0.4, emissive: 0xffd9a0, emissiveIntensity: 0 }), win = std({ color: 0x15100a, roughness: 0.3, emissive: 0xffb45e, emissiveIntensity: 0 });
  const bag = new Map(), O = new THREE.Object3D();
  // uv theo mét để ván, đá, tôn đúng cỡ
  const add = (mat, g, x, y, z, rx = 0, ry = 0, rz = 0, uvm = 0) => {
    if (uvm) { const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv; for (let i = 0; i < P.count; i++) { const ax = Math.abs(N.getX(i)), ay = Math.abs(N.getY(i)); U.setXY(i, (ax > 0.5 ? P.getZ(i) : P.getX(i)) / uvm, (ay > 0.5 ? P.getZ(i) : P.getY(i)) / uvm); } }
    O.position.set(x, y, z); O.rotation.set(rx, ry, rz); O.updateMatrix(); g = g.index ? g.toNonIndexed() : g; g.applyMatrix4(O.matrix); if (!bag.has(mat)) bag.set(mat, []); bag.get(mat).push(g);
  };
  const box = (mat, w, h, d, x, y, z, uvm = 0, rx = 0, ry = 0, rz = 0) => add(mat, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz, uvm);
  // thanh nối hai điểm
  const bar = (mat, a, b, t) => { const d = new THREE.Vector3().subVectors(b, a), L = d.length(), g = new THREE.BoxGeometry(t, t, L), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize()); g.applyQuaternion(q); add(mat, g, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  // ---- sân lát đá
  { const g = new THREE.CylinderGeometry(R_SLAB, R_SLAB + 0.4, 1.4, 72, 1), P = g.attributes.position, U = g.attributes.uv; for (let i = 0; i < P.count; i++) U.setXY(i, P.getX(i) / 7.5, P.getZ(i) / 7.5); add(slab, g, 0, -0.7, 0); }

  // ---- nhà: mặt trước hướng +Z, tâm lùi về cuối sân
  const hz = -13.5, W = 13, D = 6.6, F1 = 0.75, F2 = 3.95, EV = 7.05, VD = 2.3; // rộng, sâu, sàn 1, sàn 2, đầu tường, sâu hiên
  const z0 = hz - D / 2, z1 = hz + D / 2, zv = z1 + VD;
  box(rock, W + 1.4, 0.75, D + VD + 1.4, 0, 0.375, (z0 + zv) / 2, 2.2);
  for (let i = 0; i < 4; i++) box(rock, 3.2, 0.19 * (4 - i), 0.34, 0, 0.095 * (4 - i), zv + 0.85 + i * 0.32, 2.2);
  box(wood, W, EV - F1, D, 0, (EV + F1) / 2, hz, 3.2);
  // đầu hồi
  const RY = 8.75, rzTop = hz + 0.35, tri = new THREE.Shape([new THREE.Vector2(-D / 2, 0), new THREE.Vector2(D / 2, 0), new THREE.Vector2(-(rzTop - hz), RY - EV)]);
  for (const s of [-1, 1]) { const g = new THREE.ExtrudeGeometry(tri, { depth: 0.1, bevelEnabled: false }); add(wood, g, s * (W / 2 - 0.05) + (s > 0 ? -0.05 : -0.05), EV, hz, 0, Math.PI / 2, 0, 3.2); }
  // mái tôn hai dốc, vươn qua hiên
  const slope = (za, ya, zb, yb, w, x = 0, mat = roof) => { const L = Math.hypot(zb - za, yb - ya); add(mat, new THREE.BoxGeometry(w, 0.05, L), x, (ya + yb) / 2, (za + zb) / 2, -Math.atan2(yb - ya, zb - za), 0, 0, 1.0); };
  slope(rzTop, RY, zv + 0.75, EV - 0.02, W + 1.5); slope(z0 - 0.75, EV - 0.1, rzTop, RY, W + 1.5); box(beam, W + 1.5, 0.12, 0.3, 0, RY + 0.02, rzTop);
  for (let i = 0; i <= 8; i++) { const x = -W / 2 - 0.4 + i * (W + 0.8) / 8; bar(beam, V(x, RY - 0.12, rzTop), V(x, EV - 0.14, zv + 0.65), 0.1); }
  // hiên hai tầng: sàn, cột, lan can chữ X
  box(beam, W + 0.2, 0.16, VD + 0.1, 0, F2 - 0.08, z1 + VD / 2); box(wood, W + 0.2, 0.05, VD, 0, F1 + 0.025, z1 + VD / 2, 3.2);
  const nP = 7, xp = (i) => -W / 2 + 0.12 + i * (W - 0.24) / (nP - 1), top = EV + 0.28;
  for (let i = 0; i < nP; i++) box(beam, 0.17, top - F1, 0.17, xp(i), (top + F1) / 2, zv - 0.12);
  box(beam, W, 0.18, 0.16, 0, top, zv - 0.12); box(beam, W, 0.2, 0.18, 0, F2 - 0.2, zv - 0.12);
  const rail = (a, b, y) => { const t = 0.055; bar(beam, V(a.x, y + 0.95, a.z), V(b.x, y + 0.95, b.z), 0.09); bar(beam, V(a.x, y + 0.14, a.z), V(b.x, y + 0.14, b.z), 0.07); const m = V((a.x + b.x) / 2, 0, (a.z + b.z) / 2); for (const [p, q] of [[a, m], [m, b]]) { bar(beam, V(p.x, y + 0.14, p.z), V(q.x, y + 0.95, q.z), t); bar(beam, V(p.x, y + 0.95, p.z), V(q.x, y + 0.14, q.z), t); } bar(beam, V(m.x, y + 0.14, m.z), V(m.x, y + 0.95, m.z), t); };
  for (let i = 0; i < nP - 1; i++) { rail(V(xp(i), 0, zv - 0.12), V(xp(i + 1), 0, zv - 0.12), F2); if (i !== 2 && i !== 3) rail(V(xp(i), 0, zv - 0.12), V(xp(i + 1), 0, zv - 0.12), F1); }
  for (const y of [F1, F2]) for (const s of [-1, 1]) rail(V(s * (W / 2 - 0.12), 0, z1), V(s * (W / 2 - 0.12), 0, zv - 0.12), y);
  // cửa đi, cửa sổ hai tầng (cánh ván mở, kính tối, tối đến sáng đèn)
  for (const [y, xs] of [[F1, [-4.6, -2.2, 0, 2.2, 4.6]], [F2, [-4.6, -2.2, 0, 2.2, 4.6]]]) for (const x of xs) {
    const dr = x === 0 || (y === F2 && Math.abs(x) === 4.6), w = dr ? 1.3 : 1.0, h = dr ? 2.2 : 1.25, cy = dr ? y + h / 2 : y + 1.55;
    box(beam, w + 0.2, h + 0.18, 0.06, x, cy, z1 + 0.03); box(Math.abs(x) === 2.2 ? win : glass, w, h, 0.05, x, cy, z1 + 0.05); box(beam, 0.05, h, 0.06, x, cy, z1 + 0.07);
    for (const s of [-1, 1]) box(door, w / 2, h, 0.045, x + s * (w * 0.75 + 0.1), cy, z1 + 0.09, 0, 0, s * 0.14);
  }
  for (const s of [-1, 1]) for (const y of [F1, F2]) for (const z of [hz - 1.5, hz + 1.5]) { box(beam, 0.06, 1.35, 1.15, s * (W / 2 + 0.02), y + 1.55, z); box(glass, 0.06, 1.2, 0.95, s * (W / 2 + 0.04), y + 1.55, z); }
  // cầu thang gỗ trong hiên
  { const a = V(W / 2 - 0.9, F1, z1 + 1.0), b = V(W / 2 - 4.6, F2, z1 + 1.0); for (const dz of [-0.45, 0.45]) { bar(beam, V(a.x, a.y, a.z + dz), V(b.x, b.y, b.z + dz), 0.14); bar(beam, V(a.x, a.y + 0.9, a.z + dz), V(b.x, b.y + 0.9, b.z + dz), 0.06); } for (let i = 1; i < 15; i++) { const t = i / 15; box(door, 0.27, 0.04, 0.95, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z); } }
  // chái bên phải, mái một dốc
  const ax = W / 2 + 2.1; box(wood, 4.2, 3.1, 5.2, ax, F1 + 1.55, hz - 0.5, 3.2); add(roof, new THREE.BoxGeometry(4.9, 0.05, 5.9), ax + 0.1, F1 + 3.55, hz - 0.5, 0, 0, -0.2, 1.0); box(rock, 4.8, 0.75, 5.8, ax, 0.375, hz - 0.5, 2.2);
  box(beam, 0.95, 1.9, 0.08, ax, F1 + 0.95, hz + 2.12); box(door, 0.8, 1.8, 0.08, ax, F1 + 0.92, hz + 2.15);
  // cờ trên lan can tầng hai
  bar(white, V(-1.1, F2 + 0.5, zv - 0.1), V(-1.1, F2 + 2.7, zv + 0.9), 0.05);

  // ---- tượng bán thân bác sĩ Yersin trên bệ đá hoa cương
  const bz = -3.2; for (let i = 0; i < 3; i++) box(granite, 4.4 - i * 0.9, 0.17, 3.4 - i * 0.8, 0, 0.085 + i * 0.17, bz);
  box(granite, 1.5, 0.35, 1.3, 0, 0.68, bz); box(granite, 0.92, 1.55, 0.86, 0, 1.6, bz); box(granite, 1.08, 0.1, 1.0, 0, 2.42, bz);
  { const L = (p) => new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), 24);
    const chest = L([[0.0, 0], [0.24, 0.0], [0.30, 0.10], [0.36, 0.26], [0.35, 0.38], [0.24, 0.48], [0.115, 0.54], [0.10, 0.62]]); chest.scale(1.28, 1, 0.78); add(bronze, chest, 0, 2.47, bz);
    for (const s of [-1, 1]) box(bronze, 0.05, 0.3, 0.03, s * 0.075, 2.84, bz + 0.245, 0, -0.18, 0, s * 0.32); // ve áo
    const head = new THREE.SphereGeometry(0.155, 24, 18); { const P = head.attributes.position; for (let i = 0; i < P.count; i++) { let x = P.getX(i), y = P.getY(i), z = P.getZ(i); if (y < 0) { x *= 1 + y * 1.5; z *= 1 + y * 0.6; } if (z > 0.1 && Math.abs(x) < 0.03 && y < 0.03 && y > -0.05) z += 0.035; if (y < -0.075 && z > 0.02) z += 0.035; P.setXYZ(i, x * 0.84, y * 1.36, z * 1.06); } head.computeVertexNormals(); } add(bronze, head, 0, 3.27, bz + 0.02);
    { const hair = new THREE.SphereGeometry(0.158, 20, 12, 0, Math.PI * 2, 0, 1.45); hair.scale(0.9, 1.3, 1.08); add(bronze, hair, 0, 3.285, bz - 0.012); const beard = new THREE.SphereGeometry(0.085, 14, 10); beard.scale(0.95, 0.95, 0.7); add(bronze, beard, 0, 3.12, bz + 0.13); }
    box(bronze, 0.13, 0.03, 0.05, 0, 3.2, bz + 0.18); for (const s of [-1, 1]) { box(bronze, 0.09, 0.02, 0.04, s * 0.06, 3.325, bz + 0.155); add(bronze, new THREE.SphereGeometry(0.04, 8, 6).scale(0.5, 1.2, 0.8), s * 0.145, 3.26, bz + 0.01); } }

  // ---- biển vàng, đèn sân, ghế đá, tường đá thấp quanh sân
  for (const s of [-1, 1]) box(door, 0.1, 2.2, 0.1, -8.2 + s * 0.95, 1.1, -4.6, 0, 0, 0.35);
  const plate = new THREE.PlaneGeometry(2.3, 1.42), lab = new THREE.PlaneGeometry(0.8, 0.42);
  const lamps = [[-12, 8], [12, 8], [-13, -6], [13.6, -5]];
  for (const [x, z] of lamps) { add(beam, new THREE.CylinderGeometry(0.045, 0.07, 2.9, 8), x, 1.45, z); add(globe, new THREE.SphereGeometry(0.2, 16, 12), x, 3.05, z); }
  for (const [x, z, r] of [[-16, 3, 1.2], [16, 3, -1.2]]) { box(granite, 1.5, 0.09, 0.42, x, 0.46, z, 0, 0, r); for (const s of [-1, 1]) box(granite, 0.12, 0.42, 0.36, x + Math.cos(r) * s * 0.55, 0.21, z - Math.sin(r) * s * 0.55, 0, 0, r); }
  const wall = [], nw = 44, rw = R_SLAB - 0.35;
  for (let i = 0; i < nw; i++) { const a = (i + 0.5) / nw * Math.PI * 2, x = Math.sin(a) * rw, z = Math.cos(a) * rw; if (z > rw - 2.6) continue; const L = 2 * Math.PI * rw / nw + 0.06; box(rock, L, 0.62, 0.42, x, 0.31, z, 2.2, 0, a); box(granite, L, 0.07, 0.52, x, 0.655, z, 0, 0, a); wall.push([x, z, a, L]); }
  // ô tô vào sân qua khoảng hở 11 m ở phía đường

  for (const [mat, gs] of bag) {
    const g = mergeGeometries(gs.map((q) => { for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); return q; }), false);
    const m = new THREE.Mesh(g, mat); m.castShadow = mat !== slab && mat !== glass && mat !== win; m.receiveShadow = true; site.add(m);
  }
  const sheet = (g, map, x, y, z, ry) => { const m = new THREE.Mesh(g, std({ map, roughness: 0.6, side: THREE.DoubleSide })); m.position.set(x, y, z); m.rotation.y = ry; m.receiveShadow = true; site.add(m); return m; };
  sheet(plate, board(), -8.2, 1.75, -4.53, 0.35).position.x += 0.03; sheet(lab, label(), 0, 1.62, bz + 0.437, 0);
  const flagT = new THREE.TextureLoader().load('./assets/textures/Flag_VN.png'); flagT.colorSpace = THREE.SRGBColorSpace;
  const fg = new THREE.PlaneGeometry(1.35, 0.9, 10, 4); { const P = fg.attributes.position; for (let i = 0; i < P.count; i++) { const u = P.getX(i) + 0.675; P.setZ(i, Math.sin(u * 4.6) * 0.07 * u); P.setY(i, P.getY(i) - u * u * 0.09); } fg.computeVertexNormals(); }
  const flag = sheet(fg, flagT, -0.42, F2 + 2.18, zv + 0.68, 0.18); flag.castShadow = true;
  M.group.add(site); site.updateMatrixWorld(true);

  // ---- va chạm (toạ độ thế giới)
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(px + M.off.x, py - 0.015, pz + M.off.z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }));
  const col = (d) => world.createCollider(d, body), cub = (w, h, d, x, y, z, ry = 0) => col(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(ry / 2), z: 0, w: Math.cos(ry / 2) }).setFriction(0.8));
  col(RAPIER.ColliderDesc.cylinder(0.7, R_SLAB).setTranslation(0, -0.7, 0).setFriction(1));
  cub(W + 1.4, 0.75, D + VD + 1.4, 0, 0.375, (z0 + zv) / 2); cub(W, EV, D, 0, EV / 2, hz); cub(4.8, 3.8, 5.8, ax, 1.9, hz - 0.5);
  for (let i = 0; i < nP; i++) cub(0.17, top - F1, 0.17, xp(i), (top + F1) / 2, zv - 0.12);
  cub(3.2, 0.4, 1.3, 0, 0.2, zv + 1.3); cub(4.4, 0.17, 3.4, 0, 0.085, bz); cub(1.5, 2.5, 1.3, 0, 1.25, bz); cub(2.3, 2.4, 0.25, -8.2, 1.2, -4.6, 0.35);
  for (const [x, z] of lamps) cub(0.16, 3, 0.16, x, 1.5, z);
  for (const [x, z, a, L] of wall) cub(L, 0.7, 0.45, x, 0.35, z, a);
  M.site = { group: site, night: null, update(night, wet) { if (night !== this.night) { this.night = night; globe.emissiveIntensity = night ? 2.6 : 0; win.emissiveIntensity = night ? 1.1 : 0; } slab.roughness = 0.9 - 0.62 * wet; slab.color.setScalar(1 - 0.35 * wet); roof.roughness = 0.62 - 0.35 * wet; } };
  return M.site;
}
