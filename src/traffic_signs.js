import * as THREE from 'three';

// Biển báo giao thông theo QCVN 41:2024/BGTVT, vị trí suy từ OSM (tools/city/gen_traffic_signs.py).
// Cả thành phố dùng chung 1 ảnh atlas vẽ bằng canvas; mỗi ô 500 m tốn 2 lệnh vẽ (mặt biển + cột).
// Biển chỉ hướng nền xanh (tools/city/gen_road_signs.py) dùng atlas riêng, thêm 1–3 lệnh vẽ mỗi ô.
const CODES = ['P102', 'I407a', 'W208', 'W209', 'W225', 'I423', 'R303', 'P127_30', 'P127_40', 'P127_50', 'P127_60', 'R420', 'R421', 'P125', 'DP133'];
const S = 256, COLS = 4, ROWS = 8; // hàng 0–3 mặt trước, hàng 4–7 mặt sau (cùng hình bao, màu tôn xám)
const RED = '#c4161c', BLUE = '#0a4ea2', YEL = '#fcc917', INK = '#111214';

const circle = (c, r) => { c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); };
const tri = (c, r, down) => { // tam giác bo góc
  const k = down ? -1 : 1, p = [[0, -r * 0.92], [r * 0.98, r * 0.78], [-r * 0.98, r * 0.78]].map(([x, y]) => [x, y * k]);
  c.beginPath();
  c.moveTo((p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2);
  for (const i of [1, 2, 0]) c.arcTo(p[i][0], p[i][1], p[(i + 1) % 3][0], p[(i + 1) % 3][1], r * 0.13);
  c.closePath();
};
const box = (c, w, h, r) => { c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, r); };
const shape = (c, code, k = 1) => {
  if (code[0] === 'W') { c.save(); c.translate(0, code === 'W208' ? -8 : 8); tri(c, 118 * k, code === 'W208'); c.restore(); }
  else if (code[0] === 'I') box(c, 214 * k, 214 * k, 14);
  else if (code.startsWith('R42')) box(c, 244 * k, 176 * k, 12);
  else circle(c, 118 * k);
};
// người đi bộ: cx, cy = hông, s = chiều cao
function walker(c, cx, cy, s, dir = 1) {
  c.save(); c.translate(cx, cy); c.scale(dir * s, s); c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.arc(0.05, -0.47, 0.085, 0, 7); c.fill();
  c.lineWidth = 0.15; c.beginPath(); c.moveTo(0.03, -0.29); c.lineTo(0, 0); c.stroke();
  c.lineWidth = 0.095; c.beginPath(); c.moveTo(0, 0); c.lineTo(0.13, 0.20); c.lineTo(0.11, 0.45); c.moveTo(0, 0); c.lineTo(-0.07, 0.22); c.lineTo(-0.22, 0.42); c.stroke();
  c.lineWidth = 0.07; c.beginPath(); c.moveTo(0.05, -0.30); c.lineTo(0.20, -0.12); c.lineTo(0.30, -0.16); c.moveTo(0, -0.30); c.lineTo(-0.14, -0.12); c.lineTo(-0.10, 0); c.stroke();
  c.restore();
}
// P.125 cấm vượt (xe đỏ bên trái, xe đen bên phải) và DP.133 hết cấm vượt (xe xám, vạch chéo đen); dùng cả ở đèo
export function paintOvertake(c, code) {
  const end = code === 'DP133';
  const car = (x, f) => { // ô tô nhìn từ sau
    c.fillStyle = f; c.beginPath(); c.moveTo(x - 30, -2); c.lineTo(x - 20, -34); c.lineTo(x + 20, -34); c.lineTo(x + 30, -2); c.fill();
    c.beginPath(); c.roundRect(x - 36, -6, 72, 34, 8); c.fill(); c.fillRect(x - 32, 24, 14, 16); c.fillRect(x + 18, 24, 14, 16);
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(x - 20, -6); c.lineTo(x - 14, -26); c.lineTo(x + 14, -26); c.lineTo(x + 20, -6); c.fill(); c.fillRect(x - 28, 6, 12, 9); c.fillRect(x + 16, 6, 12, 9);
  };
  c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, 118, 0, 7); c.fill();
  c.fillStyle = end ? INK : RED; c.beginPath(); c.arc(0, 0, 115, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, end ? 109 : 90, 0, 7); c.fill();
  car(-40, end ? '#8b9094' : RED); car(40, end ? '#8b9094' : INK);
  if (end) {
    c.save(); c.beginPath(); c.arc(0, 0, 110, 0, 7); c.clip(); c.rotate(Math.PI / 4); c.fillStyle = INK;
    for (let i = -2; i <= 2; i++) c.fillRect(i * 17 - 4, -120, 8, 240);
    c.restore();
  }
}
// R.420 / R.421: bảng nền xanh lam viền trắng, dãy nhà trắng; R.421 thêm vạch chéo đỏ
function paintTown(c, end) {
  c.fillStyle = '#fff'; box(c, 244, 176, 12); c.fill(); c.fillStyle = BLUE; box(c, 230, 162, 8); c.fill();
  c.fillStyle = '#fff';
  for (const [x, w, h] of [[-96, 34, 62], [-58, 28, 92], [-26, 40, 50], [18, 26, 108], [48, 46, 70]]) {
    c.fillRect(x, 56 - h, w, h);
    c.fillStyle = BLUE; for (let y = 56 - h + 10; y < 42; y += 22) for (let i = x + 7; i < x + w - 8; i += 15) c.fillRect(i, y, 8, 11); c.fillStyle = '#fff';
  }
  c.fillRect(-102, 56, 204, 7);
  if (end) { c.save(); c.rotate(-Math.atan2(140, 210)); c.fillStyle = RED; c.fillRect(-126, -11, 252, 22); c.restore(); }
}
function paint(c, code) {
  if (code === 'P125' || code === 'DP133') paintOvertake(c, code);
  else if (code.startsWith('R42')) paintTown(c, code === 'R421');
  else if (code === 'P102') {
    c.fillStyle = '#fff'; shape(c, code); c.fill(); c.fillStyle = RED; circle(c, 112); c.fill();
    c.fillStyle = '#fff'; c.fillRect(-82, -20, 164, 40);
  } else if (code.startsWith('P127')) {
    c.fillStyle = '#fff'; shape(c, code); c.fill(); c.fillStyle = RED; circle(c, 115); c.fill(); c.fillStyle = '#fff'; circle(c, 86); c.fill();
    c.fillStyle = INK; c.font = '700 112px "Roboto Condensed", "Arial Narrow", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(code.slice(5), 0, 7);
  } else if (code === 'R303') {
    c.fillStyle = '#fff'; shape(c, code); c.fill(); c.fillStyle = BLUE; circle(c, 112); c.fill();
    c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = 19;
    for (let i = 0; i < 3; i++) { // ba mũi tên ngược chiều kim đồng hồ
      c.save(); c.rotate((i * 2 * Math.PI) / 3); c.beginPath(); c.arc(0, 0, 60, 0.55, 1.95); c.stroke();
      c.beginPath(); c.arc(0, 0, 60, 0.5, 0.5); c.rotate(0.5); c.moveTo(34, 6); c.lineTo(88, 6); c.lineTo(61, -36); c.fill(); c.restore();
    }
  } else if (code === 'I407a') {
    c.fillStyle = '#fff'; shape(c, code); c.fill(); c.fillStyle = BLUE; box(c, 200, 200, 10); c.fill();
    c.fillStyle = '#fff'; c.fillRect(-17, -30, 34, 112); c.beginPath(); c.moveTo(-52, -22); c.lineTo(0, -88); c.lineTo(52, -22); c.fill();
  } else if (code === 'I423') {
    c.fillStyle = '#fff'; shape(c, code); c.fill(); c.fillStyle = BLUE; box(c, 200, 200, 10); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -88); c.lineTo(92, 78); c.lineTo(-92, 78); c.fill();
    c.fillStyle = c.strokeStyle = INK; walker(c, 0, 22, 100, -1);
    for (let i = -2; i <= 2; i++) c.fillRect(i * 27 - 8, 66, 16, 8);
  } else {
    c.fillStyle = RED; shape(c, code); c.fill(); c.fillStyle = YEL;
    c.save(); c.translate(0, code === 'W208' ? -8 : 16); tri(c, 82, code === 'W208'); c.fill(); c.restore();
    if (code === 'W209') {
      c.fillStyle = INK; c.save(); c.translate(0, 30); box(c, 40, 100, 8); c.fill();
      [[-31, '#e3222a'], [0, '#ffd21f'], [31, '#17a34a']].forEach(([y, f]) => { c.fillStyle = f; c.beginPath(); c.arc(0, y, 13, 0, 7); c.fill(); });
      c.restore();
    } else if (code === 'W225') { c.fillStyle = c.strokeStyle = INK; walker(c, -20, 38, 88); walker(c, 24, 46, 70); }
  }
}

function makeAtlas() {
  const cv = document.createElement('canvas');
  cv.width = COLS * S; cv.height = ROWS * S;
  const c = cv.getContext('2d');
  CODES.forEach((code, i) => {
    const x = (i % COLS) * S + S / 2, y = Math.floor(i / COLS) * S + S / 2;
    // nền tràn cùng màu, alpha 0 ngoài hình: mip không viền đen
    c.save(); c.translate(x, y); paint(c, code); c.restore();
    c.save(); c.translate(x, y + (ROWS / 2) * S); c.scale(-1, 1); c.fillStyle = '#8b9094'; shape(c, code); c.fill();
    c.fillStyle = '#6d7276'; c.fillRect(-60, -40, 120, 9); c.fillRect(-60, 34, 120, 9); // thanh nẹp
    c.restore();
  });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function makeTrafficSignKit(addHeadlightRetro) {
  const map = makeAtlas();
  const plate = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.42, metalness: 0.05 });
  plate.name = 'NT_TrafficSign';
  plate.onBeforeCompile = (sh) => addHeadlightRetro(sh, 'diffuseColor.rgb * 0.55'); // màng phản quang: đèn pha rọi là sáng rực
  plate.customProgramCacheKey = () => 'ntTrafficSign1';
  // cột Ø76 mm sơn khoang đỏ trắng 30 cm
  const pole = new THREE.CylinderGeometry(0.038, 0.038, 3.0, 8, 10, true).translate(0, 1.5, 0).toNonIndexed();
  const p = pole.attributes.position, col = new Float32Array(p.count * 3), w = new THREE.Color(0xe9e9e6), r = new THREE.Color(0xb5161b);
  for (let i = 0; i < p.count; i += 3) {
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
    for (let k = 0; k < 3; k++) (Math.floor(y / 0.3) % 2 ? w : r).toArray(col, (i + k) * 3);
  }
  pole.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return { plate, pole, poleMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }) };
}

export function buildTrafficSigns(kit, parent, list, yGround, layer) {
  if (!list.length) return;
  const poles = new THREE.InstancedMesh(kit.pole, kit.poleMat, list.length), m = new THREE.Matrix4();
  const pos = [], nor = [], uv = [], idx = [];
  list.forEach(([x, z, yaw, code], i) => {
    poles.setMatrixAt(i, m.makeTranslation(x, yGround, z));
    const q = Math.max(0, CODES.indexOf(code)), s = Math.sin(yaw), c = Math.cos(yaw), h = 0.38, y = yGround + 2.62;
    for (const [f, row] of [[1, 0], [-1, ROWS / 2]]) { // mặt trước, mặt sau
      const u0 = (q % COLS) / COLS, v1 = 1 - (Math.floor(q / COLS) + row) / ROWS, b = pos.length / 3, e = 0.05 * (f > 0 ? 1 : 0.85);
      for (const [a, k] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const lx = a * h * f;
        pos.push(x + lx * c + e * s, y + k * h, z - lx * s + e * c);
        nor.push(s * f, 0, c * f);
        uv.push(u0 + ((a + 1) / 2) / COLS, v1 - ((1 - k) / 2) / ROWS);
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const plates = new THREE.Mesh(g, kit.plate);
  plates.name = 'NT_TrafficSigns';
  for (const o of [plates, poles]) { o.castShadow = false; o.receiveShadow = true; o.layers.set(layer); parent.add(o); }
}

// ------------------------------------------------ biển chỉ hướng nền xanh chữ trắng ở nút giao lớn
// [x, z, yaw, rộng (m), [[mũi tên 'S' | 'L' | 'R', tên đường, nơi đến], ...]]
const PXM = 160, ROW = 72, PAD = 10, PAGE = 2048, BOTTOM = 2.3;
const FONT = '"Roboto Condensed", "Arial Narrow", Arial, sans-serif';

function paintBoard(c, x, y, w, h, rows) {
  c.fillStyle = BLUE; c.fillRect(x, y, w, h);
  c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = 4; c.strokeRect(x + 5, y + 5, w - 10, h - 10);
  rows.forEach(([dir, name, dest], i) => {
    const cy = y + PAD + ROW * (i + 0.5);
    c.save(); c.translate(x + 40, cy); c.rotate(dir === 'L' ? -Math.PI / 2 : dir === 'R' ? Math.PI / 2 : 0);
    c.beginPath(); c.moveTo(0, -26); c.lineTo(21, -3); c.lineTo(7, -3); c.lineTo(7, 26); c.lineTo(-7, 26); c.lineTo(-7, -3); c.lineTo(-21, -3); c.fill(); c.restore();
    const tx = x + 74, mw = w - 86;
    c.font = `700 ${dest ? 38 : 46}px ${FONT}`; c.fillText(name, tx, cy - (dest ? 13 : 0), mw);
    if (dest) { c.font = `600 28px ${FONT}`; c.fillText(`đi ${dest}`, tx, cy + 20, mw); }
    if (i) c.fillRect(x + 12, y + PAD + ROW * i - 1, w - 24, 2);
  });
}

export function makeDirSignKit(list, addHeadlightRetro) {
  const cells = new Map(), pages = [];
  let cv, c, x = 0, y = 0, shelf = 0;
  const newPage = () => {
    cv = document.createElement('canvas'); cv.width = cv.height = PAGE; c = cv.getContext('2d');
    c.fillStyle = '#8b9094'; c.fillRect(0, 0, PAGE, 48); // ô xám đầu trang: mặt sau biển
    c.textBaseline = 'middle'; pages.push(cv); x = 0; y = 56; shelf = 0;
  };
  newPage();
  // xếp biển cao trước cho kín trang
  for (const [, , , wm, rows] of [...list].sort((a, b) => b[4].length - a[4].length)) {
    const key = wm + JSON.stringify(rows);
    if (cells.has(key)) continue;
    const w = Math.round(wm * PXM), h = rows.length * ROW + PAD * 2;
    if (x + w > PAGE) { x = 0; y += shelf + 8; shelf = 0; }
    if (y + h > PAGE) newPage();
    c.textBaseline = 'middle';
    paintBoard(c, x, y, w, h, rows);
    cells.set(key, { page: pages.length - 1, x, y, w, h });
    x += w + 8; shelf = Math.max(shelf, h);
  }
  const mats = pages.map((p) => {
    const map = new THREE.CanvasTexture(p); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.45, metalness: 0.05 }); m.name = 'NT_DirSign';
    m.onBeforeCompile = (sh) => addHeadlightRetro(sh, 'diffuseColor.rgb * 0.45');
    m.customProgramCacheKey = () => 'ntDirSign1';
    return m;
  });
  const pole = new THREE.CylinderGeometry(0.05, 0.05, 1, 8, 1, true).translate(0, 0.5, 0);
  return { cells, mats, pole, poleMat: new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.5, metalness: 0.5 }) };
}

export function buildDirSigns(kit, parent, list, yGround, layer) {
  if (!list.length) return;
  const poles = new THREE.InstancedMesh(kit.pole, kit.poleMat, list.length * 2), m = new THREE.Matrix4();
  const pages = kit.mats.map(() => ({ pos: [], nor: [], uv: [], idx: [] }));
  list.forEach(([x, z, yaw, wm, rows], i) => {
    const q = kit.cells.get(wm + JSON.stringify(rows)), g = pages[q.page], s = Math.sin(yaw), co = Math.cos(yaw), hh = q.h / PXM, hw = wm / 2;
    for (const [n, k] of [[0, -0.32], [1, 0.32]]) poles.setMatrixAt(i * 2 + n, m.makeScale(1, BOTTOM + hh - 0.1, 1).setPosition(x + k * wm * co, yGround, z - k * wm * s));
    for (const f of [1, -1]) { // mặt trước (chữ), mặt sau (tôn xám)
      const b = g.pos.length / 3, e = f > 0 ? 0.075 : 0.055;
      for (const [a, k] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
        const lx = a * hw * f;
        g.pos.push(x + lx * co + e * s, yGround + BOTTOM + k * hh, z - lx * s + e * co);
        g.nor.push(s * f, 0, co * f);
        if (f > 0) g.uv.push((q.x + (a + 1) / 2 * q.w) / PAGE, 1 - (q.y + (1 - k) * q.h) / PAGE);
        else g.uv.push(24 / PAGE, 1 - 24 / PAGE);
      }
      g.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  });
  const add = (o) => { o.castShadow = false; o.receiveShadow = true; o.layers.set(layer); parent.add(o); };
  pages.forEach((p, i) => {
    if (!p.idx.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(p.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
    g.setIndex(p.idx);
    const mesh = new THREE.Mesh(g, kit.mats[i]); mesh.name = 'NT_DirSigns'; add(mesh);
  });
  poles.computeBoundingSphere();
  add(poles);
}
