import * as THREE from 'three';
import { assetUrl } from './core/asset_versions.js';

// NGƯỜI THẬT: 16 người quét từ người mẫu (Microsoft Rocketbox, giấy phép MIT) + động tác thu từ diễn viên.
// Gói dữ liệu do tools/char/nguoi_rocketbox.mjs + nguoi_atlas.py tạo ra:
//   nguoi.bin/json: 3 mức chi tiết mỗi người (6400/2000/560 tam giác) + góc xoay 22 xương của từng động tác (nam, nữ riêng)
//   <tên>_mau.webp: ảnh màu; <tên>_phu.webp: r,g = pháp tuyến, b = chỗ nào là vải (để nhuộm màu khác)
// Khi chạy: động tác được tính lại cho khung xương của từng người rồi ghi vào một ảnh nhỏ; GPU tự đặt dáng.
// Quy ước như people_nt.js: mặt hướng +Z khi yaw = 0, gốc ở mặt đất giữa hai chân.

const DIR = './assets/models/nguoi/';
const NB = 22, ROWQ = NB * 4 + 4;
const LOD1 = [9, 12], LOD2 = [34, 42], HIDE = 220;
const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sp = new THREE.Sphere(); // khung nhìn: người ở ngoài khung thì khỏi gửi lên card
let frOk = false;
export function datKhung() { const c = NGUOI.camera; frOk = !!c; if (c) _fr.setFromProjectionMatrix(_pm.copy(c.matrixWorld).invert().premultiply(c.projectionMatrix)); }
export const trongKhung = (x, y, z, d) => { if (!frOk) return true; _sp.center.set(x, y + 0.9, z); _sp.radius = d < 14 ? 6 : 3.2; const P = _fr.planes; for (let i = 0; i < 4; i++) if (P[i].distanceToPoint(_sp.center) < -_sp.radius) return false; return true; };
export const BONE = { PELVIS: 0, CHEST: 3, HEAD: 5, LHAND: 9, RHAND: 13 };

// nhóm người theo kiểu: 0 du khách, 1 người địa phương, 2 sinh viên, 3 phụ nữ
const F = ['Female_Adult_03', 'Female_Adult_12', 'Sports_Female_02', 'Female_Adult_02', 'Female_Adult_17', 'Female_Adult_08', 'Female_Party_02'];
const M = ['Male_Adult_09', 'Male_Adult_10', 'Business_Male_06', 'Male_Adult_11', 'Male_Adult_01', 'Male_Adult_16', 'Sports_Male_04'];
const NHOM = {
  f: [[F[4], F[5], F[6], F[2], F[0], F[1]], [F[0], F[2], F[3], F[1], F[0], F[2]], [F[1], F[0], F[2], F[5]], [F[3], F[0], F[6], F[2], F[5], F[3]]],
  m: [[M[4], M[5], M[6], M[0], M[3], M[4]], [M[0], M[1], M[2], M[3], M[2], M[0]], [M[0], M[1], M[2]], [M[0]]],
};
const AO = [0xeeebe3, 0xd9d3c6, 0xa9c0d4, 0x2b4162, 0x8b9096, 0x34373d, 0xc8b597, 0x6b7356, 0x93ab98, 0xb0664f, 0xc99a9c, 0xb99752, 0x4f7f82, 0x8d3f3f, 0xd8c9b2, 0x7d8fa8];
const QUAN = [0x2a3448, 0x232428, 0x9d8b6a, 0x3d4f68, 0x5d6066, 0x584537, 0x37414f];

function hash(seed, k) {
  let t = Math.imul((seed | 0) ^ Math.imul(k + 1, 0x9e3779b1), 0x85ebca6b);
  t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
}
const from = (a, r) => a[Math.min(a.length - 1, (r * a.length) | 0)];
const smooth = (x) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };

// ------------------------------------------------------------------ nạp dữ liệu (một lần cho cả game)
export const NGUOI = { bat: true, ready: false, list: [], byName: {}, anims: {}, rows: 0, renderer: null, camera: null, scene: null };
let promise = null;

const qmul = (a, b, o) => {
  const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  o[0] = aw * bx + ax * bw + ay * bz - az * by; o[1] = aw * by - ax * bz + ay * bw + az * bx;
  o[2] = aw * bz + ax * by - ay * bx + az * bw; o[3] = aw * bw - ax * bx - ay * by - az * bz; return o;
};
const qrot = (q, v, o) => {
  const [x, y, z, w] = q, [a, b, c] = v;
  const tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a);
  o[0] = a + w * tx + y * tz - z * ty; o[1] = b + w * ty + z * tx - x * tz; o[2] = c + w * tz + x * ty - y * tx; return o;
};
const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];

// Tính lại mọi động tác cho khung xương của người `av`. extra(av, fk) -> các dáng thêm (vd. ngồi xe máy)
// ------------------------------------------------------------------ dáng ngồi xe máy (giải bằng hình học, hệ toạ độ của xe: +z phía trước)
export const CO_LAI = 0.925;   // người lái thu nhỏ còn ~1,66 m
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _mt = new THREE.Matrix4();
const khungQ = (d, n) => { _y.copy(d).normalize(); _x.copy(n).addScaledVector(_y, -n.dot(_y)).normalize(); _z.crossVectors(_x, _y); return new THREE.Quaternion().setFromRotationMatrix(_mt.makeBasis(_x, _y, _z)); };
const quayTu = (d0, n0, d1, n1) => khungQ(d1, n1).multiply(khungQ(d0, n0).invert());
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// xương hai đoạn a -> m -> e: đưa e tới điểm dich, khớp giữa hướng về phía cuc; q là độ xoay so với tư thế nghỉ
function giaiHai(R, p, q, a, m, e, dich, cuc, truc0) {
  const L1 = R[m].distanceTo(R[a]), L2 = R[e].distanceTo(R[m]), d = dich.clone().sub(p[a]), l = Math.min(d.length(), (L1 + L2) * 0.998); d.normalize();
  const u = (L1 * L1 - L2 * L2 + l * l) / (2 * l), h = Math.sqrt(Math.max(0, L1 * L1 - u * u)), n = cuc.clone().addScaledVector(d, -cuc.dot(d)).normalize();
  p[m] = p[a].clone().addScaledVector(d, u).addScaledVector(n, h); p[e] = p[a].clone().addScaledVector(d, l);
  const tr = V(0, 0, 0).crossVectors(p[m].clone().sub(p[a]), p[e].clone().sub(p[m])).normalize();
  q[a] = quayTu(R[m].clone().sub(R[a]), truc0, p[m].clone().sub(p[a]), tr); q[m] = quayTu(R[e].clone().sub(R[m]), truc0, p[e].clone().sub(p[m]), tr);
}
function dangNgoi(rq, rp, kieu) {
  const k = 1 / CO_LAI, R = rp.map((p) => V(...p)), q = [], p = [], sau = kieu === 'sau', ngua = new THREE.Quaternion().setFromEuler(new THREE.Euler(sau ? -0.12 : -0.16, 0, 0));
  const lung = (a) => new THREE.Quaternion().setFromEuler(new THREE.Euler(a, 0, 0));
  q[0] = ngua; p[0] = V(0, sau ? 0.945 : 0.9, sau ? -0.53 : -0.2).multiplyScalar(k);
  const noi = (i, c) => { p[i] = R[i].clone().sub(R[c]).applyQuaternion(q[c]).add(p[c]); };
  noi(1, 0); q[1] = lung(sau ? 0.06 : 0.03); noi(2, 1); q[2] = lung(sau ? 0.1 : 0.1); noi(3, 2); q[3] = lung(sau ? 0.12 : 0.14); noi(4, 3); q[4] = lung(0.16); noi(5, 4); q[5] = lung(sau ? 0.02 : 0.05);
  for (const s of [1, -1]) {
    const c = s > 0 ? 6 : 10, t = s > 0 ? 14 : 18;
    noi(c, 4); p[c] = R[c].clone().sub(R[3]).applyQuaternion(q[3]).add(p[3]); q[c] = q[3].clone(); noi(c + 1, c);
    const hai = (a, m, e, dich, cuc, truc0) => giaiHai(R, p, q, a, m, e, dich, cuc, truc0);
    const khuyu = V(0, 0, 0).crossVectors(R[c + 2].clone().sub(R[c + 1]), R[c + 3].clone().sub(R[c + 2])).normalize();
    hai(c + 1, c + 2, c + 3, (sau ? V(s * 0.15, 0.99, -0.27) : V(s * 0.325, 1.062, 0.3)).multiplyScalar(k), V(s * 0.75, -0.75, -0.35), khuyu);
    const f0 = V(s * 0.65, -0.72, 0.24), c0 = V(s * 0.02, -0.4, 0.9); // hướng ngón tay, ngón cái lúc nghỉ
    q[c + 3] = quayTu(f0, c0, sau ? V(-s * 0.35, -0.35, 0.87) : V(s * 0.05, -0.3, 0.95), sau ? V(-s * 0.8, 0.5, 0.1) : V(-s, 0.05, 0.1));
    noi(t, 0);
    hai(t, t + 1, t + 2, (sau ? V(s * 0.225, 0.5, -0.3) : V(s * 0.13, 0.455, 0.2)).multiplyScalar(k), sau ? V(s * 0.45, 0.55, 0.8) : V(s * 0.22, 0.6, 0.8), V(1, 0, 0));
    q[t + 2] = new THREE.Quaternion().setFromEuler(new THREE.Euler(sau ? 0.12 : 0, s * (sau ? 0.3 : 0.12), 0)); noi(t + 3, t + 2); q[t + 3] = q[t + 2].clone();
  }
  return { q, p };
}
const daNuong = {};
function nuong(av, D) {
  const khoa = av.g + av.rest.join(), cu = daNuong[khoa]; if (cu) { av.boneTex = cu.boneTex; av.pose = cu.pose; av.low = cu.low; return; }
  const par = D.parents, rq = [], rp = [], off = [];
  for (let i = 0; i < NB; i++) { rq.push(av.rest.slice(i * 7, i * 7 + 4)); rp.push(av.rest.slice(i * 7 + 4, i * 7 + 7)); }
  for (let i = 0; i < NB; i++) off.push(i ? qrot(qinv(rq[par[i]]), [rp[i][0] - rp[par[i]][0], rp[i][1] - rp[par[i]][1], rp[i][2] - rp[par[i]][2]], [0, 0, 0]) : [0, 0, 0]);
  const irq = rq.map(qinv), H = D.rows, data = new Uint16Array(NB * 2 * H * 4), raw = new Float32Array(NB * 7 * H), h = THREE.DataUtils.toHalfFloat;
  const src = D.src[av.g];
  const wq = Array.from({ length: NB }, () => [0, 0, 0, 1]), wp = Array.from({ length: NB }, () => [0, 0, 0]), l = [0, 0, 0, 0], sq = [0, 0, 0, 0], v = [0, 0, 0];
  for (const a of D.list) {
    let low = 1e9;
    for (let f = 0; f < a.n; f++) {
      const row = a.row + f; let s = row * ROWQ;
      for (let i = 0; i < NB; i++, s += 4) {
        for (let k = 0; k < 4; k++) l[k] = src[s + k] / 32767;
        const n = Math.hypot(l[0], l[1], l[2], l[3]) || 1; for (let k = 0; k < 4; k++) l[k] /= n;
        if (i) { qmul(wq[par[i]], l, wq[i]); qrot(wq[par[i]], off[i], wp[i]); for (let k = 0; k < 3; k++) wp[i][k] += wp[par[i]][k]; }
        else { for (let k = 0; k < 4; k++) wq[0][k] = l[k]; const b = row * ROWQ + NB * 4; for (let k = 0; k < 3; k++) wp[0][k] = src[b + k] / 8192 * av.leg; }
      }
      for (const b of [16, 17, 20, 21]) low = Math.min(low, wp[b][1] - rp[b][1]);
      for (let i = 0; i < NB; i++) { const o = (row * NB + i) * 7; for (let k = 0; k < 4; k++) raw[o + k] = wq[i][k]; for (let k = 0; k < 3; k++) raw[o + 4 + k] = wp[i][k]; }
    }
    a.low = low;
    for (let f = 0; f < a.n; f++) for (let i = 0; i < NB; i++) {
      const row = a.row + f, r = (row * NB + i) * 7, o = (row * NB + i) * 8;
      raw[r + 5] -= low; // chân chạm đất
      qmul(raw.subarray(r, r + 4), irq[i], sq);
      if (f) { const p = ((row - 1) * NB + i) * 8, fh = THREE.DataUtils.fromHalfFloat; if (fh(data[p]) * sq[0] + fh(data[p + 1]) * sq[1] + fh(data[p + 2]) * sq[2] + fh(data[p + 3]) * sq[3] < 0) for (let k = 0; k < 4; k++) sq[k] = -sq[k]; }
      qrot(sq, rp[i], v);
      for (let k = 0; k < 4; k++) data[o + k] = h(sq[k]);
      for (let k = 0; k < 3; k++) data[o + 4 + k] = h(raw[r + 4 + k] - v[k]);
    }
  }
  { // ngồi ghế nhựa thấp: nửa trên theo diễn viên ngồi bàn, hạ hông xuống 0,4 m, chân gập lại
    const A = NGUOI.anims.sit, C = NGUOI.anims.ngoi, R = rp.map((o) => V(...o));
    for (let f = 0; f < A.n; f++) {
      const p = [], q = [], g = (A.row + f) * NB, dy = 0.42 - raw[g * 7 + 5];
      for (let i = 0; i < NB; i++) { const o = (g + i) * 7; p[i] = V(raw[o + 4], raw[o + 5] + dy, raw[o + 6]); q[i] = new THREE.Quaternion(raw[o], raw[o + 1], raw[o + 2], raw[o + 3]).multiply(new THREE.Quaternion(...irq[i])); }
      for (const s of [1, -1]) { const t = s > 0 ? 14 : 18, rong = 0.13 + (av.g === 'm' ? 0.05 : 0); giaiHai(R, p, q, t, t + 1, t + 2, V(s * rong, 0.105, p[0].z + 0.4 + 0.05 * s), V(s * 0.28, 1, 0.45), V(1, 0, 0));
        q[t + 2] = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, s * 0.2, 0)); q[t + 3] = q[t + 2].clone(); p[t + 3] = R[t + 3].clone().sub(R[t + 2]).applyQuaternion(q[t + 2]).add(p[t + 2]); }
      for (let i = 0; i < NB; i++) { const o = ((C.row + f) * NB + i) * 8, r = ((C.row + f) * NB + i) * 7, w = q[i].clone().multiply(new THREE.Quaternion(...rq[i])), v2 = R[i].clone().applyQuaternion(q[i]);
        if (f) { const fh = THREE.DataUtils.fromHalfFloat, c = o - NB * 8; if (fh(data[c]) * q[i].x + fh(data[c + 1]) * q[i].y + fh(data[c + 2]) * q[i].z + fh(data[c + 3]) * q[i].w < 0) q[i].set(-q[i].x, -q[i].y, -q[i].z, -q[i].w); }
        data.set([h(q[i].x), h(q[i].y), h(q[i].z), h(q[i].w), h(p[i].x - v2.x), h(p[i].y - v2.y), h(p[i].z - v2.z), 0], o); raw.set([w.x, w.y, w.z, w.w, p[i].x, p[i].y, p[i].z], r); }
    }
  }
  for (const kieu of ['lai', 'sau']) { // hai hàng: ngồi xe máy
    const { q, p } = dangNgoi(rq, rp, kieu), row = NGUOI.anims[kieu].row;
    for (let i = 0; i < NB; i++) {
      const o = (row * NB + i) * 8, r = (row * NB + i) * 7, w = q[i].clone().multiply(new THREE.Quaternion(...rq[i])), v2 = V(...rp[i]).applyQuaternion(q[i]);
      data.set([h(q[i].x), h(q[i].y), h(q[i].z), h(q[i].w), h(p[i].x - v2.x), h(p[i].y - v2.y), h(p[i].z - v2.z), 0], o); raw.set([w.x, w.y, w.z, w.w, p[i].x, p[i].y, p[i].z], r);
    }
  }
  const t = new THREE.DataTexture(data, NB * 2, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  av.boneTex = t; av.pose = raw; daNuong[khoa] = av;
}

async function anh(url, srgb) {
  const b = await fetch(assetUrl(url)).then((r) => { if (!r.ok) throw new Error(url); return r.blob(); });
  const bmp = await createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'none' });
  const t = new THREE.Texture(bmp);
  t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
let tNghi = 0; // nhường khung hình khi đã làm quá 7 ms
const nghi = async () => { if (performance.now() - tNghi < 7) return; await new Promise((r) => setTimeout(r, 0)); tNghi = performance.now(); };

// Dịch sẵn chương trình vẽ người (gần, xa, bóng, đồ đeo): nếu để tới lúc người đầu tiên đến sát xe thì card khựng 0,3-0,8 s
let mau = null;
export async function bienDich() {
  const c = NGUOI.ctx, R = NGUOI.renderer, av = NGUOI.list[0]; if (!c?.scene || !R || !av || !c.postfx) return;
  if (!mau) {
    mau = new THREE.Group(); const them = (g, m) => { const o = new THREE.InstancedMesh(g, m, 1); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; mau.add(o); return o; };
    for (const lod of [0, 2]) { tachKind(av.geo[lod]); const g = new THREE.BufferGeometry(); g.index = av.geo[lod].index; for (const k in av.geo[lod].attributes) g.setAttribute(k, av.geo[lod].attributes[k]); for (const k of ['iA', 'iB', 'iT']) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(4), 4)); const { m, d } = vatLieu(av, lod); them(g, m); if (!lod) { them(g, d); mau.bong = mau.children.pop(); mau.bong.parent = null; } }
    const vl = vlDeo(); them(doDeo().mu.g, vl).setColorAt(0, new THREE.Color(1, 1, 1));
  }
  const cu = R.getRenderTarget(); R.setRenderTarget(c.postfx.quality === 'low' ? null : c.postfx.composer.renderTarget1);
  let p; const suong = c.scene.fog;
  try { p = R.compileAsync(mau, c.camera, c.scene); c.scene.fog = null; p = Promise.all([p, R.compileAsync(mau.bong, c.camera, c.scene)]); /* lượt bóng không có sương */ } catch (e) { p = null; } finally { c.scene.fog = suong; R.setRenderTarget(cu); }
  await Promise.race([p, new Promise((r) => setTimeout(r, 12000))]).catch(() => {});
}
const vlDeo = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.8 });

export function napNguoi() {
  return promise ||= (async () => {
    const [D, buf] = await Promise.all([fetch(assetUrl(DIR + 'nguoi.json')).then((r) => r.json()), fetch(assetUrl(DIR + 'nguoi.bin')).then((r) => r.arrayBuffer())]);
    let row = 0; D.list = D.anims.map((a) => { const o = { ...a, row }; row += a.n; return o; }); const per = row * ROWQ; const sit = D.list.find((a) => a.name === 'sit'); D.rows = row + 2 + sit.n;
    NGUOI.anims.lai = { name: 'lai', n: 1, row }; NGUOI.anims.sau = { name: 'sau', n: 1, row: row + 1 }; NGUOI.anims.ngoi = { name: 'ngoi', n: sit.n, row: row + 2 };
    D.src = { f: new Int16Array(buf, 0, per), m: new Int16Array(buf, per * 2, per) };
    NGUOI.D = D; for (const a of D.list) NGUOI.anims[a.name] = a; NGUOI.rows = D.rows;
    await Promise.all(D.avatars.map(async (av) => {
      const [mau, phu] = await Promise.all([anh(`${DIR}${av.name}_mau.webp`, true), anh(`${DIR}${av.name}_phu.webp`, false)]);
      av.mauTex = mau; av.phuTex = phu;
    }));
    for (const av of D.avatars) {
      await nghi(); nuong(av, D);
      if (NGUOI.renderer) { await nghi(); NGUOI.renderer.initTexture(av.mauTex); await nghi(); NGUOI.renderer.initTexture(av.phuTex); }
      const G = D.genders[av.g]; av.stride = { walk: G.stride.walk * av.leg, stroll: G.stride.stroll * av.leg, run: G.stride.run * av.leg };
      av.geo = av.lods.map((l) => {
        const g = new THREE.BufferGeometry(), at = (T, o, n, s, norm) => new THREE.BufferAttribute(new T(buf, o, n * s), s, norm);
        g.setAttribute('position', at(Int16Array, l.p, l.nv, 4, false)); g.setAttribute('normal', at(Int8Array, l.n, l.nv, 4, true));
        g.setAttribute('uv', at(Uint16Array, l.t, l.nv, 2, true)); g.setAttribute('aB', at(Uint8Array, l.b, l.nv, 4, false)); g.setAttribute('aW', at(Uint8Array, l.w, l.nv, 4, true));
        g.setIndex(at(Uint16Array, l.i, l.ni, 1, false)); return g;
      });
      av.id = NGUOI.list.length; NGUOI.list.push(av); NGUOI.byName[av.name] = av;
    }
    await bienDich(); NGUOI.ready = true;
  })().catch((e) => { console.warn('Chưa nạp được người thật, dùng người dựng sẵn:', e); });
}

// Chọn người + màu quần áo theo (kiểu, seed), ghi thêm vào `look` của people_nt.js
export function chonNguoi(style, seed, look) {
  const r = (k) => hash(seed, 200 + k + style * 17), g = look.female ? 'f' : 'm';
  look.av = from(NHOM[g][style], r(0));
  look.tTop = look.tBot = 0;
  if (r(1) < 0.8) look.tTop = 1 + from(AO, r(2));
  if (r(3) < 0.6) look.tBot = 1 + from(QUAN, r(4));
  if (look.av === 'Female_Party_02') look.toDau = true; else look.toDau = false;
  if (look.aoDai) { look.av = r(0) < 0.5 ? 'Ao_Dai_1' : 'Ao_Dai_2'; look.tTop = 1 + look.aoDai; look.tBot = 1 + (style === 2 || r(7) < 0.75 ? 0xf1eee6 : 0x2a2624); }
  else if (style === 2) { look.tTop = 1 + 0xeeece6; look.tBot = 1 + 0x2a3448; }
  if (look.av === 'Female_Party_02') look.tBot = look.tTop;
  look.rSeed = r(5); look.rA = r(6);
  return look;
}
// Người trên xe máy: áo dài tay hoặc áo thun, mũ bảo hiểm, hay có khẩu trang
const LAI = { f: [F[0], F[1], F[2], F[5]], m: [M[0], M[1], M[2], M[3]] };
export function chonLai(seed, sau) {
  const r = (k) => hash(seed, 900 + k + (sau ? 40 : 0)), g = r(0) < (sau ? 0.6 : 0.4) ? 'f' : 'm', deo = ['bh']; if (r(5) < (g === 'f' ? 0.6 : 0.3)) deo.push('kt');
  return { av: from(LAI[g], r(1)), tTop: r(2) < 0.85 ? 1 + from(AO, r(3)) : 0, tBot: r(4) < 0.6 ? 1 + from(QUAN, r(6)) : 0, ram: 0.25 + 0.5 * r(7), deo, mBh: from([0xe9e7e0, 0x1d1f23, 0xb3261e, 0x1d3f7a, 0x9aa0a4, 0xd98aa0, 0x2f6f5a], r(8)), mKt: from([0xb9cbd6, 0x23262b, 0xe8e8e4, 0x6f8fb0, 0xc9a9b4], r(9)), mDeo: from([0x23262c, 0x24344f, 0x7a4a3a], r(10)), rSeed: r(11), rA: r(12) };
}
export function buocThat(look, speed, scale) { // chiều dài 1 chu kỳ bước thật của người này
  const av = NGUOI.byName[look.av]; if (!av) return 0;
  const k = smooth((speed - 1.9) / 0.6), w = look.rA < 0.4 ? av.stride.stroll : av.stride.walk;
  return (w + (av.stride.run - w) * k) * scale * 1.65 / av.h;
}

// ------------------------------------------------------------------ shader
const PARS = /* glsl */ `
attribute vec4 aB; attribute vec4 aW;
attribute vec4 iA;   // hàng khung A0, A1, hệ số, mờ LOD
attribute vec4 iB;   // hàng khung B0, B1, hệ số, trọng số B
attribute vec4 iT;   // màu áo, màu quần (0 = giữ màu gốc), độ rám da, tóc tối
uniform highp sampler2D tBones;
varying float vFade; varying float vKind; varying vec3 vTint; varying float vOn; varying float vRam;
vec3 ntRot( vec4 q, vec3 v ) { return v + 2.0 * cross( q.xyz, cross( q.xyz, v ) + q.w * v ); }
void ntSkin( vec3 p, vec3 n, out vec3 op, out vec3 on ) {
  op = vec3( 0.0 ); on = vec3( 0.0 ); float s = 0.0;
  for ( int i = 0; i < NT_B; i ++ ) {
    float w = aW[ i ]; if ( w < 0.004 ) break;
    int x = int( aB[ i ] + 0.5 ) * 2;
    vec4 q = normalize( mix( texelFetch( tBones, ivec2( x, int( iA.x ) ), 0 ), texelFetch( tBones, ivec2( x, int( iA.y ) ), 0 ), iA.z ) );
    vec3 t = mix( texelFetch( tBones, ivec2( x + 1, int( iA.x ) ), 0 ).xyz, texelFetch( tBones, ivec2( x + 1, int( iA.y ) ), 0 ).xyz, iA.z );
    vec3 sp = ntRot( q, p ) + t, sn = ntRot( q, n );
    if ( iB.w > 0.001 ) {
      q = normalize( mix( texelFetch( tBones, ivec2( x, int( iB.x ) ), 0 ), texelFetch( tBones, ivec2( x, int( iB.y ) ), 0 ), iB.z ) );
      t = mix( texelFetch( tBones, ivec2( x + 1, int( iB.x ) ), 0 ).xyz, texelFetch( tBones, ivec2( x + 1, int( iB.y ) ), 0 ).xyz, iB.z );
      sp = mix( sp, ntRot( q, p ) + t, iB.w ); sn = mix( sn, ntRot( q, n ), iB.w );
    }
    op += sp * w; on += sn * w; s += w;
  }
  op /= s; on /= s;
}
vec3 ntHex( float c ) { vec3 s = vec3( floor( c / 65536.0 ), mod( floor( c / 256.0 ), 256.0 ), mod( c, 256.0 ) ) / 255.0; return pow( s, vec3( 2.2 ) ); }
`;
const FRAG = /* glsl */ `
varying float vFade; varying float vKind; varying vec3 vTint; varying float vOn; varying float vRam;
uniform float uJit; uniform sampler2D tPhu; uniform vec2 uLum;
vec3 ntPhu;
`;
const COLOR = /* glsl */ `
  bool ntHair = vKind > 2.5;
  if ( ntHair ? diffuseColor.a < 0.4 : false ) discard;
  diffuseColor.a = 1.0;
  ntPhu = texture2D( tPhu, vMapUv ).xyz;
  float ntCloth = vMapUv.y < 0.6245 ? ntPhu.z : 0.0;
  if ( vOn > 0.5 && ntCloth > 0.0 ) {
    float l = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) / max( vKind < 1.5 ? uLum.x : uLum.y, 0.004 );
    diffuseColor.rgb = mix( diffuseColor.rgb, vTint * clamp( pow( max( l, 0.0 ), 0.55 ), 0.45, 1.35 ), ntCloth );
  }
  float ntDa = ( 1.0 - ntCloth ) * step( vKind, 2.5 );
  diffuseColor.rgb *= mix( vec3( 1.0 ), mix( vec3( 0.93, 0.86, 0.80 ), vec3( 0.70, 0.55, 0.44 ), vRam ), ntDa );
`;

function vaShader(sh, u, depth) {
  Object.assign(sh.uniforms, u);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + PARS);
  const P = 'position.xyz / 16000.0';
  if (!depth) {
    sh.vertexShader = sh.vertexShader
      .replace('#include <beginnormal_vertex>', `vec3 ntP, objectNormal; ntSkin( ${P}, normal, ntP, objectNormal ); objectNormal = normalize( objectNormal );
        vFade = iA.w; vKind = aKind; float ntC = vKind < 1.5 ? iT.x : iT.y; vOn = vKind > 0.5 && vKind < 2.5 && ntC > 0.5 ? 1.0 : 0.0; vTint = ntHex( max( ntC - 1.0, 0.0 ) ); vRam = iT.z;`)
      .replace('#include <begin_vertex>', 'vec3 transformed = ntP;');
    sh.vertexShader = sh.vertexShader.replace('attribute vec4 aB;', 'attribute float aKind; attribute vec4 aB;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        { float _n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + uJit * 5.588238, vec2( 0.06711056, 0.00583715 ) ) ) );
          if ( vFade >= 0.0 ? _n < vFade : _n >= - vFade ) discard; }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + COLOR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = ntHair ? 0.62 : mix( 0.56, 0.9, ntCloth );')
      .replace('#include <normal_fragment_maps>', `
        #ifdef NT_NORMAL
        { vec3 mp; mp.xy = ( ntPhu.xy * 2.0 - 1.0 ) * vec2( 1.0, NT_NORMAL ); mp.z = sqrt( max( 0.0, 1.0 - dot( mp.xy, mp.xy ) ) );
          vec3 e0 = dFdx( vViewPosition ), e1 = dFdy( vViewPosition ); vec2 a = dFdx( vMapUv ), b = dFdy( vMapUv ); b.y = - b.y; a.y = - a.y;
          vec3 S = normal, p1 = cross( e1, S ), p0 = cross( S, e0 ); vec3 T = p1 * a.x + p0 * b.x, Bt = p1 * a.y + p0 * b.y;
          float d = max( dot( T, T ), dot( Bt, Bt ) ); float sc = d == 0.0 ? 0.0 : inversesqrt( d );
          normal = normalize( T * mp.x * sc + Bt * mp.y * sc + S * mp.z ); }
        #endif`);
  } else sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `vec3 ntP, ntN; ntSkin( ${P}, vec3( 0.0, 1.0, 0.0 ), ntP, ntN ); vec3 transformed = ntP;`);
}

const uJit = { value: 0 };
function vatLieu(av, lod) {
  const c = av.mats ||= []; if (c[lod]) return c[lod];
  const u = { tBones: { value: av.boneTex }, tPhu: { value: av.phuTex }, uLum: { value: new THREE.Vector2(av.lum[0] || 0.1, av.lum[1] || 0.1) }, uJit }, nb = lod === 2 ? 2 : 4;
  const m = new THREE.MeshStandardMaterial({ map: av.mauTex, roughness: 0.85, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.85 });
  m.defines = { ...m.defines, NT_B: nb }; if (lod < 2) m.defines.NT_NORMAL = '1.0';
  m.onBeforeCompile = (sh) => vaShader(sh, u, false); m.customProgramCacheKey = () => 'ntNguoiThat' + (lod < 2 ? 0 : 2);
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide, map: av.mauTex }); // map: lượt bóng của three.js tự gắn, khai trước để dịch sẵn đúng bản
  d.defines = { NT_B: 2 }; d.onBeforeCompile = (sh) => vaShader(sh, u, true); d.customProgramCacheKey = () => 'ntNguoiThatBong';
  return (c[lod] = { m, d });
}

// kind nằm trong thành phần w của position (Int16) -> tách thành thuộc tính riêng dùng chung bộ nhớ
function tachKind(g) {
  if (g.userData.k) return; const p = g.attributes.position, n = p.count, k = new Uint8Array(n);
  for (let i = 0; i < n; i++) k[i] = p.array[i * 4 + 3]; g.setAttribute('aKind', new THREE.BufferAttribute(k, 1, false)); g.userData.k = 1;
}

// ------------------------------------------------------------------ đồ đội, đồ đeo (gắn vào đầu / lưng)
const paint = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
function gop(list) {
  const pos = [], nor = [], col = []; for (const g0 of list) { const g = g0.index ? g0.toNonIndexed() : g0; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); col.push(...g.attributes.color.array); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
function nonLa() { // nón lá: 12 vành, chóp nhọn, quai vải
  const pts = []; for (let i = 0; i <= 12; i++) { const u = i / 12; pts.push(new THREE.Vector2(0.004 + 0.206 * u, 0.165 * (1 - u) + (i % 2 ? 0.0012 : 0))); }
  const ngoai = paint(new THREE.LatheGeometry(pts, 28), 0xd9c793), trong = paint(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(Math.max(0.001, p.x - 0.003), p.y - 0.004)).reverse(), 28), 0xb9a16a);
  const vanh = paint(new THREE.TorusGeometry(0.209, 0.0032, 5, 28).rotateX(Math.PI / 2), 0xa88a55);
  return gop([ngoai, trong, vanh]);
}
function muLuoiTrai() { // mũ lưỡi trai: chỏm ôm đầu, lưỡi cong liền viền
  const chom = paint(new THREE.SphereGeometry(0.108, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.53).scale(0.9, 1.0, 1.1), 0xffffff);
  const pos = [], N = 14; const r = (t, k) => { const x = Math.sin(t), z = Math.cos(t); return [x * (0.097 + 0.004 * k), -0.006 - 0.02 * k - 0.022 * x * x * (0.4 + k), z * 0.117 + k * 0.075 * Math.max(0, z) ** 0.6]; };
  for (let i = 0; i < N; i++) { const t0 = -1.25 + 2.5 * i / N, t1 = -1.25 + 2.5 * (i + 1) / N, p = [r(t0, 0), r(t1, 0), r(t1, 1), r(t0, 0), r(t1, 1), r(t0, 1)]; for (const q of p) pos.push(...q); }
  const luoi = new THREE.BufferGeometry(); luoi.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); luoi.computeVertexNormals();
  return gop([chom, paint(luoi, 0xe0e0e0)]);
}
function balo() {
  const than = new THREE.BoxGeometry(0.28, 0.4, 0.13, 5, 6, 3), p = than.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 - 0.28 * Math.max(0, Math.abs(y) / 0.2 - 0.55); p.setXYZ(i, x * k, y, z * (1 - 0.3 * (Math.abs(x) / 0.14) ** 2) * k); }
  than.computeVertexNormals(); const tui = new THREE.BoxGeometry(0.2, 0.16, 0.04).translate(0, -0.08, -0.075); const q = [];
  for (const s of [-1, 1]) q.push(paint(new THREE.TorusGeometry(0.135, 0.014, 4, 12, Math.PI).rotateY(Math.PI / 2).scale(1.4, 1.35, 1).translate(s * 0.1, 0.0, 0.065), 0x3a3a3a));
  return gop([paint(than, 0xffffff), paint(tui, 0xd8d8d8), ...q]);
}
function muBaoHiem() { // mũ nửa đầu: vỏ bóng, viền đen, lưỡi ngắn, quai
  const vo = paint(new THREE.SphereGeometry(0.128, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(0.95, 0.98, 1.1), 0xffffff), vien = paint(new THREE.TorusGeometry(0.1235, 0.0055, 6, 28).rotateX(Math.PI / 2).scale(0.95, 1.4, 1.1).translate(0, -0.019, 0), 0x16181a);
  const luoi = paint(new THREE.CylinderGeometry(0.118, 0.128, 0.007, 18, 1, false, -1.05, 2.1).scale(0.95, 1, 1.3).translate(0, -0.012, 0.0).rotateX(0.1), 0x1a1c1f);
  const q = [-1, 1].map((k) => paint(new THREE.BoxGeometry(0.004, 0.15, 0.014).rotateZ(k * 0.2).translate(k * 0.088, -0.09, 0.02), 0x1a1a1a)); return gop([vo, vien, luoi, ...q]);
}
function khauTrang() {
  const g = new THREE.SphereGeometry(1, 14, 8, Math.PI * 0.5 - 1.15, 2.3, Math.PI * 0.3, Math.PI * 0.42).scale(0.071, 0.066, 0.104), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 0.03 && p.getY(i) > 0.01) p.setZ(i, p.getZ(i) + 0.012 * (1 - Math.abs(p.getX(i)) / 0.03));
  g.computeVertexNormals(); return gop([paint(g, 0xffffff)]);
}
let DO = null;
const doDeo = () => DO ||= { non: { g: nonLa(), b: BONE.HEAD }, mu: { g: muLuoiTrai(), b: BONE.HEAD }, balo: { g: balo(), b: BONE.CHEST }, bh: { g: muBaoHiem(), b: BONE.HEAD, bong: 0.32 }, kt: { g: khauTrang(), b: BONE.HEAD } };

// ------------------------------------------------------------------ vẽ một nhóm người
export class NguoiThat {
  constructor(group, layer, max) { this.group = group; this.layer = layer; this.max = max; this.sets = []; this.phu = null; this.n = [0, 0, 0]; this._f = new Float64Array(7); this.cx = 0; this.cz = 0; this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1); this._w = new THREE.Matrix4(); this._g = new THREE.Matrix4(); this._c = new THREE.Color(); }

  _mesh(geo, mat, cap, cast) {
    const im = new THREE.InstancedMesh(geo, mat, cap); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.count = 0; im.visible = false; im.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 300); // hình cầu quanh camera, để tầng bóng xa bỏ qua người
    im.castShadow = cast; im.receiveShadow = true;
    im.userData.dynamicMotion = im.userData.noFarShadow = true; im.userData.ignoreGTAO = true; if (this.layer !== undefined) im.layers.set(this.layer);
    this.group.add(im); return im;
  }

  _set(av, lod) {
    const s = this.sets[av.id] ||= [], cap0 = [24, 64, 96][lod];
    if (s[lod] && s[lod].n < s[lod].cap) return s[lod];
    const old = s[lod], cap = Math.min(this.max, old ? old.cap * 2 : Math.min(cap0, this.max));
    if (old && old.cap >= this.max) return null;
    tachKind(av.geo[lod]);
    const g = new THREE.BufferGeometry(); g.index = av.geo[lod].index; for (const k in av.geo[lod].attributes) g.setAttribute(k, av.geo[lod].attributes[k]);
    const at = {}; for (const k of ['iA', 'iB', 'iT']) { at[k] = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, at[k]); }
    const { m, d } = vatLieu(av, lod), mesh = this._mesh(g, m, cap, lod < 2); mesh.customDepthMaterial = d; mesh.name = `NT_Nguoi_${av.name}_${lod}`;
    const o = { mesh, cap, n: 0, ...at };
    if (old) { for (const k of ['iA', 'iB', 'iT']) at[k].array.set(old[k].array); mesh.instanceMatrix.array.set(old.mesh.instanceMatrix.array); o.n = old.n; this._bo(old); }
    return (s[lod] = o);
  }

  _bo(o) { o.mesh.removeFromParent(); o.mesh.dispose(); for (const k of ['iA', 'iB', 'iT']) o.mesh.geometry.deleteAttribute(k); }

  begin(cx, cz) { datKhung(); this.lech = this.group.matrixWorld.elements; this.cx = cx; this.cz = cz; this.n[0] = this.n[1] = this.n[2] = 0; for (const s of this.sets) if (s) for (const l of s) if (l) l.n = 0; if (this.phu) for (const k in this.phu) this.phu[k].n = 0; }

  // p như people_nt.js + p.sit (ngồi ghế). Trả về false nếu chưa có người này.
  add(p, look, time) {
    const av = NGUOI.byName[look.av]; if (!av) return false;
    const dx = p.x - this.cx, dz = p.z - this.cz, d = Math.sqrt(dx * dx + dz * dz); if (d > HIDE || !trongKhung(p.x + this.lech[12], p.y + this.lech[13], p.z + this.lech[14], d)) return true;
    const A = NGUOI.anims, sp = p.speed || 0, s = (p.scale ?? look.height / 1.65) * 1.65 / av.h;
    let a, ua, b = null, ub = 0, w = 0; const ph = p.phase - Math.floor(p.phase);
    const di = look.rA < 0.4 ? A.stroll : A.walk;
    if (sp < 0.5) {
      a = p.sit ? (p.sit === 2 ? A.ngoi : A.sit) : p.talk ? (look.rSeed < 0.38 ? A.talk : look.rSeed < 0.7 ? A.talk2 : A.listen) : look.rSeed < 0.7 ? A.idle : A.look;
      const T = NGUOI.D.genders[av.g].dur[a.name === 'ngoi' ? 'sit' : a.name]; ua = time / T + look.rSeed * 7.3; ua -= Math.floor(ua);
      if (sp > 0.05 && !p.sit) { b = di; ub = ph; w = smooth((sp - 0.05) / 0.45); }
    } else {
      const run = smooth((sp - 1.9) / 0.6); if (run >= 1) { a = A.run; ua = ph; } else { a = di; ua = ph; if (run > 0) { b = A.run; ub = ph; w = run; } }
    }
    const fa = ua * a.n, a0 = Math.floor(fa) % a.n, ra0 = a.row + a0, ra1 = a.row + (a0 + 1) % a.n, ka = fa - Math.floor(fa);
    let rb0 = 0, rb1 = 0, kb = 0; if (b) { const fb = ub * b.n, b0 = Math.floor(fb) % b.n; rb0 = b.row + b0; rb1 = b.row + (b0 + 1) % b.n; kb = fb - Math.floor(fb); }
    const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw);
    this._g.set(cy * s, 0, sy * s, p.x, 0, s, 0, p.y, -sy * s, 0, cy * s, p.z, 0, 0, 0, 1);
    const F = this._f; F[0] = ra0; F[1] = ra1; F[2] = ka; F[3] = rb0; F[4] = rb1; F[5] = kb; F[6] = w;
    this._cacMuc(av, d, look, 0);
    if (d < 90 && look.deo) for (const k of look.deo) if ((sp < 2.2 || k !== 'non') && !p.sit && (!look.toDau || k === 'balo')) this._deo(k, av, w > 0.5 ? rb0 : ra0, w > 0.5 ? rb1 : ra1, w > 0.5 ? kb : ka, look);
    return true;
  }

  // Người trên xe máy. M: ma trận của xe, kieu 'lai' | 'sau', mo: mờ LOD chung với xe (0 = rõ hẳn)
  addLai(M, kieu, look, d, mo) {
    const av = NGUOI.byName[look.av]; if (!av) return; const a = NGUOI.anims[kieu], F = this._f; F[0] = F[1] = a.row; F[2] = F[3] = F[4] = F[5] = F[6] = 0;
    this._g.copy(M).multiply(NguoiThat.THU); this._cacMuc(av, d, look, mo);
    if (look.deo) for (const k of look.deo) this._deo(k, av, a.row, a.row, 0, look);
  }

  _cacMuc(av, d, look, mo) {
    const f1 = (d - LOD1[0]) / (LOD1[1] - LOD1[0]), f2 = (d - LOD2[0]) / (LOD2[1] - LOD2[0]);
    if (mo) { this._ghi(av, 1, mo, look); return; }
    if (f1 < 1) this._ghi(av, 0, Math.max(0, f1), look);
    if (f1 > 0 && f2 < 1) this._ghi(av, 1, f1 < 1 ? -f1 : Math.max(0, f2), look);
    if (f2 > 0) this._ghi(av, 2, f2 < 1 ? -f2 : 0, look);
  }

  _ghi(av, lod, fade, look) {
    const l = this._set(av, lod); if (!l) return; const i = l.n++, o = i * 4, F = this._f; this.n[lod]++;
    l.mesh.instanceMatrix.array.set(this._g.elements, i * 16);
    let v = l.iA.array; v[o] = F[0]; v[o + 1] = F[1]; v[o + 2] = F[2]; v[o + 3] = fade;
    v = l.iB.array; v[o] = F[3]; v[o + 1] = F[4]; v[o + 2] = F[5]; v[o + 3] = F[6];
    v = l.iT.array; v[o] = look.tTop; v[o + 1] = look.tBot; v[o + 2] = look.ram ?? 0.3; v[o + 3] = 0;
  }

  _deo(ten, av, r0, r1, k, look) { // this._g: ma trận gốc của người
    if (!this.phu) { this.phu = {}; const mat = this.phuMat = vlDeo();
      const D = doDeo(); for (const t in D) { const mesh = this._mesh(D[t].g, D[t].bong ? (this.phuBong = Object.assign(mat.clone(), { roughness: D[t].bong, envMapIntensity: 1 })) : mat, this.max, true); mesh.name = 'NT_DoDeo_' + t; mesh.setColorAt(0, new THREE.Color(1, 1, 1)); this.phu[t] = { mesh, n: 0, b: D[t].b }; } }
    const o = this.phu[ten]; if (!o || o.n >= this.max) return;
    const P = av.pose, i0 = (r0 * NB + o.b) * 7, i1 = (r1 * NB + o.b) * 7, R = av.rest, br = o.b * 7;
    // độ xoay của xương so với tư thế nghỉ
    const q = this._q.set(P[i0], P[i0 + 1], P[i0 + 2], P[i0 + 3]), q2 = NguoiThat.Q2.set(P[i1], P[i1 + 1], P[i1 + 2], P[i1 + 3]); if (q.dot(q2) < 0) q2.set(-q2.x, -q2.y, -q2.z, -q2.w); q.slerp(q2, k);
    q.multiply(q2.set(-R[br], -R[br + 1], -R[br + 2], R[br + 3]));
    const v = this._v.set(P[i0 + 4] + (P[i1 + 4] - P[i0 + 4]) * k, P[i0 + 5] + (P[i1 + 5] - P[i0 + 5]) * k, P[i0 + 6] + (P[i1 + 6] - P[i0 + 6]) * k);
    const t = NguoiThat.V2, D = av.dau, top = D[3] - R[br + 5], hz = D[5] - 0.108 - R[br + 6], rong = Math.min(0.112, (D[1] - D[0]) / 2) * 1.07 / 0.0972; this._s.set(1, 1, 1);
    if (ten === 'non') t.set(0, top - 0.105, hz); else if (ten === 'mu') { t.set(0, top - 0.098, hz); this._s.set(rong, 1.04, 1.03); } else if (ten === 'bh') { t.set(0, top - 0.108, hz - 0.004); this._s.set(Math.max(1, rong * 0.86), 1.04, 1.04); } else if (ten === 'kt') t.set(0, av.g === 'f' ? 0.026 : 0.034, D[5] - 0.09 - R[br + 6]); else t.set(0, 0.0, av.g === 'f' ? -0.145 : -0.17);
    v.add(t.applyQuaternion(q)); if (ten === 'non') q.multiply(NguoiThat.NGHIENG);
    this._m.compose(v, q, this._s); 
    this._w.multiplyMatrices(this._g, this._m); o.mesh.setMatrixAt(o.n, this._w); o.mesh.setColorAt(o.n, this._c.setHex(ten === 'non' ? 0xffffff : ten === 'kt' ? look.mKt || 0xb9cbd6 : ten === 'bh' ? look.mBh : look.mDeo)); o.n++;
  }

  end(jit) {
    uJit.value = jit;
    for (const s of this.sets) if (s) for (const l of s) if (l) { l.mesh.count = l.n; l.mesh.visible = l.n > 0; if (l.n) l.mesh.boundingSphere.center.set(this.cx, l.mesh.instanceMatrix.array[13], this.cz); if (l.n) l.mesh.instanceMatrix.needsUpdate = l.iA.needsUpdate = l.iB.needsUpdate = l.iT.needsUpdate = true; }
    if (this.phu) for (const k in this.phu) { const o = this.phu[k]; o.mesh.count = o.n; o.mesh.visible = o.n > 0; if (o.n) { o.mesh.boundingSphere.center.set(this.cx, o.mesh.instanceMatrix.array[13], this.cz); o.mesh.instanceMatrix.needsUpdate = true; o.mesh.instanceColor.needsUpdate = true; } }
  }

  dispose() { for (const s of this.sets) if (s) for (const l of s) if (l) this._bo(l); if (this.phu) { for (const k in this.phu) { this.phu[k].mesh.removeFromParent(); this.phu[k].mesh.dispose(); } this.phuMat.dispose(); this.phuBong?.dispose(); } this.sets = []; this.phu = null; }
}
NguoiThat.THU = new THREE.Matrix4().makeScale(CO_LAI, CO_LAI, CO_LAI); NguoiThat.Q2 = new THREE.Quaternion(); NguoiThat.V2 = new THREE.Vector3(); NguoiThat.NGHIENG = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.06);
