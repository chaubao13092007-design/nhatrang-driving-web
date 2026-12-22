import * as THREE from 'three';
import { LAYER_MIRROR } from './core/layers.js';
import { SPECIES, makeImpostorGeometry, rng } from './forest_kit.js';

// BỘ RẢI RỪNG: cây theo ô 48 m (provider) + tầng thấp quanh camera (groundAt).
// Mỗi mức chi tiết có buffer chung; chỉ ghi lại khi camera đi > 3 m, quay > ~8° hoặc có ô mới. Cắt khung nhìn bằng tay.

const CELL = 48;
const BIN = 3;            // mỗi ô chia 3×3 để gộp cụm ở xa
const STRIDE = 8;         // x, y, z, s, yaw, lean, tint, biến thể
const GT = 8;             // cạnh ô tầng thấp (m)
const BUDGET = 1.5;       // ms dựng ô mỗi khung

// near/mid: ranh giới LOD; far: hết ảnh từng cây; view: tầm nhìn; ground: bán kính tầng thấp; plants: số cây con tối đa
const LEVELS = [
  { near: 36, mid: 110, far: 320, view: 1100, ground: 0, plants: 0, shadow: false },
  { near: 55, mid: 135, far: 450, view: 1600, ground: 28, plants: 6000, shadow: true },
  { near: 68, mid: 180, far: 600, view: 1600, ground: 45, plants: 14000, shadow: true },
  { near: 80, mid: 220, far: 750, view: 1900, ground: 55, plants: 26000, shadow: true },
];
// tỉ lệ từng loại trong số cây con: [cỏ, dương xỉ, cây non, lá mục]
const SHARE = { grass: 0.46, fern: 0.18, sapling: 0.16, litter: 0.2 };
const PKEYS = ['grass', 'fern', 'sapling', 'litter'];

const cellKey = (i, j) => (i + 32768) * 65536 + (j + 32768);
const hash = (i, j, s = 0) => (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(s + 1, 83492791)) >>> 0;

export const FOREST_CELL = CELL;
export const cellRng = (i, j) => rng(hash(i, j)); // cùng dãy số với lúc dựng ô (để đặt va chạm đúng thân cây)

export class ForestField {
  // camera (tuỳ chọn): để cắt theo khung nhìn. Không có thì vẽ đủ 360°.
  constructor({ kit, parent, layer = 0, provider, groundAt, camera = null }) {
    this.kit = kit;
    this.provider = provider;
    this.groundAt = groundAt;
    this.camera = camera;
    this.group = new THREE.Group();
    this.group.name = 'NT_Forest';
    parent.add(this.group);
    this.layer = layer;
    this.cells = new Map();
    this.tiles = new Map();
    this._frustum = new THREE.Frustum();
    this._pv = new THREE.Matrix4();
    this._sphere = new THREE.Sphere();
    this._dir = new THREE.Vector3();
    this._lastDir = new THREE.Vector3();
    this._lastPos = new THREE.Vector3(1e9, 0, 0);
    this._cam = new THREE.Vector3();
    this._ground = { y: 0, nx: 0, ny: 1, nz: 0, kind: 0 };
    this._vis = [];
    this._trail = 0; this._lastWheel = Array.from({ length: 4 }, () => new THREE.Vector3(1e9, 0, 0));
    this._age = new Float32Array(24);
    this.stats = { cells: 0, trees: 0, near: 0, mid: 0, far: 0, plants: 0, buildMs: 0, writeMs: 0 };
    this._makeMeshes();
    this.setQuality(1);
  }

  _instanced(geo, mat, cap, shadow, name) {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.count = 0;
    m.visible = false;
    m.frustumCulled = false;
    m.castShadow = shadow;
    m.receiveShadow = true;
    m.layers.set(this.layer);
    m.userData.ignoreGTAO = true;
    m.userData.noFarShadow = true;
    m.name = name;
    this.group.add(m);
    return m;
  }

  _makeMeshes() {
    const kit = this.kit;
    this.near = kit.variants.map((v, i) => this._instanced(v.near, kit.nearMat, v.big ? 320 : 480, v.shadow, `forest_near${i}`));
    this.mid = kit.variants.map((v, i) => this._instanced(v.mid, kit.midMat, v.big ? 1100 : 900, false, `forest_mid${i}`));
    for (const m of this.near) m.renderOrder = 1;
    for (const m of this.mid) m.renderOrder = 2;
    // lượt chỉ ghi độ sâu, dùng chung dữ liệu cây với bản tô màu
    const pre = (m, mat, order) => {
      const p = new THREE.InstancedMesh(m.geometry, mat, 1);
      p.instanceMatrix = m.instanceMatrix; p.instanceColor = m.instanceColor;
      p.name = m.name + '_pre'; p.renderOrder = order; p.frustumCulled = false; p.visible = false;
      p.layers.mask = m.layers.mask; p.userData.ignoreGTAO = true; p.receiveShadow = true;
      this.group.add(p); m.userData.pre = p;
    };
    for (const m of this.near) pre(m, kit.nearPre, -6);
    for (const m of this.mid) pre(m, kit.midPre, -5);
    // ảnh xa: một lệnh vẽ cho cả cây lẻ lẫn cụm
    const cap = 30000;
    const g = makeImpostorGeometry();
    this.impPos = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.impData = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.impPos);
    g.setAttribute('iData', this.impData);
    g.instanceCount = 0;
    this.impCap = cap;
    this.imp = new THREE.Mesh(g, kit.impMat);
    this.imp.frustumCulled = false;
    this.imp.visible = false;
    this.imp.renderOrder = 3;
    this.imp.layers.set(this.layer);
    this.imp.userData.ignoreGTAO = true;
    this.imp.userData.noFarShadow = true;
    this.imp.name = 'forest_far';
    this.group.add(this.imp);
    this.plants = {};
    // bản chỉ gương chiếu hậu thấy (LAYER_MIRROR): cây phía sau và hai bên, tầm 300 m
    const mc = 5000, mg = makeImpostorGeometry();
    this.mirPos = new THREE.InstancedBufferAttribute(new Float32Array(mc * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.mirData = new THREE.InstancedBufferAttribute(new Float32Array(mc * 4), 4).setUsage(THREE.DynamicDrawUsage);
    mg.setAttribute('iPos', this.mirPos); mg.setAttribute('iData', this.mirData); mg.instanceCount = 0;
    this.mir = new THREE.Mesh(mg, kit.mirrorMat);
    this.mir.frustumCulled = false; this.mir.visible = false; this.mir.name = 'forest_mirror';
    this.mir.layers.set(LAYER_MIRROR);
    this.group.add(this.mir);
    this.mirrorOn = false;
  }

  // Bật khi ngồi trong xe (gương đang vẽ)
  setMirror(on) { if (on !== this.mirrorOn) { this.mirrorOn = on; this._dirty = true; if (!on) this.mir.visible = false; } }

  _writeMirror() {
    let k = 0; const cap = this.mirPos.count, fx = this._dir.x, fz = this._dir.z, cx = this._cam.x, cz = this._cam.z;
    for (const c of this.cells.values()) {
      if (Math.hypot(c.x - cx, c.z - cz) > 330 || (c.x - cx) * fx + (c.z - cz) * fz > 60) continue; // phía trước thì gương không soi tới
      const n = Math.min(Math.hypot(c.x - cx, c.z - cz) < 110 ? c.all : c.big, cap - k); // xa thì bỏ bụi thấp
      if (n <= 0) break;
      this.mirPos.array.set(c.ip.subarray(0, n * 4), k * 4);
      this.mirData.array.set(c.id.subarray(0, n * 4), k * 4);
      k += n;
    }
    this.mir.geometry.instanceCount = k;
    this.mir.visible = k > 0 && this.kit.baked;
    this._upload(this.mirPos, k); this._upload(this.mirData, k);
  }

  _makePlants(max) {
    for (const k of PKEYS) {
      const old = this.plants[k];
      if (old) { this.group.remove(old); old.dispose(); delete this.plants[k]; }
      if (!max) continue;
      const m = this._instanced(this.kit.ground[k], k === 'litter' ? this.kit.litterMat : this.kit.groundMat, Math.round(max * SHARE[k]), false, `forest_${k}`);
      m.renderOrder = 1;
      this.plants[k] = m;
    }
  }

  setQuality(level) {
    const L = LEVELS[Math.max(0, Math.min(3, level | 0))];
    const changedPlants = !this.q || this.q.plants !== L.plants;
    this.q = L;
    const kit = this.kit;
    kit.nearFade.set(-2, -1, L.near - 7, L.near + 7);
    kit.midFade.set(L.near - 7, L.near + 7, L.mid - 15, L.mid + 15);
    kit.uniforms.uImpFade.value[0].set(L.mid - 15, L.mid + 15, L.far - 30, L.far + 30);
    kit.uniforms.uImpFade.value[1].set(L.far - 30, L.far + 30, L.view - 100, L.view);
    kit.groundRange.value = L.ground || 1;
    kit.litterRange.value = Math.min(18, L.ground || 1);
    this.near.forEach((m, i) => { m.castShadow = L.shadow && kit.variants[i].shadow; });
    if (changedPlants) { this._makePlants(L.plants); this.tiles.clear(); }
    this._offsets = [];
    const R = Math.ceil(L.view / CELL) + 1;
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const d = Math.hypot(i, j) * CELL;
      if (d < L.view + CELL) this._offsets.push([i, j, d]);
    }
    this._offsets.sort((a, b) => a[2] - b[2]);
    const G = Math.ceil((L.ground + GT) / GT);
    this._tileOff = [];
    if (L.ground) {
      for (let j = -G; j <= G; j++) for (let i = -G; i <= G; i++) if (Math.hypot(i, j) * GT < L.ground + GT * 0.75) this._tileOff.push([i, j]);
      this._tileOff.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    }
    this._cursor = 0; this._ci = NaN; this._cj = NaN;
    this._dirty = this._gdirty = true;
  }

  // ---------------------------------------------------------------- dựng ô cây
  _buildCell(i, j) {
    const list = this.provider(i, j, CELL, rng(hash(i, j))) || [];
    const d = new Float32Array(list.length * STRIDE);
    let n = 0, minY = Infinity, maxY = -Infinity;
    const bins = [];
    for (const t of list) {
      const vs = SPECIES[t.k];
      if (!vs) continue;
      const v = vs[vs.length > 1 ? (hash(Math.round(t.x * 7), Math.round(t.z * 7), 5) >>> 7) % vs.length : 0];
      const o = n * STRIDE;
      d[o] = t.x; d[o + 1] = t.y; d[o + 2] = t.z; d[o + 3] = t.s || 1;
      d[o + 4] = t.yaw || 0; d[o + 5] = t.lean || 0; d[o + 6] = t.tint ?? 0.5; d[o + 7] = v;
      n++;
      if (t.y < minY) minY = t.y;
      if (t.y > maxY) maxY = t.y;
      // gộp cụm: chỉ cây tầng tán (0, 1, 3, 4)
      if (t.k === 0 || t.k === 1 || t.k === 3 || t.k === 4) {
        const bx = Math.max(0, Math.min(BIN - 1, Math.floor((t.x - i * CELL) / CELL * BIN)));
        const bz = Math.max(0, Math.min(BIN - 1, Math.floor((t.z - j * CELL) / CELL * BIN)));
        const b = bins[bz * BIN + bx] || (bins[bz * BIN + bx] = { n: 0, x: 0, y: 0, z: 0, s: 0, tint: 0, pine: 0, bamboo: 0 });
        b.n++; b.x += t.x; b.y += t.y; b.z += t.z; b.s += t.s || 1; b.tint += t.tint ?? 0.5;
        if (t.k === 3) b.pine++;
        if (t.k === 4) b.bamboo++;
      }
    }
    const clumps = [];
    for (const b of bins) {
      if (!b) continue;
      const row = this.kit.clumpRow + (b.pine * 2 > b.n ? 1 : b.bamboo * 2 > b.n ? 2 : 0);
      const fill = Math.min(1.2, 0.62 + 0.14 * b.n); // bin thưa thì cụm nhỏ
      clumps.push(b.x / b.n, b.y / b.n - 0.6, b.z / b.n, (b.s / b.n) * fill, (hash(i, j, clumps.length) % 628) / 100, row, b.tint / b.n);
    }
    if (!n) { minY = maxY = 0; }
    // ảnh xa dựng sẵn: ô nằm trọn trong dải thì chép cả khối, khỏi lặp từng cây. Cây tầng tán trước, cây nhỏ sau.
    const variants = this.kit.variants;
    const ip = new Float32Array(n * 4), id = new Float32Array(n * 4);
    let m = 0, big = 0, smallMax = 0;
    for (const small of [false, true]) {
      for (let t = 0, o = 0; t < n; t++, o += STRIDE) {
        const V = variants[d[o + 7]];
        if (V.row < 0 || (V.farMax < 9999) !== small) continue;
        if (small) smallMax = Math.max(smallMax, V.farMax);
        ip.set([d[o], d[o + 1], d[o + 2], d[o + 3]], m * 4);
        id.set([d[o + 4], V.row, d[o + 6], 0], m * 4);
        m++;
      }
      if (!small) big = m;
    }
    const nc = clumps.length / 7, cp = new Float32Array(nc * 4), cd = new Float32Array(nc * 4);
    for (let t = 0; t < nc; t++) {
      const o = t * 7;
      cp.set(clumps.slice(o, o + 4), t * 4);
      cd.set([clumps[o + 4], clumps[o + 5], clumps[o + 6], 1], t * 4);
    }
    return { i, j, d, n, ip, id, big, all: m, smallMax, cp, cd, x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, y: (minY + maxY) / 2, r: Math.hypot(CELL * 0.75, (maxY - minY) / 2 + 26), dist: 0 };
  }

  // Dựng ô còn thiếu, gần trước; trả true nếu đã đủ
  _fillCells(cx, cz, budget) {
    const ci = Math.floor(cx / CELL), cj = Math.floor(cz / CELL);
    if (ci !== this._ci || cj !== this._cj) {
      this._ci = ci; this._cj = cj; this._cursor = 0;
      const far = (this.q.view + CELL * 3) / CELL;
      for (const [k, c] of this.cells) if (Math.hypot(c.i - ci, c.j - cj) > far) { this.cells.delete(k); this._dirty = true; }
    }
    const t0 = performance.now();
    const off = this._offsets;
    while (this._cursor < off.length) {
      const [di, dj, dist] = off[this._cursor];
      const key = cellKey(ci + di, cj + dj);
      if (!this.cells.has(key)) {
        if (performance.now() - t0 > budget) break;
        this.cells.set(key, this._buildCell(ci + di, cj + dj));
        // ô gần hiện ngay, ô xa gom lại cho đỡ ghi buffer liên tục
        if (dist < this.q.mid) this._dirty = true; else this._pending = (this._pending || 0) + 1;
      }
      this._cursor++;
    }
    if (this._pending > 120 || (this._pending && this._cursor >= off.length)) { this._pending = 0; this._dirty = true; }
    this.stats.buildMs = performance.now() - t0;
    return this._cursor >= off.length;
  }

  // ---------------------------------------------------------------- tầng thấp
  _buildTile(i, j) {
    const R = rng(hash(i, j, 9));
    const q = this.q, area = Math.PI * q.ground * q.ground;
    const G = this._ground;
    const out = { i, j, y: 0 };
    let ySum = 0, yN = 0;
    for (const k of PKEYS) {
      // mật độ: đủ lấp bán kính với số tối đa (lá mục gom trong 18 m)
      const dens = q.plants * SHARE[k] / (k === 'litter' ? Math.PI * 18 * 18 : area);
      const want = Math.floor(dens * GT * GT + R());
      const m = new Float32Array(want * 16), c = new Float32Array(want * 3);
      let n = 0;
      for (let a = 0; a < want; a++) {
        const x = (i + R()) * GT, z = (j + R()) * GT;
        const r1 = R(), r2 = R(), r3 = R();
        G.kind = 0; G.nx = 0; G.ny = 1; G.nz = 0;
        this.groundAt(x, z, G);
        if (G.kind === 3) continue;
        // mảng dày / thưa tự nhiên
        const patch = Math.sin(x * 0.37 + Math.sin(z * 0.23) * 2) * Math.sin(z * 0.31 + Math.sin(x * 0.19) * 2);
        let s = 0.7 + r1 * 0.7, sy = 1;
        if (G.kind === 2) { if (k !== 'grass') { if (!(k === 'litter' && r2 < 0.3)) continue; } else { sy = 0.6; s *= 0.85; } }
        else if (G.kind === 1) { if (k === 'sapling' || r2 < 0.65) continue; s *= 0.8; }
        else if (k === 'fern') { if (patch < -0.1 && r2 < 0.8) continue; s *= 0.9 + Math.max(0, patch) * 0.9; }
        else if (k === 'sapling') { s *= 0.8 + r2 * r2 * 1.3; }
        else if (k === 'grass') { if (patch > 0.25 && r2 < 0.7) continue; }
        // trục đứng nghiêng theo mặt đất (lá mục nằm hẳn, cây mọc nghiêng 1 nửa)
        const lay = k === 'litter' ? 1 : 0.45;
        let ux = G.nx * lay, uy = G.ny * lay + (1 - lay), uz = G.nz * lay;
        const ul = 1 / Math.hypot(ux, uy, uz); ux *= ul; uy *= ul; uz *= ul;
        const yaw = r3 * 6.2832;
        let fx = Math.sin(yaw), fz = Math.cos(yaw);
        const dot = fx * ux + fz * uz;
        let ax = fx - ux * dot, ay = -uy * dot, az = fz - uz * dot;
        const al = 1 / Math.hypot(ax, ay, az); ax *= al; ay *= al; az *= al;
        const sx = uy * az - uz * ay, syy = uz * ax - ux * az, sz = ux * ay - uy * ax;
        const o = n * 16;
        m[o] = sx * s; m[o + 1] = syy * s; m[o + 2] = sz * s;
        m[o + 4] = ux * s * sy; m[o + 5] = uy * s * sy; m[o + 6] = uz * s * sy;
        m[o + 8] = ax * s; m[o + 9] = ay * s; m[o + 10] = az * s;
        m[o + 12] = x; m[o + 13] = G.y; m[o + 14] = z; m[o + 15] = 1;
        const t = R();
        c[n * 3] = 0.78 + 0.45 * t; c[n * 3 + 1] = 0.86 + 0.28 * t; c[n * 3 + 2] = 0.95 - 0.25 * t;
        ySum += G.y; yN++;
        n++;
      }
      out[k] = { m: m.subarray(0, n * 16), c: c.subarray(0, n * 3), n };
    }
    out.y = yN ? ySum / yN : 0;
    return out;
  }

  _fillTiles(cx, cz, budget) {
    const ci = Math.floor(cx / GT), cj = Math.floor(cz / GT);
    const t0 = performance.now();
    let done = true;
    for (let k = 0; k < this._tileOff.length; k++) {
      const i = ci + this._tileOff[k][0], j = cj + this._tileOff[k][1];
      const key = cellKey(i, j);
      if (this.tiles.has(key)) continue;
      if (performance.now() - t0 > budget) { done = false; break; }
      this.tiles.set(key, this._buildTile(i, j));
      this._gdirty = true;
    }
    if (this.tiles.size > this._tileOff.length * 2) {
      const far = this.q.ground / GT + 3;
      for (const [k, t] of this.tiles) if (Math.hypot(t.i - ci, t.j - cj) > far) this.tiles.delete(k);
    }
    return done;
  }

  // ---------------------------------------------------------------- ghi buffer
  _visible(x, y, z, r) {
    if (!this.camera) return true;
    const s = this._sphere;
    s.center.set(x, y, z);
    s.radius = r;
    return this._frustum.intersectsSphere(s);
  }

  _put(mesh, d, o) {
    const k = mesh.count;
    if (k >= mesh.instanceMatrix.count) return;
    mesh.count = k + 1;
    const a = mesh.instanceMatrix.array, p = k * 16;
    const s = d[o + 3], yaw = d[o + 4], lean = d[o + 5], t = d[o + 6];
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cl = Math.cos(lean), sl = Math.sin(lean);
    a[p] = cy * s; a[p + 1] = 0; a[p + 2] = -sy * s; a[p + 3] = 0;
    a[p + 4] = sy * sl * s; a[p + 5] = cl * s; a[p + 6] = cy * sl * s; a[p + 7] = 0;
    a[p + 8] = sy * cl * s; a[p + 9] = -sl * s; a[p + 10] = cy * cl * s; a[p + 11] = 0;
    a[p + 12] = d[o]; a[p + 13] = d[o + 1]; a[p + 14] = d[o + 2]; a[p + 15] = 1;
    // cùng công thức màu với ảnh xa
    const c = mesh.instanceColor.array, young = t > 0.93 ? 1 : 0;
    c[k * 3] = (0.72 + 0.42 * t) * (1 + young * 0.22);
    c[k * 3 + 1] = (0.84 + 0.24 * t) * (1 + young * 0.2);
    c[k * 3 + 2] = (0.92 - 0.1 * t) * (1 - young * 0.05);
  }

  // chép khối ảnh xa [from, to) của một ô
  _putImps(pos, data, from, to) {
    const g = this.imp.geometry, k = g.instanceCount;
    const n = Math.min(to - from, this.impCap - k);
    if (n <= 0) return 0;
    this.impPos.array.set(pos.subarray(from * 4, (from + n) * 4), k * 4);
    this.impData.array.set(data.subarray(from * 4, (from + n) * 4), k * 4);
    g.instanceCount = k + n;
    return n;
  }

  _upload(attr, n) {
    attr.clearUpdateRanges();
    if (n) attr.addUpdateRange(0, n * attr.itemSize);
    attr.needsUpdate = true;
  }

  _writeTrees(cx, cy, cz) {
    const t0 = performance.now();
    const q = this.q, variants = this.kit.variants;
    for (const m of this.near) m.count = 0;
    for (const m of this.mid) m.count = 0;
    this.imp.geometry.instanceCount = 0;
    const vis = this._vis;
    vis.length = 0;
    for (const c of this.cells.values()) {
      c.dist = Math.hypot(c.x - cx, c.z - cz);
      if (c.dist - 34 > q.view) continue;
      if (!this._visible(c.x, c.y + 10, c.z, c.r + 4 + c.dist * 0.14)) continue;
      vis.push(c);
    }
    vis.sort((a, b) => a.dist - b.dist); // gần trước: đỡ tô chồng
    let trees = 0;
    const nearOut = q.near + 7 + 4, midIn = Math.max(0, q.near - 7 - 4), midOut = q.mid + 15 + 4;
    const impIn = q.mid - 15, impOut = q.far + 30 + 4, clumpIn = q.far - 30 - 4;
    for (const c of vis) {
      // cây gần / vừa: xét từng cây
      if (c.dist - 34 < midOut) {
        const d = c.d;
        for (let n = 0, o = 0; n < c.n; n++, o += STRIDE) {
          const dx = d[o] - cx, dz = d[o + 2] - cz, dist = Math.sqrt(dx * dx + dz * dz);
          if (dist >= midOut) continue;
          const v = d[o + 7], V = variants[v], s = d[o + 3], rad = (V.big ? 11 : 4) * s;
          // bản gần nới thêm để cây ngay sau lưng vẫn đổ bóng
          if (!this._visible(d[o], d[o + 1] + rad * 0.7, d[o + 2], rad + 2 + dist * 0.14 + (dist < 25 ? 6 : 0))) continue;
          if (dist < nearOut) this._put(this.near[v], d, o);
          if (dist > midIn) this._put(this.mid[v], d, o);
          trees++;
        }
      }
      // ảnh từng cây: shader tự ẩn phần ngoài dải
      if (c.dist + 34 > impIn && c.dist - 34 < impOut) trees += this._putImps(c.ip, c.id, 0, c.dist - 34 < c.smallMax ? c.all : c.big);
      // cụm rất xa
      if (c.dist + 34 > clumpIn) this._putImps(c.cp, c.cd, 0, c.cp.length / 4);
    }
    let nn = 0, nm = 0;
    for (const list of [this.near, this.mid]) {
      for (const m of list) {
        m.visible = m.count > 0;
        const p = m.userData.pre; p.count = m.count; p.visible = m.visible;
        this._upload(m.instanceMatrix, m.count);
        this._upload(m.instanceColor, m.count);
        if (list === this.near) nn += m.count; else nm += m.count;
      }
    }
    const nf = this.imp.geometry.instanceCount;
    this.imp.visible = nf > 0 && this.kit.baked;
    this._upload(this.impPos, nf);
    this._upload(this.impData, nf);
    Object.assign(this.stats, { cells: this.cells.size, trees, near: nn, mid: nm, far: nf, writeMs: performance.now() - t0 });
  }

  _writePlants(cx, cz) {
    let total = 0;
    for (const k of PKEYS) if (this.plants[k]) this.plants[k].count = 0;
    const ci = Math.floor(cx / GT), cj = Math.floor(cz / GT), R = this.q.ground;
    for (let a = 0; a < this._tileOff.length; a++) {
      const i = ci + this._tileOff[a][0], j = cj + this._tileOff[a][1];
      const t = this.tiles.get(cellKey(i, j));
      if (!t) continue;
      const x = (i + 0.5) * GT, z = (j + 0.5) * GT, d = Math.hypot(x - cx, z - cz);
      if (d > R + GT) continue;
      if (!this._visible(x, t.y + 0.5, z, GT * 0.75 + 2.5 + d * 0.14)) continue;
      for (const k of PKEYS) {
        const m = this.plants[k], s = t[k];
        if (!m || !s.n || (k === 'litter' && d > 18 + GT)) continue;
        const room = m.instanceMatrix.count - m.count;
        const n = Math.min(room, s.n);
        if (n <= 0) continue;
        m.instanceMatrix.array.set(n === s.n ? s.m : s.m.subarray(0, n * 16), m.count * 16);
        m.instanceColor.array.set(n === s.n ? s.c : s.c.subarray(0, n * 3), m.count * 3);
        m.count += n;
      }
    }
    for (const k of PKEYS) {
      const m = this.plants[k];
      if (!m) continue;
      m.visible = m.count > 0;
      this._upload(m.instanceMatrix, m.count);
      this._upload(m.instanceColor, m.count);
      total += m.count;
    }
    this.stats.plants = total;
  }

  // Vết bánh xe: 4 điểm hiện tại + 20 vết cũ nhạt dần trong ~6 s
  _trample(wheels, dt) {
    const T = this.kit.uniforms.uTrample.value;
    for (let i = 4; i < 24; i++) if (T[i].w > 0) { this._age[i] += dt; T[i].w = Math.max(0, 1 - Math.max(0, this._age[i] - 2) / 4); }
    for (let i = 0; i < 4; i++) {
      const w = wheels && wheels[i];
      if (!w) { T[i].w = 0; continue; }
      T[i].set(w.x, w.y, w.z, 1);
      const last = this._lastWheel[i];
      if (last.distanceToSquared(w) > 0.16) {
        if (last.x < 1e8) {
          const k = 4 + this._trail;
          this._trail = (this._trail + 1) % 20;
          T[k].set(last.x, last.y, last.z, 1);
          this._age[k] = 0;
        }
        last.copy(w);
      }
    }
  }

  // camPos: Vector3 (hoặc camera). Gọi mỗi khung.
  update(camPos, wheelPos = null, dt = 0.016) {
    if (camPos.isCamera) { this.camera = camPos; camPos = camPos.getWorldPosition(this._cam); }
    const cx = camPos.x, cy = camPos.y, cz = camPos.z;
    this._trample(wheelPos, dt);
    this._fillCells(cx, cz, BUDGET);
    if (this._tileOff.length) this._fillTiles(cx, cz, BUDGET * 0.6);

    let moved = this._lastPos.distanceToSquared(camPos) > 9;
    const cam = this.camera;
    if (cam) {
      cam.updateMatrixWorld();
      cam.getWorldDirection(this._dir);
      if (this._dir.dot(this._lastDir) < 0.99 || cam.projectionMatrix.elements[0] !== this._fov) moved = true;
    }
    if (this.imp.visible !== (this.kit.baked && this.imp.geometry.instanceCount > 0)) this._dirty = true;
    if (!moved && !this._dirty && !this._gdirty) return;
    if (cam) {
      this._frustum.setFromProjectionMatrix(this._pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      this._lastDir.copy(this._dir);
      this._fov = cam.projectionMatrix.elements[0];
    }
    if (moved || this._dirty) { this._writeTrees(cx, cy, cz); if (this.mirrorOn) { this._cam.set(cx, cy, cz); this._writeMirror(); } }
    if ((moved || this._gdirty) && this._tileOff.length) this._writePlants(cx, cz);
    if (moved) this._lastPos.copy(camPos);
    this._dirty = this._gdirty = false;
  }

  // Dựng đủ mọi ô quanh camPos ngay (dùng lúc nạp / chụp thử)
  prime(camPos) {
    const p = camPos.isCamera ? camPos.position : camPos;
    this._fillCells(p.x, p.z, 1e9);
    if (this._tileOff.length) this._fillTiles(p.x, p.z, 1e9);
    this._lastPos.set(1e9, 0, 0);
    this.update(camPos, null, 0);
  }

  dispose() {
    for (const m of [...this.near, ...this.mid, ...Object.values(this.plants)]) m.dispose();
    this.imp.geometry.dispose(); this.mir.geometry.dispose();
    this.group.removeFromParent();
    this.cells.clear();
    this.tiles.clear();
  }
}
