// KHU ĐÈO (đèo Khánh Lê): dựng hình từ MountainField.
//  - Địa hình: cây tứ phân, lưới 48×48 ô mỗi tấm, ô 1 m sát xe tới 32 m ở xa, mỗi khung dựng tối đa 1 tấm.
//  - Xa hơn ~450 m mặt đất được nâng theo tán rừng nên nhìn từ xa là thảm rừng gồ ghề, không phải đồi trọc.
//  - Núi ngoài 3,6 km: lưới thưa tới 24 km, cũng từ dữ liệu độ cao thật.
//  - Con đường, lề, rãnh, hộ lan, cọc tiêu, biển; va chạm nạp theo vị trí xe.
import * as THREE from 'three';
import { SHOULDER, DITCH, vnoise } from './mountain_field.js';
import { terrainMaterial, roadMaterial, sideMaterial, ridgeMaterial, rockMaterial } from './mountain_materials.js';
import { addHeadlightRetro } from './city_nt.js';

const N = 48, N1 = N + 1, ROOT = N * 32;         // ô lớn nhất 32 m
const SPLIT = 0.88;                              // chia nhỏ khi gần hơn SPLIT × cạnh tấm
const PIECE = 60;                                // số mẫu (4 m) mỗi khúc đường
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const PHYS_TILE = 24, PHYS_CELL = 2;

let gridIndex = null;
function sharedIndex() {
  if (gridIndex) return gridIndex;
  const id = []; const at = (i, j) => j * N1 + i;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1); if ((i + j) & 1) id.push(a, c, b, b, c, d); else id.push(a, c, d, a, d, b); }
  // váy che khe hở giữa hai tấm khác cỡ
  const rim = [];
  for (let i = 0; i < N; i++) rim.push(at(i, 0)); for (let j = 0; j < N; j++) rim.push(at(N, j)); for (let i = N; i > 0; i--) rim.push(at(i, N)); for (let j = N; j > 0; j--) rim.push(at(0, j));
  const base = N1 * N1, m = rim.length;
  for (let k = 0; k < m; k++) { const a = rim[k], b = rim[(k + 1) % m], c = base + k, d = base + (k + 1) % m; id.push(a, b, c, b, d, c); }
  gridIndex = { index: new THREE.BufferAttribute(new Uint16Array(id), 1), rim };
  return gridIndex;
}

export class Mountain {
  constructor({ field, parent, RAPIER, world, offset, asphaltMat, id = 'khanhle', bare = false, forest = {} }) {
    this.f = field; this.id = id; this.forest = forest; // forest: { pine, bamboo, fern } mức cây theo độ cao
    this.half = field.half; this.RAPIER = RAPIER; this.world = world; this.off = offset;
    this.group = new THREE.Group(); this.group.name = 'Khu_Deo'; this.group.position.set(offset.x, 0, offset.z);
    parent.add(this.group);
    this.uniforms = { uWet: { value: 0 }, uNight: { value: 0 }, uOff: { value: new THREE.Vector2(offset.x, offset.z) }, tC: { value: null }, tN: { value: null }, uTex: { value: 0 }, uMeters: { value: new Float32Array([2.2, 2.5, 4, 2, 1.8]) }, uMark: { value: bare ? 0 : 1 }, uTrack: { value: field.halfW < 3.5 ? 1.45 : 1.95 } };
    this.mat = terrainMaterial(this.uniforms);
    this.nodes = new Map(); this.pool = []; this.queue = []; this.want = new Set();
    this._h = new Float32Array((N1 + 2) * (N1 + 2));
    this.phys = new Map(); this.pieceBody = new Map();
    this.cam = new THREE.Vector3(1e9, 0, 0);
    this.trunks = null; // (piece) => [{x,y,z,r,h}] do bộ rải cây cung cấp
    this._ridges();
    this._road(asphaltMat);
    this.rockMat = rockMaterial(this.uniforms);
  }

  toLocal(x, z, o) { o.x = x - this.off.x; o.z = z - this.off.z; return o; }
  contains(x, z) { const h = this.half + 300; return Math.abs(x - this.off.x) < h && Math.abs(z - this.off.z) < h; }

  // ------------------------------------------------ địa hình
  _build(node) {
    const { x0, z0, cell } = node, f = this.f, H = this._h, W = N1 + 2, far = cell >= 8;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const x = x0 + (i - 1) * cell, z = z0 + (j - 1) * cell;
      let h = f.height(x, z, cell);
      if (far) { const q = f.near(x, z), open = smooth(13, 30, q.d); h += open * (7 + 6 * vnoise(x * 0.05, z * 0.05) + 5 * vnoise(x * 0.13 + 8, z * 0.13)); }
      H[j * W + i] = h;
    }
    let g = this.pool.pop();
    const { index, rim } = sharedIndex(), nv = N1 * N1 + rim.length;
    if (!g) {
      g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(nv * 4), 4, true));
      g.setAttribute('aG', new THREE.BufferAttribute(new Uint8Array(nv * 4), 4, true));
      g.setIndex(index); g.boundingSphere = new THREE.Sphere();
    }
    const P = g.attributes.position.array, Q = g.attributes.normal.array, A = g.attributes.aG.array;
    let lo = 1e9, hi = -1e9;
    for (let j = 0; j < N1; j++) for (let i = 0; i < N1; i++) {
      const k = j * N1 + i, c = (j + 1) * W + i + 1, h = H[c], hx = (H[c - 1] - H[c + 1]) / (2 * cell), hz = (H[c - W] - H[c + W]) / (2 * cell), l = 1 / Math.sqrt(hx * hx + hz * hz + 1);
      P[k * 3] = i * cell; P[k * 3 + 1] = h; P[k * 3 + 2] = j * cell;
      Q[k * 4] = hx * l * 127; Q[k * 4 + 1] = l * 127; Q[k * 4 + 2] = hz * l * 127;
      const x = x0 + i * cell, z = z0 + j * cell, q = f.near(x, z), e = q.d - q.w - SHOULDER;
      // R: đất đào lộ ra (taluy), G: cỏ lề đường, B: trũng (khe) → ẩm, tối; A: thảm tán rừng
      const cutSide = f.S.hill[q.i] * q.lat > 0 && q.d < 60, raise = q.d < 60 ? h - f.roadY(q) : 0;
      A[k * 4] = 255 * (q.d < 60 ? clamp(cutSide ? smooth(9, 3.5, e - raise * 0.45) : smooth(7, 2, e) * 0.35, 0, 1) : 0);
      A[k * 4 + 1] = 255 * (q.d < 60 ? smooth(6.5, 1.5, e) : 0);
      const lap = (H[c - 1] + H[c + 1] + H[c - W] + H[c + W] - 4 * h) / cell;
      A[k * 4 + 2] = 255 * clamp(0.35 + lap * 0.9, 0, 1);
      A[k * 4 + 3] = far ? 255 * smooth(11, 24, q.d) : 0;
      if (h < lo) lo = h; if (h > hi) hi = h;
    }
    for (let m = 0; m < rim.length; m++) { const a = rim[m], b = N1 * N1 + m; P[b * 3] = P[a * 3]; P[b * 3 + 1] = P[a * 3 + 1] - cell * 2.2 - (far ? 14 : 0); P[b * 3 + 2] = P[a * 3 + 2]; for (let q = 0; q < 4; q++) { Q[b * 4 + q] = Q[a * 4 + q]; A[b * 4 + q] = A[a * 4 + q]; } }
    for (const n of ['position', 'normal', 'aG']) g.attributes[n].needsUpdate = true;
    const s = N * cell; g.boundingSphere.center.set(s / 2, (lo + hi) / 2, s / 2); g.boundingSphere.radius = Math.hypot(s * 0.7072, (hi - lo) / 2 + cell * 2.2 + (far ? 14 : 0));
    const mesh = new THREE.Mesh(g, this.mat);
    mesh.position.set(x0, 0, z0); mesh.updateMatrix(); mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true; mesh.castShadow = cell <= 2; mesh.visible = false; mesh.name = 'Dat_' + cell;
    this.group.add(mesh); mesh.updateMatrixWorld(true);
    node.mesh = mesh; node.lo = lo; node.hi = hi;
  }
  _node(cell, i, j) {
    const k = cell * 1e8 + (i + 4096) * 10000 + j + 4096; let n = this.nodes.get(k);
    if (!n) { const s = N * cell; n = { k, cell, i, j, x0: i * s, z0: j * s, mesh: null, lo: null, hi: null, used: 0 }; this.nodes.set(k, n); }
    return n;
  }
  _dist(n, c) { const s = N * n.cell, dx = Math.max(n.x0 - c.x, 0, c.x - n.x0 - s), dz = Math.max(n.z0 - c.z, 0, c.z - n.z0 - s), y = n.lo === null ? 0 : Math.max(n.lo - c.y, 0, c.y - n.hi); return Math.hypot(dx, dz, y * 0.8); }
  // Trả true nếu nhánh này vẽ được đủ (không hở)
  _select(n, c, show) {
    n.used = this.frame;
    const d = this._dist(n, c), split = n.cell > 1 && d < SPLIT * N * n.cell;
    if (split) {
      const kids = [0, 1, 2, 3].map((m) => this._node(n.cell / 2, n.i * 2 + (m & 1), n.j * 2 + (m >> 1)));
      let ok = true; for (const q of kids) { q.used = this.frame; if (!q.mesh) { ok = false; this.queue.push([this._dist(q, c) / q.cell - 1000 / q.cell * 0 + (n.cell > 16 ? -100 : 0), q]); } }
      if (ok) { for (const q of kids) this._select(q, c, show); return; }
    }
    if (!n.mesh) { this.queue.push([-1000, n]); return; }
    show.push(n);
  }
  updateTerrain(cam, budget = 1) {
    const c = this._c || (this._c = new THREE.Vector3()); c.set(cam.x - this.off.x, cam.y, cam.z - this.off.z);
    this.frame = (this.frame || 0) + 1;
    const show = this._show || (this._show = []);
    for (let pass = 0; pass <= budget; pass++) {
      show.length = 0; this.queue.length = 0;
      const h = this.half, a = Math.floor(-h / ROOT), b = Math.floor(h / ROOT);
      for (let i = a; i <= b; i++) for (let j = a; j <= b; j++) this._select(this._node(32, i, j), c, show);
      if (pass === budget || !this.queue.length) break;
      this.queue.sort((p, q) => p[0] - q[0]);
      if (budget > 50) for (const [, n] of this.queue) { if (!n.mesh) this._build(n); } else if (!this.queue[0][1].mesh) this._build(this.queue[0][1]);
    }
    for (const n of this.nodes.values()) if (n.mesh) n.mesh.visible = false;
    for (const n of show) n.mesh.visible = true;
    this.shown = show.length;
    if (this.frame % 30 === 0) for (const [k, n] of this.nodes) if (this.frame - n.used > 240) { if (n.mesh) { this.group.remove(n.mesh); this.pool.length < 40 ? this.pool.push(n.mesh.geometry) : n.mesh.geometry.dispose(); } this.nodes.delete(k); }
  }

  // ------------------------------------------------ núi xa
  _ridges() {
    const f = this.f, ring = (half, cell, hole) => {
      const n = Math.round(2 * half / cell), id = [], pos = new Float32Array((n + 1) ** 2 * 3);
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = -half + i * cell, z = -half + j * cell, k = j * (n + 1) + i, inn = Math.max(Math.abs(x), Math.abs(z)) < hole + cell; pos[k * 3] = x; pos[k * 3 + 1] = f.demFar(x, z) + 8 - (inn ? cell * 0.25 : 0); pos[k * 3 + 2] = z; }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = -half + (i + 0.5) * cell, z = -half + (j + 0.5) * cell; if (Math.max(Math.abs(x), Math.abs(z)) < hole) continue; const a = j * (n + 1) + i; id.push(a, a + n + 1, a + n + 2, a, a + n + 2, a + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(id); g.computeVertexNormals();
      const m = new THREE.Mesh(g, this.ridgeMat); m.name = 'Nui_xa'; m.matrixAutoUpdate = false; m.layers.set(1); m.frustumCulled = false; this.group.add(m); return m;
    };
    this.ridgeMat = ridgeMaterial(this.uniforms);
    this.ridge = [ring(Math.max(9000, Math.ceil((this.half + 4800) / 150) * 150), 150, this.half + 50), ring(24000, 400, Math.max(9000, this.half + 4800) - 200)];
  }

  // ------------------------------------------------ đường, lề, rãnh, hộ lan
  _road(asphaltMat) {
    const f = this.f, S = f.S;
    this.roadMat = roadMaterial(asphaltMat, this.uniforms); this.sideMat = sideMaterial(this.uniforms);
    const steel = new THREE.MeshStandardMaterial({ color: 0xaab1b8, metalness: 0.75, roughness: 0.42, side: THREE.DoubleSide }); steel.name = 'Ho_lan';
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }); paint.name = 'Coc_tieu';
    for (const m of [steel, paint]) { m.onBeforeCompile = (sh) => addHeadlightRetro(sh, 'vec3(0.05)'); m.customProgramCacheKey = () => 'mtRetro1'; }
    this.pieces = [];
    // hộ lan ở phía vực khi chênh > 3,2 m; bỏ khúc ngắn hơn 24 m
    const rail = [new Uint8Array(S.n), new Uint8Array(S.n)];
    for (let i = 2; i < S.n - 2; i++) for (const s of [0, 1]) { const sg = s ? 1 : -1, d = S.w[i] + 9, px = -S.tz[i] * sg, pz = S.tx[i] * sg; if (f.height(S.x[i] + px * d, S.z[i] + pz * d) < S.y[i] - 3.2) rail[s][i] = 1; }
    for (const r of rail) { for (let i = 1; i < S.n; i++) if (r[i]) { let j = i; while (j < S.n && (r[j] || r[j + 1] || r[j + 2] || r[j + 3])) { r[j] = 1; j++; } if (j - i < 6) for (let k = i; k < j; k++) r[k] = 0; i = j; } }
    this.rail = rail;
    for (let i0 = 0; i0 < S.n - 1; i0 += PIECE) this.pieces.push(this._piece(i0, Math.min(S.n - 1, i0 + PIECE), rail, steel, paint));
  }
  _piece(i0, i1, rail, steel, paint) {
    const f = this.f, S = f.S, cx = S.x[(i0 + i1) >> 1], cz = S.z[(i0 + i1) >> 1], cy = S.y[(i0 + i1) >> 1];
    const put = (arr, i, lat, dy) => { const y = S.y[i] + clamp(lat, -S.w[i] - 1, S.w[i] + 1) * S.bank[i]; arr.push(S.x[i] - S.tz[i] * lat - cx, y + dy - cy, S.z[i] + S.tx[i] * lat - cz); };
    // mặt nhựa: 7 đỉnh ngang
    const L = [-1, -0.66, -0.33, 0, 0.33, 0.66, 1], rp = [], ra = [], ri = [];
    // hai bên: mép nhựa → lề đá dăm → (rãnh bê tông) → chân váy. aS: r = 0 đá dăm / 1 bê tông, g = độ xa mép
    const sp = [], sa = [], si = [], PROF = {
      cut: [[0, 0, 0], [SHOULDER, -0.05, 0], [SHOULDER + 0.02, -0.04, 1], [SHOULDER + 0.12, -0.03, 1], [SHOULDER + 0.34, -0.46, 1], [SHOULDER + 0.62, -0.46, 1], [SHOULDER + DITCH - 0.1, 0.02, 1], [SHOULDER + DITCH + 0.06, 0.02, 1], [SHOULDER + DITCH + 0.07, 0.0, 2], [SHOULDER + DITCH + 1.35, 1.05, 2]],
      fill: [[0, 0, 0], [SHOULDER, -0.05, 0], [SHOULDER + 0.15, -0.08, 0], [SHOULDER + 0.35, -0.16, 0], [SHOULDER + 0.6, -0.34, 0], [SHOULDER + 0.62, -0.36, 2], [SHOULDER + 0.9, -0.58, 2], [SHOULDER + 1.35, -0.95, 2], [SHOULDER + 1.4, -1.6, 2], [SHOULDER + 1.4, -2.2, 2]] };
    const K = 10;
    for (let i = i0; i <= i1; i++) {
      const w = S.w[i], solid = S.solid[i] ? 1 : 0;
      for (const l of L) { put(rp, i, l * w, 0); ra.push(l * w, i * S.ds, w, solid); }
      for (const sg of [-1, 1]) {
        const cut = S.hill[i] * sg > 0; // rãnh chỉ ở phía núi; chuyển phía thì vuốt trong một bước
        for (let k = 0; k < K; k++) { const a = PROF[cut ? 'cut' : 'fill'][k]; put(sp, i, sg * (w + a[0]), a[1]); sa.push(a[2], a[0], i * S.ds, sg); }
      }
      if (i < i1) {
        const a = (i - i0) * 7; for (let k = 0; k < 6; k++) ri.push(a + k, a + k + 7, a + k + 1, a + k + 1, a + k + 7, a + k + 8);
        for (const s of [0, 1]) { const b = (i - i0) * K * 2 + s * K; for (let k = 0; k < K - 1; k++) { const p = b + k, q = b + k + K * 2; if (s) si.push(p, q, p + 1, p + 1, q, q + 1); else si.push(p, p + 1, q, p + 1, q + 1, q); } }
      }
    }
    const mk = (pos, att, name, idx, mat) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (att) g.setAttribute(name, new THREE.Float32BufferAttribute(att, 4)); g.setIndex(idx); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.position.set(cx, cy, cz); m.updateMatrix(); m.matrixAutoUpdate = false; m.receiveShadow = true; this.group.add(m); this.group.updateWorldMatrix(true, false); m.updateMatrixWorld(true); return m; };
    // chiều mặt: pháp tuyến phải hướng lên
    const flip = (id) => { for (let k = 0; k < id.length; k += 3) { const t = id[k]; id[k] = id[k + 1]; id[k + 1] = t; } };
    { const a = ri[0] * 3, b = ri[1] * 3, c = ri[2] * 3, ny = (rp[b + 2] - rp[a + 2]) * (rp[c] - rp[a]) - (rp[b] - rp[a]) * (rp[c + 2] - rp[a + 2]); if (ny < 0) { flip(ri); flip(si); } }
    const road = mk(rp, ra, 'aR', ri, this.roadMat), side = mk(sp, sa, 'aS', si, this.sideMat);
    road.name = 'Mat_duong_deo'; side.name = 'Le_ranh'; side.castShadow = false;
    // hộ lan tôn lượn sóng + cột
    const gp = [], gi = [], boxes = [], pp = [], pc = [], pi = [];
    const PR = [[0.74, 0.0], [0.70, 0.05], [0.64, 0.045], [0.585, -0.02], [0.53, 0.045], [0.47, 0.05], [0.43, 0.0]];
    const box = (P, C, I, x, y, z, hx, hy, hz, tx, tz, col, top = null) => { const b = P.length / 3; for (const [a, h, c] of [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1], [-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]]) { P.push(x + a * hx * -tz + c * hz * tx - cx, y + h * hy - cy, z + a * hx * tx + c * hz * tz - cz); C.push(...(h > 0 && top ? top : col)); } for (const q of [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]]) I.push(b + q[0], b + q[2], b + q[1], b + q[0], b + q[3], b + q[2]); };
    for (const s of [0, 1]) { const sg = s ? 1 : -1; let last = -1;
      for (let i = i0; i <= i1; i++) {
        if (rail[s][i]) {
          const lat = sg * (S.w[i] + SHOULDER - 0.18), end = !rail[s][i - 1] || !rail[s][i + 1];
          const b = gp.length / 3; for (const [h, o] of PR) put(gp, i, lat - sg * o, end ? h * 0.35 : h);
          if (last === i - 1 && i > i0) { for (let k = 0; k < 6; k++) gi.push(b - 7 + k, b + k, b - 6 + k, b - 6 + k, b + k, b + k + 1); boxes.push([i - 1, i, lat]); }
          last = i;
          if (i < i1 || i1 === S.n - 1) box(pp, pc, pi, S.x[i] - S.tz[i] * (lat + sg * 0.09), S.y[i] + 0.3, S.z[i] + S.tx[i] * (lat + sg * 0.09), 0.055, 0.44, 0.06, S.tx[i], S.tz[i], [0.42, 0.45, 0.48]);
        } else if (i < i1 && S.hill[i] * sg <= 0 && Math.abs(S.k[i]) > 0.006 && i % 2 === 0) {
          const lat = sg * (S.w[i] + SHOULDER - 0.1); // cọc tiêu trắng đầu đỏ
          box(pp, pc, pi, S.x[i] - S.tz[i] * lat, S.y[i] + 0.28, S.z[i] + S.tx[i] * lat, 0.075, 0.33, 0.075, S.tx[i], S.tz[i], [0.78, 0.78, 0.74]);
          box(pp, pc, pi, S.x[i] - S.tz[i] * lat, S.y[i] + 0.53, S.z[i] + S.tx[i] * lat, 0.078, 0.09, 0.078, S.tx[i], S.tz[i], [0.62, 0.05, 0.04]);
        }
      } }
    const extra = [];
    if (gi.length) { const m = mk(gp, null, '', gi, steel); m.castShadow = true; m.name = 'Ho_lan'; extra.push(m); }
    if (pi.length) { const m = mk(pp, null, '', pi, paint); m.geometry.setAttribute('color', new THREE.Float32BufferAttribute(pc, 3)); const g = m.geometry.toNonIndexed(); g.computeVertexNormals(); m.geometry.dispose(); m.geometry = g; m.castShadow = true; m.name = 'Coc_tieu'; extra.push(m); }
    let rad = 0; for (let i = i0; i <= i1; i++) rad = Math.max(rad, Math.hypot(S.x[i] - cx, S.z[i] - cz));
    return { i0, i1, cx, cy, cz, rad, road, side, extra, boxes, rp, ri, sp, si, body: null };
  }

  // ------------------------------------------------ va chạm theo vị trí xe
  _pieceBody(p) {
    const R = this.RAPIER, w = this.world, S = this.f.S, body = p.body = w.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(p.cx + this.off.x, p.cy, p.cz + this.off.z));
    // hàng đỉnh cuối kéo dài 15 cm chồng lên khúc sau: tia dò bánh xe không lọt qua khe nối
    const chong = (a, n) => { const v = new Float32Array(a), i = p.i1, j = Math.max(0, i - 1), dy = (S.y[i] - S.y[j]) / S.ds * 0.15; if (i < S.n - 1) for (let k = v.length - n * 3; k < v.length; k += 3) { v[k] += S.tx[i] * 0.15; v[k + 1] += dy; v[k + 2] += S.tz[i] * 0.15; } return v; };
    w.createCollider(R.ColliderDesc.trimesh(chong(p.rp, 7), new Uint32Array(p.ri)).setFriction(1), body);
    w.createCollider(R.ColliderDesc.trimesh(chong(p.sp, 20), new Uint32Array(p.si)).setFriction(1), body);
    for (const [a, b, lat] of p.boxes) {
      const ax = S.x[a] - S.tz[a] * lat, az = S.z[a] + S.tx[a] * lat, bx = S.x[b] - S.tz[b] * lat, bz = S.z[b] + S.tx[b] * lat, dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz);
      w.createCollider(R.ColliderDesc.cuboid(0.09, 0.55, l / 2 + 0.1).setTranslation((ax + bx) / 2 - p.cx, (S.y[a] + S.y[b]) / 2 + 0.4 - p.cy, (az + bz) / 2 - p.cz).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }).setFriction(0.45), body);
    }
    if (this.trunks) for (const t of this.trunks(p)) w.createCollider(R.ColliderDesc.cylinder(t.h / 2, t.r).setTranslation(t.x - p.cx, t.y + t.h / 2 - p.cy, t.z - p.cz).setFriction(0.8), body);
  }
  _tileBody(i, j) {
    const R = this.RAPIER, n = PHYS_TILE / PHYS_CELL, V = new Float32Array((n + 1) ** 2 * 3), I = new Uint32Array(n * n * 6), x0 = i * PHYS_TILE, z0 = j * PHYS_TILE;
    let k = 0; for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) { const x = x0 + a * PHYS_CELL, z = z0 + b * PHYS_CELL; V[k++] = x; V[k++] = this.f.height(x, z, 1); V[k++] = z; }
    k = 0; for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const p = b * (n + 1) + a; I[k++] = p; I[k++] = p + n + 1; I[k++] = p + n + 2; I[k++] = p; I[k++] = p + n + 2; I[k++] = p + 1; }
    const body = this.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(this.off.x, 0, this.off.z));
    this.world.createCollider(R.ColliderDesc.trimesh(V, I).setFriction(0.9), body);
    return body;
  }
  streamPhysics(pos, budget = 1) {
    const x = pos.x - this.off.x, z = pos.z - this.off.z; let left = budget;
    const drop = () => { for (const p of this.pieces) if (p.body) { this.world.removeRigidBody(p.body); p.body = null; } for (const [k, b] of this.phys) { this.world.removeRigidBody(b); this.phys.delete(k); } this._active = false; };
    if (!this.contains(pos.x, pos.z)) { if (this._active) drop(); return; }
    this._active = true;
    for (const p of this.pieces) { const d = Math.hypot(x - p.cx, z - p.cz) - p.rad; if (!p.body && d < 90 && left > 0) { this._pieceBody(p); left--; } else if (p.body && d > 220) { this.world.removeRigidBody(p.body); p.body = null; } }
    const ci = Math.floor(x / PHYS_TILE), cj = Math.floor(z / PHYS_TILE);
    for (let r = 0; r <= 2 && left > 0; r++) for (let a = -r; a <= r && left > 0; a++) for (let b = -r; b <= r && left > 0; b++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; const k = (ci + a + 512) * 1024 + cj + b + 512; if (!this.phys.has(k)) { this.phys.set(k, this._tileBody(ci + a, cj + b)); left--; } }
    if ((this._pt = (this._pt || 0) + 1) % 60 === 0) for (const [k, b] of this.phys) { const i = Math.floor(k / 1024) - 512, j = k % 1024 - 512; if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) > 4) { this.world.removeRigidBody(b); this.phys.delete(k); } }
  }
  prepareAt(x, z) { if (!this.contains(x, z)) return; this.streamPhysics({ x, z }, 60); this.updateTerrain({ x, y: this.f.height(x - this.off.x, z - this.off.z) + 2, z }, 60); }

  // Rải cây cho ForestField (toạ độ thế giới). Ven đường: bụi rậm phủ taluy; vào trong: rừng nhiều tầng; trên cao: thông.
  provider(ci, cj, size, rnd) {
    const f = this.f, ox = this.off.x, oz = this.off.z, out = [], cx = (ci + 0.5) * size - ox, cz = (cj + 0.5) * size - oz;
    if (Math.max(Math.abs(cx), Math.abs(cz)) > this.half - 40) return out;
    const nearRoad = f.near(cx, cz).d < 58 || f.near(cx - 20, cz - 20).d < 40 || f.near(cx + 20, cz + 20).d < 40;
    const F = this.forest, cy = f.dem(cx, cz), alt = cy + (vnoise(cx / 260, cz / 260 + 5) - 0.5) * 260, cloud = F.cloud ? smooth(F.cloud[0], F.cloud[1], alt) : 0; // cloud: rừng mây rêu phong trên cao
    const bam0 = vnoise(cx / 90 + 9, cz / 90) - cloud, pine0 = F.pine === 0 ? 0 : smooth(430, 640, alt);
    const put = (x, z, k, s, lean = 0.12) => { out.push({ x: x + ox, y: f.height(x, z) - 0.25 * s, z: z + oz, s, yaw: rnd() * 6.283, k, tint: rnd(), lean: (rnd() - 0.5) * lean }); };
    const grid = (step, fn) => { const n = Math.round(size / step); for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { const x = (ci + (a + 0.1 + rnd() * 0.8) / n) * size - ox, z = (cj + (b + 0.1 + rnd() * 0.8) / n) * size - oz, r = rnd(); let e = 99, q = null; if (nearRoad) { q = f.near(x, z); e = q.d - q.w - SHOULDER; if (f.S.hill[q.i] * q.lat > 0) e -= DITCH; } fn(x, z, e, r, q); } };
    grid(6.4, (x, z, e, r) => {
      if (e < 4.5) return;
      if (f.pads.length && f.padAt(x, z) > 0.4) return;
      const s = 0.8 + rnd() * 0.42, pine = rnd() < pine0, bam = bam0 > 0.66 && !pine;
      if (bam && r < 0.55) return put(x, z, 4, s);
      if (pine) return put(x, z, r < 0.72 ? 3 : r < 0.86 ? 1 : 7, s * (r < 0.72 ? 1 : 0.8), 0.06);
      if (e < 9) return put(x, z, r < 0.45 ? 1 : r < 0.72 ? 2 : r < 0.84 ? 5 : 4, s * 0.85, 0.22);
      if (cloud > rnd()) return put(x, z, r < 0.10 ? 0 : r < 0.60 ? 1 : r < 0.80 ? 2 : 5, s * 0.78, 0.3); // tán thấp, cong queo, nhiều dương xỉ thân gỗ
      put(x, z, r < 0.2 ? 0 : r < 0.88 ? 1 : r < 0.97 ? 2 : 5, s);
    });
    grid(9, (x, z, e, r) => { if (e < 4 || (f.pads.length && f.padAt(x, z) > 0.4)) return; if (r < 0.4) put(x, z, 2, 0.6 + rnd() * 0.5); else if (r < 0.75) put(x, z, 7, 0.7 + rnd() * 0.6); else if (r < 0.83) put(x, z, 5, 0.8 + rnd() * 0.4); else if (r < 0.86) put(x, z, 6, 0.7 + rnd() * 0.5); });
    // vườn quanh sân đỉnh núi: bụi thấp, dương xỉ thân gỗ ở vành ngoài
    if (f.pads.some((p) => Math.hypot(cx - p[0], cz - p[1]) < p[2] + 60)) grid(2.4, (x, z, e, r) => {
      const p = f.pads[0], d = Math.hypot(x - p[0], z - p[1]); if (d < p[2] - 3 || d > p[2] + 14 || e < 2.5) return;
      if (r < 0.55) put(x, z, 7, 0.35 + rnd() * 0.45); else if (r < 0.62) put(x, z, 5, 0.55 + rnd() * 0.4);
    });
    if (nearRoad) grid(2.2, (x, z, e, r, q) => {
      if (e < 0.9 || e > 15 || (f.pads.length && f.padAt(x, z) > 0.1)) return;
      const cut = f.S.hill[q.i] * q.lat > 0, bare = cut ? smooth(0.60, 0.74, vnoise(x * 0.045 + 3, z * 0.045)) : 0; // chừa vách đá, đất lộ
      if (rnd() < bare * 0.8) return;
      if (e < 2.2) { if (rnd() < 0.5) put(x, z, 7, 0.35 + rnd() * 0.3); } else if (r < 0.80) put(x, z, 7, 0.6 + rnd() * 0.65); else if (r < 0.86) put(x, z, 5, 0.6 + rnd() * 0.4); else if (r < 0.91) put(x, z, 2, 0.5 + rnd() * 0.4);
    });
    return out;
  }
  groundAt(x, z, G) {
    const f = this.f; x -= this.off.x; z -= this.off.z;
    const h = f.height(x, z), a = f.height(x + 0.8, z), b = f.height(x, z + 0.8), nx = (h - a) / 0.8, nz = (h - b) / 0.8, l = 1 / Math.sqrt(nx * nx + nz * nz + 1);
    G.y = h; G.nx = nx * l; G.ny = l; G.nz = nz * l; G.kind = f.kind(x, z, l);
  }
  // thân cây ven đường, để va chạm
  forestTrunks(p, CELL, rngOf) {
    const S = this.f.S, seen = new Set(), out = [];
    for (let i = p.i0; i <= p.i1; i += 3) for (const o of [-14, 0, 14]) {
      const a = Math.floor((S.x[i] - S.tz[i] * o + this.off.x) / CELL), b = Math.floor((S.z[i] + S.tx[i] * o + this.off.z) / CELL), k = a * 65536 + b;
      if (seen.has(k)) continue; seen.add(k);
      for (const t of this.provider(a, b, CELL, rngOf(a, b))) { if (t.k !== 0 && t.k !== 1 && t.k !== 3 && t.k !== 4) continue; const x = t.x - this.off.x, z = t.z - this.off.z; if (this.f.near(x, z).d > 19) continue; out.push({ x, y: t.y, z, r: (t.k === 0 ? 0.45 : t.k === 4 ? 0.5 : 0.24) * t.s, h: 4 }); }
    }
    return out;
  }

  // vị trí trên đường: s (m từ chân đèo), lat (m, dương = bên phải khi lên đèo) → toạ độ thế giới + yaw độ (0 = bắc)
  at(s, lat = 0, dir = 1) {
    const S = this.f.S, i = clamp(Math.round(s / S.ds), 0, S.n - 2);
    return { x: S.x[i] - S.tz[i] * lat + this.off.x, y: S.y[i] + lat * S.bank[i], z: S.z[i] + S.tx[i] * lat + this.off.z, yaw: Math.atan2(-S.tx[i] * dir, -S.tz[i] * dir) * 180 / Math.PI, i };
  }

  // Nền dưới MỘT bánh: 0 nhựa / sân, 1 đá dăm lề, 2 đất rừng phủ lá khô, 3 bê tông rãnh. looseBlend = 0..1 theo độ xa mép nhựa.
  groundKind(x, z) {
    x -= this.off.x; z -= this.off.z;
    const f = this.f, q = f.near(x, z), e = q.d - q.w;
    if (e <= 0.02 || (f.pads.length && f.padAt(x, z) > 0.55)) return 0;
    const t = Math.min(1, (e - 0.02) / 0.25);
    this.looseBlend = t * t * (3 - 2 * t);
    if (e > 30) return 2;
    if (f.S.hill[q.i] * q.lat > 0) return e <= SHOULDER ? 1 : e <= SHOULDER + DITCH ? 3 : 2; // phía núi: lề → rãnh → bờ
    return e <= SHOULDER * 0.75 ? 1 : 2; // phía vực: mép lề đã lẫn lá
  }

  offRoad(x, z) { x -= this.off.x; z -= this.off.z; const q = this.f.near(x, z); return q.d > q.w + 0.5 && !(this.f.pads.length && this.f.padAt(x, z) > 0.95); }

  update(cam, { wet = 0, night = false } = {}) {
    this.uniforms.uWet.value = wet; this.uniforms.uNight.value = +night;
    this.updateTerrain(cam, 1);
  }
}
