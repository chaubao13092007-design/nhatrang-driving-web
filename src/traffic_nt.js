import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAYER_MAIN_ONLY } from './city_nt.js?v=20261220aaa1';

// Hệ thống giao thông AI (ô tô, taxi Mai Linh/Vinasun, xe máy có người lái) & người đi bộ dạo Quảng trường 2/4
// - Toàn bộ bám 100% tim đường OSM thật (Trần Phú bắc/nam qua Cầu Trần Phú + các trục đường chính nội đô).
// - Dùng InstancedMesh hoàn toàn (~12 lệnh vẽ cho gần 100 thực thể chuyển động, 0 PointLight → giữ mượt 60 FPS).
// - Tự giảm tốc/nhường khi gần xe Toyota Vios của người chơi, tự bật đèn pha/đèn hậu ban đêm.

function toNI(g) {
  const r = g.index ? g.toNonIndexed() : g.clone();
  if (!r.attributes.normal) r.computeVertexNormals();
  if (!r.attributes.uv) r.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(r.attributes.position.count * 2), 2));
  g.dispose();
  return r;
}

function h01(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// Độ cao mặt đường Cầu Trần Phú (khớp chính xác 100% với bridgeY trong landmarks_nt.js: 0.64 m hai đầu → 6.0 m giữa nhịp!)
function tranPhuY(z) {
  if (z > -2141 || z < -2529) return 0.0;
  const t = (-2141 - z) / 388;
  if (t < 0.35) return 0.64 + (t / 0.35) * 5.36;
  if (t > 0.65) return 0.64 + ((1 - t) / 0.35) * 5.36;
  return 6.0;
}

// Tạo đường cong (polyline + bảng khoảng cách tích lũy) từ mảng điểm [x, z, y?]
function buildPath(pts) {
  if (!pts || pts.length < 2) return null;
  const dists = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    dists.push(total);
  }
  if (total < 60) return null;
  return { pts, dists, total };
}

function samplePath(path, s, out) {
  let d = s % path.total;
  if (d < 0) d += path.total;
  // Tìm kiếm nhị phân đoạn chứa d
  let lo = 0, hi = path.dists.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (path.dists[mid] <= d) lo = mid; else hi = mid - 1;
  }
  const a = path.pts[lo], b = path.pts[lo + 1];
  const segLen = Math.max(1e-4, path.dists[lo + 1] - path.dists[lo]);
  const u = (d - path.dists[lo]) / segLen;
  out.x = a[0] + (b[0] - a[0]) * u;
  out.z = a[1] + (b[1] - a[1]) * u;
  out.y = (a[2] || 0) + ((b[2] || 0) - (a[2] || 0)) * u;
  out.dx = (b[0] - a[0]) / segLen;
  out.dz = (b[1] - a[1]) / segLen;
  out.yaw = Math.atan2(out.dx, out.dz);
}

// Dịch song song một polyline sang bên phải theo pháp tuyến (offset > 0: phải; < 0: trái)
function offsetPolyline(rawPts, offsetFn, reverse = false, withBridgeY = false) {
  const src = reverse ? [...rawPts].reverse() : rawPts;
  const out = [];
  for (let i = 0; i < src.length; i++) {
    const prev = src[Math.max(0, i - 1)];
    const next = src[Math.min(src.length - 1, i + 1)];
    const dx = next[0] - prev[0], dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    // Vector sang phải theo chiều (dx, dz): (-dz/len, dx/len)
    const rx = -dz / len, rz = dx / len;
    const off = typeof offsetFn === 'function' ? offsetFn(src[i][0], src[i][1]) : offsetFn;
    const x = src[i][0] + rx * off;
    const z = src[i][1] + rz * off;
    const y = withBridgeY ? tranPhuY(z) : 0.0;
    out.push([x, z, y]);
  }
  return out;
}

function makeCarGeos() {
  // Sedan hiện đại / Taxi điện Xanh SM vuốt khí động học (ExtrudeGeometry + vát mép bevel, +Z = đầu xe!)
  const s = new THREE.Shape();
  s.moveTo(-2.14, 0.30);
  s.lineTo(2.14, 0.30);
  s.lineTo(2.24, 0.56);
  s.lineTo(2.14, 0.78);
  s.lineTo(1.12, 0.90);
  s.lineTo(0.46, 1.40);
  s.lineTo(-0.76, 1.42);
  s.lineTo(-1.48, 0.96);
  s.lineTo(-2.12, 0.92);
  s.lineTo(-2.22, 0.62);
  s.closePath();
  const bodyRaw = new THREE.ExtrudeGeometry(s, { depth: 1.66, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.055, bevelSegments: 2 });
  bodyRaw.translate(0, 0, -0.83);
  bodyRaw.rotateY(-Math.PI * 0.5); // +X -> +Z (mũi xe!)
  const mirL = new THREE.BoxGeometry(0.18, 0.10, 0.14); mirL.translate(-0.94, 0.92, 0.68);
  const mirR = new THREE.BoxGeometry(0.18, 0.10, 0.14); mirR.translate(0.94, 0.92, 0.68);
  const bodyGeo = mergeGeometries([toNI(bodyRaw), toNI(mirL), toNI(mirR)], false);

  // Kính chắn gió, kính hông, kính hậu đẩy ra ngoài mép vát bevel (+0.055 m) để KHÔNG bị thân xe che mất!
  const gs = new THREE.Shape();
  gs.moveTo(-1.46, 0.98);
  gs.lineTo(1.10, 0.93);
  gs.lineTo(0.45, 1.40);
  gs.lineTo(-0.75, 1.41);
  gs.closePath();
  const glassSide = new THREE.ExtrudeGeometry(gs, { depth: 1.82, bevelEnabled: false });
  glassSide.translate(0, 0, -0.91);
  glassSide.rotateY(-Math.PI * 0.5);
  const ws = new THREE.BoxGeometry(1.56, 0.06, 0.86); ws.rotateX(0.64); ws.translate(0, 1.19, 0.85);
  const rw = new THREE.BoxGeometry(1.52, 0.06, 0.90); rw.rotateX(-0.58); rw.translate(0, 1.22, -1.16);
  const grille = new THREE.BoxGeometry(1.08, 0.24, 0.08); grille.translate(0, 0.50, 2.29);
  const diffuser = new THREE.BoxGeometry(1.36, 0.14, 0.08); diffuser.translate(0, 0.36, -2.28);
  const wheels = [[-0.86, 1.34], [0.86, 1.34], [-0.86, -1.34], [0.86, -1.34]].map(([wx, wz]) => {
    const w = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 14);
    w.rotateZ(Math.PI * 0.5);
    w.translate(wx, 0.32, wz);
    return toNI(w);
  });
  const darkGeo = mergeGeometries([toNI(glassSide), toNI(ws), toNI(rw), toNI(grille), toNI(diffuser), ...wheels], false);

  // Mâm hợp kim sáng bóng + nẹp crôm lưới tản nhiệt + biển số trước/sau
  const rimParts = [[-0.99, 1.34], [0.99, 1.34], [-0.99, -1.34], [0.99, -1.34]].map(([wx, wz]) => {
    const r = new THREE.CylinderGeometry(0.20, 0.20, 0.03, 10);
    r.rotateZ(Math.PI * 0.5);
    r.translate(wx, 0.32, wz);
    return toNI(r);
  });
  const chrBar = new THREE.BoxGeometry(1.12, 0.04, 0.06); chrBar.translate(0, 0.62, 2.31);
  const plateF = new THREE.BoxGeometry(0.46, 0.12, 0.03); plateF.translate(0, 0.44, 2.32);
  const plateR = new THREE.BoxGeometry(0.46, 0.12, 0.03); plateR.translate(0, 0.64, -2.30);
  const trimGeo = mergeGeometries([...rimParts, toNI(chrBar), toNI(plateF), toNI(plateR)], false);

  const hlL = new THREE.BoxGeometry(0.34, 0.12, 0.08); hlL.translate(-0.62, 0.68, 2.30);
  const hlR = new THREE.BoxGeometry(0.34, 0.12, 0.08); hlR.translate(0.62, 0.68, 2.30);
  const headGeo = mergeGeometries([toNI(hlL), toNI(hlR)], false);

  const tlL = new THREE.BoxGeometry(0.46, 0.14, 0.08); tlL.translate(-0.62, 0.72, -2.29);
  const tlR = new THREE.BoxGeometry(0.46, 0.14, 0.08); tlR.translate(0.62, 0.72, -2.29);
  const tailGeo = mergeGeometries([toNI(tlL), toNI(tlR)], false);

  return { bodyGeo, darkGeo, trimGeo, headGeo, tailGeo };
}

function makeBusGeos() {
  // Xe khách du lịch 45 chỗ Nha Trang: mũi cong vát khí động học, kính toàn cảnh & cụm điều hòa nóc!
  const bs = new THREE.Shape();
  bs.moveTo(-4.68, 0.50);
  bs.lineTo(4.62, 0.50);
  bs.lineTo(4.84, 0.90);
  bs.lineTo(4.82, 2.65);
  bs.lineTo(4.42, 3.16);
  bs.lineTo(-4.62, 3.18);
  bs.lineTo(-4.80, 2.95);
  bs.lineTo(-4.80, 0.80);
  bs.closePath();
  const busRaw = new THREE.ExtrudeGeometry(bs, { depth: 2.34, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 2 });
  busRaw.translate(0, 0, -1.17);
  busRaw.rotateY(-Math.PI * 0.5);
  const acUnit = new THREE.BoxGeometry(1.48, 0.28, 3.2); acUnit.translate(0, 3.30, -0.4);
  const mirL = new THREE.BoxGeometry(0.18, 0.42, 0.22); mirL.translate(-1.32, 2.25, 4.78);
  const mirR = new THREE.BoxGeometry(0.18, 0.42, 0.22); mirR.translate(1.32, 2.25, 4.78);
  const bodyGeo = mergeGeometries([toNI(busRaw), toNI(acUnit), toNI(mirL), toNI(mirR)], false);

  const sideWin = new THREE.BoxGeometry(2.58, 1.04, 8.75); sideWin.translate(0, 2.18, -0.08);
  const frontWin = new THREE.BoxGeometry(2.30, 1.38, 0.14); frontWin.rotateX(-0.08); frontWin.translate(0, 2.16, 4.92);
  const rearWin = new THREE.BoxGeometry(2.08, 0.86, 0.12); rearWin.translate(0, 2.36, -4.90);
  const wheels = [[-1.18, 2.85], [1.18, 2.85], [-1.18, -2.65], [1.18, -2.65]].map(([wx, wz]) => {
    const w = new THREE.CylinderGeometry(0.46, 0.46, 0.30, 14);
    w.rotateZ(Math.PI * 0.5);
    w.translate(wx, 0.46, wz);
    return toNI(w);
  });
  const darkGeo = mergeGeometries([toNI(sideWin), toNI(frontWin), toNI(rearWin), ...wheels], false);

  const rimParts = [[-1.34, 2.85], [1.34, 2.85], [-1.34, -2.65], [1.34, -2.65]].map(([wx, wz]) => {
    const r = new THREE.CylinderGeometry(0.28, 0.28, 0.04, 10);
    r.rotateZ(Math.PI * 0.5);
    r.translate(wx, 0.46, wz);
    return toNI(r);
  });
  const grille = new THREE.BoxGeometry(1.56, 0.24, 0.08); grille.translate(0, 0.96, 4.90);
  const plateF = new THREE.BoxGeometry(0.56, 0.14, 0.03); plateF.translate(0, 0.64, 4.92);
  const plateR = new THREE.BoxGeometry(0.56, 0.14, 0.03); plateR.translate(0, 0.72, -4.88);
  const trimGeo = mergeGeometries([...rimParts, toNI(grille), toNI(plateF), toNI(plateR)], false);

  const hlL = new THREE.BoxGeometry(0.46, 0.18, 0.08); hlL.translate(-0.88, 0.88, 4.90);
  const hlR = new THREE.BoxGeometry(0.46, 0.18, 0.08); hlR.translate(0.88, 0.88, 4.90);
  const headGeo = mergeGeometries([toNI(hlL), toNI(hlR)], false);

  const tlL = new THREE.BoxGeometry(0.28, 0.52, 0.08); tlL.translate(-0.96, 1.15, -4.86);
  const tlR = new THREE.BoxGeometry(0.28, 0.52, 0.08); tlR.translate(0.96, 1.15, -4.86);
  const tailGeo = mergeGeometries([toNI(tlL), toNI(tlR)], false);

  return { bodyGeo, darkGeo, trimGeo, headGeo, tailGeo };
}

function makeMovingMotoGeos() {
  // Xe máy tay ga thon gọn + người lái ngồi tự nhiên vươn 2 tay nắm ghi-đông & mũ bảo hiểm có kính!
  const shield = new THREE.CylinderGeometry(0.21, 0.26, 0.60, 8);
  shield.scale(1.05, 1.0, 0.65); shield.rotateX(-0.24); shield.translate(0, 0.66, 0.52);
  const tailBody = new THREE.BoxGeometry(0.36, 0.28, 0.88); tailBody.translate(0, 0.56, -0.24);
  const headCowling = new THREE.BoxGeometry(0.28, 0.16, 0.22); headCowling.translate(0, 1.00, 0.44);
  // Người lái: thân áo khoác hơi nghiêng trước ngồi chắc trên yên + 2 cánh tay vươn tới ghi-đông
  const torso = new THREE.CylinderGeometry(0.18, 0.21, 0.58, 8);
  torso.scale(1.18, 1.0, 0.74); torso.rotateX(0.22); torso.translate(0, 1.12, -0.08);
  const armL = new THREE.CylinderGeometry(0.055, 0.048, 0.54, 6);
  armL.rotateX(1.06); armL.rotateZ(-0.18); armL.translate(-0.24, 1.14, 0.20);
  const armR = new THREE.CylinderGeometry(0.055, 0.048, 0.54, 6);
  armR.rotateX(1.06); armR.rotateZ(0.18); armR.translate(0.24, 1.14, 0.20);
  const bodyGeo = mergeGeometries([toNI(shield), toNI(tailBody), toNI(headCowling), toNI(torso), toNI(armL), toNI(armR)], false);

  const wf = new THREE.CylinderGeometry(0.26, 0.26, 0.11, 10); wf.rotateZ(Math.PI * 0.5); wf.translate(0, 0.26, 0.60);
  const wr = new THREE.CylinderGeometry(0.26, 0.26, 0.12, 10); wr.rotateZ(Math.PI * 0.5); wr.translate(0, 0.26, -0.58);
  const handle = new THREE.CylinderGeometry(0.02, 0.02, 0.70, 6); handle.rotateZ(Math.PI * 0.5); handle.translate(0, 1.02, 0.42);
  const legL = new THREE.CylinderGeometry(0.085, 0.072, 0.58, 6); legL.rotateX(-0.32); legL.translate(-0.16, 0.70, 0.16);
  const legR = new THREE.CylinderGeometry(0.085, 0.072, 0.58, 6); legR.rotateX(-0.32); legR.translate(0.16, 0.70, 0.16);
  const helmet = new THREE.SphereGeometry(0.155, 10, 8); helmet.scale(0.95, 1.02, 1.08); helmet.translate(0, 1.54, 0.02);
  const visor = new THREE.BoxGeometry(0.22, 0.09, 0.10); visor.translate(0, 1.52, 0.14);
  const darkGeo = mergeGeometries([toNI(wf), toNI(wr), toNI(handle), toNI(legL), toNI(legR), toNI(helmet), toNI(visor)], false);

  const head = new THREE.BoxGeometry(0.18, 0.11, 0.08); head.translate(0, 0.98, 0.58);
  const tail = new THREE.BoxGeometry(0.16, 0.09, 0.08); tail.translate(0, 0.68, -0.68);
  return { bodyGeo, darkGeo, headGeo: toNI(head), tailGeo: toNI(tail) };
}

function makePedGeos() {
  // Người đi bộ tỉ lệ cân đối: vai thon, cánh tay tự nhiên, quần dài + giày & tóc gọn
  const torso = new THREE.CylinderGeometry(0.19, 0.16, 0.54, 8);
  torso.scale(1.15, 1.0, 0.68); torso.translate(0, 1.18, 0);
  const armL = new THREE.CylinderGeometry(0.052, 0.044, 0.50, 6); armL.rotateZ(0.12); armL.translate(-0.24, 1.14, 0);
  const armR = new THREE.CylinderGeometry(0.052, 0.044, 0.50, 6); armR.rotateZ(-0.12); armR.translate(0.24, 1.14, 0);
  const legL = new THREE.CylinderGeometry(0.072, 0.056, 0.80, 6); legL.translate(-0.10, 0.44, 0);
  const legR = new THREE.CylinderGeometry(0.072, 0.056, 0.80, 6); legR.translate(0.10, 0.44, 0);
  const shoeL = new THREE.BoxGeometry(0.10, 0.08, 0.22); shoeL.translate(-0.10, 0.04, 0.04);
  const shoeR = new THREE.BoxGeometry(0.10, 0.08, 0.22); shoeR.translate(0.10, 0.04, 0.04);
  const head = new THREE.SphereGeometry(0.132, 10, 8); head.scale(0.95, 1.08, 0.98); head.translate(0, 1.60, 0);
  return {
    shirtGeo: mergeGeometries([toNI(torso), toNI(armL), toNI(armR)], false),
    pantsGeo: mergeGeometries([toNI(legL), toNI(legR), toNI(shoeL), toNI(shoeR)], false),
    headGeo: toNI(head),
  };
}

export function buildNhaTrangTraffic({ parent, cityData, yPlaza = 0.15 }) {
  const group = new THREE.Group();
  group.name = 'NT_Traffic_And_Peds';
  parent.add(group);

  const carPaths = [];
  const motoPaths = [];

  // 1) Trục đường biển Trần Phú (cả 2 chiều Bắc & Nam — vượt cả Cầu Trần Phú!)
  const tpRaw = cityData?.route_tran_phu_north || [];
  if (tpRaw.length > 20) {
    // Chiều Bắc (làn Đông): ô tô đi làn trong (-0.4 m), xe máy đi sát lề phải (+2.4 m)
    const tpNorthCar = buildPath(offsetPolyline(tpRaw, -0.4, false, true));
    const tpNorthMoto = buildPath(offsetPolyline(tpRaw, 2.4, false, true));
    // Chiều Nam (làn Tây đối diện dải phân cách): lệch sang trái (-12.5 m trên đất liền, -9.6 m trên Cầu Trần Phú)
    // Khi reverse = true, hướng tiến ngược lại nên offset DƯƠNG = sang phải chiều đi Nam (= phía Tây)!
    const tpSouthCar = buildPath(offsetPolyline(tpRaw, (_x, z) => (z < -2120 ? 9.2 : 12.2), true, true));
    const tpSouthMoto = buildPath(offsetPolyline(tpRaw, (_x, z) => (z < -2120 ? 11.2 : 14.8), true, true));
    if (tpNorthCar) carPaths.push({ path: tpNorthCar, weight: 3 });
    if (tpSouthCar) carPaths.push({ path: tpSouthCar, weight: 3 });
    if (tpNorthMoto) motoPaths.push({ path: tpNorthMoto, weight: 3 });
    if (tpSouthMoto) motoPaths.push({ path: tpSouthMoto, weight: 3 });
  }

  // 2) Các đại lộ & phố lớn nội đô Nha Trang từ road_names
  const rn = cityData?.road_names || {};
  const aveNames = ['Phạm Văn Đồng', '2 Tháng 4', 'Lê Hồng Phong', 'Lê Thánh Tôn', 'Nguyễn Thị Minh Khai', 'Thái Nguyên', '23 Tháng 10'];
  for (const name of aveNames) {
    const segs = rn[name];
    if (!Array.isArray(segs)) continue;
    for (const poly of segs) {
      if (!Array.isArray(poly) || poly.length < 4) continue;
      let len = 0;
      for (let i = 1; i < poly.length; i++) len += Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]);
      if (len < 190) continue;
      const pFwdC = buildPath(offsetPolyline(poly, 2.2, false, false));
      const pRevC = buildPath(offsetPolyline(poly, 2.2, true, false));
      const pFwdM = buildPath(offsetPolyline(poly, 3.8, false, false));
      const pRevM = buildPath(offsetPolyline(poly, 3.8, true, false));
      if (pFwdC) carPaths.push({ path: pFwdC, weight: 1 });
      if (pRevC) carPaths.push({ path: pRevC, weight: 1 });
      if (pFwdM) motoPaths.push({ path: pFwdM, weight: 1 });
      if (pRevM) motoPaths.push({ path: pRevM, weight: 1 });
    }
  }

  // Tạo danh sách xe AI (tách riêng đội xe khách du lịch 45 chỗ thay vì kéo giãn sedan!)
  const cars = [];
  const buses = [];
  const motos = [];
  const carPalette = [
    0x00b4c8, // Taxi điện Xanh SM (2025+)
    0x16a34a, // Taxi Mai Linh xanh lá
    0xf8fafc, // Taxi Vinasun / sedan trắng
    0x00b4c8, // Taxi điện Xanh SM (phổ biến trên Trần Phú & nội đô)
    0xe2e8f0, // Bạc
    0x1e293b, // Đen
    0xb91c1c, // Đỏ đô
    0x1d4ed8, // Xanh dương
    0x64748b, // Xám titan
    0xd97706, // Taxi vàng
  ];
  const busPalette = [0xf8fafc, 0x0284c7, 0x0ea5e9, 0xe2e8f0, 0xdc2626];
  const motoPalette = [0xdc2626, 0x2563eb, 0xf8fafc, 0x16a34a, 0xeab308, 0x0f766e, 0xea580c, 0x7c3aed];

  const tpCarPaths = carPaths.slice(0, 2).map((it) => it.path);
  const cityCarPaths = carPaths.slice(2).map((it) => it.path);
  const tpMotoPaths = motoPaths.slice(0, 2).map((it) => it.path);
  const cityMotoPaths = motoPaths.slice(2).map((it) => it.path);

  // Tăng mật độ giao thông sống động quanh Trần Phú (56 ô tô + 10 xe khách du lịch + 68 xe máy hai chiều!)
  const addCarsOn = (pool, count, seedOff, evenSpread = false) => {
    if (!pool.length) return;
    for (let i = 0; i < count; i++) {
      const path = pool[i % pool.length];
      const idxInPath = Math.floor(i / pool.length);
      const perPath = Math.max(1, Math.ceil(count / pool.length));
      const baseS = evenSpread
        ? ((idxInPath + 0.12 + h01(seedOff + i * 3.7) * 0.65) / perPath) * path.total
        : h01(seedOff + i * 13.7) * path.total;
      cars.push({
        path,
        s: baseS % path.total,
        speed: 9.2 + h01(seedOff + i * 7.3) * 4.5,
        curSpeed: 10.0,
        sx: 1.0,
        sy: 0.96 + h01(seedOff + i * 3.1) * 0.18,
        sz: 1.0,
        colorHex: carPalette[(i + seedOff) % carPalette.length],
        x: 0, y: 0, z: 0, yaw: 0, dx: 0, dz: 1,
      });
    }
  };
  const addBusesOn = (pool, count, seedOff) => {
    if (!pool.length) return;
    for (let i = 0; i < count; i++) {
      const path = pool[i % pool.length];
      const idxInPath = Math.floor(i / pool.length);
      const perPath = Math.max(1, Math.ceil(count / pool.length));
      buses.push({
        path,
        s: (((idxInPath + 0.35) / perPath) * path.total) % path.total,
        speed: 8.2 + h01(seedOff + i * 4.1) * 1.6,
        curSpeed: 8.5,
        colorHex: busPalette[i % busPalette.length],
        x: 0, y: 0, z: 0, yaw: 0, dx: 0, dz: 1,
      });
    }
  };
  const addMotosOn = (pool, count, seedOff, evenSpread = false) => {
    if (!pool.length) return;
    for (let i = 0; i < count; i++) {
      const path = pool[i % pool.length];
      const idxInPath = Math.floor(i / pool.length);
      const perPath = Math.max(1, Math.ceil(count / pool.length));
      const baseS = evenSpread
        ? ((idxInPath + 0.08 + h01(seedOff + i * 5.9) * 0.72) / perPath) * path.total
        : h01(seedOff + i * 19.3 + 5.1) * path.total;
      motos.push({
        path,
        s: baseS % path.total,
        speed: 7.5 + h01(seedOff + i * 11.9) * 4.0,
        curSpeed: 9.0,
        colorHex: motoPalette[(i + seedOff) % motoPalette.length],
        x: 0, y: 0, z: 0, yaw: 0, dx: 0, dz: 1,
      });
    }
  };

  addCarsOn(tpCarPaths, 56, 100, true);
  addBusesOn(tpCarPaths, 10, 200);
  addCarsOn(cityCarPaths, 44, 300, false);
  addMotosOn(tpMotoPaths, 68, 500, true);
  addMotosOn(cityMotoPaths, 44, 700, false);

  // Người đi bộ dạo Quảng trường 2/4, sân Tháp Trầm Hương & du khách tản bộ trên bãi biển Nha Trang (54 người!)
  const sqX = 15.2, sqZ = 140.0, sqYaw = 0.138;
  const cs = Math.cos(sqYaw), ss = Math.sin(sqYaw);
  const toSq = (lx, lz) => [sqX + lx * cs + lz * ss, sqZ - lx * ss + lz * cs];
  const peds = [];
  const shirtColors = [0xef4444, 0x3b82f6, 0xf59e0b, 0x10b981, 0xf8fafc, 0xec4899, 0x06b6d4, 0x8b5cf6];
  for (let i = 0; i < 34; i++) {
    // Giữ người đi bộ hoàn toàn ngoài bệ Đài Cột Cờ (lx=7.5±6.5, lz=42±6.5) & tránh sân khấu cuối Nam
    const lanes = [-14.5, -9.2, -4.0, 0.2, 16.2];
    const laneX = lanes[i % lanes.length];
    const z0 = -90 + h01(i * 4.7) * 140;
    peds.push({
      lx: laneX,
      lz: z0,
      minZ: -92,
      maxZ: laneX > 1 ? 30 : 62,
      yBase: yPlaza,
      dir: i % 2 === 0 ? 1 : -1,
      speed: 1.0 + h01(i * 8.3) * 0.45,
      phase: h01(i * 15.1) * Math.PI * 2,
      colorHex: shirtColors[i % shirtColors.length],
    });
  }
  // 20 du khách đi dạo dọc bãi cát biển & mép sóng (y = 0.0)
  for (let i = 0; i < 20; i++) {
    const beachX = 28 + h01(i * 6.3) * 26;
    const z0 = -150 + h01(i * 9.1) * 320;
    peds.push({
      lx: beachX,
      lz: z0,
      minZ: -160,
      maxZ: 170,
      yBase: 0.0,
      dir: i % 2 === 0 ? 1 : -1,
      speed: 0.85 + h01(i * 5.7) * 0.35,
      phase: h01(i * 11.4) * Math.PI * 2,
      colorHex: shirtColors[(i + 3) % shirtColors.length],
    });
  }

  // Dựng InstancedMesh
  const carG = makeCarGeos();
  const busG = makeBusGeos();
  const motoG = makeMovingMotoGeos();
  const pedG = makePedGeos();

  const carBodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.22, metalness: 0.45,
    clearcoat: 0.92, clearcoatRoughness: 0.10, envMapIntensity: 1.35,
  });
  const carDarkMat = new THREE.MeshStandardMaterial({
    color: 0x101824, roughness: 0.08, metalness: 0.65, envMapIntensity: 1.5,
  });
  const carTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd8e0e8, roughness: 0.22, metalness: 0.85,
  });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff8dc, emissive: 0xfff3c4, emissiveIntensity: 0.0, roughness: 0.2 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0xff2222, emissiveIntensity: 0.0, roughness: 0.25 });

  const motoBodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.22 });
  const motoDarkMat = new THREE.MeshStandardMaterial({ color: 0x1f242c, roughness: 0.78 });

  const pedShirtMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
  const pedPantsMat = new THREE.MeshStandardMaterial({ color: 0x263240, roughness: 0.88 });
  const pedHeadMat = new THREE.MeshStandardMaterial({ color: 0xdfb18c, roughness: 0.75 });

  const mkIM = (geo, mat, count, cast = false) => {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
    m.count = count;
    m.castShadow = cast;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.layers.set(LAYER_MAIN_ONLY);
    group.add(m);
    return m;
  };

  const col = new THREE.Color();
  const imCarBody = mkIM(carG.bodyGeo, carBodyMat, cars.length, true);
  const imCarDark = mkIM(carG.darkGeo, carDarkMat, cars.length, false);
  const imCarTrim = mkIM(carG.trimGeo, carTrimMat, cars.length, false);
  const imCarHead = mkIM(carG.headGeo, headMat, cars.length, false);
  const imCarTail = mkIM(carG.tailGeo, tailMat, cars.length, false);
  for (let i = 0; i < cars.length; i++) {
    col.setHex(cars[i].colorHex);
    imCarBody.setColorAt(i, col);
  }
  if (cars.length) imCarBody.instanceColor.needsUpdate = true;

  const imBusBody = mkIM(busG.bodyGeo, carBodyMat, buses.length, true);
  const imBusDark = mkIM(busG.darkGeo, carDarkMat, buses.length, false);
  const imBusTrim = mkIM(busG.trimGeo, carTrimMat, buses.length, false);
  const imBusHead = mkIM(busG.headGeo, headMat, buses.length, false);
  const imBusTail = mkIM(busG.tailGeo, tailMat, buses.length, false);
  for (let i = 0; i < buses.length; i++) {
    col.setHex(buses[i].colorHex);
    imBusBody.setColorAt(i, col);
  }
  if (buses.length) imBusBody.instanceColor.needsUpdate = true;

  const imMotoBody = mkIM(motoG.bodyGeo, motoBodyMat, motos.length, false);
  const imMotoDark = mkIM(motoG.darkGeo, motoDarkMat, motos.length, false);
  const imMotoHead = mkIM(motoG.headGeo, headMat, motos.length, false);
  const imMotoTail = mkIM(motoG.tailGeo, tailMat, motos.length, false);
  for (let i = 0; i < motos.length; i++) {
    col.setHex(motos[i].colorHex);
    imMotoBody.setColorAt(i, col);
  }
  if (motos.length) imMotoBody.instanceColor.needsUpdate = true;

  const imPedShirt = mkIM(pedG.shirtGeo, pedShirtMat, peds.length, false);
  const imPedPants = mkIM(pedG.pantsGeo, pedPantsMat, peds.length, false);
  const imPedHead = mkIM(pedG.headGeo, pedHeadMat, peds.length, false);
  for (let i = 0; i < peds.length; i++) {
    col.setHex(peds[i].colorHex);
    imPedShirt.setColorAt(i, col);
  }
  if (peds.length) imPedShirt.instanceColor.needsUpdate = true;

  const dummy = new THREE.Object3D();
  const smp = { x: 0, y: 0, z: 0, yaw: 0, dx: 0, dz: 1 };
  let lastT = null;

  function stepVehicles(list, dt, playerPos) {
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      let targetSpd = v.speed;
      // 1) Giảm tốc/dừng lại nếu ngay phía trước có xe Vios của người chơi
      if (playerPos) {
        const px = playerPos.x - v.x, pz = playerPos.z - v.z;
        const d2 = px * px + pz * pz;
        if (d2 < 225) {
          const fwd = px * v.dx + pz * v.dz;
          const lat = Math.abs(-px * v.dz + pz * v.dx);
          if (fwd > -1.0 && fwd < 13.5 && lat < 3.2) {
            targetSpd = 0;
          }
        }
      }
      // 2) Giữ khoảng cách giữa xe AI với xe AI cùng tuyến (hết dồn chồng ghost!)
      for (let j = 0; j < list.length; j++) {
        if (j === i || list[j].path !== v.path) continue;
        let ds = list[j].s - v.s;
        if (ds < 0) ds += v.path.total;
        if (ds > 0 && ds < 11.5) {
          targetSpd = Math.min(targetSpd, ds < 6.5 ? 0 : list[j].curSpeed * 0.85);
        }
      }
      v.curSpeed += (targetSpd - v.curSpeed) * Math.min(1, dt * 4.5);
      v.s = (v.s + v.curSpeed * dt) % v.path.total;
      samplePath(v.path, v.s, smp);
      v.x = smp.x; v.y = smp.y; v.z = smp.z; v.yaw = smp.yaw; v.dx = smp.dx; v.dz = smp.dz;
    }
  }

  function syncMatrices(timeSec) {
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(0, c.yaw, 0);
      // Không kéo giãn trục Y lên bánh xe của imCarDark (hết lỗi bánh elip!)
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      imCarBody.setMatrixAt(i, dummy.matrix);
      imCarDark.setMatrixAt(i, dummy.matrix);
      imCarTrim.setMatrixAt(i, dummy.matrix);
      imCarHead.setMatrixAt(i, dummy.matrix);
      imCarTail.setMatrixAt(i, dummy.matrix);
    }
    if (cars.length) {
      imCarBody.instanceMatrix.needsUpdate = true;
      imCarDark.instanceMatrix.needsUpdate = true;
      imCarTrim.instanceMatrix.needsUpdate = true;
      imCarHead.instanceMatrix.needsUpdate = true;
      imCarTail.instanceMatrix.needsUpdate = true;
    }

    for (let i = 0; i < buses.length; i++) {
      const b = buses[i];
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, b.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      imBusBody.setMatrixAt(i, dummy.matrix);
      imBusDark.setMatrixAt(i, dummy.matrix);
      imBusTrim.setMatrixAt(i, dummy.matrix);
      imBusHead.setMatrixAt(i, dummy.matrix);
      imBusTail.setMatrixAt(i, dummy.matrix);
    }
    if (buses.length) {
      imBusBody.instanceMatrix.needsUpdate = true;
      imBusDark.instanceMatrix.needsUpdate = true;
      imBusTrim.instanceMatrix.needsUpdate = true;
      imBusHead.instanceMatrix.needsUpdate = true;
      imBusTail.instanceMatrix.needsUpdate = true;
    }

    for (let i = 0; i < motos.length; i++) {
      const m = motos[i];
      dummy.position.set(m.x, m.y, m.z);
      dummy.rotation.set(0, m.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      imMotoBody.setMatrixAt(i, dummy.matrix);
      imMotoDark.setMatrixAt(i, dummy.matrix);
      imMotoHead.setMatrixAt(i, dummy.matrix);
      imMotoTail.setMatrixAt(i, dummy.matrix);
    }
    if (motos.length) {
      imMotoBody.instanceMatrix.needsUpdate = true;
      imMotoDark.instanceMatrix.needsUpdate = true;
      imMotoHead.instanceMatrix.needsUpdate = true;
      imMotoTail.instanceMatrix.needsUpdate = true;
    }

    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      const [wx, wz] = toSq(p.lx, p.lz);
      const bob = Math.abs(Math.sin(timeSec * 5.2 + p.phase)) * 0.055;
      dummy.position.set(wx, p.yBase + bob, wz);
      dummy.rotation.set(0, sqYaw + (p.dir > 0 ? 0 : Math.PI), 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      imPedShirt.setMatrixAt(i, dummy.matrix);
      imPedPants.setMatrixAt(i, dummy.matrix);
      imPedHead.setMatrixAt(i, dummy.matrix);
    }
    if (peds.length) {
      imPedShirt.instanceMatrix.needsUpdate = true;
      imPedPants.instanceMatrix.needsUpdate = true;
      imPedHead.instanceMatrix.needsUpdate = true;
    }
  }

  // Khởi tạo vị trí khung hình đầu tiên
  stepVehicles(cars, 0, null);
  stepVehicles(buses, 0, null);
  stepVehicles(motos, 0, null);
  syncMatrices(0);

  return {
    group,
    stats: { cars: cars.length, buses: buses.length, motos: motos.length, peds: peds.length },
    setNight(isNight) {
      headMat.emissiveIntensity = isNight ? 2.8 : 0.0;
      tailMat.emissiveIntensity = isNight ? 2.4 : 0.12;
    },
    update(timeSec, playerPos) {
      const dt = lastT === null ? 0.016 : Math.min(0.08, Math.max(0, timeSec - lastT));
      lastT = timeSec;
      stepVehicles(cars, dt, playerPos);
      stepVehicles(buses, dt, playerPos);
      stepVehicles(motos, dt, playerPos);
      for (let i = 0; i < peds.length; i++) {
        const p = peds[i];
        p.lz += p.dir * p.speed * dt;
        if (p.lz > p.maxZ) { p.lz = p.maxZ; p.dir = -1; }
        else if (p.lz < p.minZ) { p.lz = p.minZ; p.dir = 1; }
      }
      syncMatrices(timeSec);
    },
  };
}
