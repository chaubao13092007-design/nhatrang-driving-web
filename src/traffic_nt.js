import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAYER_MAIN_ONLY } from './city_nt.js';
import { versioned } from './core/asset_versions.js';

function makeSoftBlobTex() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(0, 0, 0, 0.58)');
  g.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}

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

function setLimbAttr(geo, id, pivotY) {
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    arr[i * 2] = id;
    arr[i * 2 + 1] = pivotY;
  }
  geo.setAttribute('aLimb', new THREE.BufferAttribute(arr, 2));
  return geo;
}

function bakeWheelAxleAttribute(geo) {
  if (!geo || !geo.attributes?.position) return geo;
  const pos = geo.attributes.position;
  const n = pos.count;
  let fSumY = 0, fSumZ = 0, fCnt = 0;
  let rSumY = 0, rSumZ = 0, rCnt = 0;
  for (let i = 0; i < n; i++) {
    const y = pos.getY(i), z = pos.getZ(i);
    if (z >= 0) { fSumY += y; fSumZ += z; fCnt++; }
    else { rSumY += y; rSumZ += z; rCnt++; }
  }
  const fY = fCnt ? fSumY / fCnt : 0.32, fZ = fCnt ? fSumZ / fCnt : 1.34;
  const rY = rCnt ? rSumY / rCnt : 0.32, rZ = rCnt ? rSumZ / rCnt : -1.34;
  const out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const z = pos.getZ(i);
    if (z >= 0) { out[i * 2] = fY; out[i * 2 + 1] = fZ; }
    else { out[i * 2] = rY; out[i * 2 + 1] = rZ; }
  }
  geo.setAttribute('aAxleYZ', new THREE.BufferAttribute(out, 2));
  return geo;
}

function makeTireSpinMaterial(baseMat) {
  const m = baseMat.clone();
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aAxleYZ;\nattribute float aWheelSpin;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float _dy = transformed.y - aAxleYZ.x;
          float _dz = transformed.z - aAxleYZ.y;
          float _cs = cos(aWheelSpin);
          float _sn = sin(aWheelSpin);
          transformed.y = aAxleYZ.x + (_dy * _cs - _dz * _sn);
          transformed.z = aAxleYZ.y + (_dy * _sn + _dz * _cs);
        }`
      );
  };
  m.customProgramCacheKey = () => 'ntTireSpin';
  return m;
}

function makePedWalkMaterial(baseMat, sharedUniforms) {
  const m = baseMat.clone();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPedTime = sharedUniforms.uPedTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uPedTime;\nattribute vec2 aLimb;\nattribute vec2 aPedPhase;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float _ph = uPedTime * 5.0 * aPedPhase.y + aPedPhase.x;
          float _sw = sin(_ph);
          float _bob = abs(_sw) * 0.035;
          float _id = aLimb.x;
          float _ang = 0.0;
          if (abs(_id - 1.0) < 0.1) _ang = -0.34 * _sw;
          else if (abs(_id + 1.0) < 0.1) _ang = 0.34 * _sw;
          else if (abs(_id - 2.0) < 0.1) _ang = 0.44 * _sw;
          else if (abs(_id + 2.0) < 0.1) _ang = -0.44 * _sw;
          if (abs(_ang) > 0.0001) {
            float _dy = transformed.y - aLimb.y;
            float _dz = transformed.z;
            float _cs = cos(_ang);
            float _sn = sin(_ang);
            transformed.y = aLimb.y + (_dy * _cs - _dz * _sn);
            transformed.z = _dy * _sn + _dz * _cs;
          }
          transformed.y += _bob;
        }`
      );
  };
  m.customProgramCacheKey = () => 'ntPedWalk';
  return m;
}

function makePedGeos() {
  // Người đi bộ tỉ lệ cân đối + gắn nhãn khớp vai/hông cho GPU Vertex-Shader Walk Cycle (0 draw call thêm!)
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
    shirtGeo: mergeGeometries([
      setLimbAttr(toNI(torso), 0, 0),
      setLimbAttr(toNI(armL), 1, 1.36),
      setLimbAttr(toNI(armR), -1, 1.36),
    ], false),
    pantsGeo: mergeGeometries([
      setLimbAttr(toNI(legL), 2, 0.82),
      setLimbAttr(toNI(legR), -2, 0.82),
      setLimbAttr(toNI(shoeL), 2, 0.82),
      setLimbAttr(toNI(shoeR), -2, 0.82),
    ], false),
    headGeo: setLimbAttr(toNI(head), 0, 0),
  };
}

export async function buildNhaTrangTraffic({ RAPIER = null, world = null, parent, cityData, yPlaza = 0.15, loader = null, getSignalPhase = null }) {
  const group = new THREE.Group();
  group.name = 'NT_Traffic_And_Peds';
  parent.add(group);

  // Nạp kit xe 3D điêu khắc bằng Blender 5.3 (sedan tumblehome, xe khách 45 chỗ, tay ga + người lái tách rời!)
  let kitGeos = null;
  if (loader) {
    try {
      const gltf = await new Promise((resolve, reject) =>
        loader.load(versioned('./assets/models/nt_traffic_kit.glb'), resolve, undefined, reject)
      );
      kitGeos = new Map();
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        const g = o.geometry.clone();
        g.applyMatrix4(o.matrixWorld);
        if (!g.attributes.normal) g.computeVertexNormals();
        kitGeos.set(o.name, g);
      });
    } catch (e) {
      console.warn('nt_traffic_kit.glb load skipped, using procedural fallback:', e);
    }
  }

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
        wheelSpin: 0,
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
        wheelSpin: 0,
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

  // Người đi bộ dạo Quảng trường 2/4, vỉa hè Trần Phú & bãi cát biển Nha Trang (90 người, màu sắc tự nhiên!)
  const sqX = 15.2, sqZ = 140.0, sqYaw = 0.138;
  const cs = Math.cos(sqYaw), ss = Math.sin(sqYaw);
  const toSq = (lx, lz) => [sqX + lx * cs + lz * ss, sqZ - lx * ss + lz * cs];
  const peds = [];
  const shirtColors = [0xf1efe9, 0x1e3a5f, 0x60a5fa, 0xd6c7b2, 0x374151, 0xc29b45, 0xa84b3c, 0x4b6358];
  for (let i = 0; i < 54; i++) {
    // 54 người dọc Quảng trường 2/4 & vỉa hè biển Trần Phú (ngoài bệ Đài Cột Cờ)
    const lanes = [-16.2, -13.4, -9.2, -4.0, 0.2, 16.2];
    const laneX = lanes[i % lanes.length];
    const z0 = -240 + h01(i * 4.7) * 420;
    peds.push({
      lx: laneX,
      lz: z0,
      minZ: -260,
      maxZ: laneX > 1 ? 30 : 185,
      yBase: yPlaza,
      dir: i % 2 === 0 ? 1 : -1,
      speed: 0.95 + h01(i * 8.3) * 0.45,
      phase: h01(i * 15.1) * Math.PI * 2,
      colorHex: shirtColors[i % shirtColors.length],
    });
  }
  // 36 du khách đi dạo dọc bãi cát biển & mép sóng (y = 0.0)
  for (let i = 0; i < 36; i++) {
    const beachX = 28 + h01(i * 6.3) * 32;
    const z0 = -320 + h01(i * 9.1) * 640;
    peds.push({
      lx: beachX,
      lz: z0,
      minZ: -340,
      maxZ: 340,
      yBase: 0.0,
      dir: i % 2 === 0 ? 1 : -1,
      speed: 0.80 + h01(i * 5.7) * 0.38,
      phase: h01(i * 11.4) * Math.PI * 2,
      colorHex: shirtColors[(i + 3) % shirtColors.length],
    });
  }

  // Dựng InstancedMesh (ưu tiên hình học điêu khắc Blender nt_traffic_kit.glb, tách lốp cao su mờ & kính bóng!)
  const carG = makeCarGeos();
  const busG = makeBusGeos();
  const motoG = makeMovingMotoGeos();
  const pedG = makePedGeos();

  const kg = (name, fallback) => (kitGeos && kitGeos.has(name) ? kitGeos.get(name) : fallback);
  const carBodyGeo = kg('Car_Body', carG.bodyGeo);
  const carGlassGeo = kg('Car_Glass', carG.darkGeo);
  const carTireGeo = kitGeos?.get('Car_Tire') ? bakeWheelAxleAttribute(kitGeos.get('Car_Tire').clone()) : null;
  const carTrimGeo = kg('Car_Trim', carG.trimGeo);
  const carHeadGeo = kg('Car_Head', carG.headGeo);
  const carTailGeo = kg('Car_Tail', carG.tailGeo);

  const busBodyGeo = kg('Bus_Body', busG.bodyGeo);
  const busGlassGeo = kg('Bus_Glass', busG.darkGeo);
  const busTireGeo = kitGeos?.get('Bus_Tire') ? bakeWheelAxleAttribute(kitGeos.get('Bus_Tire').clone()) : null;
  const busTrimGeo = kg('Bus_Trim', busG.trimGeo);
  const busHeadGeo = kg('Bus_Head', busG.headGeo);
  const busTailGeo = kg('Bus_Tail', busG.tailGeo);

  const motoBodyGeo = kg('Moto_Body', motoG.bodyGeo);
  const motoDarkGeo = kg('Moto_Dark', motoG.darkGeo);
  const motoRiderGeo = kitGeos?.get('Moto_Rider') || null;
  const motoHeadGeo = kg('Moto_Head', motoG.headGeo);
  const motoTailGeo = kg('Moto_Tail', motoG.tailGeo);

  const carBodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.22, metalness: 0.45,
    clearcoat: 0.92, clearcoatRoughness: 0.10, envMapIntensity: 1.35,
  });
  const carDarkMat = new THREE.MeshPhysicalMaterial({
    color: 0x12202e, roughness: 0.06, metalness: 0.28,
    clearcoat: 1.0, clearcoatRoughness: 0.06, envMapIntensity: 1.55,
  });
  const tireMat = makeTireSpinMaterial(new THREE.MeshStandardMaterial({
    color: 0x1a1c20, roughness: 0.92, metalness: 0.0,
  }));
  const carTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd8e0e8, roughness: 0.22, metalness: 0.85,
  });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff8dc, emissive: 0xfff3c4, emissiveIntensity: 0.0, roughness: 0.2 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0xff2222, emissiveIntensity: 0.0, roughness: 0.25 });

  const motoBodyMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.30, metalness: 0.28, clearcoat: 0.72 });
  const motoDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e2126, roughness: 0.86, metalness: 0.04 });
  const motoRiderMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.80 });
  const riderColors = [0x1e3a5f, 0x334155, 0x4b5563, 0x3f4e3c, 0x6b7280, 0x7c2d12, 0xcbd5e1, 0x9a3412, 0x1e293b];

  const pedUniforms = { uPedTime: { value: 0 } };
  const pedShirtMat = makePedWalkMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }), pedUniforms);
  const pedPantsMat = makePedWalkMaterial(new THREE.MeshStandardMaterial({ color: 0x263240, roughness: 0.88 }), pedUniforms);
  const pedHeadMat = makePedWalkMaterial(new THREE.MeshStandardMaterial({ color: 0xdfb18c, roughness: 0.75 }), pedUniforms);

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

  const carSpinArr = new Float32Array(Math.max(1, cars.length));
  const carSpinAttr = new THREE.InstancedBufferAttribute(carSpinArr, 1);
  if (carTireGeo) carTireGeo.setAttribute('aWheelSpin', carSpinAttr);
  const busSpinArr = new Float32Array(Math.max(1, buses.length));
  const busSpinAttr = new THREE.InstancedBufferAttribute(busSpinArr, 1);
  if (busTireGeo) busTireGeo.setAttribute('aWheelSpin', busSpinAttr);

  const pedPhaseArr = new Float32Array(Math.max(1, peds.length) * 2);
  for (let i = 0; i < peds.length; i++) {
    pedPhaseArr[i * 2] = peds[i].phase;
    pedPhaseArr[i * 2 + 1] = peds[i].speed;
  }
  const pedPhaseAttr = new THREE.InstancedBufferAttribute(pedPhaseArr, 2);
  pedG.shirtGeo.setAttribute('aPedPhase', pedPhaseAttr);
  pedG.pantsGeo.setAttribute('aPedPhase', pedPhaseAttr);
  pedG.headGeo.setAttribute('aPedPhase', pedPhaseAttr);

  // Pool 16 Kinematic Rapier Colliders (10 ô tô, 2 xe khách, 4 xe máy) tự bám các xe AI gần người chơi (< 75 m)!
  const colPool = [];
  const mkSlot = (type, hx, hy, hz, halfH) => {
    if (!RAPIER || !world) return null;
    const rb = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -500, 0)
    );
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(0.6), rb);
    return { type, rb, halfH, parked: true, target: null };
  };
  if (RAPIER && world) {
    for (let i = 0; i < 10; i++) colPool.push(mkSlot('car', 0.92, 0.72, 2.22, 0.78));
    for (let i = 0; i < 2; i++) colPool.push(mkSlot('bus', 1.26, 1.55, 4.80, 1.62));
    for (let i = 0; i < 4; i++) colPool.push(mkSlot('moto', 0.38, 0.65, 0.95, 0.70));
  }
  const carSlots = colPool.filter((s) => s.type === 'car');
  const busSlots = colPool.filter((s) => s.type === 'bus');
  const motoSlots = colPool.filter((s) => s.type === 'moto');
  let activeColliders = 0;

  // Lọc cụm đèn tín hiệu giao thông nằm gần các tuyến đường AI để xe dừng đúng đèn đỏ
  const signalNodes = [];
  if (Array.isArray(cityData?.signals)) {
    for (const sg of cityData.signals) {
      if (!sg || sg.length < 2) continue;
      signalNodes.push([sg[0], sg[1]]);
    }
  }

  function updateColliderGroup(slots, list, playerPos) {
    if (!slots.length || !playerPos) return 0;
    const cand = [];
    const maxD2 = 75 * 75;
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      const dx = v.x - playerPos.x, dz = v.z - playerPos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < maxD2) cand.push({ v, d2 });
    }
    cand.sort((a, b) => a.d2 - b.d2);
    let used = 0;
    for (let i = 0; i < slots.length; i++) {
      const sl = slots[i];
      if (i < cand.length) {
        const { v, d2 } = cand[i];
        // Tránh bật collider mới đè đúng vào thân xe người chơi!
        if (sl.parked && d2 < 4.2 * 4.2) {
          sl.rb.setNextKinematicTranslation({ x: 0, y: -500, z: 0 });
          sl.target = null;
          continue;
        }
        sl.parked = false;
        sl.target = v;
        sl.rb.setNextKinematicTranslation({ x: v.x, y: v.y + sl.halfH, z: v.z });
        sl.rb.setNextKinematicRotation({ x: 0, y: Math.sin(v.yaw * 0.5), z: 0, w: Math.cos(v.yaw * 0.5) });
        used++;
      } else {
        if (!sl.parked) {
          sl.parked = true;
          sl.target = null;
          sl.rb.setNextKinematicTranslation({ x: 0, y: -500, z: 0 });
        }
      }
    }
    return used;
  }

  const col = new THREE.Color();
  const imCarBody = mkIM(carBodyGeo, carBodyMat, cars.length, true);
  const imCarDark = mkIM(carGlassGeo, carDarkMat, cars.length, false);
  const imCarTire = carTireGeo ? mkIM(carTireGeo, tireMat, cars.length, false) : null;
  const imCarTrim = mkIM(carTrimGeo, carTrimMat, cars.length, false);
  const imCarHead = mkIM(carHeadGeo, headMat, cars.length, false);
  const imCarTail = mkIM(carTailGeo, tailMat, cars.length, false);
  for (let i = 0; i < cars.length; i++) {
    cars[i].isBus = false;
    col.setHex(cars[i].colorHex);
    imCarBody.setColorAt(i, col);
  }
  if (cars.length) imCarBody.instanceColor.needsUpdate = true;

  const imBusBody = mkIM(busBodyGeo, carBodyMat, buses.length, true);
  const imBusDark = mkIM(busGlassGeo, carDarkMat, buses.length, false);
  const imBusTire = busTireGeo ? mkIM(busTireGeo, tireMat, buses.length, false) : null;
  const imBusTrim = mkIM(busTrimGeo, carTrimMat, buses.length, false);
  const imBusHead = mkIM(busHeadGeo, headMat, buses.length, false);
  const imBusTail = mkIM(busTailGeo, tailMat, buses.length, false);
  for (let i = 0; i < buses.length; i++) {
    buses[i].isBus = true;
    col.setHex(buses[i].colorHex);
    imBusBody.setColorAt(i, col);
  }
  if (buses.length) imBusBody.instanceColor.needsUpdate = true;

  const imMotoBody = mkIM(motoBodyGeo, motoBodyMat, motos.length, false);
  const imMotoDark = mkIM(motoDarkGeo, motoDarkMat, motos.length, false);
  const imMotoRider = motoRiderGeo ? mkIM(motoRiderGeo, motoRiderMat, motos.length, false) : null;
  const imMotoHead = mkIM(motoHeadGeo, headMat, motos.length, false);
  const imMotoTail = mkIM(motoTailGeo, tailMat, motos.length, false);
  for (let i = 0; i < motos.length; i++) {
    col.setHex(motos[i].colorHex);
    imMotoBody.setColorAt(i, col);
    if (imMotoRider) {
      col.setHex(riderColors[(i * 3 + Math.floor(h01(i * 19.7) * riderColors.length)) % riderColors.length]);
      imMotoRider.setColorAt(i, col);
    }
  }
  if (motos.length) {
    imMotoBody.instanceColor.needsUpdate = true;
    if (imMotoRider) imMotoRider.instanceColor.needsUpdate = true;
  }

  const imPedShirt = mkIM(pedG.shirtGeo, pedShirtMat, peds.length, false);
  const imPedPants = mkIM(pedG.pantsGeo, pedPantsMat, peds.length, false);
  const imPedHead = mkIM(pedG.headGeo, pedHeadMat, peds.length, false);
  // Đĩa bóng tiếp xúc siêu nhẹ (~0 ms GPU) dưới chân 90 người đi bộ & 112 xe máy (hết cảm giác bay lơ lửng!)
  const blobMat = new THREE.MeshBasicMaterial({
    map: makeSoftBlobTex(),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  blobMat.userData.keepBasic = true;
  const pedShGeo = new THREE.CircleGeometry(0.46, 10);
  pedShGeo.rotateX(-Math.PI * 0.5);
  const motoShGeo = new THREE.PlaneGeometry(1.05, 2.05);
  motoShGeo.rotateX(-Math.PI * 0.5);
  const imPedShadow = mkIM(pedShGeo, blobMat, peds.length, false);
  const imMotoShadow = mkIM(motoShGeo, blobMat, motos.length, false);
  imPedShadow.receiveShadow = false; imPedShadow.renderOrder = 2; imPedShadow.userData.ignoreGTAO = true;
  imMotoShadow.receiveShadow = false; imMotoShadow.renderOrder = 2; imMotoShadow.userData.ignoreGTAO = true;
  for (let i = 0; i < peds.length; i++) {
    col.setHex(peds[i].colorHex);
    imPedShirt.setColorAt(i, col);
  }
  if (peds.length) imPedShirt.instanceColor.needsUpdate = true;

  const dummy = new THREE.Object3D();
  const smp = { x: 0, y: 0, z: 0, yaw: 0, dx: 0, dz: 1 };
  let lastT = null;

  function stepVehicles(list, dt, playerPos, others = list, sigPhase = 'green', wheelR = 0) {
    const stopForSig = sigPhase === 'red' || sigPhase === 'yellow';
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      let targetSpd = v.speed;
      // 0) Dừng trước đèn tín hiệu giao thông nếu đang đỏ/vàng (xe đã lọt vào ngã tư chạy tiếp!)
      if (stopForSig && signalNodes.length) {
        for (let k = 0; k < signalNodes.length; k++) {
          const sx = signalNodes[k][0] - v.x;
          const sz = signalNodes[k][1] - v.z;
          const fwd = sx * v.dx + sz * v.dz;
          if (fwd > 5.0 && fwd < 19.0) {
            const lat = Math.abs(-sx * v.dz + sz * v.dx);
            if (lat < 6.5) { targetSpd = 0; break; }
          }
        }
      }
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
      // 2) Giữ khoảng cách giữa TẤT CẢ xe 4 bánh (ô tô ↔ xe khách) cùng tuyến (hết dồn đâm xuyên đuôi!)
      for (let j = 0; j < others.length; j++) {
        const o = others[j];
        if (o === v || o.path !== v.path) continue;
        let ds = o.s - v.s;
        if (ds < 0) ds += v.path.total;
        const minGap = (o.isBus || v.isBus) ? 16.5 : 11.5;
        const stopGap = (o.isBus || v.isBus) ? 10.5 : 6.8;
        if (ds > 0 && ds < minGap) {
          targetSpd = Math.min(targetSpd, ds < stopGap ? 0 : o.curSpeed * 0.85);
        }
      }
      v.curSpeed += (targetSpd - v.curSpeed) * Math.min(1, dt * 4.5);
      v.s = (v.s + v.curSpeed * dt) % v.path.total;
      if (wheelR > 0) v.wheelSpin = (v.wheelSpin || 0) + (v.curSpeed / wheelR) * dt;
      samplePath(v.path, v.s, smp);
      v.x = smp.x; v.y = smp.y; v.z = smp.z; v.yaw = smp.yaw; v.dx = smp.dx; v.dz = smp.dz;
    }
  }
  const allFourWheel = [...cars, ...buses];

  function syncMatrices(timeSec) {
    pedUniforms.uPedTime.value = timeSec;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      carSpinArr[i] = c.wheelSpin || 0;
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(0, c.yaw, 0);
      // Không kéo giãn trục Y lên bánh xe của imCarDark (hết lỗi bánh elip!)
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      imCarBody.setMatrixAt(i, dummy.matrix);
      imCarDark.setMatrixAt(i, dummy.matrix);
      if (imCarTire) imCarTire.setMatrixAt(i, dummy.matrix);
      imCarTrim.setMatrixAt(i, dummy.matrix);
      imCarHead.setMatrixAt(i, dummy.matrix);
      imCarTail.setMatrixAt(i, dummy.matrix);
    }
    if (cars.length) {
      carSpinAttr.needsUpdate = true;
      imCarBody.instanceMatrix.needsUpdate = true;
      imCarDark.instanceMatrix.needsUpdate = true;
      if (imCarTire) imCarTire.instanceMatrix.needsUpdate = true;
      imCarTrim.instanceMatrix.needsUpdate = true;
      imCarHead.instanceMatrix.needsUpdate = true;
      imCarTail.instanceMatrix.needsUpdate = true;
    }

    for (let i = 0; i < buses.length; i++) {
      const b = buses[i];
      busSpinArr[i] = b.wheelSpin || 0;
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, b.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      imBusBody.setMatrixAt(i, dummy.matrix);
      imBusDark.setMatrixAt(i, dummy.matrix);
      if (imBusTire) imBusTire.setMatrixAt(i, dummy.matrix);
      imBusTrim.setMatrixAt(i, dummy.matrix);
      imBusHead.setMatrixAt(i, dummy.matrix);
      imBusTail.setMatrixAt(i, dummy.matrix);
    }
    if (buses.length) {
      busSpinAttr.needsUpdate = true;
      imBusBody.instanceMatrix.needsUpdate = true;
      imBusDark.instanceMatrix.needsUpdate = true;
      if (imBusTire) imBusTire.instanceMatrix.needsUpdate = true;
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
      if (imMotoRider) imMotoRider.setMatrixAt(i, dummy.matrix);
      imMotoHead.setMatrixAt(i, dummy.matrix);
      imMotoTail.setMatrixAt(i, dummy.matrix);
      dummy.position.set(m.x, m.y + 0.02, m.z);
      dummy.updateMatrix();
      imMotoShadow.setMatrixAt(i, dummy.matrix);
    }
    if (motos.length) {
      imMotoBody.instanceMatrix.needsUpdate = true;
      imMotoDark.instanceMatrix.needsUpdate = true;
      if (imMotoRider) imMotoRider.instanceMatrix.needsUpdate = true;
      imMotoHead.instanceMatrix.needsUpdate = true;
      imMotoTail.instanceMatrix.needsUpdate = true;
      imMotoShadow.instanceMatrix.needsUpdate = true;
    }

    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      const [wx, wz] = toSq(p.lx, p.lz);
      dummy.position.set(wx, p.yBase, wz);
      dummy.rotation.set(0, sqYaw + (p.dir > 0 ? 0 : Math.PI), 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      imPedShirt.setMatrixAt(i, dummy.matrix);
      imPedPants.setMatrixAt(i, dummy.matrix);
      imPedHead.setMatrixAt(i, dummy.matrix);
      dummy.position.set(wx, p.yBase + 0.018, wz);
      dummy.updateMatrix();
      imPedShadow.setMatrixAt(i, dummy.matrix);
    }
    if (peds.length) {
      imPedShirt.instanceMatrix.needsUpdate = true;
      imPedPants.instanceMatrix.needsUpdate = true;
      imPedHead.instanceMatrix.needsUpdate = true;
      imPedShadow.instanceMatrix.needsUpdate = true;
    }
  }

  // Đảm bảo ngay ở frame 0 không có xe khách nào sinh sát đuôi ô tô cùng tuyến
  for (let i = 0; i < buses.length; i++) {
    const b = buses[i];
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (let j = 0; j < cars.length; j++) {
        const c = cars[j];
        if (c.path !== b.path) continue;
        let ds = c.s - b.s;
        if (ds > b.path.total * 0.5) ds -= b.path.total;
        if (ds < -b.path.total * 0.5) ds += b.path.total;
        if (Math.abs(ds) < 16.5) {
          b.s = (b.s - 18.0 + b.path.total) % b.path.total;
          moved = true;
        }
      }
      if (!moved) break;
    }
  }

  // Khởi tạo vị trí khung hình đầu tiên
  stepVehicles(cars, 0, null, allFourWheel);
  stepVehicles(buses, 0, null, allFourWheel);
  stepVehicles(motos, 0, null, motos);
  syncMatrices(0);

  const stats = {
    cars: cars.length,
    buses: buses.length,
    motos: motos.length,
    peds: peds.length,
    sculptedKit: !!kitGeos,
    colliderCount: colPool.length,
    activeColliders: 0,
  };

  function getNearestPassby(playerPos, playerVel, yawRad = 0) {
    if (!playerPos) return null;
    const pvx = playerVel?.x || 0, pvz = playerVel?.z || 0;
    const rx = Math.cos(yawRad), rz = Math.sin(yawRad);
    let best = null;
    let bestD2 = 28 * 28;
    const scan = (list, isBus, isMoto) => {
      for (let i = 0; i < list.length; i++) {
        const v = list[i];
        const dx = v.x - playerPos.x, dz = v.z - playerPos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= bestD2 || d2 < 0.5) continue;
        const rvx = v.dx * v.curSpeed - pvx;
        const rvz = v.dz * v.curSpeed - pvz;
        const relSpd = Math.hypot(rvx, rvz);
        if (relSpd < 3.0) continue;
        bestD2 = d2;
        const dist = Math.sqrt(d2);
        const closingRate = -((dx * rvx + dz * rvz) / dist);
        const pan = Math.max(-0.95, Math.min(0.95, (dx * rx + dz * rz) / Math.max(dist, 2.5)));
        best = { dist, speed: v.curSpeed, relVel: relSpd, closingRate, pan, isBus, isMoto };
      }
    };
    scan(cars, false, false);
    scan(buses, true, false);
    scan(motos, false, true);
    return best;
  }

  return {
    group,
    stats,
    getNearestPassby,
    setNight(isNight) {
      headMat.emissiveIntensity = isNight ? 2.8 : 0.0;
      tailMat.emissiveIntensity = isNight ? 2.4 : 0.12;
    },
    update(timeSec, playerPos) {
      const dt = lastT === null ? 0.016 : Math.min(0.08, Math.max(0, timeSec - lastT));
      lastT = timeSec;
      const sigPhase = getSignalPhase ? getSignalPhase(timeSec) : 'green';
      stepVehicles(cars, dt, playerPos, allFourWheel, sigPhase, 0.32);
      stepVehicles(buses, dt, playerPos, allFourWheel, sigPhase, 0.46);
      stepVehicles(motos, dt, playerPos, motos, sigPhase, 0);
      for (let i = 0; i < peds.length; i++) {
        const p = peds[i];
        p.lz += p.dir * p.speed * dt;
        if (p.lz > p.maxZ) { p.lz = p.maxZ; p.dir = -1; }
        else if (p.lz < p.minZ) { p.lz = p.minZ; p.dir = 1; }
      }
      if (colPool.length && playerPos) {
        activeColliders =
          updateColliderGroup(carSlots, cars, playerPos) +
          updateColliderGroup(busSlots, buses, playerPos) +
          updateColliderGroup(motoSlots, motos, playerPos);
        stats.activeColliders = activeColliders;
      }
      syncMatrices(timeSec);
    },
  };
}
