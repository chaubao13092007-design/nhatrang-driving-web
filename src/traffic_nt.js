import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAYER_MAIN_ONLY } from './city_nt.js?v=20261220sq1';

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

// Độ cao mặt đường Cầu Trần Phú (khớp với nt_city.json)
function tranPhuY(z) {
  if (z > -2135 || z < -2540) return 0.0;
  const t = (-2135 - z) / 405;
  if (t < 0.35) return (t / 0.35) * 6.0;
  if (t > 0.65) return ((1 - t) / 0.35) * 6.0;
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
  // Thân xe sedan/SUV gọn đẹp (+Z là hướng mũi xe tiến tới!)
  const lower = new THREE.BoxGeometry(1.78, 0.62, 4.35);
  lower.translate(0, 0.64, 0);
  const roof = new THREE.BoxGeometry(1.52, 0.56, 2.25);
  roof.translate(0, 1.18, -0.18);
  const bodyGeo = mergeGeometries([toNI(lower), toNI(roof)], false);

  // Kính xe + 4 bánh tối
  const glass = new THREE.BoxGeometry(1.56, 0.44, 2.05);
  glass.translate(0, 1.16, -0.18);
  const wheels = [[-0.84, 1.32], [0.84, 1.32], [-0.84, -1.32], [0.84, -1.32]].map(([wx, wz]) => {
    const w = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 10);
    w.rotateZ(Math.PI * 0.5);
    w.translate(wx, 0.32, wz);
    return toNI(w);
  });
  const darkGeo = mergeGeometries([toNI(glass), ...wheels], false);

  // Cặp đèn pha trước (+Z) & đèn hậu đỏ (-Z)
  const hlL = new THREE.BoxGeometry(0.32, 0.14, 0.08); hlL.translate(-0.62, 0.68, 2.18);
  const hlR = new THREE.BoxGeometry(0.32, 0.14, 0.08); hlR.translate(0.62, 0.68, 2.18);
  const headGeo = mergeGeometries([toNI(hlL), toNI(hlR)], false);

  const tlL = new THREE.BoxGeometry(0.36, 0.14, 0.08); tlL.translate(-0.62, 0.72, -2.18);
  const tlR = new THREE.BoxGeometry(0.36, 0.14, 0.08); tlR.translate(0.62, 0.72, -2.18);
  const tailGeo = mergeGeometries([toNI(tlL), toNI(tlR)], false);

  return { bodyGeo, darkGeo, headGeo, tailGeo };
}

function makeMovingMotoGeos() {
  // Xe máy đang chạy + người lái đội mũ bảo hiểm (+Z là mũi xe!)
  const shield = new THREE.BoxGeometry(0.44, 0.55, 0.24); shield.translate(0, 0.65, 0.52);
  const tailBody = new THREE.BoxGeometry(0.40, 0.32, 0.90); tailBody.translate(0, 0.58, -0.22);
  // Áo khoác người lái (dùng chung màu đa dạng per-instance cho sinh động!)
  const jacket = new THREE.BoxGeometry(0.42, 0.58, 0.26); jacket.rotateX(0.18); jacket.translate(0, 1.24, -0.06);
  const bodyGeo = mergeGeometries([toNI(shield), toNI(tailBody), toNI(jacket)], false);

  const wf = new THREE.CylinderGeometry(0.26, 0.26, 0.12, 8); wf.rotateZ(Math.PI * 0.5); wf.translate(0, 0.26, 0.60);
  const wr = new THREE.CylinderGeometry(0.26, 0.26, 0.13, 8); wr.rotateZ(Math.PI * 0.5); wr.translate(0, 0.26, -0.58);
  const legs = new THREE.BoxGeometry(0.36, 0.44, 0.38); legs.translate(0, 0.82, 0.04);
  const helmet = new THREE.SphereGeometry(0.15, 8, 7); helmet.translate(0, 1.66, 0.02);
  const darkGeo = mergeGeometries([toNI(wf), toNI(wr), toNI(legs), toNI(helmet)], false);

  const head = new THREE.BoxGeometry(0.18, 0.12, 0.08); head.translate(0, 0.98, 0.64);
  const tail = new THREE.BoxGeometry(0.16, 0.10, 0.08); tail.translate(0, 0.72, -0.68);
  return { bodyGeo, darkGeo, headGeo: toNI(head), tailGeo: toNI(tail) };
}

function makePedGeos() {
  // Người đi bộ dạo biển (áo màu per-instance + quần tối + đầu)
  const torso = new THREE.BoxGeometry(0.40, 0.56, 0.22); torso.translate(0, 1.18, 0);
  const legL = new THREE.BoxGeometry(0.15, 0.78, 0.16); legL.translate(-0.10, 0.48, 0);
  const legR = new THREE.BoxGeometry(0.15, 0.78, 0.16); legR.translate(0.10, 0.48, 0);
  const head = new THREE.SphereGeometry(0.14, 8, 7); head.translate(0, 1.62, 0);
  return {
    shirtGeo: toNI(torso),
    pantsGeo: mergeGeometries([toNI(legL), toNI(legR)], false),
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

  // Tạo danh sách xe AI
  const cars = [];
  const motos = [];
  const carPalette = [
    0x16a34a, // Taxi Mai Linh xanh lá
    0xf8fafc, // Taxi Vinasun / sedan trắng
    0xe2e8f0, // Bạc
    0x1e293b, // Đen
    0xb91c1c, // Đỏ đô
    0x1d4ed8, // Xanh dương
    0x64748b, // Xám titan
    0x0284c7, // Xe du lịch xanh biển
  ];
  const motoPalette = [0xdc2626, 0x2563eb, 0xf8fafc, 0x16a34a, 0xeab308, 0x0f766e, 0xea580c, 0x7c3aed];

  const tpCarPaths = carPaths.slice(0, 2).map((it) => it.path);
  const cityCarPaths = carPaths.slice(2).map((it) => it.path);
  const tpMotoPaths = motoPaths.slice(0, 2).map((it) => it.path);
  const cityMotoPaths = motoPaths.slice(2).map((it) => it.path);

  // Phân bổ đều & sinh động trên trục chính Trần Phú (30 ô tô + 36 xe máy rải đều mỗi ~160 m hai chiều)
  // + 42 ô tô & 40 xe máy chạy trên các đại lộ nội đô (0 draw call tăng thêm vì vẫn dùng chung InstancedMesh!)
  const addCarsOn = (pool, count, seedOff, evenSpread = false) => {
    if (!pool.length) return;
    for (let i = 0; i < count; i++) {
      const path = pool[i % pool.length];
      const idxInPath = Math.floor(i / pool.length);
      const perPath = Math.max(1, Math.ceil(count / pool.length));
      const baseS = evenSpread
        ? ((idxInPath + 0.15 + h01(seedOff + i * 3.7) * 0.55) / perPath) * path.total
        : h01(seedOff + i * 13.7) * path.total;
      const isBus = evenSpread && i % 8 === 0 && path.total > 800;
      cars.push({
        path,
        s: baseS % path.total,
        speed: isBus ? 8.8 : (9.5 + h01(seedOff + i * 7.3) * 4.2),
        curSpeed: 10.0,
        sx: isBus ? 1.32 : 1.0,
        sy: isBus ? 1.72 : (0.96 + h01(seedOff + i * 3.1) * 0.16),
        sz: isBus ? 2.15 : 1.0,
        colorHex: isBus ? (i % 2 === 0 ? 0x0284c7 : 0xf1f5f9) : carPalette[(i + seedOff) % carPalette.length],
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
        ? ((idxInPath + 0.10 + h01(seedOff + i * 5.9) * 0.65) / perPath) * path.total
        : h01(seedOff + i * 19.3 + 5.1) * path.total;
      motos.push({
        path,
        s: baseS % path.total,
        speed: 7.8 + h01(seedOff + i * 11.9) * 3.8,
        curSpeed: 9.0,
        colorHex: motoPalette[(i + seedOff) % motoPalette.length],
        x: 0, y: 0, z: 0, yaw: 0, dx: 0, dz: 1,
      });
    }
  };

  addCarsOn(tpCarPaths, 30, 100, true);
  addCarsOn(cityCarPaths, 42, 300, false);
  addMotosOn(tpMotoPaths, 36, 500, true);
  addMotosOn(cityMotoPaths, 40, 700, false);

  // Người đi bộ dạo chơi quanh Quảng trường 2/4 & Tháp Trầm Hương
  const sqX = 15.2, sqZ = 138.0, sqYaw = 0.138;
  const cs = Math.cos(sqYaw), ss = Math.sin(sqYaw);
  const toSq = (lx, lz) => [sqX + lx * cs + lz * ss, sqZ - lx * ss + lz * cs];
  const peds = [];
  const shirtColors = [0xef4444, 0x3b82f6, 0xf59e0b, 0x10b981, 0xf8fafc, 0xec4899, 0x06b6d4, 0x8b5cf6];
  for (let i = 0; i < 24; i++) {
    const laneX = -13 + (i % 5) * 6.5;
    const z0 = -85 + h01(i * 4.7) * 145;
    const dir = i % 2 === 0 ? 1 : -1;
    peds.push({
      lx: laneX,
      lz: z0,
      minZ: -88,
      maxZ: 52,
      dir,
      speed: 1.05 + h01(i * 8.3) * 0.45,
      phase: h01(i * 15.1) * Math.PI * 2,
      colorHex: shirtColors[i % shirtColors.length],
    });
  }

  // Dựng InstancedMesh
  const carG = makeCarGeos();
  const motoG = makeMovingMotoGeos();
  const pedG = makePedGeos();

  const carBodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.30, metalness: 0.35 });
  const carDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.45 });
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
    m.frustumCulled = false; // xe di chuyển khắp thành phố
    m.layers.set(LAYER_MAIN_ONLY);
    group.add(m);
    return m;
  };

  const col = new THREE.Color();
  const imCarBody = mkIM(carG.bodyGeo, carBodyMat, cars.length, true);
  const imCarDark = mkIM(carG.darkGeo, carDarkMat, cars.length, false);
  const imCarHead = mkIM(carG.headGeo, headMat, cars.length, false);
  const imCarTail = mkIM(carG.tailGeo, tailMat, cars.length, false);
  for (let i = 0; i < cars.length; i++) {
    col.setHex(cars[i].colorHex);
    imCarBody.setColorAt(i, col);
  }
  if (cars.length) imCarBody.instanceColor.needsUpdate = true;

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
      // Giảm tốc/dừng lại nếu ngay phía trước có xe Vios của người chơi (tránh xuyên nhau!)
      let targetSpd = v.speed;
      if (playerPos) {
        const px = playerPos.x - v.x, pz = playerPos.z - v.z;
        const d2 = px * px + pz * pz;
        if (d2 < 225) { // trong 15 m
          const fwd = px * v.dx + pz * v.dz;
          const lat = Math.abs(-px * v.dz + pz * v.dx);
          if (fwd > -1.0 && fwd < 13.5 && lat < 3.2) {
            targetSpd = 0;
          }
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
      dummy.scale.set(c.sx, c.sy, c.sz);
      dummy.updateMatrix();
      imCarBody.setMatrixAt(i, dummy.matrix);
      imCarDark.setMatrixAt(i, dummy.matrix);
      imCarHead.setMatrixAt(i, dummy.matrix);
      imCarTail.setMatrixAt(i, dummy.matrix);
    }
    if (cars.length) {
      imCarBody.instanceMatrix.needsUpdate = true;
      imCarDark.instanceMatrix.needsUpdate = true;
      imCarHead.instanceMatrix.needsUpdate = true;
      imCarTail.instanceMatrix.needsUpdate = true;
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
      dummy.position.set(wx, yPlaza + bob, wz);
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
  stepVehicles(motos, 0, null);
  syncMatrices(0);

  return {
    group,
    stats: { cars: cars.length, motos: motos.length, peds: peds.length },
    setNight(isNight) {
      headMat.emissiveIntensity = isNight ? 2.8 : 0.0;
      tailMat.emissiveIntensity = isNight ? 2.4 : 0.12;
    },
    update(timeSec, playerPos) {
      const dt = lastT === null ? 0.016 : Math.min(0.08, Math.max(0, timeSec - lastT));
      lastT = timeSec;
      stepVehicles(cars, dt, playerPos);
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
