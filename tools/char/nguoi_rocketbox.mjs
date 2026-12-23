// Chuyển người Microsoft Rocketbox (MIT) + hoạt ảnh thành gói nhẹ cho game. Chạy: node bake.mjs <thư mục rocketbox> <thư mục ra>
import './shim.mjs'; import fs from 'fs'; import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { MeshoptSimplifier } from 'meshoptimizer';
await MeshoptSimplifier.ready; MeshoptSimplifier.useExperimentalFeatures = true;
console.warn = () => {};
const R = process.argv[2] + '/Assets/', OUT = process.argv[3];
const load = (p) => { const b = fs.readFileSync(p); return new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); };
export const AV = [
  ['Adults/Female_Adult_03', 'f003'], ['Adults/Female_Adult_12', 'f012'], ['Professions/Sports_Female_02', 'f013'], ['Adults/Female_Adult_02', ''],
  ['Adults/Male_Adult_09', ''], ['Adults/Male_Adult_10', ''], ['Professions/Business_Male_06', ''], ['Adults/Male_Adult_11', ''],
  ['Adults/Female_Adult_17', ''], ['Adults/Female_Adult_08', ''], ['Adults/Female_Party_02', ''],
  ['Adults/Male_Adult_01', ''], ['Adults/Male_Adult_16', ''], ['Professions/Sports_Male_04', ''],
  // áo dài: thân + quần ống rộng của một người, đầu tóc của người khác (cùng khung xương), thêm tà và cổ cao
  ['Ao_Dai_1', '', { than: 'Professions/Sports_Female_02', dau: 'Adults/Female_Adult_03' }], ['Ao_Dai_2', '', { than: 'Professions/Sports_Female_02', dau: 'Adults/Female_Adult_12' }],
];
const B = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'L_Clavicle', 'L_UpperArm', 'L_Forearm', 'L_Hand', 'R_Clavicle', 'R_UpperArm', 'R_Forearm', 'R_Hand', 'L_Thigh', 'L_Calf', 'L_Foot', 'L_Toe0', 'R_Thigh', 'R_Calf', 'R_Foot', 'R_Toe0'];
const PAR = [-1, 0, 1, 2, 3, 4, 4, 6, 7, 8, 4, 10, 11, 12, 1, 14, 15, 16, 1, 18, 19, 20];
const id = (n) => B.indexOf(n.replace('Bip01_', ''));
const mapBone = (o) => { while (o && id(o.name) < 0) { if (o.name === 'Bip01') return 0; o = o.parent; } return o ? id(o.name) : 0; };
const byName = (g) => { const m = {}; g.traverse((o) => { if (o.name.startsWith('Bip01') && !m[o.name]) m[o.name] = o; }); return m; };

// ---------- hoạt ảnh
const S = 'Animations/all_animations_max_motextr_static/', X = 'Animations/all_animations_max_motextr_xy/';
const ANIMS = [ // tên, tệp, số khung, giây (0 = cả đoạn, khép vòng sẵn), bắt đầu
  ['walk', X + '$_walk_neutral_01', 32, 0], ['stroll', X + '$_walk_stroll_01', 32, 0], ['run', X + '$_run_neutral_01', 32, 0],
  ['idle', S + '$_idle_neutral_01', 64, 8, 1], ['look', S + '$_idle_look_around_01', 64, 0], ['talk', S + '$_gestic_talk_neutral_01', 80, 9, 3],
  ['talk2', S + '$_gestic_talk_relaxed_01', 80, 9, 3], ['listen', S + '$_gestic_listen_neutral_01', 64, 8, 2], ['sit', S + '$_sit_table_idle_neutral_01', 64, 9, 2],
];
const meta = { bones: B, parents: PAR, anims: [], genders: {}, avatars: [] };
const animBuf = []; const FING = {};
for (const g of ['f', 'm']) {
  const info = { stride: {}, dur: {} }; meta.genders[g] = info;
  for (const [name, file, n, T0, start = 0] of ANIMS) {
    const root = load(R + file.replace('$', g) + '.max.fbx'), clip = root.animations[0], mixer = new THREE.AnimationMixer(root);
    const act = mixer.clipAction(clip); act.setLoop(THREE.LoopOnce); act.clampWhenFinished = true; act.play();
    const bn = byName(root), D = clip.duration, T = T0 || D, bl = T0 ? 1.0 : 0;
    const leg = bn.Bip01_L_Calf.position.length() + bn.Bip01_L_Foot.position.length();
    const at = (t) => { mixer.setTime(Math.min(D - 1e-4, t)); root.updateMatrixWorld(true);
      const q = B.map((b, i) => i ? bn['Bip01_' + b].quaternion.clone() : bn.Bip01_Pelvis.getWorldQuaternion(new THREE.Quaternion()));
      // xương cha trong FBX có thể khác cha trong danh sách của ta -> tính lại tương đối theo ma trận thế giới
      const wq = B.map((b) => bn['Bip01_' + b].getWorldQuaternion(new THREE.Quaternion()));
      for (let i = 1; i < B.length; i++) q[i] = wq[PAR[i]].clone().invert().multiply(wq[i]);
      return { q, p: bn.Bip01_Pelvis.getWorldPosition(new THREE.Vector3()).divideScalar(leg), lf: bn.Bip01_L_Foot.getWorldPosition(new THREE.Vector3()).divideScalar(leg) }; };
    if (name === 'idle') { at(start); FING[g] = {}; for (const k in bn) if (/Finger/.test(k)) FING[g][k] = bn[k].quaternion.clone(); }
    const p0 = at(0).p, p1 = at(D).p; const drift = T0 ? new THREE.Vector3() : p1.clone().sub(p0).setY(0);
    info.stride[name] = +drift.length().toFixed(4); info.dur[name] = +T.toFixed(3);
    let fr = [];
    for (let i = 0; i < n; i++) {
      const u = i / n; let s = at(start + u * T);
      s.p.addScaledVector(drift, -u); s.lf.addScaledVector(drift, -u);
      if (bl && u * T > T - bl) { const k = (u * T - (T - bl)) / bl, w = k * k * (3 - 2 * k), z = at(Math.max(0, start - (T - u * T)));
        s.q.forEach((q, j) => { if (q.dot(z.q[j]) < 0) z.q[j].set(-z.q[j].x, -z.q[j].y, -z.q[j].z, -z.q[j].w); q.slerp(z.q[j], w); }); s.p.lerp(z.p, w); }
      fr.push(s);
    }
    // đưa về giữa
    const c = new THREE.Vector3(); fr.forEach((s) => c.add(s.p)); c.divideScalar(n); fr.forEach((s) => { s.p.x -= c.x; if (name !== 'sit') s.p.z -= c.z; else s.p.z -= c.z; s.lf.sub(c); });
    if (/walk|stroll|run/.test(name)) { // pha 0 = chân trái chạm đất phía trước
      let k = 0; fr.forEach((s, i) => { if (s.lf.z > fr[k].lf.z) k = i; }); fr = [...fr.slice(k), ...fr.slice(0, k)]; }
    const o = new Int16Array(n * (B.length * 4 + 4)); let w = 0;
    fr.forEach((s, i) => { s.q.forEach((q, j) => { if (i && q.dot(fr[i - 1].q[j]) < 0) q.set(-q.x, -q.y, -q.z, -q.w); o[w++] = q.x * 32767; o[w++] = q.y * 32767; o[w++] = q.z * 32767; o[w++] = q.w * 32767; });
      o[w++] = s.p.x * 8192; o[w++] = s.p.y * 8192; o[w++] = s.p.z * 8192; o[w++] = 0; });
    animBuf.push(Buffer.from(o.buffer));
    if (g === 'f') meta.anims.push({ name, n });
    console.log(g, name, 'dur', D.toFixed(2), 'stride/leg', info.stride[name], 'pelvis y', fr[0].p.y.toFixed(3), 'lech vong', fr[0].q.reduce((a, q, j) => Math.max(a, q.angleTo(fr[n - 1].q[j])), 0).toFixed(3));
  }
}
// ---------- người
const bufs = [Buffer.concat(animBuf)]; let off = bufs[0].length; meta.animBytes = off;
const push = (ta) => { const b = Buffer.from(ta.buffer, ta.byteOffset, ta.byteLength), pad = Buffer.alloc((4 - b.length % 4) % 4); bufs.push(b, pad); const o = off; off += b.length + pad.length; return o; };
// Tà áo dài trước/sau (từ eo tới mắt cá), hai bên xẻ; cổ cao ôm cổ
function themTa(pos, nor, uv, bi, bw, kind, idx, key, nThan, rest) {
  const lat = (y, dy = 1.6) => { let a = 0, z0 = 1e9, z1 = -1e9; for (let i = 0; i < nThan; i++) { if (Math.abs(pos[i * 3 + 1] - y) > dy || ![0, 1, 2, 14, 18].includes(bi[i * 4])) continue; a = Math.max(a, Math.abs(pos[i * 3])); z0 = Math.min(z0, pos[i * 3 + 2]); z1 = Math.max(z1, pos[i * 3 + 2]); } return [a, z0, z1]; };
  const dinh = (p, n, w) => { const j = key.size; key.set('ta' + j, j); pos.push(...p); const L = Math.hypot(...n) || 1; nor.push(...n.map((q) => q / L)); uv.push(-1, -1); w = w.filter((q) => q[1] > 0.004).sort((a, b) => b[1] - a[1]).slice(0, 4); while (w.length < 4) w.push([0, 0]); const s = w.reduce((a, q) => a + q[1], 0); const k = w.map((q) => Math.round(q[1] / s * 255)); k[0] += 255 - k.reduce((a, q) => a + q, 0); bi.push(...w.map((q) => q[0])); bw.push(...k); kind.push(4); return j; };
  const ss = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const nho = {}, lat0 = (y) => (nho[Math.round(y)] ||= lat(Math.round(y))); for (let y = 88; y < 104; y++) lat0(y);
  const Y0 = 102, Y1 = 17, NY = 22, NX = 12, hong = lat(92, 3);
  for (const s of [1, -1]) {
    const hang = []; for (let r = 0; r <= NY; r++) { const t = r / NY, y = Y0 + (Y1 - Y0) * t, c = y > 90 ? lat(y) : hong, duoi = ss(90, 20, y), row = []; const A = c[0] * 1.01 + 0.3 * ss(102, 94, y) + 1.4 * duoi, giua = (c[1] + c[2]) / 2, sau = (c[2] - c[1]) / 2 + 0.25 + 0.95 * ss(102, 92, y) + 2.4 * duoi;
      for (let k = 0; k <= NX; k++) { const u = (k / NX * 2 - 1) * (y > 101 ? 1 : 0.985), g = u * Math.PI * 0.47, song = duoi * 0.9 * Math.sin(u * 7.5 + s + t * 1.5);
        const x = Math.sin(g) / Math.sin(Math.PI * 0.47) * A, z = giua + s * (Math.cos(g) * sau * (1 - 0.35 * duoi) + 0.35 * duoi * sau + song + 3.6 * duoi);
        const trai = ss(-5.5, 5.5, x), dui = y > 97 ? 0 : (0.98 - 0.1 * ss(45, 18, y)) * ss(98, 86, y), cang = (s > 0 ? 0.2 : 0.75) * ss(52, 26, y);
        row.push(dinh([x, y, z], [Math.sin(g) * 0.8, 0.05, s * Math.max(0.25, Math.cos(g)) - duoi * 0.25 * Math.cos(u * 7.5 + s + t * 1.5) * 0], [[y > 100 ? 1 : 0, 1 - dui], [14, dui * trai * (1 - cang)], [18, dui * (1 - trai) * (1 - cang)], ...(cang > 0.01 ? [[trai > 0.5 ? 15 : 19, dui * cang * Math.abs(trai - 0.5) * 2], [trai > 0.5 ? 19 : 15, 0]] : [])])); }
      hang.push(row); }
    for (let r = 0; r < NY; r++) for (let k = 0; k < NX; k++) { const a = hang[r][k], b = hang[r][k + 1], c = hang[r + 1][k], d = hang[r + 1][k + 1]; if (s > 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); }
  }
  // quần nằm gọn trong tà: ép túi hộp, mông quần vào trong mặt tà
  for (let i = 0; i < nThan; i++) { const y = pos[i * 3 + 1]; if (y > 101 || y < 24 || ![0, 1, 14, 15, 18, 19].includes(bi[i * 4])) continue; const c = y > 90 ? lat0(y) : hong, duoi = ss(90, 20, y), A = c[0] * 1.01 + 1.4 * duoi, giua = (c[1] + c[2]) / 2, sau = (c[2] - c[1]) / 2 + 0.25 + 0.95 * ss(102, 92, y) + 2.4 * duoi;
    const x = Math.max(-0.97, Math.min(0.97, pos[i * 3] / A * Math.sin(Math.PI * 0.47))), lim = Math.sqrt(1 - x * x) * sau * (1 - 0.35 * duoi) + 0.35 * duoi * sau + 1.2 * duoi - 1.8, z = pos[i * 3 + 2] - giua; if (Math.abs(z) > lim) pos[i * 3 + 2] = giua + Math.sign(z) * (lim + 0.12 * (Math.abs(z) - lim));
    if (y < 96) { const sg = pos[i * 3] > 0 ? 1 : -1, u = (92 - y) / 80, ax = sg * (8.8 + 2.8 * u), az = -5 * u, k = 1 - 0.17 * ss(24, 40, y); pos[i * 3] = ax + (pos[i * 3] - ax) * (0.5 + 0.5 * k); pos[i * 3 + 2] = az + (pos[i * 3 + 2] - az) * k; } }
  // bỏ mặt trước/sau của ống quần đã bị tà che (không đâm xuyên tà khi bước; nhìn từ bên vẫn thấy ống quần)
  { let w = 0; for (let i = 0; i < idx.length; i += 3) { const t = [idx[i], idx[i + 1], idx[i + 2]]; let bo = t.every((q) => q < nThan && [0, 1, 14, 15, 18, 19].includes(bi[q * 4])); if (bo) { const y = t.reduce((a, q) => a + pos[q * 3 + 1] / 3, 0), z = t.reduce((a, q) => a + nor[q * 3 + 2] / 3, 0); bo = y < 100 && ((z > 0.8 && y > 36) || (z < -0.72 && y > 25)); } if (!bo) { idx[w++] = t[0]; idx[w++] = t[1]; idx[w++] = t[2]; } } idx.length = w; }
  // cổ cao 3 cm + vai nối xuống thân
  const N0 = rest[4].p, N1 = rest[5].p, vong = [[-4.5, 9.8, 8.6, 0], [-1.6, 7.9, 7.6, 0.3], [0.2, 6.6, 6.7, 0.7], [3.6, 5.9, 6.2, 1], [3.75, 5.6, 5.9, 1]], K = 22, H = [];
  for (const [dy, rx, rz, w] of vong) { const y = N0.y - 0.6 + dy, u = (y - N0.y) / (N1.y - N0.y), zc = N0.z + (N1.z - N0.z) * u + 1.0, row = []; for (let k = 0; k < K; k++) { const g = k / K * Math.PI * 2; row.push(dinh([Math.sin(g) * rx, y - 0.9 * Math.max(0, Math.cos(g)) * w, zc + Math.cos(g) * rz], [Math.sin(g), w < 0.2 ? 0.7 : 0.05, Math.cos(g)], [[3, 1 - w * 0.75], [4, w * 0.75]])); } H.push(row); }
  for (let r = 0; r < H.length - 1; r++) for (let k = 0; k < K; k++) { const j = (k + 1) % K, a = H[r][k], b = H[r][j], c = H[r + 1][k], d = H[r + 1][j]; idx.push(a, b, c, b, d, c); }
}
const REG = { body: [0, 0, 1024, 640], head: [0, 640, 640, 384], opacity: [640, 640, 384, 384] };
for (const [path, , ghep] of AV) {
  const name = path.split('/').pop(), g = /Female|Ao_Dai/.test(name) ? 'f' : 'm';
  const key = new Map(), pos = [], nor = [], uv = [], bi = [], bw = [], kind = [], idx = [], ruv = []; let uvBad = 0, tex, rest, G0;
  const nap = (duong, loc) => { // loc(tên ảnh, tam giác) -> 0 bỏ, 1 giữ, 2 giữ và biến thành vải trơn
  const nm = duong.split('/').pop(), root = load(`${R}Avatars/${duong}/Export/${nm}.fbx`); root.updateMatrixWorld(true);
  let mesh; root.traverse((o) => { if (o.isSkinnedMesh && (!mesh || o.geometry.attributes.position.count > mesh.geometry.attributes.position.count)) mesh = o; });
  const bn = byName(root), G = mesh.geometry, P = G.attributes.position, N = G.attributes.normal, U = G.attributes.uv, SI = G.attributes.skinIndex, SW = G.attributes.skinWeight; G0 = G;
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  rest ||= B.map((b) => ({ q: bn['Bip01_' + b].getWorldQuaternion(new THREE.Quaternion()), p: bn['Bip01_' + b].getWorldPosition(new THREE.Vector3()) }));
  for (const k in FING[g]) if (bn[k]) bn[k].quaternion.copy(FING[g][k]); // tư thế nghỉ: ngón tay hơi co theo hoạt ảnh đứng
  root.updateMatrixWorld(true); mesh.skeleton.update();
  const remap = mesh.skeleton.bones.map(mapBone);
  tex = mats.map((m) => (/head/i.test(m.name) ? 'head' : /opac|hair|trans/i.test(m.name) ? 'opacity' : 'body'));
  const matOf = new Uint8Array(P.count); (G.groups.length ? G.groups : [{ start: 0, count: P.count, materialIndex: 0 }]).forEach((q) => matOf.fill(q.materialIndex, q.start, q.start + q.count));
  const v = new THREE.Vector3(), nn = new THREE.Vector3(), m4 = new THREE.Matrix4();
  let giu = 1;
  for (let i = 0; i < P.count; i++) {
    if (loc && i % 3 === 0) { let y = 0, x = 0; for (let k = 0; k < 3; k++) { v.fromBufferAttribute(P, i + k); mesh.applyBoneTransform(i + k, v); v.applyMatrix4(mesh.matrixWorld); y += v.y / 3; x += Math.abs(v.x) / 3; } giu = loc(tex[matOf[i]], y, x); }
    if (!giu) continue;
    v.fromBufferAttribute(P, i); mesh.applyBoneTransform(i, v); v.applyMatrix4(mesh.matrixWorld);
    // pháp tuyến theo xương nặng nhất
    let bb = 0; for (let k = 1; k < 4; k++) if (SW.getComponent(i, k) > SW.getComponent(i, bb)) bb = k;
    const bIdx = SI.getComponent(i, bb); m4.multiplyMatrices(mesh.skeleton.bones[bIdx].matrixWorld, mesh.skeleton.boneInverses[bIdx]).multiply(mesh.bindMatrix);
    nn.fromBufferAttribute(N, i).transformDirection(m4);
    const acc = {}; for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (w > 0) { const b = remap[SI.getComponent(i, k)]; acc[b] = (acc[b] || 0) + w; } }
    let e = Object.entries(acc).sort((a, b) => b[1] - a[1]).slice(0, 4); const sum = e.reduce((a, x) => a + x[1], 0) || 1; e = e.map((x) => [+x[0], Math.round(x[1] / sum * 255)]); while (e.length < 4) e.push([0, 0]);
    e[0][1] += 255 - e.reduce((a, x) => a + x[1], 0);
    const t = tex[matOf[i]], r = REG[t]; let uu = U.getX(i), vv = U.getY(i); if (uu < -0.01 || uu > 1.01 || vv < -0.01 || vv > 1.01) uvBad++;
    uu -= Math.floor(uu - 1e-6 < 0 ? 0 : uu - 1e-6); vv -= Math.floor(vv - 1e-6 < 0 ? 0 : vv - 1e-6);
    let x = (r[0] + 2 + uu * (r[2] - 4)) / 1024, y = (r[1] + 2 + (1 - vv) * (r[3] - 4)) / 1024; if (giu === 2) x = y = -1; // điền sau
    const kk = [v.x.toFixed(2), v.y.toFixed(2), v.z.toFixed(2), nn.x.toFixed(1), nn.y.toFixed(1), nn.z.toFixed(1), x.toFixed(4), y.toFixed(4)].join();
    let j = key.get(kk);
    if (j === undefined) { j = key.size; key.set(kk, j); pos.push(v.x, v.y, v.z); nor.push(nn.x, nn.y, nn.z); uv.push(x, y); bi.push(...e.map((q) => q[0])); bw.push(...e.map((q) => q[1])); kind.push(giu === 2 ? 4 : t === 'opacity' ? 3 : t === 'head' ? 0 : 1); ruv.push(uu, vv); }
    idx.push(j);
  }
  };
  if (!ghep) nap(path);
  else {
    nap(ghep.than, (t, y) => (t === 'body' ? 1 : t === 'head' && y > 100 && y < 145.5 ? 2 : 0)); const nThan = pos.length / 3;
    nap(ghep.dau, (t, y, x) => (t === 'body' ? 0 : t === 'opacity' || y > 150 || (y > 144 && x < 6.5) ? 1 : 0));
    themTa(pos, nor, uv, bi, bw, kind, idx, key, nThan, rest);
  }
  const G = G0;
  const nv = key.size;
  // đảo UV (nối theo vị trí + uv) -> áo / quần / giày / tay
  const par = Int32Array.from({ length: nv }, (_, i) => i), find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  const pu = new Map(); for (let i = 0; i < nv; i++) { const k = [pos[i * 3].toFixed(2), pos[i * 3 + 1].toFixed(2), pos[i * 3 + 2].toFixed(2), uv[i * 2].toFixed(4), uv[i * 2 + 1].toFixed(4)].join(); if (pu.has(k)) par[find(i)] = find(pu.get(k)); else pu.set(k, i); }
  for (let i = 0; i < idx.length; i += 3) { par[find(idx[i])] = find(idx[i + 1]); par[find(idx[i + 2])] = find(idx[i + 1]); }
  const isl = {}; for (let i = 0; i < nv; i++) if (kind[i] === 1) { const r = find(i), o = isl[r] ||= { n: 0, y: 0, y0: 1e9, y1: -1e9, z: {} }; o.n++; const y = pos[i * 3 + 1]; o.y += y; o.y0 = Math.min(o.y0, y); o.y1 = Math.max(o.y1, y); o.z[bi[i * 4]] = (o.z[bi[i * 4]] || 0) + 1; }
  for (const r in isl) { const o = isl[r], sh = (l) => l.reduce((a, b) => a + (o.z[b] || 0), 0) / o.n; const foot = sh([16, 17, 20, 21]), leg = sh([14, 15, 18, 19]), hand = sh([9, 13]);
    o.k = foot > 0.5 ? 0 : hand > 0.6 ? 0 : (leg > 0.42 || o.y / o.n < pos.reduce((a, v2, q) => q % 3 === 1 ? Math.max(a, v2) : a, 0) * 0.5) ? 2 : 1; }
  for (let i = 0; i < nv; i++) if (kind[i] === 1) kind[i] = isl[find(i)].k;
  let tamGiac = null;
  if (ghep) { // vải trơn: lấy 1 điểm giữa lưng làm chỗ lấy màu cho tà, cổ, mảng ngực
    let k = -1, d = 1e9; for (let i = 0; i < nv; i++) if (kind[i] === 1 && uv[i * 2] > 0) { const q = Math.abs(pos[i * 3]) + Math.abs(pos[i * 3 + 1] - 118) + (pos[i * 3 + 2] > 0 ? 50 : 0); if (q < d) { d = q; k = i; } }
    for (let i = 0; i < nv; i++) if (kind[i] === 4) { uv[i * 2] = uv[k * 2]; uv[i * 2 + 1] = uv[k * 2 + 1]; kind[i] = 1; }
    tamGiac = [[], []]; for (let i = 0; i < idx.length; i += 3) { const q = kind[idx[i]]; if (q === 1 || q === 2) tamGiac[q - 1].push([0, 1, 2].flatMap((c) => [+uv[idx[i + c] * 2].toFixed(4), +uv[idx[i + c] * 2 + 1].toFixed(4)])); }
  }
  // mẫu màu da: đỉnh tay
  const hand = []; for (let i = 0; i < nv; i++) if ((bi[i * 4] === 9 || bi[i * 4] === 13) && uv[i * 2 + 1] < 0.625 && bw[i * 4] > 240) hand.push(+uv[i * 2].toFixed(4), +uv[i * 2 + 1].toFixed(4));
  let H = 0; for (let i = 1; i < pos.length; i += 3) H = Math.max(H, pos[i]);
  const pf = Float32Array.from(pos, (q) => q / 100), at = new Float32Array(nv * 5); for (let i = 0; i < nv; i++) { at.set(nor.slice(i * 3, i * 3 + 3), i * 5); at[i * 5 + 3] = uv[i * 2]; at[i * 5 + 4] = uv[i * 2 + 1]; }
  const I = Uint32Array.from(idx), lods = [];
  for (const target of [6400, 2200, 1000]) { const lw = target < 1500 ? [0.03, 0.03, 0.03, 0.25, 0.25] : [0.2, 0.2, 0.2, 1, 1];
    let [li, err] = MeshoptSimplifier.simplifyWithAttributes(I, pf, 3, at, 5, lw, null, Math.min(I.length, target * 3), 0.2);
    if (li.length > target * 3 * 1.25) { const s = MeshoptSimplifier.simplifySloppy ? li : li; li = s; }
    const map = new Map(), out = []; for (const q of li) { if (!map.has(q)) map.set(q, map.size); out.push(map.get(q)); }
    const n = map.size, p16 = new Int16Array(n * 4), n8 = new Int8Array(n * 4), t16 = new Uint16Array(n * 2), b8 = new Uint8Array(n * 4), w8 = new Uint8Array(n * 4);
    for (const [q, j] of map) { for (let k = 0; k < 3; k++) { p16[j * 4 + k] = Math.round(pf[q * 3 + k] * 16000); n8[j * 4 + k] = Math.round(nor[q * 3 + k] * 127); } p16[j * 4 + 3] = kind[q]; t16[j * 2] = uv[q * 2] * 65535; t16[j * 2 + 1] = uv[q * 2 + 1] * 65535; for (let k = 0; k < 4; k++) { b8[j * 4 + k] = bi[q * 4 + k]; w8[j * 4 + k] = bw[q * 4 + k]; } }
    lods.push({ nv: n, ni: out.length, p: push(p16), n: push(n8), t: push(t16), b: push(b8), w: push(w8), i: push(Uint16Array.from(out)) });
  }
  const hb = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]; for (let i = 0; i < nv; i++) if (bi[i * 4] === 5 && pf[i * 3 + 1] > rest[5].p.y / 100 + 0.1 && pf[i * 3 + 2] > rest[5].p.z / 100 - 0.16) for (let k = 0; k < 3; k++) { hb[k * 2] = Math.min(hb[k * 2], pf[i * 3 + k]); hb[k * 2 + 1] = Math.max(hb[k * 2 + 1], pf[i * 3 + k]); }
  const leg = rest[15].p.distanceTo(rest[14].p) + rest[16].p.distanceTo(rest[15].p);
  meta.avatars.push({ name, g, h: +(H / 100).toFixed(3), dau: hb.map((q) => +q.toFixed(3)), leg: +(leg / 100).toFixed(4), rest: rest.flatMap((r) => [...r.q.toArray(), ...r.p.toArray().map((q) => q / 100)]).map((q) => +q.toFixed(5)), lods });
  fs.writeFileSync(`${OUT}/${name}.json`, JSON.stringify({ path: ghep ? ghep.than : path, dau: ghep?.dau, tamGiac, hand, ao: [1, 2].map((k) => { const o = []; for (let i = 0; i < nv; i++) if (kind[i] === k) o.push(+uv[i * 2].toFixed(4), +uv[i * 2 + 1].toFixed(4)); return o; }) }));
  console.log(name, 'cao', (H / 100).toFixed(2), 'tam giac', idx.length / 3, '->', lods.map((l) => l.ni / 3 + '/' + l.nv).join(' '), 'uvBad', uvBad, tex.join(), Object.values(isl).map((o) => o.k + ':' + o.n).join(' ').slice(0, 120));
}
fs.writeFileSync(OUT + '/nguoi.bin', Buffer.concat(bufs)); fs.writeFileSync(OUT + '/nguoi.json', JSON.stringify(meta));
console.log('bin', off);
