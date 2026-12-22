// Đồ dọc đèo: biển báo (QCVN 41), tấm mũi tên ở cua gắt, gương cầu lồi, đá lăn chân taluy, bảng tên đèo.
import * as THREE from 'three';
import { SHOULDER, DITCH } from './mountain_field.js';
import { paintOvertake } from './traffic_signs.js';

const S = 256, COLS = 4, ROWS = 4, INK = '#111214', RED = '#c4161c', YEL = '#fcc917', FONT = '"Roboto Condensed","Arial Narrow",Arial,sans-serif';
const CODES = ['W201a', 'W201b', 'W202', 'W219', 'W220', 'W228', 'P127', 'CHEV', 'NAME', 'NAME2', 'TOP', 'P125', 'DP133', 'BACK'];
const tri = (c, r) => { const p = [[0, -r * 0.92], [r * 0.98, r * 0.78], [-r * 0.98, r * 0.78]]; c.beginPath(); c.moveTo((p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2); for (const i of [1, 2, 0]) c.arcTo(...p[i], ...p[(i + 1) % 3], r * 0.13); c.closePath(); };

function paint(c, code, L) {
  if (code[0] === 'W') {
    c.save(); c.translate(0, 8); c.fillStyle = RED; tri(c, 118); c.fill(); c.restore(); c.save(); c.translate(0, 16); c.fillStyle = YEL; tri(c, 84); c.fill(); c.restore();
    c.strokeStyle = c.fillStyle = INK; c.lineWidth = 17; c.lineJoin = 'round'; c.lineCap = 'butt';
    if (code.startsWith('W201')) { c.save(); if (code === 'W201a') c.scale(-1, 1); c.beginPath(); c.moveTo(-14, 66); c.lineTo(-14, 26); c.quadraticCurveTo(-14, 0, 12, 0); c.stroke(); c.beginPath(); c.moveTo(8, -20); c.lineTo(38, 0); c.lineTo(8, 20); c.fill(); c.restore(); }
    else if (code === 'W202') { c.beginPath(); c.moveTo(14, 68); c.lineTo(14, 48); c.lineTo(-14, 26); c.lineTo(14, 4); c.lineTo(-2, -14); c.stroke(); c.beginPath(); c.moveTo(-24, -10); c.lineTo(-14, -44); c.lineTo(16, -24); c.fill(); }
    else if (code === 'W219' || code === 'W220') { c.save(); if (code === 'W220') c.scale(-1, 1); c.beginPath(); c.moveTo(-58, 66); c.lineTo(-58, 18); c.lineTo(58, 66); c.fill(); c.restore(); c.font = `700 40px ${FONT}`; c.textAlign = 'center'; c.fillText(L.pct || '9%', code === 'W219' ? 14 : -12, 22); }
    else { c.beginPath(); c.moveTo(-60, 68); c.lineTo(-46, 4); c.lineTo(-18, 22); c.lineTo(8, 68); c.fill(); for (const [x, y, r] of [[0, 4, 9], [18, 28, 11], [36, 56, 12], [-8, -14, 7]]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); } }
  } else if (code === 'P127') { c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, 118, 0, 7); c.fill(); c.fillStyle = RED; c.beginPath(); c.arc(0, 0, 115, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, 86, 0, 7); c.fill(); c.fillStyle = INK; c.font = `700 112px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('40', 0, 7);
  } else if (code === 'P125' || code === 'DP133') { paintOvertake(c, code);
  } else if (code === 'BACK') { c.fillStyle = '#8b9094'; c.fillRect(-128, -128, 256, 256);
  } else if (code === 'CHEV') { c.fillStyle = YEL; c.fillRect(-128, -128, 256, 256); c.fillStyle = INK; c.beginPath(); c.moveTo(-70, -100); c.lineTo(5, -100); c.lineTo(80, 0); c.lineTo(5, 100); c.lineTo(-70, 100); c.lineTo(5, 0); c.fill();
  } else { c.fillStyle = '#0a5a34'; c.fillRect(-128, -128, 256, 256); c.strokeStyle = '#fff'; c.lineWidth = 6; c.strokeRect(-118, -118, 236, 236); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; const T = L[code]; T.forEach(([t, s], i) => { c.save(); c.translate(0, -118 + 236 * (i + 0.5) / T.length); c.scale(0.62, 1); c.font = `700 ${s}px ${FONT}`; c.fillText(t, 0, 0, 350); c.restore(); }); }
}

export function buildMountainProps(M, addHeadlightRetro, text = {}) {
  const f = M.f, R = f.S, group = new THREE.Group(); group.name = 'Do_doc_deo';
  const km = (R.len / 1000).toFixed(1).replace('.', ',');
  const slope = Math.round(Math.max(...Array.from({ length: R.n - 2 }, (_, i) => Math.abs(R.y[i + 2] - R.y[i]))) / (2 * R.ds) * 100), top = Math.round(R.y.reduce((a, b) => Math.max(a, b)) + f.meta.y0);
  const L = text.L ? text.L({ km, slope, top }) : { NAME: [['ĐÈO KHÁNH LÊ', 60], [`dài ${km} km`, 46], ['dốc tới 10 %', 46]], NAME2: [['ĐỈNH ĐÈO', 60], [`cao ${Math.round(R.y[R.n - 1] + f.meta.y0)} m`, 54], ['về Nha Trang', 44]], TOP: [['ĐÀ LẠT', 74], ['đi thẳng', 50]] };
  const cv = document.createElement('canvas'); cv.width = COLS * S; cv.height = ROWS * S; const c = cv.getContext('2d');
  L.pct = `${slope || 9}%`;
  CODES.forEach((k, i) => { c.save(); c.translate((i % COLS) * S + S / 2, Math.floor(i / COLS) * S + S / 2); c.beginPath(); c.rect(-S / 2, -S / 2, S, S); c.clip(); paint(c, k, L); c.restore(); });
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const plate = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.42, side: THREE.DoubleSide }); plate.name = 'Bien_deo';
  if (addHeadlightRetro) { plate.onBeforeCompile = (sh) => addHeadlightRetro(sh, 'diffuseColor.rgb * 0.55'); plate.customProgramCacheKey = () => 'mtBien1'; }

  const pos = [], nor = [], uv = [], idx = [], poles = [], mirrors = [], v = new THREE.Vector3();
  // dir = 1: mặt biển quay về người đang LÊN đèo; -1: về người đang xuống
  const sign = (i, lat, code, dir, w = 0.42, h = w, y = 2.35, turn = 0) => {
    const px = -R.tz[i], pz = R.tx[i], x = R.x[i] + px * lat, z = R.z[i] + pz * lat, g = Math.max(f.height(x, z), R.y[i] - 1.2), a = Math.atan2(-R.tx[i] * dir, -R.tz[i] * dir) + turn, cs = Math.cos(a), sn = Math.sin(a), q = CODES.indexOf(code), flip = turn === 9 ? -1 : 1;
    const u0 = (q % COLS) / COLS, v1 = 1 - Math.floor(q / COLS) / ROWS, b = pos.length / 3;
    for (const [m, k] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x + m * w * cs + 0.05 * sn, R.y[i] + y + k * h, z - m * w * sn + 0.05 * cs); nor.push(sn, 0, cs); uv.push(u0 + ((m * flip + 1) / 2) / COLS, v1 - ((1 - k) / 2) / ROWS); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    const wide = w > 0.8; for (const o of wide ? [-w * 0.7, w * 0.7] : [0]) poles.push([x + o * cs, g - 0.3, z - o * sn, R.y[i] + y + h * 0.8 - g + 0.3]);
  };
  const right = (i) => (R.hill[i] > 0 ? R.w[i] + SHOULDER + DITCH + 0.55 : R.w[i] + SHOULDER + 0.45), left = (i) => -(R.hill[i] < 0 ? R.w[i] + SHOULDER + DITCH + 0.55 : R.w[i] + SHOULDER + 0.45);
  sign(22, right(22), 'NAME', 1, 1.15, 0.8, 2.5); sign(34, right(34), 'P127', 1); sign(48, right(48), 'W202', 1); sign(60, right(60), 'W220', 1);
  const n = R.n; sign(n - 34, left(n - 34), 'NAME2', -1, 1.15, 0.8, 2.5); sign(n - 44, left(n - 44), 'P127', -1); sign(n - 56, left(n - 56), 'W219', -1); sign(n - 28, right(n - 28), 'TOP', 1, 1.0, 0.7, 2.5);
  // cua gắt: biển báo trước ~70 m hai chiều, mũi tên dọc phía ngoài cua, gương ở cua tay áo
  for (let i = 30; i < n - 30; i++) {
    const k = Math.abs(R.k[i]); if (k < 1 / 62) continue;
    let j = i, m = i; while (j < n - 30 && Math.abs(R.k[j]) > 1 / 75) { if (Math.abs(R.k[j]) > Math.abs(R.k[m])) m = j; j++; }
    if (j - i >= 5) {
      const sg = Math.sign(R.k[m]), tight = Math.abs(R.k[m]) > 1 / 42, a = Math.max(6, i - 18), b = Math.min(n - 6, j + 18); // sg > 0: cua phải khi lên
      if (tight) { sign(a, right(a), sg > 0 ? 'W201b' : 'W201a', 1); sign(b, left(b), sg > 0 ? 'W201a' : 'W201b', -1); }
      for (let q = i; q < j; q += tight ? 3 : 5) { const o = -sg, lat = o > 0 ? right(q) : left(q); for (const d of [1, -1]) sign(q, lat + o * 0.1, 'CHEV', d, 0.32 * (d * sg > 0 ? 1 : -1), 0.4, 1.35); }
      if (Math.abs(R.k[m]) > 1 / 30) mirrors.push([m, sg > 0 ? left(m) - 0.5 : right(m) + 0.5]);
    }
    i = j;
  }
  // P.125 / DP.133 đúng hai đầu mỗi đoạn vạch liền, cho cả hai chiều; vướng cọc biển khác thì lùi ra ngoài đoạn
  let noPass = 0;
  const overtake = (i, dir, code, out) => {
    for (let k = 0; k < 16; k++) {
      const q = Math.max(4, Math.min(n - 5, i + out * k)), lat = dir > 0 ? right(q) : left(q), x = R.x[q] - R.tz[q] * lat, z = R.z[q] + R.tx[q] * lat;
      if (poles.some((p) => Math.hypot(p[0] - x, p[2] - z) < 6) && k < 15) continue;
      const b = pos.length / 3; sign(q, lat, code, dir);
      // lưng biển xám (vật liệu hai mặt: không để người chiều ngược lại đọc thấy hình lật)
      const u = (CODES.indexOf('BACK') % COLS + 0.5) / COLS, v = 1 - (Math.floor(CODES.indexOf('BACK') / COLS) + 0.5) / ROWS, m = pos.length / 3;
      for (let j = b; j < b + 4; j++) { pos.push(pos[j * 3] - nor[j * 3] * 0.02, pos[j * 3 + 1], pos[j * 3 + 2] - nor[j * 3 + 2] * 0.02); nor.push(-nor[j * 3], 0, -nor[j * 3 + 2]); uv.push(u, v); }
      idx.push(m, m + 2, m + 1, m, m + 3, m + 2);
      noPass++;
      return;
    }
  };
  for (const [a, b] of R.zones) { overtake(a, 1, 'P125', -1); overtake(b, 1, 'DP133', 1); overtake(b, -1, 'P125', 1); overtake(a, -1, 'DP133', -1); }
  for (let i = 150; i < n - 100; i += 420) { const s = R.hill[i] > 0; sign(i, right(i), 'W228', 1); if (!s) sign(i + 60, left(i + 60), 'W228', -1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const plates = new THREE.Mesh(g, plate); plates.receiveShadow = true; plates.name = 'Bien_deo'; group.add(plates);
  const pg = new THREE.CylinderGeometry(0.038, 0.038, 1, 7, 1, true).translate(0, 0.5, 0), pm = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ color: 0xb9bdc0, roughness: 0.5, metalness: 0.4 }), poles.length + mirrors.length), M4 = new THREE.Matrix4();
  poles.forEach(([x, y, z, h], i) => pm.setMatrixAt(i, M4.makeScale(1, h, 1).setPosition(x, y, z)));
  // gương cầu lồi: vành cam, mặt phản chiếu môi trường
  const dish = new THREE.InstancedMesh(new THREE.SphereGeometry(0.9, 20, 8, 0, Math.PI * 2, 0, 0.42).rotateX(Math.PI / 2).translate(0, 0, -0.82), new THREE.MeshStandardMaterial({ color: 0xdfe6ec, metalness: 1, roughness: 0.06, side: THREE.DoubleSide }), mirrors.length || 1);
  const ring = new THREE.InstancedMesh(new THREE.TorusGeometry(0.385, 0.03, 6, 24), new THREE.MeshStandardMaterial({ color: 0xd9480f, roughness: 0.5 }), mirrors.length || 1), O = new THREE.Object3D();
  dish.count = ring.count = mirrors.length;
  mirrors.forEach(([i, lat], k) => { const x = R.x[i] - R.tz[i] * lat, z = R.z[i] + R.tx[i] * lat; O.position.set(x, R.y[i] + 2.5, z); O.lookAt(v.set(R.x[i], R.y[i] + 1.2, R.z[i])); O.updateMatrix(); dish.setMatrixAt(k, O.matrix); ring.setMatrixAt(k, O.matrix); pm.setMatrixAt(poles.length + k, M4.makeScale(1.3, 2.9, 1.3).setPosition(x, R.y[i] - 0.5, z)); });
  for (const o of [pm, dish, ring]) { o.computeBoundingSphere(); o.castShadow = o === pm; group.add(o); }

  // đá lăn: khối đa diện méo, dùng chung ảnh đá của mặt đất
  const rocks = [], h = (k) => { const s = Math.sin(k * 127.1) * 43758.5453; return s - Math.floor(s); };
  for (let i = 12; i < n - 12; i++) { if (h(i) > 0.30) continue; const sg = R.hill[i] > 0 ? 1 : -1, up = h(i + 0.3) < 0.75, s = 0.14 + 0.55 * h(i + 0.5) ** 3, lat = up ? sg * (R.w[i] + SHOULDER + DITCH + 0.5 + s * 0.6 + h(i + 0.7) * 5) : -sg * (R.w[i] + SHOULDER + 0.9 + s + h(i + 0.7) * 6), x = R.x[i] - R.tz[i] * lat, z = R.z[i] + R.tx[i] * lat; rocks.push([x, f.height(x, z) + s * 0.15, z, s * (up ? 1 : 1.5), i]); }
  const ig = new THREE.IcosahedronGeometry(1, 2), P = ig.attributes.position;
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const a = Math.sin(v.x * 3.1 + 1) * Math.cos(v.y * 2.7) + Math.sin(v.z * 3.7 + v.x * 1.3), k = 0.86 + 0.10 * a; v.multiplyScalar(k); v.set(Math.sign(v.x) * Math.min(Math.abs(v.x), 0.72), v.y * 0.74, Math.sign(v.z) * Math.min(Math.abs(v.z), 0.66)); P.setXYZ(i, v.x, v.y, v.z); }
  ig.computeVertexNormals(); ig.setAttribute('aG', new THREE.BufferAttribute(new Uint8Array(P.count * 4).fill(0), 4, true));
  const rm = new THREE.InstancedMesh(ig, M.rockMat, rocks.length); rm.name = 'Da_lan';
  rocks.forEach(([x, y, z, s, i], k) => { O.position.set(x, y, z); O.rotation.set(h(i + 1.1) * 0.7, h(i + 1.3) * 6.28, h(i + 1.7) * 0.7); O.scale.set(s * (0.8 + 0.6 * h(i + 1.9)), s * (0.7 + 0.5 * h(i + 2.1)), s); O.updateMatrix(); rm.setMatrixAt(k, O.matrix); });
  rm.castShadow = rm.receiveShadow = true; rm.computeBoundingSphere(); group.add(rm);
  M.group.add(group);
  group.traverse((o) => { if (o.isMesh) { o.matrixAutoUpdate = false; o.updateMatrixWorld(true); } });
  return { group, rocks: rocks.length, signs: idx.length / 6, mirrors: mirrors.length, noPass };
}
