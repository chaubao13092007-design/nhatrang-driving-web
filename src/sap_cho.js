// Bộ rải sạp chợ + người đi chợ dùng chung (chợ Đầm, quán vỉa hè Trần Phú). Hình sạp lấy từ dalat_stalls.js.
// Sạp gần vẽ đủ chi tiết, xa vẽ bản nhẹ; người: mảng định sẵn, mỗi lúc chỉ vẽ những người gần camera nhất.
import * as THREE from 'three';
import { h01, Mau } from './dalat_hero.js';
import { sapAo, sapLen, xeDoAn, sapNong, sapXa, bobanGhe, duChe, bat } from './dalat_stalls.js';
import { PeopleRenderer } from './people_nt.js';
import { LAYER_MAIN_ONLY } from './city_nt.js';

const HINH = { ao: [sapAo, 4], len: [sapLen, 3], xe: [xeDoAn, 3], nong: [sapNong, 3] }, geo = {};
const lay = (k, v) => geo[k + v] ||= { gan: HINH[k][0](v), xa: sapXa(k, v) };
const TAU = { du: [0xb9202a, 0x1f5fae, 0x1c7a4a, 0xe0a020, 0xd8d8d2, 0xc84a1a], bat: [0x1f7f6c, 0x3f9c8c, 0x2f8c7c, 0x7fb3a9, 0xa9b0ae, 0x3a6ea8, 0x5fa396], ban: [0xb81f1f, 0x1f46b0] };
let mat = null, matBat = null;

export class RaiSap {
  constructor(parent, name) {
    this.group = new THREE.Group(); this.group.name = name; parent.add(this.group); this.l = {}; this.lod = []; this.x = 1e9; this.z = 1e9;
    mat ||= Object.assign(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide }), { name: 'NT_Sap' }); matBat ||= Object.assign(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), { name: 'NT_Bat' });
    this.mat = mat;
  }
  them(k, x, y, z, yaw, seed) { (this.l[k] ||= []).push({ x, y, z, yaw, seed }); }
  dung() {
    const O = new THREE.Object3D(), C = new THREE.Color(), mt = (p) => { O.position.set(p.x, p.y, p.z); O.rotation.set(0, p.yaw, 0); O.updateMatrix(); return O.matrix.clone(); };
    for (const k of Object.keys(HINH)) for (let v = 0; v < HINH[k][1]; v++) { const list = (this.l[k] || []).filter((p) => Math.floor(h01(p.seed * 2.77) * HINH[k][1]) === v); if (!list.length) continue; const g = lay(k, v), mk = (geo_, n, bong) => { const o = new THREE.InstancedMesh(geo_, mat, list.length); o.name = `NT_Sap_${k}${n}`; o.castShadow = bong; o.receiveShadow = true; o.frustumCulled = false; o.count = 0; this.group.add(o); return o; }; this.lod.push({ list, m: list.map(mt), gan: mk(g.gan, '', k === 'ao' || k === 'xe'), xa: mk(g.xa, '_xa', false) }); }
    for (const [k, f, m] of [['ban', bobanGhe, mat], ['du', duChe, matBat], ['bat', bat, matBat]]) { const list = this.l[k]; if (!list) continue; const o = new THREE.InstancedMesh(geo[k] ||= f(), m, list.length); o.name = 'NT_Sap_' + k; o.castShadow = o.receiveShadow = true; list.forEach((p, i) => { o.setMatrixAt(i, mt(p)); o.setColorAt(i, C.setHex(TAU[k][Math.floor(h01(p.seed * 1.37) * TAU[k].length)])); }); o.computeBoundingSphere(); this.group.add(o); }
    return this;
  }
  update(cam) {
    if (Math.hypot(cam.x - this.x, cam.z - this.z) < 6) return; this.x = cam.x; this.z = cam.z;
    for (const L of this.lod) { let a = 0, b = 0; L.list.forEach((p, i) => { const d = (p.x - cam.x) ** 2 + (p.z - cam.z) ** 2; if (d < 40 * 40) L.gan.setMatrixAt(a++, L.m[i]); else if (d < 230 * 230) L.xa.setMatrixAt(b++, L.m[i]); }); L.gan.count = a; L.xa.count = b; L.gan.visible = a > 0; L.xa.visible = b > 0; L.gan.instanceMatrix.needsUpdate = L.xa.instanceMatrix.needsUpdate = true; }
  }
}

// người: { x, y, z, yaw, seed, st, talk } đứng yên; hoặc { duong: [[x, z]…], y, off, s, v } đi qua lại theo tuyến
export class NguoiCho {
  constructor(parent, list, max) {
    this.r = new PeopleRenderer({ parent, layer: LAYER_MAIN_ONLY, max }); this.max = max; this.list = list; this.chon = []; this.t = 9;
    for (const p of list) { p.style = p.st || 0; p.look = PeopleRenderer.look(p.style, p.seed | 0); p.scale = p.look.height / 1.65; p.phase = h01(p.seed); p.speed = 0; p.dx = p.dz = 0; p.talk = !!p.talk; if (p.duong) { p.d = [0]; for (let i = 1; i < p.duong.length; i++) p.d.push(p.d[i - 1] + Math.hypot(p.duong[i][0] - p.duong[i - 1][0], p.duong[i][1] - p.duong[i - 1][1])); } else { p.x0 = p.x; p.z0 = p.z; } }
  }
  _dat(p, dt) {
    if (!p.duong) { p.x = p.x0; p.z = p.z0; return; }
    const D = p.d; let i = 0; while (i < D.length - 2 && D[i + 1] < p.s) i++; const a = p.duong[i], b = p.duong[i + 1], L = D[i + 1] - D[i] || 1, u = (p.s - D[i]) / L, tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L, k = Math.sign(p.v);
    p.x = a[0] + (b[0] - a[0]) * u - tz * p.off; p.z = a[1] + (b[1] - a[1]) * u + tx * p.off; p.yaw = Math.atan2(tx * k, tz * k); p.speed = Math.abs(p.v); p.phase += p.speed * dt / PeopleRenderer.cycleLength(p.speed, p.scale, p.look);
  }
  update(dt, time, cam, xe, vXe, n) {
    n = Math.min(this.max, n); this.t += dt;
    if (this.t > 0.5) { this.t = 0; const l = []; for (const p of this.list) { if (p.an) continue; this._dat(p, 0); const d = (p.x - cam.x) ** 2 + (p.z - cam.z) ** 2; if (d < 170 * 170) l.push([d, p]); } l.sort((a, b) => a[0] - b[0]); this.chon = l.slice(0, n).map((q) => q[1]); }
    for (const p of this.list) if (p.duong) { p.s += p.v * dt; const L = p.d[p.d.length - 1]; if (p.s > L || p.s < 0) { p.v = -p.v; p.s = Math.max(0, Math.min(L, p.s)); } }
    this.r.begin(cam); const f = Math.min(1, dt * 5);
    for (const p of this.chon) { this._dat(p, dt); const ax = p.x - xe.x, az = p.z - xe.z, d = Math.hypot(ax, az) || 1, R = 2.5 + Math.min(2.2, vXe * 0.35), k = d < R ? (R - d) / d : 0; p.dx += (ax * k - p.dx) * f; p.dz += (az * k - p.dz) * f; p.x += p.dx; p.z += p.dz; this.r.add(p); }
    this.r.end(time);
  }
  an() { this.r.begin({ x: 1e6, z: 1e6 }); this.r.end(0); }
}

// bóng đèn: list [x, y, z, k] (k 0 vàng ấm, 1 xanh, 2 tím, 3 trắng to)
export function dungBong(parent, list, name) {
  const MB = [[7, 4.2, 1.7], [1.6, 2.6, 9], [6.5, 1.6, 7], [9, 9.6, 10]], O = new THREE.Object3D(), C = new THREE.Color(), m = new THREE.MeshBasicMaterial({ toneMapped: false }), o = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.055, 0), m, list.length); m.name = o.name = name;
  list.forEach((b, i) => { O.position.set(b[0], b[1], b[2]); O.scale.setScalar(b[3] === 3 ? 1.35 : 0.8); O.updateMatrix(); o.setMatrixAt(i, O.matrix); o.setColorAt(i, C.setRGB(...MB[b[3] || 0])); }); o.computeBoundingSphere(); o.layers.set(LAYER_MAIN_ONLY); parent.add(o); return o;
}
export { Mau, h01 };
