import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAYER_MAIN_ONLY } from './city_nt.js?v=20261220audit1';

// Đời sống đường phố Nha Trang (tối ưu 60 FPS: toàn bộ dùng InstancedMesh + 1 LineSegments duy nhất):
// 1. Xe máy đỗ vỉa hè (Honda Wave/Vision/SH) xếp hàng trước các cửa hàng, quán ăn, khách sạn thật từ OSM.
// 2. Bàn ghế nhựa quán cà phê & quán ăn vỉa hè đặc trưng Việt Nam (ghế đẩu xanh dương / đỏ + bàn thấp).
// 3. Cột điện bê tông ly tâm + xà ngang + dây điện võng trên không dọc các tuyến phố nội đô cũ Nha Trang.

function toNI(g) {
  const r = g.index ? g.toNonIndexed() : g.clone();
  if (!r.attributes.normal) r.computeVertexNormals();
  if (!r.attributes.uv) r.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(r.attributes.position.count * 2), 2));
  g.dispose();
  return r;
}

function makeMotoGeos() {
  // 1) Phần thân sơn màu (yếm trước, hông thân xe, dè trước)
  const frontShield = new THREE.BoxGeometry(0.46, 0.56, 0.24);
  frontShield.rotateX(-0.18); frontShield.translate(0, 0.66, 0.54);
  const bodySide = new THREE.BoxGeometry(0.42, 0.34, 0.96);
  bodySide.translate(0, 0.60, -0.22);
  const fender = new THREE.BoxGeometry(0.18, 0.14, 0.42);
  fender.translate(0, 0.44, 0.68);
  const headCowling = new THREE.BoxGeometry(0.28, 0.18, 0.24);
  headCowling.translate(0, 1.02, 0.48);
  const bodyGeo = mergeGeometries([toNI(frontShield), toNI(bodySide), toNI(fender), toNI(headCowling)], false);

  // 2) Phần tối (2 bánh xe, yên da đen, sàn để chân, ống xả)
  const wFront = new THREE.CylinderGeometry(0.26, 0.26, 0.12, 10);
  wFront.rotateZ(Math.PI * 0.5); wFront.translate(0, 0.26, 0.62);
  const wRear = new THREE.CylinderGeometry(0.26, 0.26, 0.13, 10);
  wRear.rotateZ(Math.PI * 0.5); wRear.translate(0, 0.26, -0.60);
  const seat = new THREE.BoxGeometry(0.34, 0.13, 0.78);
  seat.translate(0, 0.80, -0.18);
  const floorboard = new THREE.BoxGeometry(0.40, 0.08, 0.48);
  floorboard.translate(0, 0.34, 0.24);
  const exhaust = new THREE.CylinderGeometry(0.055, 0.065, 0.68, 6);
  exhaust.rotateX(Math.PI * 0.5 - 0.12); exhaust.translate(0.22, 0.34, -0.45);
  const darkGeo = mergeGeometries([toNI(wFront), toNI(wRear), toNI(seat), toNI(floorboard), toNI(exhaust)], false);

  // 3) Chi tiết kim loại / tay lái / kính chiếu hậu
  const bar = new THREE.CylinderGeometry(0.022, 0.022, 0.72, 6);
  bar.rotateZ(Math.PI * 0.5); bar.translate(0, 1.00, 0.46);
  const mirL = new THREE.BoxGeometry(0.09, 0.06, 0.03); mirL.translate(-0.30, 1.18, 0.46);
  const mirR = new THREE.BoxGeometry(0.09, 0.06, 0.03); mirR.translate(0.30, 1.18, 0.46);
  const fork = new THREE.CylinderGeometry(0.03, 0.03, 0.72, 6);
  fork.rotateX(-0.22); fork.translate(0, 0.62, 0.54);
  const metalGeo = mergeGeometries([toNI(bar), toNI(mirL), toNI(mirR), toNI(fork)], false);

  return { bodyGeo, darkGeo, metalGeo };
}

function makeCafeSetGeos() {
  // Bàn inox / bàn nhựa thấp quán vỉa hè Việt Nam
  const top = new THREE.BoxGeometry(0.76, 0.045, 0.56);
  top.translate(0, 0.54, 0);
  const legs = [[-0.32, -0.22], [0.32, -0.22], [-0.32, 0.22], [0.32, 0.22]].map(([lx, lz]) => {
    const g = new THREE.CylinderGeometry(0.02, 0.02, 0.54, 5);
    g.translate(lx, 0.27, lz);
    return toNI(g);
  });
  const tableGeo = mergeGeometries([toNI(top), ...legs], false);

  // 3 ghế đẩu nhựa nhỏ quây quanh bàn (sơn xanh dương hoặc đỏ theo màu instance)
  const stoolParts = [];
  const offsets = [[-0.56, 0.0], [0.56, 0.0], [0.0, 0.46]];
  for (const [sx, sz] of offsets) {
    const sTop = new THREE.BoxGeometry(0.28, 0.05, 0.28);
    sTop.translate(sx, 0.30, sz);
    const sBody = new THREE.CylinderGeometry(0.11, 0.15, 0.28, 4);
    sBody.rotateY(Math.PI * 0.25); sBody.translate(sx, 0.14, sz);
    stoolParts.push(toNI(sTop), toNI(sBody));
  }
  const stoolsGeo = mergeGeometries(stoolParts, false);
  return { tableGeo, stoolsGeo };
}

function makeUtilityPoleGeo() {
  // Cột điện bê tông ly tâm cao 8,5 m + 2 xà thép ngang + sứ cách điện
  const pole = new THREE.CylinderGeometry(0.11, 0.17, 8.6, 7);
  pole.translate(0, 4.3, 0);
  const arm1 = new THREE.BoxGeometry(1.65, 0.09, 0.09);
  arm1.translate(0, 8.15, 0);
  const arm2 = new THREE.BoxGeometry(1.35, 0.08, 0.08);
  arm2.translate(0, 7.50, 0);
  const box = new THREE.BoxGeometry(0.32, 0.48, 0.26);
  box.translate(0.18, 2.35, 0); // hộp công tơ điện đặc trưng cột điện VN
  return mergeGeometries([toNI(pole), toNI(arm1), toNI(arm2), toNI(box)], false);
}

// Hash tất định gọn nhẹ để bố trí tự nhiên
function h01(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function buildNhaTrangStreetLife({ parent, cityData, poiData, yPlaza = 0.15 }) {
  const group = new THREE.Group();
  group.name = 'NT_StreetLife';
  parent.add(group);

  const pois = poiData?.pois || [];
  const motoPlacements = [];
  const cafePlacements = [];

  // 1) Thu thập vị trí xe máy đỗ vỉa hè & bàn ghế quán cà phê / ăn từ danh sách POI thật OSM
  const cafeCats = new Set(['cafe', 'highlands', 'phuclong', 'tch', 'trungnguyen', 'starbucks', 'food', 'fastfood']);
  const motoCats = new Set(['cafe', 'food', 'highlands', 'phuclong', 'hotel', 'supermarket', 'winmart', 'circlek', 'gs25', 'bank', 'pharmacy', 'shop', 'fashion', 'electronics', 'office']);

  for (let i = 0; i < pois.length; i++) {
    const [px, pz, yaw, _yb, _label, cat] = pois[i];
    // Chừa trống hoàn toàn khu vực bãi biển & Quảng trường 2/4
    if (px > -18 && pz > -45 && pz < 255) continue;
    // Vector hướng ra vỉa hè (+Z cục bộ của biển hiệu) & vector dọc mặt tiền (+X cục bộ)
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const tx = Math.cos(yaw), tz = -Math.sin(yaw);

    if (cafeCats.has(cat) && cafePlacements.length < 130) {
      const nSets = h01(i * 3.1) > 0.45 ? 2 : 1;
      for (let k = 0; k < nSets; k++) {
        const along = (k - (nSets - 1) * 0.5) * 1.95 + (h01(i * 7 + k) - 0.5) * 0.3;
        const out = 1.25 + h01(i * 5 + k) * 0.35;
        cafePlacements.push({
          x: px + fx * out + tx * along,
          z: pz + fz * out + tz * along,
          yaw: yaw + (h01(i * 11 + k) - 0.5) * 0.25,
          isRed: h01(i * 13 + k) > 0.55,
        });
      }
    }

    if (motoCats.has(cat) && motoPlacements.length < 440) {
      const count = cat === 'cafe' || cat === 'food' || cat === 'supermarket' ? 3 : (h01(i * 2.3) > 0.35 ? 2 : 1);
      for (let k = 0; k < count; k++) {
        const along = (k - (count - 1) * 0.5) * 1.15 + (h01(i * 9 + k) - 0.5) * 0.25;
        const out = 2.35 + (h01(i * 4 + k) - 0.5) * 0.25;
        motoPlacements.push({
          x: px + fx * out + tx * along,
          z: pz + fz * out + tz * along,
          // Đỗ xéo 65° trên vỉa hè đúng kiểu bãi xe máy trước cửa hàng VN
          yaw: yaw + Math.PI * 0.35 + (h01(i * 17 + k) - 0.5) * 0.30,
          seed: i * 19 + k,
        });
      }
    }
  }

  // Thêm cụm xe máy đỗ vỉa hè, bàn ghế nhựa quán cà phê & mái hiên bạt di động dọc hai bên các tuyến phố cũ (hết cảnh "thành phố ma" trên Thái Nguyên / 2 Tháng 4 / Lê Hồng Phong / Trần Phú!)
  const awningPlacements = [];
  const tpRoute = cityData?.route_tran_phu_north || [];
  for (let i = 4; i < tpRoute.length - 60; i += 9) {
    const [x, z] = tpRoute[i];
    if (z < -1800) break;
    const [nx, nz] = tpRoute[Math.min(tpRoute.length - 1, i + 1)];
    const dx = nx - x, dz = nz - z;
    const len = Math.hypot(dx, dz) || 1;
    const lx = dz / len, lz = -dx / len;
    const baseYaw = Math.atan2(dx, dz);
    for (let k = 0; k < 2; k++) {
      motoPlacements.push({
        x: x + lx * 17.8 + (dx / len) * (k * 1.2),
        z: z + lz * 17.8 + (dz / len) * (k * 1.2),
        yaw: baseYaw + Math.PI * 0.42 + (h01(i + k * 7) - 0.5) * 0.22,
        seed: 9000 + i * 5 + k,
      });
    }
    if (i % 18 === 0) {
      cafePlacements.push({
        x: x + lx * 19.6,
        z: z + lz * 19.6,
        yaw: baseYaw + Math.PI * 0.5,
        isRed: h01(i * 3.7) > 0.5,
      });
    }
  }

  // Fallback tự động dọc 2 bên vỉa hè các phố cũ & phố thương mại nội đô từ road_names
  const livelyStreets = ['Thái Nguyên', '2 Tháng 4', 'Lê Hồng Phong', 'Thống Nhất', 'Quang Trung', 'Yersin', 'Nguyễn Thiện Thuật', 'Lê Thánh Tôn'];
  const rnAll = cityData?.road_names || {};
  let fbSeed = 20000;
  for (const stName of livelyStreets) {
    const segs = rnAll[stName];
    if (!Array.isArray(segs)) continue;
    for (const poly of segs) {
      if (!Array.isArray(poly) || poly.length < 2) continue;
      let acc = 0;
      for (let j = 0; j < poly.length - 1; j++) {
        const [ax, az] = poly[j];
        const [bx, bz] = poly[j + 1];
        const dx = bx - ax, dz = bz - az;
        const len = Math.hypot(dx, dz);
        if (len < 6) continue;
        const rx = -dz / len, rz = dx / len;
        const yaw = Math.atan2(dx, dz);
        let d = (j === 0) ? 7 : (22 - acc);
        while (d <= len) {
          fbSeed++;
          const t = d / len;
          const cx = ax + dx * t, cz = az + dz * t;
          const onRiver = cz < -2050 && cz > -2580 && cx > -1100;
          if (!onRiver && d > 9 && d < len - 9) {
            // Tách rõ làn xe máy (7.2 m), bàn ghế cà phê (9.5 m) & phá đối xứng 2 bên trái/phải tự nhiên hơn!
            for (const side of [-1, 1]) {
              const r = h01(fbSeed * 3.7 + side * 1.9);
              const asymShift = (h01(fbSeed * 5.3 + side) - 0.5) * 6.5;
              const bx = cx + (dx / len) * asymShift;
              const bz = cz + (dz / len) * asymShift;
              if (motoPlacements.length < 900 && r < 0.62) {
                const cnt = r < 0.28 ? 3 : 2;
                for (let k = 0; k < cnt; k++) {
                  motoPlacements.push({
                    x: bx + rx * (side * 7.2) + (dx / len) * (k * 1.25),
                    z: bz + rz * (side * 7.2) + (dz / len) * (k * 1.25),
                    yaw: yaw + side * 1.08 + (h01(fbSeed * 7 + k) - 0.5) * 0.28,
                    seed: fbSeed * 11 + k,
                  });
                }
              }
              if (cafePlacements.length < 340 && r >= 0.42 && r < 0.86) {
                cafePlacements.push({
                  x: bx + rx * (side * 9.5),
                  z: bz + rz * (side * 9.5),
                  yaw: yaw + (side > 0 ? Math.PI : 0) + (h01(fbSeed * 2.1 + side) - 0.5) * 0.2,
                  isRed: h01(fbSeed * 13 + side) > 0.48,
                });
              }
              if (awningPlacements.length < 280 && r > 0.58) {
                awningPlacements.push({
                  x: bx + rx * (side * 9.8),
                  z: bz + rz * (side * 9.8),
                  yaw: yaw + (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5),
                  seed: fbSeed * 17 + side,
                });
              }
            }
          }
          d += 22;
        }
        acc = len - (d - 22);
      }
    }
  }

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const motoPalette = [0xc62828, 0xf1f5f9, 0x1e293b, 0x1d4ed8, 0x64748b, 0x0f766e, 0xd97706, 0x991b1b];

  // Dựng InstancedMesh Xe máy đỗ vỉa hè (3 draw calls cho hàng trăm xe máy!)
  if (motoPlacements.length) {
    const { bodyGeo, darkGeo, metalGeo } = makeMotoGeos();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.34, metalness: 0.35 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.82 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.80 });
    const n = motoPlacements.length;
    const mBody = new THREE.InstancedMesh(bodyGeo, bodyMat, n);
    const mDark = new THREE.InstancedMesh(darkGeo, darkMat, n);
    const mMetal = new THREE.InstancedMesh(metalGeo, metalMat, n);
    for (let i = 0; i < n; i++) {
      const m = motoPlacements[i];
      dummy.position.set(m.x, yPlaza, m.z);
      dummy.rotation.set(0, m.yaw, 0.06); // nghiêng nhẹ chống chân chống nghiêng!
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mBody.setMatrixAt(i, dummy.matrix);
      mDark.setMatrixAt(i, dummy.matrix);
      mMetal.setMatrixAt(i, dummy.matrix);
      col.setHex(motoPalette[Math.floor(h01(m.seed) * motoPalette.length)]);
      mBody.setColorAt(i, col);
    }
    mBody.instanceMatrix.needsUpdate = true;
    mBody.instanceColor.needsUpdate = true;
    mDark.instanceMatrix.needsUpdate = true;
    mMetal.instanceMatrix.needsUpdate = true;
    for (const im of [mBody, mDark, mMetal]) {
      im.castShadow = false;
      im.receiveShadow = true;
      im.layers.set(LAYER_MAIN_ONLY);
      group.add(im);
    }
  }

  // Dựng InstancedMesh Bàn ghế quán cà phê / quán ăn vỉa hè (2 draw calls!)
  if (cafePlacements.length) {
    const { tableGeo, stoolsGeo } = makeCafeSetGeos();
    const tableMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.36, metalness: 0.58 });
    const stoolMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
    const n = cafePlacements.length;
    const mTable = new THREE.InstancedMesh(tableGeo, tableMat, n);
    const mStools = new THREE.InstancedMesh(stoolsGeo, stoolMat, n);
    for (let i = 0; i < n; i++) {
      const c = cafePlacements[i];
      dummy.position.set(c.x, yPlaza, c.z);
      dummy.rotation.set(0, c.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mTable.setMatrixAt(i, dummy.matrix);
      mStools.setMatrixAt(i, dummy.matrix);
      col.setHex(c.isRed ? 0xc82333 : 0x1d63b8); // ghế nhựa đỏ hoặc xanh dương đặc trưng VN
      mStools.setColorAt(i, col);
    }
    mTable.instanceMatrix.needsUpdate = true;
    mStools.instanceMatrix.needsUpdate = true;
    mStools.instanceColor.needsUpdate = true;
    for (const im of [mTable, mStools]) {
      im.castShadow = false;
      im.receiveShadow = true;
      im.layers.set(LAYER_MAIN_ONLY);
      group.add(im);
    }
  }

  // Dựng InstancedMesh Mái hiên bạt di động CÓ 2 CỘT CHỐNG XUỐNG VỈA HÈ (hết cảnh bạt bay lơ lửng!)
  if (awningPlacements.length) {
    const awTop = new THREE.BoxGeometry(4.4, 0.08, 1.85);
    awTop.rotateX(0.28);
    awTop.translate(0, 2.85, 0.65);
    const awPostL = new THREE.CylinderGeometry(0.032, 0.035, 2.68, 5);
    awPostL.translate(-2.05, 1.34, 1.48);
    const awPostR = new THREE.CylinderGeometry(0.032, 0.035, 2.68, 5);
    awPostR.translate(2.05, 1.34, 1.48);
    const awGeo = mergeGeometries([toNI(awTop), toNI(awPostL), toNI(awPostR)], false);
    const awMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
    const awPalette = [0x0369a1, 0xb91c1c, 0x15803d, 0xd97706, 0x1e40af, 0x0f766e];
    const mAw = new THREE.InstancedMesh(awGeo, awMat, awningPlacements.length);
    for (let i = 0; i < awningPlacements.length; i++) {
      const a = awningPlacements[i];
      dummy.position.set(a.x, yPlaza, a.z);
      dummy.rotation.set(0, a.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mAw.setMatrixAt(i, dummy.matrix);
      col.setHex(awPalette[Math.floor(h01(a.seed) * awPalette.length)]);
      mAw.setColorAt(i, col);
    }
    mAw.instanceMatrix.needsUpdate = true;
    mAw.instanceColor.needsUpdate = true;
    mAw.castShadow = false;
    mAw.receiveShadow = true;
    mAw.layers.set(LAYER_MAIN_ONLY);
    group.add(mAw);
  }

  // 2) Cột điện bê tông & dây điện chằng chịt trên không dọc các tuyến phố cũ nội đô Nha Trang
  const oldStreets = ['2 Tháng 4', 'Thái Nguyên', 'Lê Hồng Phong', 'Thống Nhất', 'Quang Trung', 'Yersin', 'Nguyễn Thiện Thuật'];
  const roadNames = cityData?.road_names || {};
  const poleList = [];
  const wireVerts = [];

  for (const sName of oldStreets) {
    const segs = roadNames[sName];
    if (!Array.isArray(segs)) continue;
    for (const poly of segs) {
      if (!Array.isArray(poly) || poly.length < 2) continue;
      // Lấy mẫu đều mỗi 38 m dọc tuyến đường
      const segPoles = [];
      let accum = 0;
      for (let j = 0; j < poly.length - 1; j++) {
        const [ax, az] = poly[j];
        const [bx, bz] = poly[j + 1];
        const dx = bx - ax, dz = bz - az;
        const len = Math.hypot(dx, dz);
        if (len < 2) continue;
        // Pháp tuyến sang mép vỉa hè (+7.5 m từ tim đường)
        const rx = -dz / len, rz = dx / len;
        const yaw = Math.atan2(dx, dz);
        let d = (j === 0) ? 4 : (38 - accum);
        while (d <= len) {
          const t = d / len;
          const px = ax + dx * t + rx * 7.6;
          const pz = az + dz * t + rz * 7.6;
          // Tránh sông Cái (cầu) & tránh đường biển Trần Phú (vốn ngầm hoá cáp)
          const nearBeach = px > -115 && pz > -2100 && pz < 1500;
          const onRiver = pz < -2050 && pz > -2580 && px > -1100;
          if (!nearBeach && !onRiver && poleList.length < 360) {
            const pObj = { x: px, z: pz, yaw };
            poleList.push(pObj);
            segPoles.push(pObj);
          }
          d += 38;
        }
        accum = len - (d - 38);
      }
      // Nối dây điện võng (3 sợi parabol 4 đoạn) giữa các cột liên tiếp trong cùng tuyến
      for (let k = 0; k < segPoles.length - 1; k++) {
        const a = segPoles[k], b = segPoles[k + 1];
        const dist = Math.hypot(b.x - a.x, b.z - a.z);
        if (dist < 10 || dist > 56) continue;
        const wireHeights = [
          [6.85, -0.45, 0.72],
          [7.15,  0.35, 0.85],
          [7.48, -0.52, 0.56],
          [8.12,  0.0,  0.64],
          [8.12,  0.62, 0.70],
        ];
        const ca = Math.cos(a.yaw), sa = Math.sin(a.yaw);
        const cb = Math.cos(b.yaw), sb = Math.sin(b.yaw);
        for (const [wy, lat, sag] of wireHeights) {
          const x0 = a.x + ca * lat, z0 = a.z - sa * lat;
          const x1 = b.x + cb * lat, z1 = b.z - sb * lat;
          const steps = 6;
          for (let s = 0; s < steps; s++) {
            const u0 = s / steps, u1 = (s + 1) / steps;
            const y0 = yPlaza + wy - Math.sin(u0 * Math.PI) * sag;
            const y1 = yPlaza + wy - Math.sin(u1 * Math.PI) * sag;
            wireVerts.push(
              x0 + (x1 - x0) * u0, y0, z0 + (z1 - z0) * u0,
              x0 + (x1 - x0) * u1, y1, z0 + (z1 - z0) * u1
            );
          }
        }
      }
    }
  }

  if (poleList.length) {
    const poleGeo = makeUtilityPoleGeo();
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.88 });
    const mPoles = new THREE.InstancedMesh(poleGeo, poleMat, poleList.length);
    for (let i = 0; i < poleList.length; i++) {
      const p = poleList[i];
      dummy.position.set(p.x, yPlaza, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mPoles.setMatrixAt(i, dummy.matrix);
    }
    mPoles.instanceMatrix.needsUpdate = true;
    mPoles.castShadow = false;
    mPoles.receiveShadow = true;
    mPoles.layers.set(LAYER_MAIN_ONLY);
    group.add(mPoles);
  }

  if (wireVerts.length) {
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3));
    const wMat = new THREE.LineBasicMaterial({ color: 0x1e242b, transparent: true, opacity: 0.78 });
    wMat.userData.keepBasic = true;
    const wires = new THREE.LineSegments(wGeo, wMat);
    wires.name = 'NT_OverheadWires';
    wires.layers.set(LAYER_MAIN_ONLY);
    group.add(wires);
  }

  return {
    group,
    stats: {
      motos: motoPlacements.length,
      cafeSets: cafePlacements.length,
      utilityPoles: poleList.length,
      wireSegs: wireVerts.length / 6,
    },
  };
}
