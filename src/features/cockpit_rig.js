// Khoang lái cử động: cần số theo rãnh chữ H, ba bàn đạp, cần phanh tay. Lấy đúng chi tiết có sẵn trong mô hình.
import * as THREE from 'three';
import { registerFeature } from '../core/features.js';
import { boxedComponents, partMesh, removeTriangles } from '../core/mesh_parts.js';

const DEG = Math.PI / 180;
// Hộp chọn (toạ độ mô hình, mét): mảnh nằm trọn trong hộp thì thuộc chi tiết đó
const PARTS = [
  { id: 'so', mesh: 'Vios_Interior_Dash', box: [[-0.085, 0.48, 0.35], [0.055, 0.69, 0.535]], pivot: [-0.015, 0.50, 0.445] },
  { id: 'con', mesh: 'Vios_Interior_Dash', box: [[0.46, 0.39, 0.86], [0.55, 0.57, 1.02]], pivot: [0.48, 0.60, 1.02], press: 20 },
  { id: 'phanh', mesh: 'Vios_Interior_Dash', box: [[0.33, 0.39, 0.86], [0.445, 0.57, 1.02]], pivot: [0.36, 0.60, 1.02], press: 11 },
  { id: 'ga', mesh: 'Vios_Interior_Dash', box: [[0.205, 0.355, 0.89], [0.275, 0.55, 1.02]], pivot: [0.26, 0.58, 1.02], press: 15 },
  { id: 'phanhtay', mesh: 'Vios_Interior_Cabin', box: [[-0.05, 0.40, -0.01], [0.002, 0.58, 0.23]], pivot: [-0.024, 0.43, 0.02] },
];
// rãnh số: [ngang (+ về bên lái), dọc (+ về trước)]
const GATE = { '-1': [-1, -1], 0: [0, 0], 1: [1, 1], 2: [1, -1], 3: [0, 1], 4: [0, -1], 5: [-1, 1] };

const rig = {};
let sx = 0, sz = 0, hb = 1;
const ped = { con: 0, phanh: 0, ga: 0 };

function poseShift(x, z) {
  const m = rig.so, P = m.geometry.attributes.position, R = m.userData.rest;
  const ax = z * 9 * DEG, az = -x * 7 * DEG;
  for (let i = 0; i < P.count; i++) {
    const X = R[i * 3], Y = R[i * 3 + 1], Z = R[i * 3 + 2];
    const w = Math.min(1, Math.max(0, (Y - 0.005) / 0.07)), a = ax * w, b = az * w; // chân bao da đứng yên, thân cần đi theo
    const y1 = Y * Math.cos(a) - Z * Math.sin(a), z1 = Y * Math.sin(a) + Z * Math.cos(a);
    P.setXYZ(i, X * Math.cos(b) - y1 * Math.sin(b), X * Math.sin(b) + y1 * Math.cos(b), z1);
  }
  P.needsUpdate = true;
}

registerFeature({
  id: 'cockpit-rig',
  order: 45,
  init(ctx) {
    const wrap = ctx.car.modelWrap, byName = {};
    wrap.updateWorldMatrix(true, true);
    const inv = wrap.matrixWorld.clone().invert();
    wrap.traverse((o) => { if (o.isMesh) byName[o.name] = o; });
    for (const name of new Set(PARTS.map((p) => p.mesh))) {
      const src = byName[name], M = inv.clone().multiply(src.matrixWorld), comps = boxedComponents(src, M), taken = new Set();
      for (const part of PARTS.filter((p) => p.mesh === name)) {
        const box = new THREE.Box3(new THREE.Vector3(...part.box[0]), new THREE.Vector3(...part.box[1]));
        const tris = comps.filter((c) => box.containsPoint(c.lo) && box.containsPoint(c.hi)).flatMap((c) => c.tris);
        if (!tris.length) { console.warn('[khoang lái] không thấy chi tiết', part.id); continue; }
        tris.forEach((t) => taken.add(t));
        const m = partMesh(src, M, tris, new THREE.Vector3(...part.pivot));
        m.name = `Khoang_${part.id}`;
        wrap.add(m); rig[part.id] = m;
      }
      removeTriangles(src, taken);
    }
    if (rig.so) { rig.so.userData.rest = rig.so.geometry.attributes.position.array.slice(); rig.so.geometry.attributes.position.setUsage(THREE.DynamicDrawUsage); rig.so.frustumCulled = false; }
    ctx.rig = rig;
  },
  update(dt, ctx) {
    if (ctx.paused || ctx.camMode !== 'Cockpit' || ctx.car.specId === 'supercar_gt') return;
    const c = ctx.car, k = 1 - Math.exp(-dt / 0.045);
    if (rig.so) {
      const [tx, tz] = GATE[c.gear] || GATE[0], px = sx, pz = sz;
      // đi theo chữ H: phải về giữa theo chiều dọc rồi mới sang rãnh khác
      if (Math.abs(tx - sx) > 0.12 && Math.abs(sz) > 0.12) sz += (0 - sz) * k * 1.6;
      else { sx += (tx - sx) * k * 1.4; if (Math.abs(tx - sx) < 0.2) sz += (tz - sz) * k; }
      if (Math.abs(sx - px) + Math.abs(sz - pz) > 1e-4) poseShift(sx, sz);
    }
    const want = { con: c.clutchPedal ?? c.clutch ?? 0, phanh: c.brakePedal ?? 0, ga: c.throttle ?? 0 };
    for (const p of PARTS) if (p.press && rig[p.id]) {
      ped[p.id] += (Math.min(1, Math.max(0, want[p.id])) - ped[p.id]) * k;
      rig[p.id].rotation.x = -ped[p.id] * p.press * DEG;
    }
    if (rig.phanhtay) { hb += ((c.parkingBrake ? 1 : 0) - hb) * (1 - Math.exp(-dt / 0.07)); rig.phanhtay.rotation.x = (1 - hb) * 24 * DEG; }
  },
});
