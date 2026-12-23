// Đồ vật đời thường quanh xe, dựng dần theo chỗ đang đi (không giữ cả thành phố trong bộ nhớ):
//  - trước cửa từng nhà: xe máy dựng, chậu cây, thùng xốp trồng rau, ghế nhựa, bao rác, tấm bắc xe lên vỉa hè;
//  - phố cũ trong nội thành: cột điện một bên đường với chùm dây cáp chằng chịt (khu đô thị mới đi dây ngầm nên không có).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { registerFeature } from '../core/features.js';
import { LAYER_MAIN_ONLY } from '../city_nt.js';
import { makeUtilityPoleGeo } from '../street_life.js';
import { makeParkedBikeGeometries, makeVehicleMesh, setParkedInstance } from '../vehicles_ai.js';

const R_THAP = { Thap: 0, Vua: 75, Cao: 110, SieuThuc: 140 }, R_WIRE = 330, Y = 0.15;
const h = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const BIKE = [0xb3261e, 0xe8ecef, 0x1c232d, 0x1d3f9e, 0x59636f, 0x0f5f57, 0x202020, 0x7f1a1a];
const KINDS = ['pot', 'foam', 'stool', 'bag', 'ramp'];
let S = null, radius = 75;

function paint(g, hex) { // màu đỉnh, bỏ uv để gộp được
  const c = new THREE.Color(hex), n = g.toNonIndexed(), a = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; }
  n.setAttribute('color', new THREE.BufferAttribute(a, 3)); n.deleteAttribute('uv'); return n;
}
function blades(n, r, y0, len, w, cols, seed) { // lá thật bằng tam giác, không cần ảnh khoét lỗ
  const pos = [], col = [], c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + h(seed + i) * 0.6, L = len * (0.6 + 0.6 * h(seed + i * 3)), out = 0.25 + 0.55 * h(seed + i * 5), bx = Math.cos(a), bz = Math.sin(a), sx = -bz * w, sz = bx * w, r0 = r * h(seed + i * 7);
    const P = [[r0, y0, 0.5], [r0 + L * out * 0.5, y0 + L * 0.75, 1], [r0 + L * out, y0 + L * (1 - out * 0.45), 0.05]];
    c.setHex(cols[i % cols.length]).multiplyScalar(0.7 + 0.6 * h(seed + i * 11));
    for (let k = 0; k < 2; k++) {
      const [ra, ya, wa] = P[k], [rb, yb, wb] = P[k + 1], A = [bx * ra + sx * wa, ya, bz * ra + sz * wa], B = [bx * ra - sx * wa, ya, bz * ra - sz * wa], C = [bx * rb + sx * wb, yb, bz * rb + sz * wb], D = [bx * rb - sx * wb, yb, bz * rb - sz * wb];
      for (const p of [A, B, C, B, D, C]) { pos.push(...p); col.push(c.r, c.g, c.b); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}
const cyl = (a, b, t, s, y, hex) => { const g = new THREE.CylinderGeometry(a, b, t, s); g.translate(0, y, 0); return paint(g, hex); };
const box = (x, y, z, px, py, pz, hex) => { const g = new THREE.BoxGeometry(x, y, z); g.translate(px, py, pz); return paint(g, hex); };

function geos() {
  const stool = (x, z, hex) => { const g = new THREE.CylinderGeometry(0.13, 0.18, 0.30, 4, 1, true); g.rotateY(Math.PI / 4); g.translate(x, 0.15, z); const t = new THREE.BoxGeometry(0.21, 0.025, 0.21); t.translate(x, 0.305, z); return [paint(g, hex), paint(t, hex)]; };
  const bag = new THREE.IcosahedronGeometry(0.24, 1); bag.scale(1, 0.8, 0.9); bag.translate(0, 0.18, 0);
  const bag2 = new THREE.IcosahedronGeometry(0.17, 1); bag2.scale(1, 0.85, 1); bag2.translate(0.32, 0.13, 0.1);
  // tấm tôn bắc xe: dốc từ mặt vỉa xuống lòng đường (+z), rộng 45 cm
  const ramp = new THREE.BufferGeometry(); const w = 0.24, t = 0.155, d = 0.42;
  ramp.setAttribute('position', new THREE.Float32BufferAttribute([-w, t, 0, w, t, 0, w, 0.01, d, -w, t, 0, w, 0.01, d, -w, 0.01, d, -w, t, 0, -w, 0.01, d, -w, 0, 0, w, t, 0, w, 0, 0, w, 0.01, d].map((v, i) => (i % 3 === 1 ? v - Y : v)), 3)); ramp.computeVertexNormals();
  return {
    pot: mergeGeometries([cyl(0.19, 0.13, 0.30, 9, 0.15, 0x8a4b32), cyl(0.165, 0.165, 0.01, 9, 0.29, 0x2c2118), blades(20, 0.08, 0.28, 0.75, 0.045, [0x2f5a24, 0x3f6e2c, 0x587f35], 3)]),
    foam: mergeGeometries([box(0.62, 0.28, 0.40, 0, 0.14, 0, 0xcfcdc6), box(0.54, 0.02, 0.32, 0, 0.275, 0, 0x33261b), blades(26, 0.26, 0.27, 0.34, 0.035, [0x4d8a2f, 0x3c7427, 0x6c9a3d], 31)]),
    stool: mergeGeometries([...stool(0, 0, 0xffffff), ...stool(0.46, 0.18, 0xffffff), ...stool(0.12, 0.52, 0xffffff)]),
    bag: mergeGeometries([paint(bag, 0x1b1d20), paint(bag2, 0x3a4a63)]),
    ramp: paint(ramp, 0x6f665c),
  };
}

function build(ctx) {
  const map = ctx.map, g = geos(), root = new THREE.Group(); root.name = 'NT_DoVatPho';
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }); mat.name = 'NT_DoVatPho';
  const mk = (geo, cap, name, m = mat) => { const o = new THREE.InstancedMesh(geo, m, cap); o.count = 0; o.name = name; o.frustumCulled = false; o.receiveShadow = true; o.castShadow = false; o.layers.set(LAYER_MAIN_ONLY); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); root.add(o); return o; };
  const mesh = {}, cap = { pot: 420, foam: 160, stool: 140, bag: 90, ramp: 260 };
  for (const k of KINDS) { mesh[k] = mk(g[k], cap[k], 'NT_do_' + k); mesh[k].setColorAt(0, new THREE.Color(1, 1, 1)); mesh[k].instanceColor.setUsage(THREE.DynamicDrawUsage); }
  for (const k of ['pot', 'stool']) mesh[k].castShadow = true;
  const bg = makeParkedBikeGeometries(), bike = [];
  for (const [i, near] of [[0, 1], [1, 1], [0, 0]]) { const m = makeVehicleMesh(near ? bg[i].near : bg[i].far, near ? 110 : 260); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.castShadow = !!near; m.frustumCulled = true; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); m.userData.noFarShadow = true; m.layers.set(LAYER_MAIN_ONLY); m.name = 'NT_xe_dung' + bike.length; root.add(m); bike.push(m); }
  const pole = mk(makeUtilityPoleGeo(), 160, 'NT_cot_dien_ngo', new THREE.MeshStandardMaterial({ color: 0x8f9499, roughness: 0.9 }));
  const coil = new THREE.TorusGeometry(0.24, 0.045, 5, 12); coil.rotateY(Math.PI / 2); coil.translate(0.14, 6.1, 0.1);
  const dark = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.8, side: THREE.DoubleSide }); dark.name = 'NT_day_dien';
  const coils = mk(coil, 160, 'NT_cuon_cap', dark);
  const wg = new THREE.BufferGeometry(), WCAP = 160 * 9 * 7 * 12;
  wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(WCAP * 3), 3).setUsage(THREE.DynamicDrawUsage)); wg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(WCAP * 3), 3).setUsage(THREE.DynamicDrawUsage)); wg.setDrawRange(0, 0);
  const wires = new THREE.Mesh(wg, dark); wires.name = 'NT_day_dien_ngo'; wires.frustumCulled = false; wires.layers.set(LAYER_MAIN_ONLY); wires.userData.ignoreGTAO = true; root.add(wires);
  map.city.group.add(root);
  // phố nội thành có dây nổi: tên phố thật (bỏ mã đường khu đô thị), nằm trong vùng phố cũ
  const old = new Set(['2 Tháng 4', 'Thái Nguyên', 'Lê Hồng Phong', 'Thống Nhất', 'Quang Trung', 'Yersin', 'Nguyễn Thiện Thuật', 'Trần Phú', 'Phạm Văn Đồng', '23 Tháng 10']);
  const polys = [];
  for (const [name, segs] of Object.entries(map.city.data.road_names || {})) {
    if (old.has(name) || /số|^[A-Z0-9-]+$/i.test(name.replace(/\s/g, '')) || !Array.isArray(segs)) continue;
    for (const p of segs) { if (!Array.isArray(p) || p.length < 2) continue; const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]), b = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]; if ((b[0] + b[1]) / 2 > -115 || (b[0] + b[1]) / 2 < -1600) continue; polys.push({ p, b, name, poles: null }); }
  }
  return { root, mesh, bike, pole, coils, wires, polys, cells: new Map(), cx: 1e9, cz: 1e9, wx: 1e9, wz: 1e9, t: 0 };
}

// đồ trước cửa mỗi nhà trong một ô phố (tính một lần rồi giữ lại)
function itemsOf(c, inRoad) {
  const out = [];
  for (const g of c.list) {
    const [ox, oz, ux, uz, , , W] = g, nx = -g[4], nz = -g[5]; if (W < 2.8) continue; // trong dữ liệu, n hướng vào trong nhà
    const s = Math.abs(ox * 7.31 + oz * 3.17) % 9973, at = (k, o) => [ox + ux * W * k + nx * o, oz + uz * W * k + nz * o], face = Math.atan2(nx, nz), free = (p, m) => inRoad(p[0], p[1]) < -m;
    if (h(s) < 0.34) for (let i = 0, n = h(s + 1) < 0.4 ? 2 : 1; i < n; i++) { const p = at(0.32 + 0.24 * i + 0.1 * h(s + 2), 1.25); if (free(p, 0.7)) out.push(['bike', p[0], p[1], face + Math.PI * 0.5 + (h(s + 3 + i) - 0.5) * 0.5 + (h(s + 4) < 0.5 ? 1.2 : 0), 1, s + i]); }
    if (h(s + 5) < 0.42) for (let i = 0, n = 1 + Math.floor(h(s + 6) * 3), e = h(s + 7) < 0.5 ? 0.06 : 0.94; i < n; i++) { const p = at(e + (e < 0.5 ? 1 : -1) * i * 0.48 / W, 0.36 + 0.1 * h(s + 8 + i)); if (free(p, 0.3)) out.push(['pot', p[0], p[1], h(s + 9 + i) * 6.28, 0.7 + 0.75 * h(s + 10 + i), s + i]); }
    if (h(s + 12) < 0.13) { const p = at(0.8, 0.42); if (free(p, 0.4)) out.push(['foam', p[0], p[1], face, 1, s]); }
    if (h(s + 13) < 0.10) { const p = at(0.5, 0.9); if (free(p, 0.8)) out.push(['stool', p[0], p[1], h(s + 14) * 6.28, 1, s]); }
    let k = 0; const road = (h(s + 15) < 0.30 || h(s + 16) < 0.07) && (() => { for (k = 1; k < 7; k += 0.1) { const p = at(0.5, k); if (inRoad(p[0], p[1]) > 0) return true; } return false; })();
    if (road && h(s + 15) < 0.30) { const p = at(0.5, k - 0.03); out.push(['ramp', p[0], p[1], face, 1, s]); }
    if (road && h(s + 16) < 0.07 && k > 1.6) { const p = at(0.15, k - 0.55); out.push(['bag', p[0], p[1], h(s + 17) * 6.28, 0.8 + 0.5 * h(s + 18), s]); }
  }
  return out;
}

const D = new THREE.Object3D(), C = new THREE.Color();
function fillItems(s, cam, fronts, inRoad) {
  const n = { pot: 0, foam: 0, stool: 0, bag: 0, ramp: 0 }, b = [0, 0, 0], r2 = radius * radius, CELL = 100;
  for (let i = Math.floor((cam.x - radius) / CELL); i <= Math.floor((cam.x + radius) / CELL); i++) for (let j = Math.floor((cam.z - radius) / CELL); j <= Math.floor((cam.z + radius) / CELL); j++) {
    const key = i * 100003 + j, c = fronts.cells.get(key); if (!c) continue;
    let it = s.cells.get(key); if (!it) { it = itemsOf(c, inRoad); s.cells.set(key, it); if (s.cells.size > 80) s.cells.delete(s.cells.keys().next().value); }
    for (const [k, x, z, yaw, sc, seed] of it) {
      const dd = (x - cam.x) ** 2 + (z - cam.z) ** 2; if (dd > r2) continue;
      D.position.set(x, Y, z);
      if (k === 'bike') {
        const near = dd < 54 * 54, q = near ? (h(seed * 3.1) < 0.55 ? 0 : 1) : 2, m = s.bike[q]; if (b[q] >= m.instanceMatrix.count) continue;
        D.rotation.set(0, yaw, -0.14); D.scale.setScalar(1); D.updateMatrix(); C.setHex(BIKE[Math.floor(h(seed + 77) * BIKE.length)]); setParkedInstance(m, b[q]++, D.matrix, C, seed, near); continue;
      }
      const m = s.mesh[k]; if (n[k] >= m.instanceMatrix.count) continue;
      D.rotation.set(0, yaw, 0); D.scale.setScalar(sc); D.updateMatrix(); m.setMatrixAt(n[k], D.matrix);
      if (k === 'stool') C.setHex([0xb8261f, 0x1f4fb0, 0xc9402b, 0x2a7a52][Math.floor(h(seed + 5) * 4)]); else { const v = 0.8 + 0.4 * h(seed + 21); C.setRGB(v, v, v); }
      m.setColorAt(n[k]++, C);
    }
  }
  for (const k of KINDS) { const m = s.mesh[k]; m.count = n[k]; m.visible = n[k] > 0; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }
  s.bike.forEach((m, q) => { m.count = b[q]; m.visible = b[q] > 0; m.instanceMatrix.needsUpdate = true; for (const a of ['iColor', 'iMisc', 'iState']) m.geometry.attributes[a].needsUpdate = true; });
}

function polesOf(o, inRoad) { // cột cách nhau ~34 m, sát mép vỉa hè một bên đường
  const out = []; let acc = 12; const side = h(o.name.length * 13 + o.p[0][0]) < 0.5 ? -1 : 1;
  for (let j = 0; j < o.p.length - 1; j++) {
    const [ax, az] = o.p[j], [bx, bz] = o.p[j + 1], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < 1) continue;
    const rx = -dz / L * side, rz = dx / L * side;
    let d = acc; for (; d <= L; d += 34) {
      const cx = ax + dx * d / L, cz = az + dz * d / L; if (cz < -2050 && cz > -2580 && cx > -1100) continue; // trên sông
      for (let k = 1.5; k < 14; k += 0.15) if (inRoad(cx + rx * k, cz + rz * k) < -0.45) { out.push([cx + rx * k, cz + rz * k, Math.atan2(dx, dz), rx, rz]); break; }
    }
    acc = d - L;
  }
  return out;
}

function fillWires(s, cam, inRoad) {
  const P = s.wires.geometry.attributes.position, N = s.wires.geometry.attributes.normal, pa = P.array, na = N.array, capV = P.count; let v = 0, np = 0;
  const quad = (ax, ay, az, bx, by, bz, ox, oy, oz, nx, ny, nz) => {
    if (v + 6 > capV) return;
    for (const [x, y, z, k] of [[ax, ay, az, 1], [ax, ay, az, -1], [bx, by, bz, 1], [ax, ay, az, -1], [bx, by, bz, -1], [bx, by, bz, 1]]) { pa[v * 3] = x + ox * k; pa[v * 3 + 1] = y + oy * k; pa[v * 3 + 2] = z + oz * k; na[v * 3] = nx; na[v * 3 + 1] = ny; na[v * 3 + 2] = nz; v++; }
  };
  const cable = (a, b, sag, t) => { // hai dải chữ thập nên nhìn hướng nào cũng có bề dày
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, sx = -(b[2] - a[2]) / L, sz = (b[0] - a[0]) / L, n = 7; let p = a;
    for (let i = 1; i <= n; i++) { const u = i / n, q = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - 4 * sag * u * (1 - u), a[2] + (b[2] - a[2]) * u]; quad(...p, ...q, 0, t, 0, sx, 0, sz); if (t > 0.012) quad(...p, ...q, sx * t, 0, sz * t, 0, 1, 0); p = q; }
  };
  for (const o of s.polys) {
    const [x0, x1, z0, z1] = o.b, dx = Math.max(x0 - cam.x, 0, cam.x - x1), dz = Math.max(z0 - cam.z, 0, cam.z - z1); if (dx * dx + dz * dz > R_WIRE * R_WIRE) continue;
    o.poles ||= polesOf(o, inRoad);
    let prev = null;
    for (const q of o.poles) {
      const [x, z, yaw, rx, rz] = q, near = (x - cam.x) ** 2 + (z - cam.z) ** 2 < R_WIRE * R_WIRE;
      if (near && np < s.pole.instanceMatrix.count) {
        D.position.set(x, Y, z); D.rotation.set(0, yaw, 0); D.scale.setScalar(1); D.updateMatrix(); s.pole.setMatrixAt(np, D.matrix); D.position.y = Y - 0.5 * h(x); D.updateMatrix(); s.coils.setMatrixAt(np, D.matrix); np++;
        const e = Math.abs(x * 3 + z) % 997, cx = Math.sin(yaw), cz = Math.cos(yaw); // dây rẽ vào nhà
        for (let i = 0; i < 3; i++) if (h(e + i) < 0.7) { const al = (h(e + i + 5) - 0.5) * 14; cable([x, 7.1, z], [x + rx * 3.4 + cx * al, 4.6 + h(e + i + 9) * 1.4, z + rz * 3.4 + cz * al], 0.35, 0.010); }
      }
      if (prev && near) {
        const L = Math.hypot(x - prev[0], z - prev[1]);
        if (L > 8 && L < 74) {
          const a = prev, e = Math.abs(x + z * 5) % 991, ln = (lat, y, sag, t) => cable([a[0] + Math.cos(a[2]) * lat, Y + y, a[1] - Math.sin(a[2]) * lat], [x + Math.cos(yaw) * lat, Y + y, z - Math.sin(yaw) * lat], sag * Math.min(1.7, (L / 34) ** 1.4), t);
          for (const l of [-0.72, 0, 0.72]) ln(l, 8.32, 0.45, 0.009);
          ln(-0.35, 7.45, 0.6, 0.016); ln(0.12, 6.6, 0.75 + 0.3 * h(e), 0.042); ln(0.17, 6.35, 0.9 + 0.35 * h(e + 1), 0.028); ln(0.10, 6.2, 0.8 + 0.7 * h(e + 2), 0.014);
        }
      }
      prev = q;
    }
  }
  s.wires.geometry.setDrawRange(0, v); s.wires.visible = v > 0; P.clearUpdateRanges(); N.clearUpdateRanges(); P.addUpdateRange(0, v * 3); N.addUpdateRange(0, v * 3); P.needsUpdate = N.needsUpdate = true;
  s.pole.count = s.coils.count = np; s.pole.visible = s.coils.visible = np > 0; s.pole.instanceMatrix.needsUpdate = s.coils.instanceMatrix.needsUpdate = true;
}

registerFeature({
  id: 'street-dress',
  order: 150,
  init(ctx) { if (ctx.map.inRoad && ctx.map.city?.fronts) S = build(ctx); },
  onPresetChange(name) { radius = R_THAP[name] ?? 75; if (S) S.cx = 1e9; },
  update(dt, ctx) {
    if (!S) return;
    const cam = ctx.camera.position, city = !ctx.map.inMountain && cam.x > ctx.cityWestLimit && radius > 0;
    S.root.visible = city; if (!city) return;
    if (Math.hypot(cam.x - S.cx, cam.z - S.cz) > 9) { S.cx = cam.x; S.cz = cam.z; fillItems(S, cam, ctx.map.city.fronts, ctx.map.inRoad); }
    else if (Math.hypot(cam.x - S.wx, cam.z - S.wz) > 45) { S.wx = cam.x; S.wz = cam.z; fillWires(S, cam, ctx.map.inRoad); }
  },
});
export const streetDress = { get state() { return S; } };
