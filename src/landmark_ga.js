import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// [MỚI mốc công trình] Ga Nha Trang (1936, 17 Thái Nguyên — OSM way 232457135).
// Dựng theo kiến trúc Pháp thuộc đặc trưng: tường vàng kem, viền/cột trắng ngà, mái ngói đỏ nâu,
// hàng vòm sảnh đón phía Thái Nguyên (-Z cục bộ), bảng chữ "GA NHA TRANG" cỡ lớn trên trán mái,
// sân ga có mái che + biển "NHA TRANG" + đoàn tàu ĐSVN (đầu máy D19E đỏ-xanh + 3 toa khách SE) trên ray 1000 mm phía sau (+Z cục bộ).
// Gốc (0, 0, 0) = tâm mặt bằng OSM (-1385.85, 0.15, -878.50), góc yaw = -0.3269 rad:
//   +X cục bộ = dọc theo mặt tiền sang đông (+0.947, +0.321)
//   -Z cục bộ = mặt tiền nhìn ra đường Thái Nguyên (+0.321, -0.947)
//   +Z cục bộ = phía sau nhìn ra sân ga & đường ray Bắc-Nam (-0.321, +0.947)

function makeSignTex({ text, sub = '', w = 1024, h = 256, bg = '#f3ebd8', border = '#b91c1c', fg = '#b91c1c', subFg = '#1e3a8a', fontPx = 104, radius = 14 }) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = Math.max(6, Math.round(h * 0.045));
    const pad = Math.round(h * 0.06);
    ctx.beginPath();
    ctx.moveTo(pad + radius, pad);
    ctx.arcTo(w - pad, pad, w - pad, h - pad, radius);
    ctx.arcTo(w - pad, h - pad, pad, h - pad, radius);
    ctx.arcTo(pad, h - pad, pad, pad, radius);
    ctx.arcTo(pad, pad, w - pad, pad, radius);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.fillStyle = fg;
  ctx.font = `800 ${fontPx}px "Segoe UI", "Roboto Condensed", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const mainY = sub ? h * 0.42 : h * 0.53;
  const tw = ctx.measureText(text).width;
  ctx.save();
  ctx.translate(w * 0.5, mainY);
  ctx.scale(Math.min(1, (w * 0.86) / Math.max(1, tw)), 1);
  ctx.fillText(text, 0, 0);
  ctx.restore();
  if (sub) {
    ctx.fillStyle = subFg;
    const subPx = Math.round(fontPx * 0.36);
    ctx.font = `700 ${subPx}px "Segoe UI", Arial, sans-serif`;
    const sw = ctx.measureText(sub).width;
    ctx.save();
    ctx.translate(w * 0.5, h * 0.77);
    ctx.scale(Math.min(1, (w * 0.82) / Math.max(1, sw)), 1);
    ctx.fillText(sub, 0, 0);
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeClockTex() {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#f8f4e8';
  ctx.beginPath(); ctx.arc(128, 128, 118, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#7c2d12'; ctx.lineWidth = 10; ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.save(); ctx.translate(128, 128); ctx.rotate(a);
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(i % 3 === 0 ? -5 : -3, -104, i % 3 === 0 ? 10 : 6, i % 3 === 0 ? 22 : 14);
    ctx.restore();
  }
  ctx.strokeStyle = '#111827'; ctx.lineCap = 'round';
  ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(128, 62); ctx.stroke();
  ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(176, 102); ctx.stroke();
  ctx.fillStyle = '#b91c1c'; ctx.beginPath(); ctx.arc(128, 128, 9, 0, Math.PI * 2); ctx.fill();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Cửa sổ kính ô nhỏ kiểu Pháp và cửa chớp gỗ hai cánh (mỗi hộp cửa = một ảnh)
function anhCua(chop) {
  const W = 256, H = 384, cv = document.createElement('canvas'), ce = document.createElement('canvas'); cv.width = ce.width = W; cv.height = ce.height = H; const c = cv.getContext('2d'), e = ce.getContext('2d');
  e.fillStyle = '#000'; e.fillRect(0, 0, W, H); const go = chop ? '#5d8a76' : '#4d7564', toi = chop ? '#2f4a3f' : '#2c4038';
  c.fillStyle = go; c.fillRect(0, 0, W, H);
  for (const x0 of [10, 132]) {
    const w = 114;
    if (chop) { for (const [y0, h] of [[16, 168], [200, 168]]) { c.fillStyle = toi; c.fillRect(x0 + 10, y0, w - 20, h); for (let y = y0 + 2; y < y0 + h - 4; y += 9) { const g = c.createLinearGradient(0, y, 0, y + 8); g.addColorStop(0, '#83b09b'); g.addColorStop(0.55, '#54806c'); g.addColorStop(1, '#23382f'); c.fillStyle = g; c.fillRect(x0 + 12, y, w - 24, 7.5); } } }
    else for (let r = 0; r < 4; r++) for (let k = 0; k < 2; k++) {
      const x = x0 + 8 + k * 51, y = 14 + r * 91, g = c.createLinearGradient(x, y, x + 40, y + 84); const v = 40 + 16 * ((r * 3 + k * 5 + x0) % 4); g.addColorStop(0, `rgb(${v + 50},${v + 66},${v + 82})`); g.addColorStop(0.5, `rgb(${v},${v + 10},${v + 18})`); g.addColorStop(1, `rgb(${v * 0.6},${v * 0.66},${v * 0.72})`);
      c.fillStyle = '#1a2622'; c.fillRect(x - 2, y - 2, 49, 86); c.fillStyle = g; c.fillRect(x + 1, y + 1, 44, 81); if (r < 3) { c.fillStyle = 'rgba(214,204,180,.34)'; c.fillRect(x + 1, y + 1, 44, 81); } // rèm mỏng
      const q = e.createLinearGradient(0, y, 0, y + 84); q.addColorStop(0, '#d8b880'); q.addColorStop(1, '#8a6a3a'); e.fillStyle = q; e.fillRect(x + 1, y + 1, 44, 81);
    }
    c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = 2; c.strokeRect(x0, 6, w, H - 12); c.strokeStyle = 'rgba(0,0,0,.45)'; c.strokeRect(x0 + 2, 8, w, H - 12);
  }
  c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(126, 0, 4, H); c.fillStyle = '#c9b070'; c.fillRect(120, 200, 5, 22); c.fillRect(131, 200, 5, 22);
  const s = c.createLinearGradient(0, 0, 0, 46); s.addColorStop(0, 'rgba(0,0,0,.6)'); s.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = s; c.fillRect(0, 0, W, 46);
  const t = (v, srgb) => { const x = new THREE.CanvasTexture(v); if (srgb) x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 8; return x; };
  return { map: t(cv, true), emissiveMap: chop ? null : t(ce, true) };
}

function hippedRoof(w, d, h, ridgeRatio = 0.65) {
  const hw = w * 0.5, hd = d * 0.5, rw = hw * ridgeRatio;
  const p = [
    [-hw, 0, hd], [hw, 0, hd], [hw, 0, -hd], [-hw, 0, -hd], // eave 0..3
    [-rw, h, 0], [rw, h, 0], // ridge 4, 5
  ];
  const tris = [
    p[0], p[1], p[5], p[0], p[5], p[4], // front (+Z)
    p[2], p[3], p[4], p[2], p[4], p[5], // back (-Z)
    p[1], p[2], p[5],                   // east (+X)
    p[3], p[0], p[4],                   // west (-X)
  ];
  const arr = new Float32Array(tris.length * 3);
  tris.forEach((v, i) => { arr[i * 3] = v[0]; arr[i * 3 + 1] = v[1]; arr[i * 3 + 2] = v[2]; });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  geo.computeVertexNormals();
  return geo;
}

function addBox(parent, w, h, d, x, y, z, mat, cast = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function buildGaNhaTrang({ RAPIER, world, parent, landmark, yGround = 0.15 }) {
  const root = new THREE.Group();
  root.name = 'Landmark_GaNhaTrang';
  const cx = landmark ? landmark.x : -1385.85;
  const cz = landmark ? landmark.z : -878.50;
  // Local +X runs ENE (+0.947, +0.321), -Z faces Thái Nguyên (+0.321, -0.947), +Z faces railway tracks
  const yaw = -0.3269;
  root.position.set(cx, yGround, cz);
  root.rotation.y = yaw;
  parent.add(root);

  // Gom các khối tĩnh theo vật liệu khi build xong (~160 draw call → ~16 draw call)
  const batchMap = new Map();
  const addBatched = (parentObj, geo, x, y, z, mat, cast = true, rx = 0, ry = 0, rz = 0) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x + (parentObj === root ? 0 : parentObj.position.x), y + (parentObj === root ? 0 : parentObj.position.y), z + (parentObj === root ? 0 : parentObj.position.z)),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1),
    );
    g.applyMatrix4(m);
    let b = batchMap.get(mat);
    if (!b) batchMap.set(mat, (b = { geos: [], cast: false }));
    b.geos.push(g);
    if (cast) b.cast = true;
  };
  const addBoxBatched = (parentObj, w, h, d, x, y, z, mat, cast = true) => {
    addBatched(parentObj, new THREE.BoxGeometry(w, h, d), x, y, z, mat, cast);
  };

  // Vật liệu kiến trúc Pháp thuộc Ga Nha Trang (theo ảnh thực tế du khách chụp: kem nhạt, chân tường đỏ gạch nung, cửa chớp xanh ngọc)
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xeee3c4, roughness: 0.85 });
  const dadoMat = new THREE.MeshStandardMaterial({ color: 0xb25c42, roughness: 0.90 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf6f1e6, roughness: 0.72 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x993d27, roughness: 0.82, flatShading: true });
  const doorMat = new THREE.MeshStandardMaterial({ map: anhCua(true).map, roughness: 0.70 });
  const winMat = new THREE.MeshStandardMaterial({ ...anhCua(false), roughness: 0.32, metalness: 0.1, emissive: 0xffc970, emissiveIntensity: 0 });
  const platMat = new THREE.MeshStandardMaterial({ color: 0xbcb8ae, roughness: 0.92 });
  const yellowLineMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.75 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.62, metalness: 0.35 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x354d47, roughness: 0.55, metalness: 0.45 });
  const railFlagPoleMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.35, metalness: 0.65 });

  // Biển chính "GA NHA TRANG" + biển phụ "NHA TRANG" trên sân ga
  const mainSignTex = makeSignTex({
    text: 'GA NHA TRANG',
    sub: 'NHA TRANG RAILWAY STATION • 1936',
    w: 1024, h: 256,
    bg: '#f7f0de', border: '#b91c1c', fg: '#b91c1c', subFg: '#1e3a8a', fontPx: 112,
  });
  const mainSignMat = new THREE.MeshStandardMaterial({
    map: mainSignTex, roughness: 0.42, metalness: 0.05,
    emissive: 0xffffff, emissiveMap: mainSignTex, emissiveIntensity: 0,
  });
  const platSignTex = makeSignTex({
    text: 'NHA TRANG',
    sub: 'KM 1315',
    w: 512, h: 160,
    bg: '#0b4da2', border: '#f8fafc', fg: '#ffffff', subFg: '#fde68a', fontPx: 68, radius: 10,
  });
  const platSignMat = new THREE.MeshStandardMaterial({
    map: platSignTex, roughness: 0.38, metalness: 0.08,
    emissive: 0xffffff, emissiveMap: platSignTex, emissiveIntensity: 0,
  });
  const clockTex = makeClockTex();
  const clockMat = new THREE.MeshStandardMaterial({ map: clockTex, roughness: 0.35, emissive: 0xfff3c4, emissiveMap: clockTex, emissiveIntensity: 0 });
  const welcomeTex = makeSignTex({
    text: 'KÍNH CHÀO QUÝ KHÁCH',
    w: 768, h: 128,
    bg: '#1e3a5f', border: '#e8c468', fg: '#f8df8c', fontPx: 54, radius: 8,
  });
  const welcomeMat = new THREE.MeshStandardMaterial({
    map: welcomeTex, roughness: 0.4,
    emissive: 0xf8df8c, emissiveMap: welcomeTex, emissiveIntensity: 0,
  });
  const monumentTex = makeSignTex({
    text: 'GA NHA TRANG',
    sub: 'KÍNH CHÀO QUÝ KHÁCH',
    w: 1024, h: 320,
    bg: '#374151', border: '#eab308', fg: '#fde047', subFg: '#fef08a', fontPx: 104, radius: 10,
  });
  const monumentSignMat = new THREE.MeshStandardMaterial({
    map: monumentTex, roughness: 0.48, metalness: 0.18,
    emissive: 0xfef08a, emissiveMap: monumentTex, emissiveIntensity: 0,
  });
  const graniteMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.68, metalness: 0.12 });
  const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x2e6b35, roughness: 0.92 });
  const fanlightTex = (() => {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 128;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#f6f1e6';
    ctx.beginPath();
    ctx.arc(128, 128, 124, Math.PI, 0);
    ctx.lineTo(128, 128);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2c3e50';
    ctx.beginPath();
    ctx.arc(128, 128, 108, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#f6f1e6';
    ctx.lineWidth = 8;
    for (let i = 0; i <= 6; i++) {
      const a = Math.PI + (i / 6) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.lineTo(128 + Math.cos(a) * 116, 128 + Math.sin(a) * 116);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(128, 128, 48, Math.PI, 0);
    ctx.stroke();
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const fanlightMat = new THREE.MeshStandardMaterial({ map: fanlightTex, roughness: 0.42, metalness: 0.12 });

  // --- 1. Thân nhà ga chính (dài ~106 m, sâu ~14 m) ---
  // Hai cánh trái/phải 1 tầng cao (8.4 m) + khối sảnh trung tâm 2 tầng uy nghi (12.6 m)
  addBoxBatched(root, 108, 0.35, 16.5, 0, 0.175, 0, dadoMat, false); // bậc nền
  // Cánh đông & cánh tây
  for (const sx of [-1, 1]) {
    const wx = sx * 33;
    addBoxBatched(root, 40, 7.6, 13.6, wx, 4.15, 0, wallMat);
    addBoxBatched(root, 40.3, 1.35, 13.9, wx, 1.02, 0, dadoMat, false);
    addBoxBatched(root, 40.9, 0.42, 14.5, wx, 8.05, 0, trimMat); // phào mái trắng
    addBatched(root, hippedRoof(42.2, 16.0, 3.2, 0.72), wx, 8.2, 0, roofMat, true);
    // Đỉnh hồi phụ ở 2 đầu cánh (đầu hồi hơi nhô lên kiểu Pháp)
    const ex = sx * 49.5;
    addBoxBatched(root, 9.2, 9.0, 15.2, ex, 4.85, 0, wallMat);
    addBoxBatched(root, 9.8, 0.45, 15.8, ex, 9.45, 0, trimMat);
    addBatched(root, hippedRoof(10.8, 16.8, 2.8, 0.35), ex, 9.65, 0, roofMat, true);

    // Hàng cửa vòm + cột trụ giả (pilaster) trên CẢ mặt tiền (-Z) và mặt sân ga (+Z)
    for (const faceZ of [-6.86, 6.86]) {
      for (let i = -3; i <= 3; i++) {
        const px = wx + i * 5.1;
        addBoxBatched(root, 0.55, 7.4, 0.32, px + 2.55, 4.1, faceZ, trimMat, false);
        addBoxBatched(root, 2.6, 3.6, 0.24, px, 4.0, faceZ, trimMat, false);
        addBoxBatched(root, 2.0, 3.0, 0.30, px, 3.9, faceZ, i % 2 === 0 ? winMat : doorMat, false);
        addBoxBatched(root, 3.0, 0.22, 0.75, px, 5.95, faceZ + Math.sign(faceZ) * 0.25, trimMat, false);
      }
    }
  }

  // Khối trung tâm 2 tầng (rộng 28 m, sâu 16 m, cao 12.2 m)
  addBoxBatched(root, 28, 11.8, 15.8, 0, 6.25, 0, wallMat);
  addBoxBatched(root, 28.4, 1.5, 16.2, 0, 1.1, 0, dadoMat, false);
  addBoxBatched(root, 28.8, 0.45, 16.6, 0, 6.9, 0, trimMat); // gờ phân tầng
  addBoxBatched(root, 29.2, 0.55, 17.0, 0, 12.25, 0, trimMat); // phào mái lớn
  addBatched(root, hippedRoof(31.2, 18.8, 4.6, 0.52), 0, 12.5, 0, roofMat, true);

  // Sảnh đón có mái hiên phía đường Thái Nguyên (-Z) với 5 cột vòm trắng
  addBoxBatched(root, 24.5, 0.45, 4.6, 0, 5.65, -9.8, trimMat);
  addBoxBatched(root, 25.0, 0.25, 5.0, 0, 5.95, -9.8, roofMat);
  addBoxBatched(root, 24.5, 0.28, 4.8, 0, 0.14, -9.8, platMat, false);
  for (let i = -2; i <= 2; i++) {
    addBoxBatched(root, 0.72, 5.5, 0.72, i * 5.6, 2.85, -11.75, trimMat);
    addBoxBatched(root, 1.0, 0.55, 1.0, i * 5.6, 0.55, -11.75, dadoMat, false);
  }
  // Cửa vòm tầng 2 khối trung tâm (mặt trước & sau)
  for (const fz of [-7.95, 7.95]) {
    for (let i = -2; i <= 2; i++) {
      const px = i * 4.9;
      addBoxBatched(root, 2.9, 3.8, 0.24, px, 9.5, fz, trimMat, false);
      addBoxBatched(root, 2.3, 3.2, 0.30, px, 9.45, fz, winMat, false);
      addBoxBatched(root, 0.6, 5.0, 0.34, px + 2.45, 9.5, fz, trimMat, false);
      addBoxBatched(root, 3.2, 4.2, 0.26, px, 2.8, fz, trimMat, false);
      addBoxBatched(root, 2.5, 3.8, 0.32, px, 2.6, fz, Math.abs(i) <= 1 ? winMat : doorMat, false);
    }
  }
  // Ô cửa vòm nan quạt trắng trên 3 cửa chính sảnh đón (-Z) + bảng "KÍNH CHÀO QUÝ KHÁCH"
  for (let i = -1; i <= 1; i++) {
    const px = i * 4.9;
    addBatched(root, new THREE.CylinderGeometry(1.42, 1.42, 0.22, 18, 1, false, 0, Math.PI), px, 4.5, -7.96, trimMat, false, Math.PI / 2, Math.PI / 2, 0);
    addBatched(root, new THREE.CircleGeometry(1.25, 18, 0, Math.PI), px, 4.5, -8.14, fanlightMat, false, 0, Math.PI, 0);
  }
  // Biển "KÍNH CHÀO QUÝ KHÁCH" chuyển xuống mặt tiền mái sảnh đón (-12.18) để KHÔNG bị mái hiên che khuất!
  addBatched(root, new THREE.PlaneGeometry(5.6, 0.86), 0, 4.92, -12.18, welcomeMat, false, 0, Math.PI, 0);

  // Trán mái + Bảng hiệu chữ lớn "GA NHA TRANG" (mặt trước Thái Nguyên -Z và mặt sau sân ga +Z)
  addBoxBatched(root, 22.0, 3.2, 0.85, 0, 13.7, -7.8, wallMat);
  addBoxBatched(root, 22.6, 0.42, 1.15, 0, 15.45, -7.8, trimMat);
  // Đẩy biển chính ra trước gờ phào (-8.58 < -8.50) và nâng lên y=14.0 để không bị phào cắt chữ "1936"!
  addBatched(root, new THREE.PlaneGeometry(18.6, 3.6), 0, 14.25, -8.58, mainSignMat, false, 0, Math.PI, 0);

  // Đồng hồ cổ điển phía trên bảng hiệu mặt trước
  addBatched(root, new THREE.CylinderGeometry(1.15, 1.15, 0.28, 16), 0, 16.55, -7.85, trimMat, false, Math.PI / 2, 0, 0);
  addBatched(root, new THREE.CircleGeometry(1.02, 16), 0, 16.55, -8.02, clockMat, false, 0, Math.PI, 0);

  // Biển nhỏ "GA NHA TRANG" gắn trên mặt sau (hướng về sân ga/tàu)
  addBatched(root, new THREE.PlaneGeometry(14.0, 3.0), 0, 13.4, 8.05, mainSignMat, false);

  // Biển đài đá hoa cương hình thang "GA NHA TRANG / KÍNH CHÀO QUÝ KHÁCH" trước cổng (bồn cây xanh bao quanh chân)
  const mon = { position: new THREE.Vector3(-14.5, 0, -15.5) };
  const trapShape = new THREE.Shape();
  trapShape.moveTo(-3.6, 0);
  trapShape.lineTo(3.6, 0);
  trapShape.lineTo(2.95, 2.55);
  trapShape.lineTo(-2.95, 2.55);
  trapShape.closePath();
  const trapGeo = new THREE.ExtrudeGeometry(trapShape, { depth: 0.62, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1 });
  trapGeo.translate(0, 0.55, -0.31);
  addBatched(mon, trapGeo, 0, 0, 0, graniteMat, true);
  addBoxBatched(mon, 7.6, 0.58, 1.05, 0, 0.29, 0, graniteMat, false);
  // Bồn cây xanh cắt tỉa thấp bao quanh chân đài biển
  addBoxBatched(mon, 8.6, 0.42, 2.1, 0, 0.21, 0, dadoMat, false);
  addBoxBatched(mon, 8.1, 0.36, 1.65, 0, 0.54, 0, hedgeMat, true);
  // Hai mặt biển chữ vàng "GA NHA TRANG / KÍNH CHÀO QUÝ KHÁCH"
  addBatched(mon, new THREE.PlaneGeometry(5.6, 1.75), 0, 1.82, -0.38, monumentSignMat, false, 0, Math.PI, 0);
  addBatched(mon, new THREE.PlaneGeometry(5.6, 1.75), 0, 1.82, 0.38, monumentSignMat, false);

  // --- 2. Sân ga có mái che + biển "NHA TRANG" (+Z cục bộ) ---
  addBoxBatched(root, 114, 0.42, 13.2, 0, 0.21, 14.9, platMat, false);
  addBoxBatched(root, 114, 0.04, 0.45, 0, 0.43, 21.1, yellowLineMat, false);
  addBoxBatched(root, 96, 0.22, 9.6, 0, 5.1, 15.8, canopyMat);
  for (let x = -44; x <= 44; x += 11) {
    for (const zc of [12.0, 19.6]) {
      addBatched(root, new THREE.CylinderGeometry(0.14, 0.17, 4.9, 6), x, 2.65, zc, ironMat, false);
    }
  }
  for (const bx of [-28, 0, 28]) {
    addBatched(root, new THREE.PlaneGeometry(4.4, 1.38), bx, 4.35, 20.52, platSignMat, false);
    addBatched(root, new THREE.PlaneGeometry(4.4, 1.38), bx, 4.35, 20.42, platSignMat, false, 0, Math.PI, 0);
  }

  // --- 3. Đoàn tàu ĐSVN đỗ trên ray số 1 (tim ray z = +23.35 m cục bộ, khổ 1000 mm, bánh xe tiếp xúc khít mặt ray!) ---
  const train = { position: new THREE.Vector3(4, -yGround, 23.35) };
  const railSteel = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.42, metalness: 0.82 });
  const sleeperWood = new THREE.MeshStandardMaterial({ color: 0x453528, roughness: 0.92 });
  // 2 thanh ray thép khổ 1000 mm (z = ±0.50 m, đỉnh ray y = 0.14) + tà vẹt gỗ sát nền y = 0.0
  for (const rz of [-0.50, 0.50]) {
    addBoxBatched(train, 108.0, 0.14, 0.10, 4.0, 0.07, rz, railSteel, false);
  }
  for (let sx = -48; sx <= 56; sx += 2.2) {
    addBoxBatched(train, 0.24, 0.08, 1.95, sx, 0.04, 0, sleeperWood, false);
  }
  const locoRed = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.42, metalness: 0.25 });
  const locoBlue = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.42, metalness: 0.25 });
  const coachWhite = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45, metalness: 0.18 });
  const bogieMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.85, metalness: 0.4 });
  const stripeGold = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 });
  const locoLampMat = new THREE.MeshStandardMaterial({ color: 0xfff8dc, emissive: 0xfff3c4, emissiveIntensity: 0 });
  const coachWinMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.22, metalness: 0.45, emissive: 0xffd28a, emissiveIntensity: 0 });

  const addWheelset = (wx) => {
    for (const wz of [-0.50, 0.50]) {
      addBatched(train, new THREE.CylinderGeometry(0.42, 0.42, 0.14, 12), wx, 0.56, wz, railSteel, false, Math.PI / 2, 0, 0);
    }
    addBoxBatched(train, 0.14, 0.14, 1.16, wx, 0.56, 0, bogieMat, false);
  };

  // Đầu máy D19E ("Đổi Mới"): dài 15.2 m, rộng 2.8 m, cao 3.8 m, bánh xe chạm khít đỉnh ray (y = 0.14)!
  const lx = -34;
  addBoxBatched(train, 15.2, 1.55, 2.82, lx, 1.65, 0, locoRed);
  addBoxBatched(train, 14.8, 1.45, 2.76, lx, 3.05, 0, locoBlue);
  addBoxBatched(train, 15.26, 0.22, 2.86, lx, 2.38, 0, stripeGold, false);
  addBoxBatched(train, 14.2, 0.35, 2.4, lx, 3.92, 0, bogieMat, false);
  addBoxBatched(train, 13.6, 0.48, 2.1, lx, 0.78, 0, bogieMat);
  for (const bx of [-5.4, -3.4, 3.4, 5.4]) addWheelset(lx + bx);
  for (const dir of [-1, 1]) {
    addBoxBatched(train, 0.20, 0.76, 2.25, lx + dir * 7.45, 3.02, 0, coachWinMat, false);
    addBatched(train, new THREE.CylinderGeometry(0.18, 0.18, 0.14, 8), lx + dir * 7.64, 1.85, 0, locoLampMat, false, 0, 0, Math.PI / 2);
  }
  // 3 toa khách SE (mỗi toa 19.6 m, có bánh xe, giá chuyển hướng & ống nối cao su gangway!)
  for (let c = 0; c < 3; c++) {
    const tx = -15.5 + c * 20.6;
    addBoxBatched(train, 19.6, 0.95, 2.8, tx, 1.42, 0, locoBlue);
    addBoxBatched(train, 19.6, 1.35, 2.8, tx, 2.55, 0, coachWhite);
    addBoxBatched(train, 19.64, 0.20, 2.84, tx, 1.92, 0, locoRed, false);
    addBoxBatched(train, 19.4, 0.42, 2.72, tx, 3.42, 0, canopyMat);
    addBoxBatched(train, 17.6, 0.42, 2.0, tx, 0.80, 0, bogieMat);
    for (const bx of [-7.4, -5.6, 5.6, 7.4]) addWheelset(tx + bx);
    if (c < 2) addBoxBatched(train, 1.15, 2.2, 2.05, tx + 10.3, 2.08, 0, bogieMat, false);
    for (let w = -3; w <= 3; w++) {
      addBoxBatched(train, 1.55, 0.72, 2.85, tx + w * 2.45, 2.58, 0, coachWinMat, false);
    }
  }

  // Hai cột cờ trước sân ga
  for (const fx of [-15, 15]) {
    addBatched(root, new THREE.CylinderGeometry(0.06, 0.1, 10.5, 6), fx, 5.25, -14.2, railFlagPoleMat, false);
  }

  // Gộp toàn bộ thành ~16 lệnh vẽ thay vì ~160
  for (const [mat, b] of batchMap) {
    const merged = mergeGeometries(b.geos, false);
    b.geos.forEach((g) => g.dispose());
    if (!merged) continue;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = true;
    root.add(mesh);
  }

  // Va chạm (khối nhà ga chính + đoàn tàu) — giữ trống sân đón trước để xe chạy thẳng vào sảnh thả khách
  root.updateMatrixWorld(true);
  const addLocalBoxCol = (lx, ly, lz, w, h, d) => {
    const p = new THREE.Vector3(lx, ly, lz).applyMatrix4(root.matrixWorld);
    const q = new THREE.Quaternion();
    root.getWorldQuaternion(q);
    const desc = RAPIER.ColliderDesc.cuboid(w * 0.5, h * 0.5, d * 0.5)
      .setTranslation(p.x, p.y, p.z)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
      .setFriction(0.6);
    world.createCollider(desc);
  };
  addLocalBoxCol(0, 6.0, 0, 108, 12.0, 14.5);      // thân nhà ga
  addLocalBoxCol(4, 2.0, 23.35, 82, 4.0, 3.0);     // đoàn tàu ĐSVN
  addLocalBoxCol(-14.5, 1.6, -15.5, 8.6, 3.2, 2.1); // biển đài đá cổng ngoài Thái Nguyên

  return {
    root,
    setNight(isNight) {
      winMat.emissiveIntensity = isNight ? 0.95 : 0;
      mainSignMat.emissiveIntensity = isNight ? 0.36 : 0;
      platSignMat.emissiveIntensity = isNight ? 0.25 : 0;
      clockMat.emissiveIntensity = isNight ? 0.35 : 0;
      welcomeMat.emissiveIntensity = isNight ? 0.45 : 0;
      monumentSignMat.emissiveIntensity = isNight ? 0.38 : 0;
      locoLampMat.emissiveIntensity = isNight ? 2.2 : 0;
      coachWinMat.emissiveIntensity = isNight ? 0.75 : 0;
    },
  };
}
