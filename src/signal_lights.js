import * as THREE from 'three';
import { signalState } from './core/signals.js';

// Bóng đèn tín hiệu + số đếm ngược, mỗi trụ một trạng thái riêng (nhóm pha, lệch pha). 2 lệnh vẽ mỗi ô phố.
// Trụ ở toạ độ trụ: bóng tại x = -2,78, cao 5,50 / 5,18 / 4,86 m; số đếm tại x = -2,22.
const ON = { r: [5.0, 0.18, 0.10], y: [4.6, 2.3, 0.15], g: [0.15, 3.8, 1.5] }, OFF = { r: [0.035, 0.006, 0.005], y: [0.032, 0.02, 0.003], g: [0.004, 0.025, 0.014] };
let geo = null, mat = null, numGeo = null, numMat = null;

function digits() {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 512; // 8 × 8 số, 0–63
  const c = cv.getContext('2d');
  c.fillStyle = '#000'; c.fillRect(0, 0, 512, 512);
  c.fillStyle = '#fff'; c.font = '700 44px "Consolas", "Courier New", monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let i = 0; i < 64; i++) c.fillText(String(i).padStart(2, '0'), (i % 8) * 64 + 32, Math.floor(i / 8) * 64 + 35);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function init() {
  geo = new THREE.CircleGeometry(0.128, 16);
  mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  mat.userData.keepBasic = true;
  // chấm LED: tâm sáng, mép tối dần
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vL = position.xy / 0.128;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vL;').replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 1.15 - 0.55 * dot(vL, vL);');
  };
  mat.customProgramCacheKey = () => 'ntSigLens1';
  numGeo = new THREE.PlaneGeometry(0.46, 0.46);
  numMat = new THREE.MeshBasicMaterial({ map: digits() });
  numMat.userData.keepBasic = true;
  numMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aNum;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = vec2((mod(aNum, 8.0) + uv.x) / 8.0, 1.0 - (floor(aNum / 8.0) + 1.0 - uv.y) / 8.0);');
  };
  numMat.customProgramCacheKey = () => 'ntSigNum1';
}

// list: [[x, z, yaw, nhóm, lệch pha], ...]
export function buildSignalLights(parent, list, yGround = 0.15) {
  if (!geo) init();
  const n = list.length, lens = new THREE.InstancedMesh(geo, mat, n * 3), g2 = numGeo.clone(), num = new THREE.InstancedMesh(g2, numMat, n);
  const aNum = new THREE.InstancedBufferAttribute(new Float32Array(n), 1), d = new THREE.Object3D(), c = new THREE.Color();
  g2.setAttribute('aNum', aNum);
  const place = (im, i, x, z, yaw, lx, y, lz) => { d.position.set(x + Math.cos(yaw) * lx + Math.sin(yaw) * lz, yGround + y, z - Math.sin(yaw) * lx + Math.cos(yaw) * lz); d.rotation.set(0, yaw, 0); d.updateMatrix(); im.setMatrixAt(i, d.matrix); };
  list.forEach(([x, z, yaw], i) => {
    [5.50, 5.18, 4.86].forEach((y, k) => { place(lens, i * 3 + k, x, z, yaw, -2.78, y, 0.18); lens.setColorAt(i * 3 + k, c.setRGB(0, 0, 0)); });
    place(num, i, x, z, yaw, -2.22, 5.18, 0.135); num.setColorAt(i, c);
  });
  parent.add(lens, num);
  const prev = new Array(n).fill('');
  return {
    update(time) {
      let dirty = false;
      for (let i = 0; i < n; i++) {
        const s = signalState(time, list[i][3], list[i][4]), left = Math.min(63, Math.ceil(s.left)), key = s.c + left;
        if (prev[i] === key) continue;
        prev[i] = key; dirty = true;
        ['r', 'y', 'g'].forEach((k, j) => { const v = (s.c === k ? ON : OFF)[k]; lens.setColorAt(i * 3 + j, c.setRGB(v[0], v[1], v[2])); });
        const v = ON[s.c]; num.setColorAt(i, c.setRGB(v[0] * 0.6, v[1] * 0.6, v[2] * 0.6)); aNum.array[i] = left;
      }
      if (dirty) { lens.instanceColor.needsUpdate = num.instanceColor.needsUpdate = aNum.needsUpdate = true; }
    },
  };
}
