import * as THREE from 'three';

// Dấu vết thời gian trên mặt nhựa: vá ổ gà, rãnh đào vá lại, vết nứt trám nhựa, nứt chân chim, dầu loang, vệt phanh.
// Rải dọc tim đường OSM (road_names), xoay đúng hướng đường; mỗi ô 500 m một lệnh vẽ, chỉ hiện quanh xe.
const CW = 256, CH = 512, COLS = 4, ROWS = 2; // mỗi ô ảnh phủ rộng × dài theo SIZE
//            vá dài     vá vuông     trám nhựa   nứt nhánh    chân chim    dầu loang   vệt phanh    rãnh ngang
const SIZE = [[1.3, 5.0], [2.0, 2.4], [0.9, 7.0], [1.6, 4.5], [1.8, 3.2], [1.1, 1.8], [1.9, 11.0], [0.7, 6.2]];
const WEIGHT = [14, 14, 20, 16, 10, 16, 4, 6];

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function makeAtlas() {
  const cv = document.createElement('canvas');
  cv.width = CW * COLS; cv.height = CH * ROWS;
  const c = cv.getContext('2d'), r = rng(7);
  const cell = (i, f) => { c.save(); c.translate((i % COLS) * CW, Math.floor(i / COLS) * CH); c.beginPath(); c.rect(2, 2, CW - 4, CH - 4); c.clip(); f(); c.restore(); };
  const wob = (x, y0, y1, amp, step = 14) => { const p = []; let dx = 0; for (let y = y0; y <= y1; y += step) { dx += (r() - 0.5) * amp; dx *= 0.93; p.push([x + dx, y]); } return p; };
  const line = (p, w, s) => { c.strokeStyle = s; c.lineWidth = w; c.lineJoin = c.lineCap = 'round'; c.beginPath(); p.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); };
  const patch = (x, y, w, h, a) => {
    const p = [], e = (t) => (r() - 0.5) * t;
    for (let k = 0; k <= 12; k++) p.push([x + (w * k) / 12, y + e(5)]);
    for (let k = 1; k <= 20; k++) p.push([x + w + e(5), y + (h * k) / 20]);
    for (let k = 1; k <= 12; k++) p.push([x + w - (w * k) / 12, y + h + e(5)]);
    for (let k = 1; k < 20; k++) p.push([x + e(5), y + h - (h * k) / 20]);
    c.beginPath(); p.forEach(([a1, b], k) => (k ? c.lineTo(a1, b) : c.moveTo(a1, b))); c.closePath();
    c.fillStyle = `rgba(30,31,34,${a})`; c.fill();
    c.save(); c.clip();
    for (let k = 0; k < 2600; k++) { const g = 20 + r() * 75; c.fillStyle = `rgba(${g},${g},${g + 2},0.5)`; c.fillRect(x + r() * w, y + r() * h, 1.5 + r() * 2, 1.5 + r() * 2); }
    c.restore();
    c.strokeStyle = 'rgba(12,12,14,0.75)'; c.lineWidth = 6; c.stroke(); // mép trám nhựa
  };
  const crack = (x, y, ang, len, w) => {
    const p = [[x, y]];
    for (let d = 0; d < len; d += 9) { ang += (r() - 0.5) * 0.7; x += Math.cos(ang) * 9; y += Math.sin(ang) * 9; p.push([x, y]); if (w > 1.2 && r() < 0.10) crack(x, y, ang + (r() < 0.5 ? 1 : -1) * (0.6 + r() * 0.7), len * 0.3, w * 0.6); }
    line(p, w, 'rgba(14,14,16,0.85)');
  };
  cell(0, () => patch(30, 26, CW - 60, CH - 52, 0.72));
  cell(1, () => patch(26, 40, CW - 52, CH - 80, 0.80));
  cell(2, () => { const p = wob(128, 16, CH - 16, 26); line(p, 17, 'rgba(16,16,18,0.88)'); line(p.map(([x, y]) => [x - 3, y]), 5, 'rgba(48,49,54,0.55)'); if (r() < 1) line(wob(128, 250, CH - 60, 60).map(([x, y], k) => [x + k * 3, y]), 13, 'rgba(16,16,18,0.85)'); });
  cell(3, () => { crack(118, 14, Math.PI / 2, 470, 3.4); });
  cell(4, () => { // nứt chân chim: lưới ô méo
    const g = [];
    for (let j = 0; j <= 15; j++) { g.push([]); for (let i = 0; i <= 8; i++) g[j].push([i * 31 + 4 + (r() - 0.5) * 22, j * 33 + 8 + (r() - 0.5) * 22]); }
    for (let j = 0; j < 15; j++) for (let i = 0; i < 8; i++) {
      const f = 1 - Math.hypot((i - 3.5) / 4.6, (j - 7) / 8.5); if (f < 0.05 || r() < 0.12) continue;
      const s = `rgba(14,14,16,${Math.min(0.85, f * 2)})`;
      line([g[j][i], g[j][i + 1]], 1 + r() * 2.2, s); line([g[j][i], g[j + 1][i]], 1 + r() * 2.2, s);
    }
  });
  cell(5, () => { for (let k = 0; k < 26; k++) { const x = 128 + (r() - 0.5) * 110, y = 256 + (r() - 0.5) * 260, s = 14 + r() * 62, g = c.createRadialGradient(x, y, 0, x, y, s); g.addColorStop(0, `rgba(10,10,12,${0.16 + r() * 0.26})`); g.addColorStop(1, 'rgba(10,10,12,0)'); c.fillStyle = g; c.fillRect(x - s, y - s, 2 * s, 2 * s); } });
  cell(6, () => { for (const x of [28, CW - 28]) for (let k = -10; k <= 10; k += 2) { const a = 0.34 + r() * 0.22, g = c.createLinearGradient(0, 0, 0, CH); g.addColorStop(0, 'rgba(10,10,11,0)'); g.addColorStop(0.35, `rgba(10,10,11,${a})`); g.addColorStop(0.94, `rgba(10,10,11,${a})`); g.addColorStop(1, 'rgba(10,10,11,0)'); c.fillStyle = g; c.fillRect(x + k, 4, 2, CH - 8); } });
  cell(7, () => patch(24, 12, CW - 48, CH - 24, 0.76));
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function makeRoadDecals({ roadNames, bridges, tileOf, roadUniforms, addHeadlightRetro, layer }) {
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ map: makeAtlas(), transparent: true, depthWrite: false, roughness: 0.82, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  mat.name = 'NT_RoadDecal';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uRain = roadUniforms.uRain;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aDecal;\nvarying float vDk;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n vMapUv = vec2((mod(aDecal.x, ${COLS}.0) + uv.x) / ${COLS}.0, 1.0 - (floor(aDecal.x / ${COLS}.0) + 1.0 - uv.y) / ${ROWS}.0);\n vDk = aDecal.y;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDk;\nuniform float uRain;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.a *= vDk * (1.0 - 0.6 * uRain) * (1.0 - smoothstep(70.0, 160.0, length(vViewPosition)));');
    addHeadlightRetro(sh, '0.014');
  };
  mat.customProgramCacheKey = () => 'ntRoadDecal1';

  const near = (a, b, x, z, e, r) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(-e, Math.min(1 + e, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) < r;
  };
  // cầu cong / nút giao nhiều nhánh có `lines` (tim từng nhánh); cầu thẳng dùng trục a–b
  const onBridge = (x, z) => (bridges || []).some(({ a, b, lines }) => lines
    ? lines.some((l) => l.some((p, i) => i && near(l[i - 1], p, x, z, 0, 14)))
    : near(a, b, x, z, 0.4, 22));
  const total = WEIGHT.reduce((a, b) => a + b), r = rng(20251222), per = new Map();
  for (const lines of Object.values(roadNames || {})) for (const pts of lines) for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az);
    if (L < 6) continue;
    const ux = (bx - ax) / L, uz = (bz - az) / L;
    for (let s = 3 + r() * 14; s < L - 3; s += 9 + r() * 24) {
      let k = 0, w = r() * total;
      while ((w -= WEIGHT[k]) > 0) k++;
      const off = k === 7 ? 0 : (r() - 0.5) * 3.2, x = ax + ux * s - uz * off, z = az + uz * s + ux * off;
      const n = r(), q = r(), j = r();
      if (onBridge(x, z)) continue;
      const f = tileOf(x, z);
      if (!per.has(f)) per.set(f, []);
      const yaw = Math.atan2(ux, uz) + (k === 7 ? Math.PI / 2 : (j - 0.5) * (k < 2 || k === 6 ? 0.03 : 0.5)) + (q < 0.5 ? Math.PI : 0), S = 0.75 + 0.5 * n;
      per.get(f).push([x, z, yaw, SIZE[k][0] * S, k === 7 ? SIZE[k][1] : SIZE[k][1] * S, k, 0.55 + 0.4 * q]);
    }
  }
  const d = new THREE.Object3D();
  return {
    build(file, parent) {
      const list = per.get(file);
      if (!list) return;
      const g = plane.clone(), a = new Float32Array(list.length * 2), im = new THREE.InstancedMesh(g, mat, list.length);
      list.forEach(([x, z, yaw, w, l, k, o], i) => {
        d.position.set(x, 0.006, z); d.rotation.set(0, yaw, 0); d.scale.set(w, 1, l); d.updateMatrix();
        im.setMatrixAt(i, d.matrix); a[i * 2] = k; a[i * 2 + 1] = o;
      });
      g.setAttribute('aDecal', new THREE.InstancedBufferAttribute(a, 2));
      im.name = 'NT_RoadDecals'; im.receiveShadow = true; im.castShadow = false; im.renderOrder = -1;
      im.layers.set(layer);
      parent.add(im);
    },
  };
}
