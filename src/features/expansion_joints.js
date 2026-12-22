// Khe co giãn ở hai đầu các cầu cao: khe thép + cao su ngang đường, xe nảy nhẹ (surface_physics.js), tiếng 'cộp-cộp'
// trục trước rồi trục sau. Vị trí lấy từ data.bridges của thành phố (2 đầu cầu); dữ liệu không có nhịp giữa nên không bịa thêm.
import * as THREE from 'three';
import { registerFeature } from '../core/features.js';
import { LAYER_MAIN_ONLY } from '../city_nt.js';

const INSET = 1.2;  // m, khe nằm lùi vào trong cầu
const HALF = 0.2;   // nửa bề rộng khe (khớp surface_physics._joint)
const prevU = new Float32Array(4), lastHit = new Float32Array(2);
let joints = [], cur = null, step = 0, clock = 0;

// [x, z, ux, uz]: đầu cầu + hướng đi vào cầu
function bridgeEnds(b) {
  const ends = [];
  const add = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; ends.push([p[0], p[1], (q[0] - p[0]) / l, (q[1] - p[1]) / l]); };
  if (!b.lines) { add(b.a, b.b); add(b.b, b.a); return ends; }
  // cầu nhiều nhánh: chỉ lấy đầu nhánh không chạm nhánh khác (chỗ nối xuống đất), bỏ vòng xuyến khép kín
  const touches = (p, line) => line.some((v, k) => {
    if (!k) return false;
    const a = line[k - 1], dx = v[0] - a[0], dz = v[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]) < 2.5;
  });
  b.lines.forEach((ln, i) => {
    const first = ln[0], last = ln[ln.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 1) return;
    for (const [p, q] of [[first, ln[1]], [last, ln[ln.length - 2]]]) if (!b.lines.some((o, j) => j !== i && touches(p, o))) add(p, q);
  });
  return ends;
}

// bề ngang lòng đường tại chỗ đặt khe (dò theo đồ thị làn), mỗi chiều một đoạn nếu có dải phân cách
export function findJoints(bridges, inRoad) {
  const out = [];
  for (const br of bridges || []) for (const [ex, ez, ux, uz] of bridgeEnds(br)) {
    const x = ex + ux * INSET, z = ez + uz * INSET;
    let s = null;
    for (let o = -30; o <= 30.01; o += 0.25) {
      const inside = o < 30 && inRoad(x - uz * o, z + ux * o) > 0;
      if (inside && s === null) s = o;
      if (inside || s === null) continue;
      const a = s, b = o - 0.25; s = null;
      if (a > 3 || b < -3 || b - a < 1.5) continue;
      // gộp với khe đã có ở cùng đầu cầu (hai nhánh một chiều của cùng mặt cầu)
      const cx = x - uz * (a + b) / 2, cz = z + ux * (a + b) / 2;
      const old = out.find((j) => {
        if (Math.abs(j.ux * ux + j.uz * uz) < 0.8) return false;
        const dx = cx - j.x, dz = cz - j.z, l = dz * j.ux - dx * j.uz;
        return Math.abs(dx * j.ux + dz * j.uz) < 8 && l + (b - a) / 2 > j.a && l - (b - a) / 2 < j.b;
      });
      if (old) {
        const l = (cz - old.z) * old.ux - (cx - old.x) * old.uz;
        old.a = Math.min(old.a, l - (b - a) / 2); old.b = Math.max(old.b, l + (b - a) / 2);
      } else out.push({ name: br.name, x, z, ux, uz, a, b });
    }
  }
  return out;
}

function makeTexture() {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128; // ngang ảnh = dọc cầu 0,4 m, dọc ảnh = 0,5 m ngang đường
  const c = cv.getContext('2d');
  c.fillStyle = '#77797c'; c.fillRect(0, 0, 64, 128);
  c.fillStyle = '#56585c'; c.fillRect(0, 0, 4, 128); c.fillRect(60, 0, 4, 128); // mép bê tông nhựa trám
  c.fillStyle = '#141416'; c.fillRect(23, 0, 18, 128); // dải cao su
  c.fillStyle = '#8b8e92';
  for (let y = 0; y < 128; y += 16) { c.fillRect(23, y, 6, 8); c.fillRect(35, y + 8, 6, 8); } // răng lược hai bản thép cài nhau
  c.fillStyle = '#3a3b3e';
  for (let y = 8; y < 128; y += 32) for (const x of [12, 52]) { c.beginPath(); c.arc(x, y, 3.5, 0, 6.3); c.fill(); } // bu lông
  for (let i = 0; i < 500; i++) { c.fillStyle = `rgba(${i % 2 ? '20,18,16' : '150,150,150'},0.25)`; c.fillRect((i * 37) % 64, (i * 53) % 128, 2, 2); }
  const t = new THREE.CanvasTexture(cv);
  t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function makeMesh(list) {
  const pos = [], nor = [], uv = [], idx = [];
  for (const j of list) {
    const n = pos.length / 3;
    for (const [side, l] of [[-1, j.a], [1, j.a], [-1, j.b], [1, j.b]]) {
      pos.push(j.x - j.uz * l + j.ux * HALF * side, 0.012, j.z + j.ux * l + j.uz * HALF * side);
      nor.push(0, 1, 0); uv.push(side < 0 ? 0 : 1, l * 2);
    }
    idx.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: makeTexture(), roughness: 0.55, metalness: 0.35, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }));
  m.name = 'NT_ExpansionJoints'; m.receiveShadow = true; m.layers.set(LAYER_MAIN_ONLY);
  m.matrixAutoUpdate = false;
  return m;
}

registerFeature({
  id: 'expansion-joints',
  order: 12, // sau road-feel (cần ctx.road)
  init(ctx) {
    const bridges = ctx.map.city?.data?.bridges;
    if (!bridges || !ctx.map.inRoad) return;
    joints = findJoints(bridges, ctx.map.inRoad);
    if (!joints.length) return;
    const m = makeMesh(joints);
    ctx.scene.add(m);
    m.updateMatrixWorld(true);
    ctx.road.setJoints(joints);
  },
  update(dt, ctx) {
    step = 0; // nhịp vật lý đầu tiên của khung kế tiếp
    const p = ctx.car.carGroup.position;
    let near = null;
    for (let i = 0; i < joints.length; i++) {
      const j = joints[i], dx = p.x - j.x, dz = p.z - j.z;
      if (dx * dx + dz * dz < 45 * 45) { near = j; break; }
    }
    if (near !== cur) { cur = near; prevU.fill(0); }
  },
  // bánh đổi phía so với khe = vừa qua khe; mỗi trục kêu một tiếng
  fixedStep(dt, ctx) {
    clock += dt;
    const delay = step++ * dt, j = cur;
    if (!j) return;
    const wheels = ctx.car.wheels;
    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i];
      if (!w.grounded || !w.hitPoint) { prevU[i] = 0; continue; }
      const dx = w.hitPoint.x - j.x, dz = w.hitPoint.z - j.z, u = dx * j.ux + dz * j.uz, l = dz * j.ux - dx * j.uz;
      const crossed = prevU[i] * u < 0 && Math.abs(u) < 1 && Math.abs(prevU[i]) < 1 && l > j.a && l < j.b && w.hitPoint.y < 0.5 && w.hitPoint.y > -0.5;
      prevU[i] = u;
      if (!crossed) continue;
      const rear = w.front ? 0 : 1, v = Math.abs(ctx.car.speedMS);
      if (clock - lastHit[rear] < 0.06 || v < 0.3) continue; // bánh còn lại của cùng trục
      lastHit[rear] = clock;
      ctx.audio.playJoint?.(rear, v, delay);
    }
  },
});
