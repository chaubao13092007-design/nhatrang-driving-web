import * as THREE from 'three';

// Biển báo giao thông theo QCVN 41:2024/BGTVT, vị trí suy từ OSM (tools/city/gen_traffic_signs.py).
// Cả thành phố dùng chung 1 ảnh atlas vẽ bằng canvas; mỗi ô 500 m tốn 2 lệnh vẽ (mặt biển + cột).
const CODES = ['P102', 'I407a', 'W208', 'W209', 'W225', 'I423', 'R303', 'P127_30', 'P127_40', 'P127_50', 'P127_60'];
const S = 256, COLS = 4, ROWS = 6; // hàng 0–2 mặt trước, hàng 3–5 mặt sau (cùng hình bao, màu tôn xám)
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
function paint(c, code) {
  if (code === 'P102') {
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
    c.save(); c.translate(x, y + 3 * S); c.scale(-1, 1); c.fillStyle = '#8b9094'; shape(c, code); c.fill();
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
    for (const [f, row] of [[1, 0], [-1, 3]]) { // mặt trước, mặt sau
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
