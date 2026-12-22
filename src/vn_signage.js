// =====================================================================================
// [PHASE 8] vn_signage.js — Giới hạn tốc độ & biển báo QCVN 41:2024/BGTVT cho Nha Trang
// -------------------------------------------------------------------------------------
// Dữ liệu: assets/data/nt_speed_limits.json, sinh bởi tools/city/build_speed_limits.py từ OSM:
//   - mỗi đoạn đường ô tô chạy được có 1 tốc độ tối đa: lấy thẻ OSM `maxspeed` nếu có,
//     không có thì mặc định khu vực đông dân cư theo Thông tư 38/2024/TT-BGTVT (Điều 6, Bảng 1):
//       60 km/h đường đôi / đường một chiều ≥ 2 làn; 50 km/h đường hai chiều / một chiều 1 làn.
//   - vị trí biển P.127 "Tốc độ tối đa cho phép" (chỉ ở đoạn có biển thật trong OSM).
//
// Chạy thế nào (mỗi khung hình, khoảng 5 lần/giây):
//   vị trí + hướng xe → tra lưới 40 m tìm đoạn đường gần nhất hợp hướng → số km/h
//   → hiện biển tròn nhỏ ở góc bản đồ GPS (viền đỏ nhấp nháy nếu chạy quá tốc độ).
// Biển 3D: 1 cột thép + mặt biển tròn Ø 70 cm (nền trắng, viền đỏ, số đen), vẽ bằng InstancedMesh
// (mỗi trị số tốc độ 1 lần vẽ) và có va chạm cột khi xe tới gần (như cột đèn đường).
//
// Phần logic tra cứu (buildSpeedIndex / querySpeedLimit) không cần trình duyệt → test bằng Deno.
// =====================================================================================

import * as THREE from 'three';

export const SIGN = Object.freeze({
  diameter: 0.70,      // m — biển tròn cỡ thông dụng trong đô thị
  centerHeight: 2.35,  // m — mép dưới biển cách mặt vỉa hè ~2,0 m
  poleRadius: 0.038,   // m — ống thép mạ kẽm Ø ~76 mm
  ground: 0.15,        // m — cao độ vỉa hè mặc định (nt_city.json heights.ground), dùng khi chưa dò được mặt đất
  probeUp: 12,         // m — dò mặt đất: tia bắt đầu cao hơn cao độ mặc định chừng này (đủ cao để gặp mặt cầu)...
  probeDown: 8,        // m — ...và xuống thấp hơn tối đa chừng này
});

/**
 * Cao độ mặt đất / mặt cầu (y) dưới chân biển, dò bằng tia Rapier thẳng đứng từ trên xuống.
 * Chỉ nhận mặt ngửa lên (pháp tuyến y > 0,7) của vật CỐ ĐỊNH; bỏ qua xe người chơi (vật động lực), xe AI (vật động
 * học) và vùng cảm biến. excludeCollider: bỏ qua va chạm của chính cột biển khi dò lại. Không gặp gì (ô đường chưa nạp
 * va chạm) thì trả null để thử lại sau.
 */
export function probeGroundY(world, RAPIER, x, z, guessY = SIGN.ground, excludeCollider = undefined) {
  if (!world || !RAPIER?.Ray || typeof world.castRayAndGetNormal !== 'function') return null;
  const top = guessY + SIGN.probeUp;
  const maxDist = SIGN.probeUp + SIGN.probeDown;
  const ray = new RAPIER.Ray({ x, y: top, z }, { x: 0, y: -1, z: 0 });
  const F = RAPIER.QueryFilterFlags;
  const flags = F ? (F.EXCLUDE_DYNAMIC | F.EXCLUDE_KINEMATIC | F.EXCLUDE_SENSORS) : undefined;
  const hit = world.castRayAndGetNormal(ray, maxDist, true, flags, undefined, excludeCollider);
  if (!hit) return null;
  if (!(hit.normal?.y > 0.7)) return null;
  const toi = hit.timeOfImpact ?? hit.toi;
  return Number.isFinite(toi) ? top - toi : null;
}

const CELL = 40;
const keyOf = (i, j) => i * 100003 + j;

/**
 * Dựng lưới tra cứu từ nt_speed_limits.json.
 * @returns {{cells: Map<number, number[]>, segs: Float32Array, ways: Array, bbox: {x0:number,x1:number,z0:number,z1:number}}}
 */
export function buildSpeedIndex(data) {
  const ways = (data?.ways || []).map(([limit, src, flags, width, name]) => ({
    limit, source: src === 0 ? 'osm' : 'tt38', oneway: !!(flags & 1), dual: !!(flags & 2), width, name,
  }));
  // mỗi đoạn thẳng: ax, az, bx, bz, chỉ số way
  let n = 0;
  for (const w of data?.ways || []) n += Math.max(0, w[5].length / 2 - 1);
  const segs = new Float32Array(n * 5);
  const cells = new Map();
  let k = 0;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  (data?.ways || []).forEach((w, wi) => {
    const f = w[5];
    const pad = w[3] / 2 + 4;
    for (let i = 0; i + 3 < f.length; i += 2) {
      const ax = f[i], az = f[i + 1], bx = f[i + 2], bz = f[i + 3];
      segs.set([ax, az, bx, bz, wi], k * 5);
      x0 = Math.min(x0, ax, bx); x1 = Math.max(x1, ax, bx);
      z0 = Math.min(z0, az, bz); z1 = Math.max(z1, az, bz);
      const gi0 = Math.floor((Math.min(ax, bx) - pad) / CELL), gi1 = Math.floor((Math.max(ax, bx) + pad) / CELL);
      const gj0 = Math.floor((Math.min(az, bz) - pad) / CELL), gj1 = Math.floor((Math.max(az, bz) + pad) / CELL);
      for (let gi = gi0; gi <= gi1; gi++) {
        for (let gj = gj0; gj <= gj1; gj++) {
          const key = keyOf(gi, gj);
          let arr = cells.get(key);
          if (!arr) cells.set(key, (arr = []));
          arr.push(k);
        }
      }
      k++;
    }
  });
  return { cells, segs, ways, bbox: { x0, x1, z0, z1 } };
}

/**
 * Tốc độ tối đa tại (x, z) cho xe đang hướng (hx, hz) (vectơ đơn vị, toạ độ game: +X đông, +Z nam).
 * Chọn đoạn gần nhất tính cả bề rộng lòng đường; ưu tiên đoạn cùng hướng chạy (ngã tư, đường đôi).
 * @param {number} [prevWay] chỉ số đoạn đang chạy ở lần tra trước (giữ ổn định, đỡ nhảy số ở ngã tư)
 * @returns {null | {limit:number, source:'osm'|'tt38', name:string, way:number, dist:number}}
 */
export function querySpeedLimit(index, x, z, hx = 0, hz = 0, prevWay = -1) {
  if (!index) return null;
  const list = index.cells.get(keyOf(Math.floor(x / CELL), Math.floor(z / CELL)));
  if (!list) return null;
  const { segs, ways } = index;
  const hasDir = hx * hx + hz * hz > 0.25;
  let best = -1, bestScore = Infinity, bestDist = 0;
  for (let n = 0; n < list.length; n++) {
    const o = list[n] * 5;
    const ax = segs[o], az = segs[o + 1], bx = segs[o + 2], bz = segs[o + 3], wi = segs[o + 4];
    const w = ways[wi];
    const dx = bx - ax, dz = bz - az;
    const L2 = dx * dx + dz * dz;
    if (L2 < 1e-6) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    const ex = ax + dx * t - x, ez = az + dz * t - z;
    const d = Math.sqrt(ex * ex + ez * ez);
    const half = w.width / 2;
    if (d > half + 3.5) continue;
    let score = Math.max(0, d - half);       // trong lòng đường = 0
    score += d * 0.05;                        // hai đường chồng nhau: gần tim đường hơn thắng
    if (hasDir) {
      const L = Math.sqrt(L2);
      const dot = (dx * hx + dz * hz) / L;    // cùng chiều được phép chạy = +1
      score += (1 - Math.abs(dot)) * 3.0;     // đường cắt ngang ở ngã tư bị trừ điểm
      if (w.oneway && dot < -0.3) score += 6; // đi ngược chiều đường một chiều → nhiều khả năng đang ở làn bên kia của đường đôi
    }
    if (wi === prevWay) score -= 1.2;
    if (score < bestScore) { bestScore = score; best = wi; bestDist = d; }
  }
  if (best < 0) return null;
  const w = ways[best];
  return { limit: w.limit, source: w.source, name: w.name, way: best, dist: bestDist };
}

// ------------------------------------------------------------------------------------- 3D

/** Vẽ mặt biển P.127 (nền trắng, viền đỏ, số đen) lên canvas. */
export function drawP127(ctx2d, size, kmh) {
  const c = size / 2;
  ctx2d.clearRect(0, 0, size, size);
  ctx2d.beginPath();
  ctx2d.arc(c, c, c * 0.995, 0, Math.PI * 2);
  ctx2d.fillStyle = '#d7191f';
  ctx2d.fill();
  ctx2d.beginPath();
  ctx2d.arc(c, c, c * 0.80, 0, Math.PI * 2);   // viền đỏ ≈ 1/10 đường kính
  ctx2d.fillStyle = '#ffffff';
  ctx2d.fill();
  const txt = String(kmh);
  ctx2d.fillStyle = '#111111';
  ctx2d.textAlign = 'center';
  ctx2d.textBaseline = 'middle';
  const fs = txt.length >= 3 ? size * 0.36 : size * 0.48;
  ctx2d.font = `700 ${Math.round(fs)}px "Arial Narrow", "Roboto Condensed", Arial, sans-serif`;
  ctx2d.fillText(txt, c, c + size * 0.02);
}

function makeFaceTexture(kmh) {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  drawP127(cv.getContext('2d'), S, kmh);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Dựng toàn bộ biển P.127 (InstancedMesh). signs: [[x, z, yaw, kmh, code], ...]
 * @returns {{group: THREE.Group, faceMats: THREE.Material[], dispose: Function}}
 */
export function buildSignMeshes(signs) {
  const group = new THREE.Group();
  group.name = 'VN_Signage_P127';
  const R = SIGN.diameter / 2;
  const poleH = SIGN.centerHeight + R * 0.2;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s1 = new THREE.Vector3(1, 1, 1);
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();

  // Cột: mặt biển gắn phía trước cột (lệch về phía xe tới 4 cm)
  const poleGeo = new THREE.CylinderGeometry(SIGN.poleRadius, SIGN.poleRadius, poleH, 10, 1);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x9aa1a8, metalness: 0.75, roughness: 0.42 });
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, Math.max(1, signs.length));
  // Mặt sau biển: tôn mạ kẽm xám
  const backGeo = new THREE.CircleGeometry(R, 40);
  backGeo.rotateY(Math.PI);
  const backMat = new THREE.MeshStandardMaterial({ color: 0x8e959c, metalness: 0.6, roughness: 0.5 });
  const backs = new THREE.InstancedMesh(backGeo, backMat, Math.max(1, signs.length));
  const faceGeo = new THREE.CircleGeometry(R, 48);

  const byKmh = new Map();
  const placed = []; // mỗi biển: chỗ của nó trong các InstancedMesh, để đặt lại độ cao sau khi dò mặt đất
  // Đặt cột + mặt sau + mặt biển của biển i với chân cột ở cao độ baseY
  const compose = (i, baseY, faceIm = null, faceIdx = -1) => {
    const [x, z, yaw] = signs[i];
    q.setFromAxisAngle(up, yaw);
    pos.set(x, baseY + poleH / 2, z);
    m.compose(pos, q, s1);
    poles.setMatrixAt(i, m);
    // mặt biển ở +Z cục bộ (hướng về xe tới)
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    pos.set(x + fx * 0.045, baseY + SIGN.centerHeight, z + fz * 0.045);
    m.compose(pos, q, s1);
    backs.setMatrixAt(i, m);
    pos.set(x + fx * 0.05, baseY + SIGN.centerHeight, z + fz * 0.05);
    m.compose(pos, q, s1);
    if (faceIm) faceIm.setMatrixAt(faceIdx, m);
    return m;
  };
  signs.forEach((s, i) => {
    const kmh = s[3];
    const fm = compose(i, SIGN.ground);
    if (!byKmh.has(kmh)) byKmh.set(kmh, []);
    placed[i] = { kmh, faceIdx: byKmh.get(kmh).length, baseY: SIGN.ground };
    byKmh.get(kmh).push(fm.clone());
  });
  poles.count = backs.count = signs.length;
  for (const im of [poles, backs]) {
    im.castShadow = true;
    im.receiveShadow = false;
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
  }

  const faceMats = [];
  const faceByKmh = new Map();
  for (const [kmh, mats] of byKmh) {
    const mat = new THREE.MeshStandardMaterial({
      map: makeFaceTexture(kmh), roughness: 0.35, metalness: 0.0,
      emissive: 0xffffff, emissiveIntensity: 0, // ban đêm: màng phản quang (bật nhẹ ở setNight)
    });
    mat.emissiveMap = mat.map;
    faceMats.push(mat);
    const im = new THREE.InstancedMesh(faceGeo, mat, mats.length);
    mats.forEach((mm, i) => im.setMatrixAt(i, mm));
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.castShadow = true;
    im.name = `P127_${kmh}`;
    group.add(im);
    faceByKmh.set(kmh, im);
  }

  return {
    group,
    faceMats,
    /** Đặt lại chân cột biển i ở cao độ y (mặt đất / mặt cầu dò được), không làm gì nếu đã đúng. */
    setBaseY(i, y) {
      const pl = placed[i];
      if (!pl || !Number.isFinite(y) || Math.abs(pl.baseY - y) < 0.005) return;
      pl.baseY = y;
      const fim = faceByKmh.get(pl.kmh);
      compose(i, y, fim, pl.faceIdx);
      for (const im of [poles, backs, fim]) {
        if (!im) continue;
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
      }
    },
    baseY(i) { return placed[i]?.baseY ?? SIGN.ground; },
    setNight(isNight) {
      for (const fm of faceMats) fm.emissiveIntensity = isNight ? 0.28 : 0;
    },
    dispose() {
      group.removeFromParent();
      poleGeo.dispose(); backGeo.dispose(); faceGeo.dispose();
      poleMat.dispose(); backMat.dispose();
      for (const fm of faceMats) { fm.map?.dispose(); fm.dispose(); }
    },
  };
}

// ------------------------------------------------------------------------------------- HUD

/** Biển tròn nhỏ ở góc bản đồ GPS: hiện tốc độ tối đa đoạn đang chạy. */
export function createSpeedBadge(doc = globalThis.document) {
  if (!doc) return null;
  const host = doc.getElementById('minimap-wrap');
  if (!host) return null;
  const el = doc.createElement('div');
  el.id = 'speed-limit-badge';
  el.className = 'hidden';
  el.innerHTML = '<span class="slb-num">50</span>';
  host.appendChild(el);
  const num = el.firstChild;
  let shown = null, over = false, visible = false;
  return {
    el,
    set(limit, source, isOver) {
      if (limit == null) {
        if (visible) { el.classList.add('hidden'); visible = false; }
        if (over) { over = false; el.classList.remove('over'); }
        return;
      }
      if (!visible) { el.classList.remove('hidden'); visible = true; }
      if (limit !== shown) {
        shown = limit;
        num.textContent = String(limit);
        el.classList.toggle('three-digit', limit >= 100);
      }
      el.title = source === 'osm'
        ? `Tốc độ tối đa ${limit} km/h (biển báo trên đường, dữ liệu OpenStreetMap)`
        : `Tốc độ tối đa ${limit} km/h (mặc định khu đông dân cư, Thông tư 38/2024/TT-BGTVT)`;
      if (isOver !== over) { over = isOver; el.classList.toggle('over', over); }
    },
    dispose() { el.remove(); },
  };
}
