import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAYER_MAIN_ONLY } from './city_nt.js';
import { buildParkedBikes } from './vehicles_ai.js';

// Đời sống đường phố Nha Trang (tối ưu 60 FPS — đối chiếu ảnh thực tế 2023–2025 baokhanhhoa.vn, dashcam Trần Phú & nội đô):
// 1. Xe máy đỗ vỉa hè, bàn ghế nhựa cà phê, mái hiên bạt kẻ sọc đặc trưng Việt Nam.
// 2. Dải phân cách giữa đường Trần Phú: đèn LED đôi chữ Y cong vươn, cờ Tổ quốc + cờ Đảng đôi, băng rôn dọc đỏ,
//    luống cây xanh bó vỉa trắng & đầu dải phân cách sọc đỏ–trắng chéo gắn biển cấm đi ngược chiều + hướng phải theo.
// 3. Biển báo giao thông QCVN 41:2019 trên cột sọc đỏ–trắng (vạch đi bộ, cấm đỗ xe, phân làn ô tô/xe máy, tốc độ 50).
// 4. Biển vẫy shop dọc vuông góc mặt tiền (CAFE, PHỞ BÒ, HẢI SẢN, SPA, HOTEL, NHÀ THUỐC, BÚN CÁ, TRÀ SỮA) sáng đêm.
// 5. Cột điện bê tông có gờ bậc thang + ống cáp cam đứng + tủ điện vỉa hè + trụ cứu hỏa đỏ + thùng rác công viên.

function toNI(g) {
  const r = g.index ? g.toNonIndexed() : g.clone();
  if (!r.attributes.normal) r.computeVertexNormals();
  if (!r.attributes.uv) r.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(r.attributes.position.count * 2), 2));
  g.dispose();
  return r;
}

function h01(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function makeCanvasTex(w, h, drawFn, isColor = true) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  drawFn(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  if (isColor) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function makeStripedAwningTex() {
  return makeCanvasTex(256, 128, (ctx, w, h) => {
    const stripes = 8;
    const sw = w / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#f8fafc' : '#9ca3af';
      ctx.fillRect(i * sw, 0, sw, h);
    }
    // Diềm lượn sóng tối màu mép dưới mái bạt
    ctx.fillStyle = '#475569';
    ctx.fillRect(0, h - 18, w, 18);
    ctx.fillStyle = '#f8fafc';
    for (let i = 0; i < stripes; i++) {
      ctx.beginPath();
      ctx.arc(i * sw + sw * 0.5, h - 18, sw * 0.38, 0, Math.PI, false);
      ctx.fill();
    }
  });
}

function makeRedWhitePoleTex() {
  return makeCanvasTex(64, 256, (ctx, w, h) => {
    const bands = 8;
    const bh = h / bands;
    for (let i = 0; i < bands; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#f8fafc';
      ctx.fillRect(0, i * bh, w, bh);
    }
  });
}

function makeMedianNoseTex() {
  return makeCanvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#c81e1e';
    for (let x = -h; x < w + h; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 24, 0);
      ctx.lineTo(x + 24 - h * 0.7, h);
      ctx.lineTo(x - h * 0.7, h);
      ctx.closePath();
      ctx.fill();
    }
  });
}

function makeCivicBannerTex() {
  return makeCanvasTex(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#c81e1e';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 12;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.fillStyle = '#fde047';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 32px "Segoe UI", Arial, sans-serif';
    ctx.fillText('THÀNH PHỐ', w * 0.5, 118);
    ctx.font = '900 38px "Segoe UI", Arial, sans-serif';
    ctx.fillText('NHA TRANG', w * 0.5, 180);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(46, 224, w - 92, 4);
    ctx.font = '800 28px "Segoe UI", Arial, sans-serif';
    ctx.fillText('CHUYỂN ĐỔI XANH', w * 0.5, 290);
    ctx.fillText('TĂNG TRƯỞNG XANH', w * 0.5, 344);
    ctx.fillText('★ ★ ★', w * 0.5, 422);
  });
}

function makeRedFlagTex() {
  return makeCanvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#da251d';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffff00';
    const cx = w * 0.5, cy = h * 0.5, rOut = 34, rIn = 13;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI * 0.5 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? rOut : rIn;
      const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  });
}

function makeNoEntryTex() {
  return makeCanvasTex(128, 128, (ctx) => {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath(); ctx.arc(64, 64, 62, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#dc2626';
    ctx.beginPath(); ctx.arc(64, 64, 56, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(20, 52, 88, 24);
  });
}

function makeKeepRightTex() {
  return makeCanvasTex(128, 128, (ctx) => {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath(); ctx.arc(64, 64, 62, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0b52a6';
    ctx.beginPath(); ctx.arc(64, 64, 56, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(40, 36);
    ctx.lineTo(84, 86);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(92, 92);
    ctx.lineTo(62, 88);
    ctx.lineTo(88, 62);
    ctx.closePath();
    ctx.fill();
  });
}

// Atlas 4 biển báo giao thông QCVN 41:2019 (512×512, 2×2)
function makeQcvnSignAtlas() {
  return makeCanvasTex(512, 512, (ctx) => {
    // Slot 0 (0,0): Người đi bộ sang đường (nền xanh, tam giác trắng, vạch ngựa vằn)
    ctx.fillStyle = '#0b4da2';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, 236, 236);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(128, 34); ctx.lineTo(222, 214); ctx.lineTo(34, 214); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.beginPath(); ctx.arc(128, 102, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(118, 118, 20, 44);
    ctx.lineWidth = 9; ctx.strokeStyle = '#111827';
    ctx.beginPath(); ctx.moveTo(122, 158); ctx.lineTo(108, 190); ctx.moveTo(134, 158); ctx.lineTo(148, 190); ctx.stroke();
    for (let z = 68; z <= 184; z += 22) ctx.fillRect(z, 196, 12, 12);

    // Slot 1 (256,0): Cấm đỗ xe (vòng đỏ, nền xanh, gạch chéo đỏ + chữ CẤM ĐỖ XE)
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(256, 0, 256, 256);
    ctx.fillStyle = '#0b4da2'; ctx.beginPath(); ctx.arc(384, 108, 86, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 20;
    ctx.beginPath(); ctx.arc(384, 108, 76, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(330, 54); ctx.lineTo(438, 162); ctx.moveTo(438, 54); ctx.lineTo(330, 162); ctx.stroke();
    ctx.fillStyle = '#111827'; ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 4;
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(284, 200, 200, 44); ctx.strokeRect(284, 200, 200, 44);
    ctx.fillStyle = '#111827'; ctx.font = '800 28px "Segoe UI", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('CẤM ĐỖ XE', 384, 223);

    // Slot 2 (0,256): Phân làn ô tô / xe máy (nền xanh dương chia 2 cột)
    ctx.fillStyle = '#0b4da2'; ctx.fillRect(0, 256, 256, 256);
    ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 10; ctx.strokeRect(10, 266, 236, 236);
    ctx.beginPath(); ctx.moveTo(128, 276); ctx.lineTo(128, 492); ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(36, 368, 66, 32); ctx.fillRect(46, 344, 46, 26); // ô tô
    ctx.beginPath(); ctx.arc(52, 404, 10, 0, Math.PI * 2); ctx.arc(86, 404, 10, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(168, 396, 13, 0, Math.PI * 2); ctx.arc(212, 396, 13, 0, Math.PI * 2); ctx.fill(); // xe máy
    ctx.fillRect(172, 368, 36, 18); ctx.fillRect(198, 348, 8, 22);
    ctx.font = '800 26px "Segoe UI", Arial, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('Ô TÔ', 68, 456); ctx.fillText('XE MÁY', 190, 456);

    // Slot 3 (256,256): Giới hạn tốc độ 50
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(256, 256, 256, 256);
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(384, 384, 104, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 24;
    ctx.beginPath(); ctx.arc(384, 384, 92, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#111827'; ctx.font = '900 102px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('50', 384, 392);
  });
}

// Atlas 8 biển vẫy dọc nhà phố / du lịch Nha Trang (512×512, 4×2)
function makeVerticalShopAtlas() {
  const entries = [
    ['CAFE', '#3b2416', '#f8d262'],
    ['PHỞ BÒ', '#b91c1c', '#fef08a'],
    ['HẢI SẢN', '#0b4da2', '#ffffff'],
    ['SPA', '#0f766e', '#fef3c7'],
    ['HOTEL', '#1e293b', '#38bdf8'],
    ['THUỐC', '#15803d', '#ffffff'],
    ['BÚN CÁ', '#c2410c', '#fef9c3'],
    ['TRÀ SỮA', '#7e22ce', '#fae8ff'],
  ];
  return makeCanvasTex(512, 512, (ctx) => {
    entries.forEach(([txt, bg, fg], idx) => {
      const col = idx % 4, row = Math.floor(idx / 4);
      const x0 = col * 128, y0 = row * 256;
      ctx.fillStyle = bg; ctx.fillRect(x0, y0, 128, 256);
      ctx.strokeStyle = fg; ctx.lineWidth = 6; ctx.strokeRect(x0 + 8, y0 + 8, 112, 240);
      ctx.save();
      ctx.translate(x0 + 64, y0 + 128);
      ctx.rotate(-Math.PI * 0.5);
      ctx.fillStyle = fg;
      ctx.font = '900 42px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(txt, 0, 0);
      ctx.restore();
    });
  });
}

function makeCafeSetGeos() {
  const top = new THREE.CylinderGeometry(0.34, 0.34, 0.035, 14);
  top.scale(1.12, 1, 0.86);
  top.translate(0, 0.545, 0);
  const legs = [[-0.32, -0.22], [0.32, -0.22], [-0.32, 0.22], [0.32, 0.22]].map(([lx, lz]) => {
    const g = new THREE.CylinderGeometry(0.02, 0.02, 0.54, 5);
    g.translate(lx, 0.27, lz);
    return toNI(g);
  });
  const tableGeo = mergeGeometries([toNI(top), ...legs], false);

  const stoolParts = [];
  const offsets = [[-0.56, 0.0], [0.56, 0.0], [0.0, 0.46]];
  for (const [sx, sz] of offsets) {
    const sTop = new THREE.CylinderGeometry(0.15, 0.165, 0.045, 4, 1);
    sTop.rotateY(Math.PI * 0.25); sTop.translate(sx, 0.30, sz);
    stoolParts.push(toNI(sTop));
    for (const [ax, az] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      // chân xoè ra ngoài
      const leg = new THREE.CylinderGeometry(0.016, 0.022, 0.30, 4, 1, true);
      leg.rotateZ(ax * 0.17); leg.rotateX(-az * 0.17); leg.translate(sx + ax * 0.11, 0.145, sz + az * 0.11);
      stoolParts.push(toNI(leg));
    }
  }
  const stoolsGeo = mergeGeometries(stoolParts, false);
  return { tableGeo, stoolsGeo };
}

export function makeUtilityPoleGeo() {
  // Cột điện bê tông ly tâm cao 8,6 m + gờ bậc thang + 2 xà thép ngang + sứ cách điện + hộp công tơ
  const pole = new THREE.CylinderGeometry(0.11, 0.17, 8.6, 7);
  pole.translate(0, 4.3, 0);
  const parts = [toNI(pole)];
  for (const ry of [1.8, 3.0, 4.2, 5.4, 6.6]) {
    const rib = new THREE.CylinderGeometry(0.145, 0.145, 0.06, 7);
    rib.translate(0, ry, 0);
    parts.push(toNI(rib));
  }
  const arm1 = new THREE.BoxGeometry(1.75, 0.09, 0.09);
  arm1.translate(0, 8.15, 0);
  const arm2 = new THREE.BoxGeometry(1.42, 0.08, 0.08);
  arm2.translate(0, 7.50, 0);
  parts.push(toNI(arm1), toNI(arm2));
  for (const ix of [-0.72, 0, 0.72]) {
    const ins = new THREE.CylinderGeometry(0.05, 0.06, 0.16, 6);
    ins.translate(ix, 8.27, 0);
    parts.push(toNI(ins));
  }
  const box = new THREE.BoxGeometry(0.34, 0.50, 0.28);
  box.translate(0.18, 2.35, 0);
  parts.push(toNI(box));
  return mergeGeometries(parts, false);
}

// Đèn đôi chữ Y uốn cong trắng mảnh đặc trưng dải phân cách Trần Phú (cao 9.4 m, tay vươn ±2.1 m)
function makeMedianDualLampGeos() {
  const base = new THREE.CylinderGeometry(0.18, 0.22, 0.55, 8);
  base.translate(0, 0.275, 0);
  const shaft = new THREE.CylinderGeometry(0.075, 0.125, 7.15, 8);
  shaft.translate(0, 4.1, 0);
  const parts = [toNI(base), toNI(shaft)];
  const headParts = [];
  for (const s of [-1, 1]) {
    const a1 = new THREE.CylinderGeometry(0.052, 0.068, 1.35, 6);
    a1.rotateZ(s * -0.45); a1.translate(s * 0.30, 8.12, 0);
    const a2 = new THREE.CylinderGeometry(0.044, 0.052, 1.25, 6);
    a2.rotateZ(s * -0.92); a2.translate(s * 1.02, 8.95, 0);
    const a3 = new THREE.CylinderGeometry(0.036, 0.044, 0.92, 6);
    a3.rotateZ(s * -1.32); a3.translate(s * 1.82, 9.26, 0);
    parts.push(toNI(a1), toNI(a2), toNI(a3));
    const head = new THREE.BoxGeometry(0.66, 0.09, 0.28);
    head.rotateZ(s * 0.14);
    head.translate(s * 2.28, 9.32, 0);
    headParts.push(toNI(head));
  }
  return {
    poleGeo: mergeGeometries(parts, false),
    headGeo: mergeGeometries(headParts, false),
  };
}

function makeMedianShrubTex() {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const greens = ['#265422', '#316a2a', '#3f7c30', '#508d36', '#61993e'];
    for (let i = 0; i < 120; i++) {
      const a = i * 2.39996;
      const r = Math.pow((i + 0.5) / 120, 0.62) * 102;
      const cx = w * 0.5 + Math.cos(a) * r;
      const cy = h * 0.56 + Math.sin(a) * r * 0.72;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a + Math.sin(i * 3.1) * 0.6);
      ctx.fillStyle = greens[i % greens.length];
      ctx.beginPath();
      ctx.ellipse(0, 0, 18 + (i % 5) * 3, 9 + (i % 3) * 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // Chùm hoa vàng rực & hoa giấy hồng tím đặc trưng dải phân cách Trần Phú
    for (let b = 0; b < 22; b++) {
      const bx = 46 + ((b * 37) % 164);
      const by = 78 + ((b * 53) % 108);
      ctx.fillStyle = b % 3 === 0 ? '#d946ef' : (b % 2 === 0 ? '#facc15' : '#eab308');
      ctx.beginPath();
      ctx.arc(bx, by, 5.5 + (b % 3) * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

// Helper thêm 1 tấm biển 2 mặt vào mảng hình học gộp (có UV riêng)
function pushDoubleQuad(pos, nor, uv, idx, px, py, pz, yaw, w, h, rect) {
  const hw = w * 0.5, hh = h * 0.5;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const { u0, v0, u1, v1 } = rect;
  const emitSide = (pts, nx, ny, nz) => {
    const base = pos.length / 3;
    const wnx = nx * cy + nz * sy, wnz = -nx * sy + nz * cy;
    for (const [lx, ly, lz] of pts) {
      pos.push(px + lx * cy + lz * sy, py + ly, pz - lx * sy + lz * cy);
      nor.push(wnx, ny, wnz);
    }
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  emitSide([[-hw, -hh, 0.02], [hw, -hh, 0.02], [hw, hh, 0.02], [-hw, hh, 0.02]], 0, 0, 1);
  emitSide([[hw, -hh, -0.02], [-hw, -hh, -0.02], [-hw, hh, -0.02], [hw, hh, -0.02]], 0, 0, -1);
}

// Bụi cắt tỉa lá nhỏ 2–4 cm: lớp trong sẫm, lớp ngoài sáng, vài chùm hoa bông trang đỏ cam
function makeTrimmedHedgeTex() {
  return makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const N = 1500;
    for (let i = 0; i < N; i++) {
      const u = i / N, a = i * 2.39996, r = Math.sqrt(h01(i * 1.7)) * (1 - 0.12 * h01(i * 3.9)), cx = w / 2 + Math.cos(a) * r * 232, cy = h * 0.56 + Math.sin(a) * r * 205, top = 1 - cy / h, L = 9 + h01(i * 5.1) * 8;
      const li = 9 + 17 * u + 11 * top + h01(i * 7.3) * 7, hue = 92 + h01(i * 2.9) * 26;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(h01(i * 9.7) * 6.283); ctx.fillStyle = `hsl(${hue},${30 + h01(i * 4.3) * 16}%,${li}%)`;
      ctx.beginPath(); ctx.ellipse(0, 0, L, L * 0.45, 0, 0, 6.283); ctx.fill(); ctx.restore();
    }
    for (let b = 0; b < 7; b++) { const x = 90 + h01(b * 3.3) * 330, y = 110 + h01(b * 6.1) * 190; for (let k = 0; k < 9; k++) { ctx.fillStyle = `hsl(${6 + h01(b * 9 + k) * 14},72%,${36 + h01(b + k * 3) * 14}%)`; ctx.beginPath(); ctx.arc(x + (h01(b * 5 + k) - 0.5) * 22, y + (h01(b * 7 + k * 2) - 0.5) * 16, 3.4, 0, 6.283); ctx.fill(); } }
  });
}

// Dải phân cách Trần Phú: luống cây liền mạch có viền bê tông thấp, đất phủ cỏ và hàng bụi cắt tỉa trồng dày (bề rộng, vị trí theo bản
// đồ); chừa trống ở ngã tư và lối quay đầu.
function buildMedianPlanting(group, route, med, inRoad, yPlaza) {
  const pts = []; // điểm giữa dải mỗi ~0,9 m: [x, z, nửa bề rộng luống, hướng] hoặc null chỗ hở
  let acc = 0;
  for (let i = 0; i < route.length - 1; i++) {
    const [ax, az] = route[i], [bx, bz] = route[i + 1], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), [m0, w0] = med[i] || [0, 0], [m1, w1] = med[i + 1] || [0, 0];
    if (L < 0.5) continue;
    for (; acc < L; acc += 0.9) {
      const t = acc / L, o = m0 + (m1 - m0) * t, w = w0 + (w1 - w0) * t, x = ax + dx * t + dz / L * o, z = az + dz * t - dx / L * o;
      pts.push(m0 && m1 && Math.min(w0, w1) > 1 && !(inRoad && inRoad(x, z) > -0.4) ? [x, z, Math.min(1.1, w / 2 - 0.32), Math.atan2(dx, dz)] : null);
    }
    acc -= L;
  }
  // bỏ khúc ngắn dưới 6 m, thu nhỏ hai đầu mỗi luống
  for (let i = 0; i < pts.length;) { if (!pts[i]) { i++; continue; } let j = i; while (pts[j]) j++; if (j - i < 8) pts.fill(null, i, j); else for (const k of [i, j - 1]) pts[k][2] *= 0.45; i = j; }
  const pos = [], col = [], cb = new THREE.Color(0x918d85), so = new THREE.Color(0x2f3a1d), put = (p, y, c) => { pos.push(p[0], y, p[1]); col.push(c.r, c.g, c.b); };
  const at = (p, o) => [p[0] - Math.cos(p[3]) * o, p[1] + Math.sin(p[3]) * o], H = yPlaza + 0.13;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1]; if (!a || !b) continue;
    for (const [o0, y0, o1, y1, c] of [[1, yPlaza, 1, H, cb], [1, H, 0.86, H, cb], [0.86, H - 0.012, -0.86, H - 0.012, so], [-0.86, H, -1, H, cb], [-1, H, -1, yPlaza, cb]]) {
      const p = at(a, a[2] * o0), q = at(a, a[2] * o1), r = at(b, b[2] * o0), s = at(b, b[2] * o1);
      put(p, y0, c); put(r, y0, c); put(s, y1, c); put(p, y0, c); put(s, y1, c); put(q, y1, c);
    }
  }
  if (!pos.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  const bed = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, side: THREE.DoubleSide })); bed.name = 'NT_luong_phan_cach'; bed.receiveShadow = true; bed.layers.set(LAYER_MAIN_ONLY); group.add(bed);
  // bụi cây: 3 tấm lá chéo nhau, cao 45–80 cm; chia đoạn ~120 m để cắt khung nhìn
  const cards = [0, 1, 2].map((k) => { const c = new THREE.PlaneGeometry(1.3, 0.92); c.rotateX((k - 1) * 0.16); c.rotateY(k * Math.PI / 3); c.translate(0, 0.40, 0); return toNI(c); });
  const sg = mergeGeometries(cards, false); { const n = sg.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * 0.4, 0.9, n.getZ(i) * 0.4); } // pháp tuyến hướng lên: tán nhận nắng đều, không lộ từng tấm
  const mat = new THREE.MeshStandardMaterial({ map: makeTrimmedHedgeTex(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.85 }), D = new THREE.Object3D(), C = new THREE.Color();
  // mặt sau tấm lá không lật pháp tuyến: lật thì úp xuống đất, thành mảng tối hình nêm
  mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')); }; mat.customProgramCacheKey = () => 'buiPhanCach2';
  for (let i0 = 0; i0 < pts.length; i0 += 134) {
    const L = []; for (let i = i0; i < Math.min(pts.length, i0 + 134); i++) if (pts[i]) { const p = pts[i]; for (const s of p[2] > 0.72 ? [-0.42, 0.42] : [0]) L.push([...at(p, s * p[2] + (h01(i * 3.7 + s) - 0.5) * 0.14), i * 2 + (s > 0 ? 1 : 0)]); }
    if (!L.length) continue;
    const m = new THREE.InstancedMesh(sg, mat, L.length);
    L.forEach(([x, z, k], i) => { D.position.set(x, H - 0.03, z); D.rotation.set(0, h01(k * 7.9) * 6.28, 0); const sc = 0.62 + h01(k * 3.1) * 0.36; D.scale.set(sc * 1.08, sc * (Math.floor(k / 60) % 3 ? 0.82 : 1.05), sc * 1.08); D.updateMatrix(); m.setMatrixAt(i, D.matrix); const v = 0.62 + h01(k * 5.3) * 0.34; m.setColorAt(i, C.setRGB(v * 0.92, v, v * 0.80)); });
    m.name = 'NT_bui_phan_cach'; m.receiveShadow = true; m.userData.ignoreGTAO = true; m.layers.set(LAYER_MAIN_ONLY); m.computeBoundingSphere(); group.add(m);
  }
}

export function buildNhaTrangStreetLife({ parent, cityData, poiData, inRoad = null, yPlaza = 0.15 }) {
  const group = new THREE.Group();
  group.name = 'NT_StreetLife';
  parent.add(group);

  const pois = poiData?.pois || [];
  const motoPlacements = [];
  const cafePlacements = [];
  const awningPlacements = [];
  const qcvnPlacements = [];
  const vShopPlacements = [];
  const cabinetPlacements = [];
  const hydrantPlacements = [];
  const binPlacements = [];

  // 1) Thu thập vị trí xe máy đỗ vỉa hè & bàn ghế quán cà phê / ăn từ danh sách POI thật OSM
  const cafeCats = new Set(['cafe', 'highlands', 'phuclong', 'tch', 'trungnguyen', 'starbucks', 'food', 'fastfood']);
  const motoCats = new Set(['cafe', 'food', 'highlands', 'phuclong', 'hotel', 'supermarket', 'winmart', 'circlek', 'gs25', 'bank', 'pharmacy', 'shop', 'fashion', 'electronics', 'office']);

  for (let i = 0; i < pois.length; i++) {
    const [px, pz, yaw, _yb, _label, cat] = pois[i];
    if (px > -18 && pz > -45 && pz < 255) continue;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const tx = Math.cos(yaw), tz = -Math.sin(yaw);

    if (cafeCats.has(cat) && cafePlacements.length < 130) {
      const nSets = h01(i * 3.1) > 0.45 ? 2 : 1;
      for (let k = 0; k < nSets; k++) {
        const along = (k - (nSets - 1) * 0.5) * 1.95 + (h01(i * 7 + k) - 0.5) * 0.3;
        const out = 1.25 + h01(i * 5 + k) * 0.35;
        cafePlacements.push({
          x: px + fx * out + tx * along,
          z: pz + fz * out + tz * along,
          yaw: yaw + (h01(i * 11 + k) - 0.5) * 0.25,
          isRed: h01(i * 13 + k) > 0.55,
        });
      }
    }

    if (motoCats.has(cat) && motoPlacements.length < 440) {
      const count = cat === 'cafe' || cat === 'food' || cat === 'supermarket' ? 3 : (h01(i * 2.3) > 0.35 ? 2 : 1);
      for (let k = 0; k < count; k++) {
        const along = (k - (count - 1) * 0.5) * 1.15 + (h01(i * 9 + k) - 0.5) * 0.25;
        const out = 2.35 + (h01(i * 4 + k) - 0.5) * 0.25;
        motoPlacements.push({
          x: px + fx * out + tx * along,
          z: pz + fz * out + tz * along,
          yaw: yaw + Math.PI * 0.35 + (h01(i * 17 + k) - 0.5) * 0.30,
          seed: i * 19 + k,
        });
      }
    }
  }

  // 2) Dải phân cách giữa đường Trần Phú (đối chiếu baokhanhhoa.vn: đèn LED đôi chữ Y, cờ đôi đỏ, băng rôn dọc, cây bụi & đầu đảo sọc đỏ–trắng!)
  const tpRoute = cityData?.route_tran_phu_north || [];
  const tpMed = cityData?.route_median || []; // [cách tim lòng phía biển, bề rộng dải] theo từng điểm của tuyến
  const medianLamps = [];
  const medianFlags = [];
  const medianBanners = [];
  const medianBeds = [];
  const medianNoses = [];
  const tpSidePos = [];

  if (tpRoute.length > 10) {
    let accM = 0;
    let medIdx = 0;
    const noseZs = [-245, -520, -820, -1180];
    const usedNoses = new Set();

    for (let i = 0; i < tpRoute.length - 1; i++) {
      const [ax, az] = tpRoute[i];
      const [bx, bz] = tpRoute[i + 1];
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < 0.5) continue;
      // Pháp tuyến sang phải (đông): (-dz/len, dx/len) → dải phân cách nằm bên trái (tây), khoảng cách từng chỗ lấy từ bản đồ (route_median)
      const rx = -dz / len, rz = dx / len;
      const yaw = Math.atan2(dx, dz);
      let d = 0;
      while (d <= len) {
        const t = d / len;
        const cx = ax + dx * t, cz = az + dz * t;
        const [m0, w0] = tpMed[i] || [0, 0], [m1, w1] = tpMed[i + 1] || [0, 0];
        const mOff = m0 && m1 ? m0 + (m1 - m0) * t : 6.25;
        const mx = cx - rx * mOff;
        const mz = cz - rz * mOff;
        const validMedian = Math.min(w0, w1) > 0.7 && cz >= -1950 && cz <= 1280 && !(cz > -48 && cz < 252);
        if (validMedian && accM >= 32) {
          accM = 0;
          medIdx++;
          medianLamps.push({ x: mx, z: mz, yaw });
          medianFlags.push({ x: mx, z: mz, yaw });
          if (medIdx % 2 === 0) medianBanners.push({ x: mx, z: mz, yaw });
          let nearOpening = false;
          for (const nz of noseZs) if (Math.abs(cz - nz) < 16) nearOpening = true;
          if (!nearOpening && Math.abs(cz + 68) > 22) medianBeds.push({ x: mx, z: mz, yaw, seed: medIdx, w: Math.min(w0, w1) });
        }
        // Đầu dải phân cách sọc đỏ–trắng chéo tại các khe mở chính
        for (const nz of noseZs) {
          if (!usedNoses.has(nz) && Math.abs(cz - nz) < 8 && validMedian) {
            usedNoses.add(nz);
            medianNoses.push({ x: mx, z: mz, yaw });
          }
        }
        // Thu thập điểm mép vỉa hè Tây đường Trần Phú (tránh giao lộ Lê Thánh Tôn z = -100..-45 để không lọt ra nhựa!)
        if (i % 14 === 0 && cz >= -1600 && cz <= 1100 && !(cz > -105 && cz < 252)) {
          tpSidePos.push({ x: cx - rx * 19.8, z: cz - rz * 19.8, eastX: cx + rx * 5.2, eastZ: cz + rz * 5.2, yaw, cz });
        }
        const step = Math.min(8, len - d);
        if (step <= 0.1) break;
        d += step;
        accM += step;
      }
    }
  }

  for (let i = 0; i < tpSidePos.length; i++) {
    const sp = tpSidePos[i];
    if (qcvnPlacements.length < 180) {
      qcvnPlacements.push({ x: sp.x, z: sp.z, yaw: sp.yaw, slot: i % 2 === 0 ? 2 : 0 });
    }
    if (i % 2 === 0 && hydrantPlacements.length < 48) {
      hydrantPlacements.push({ x: sp.x, z: sp.z });
    }
    if (binPlacements.length < 68) {
      binPlacements.push({ x: sp.eastX, z: sp.eastZ });
    }
  }

  // Xe máy & bàn ghế cà phê dọc vỉa hè Tây Trần Phú
  for (let i = 4; i < tpRoute.length - 60; i += 9) {
    const [x, z] = tpRoute[i];
    if (z < -1800) break;
    const [nx, nz] = tpRoute[Math.min(tpRoute.length - 1, i + 1)];
    const dx = nx - x, dz = nz - z;
    const len = Math.hypot(dx, dz) || 1;
    const lx = dz / len, lz = -dx / len;
    const baseYaw = Math.atan2(dx, dz);
    for (let k = 0; k < 2; k++) {
      motoPlacements.push({
        x: x + lx * 17.8 + (dx / len) * (k * 1.2),
        z: z + lz * 17.8 + (dz / len) * (k * 1.2),
        yaw: baseYaw + Math.PI * 0.42 + (h01(i + k * 7) - 0.5) * 0.22,
        seed: 9000 + i * 5 + k,
      });
    }
    if (i % 18 === 0) {
      cafePlacements.push({
        x: x + lx * 19.6,
        z: z + lz * 19.6,
        yaw: baseYaw + Math.PI * 0.5,
        isRed: h01(i * 3.7) > 0.5,
      });
    }
  }

  // 3) Fallback tự động dọc 2 bên vỉa hè các phố cũ & phố thương mại nội đô (mái hiên kẻ sọc, biển vẫy dọc, biển báo QCVN, tủ điện!)
  const livelyStreets = ['Thái Nguyên', '2 Tháng 4', 'Lê Hồng Phong', 'Thống Nhất', 'Quang Trung', 'Yersin', 'Nguyễn Thiện Thuật', 'Lê Thánh Tôn', 'Hùng Vương'];
  const wideBoulevards = new Set(['Thái Nguyên', '2 Tháng 4', 'Lê Thánh Tôn', 'Lê Hồng Phong']);
  const shopStreets = new Set(['Nguyễn Thiện Thuật', 'Hùng Vương', 'Lê Thánh Tôn', 'Thái Nguyên', 'Quang Trung', '2 Tháng 4']);
  const rnAll = cityData?.road_names || {};
  let fbSeed = 20000;
  for (const stName of livelyStreets) {
    const segs = rnAll[stName];
    if (!Array.isArray(segs)) continue;
    const isWide = wideBoulevards.has(stName);
    const motoOff = isWide ? 11.4 : 7.4;
    const cafeOff = isWide ? 13.0 : 9.6;
    const awOff = isWide ? 13.2 : 9.9;
    const shopOff = isWide ? 12.6 : 9.2;
    const signOff = isWide ? 10.6 : 6.9;
    const cabOff = isWide ? 11.2 : 7.6;
    for (const poly of segs) {
      if (!Array.isArray(poly) || poly.length < 2) continue;
      let acc = 0;
      for (let j = 0; j < poly.length - 1; j++) {
        const [ax, az] = poly[j];
        const [bx, bz] = poly[j + 1];
        const dx = bx - ax, dz = bz - az;
        const len = Math.hypot(dx, dz);
        if (len < 6) continue;
        const rx = -dz / len, rz = dx / len;
        const yaw = Math.atan2(dx, dz);
        let d = (j === 0) ? 7 : (22 - acc);
        while (d <= len) {
          fbSeed++;
          const t = d / len;
          const cx = ax + dx * t, cz = az + dz * t;
          const onRiver = cz < -2050 && cz > -2580 && cx > -1100;
          const nearNga6 = Math.hypot(cx + 845.8, cz + 734.5) < 76;
          if (!onRiver && !nearNga6 && d > 9 && d < len - 9) {
            for (const side of [-1, 1]) {
              const r = h01(fbSeed * 3.7 + side * 1.9);
              const asymShift = (h01(fbSeed * 5.3 + side) - 0.5) * 6.5;
              const px = cx + (dx / len) * asymShift;
              const pz = cz + (dz / len) * asymShift;
              if (motoPlacements.length < 900 && r < 0.62) {
                const cnt = r < 0.28 ? 3 : 2;
                for (let k = 0; k < cnt; k++) {
                  motoPlacements.push({
                    x: px + rx * (side * motoOff) + (dx / len) * (k * 1.25),
                    z: pz + rz * (side * motoOff) + (dz / len) * (k * 1.25),
                    yaw: yaw + side * 1.08 + (h01(fbSeed * 7 + k) - 0.5) * 0.28,
                    seed: fbSeed * 11 + k,
                  });
                }
              }
              if (cafePlacements.length < 340 && r >= 0.42 && r < 0.86) {
                cafePlacements.push({
                  x: px + rx * (side * cafeOff),
                  z: pz + rz * (side * cafeOff),
                  yaw: yaw + (side > 0 ? Math.PI : 0) + (h01(fbSeed * 2.1 + side) - 0.5) * 0.2,
                  isRed: h01(fbSeed * 13 + side) > 0.48,
                });
              }
              if (awningPlacements.length < 280 && r > 0.55) {
                awningPlacements.push({
                  x: px + rx * (side * awOff),
                  z: pz + rz * (side * awOff),
                  yaw: yaw + (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5),
                  seed: fbSeed * 17 + side,
                });
              }
              if (shopStreets.has(stName) && vShopPlacements.length < 220 && r > 0.46 && r < 0.90) {
                vShopPlacements.push({
                  x: px + rx * (side * shopOff),
                  z: pz + rz * (side * shopOff),
                  yaw: yaw, // vuông góc mặt tiền để người lái dễ nhìn khi đi dọc phố!
                  slot: Math.floor(h01(fbSeed * 23 + side) * 8),
                });
              }
              if (qcvnPlacements.length < 180 && side === 1 && fbSeed % 4 === 0) {
                const slot = stName === '2 Tháng 4' ? 3 : (fbSeed % 3 === 0 ? 0 : 1);
                qcvnPlacements.push({
                  x: cx + rx * signOff,
                  z: cz + rz * signOff,
                  yaw,
                  slot,
                });
              }
              if (cabinetPlacements.length < 52 && side === -1 && fbSeed % 7 === 0) {
                cabinetPlacements.push({ x: cx - rx * cabOff, z: cz - rz * cabOff, yaw });
              }
            }
          }
          d += 22;
        }
        acc = len - (d - 22);
      }
    }
  }

  // Bỏ những món đặt lấn xuống lòng đường (xe cộ sẽ chạy xuyên qua). Số: khoảng cách tối thiểu tới mép đường.
  if (inRoad) for (const [list, m] of [[motoPlacements, 0.7], [cafePlacements, 1.1], [cabinetPlacements, 0.4], [hydrantPlacements, 0.2], [binPlacements, 0.3], [qcvnPlacements, 0.2], [awningPlacements, 1.2], [vShopPlacements, 0.6]]) {
    let n = 0;
    for (const p of list) if (inRoad(p.x, p.z) < -m) list[n++] = p;
    list.length = n;
  }

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const motoPalette = [0xc62828, 0xf1f5f9, 0x1e293b, 0x1d4ed8, 0x64748b, 0x0f766e, 0xd97706, 0x991b1b];

  // --- Xe máy đỗ: tay ga / xe số, chia ô, 2 mức chi tiết (src/vehicles_ai.js) ---
  const parked = motoPlacements.length
    ? buildParkedBikes({ parent: group, placements: motoPlacements, y: yPlaza, palette: motoPalette, layer: LAYER_MAIN_ONLY })
    : null;

  // --- Dựng InstancedMesh Bàn ghế nhựa quán cà phê / quán ăn ---
  if (cafePlacements.length) {
    const { tableGeo, stoolsGeo } = makeCafeSetGeos();
    const tableMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.36, metalness: 0.58 });
    const stoolMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
    const n = cafePlacements.length;
    const mTable = new THREE.InstancedMesh(tableGeo, tableMat, n);
    const mStools = new THREE.InstancedMesh(stoolsGeo, stoolMat, n);
    for (let i = 0; i < n; i++) {
      const c = cafePlacements[i];
      dummy.position.set(c.x, yPlaza, c.z);
      dummy.rotation.set(0, c.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mTable.setMatrixAt(i, dummy.matrix);
      mStools.setMatrixAt(i, dummy.matrix);
      col.setHex(c.isRed ? 0xc82333 : 0x1d63b8);
      mStools.setColorAt(i, col);
    }
    mTable.instanceMatrix.needsUpdate = true;
    mStools.instanceMatrix.needsUpdate = true;
    mStools.instanceColor.needsUpdate = true;
    for (const im of [mTable, mStools]) {
      im.castShadow = false;
      im.receiveShadow = true;
      im.layers.set(LAYER_MAIN_ONLY);
      group.add(im);
    }
  }

  // --- Dựng Mái hiên bạt KẺ SỌC đặc trưng VN có 2 cột chống ---
  if (awningPlacements.length) {
    const awTop = new THREE.BoxGeometry(4.4, 0.08, 1.85);
    awTop.rotateX(0.28);
    awTop.translate(0, 2.85, 0.65);
    const awPostL = new THREE.CylinderGeometry(0.032, 0.035, 2.68, 5);
    awPostL.translate(-2.05, 1.34, 1.48);
    const awPostR = new THREE.CylinderGeometry(0.032, 0.035, 2.68, 5);
    awPostR.translate(2.05, 1.34, 1.48);
    const awGeo = mergeGeometries([toNI(awTop), toNI(awPostL), toNI(awPostR)], false);
    const awMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: makeStripedAwningTex(), roughness: 0.72 });
    const awPalette = [0x0284c7, 0xdc2626, 0x16a34a, 0xea580c, 0x2563eb, 0x0d9488];
    const mAw = new THREE.InstancedMesh(awGeo, awMat, awningPlacements.length);
    for (let i = 0; i < awningPlacements.length; i++) {
      const a = awningPlacements[i];
      dummy.position.set(a.x, yPlaza, a.z);
      dummy.rotation.set(0, a.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mAw.setMatrixAt(i, dummy.matrix);
      col.setHex(awPalette[Math.floor(h01(a.seed) * awPalette.length)]);
      mAw.setColorAt(i, col);
    }
    mAw.instanceMatrix.needsUpdate = true;
    mAw.instanceColor.needsUpdate = true;
    mAw.castShadow = false;
    mAw.receiveShadow = true;
    mAw.layers.set(LAYER_MAIN_ONLY);
    group.add(mAw);
  }

  // --- Dựng Dải phân cách giữa đường Trần Phú ---
  const nightLampHeadMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.34, metalness: 0.32, emissive: 0xfff3d0, emissiveIntensity: 0 });
  const civicBannerTex = makeCivicBannerTex();
  const civicBannerMat = new THREE.MeshStandardMaterial({ map: civicBannerTex, roughness: 0.50, emissive: 0xfde047, emissiveMap: civicBannerTex, emissiveIntensity: 0, side: THREE.DoubleSide });

  const medianHeads = []; // vị trí chao đèn, cho lưới đèn (features/lights.js)
  if (medianLamps.length) {
    const { poleGeo, headGeo } = makeMedianDualLampGeos();
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xe6ebf0, roughness: 0.36, metalness: 0.38 });
    const mPoles = new THREE.InstancedMesh(poleGeo, poleMat, medianLamps.length);
    const mHeads = new THREE.InstancedMesh(headGeo, nightLampHeadMat, medianLamps.length);
    for (let i = 0; i < medianLamps.length; i++) {
      const ml = medianLamps[i];
      dummy.position.set(ml.x, yPlaza, ml.z);
      dummy.rotation.set(0, ml.yaw, 0); // tay vươn sang hai làn Đông–Tây
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mPoles.setMatrixAt(i, dummy.matrix);
      mHeads.setMatrixAt(i, dummy.matrix);
      for (const s of [-2.28, 2.28]) medianHeads.push(new THREE.Vector3(s, 9.3, 0).applyMatrix4(dummy.matrix));
    }
    mPoles.castShadow = false;
    mHeads.castShadow = false;
    mPoles.layers.set(LAYER_MAIN_ONLY);
    mHeads.layers.set(LAYER_MAIN_ONLY);
    group.add(mPoles, mHeads);
  }

  if (medianFlags.length) {
    const fL = new THREE.PlaneGeometry(0.95, 0.58);
    fL.rotateZ(0.42); fL.translate(-0.56, 3.85, 0);
    const fR = new THREE.PlaneGeometry(0.95, 0.58);
    fR.rotateZ(-0.42); fR.translate(0.56, 3.85, 0);
    const flagGeo = mergeGeometries([toNI(fL), toNI(fR)], false);
    const flagMat = new THREE.MeshStandardMaterial({ map: makeRedFlagTex(), roughness: 0.65, side: THREE.DoubleSide });
    const mFlags = new THREE.InstancedMesh(flagGeo, flagMat, medianFlags.length);
    for (let i = 0; i < medianFlags.length; i++) {
      const mf = medianFlags[i];
      dummy.position.set(mf.x, yPlaza, mf.z);
      dummy.rotation.set(0, mf.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mFlags.setMatrixAt(i, dummy.matrix);
    }
    mFlags.castShadow = false;
    mFlags.layers.set(LAYER_MAIN_ONLY);
    group.add(mFlags);
  }

  if (medianBanners.length) {
    // 2 mặt đọc xuôi trái→phải, dịch ra ngoài cột đèn (x = 0.74) kèm 2 tay đỡ ngang để cột KHÔNG che chữ!
    const bFront = new THREE.PlaneGeometry(0.95, 2.0);
    bFront.translate(0.74, 2.95, 0.04);
    const bBack = new THREE.PlaneGeometry(0.95, 2.0);
    bBack.rotateY(Math.PI);
    bBack.translate(0.74, 2.95, -0.04);
    const rodTop = new THREE.BoxGeometry(1.18, 0.04, 0.04); rodTop.translate(0.62, 3.97, 0);
    const rodBot = new THREE.BoxGeometry(1.18, 0.04, 0.04); rodBot.translate(0.62, 1.93, 0);
    const banGeo = mergeGeometries([toNI(bFront), toNI(bBack), toNI(rodTop), toNI(rodBot)], false);
    const mBan = new THREE.InstancedMesh(banGeo, civicBannerMat, medianBanners.length);
    for (let i = 0; i < medianBanners.length; i++) {
      const mb = medianBanners[i];
      dummy.position.set(mb.x, yPlaza, mb.z);
      dummy.rotation.set(0, mb.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mBan.setMatrixAt(i, dummy.matrix);
    }
    mBan.castShadow = false;
    mBan.layers.set(LAYER_MAIN_ONLY);
    group.add(mBan);
  }

  medianBeds.length = 0; // luống dải phân cách nay liền mạch theo đường (mục 7)
  if (medianBeds.length) {
    // Cụm cây bụi nhiệt đới & hoa vàng/hoa giấy botanical alpha-cutout trên dải cỏ OSM (bỏ khối cầu đa diện nhẵn!)
    const shParts = [];
    // luống dài 25 m trồng dày như hàng bông trang / chuỗi ngọc cắt tỉa thật, giữa hai cột đèn
    for (let ci = 0; ci < 27; ci++) {
      const sz = (ci - 13) * 0.94 + (h01(ci * 5.7) - 0.5) * 0.3;
      const sc = 0.62 + h01(ci * 3.3) * 0.34;
      for (let k = 0; k < 3; k++) {
        const card = new THREE.PlaneGeometry(1.45 * sc, 1.08 * sc).toNonIndexed();
        card.rotateX(-0.18 + (k - 1) * 0.14);
        card.rotateY((k * Math.PI) / 3 + ci * 0.55);
        card.translate((k - 1) * 0.12 + (h01(ci * 9.1) - 0.5) * 0.25, 0.10 + 0.42 * sc, sz);
        shParts.push(card);
      }
    }
    const shrubGeo = mergeGeometries(shParts, false);
    shParts.forEach((g) => g.dispose());
    const shrubMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: makeMedianShrubTex(),
      alphaTest: 0.40,
      side: THREE.DoubleSide,
      roughness: 0.82,
    });
    // viền bê tông thấp + đất trồng phủ cỏ (trước đây bụi cây như cắm thẳng lên nền gạch)
    const curbG = new THREE.BoxGeometry(1, 0.14, 25.6); curbG.translate(0, 0.07, 0);
    const soilG = new THREE.PlaneGeometry(0.86, 25.4, 1, 1); soilG.rotateX(-Math.PI / 2); soilG.translate(0, 0.146, 0);
    const mCurb = new THREE.InstancedMesh(curbG, new THREE.MeshStandardMaterial({ color: 0x8d8a82, roughness: 0.9 }), medianBeds.length);
    const mSoil = new THREE.InstancedMesh(soilG, new THREE.MeshStandardMaterial({ color: 0x2e3a1c, roughness: 0.97 }), medianBeds.length);
    medianBeds.forEach((b, i) => {
      dummy.position.set(b.x, yPlaza, b.z); dummy.rotation.set(0, b.yaw, 0); dummy.scale.set(Math.max(0.5, Math.min(1.5, b.w - 0.35)), 1, 1); dummy.updateMatrix();
      mCurb.setMatrixAt(i, dummy.matrix); mSoil.setMatrixAt(i, dummy.matrix);
    });
    for (const m of [mCurb, mSoil]) { m.receiveShadow = true; m.layers.set(LAYER_MAIN_ONLY); group.add(m); }
    const mShrub = new THREE.InstancedMesh(shrubGeo, shrubMat, medianBeds.length);
    for (let i = 0; i < medianBeds.length; i++) {
      const b = medianBeds[i];
      dummy.position.set(b.x, yPlaza, b.z);
      dummy.rotation.set(0, b.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mShrub.setMatrixAt(i, dummy.matrix);
      col.setHex(i % 3 === 0 ? 0xf3f7e8 : 0xe4f0e0);
      mShrub.setColorAt(i, col);
    }
    mShrub.receiveShadow = true;
    mShrub.instanceColor.needsUpdate = true;
    mShrub.userData.ignoreGTAO = true;
    mShrub.layers.set(LAYER_MAIN_ONLY);
    group.add(mShrub);
  }

  if (medianNoses.length) {
    const noseGeo = new THREE.CylinderGeometry(0.78, 0.80, 0.36, 12);
    noseGeo.scale(1.0, 1.0, 1.55);
    noseGeo.translate(0, 0.18, 0);
    const noseMat = new THREE.MeshStandardMaterial({ map: makeMedianNoseTex(), roughness: 0.65 });
    const mNose = new THREE.InstancedMesh(noseGeo, noseMat, medianNoses.length);
    const nPoleGeo = new THREE.CylinderGeometry(0.042, 0.048, 3.05, 6);
    nPoleGeo.translate(0, 1.525, 0);
    const mNosePole = new THREE.InstancedMesh(nPoleGeo, new THREE.MeshStandardMaterial({ color: 0xdce2e8, roughness: 0.42, metalness: 0.35 }), medianNoses.length);
    const discNoGeo = new THREE.CircleGeometry(0.38, 16);
    discNoGeo.translate(0, 2.74, 0.06);
    const discKrGeo = new THREE.CircleGeometry(0.38, 16);
    discKrGeo.translate(0, 1.94, 0.06);
    const mNo = new THREE.InstancedMesh(discNoGeo, new THREE.MeshStandardMaterial({ map: makeNoEntryTex(), roughness: 0.42, side: THREE.DoubleSide }), medianNoses.length);
    const mKr = new THREE.InstancedMesh(discKrGeo, new THREE.MeshStandardMaterial({ map: makeKeepRightTex(), roughness: 0.42, side: THREE.DoubleSide }), medianNoses.length);
    for (let i = 0; i < medianNoses.length; i++) {
      const mn = medianNoses[i];
      dummy.position.set(mn.x, yPlaza - 0.06, mn.z);
      dummy.rotation.set(0, mn.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mNose.setMatrixAt(i, dummy.matrix);
      mNosePole.setMatrixAt(i, dummy.matrix);
      mNo.setMatrixAt(i, dummy.matrix);
      mKr.setMatrixAt(i, dummy.matrix);
    }
    for (const im of [mNose, mNosePole, mNo, mKr]) {
      im.castShadow = false;
      im.layers.set(LAYER_MAIN_ONLY);
      group.add(im);
    }
  }

  // --- Dựng Biển báo giao thông QCVN 41:2019 trên cột sọc đỏ–trắng ---
  if (qcvnPlacements.length) {
    const rwPoleGeo = new THREE.CylinderGeometry(0.036, 0.042, 2.85, 6);
    rwPoleGeo.translate(0, 1.425, 0);
    const rwPoleMat = new THREE.MeshStandardMaterial({ map: makeRedWhitePoleTex(), roughness: 0.55 });
    const mRwPoles = new THREE.InstancedMesh(rwPoleGeo, rwPoleMat, qcvnPlacements.length);
    const qPos = [], qNor = [], qUv = [], qIdx = [];
    for (let i = 0; i < qcvnPlacements.length; i++) {
      const q = qcvnPlacements[i];
      dummy.position.set(q.x, yPlaza, q.z);
      dummy.rotation.set(0, q.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mRwPoles.setMatrixAt(i, dummy.matrix);
      const colSlot = q.slot % 2, rowSlot = Math.floor(q.slot / 2);
      const rect = { u0: colSlot * 0.5 + 0.01, u1: (colSlot + 1) * 0.5 - 0.01, v1: 1 - rowSlot * 0.5 - 0.01, v0: 1 - (rowSlot + 1) * 0.5 + 0.01 };
      pushDoubleQuad(qPos, qNor, qUv, qIdx, q.x, yPlaza + 2.52, q.z, q.yaw, 0.72, 0.72, rect);
    }
    const qGeo = new THREE.BufferGeometry();
    qGeo.setAttribute('position', new THREE.Float32BufferAttribute(qPos, 3));
    qGeo.setAttribute('normal', new THREE.Float32BufferAttribute(qNor, 3));
    qGeo.setAttribute('uv', new THREE.Float32BufferAttribute(qUv, 2));
    qGeo.setIndex(qIdx);
    qGeo.computeBoundingSphere();
    const qMesh = new THREE.Mesh(qGeo, new THREE.MeshStandardMaterial({ map: makeQcvnSignAtlas(), roughness: 0.42 }));
    mRwPoles.castShadow = false;
    qMesh.castShadow = false;
    mRwPoles.layers.set(LAYER_MAIN_ONLY);
    qMesh.layers.set(LAYER_MAIN_ONLY);
    group.add(mRwPoles, qMesh);
  }

  // --- Dựng Biển vẫy dọc shopfront vuông góc mặt tiền (1 draw call, phát sáng đêm!) ---
  const vShopTex = makeVerticalShopAtlas();
  const vShopMat = new THREE.MeshStandardMaterial({ map: vShopTex, roughness: 0.36, emissive: 0xffffff, emissiveMap: vShopTex, emissiveIntensity: 0 });
  if (vShopPlacements.length) {
    const vPos = [], vNor = [], vUv = [], vIdx = [];
    for (let i = 0; i < vShopPlacements.length; i++) {
      const v = vShopPlacements[i];
      const sc = v.slot % 4, sr = Math.floor(v.slot / 4);
      const rect = { u0: sc * 0.25 + 0.008, u1: (sc + 1) * 0.25 - 0.008, v1: 1 - sr * 0.5 - 0.01, v0: 1 - (sr + 1) * 0.5 + 0.01 };
      pushDoubleQuad(vPos, vNor, vUv, vIdx, v.x, yPlaza + 3.45, v.z, v.yaw, 0.72, 1.44, rect);
    }
    const vGeo = new THREE.BufferGeometry();
    vGeo.setAttribute('position', new THREE.Float32BufferAttribute(vPos, 3));
    vGeo.setAttribute('normal', new THREE.Float32BufferAttribute(vNor, 3));
    vGeo.setAttribute('uv', new THREE.Float32BufferAttribute(vUv, 2));
    vGeo.setIndex(vIdx);
    vGeo.computeBoundingSphere();
    const vMesh = new THREE.Mesh(vGeo, vShopMat);
    vMesh.name = 'NT_VerticalShopSigns';
    vMesh.castShadow = false;
    vMesh.layers.set(LAYER_MAIN_ONLY);
    group.add(vMesh);
  }

  // --- Tủ điện vỉa hè xám, Trụ cứu hỏa đỏ & Thùng rác công viên ---
  if (cabinetPlacements.length) {
    const cabGeo = new THREE.BoxGeometry(0.92, 1.38, 0.56);
    cabGeo.translate(0, 0.69, 0);
    const mCab = new THREE.InstancedMesh(cabGeo, new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.65, metalness: 0.25 }), cabinetPlacements.length);
    cabinetPlacements.forEach((c, i) => {
      dummy.position.set(c.x, yPlaza, c.z);
      dummy.rotation.set(0, c.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mCab.setMatrixAt(i, dummy.matrix);
    });
    mCab.castShadow = false; mCab.layers.set(LAYER_MAIN_ONLY);
    group.add(mCab);
  }

  if (hydrantPlacements.length) {
    const hydBase = new THREE.CylinderGeometry(0.11, 0.14, 0.72, 7);
    hydBase.translate(0, 0.36, 0);
    const hydCap = new THREE.SphereGeometry(0.13, 7, 5);
    hydCap.translate(0, 0.74, 0);
    const hydGeo = mergeGeometries([toNI(hydBase), toNI(hydCap)], false);
    const mHyd = new THREE.InstancedMesh(hydGeo, new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.48 }), hydrantPlacements.length);
    hydrantPlacements.forEach((h, i) => {
      dummy.position.set(h.x, yPlaza, h.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mHyd.setMatrixAt(i, dummy.matrix);
    });
    mHyd.castShadow = false; mHyd.layers.set(LAYER_MAIN_ONLY);
    group.add(mHyd);
  }

  if (binPlacements.length) {
    const binGeo = new THREE.CylinderGeometry(0.22, 0.19, 0.82, 8);
    binGeo.translate(0, 0.41, 0);
    const mBin = new THREE.InstancedMesh(binGeo, new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 }), binPlacements.length);
    binPlacements.forEach((b, i) => {
      dummy.position.set(b.x, yPlaza, b.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mBin.setMatrixAt(i, dummy.matrix);
    });
    mBin.castShadow = false; mBin.layers.set(LAYER_MAIN_ONLY);
    group.add(mBin);
  }

  // --- Cột điện bê tông ly tâm + ống cáp cam đứng + dây điện võng trên phố cũ Nha Trang ---
  const oldStreets = ['2 Tháng 4', 'Thái Nguyên', 'Lê Hồng Phong', 'Thống Nhất', 'Quang Trung', 'Yersin', 'Nguyễn Thiện Thuật'];
  const roadNames = cityData?.road_names || {};
  const poleList = [];
  const wireVerts = [];

  for (const sName of oldStreets) {
    const segs = roadNames[sName];
    if (!Array.isArray(segs)) continue;
    for (const poly of segs) {
      if (!Array.isArray(poly) || poly.length < 2) continue;
      const segPoles = [];
      let accum = 0;
      for (let j = 0; j < poly.length - 1; j++) {
        const [ax, az] = poly[j];
        const [bx, bz] = poly[j + 1];
        const dx = bx - ax, dz = bz - az;
        const len = Math.hypot(dx, dz);
        if (len < 2) continue;
        const rx = -dz / len, rz = dx / len;
        const yaw = Math.atan2(dx, dz);
        let d = (j === 0) ? 4 : (38 - accum);
        while (d <= len) {
          const t = d / len;
          const px = ax + dx * t + rx * 7.6;
          const pz = az + dz * t + rz * 7.6;
          const nearBeach = px > -115 && pz > -2100 && pz < 1500;
          const onRiver = pz < -2050 && pz > -2580 && px > -1100;
          if (!nearBeach && !onRiver && poleList.length < 360) {
            const pObj = { x: px, z: pz, yaw };
            poleList.push(pObj);
            segPoles.push(pObj);
          }
          d += 38;
        }
        accum = len - (d - 38);
      }
      for (let k = 0; k < segPoles.length - 1; k++) {
        const a = segPoles[k], b = segPoles[k + 1];
        const dist = Math.hypot(b.x - a.x, b.z - a.z);
        if (dist < 10 || dist > 56) continue;
        const wireHeights = [
          [6.85, -0.45, 0.72],
          [7.15,  0.35, 0.85],
          [7.48, -0.52, 0.56],
          [8.12,  0.0,  0.64],
          [8.12,  0.62, 0.70],
        ];
        const ca = Math.cos(a.yaw), sa = Math.sin(a.yaw);
        const cb = Math.cos(b.yaw), sb = Math.sin(b.yaw);
        for (const [wy, lat, sag] of wireHeights) {
          const x0 = a.x + ca * lat, z0 = a.z - sa * lat;
          const x1 = b.x + cb * lat, z1 = b.z - sb * lat;
          const steps = 6;
          for (let s = 0; s < steps; s++) {
            const u0 = s / steps, u1 = (s + 1) / steps;
            const y0 = yPlaza + wy - Math.sin(u0 * Math.PI) * sag;
            const y1 = yPlaza + wy - Math.sin(u1 * Math.PI) * sag;
            wireVerts.push(
              x0 + (x1 - x0) * u0, y0, z0 + (z1 - z0) * u0,
              x0 + (x1 - x0) * u1, y1, z0 + (z1 - z0) * u1
            );
          }
        }
      }
    }
  }

  if (poleList.length) {
    const poleGeo = makeUtilityPoleGeo();
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.88 });
    const mPoles = new THREE.InstancedMesh(poleGeo, poleMat, poleList.length);
    // Ống gân xoắn bảo vệ cáp viễn thông màu cam chạy dọc thân cột điện VN!
    const condGeo = new THREE.CylinderGeometry(0.036, 0.036, 5.2, 5);
    condGeo.translate(-0.145, 2.8, 0.08);
    const mConds = new THREE.InstancedMesh(condGeo, new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.62 }), poleList.length);
    for (let i = 0; i < poleList.length; i++) {
      const p = poleList[i];
      dummy.position.set(p.x, yPlaza, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mPoles.setMatrixAt(i, dummy.matrix);
      mConds.setMatrixAt(i, dummy.matrix);
    }
    mPoles.instanceMatrix.needsUpdate = true;
    mConds.instanceMatrix.needsUpdate = true;
    mPoles.castShadow = false;
    mConds.castShadow = false;
    mPoles.receiveShadow = true;
    mPoles.layers.set(LAYER_MAIN_ONLY);
    mConds.layers.set(LAYER_MAIN_ONLY);
    group.add(mPoles, mConds);
  }

  if (wireVerts.length) {
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3));
    const wMat = new THREE.LineBasicMaterial({ color: 0x1e242b, transparent: true, opacity: 0.78 });
    wMat.userData.keepBasic = true;
    const wires = new THREE.LineSegments(wGeo, wMat);
    wires.name = 'NT_OverheadWires';
    wires.layers.set(LAYER_MAIN_ONLY);
    group.add(wires);
  }

  // 6) 96 cụm dù bãi biển + ghế tắm nắng gom theo cụm khu nghỉ dưỡng ven vịnh Nha Trang (3 draw call!)
  const beachCount = 96;
  const umbCanopyGeo = new THREE.ConeGeometry(1.85, 0.72, 8); umbCanopyGeo.translate(0, 2.35, 0);
  const umbPoleGeo = new THREE.CylinderGeometry(0.055, 0.06, 2.4, 6); umbPoleGeo.translate(0, 1.2, 0);
  const lg1 = new THREE.BoxGeometry(0.66, 0.14, 1.85); lg1.translate(-0.98, 0.28, 0);
  const lg2 = new THREE.BoxGeometry(0.66, 0.14, 1.85); lg2.translate(0.98, 0.28, 0);
  const lg1b = new THREE.BoxGeometry(0.66, 0.12, 0.62); lg1b.rotateX(-0.48); lg1b.translate(-0.98, 0.48, -0.78);
  const lg2b = new THREE.BoxGeometry(0.66, 0.12, 0.62); lg2b.rotateX(-0.48); lg2b.translate(0.98, 0.48, -0.78);
  const loungerGeo = mergeGeometries([toNI(lg1), toNI(lg2), toNI(lg1b), toNI(lg2b)], false);

  const mUmb = new THREE.InstancedMesh(umbCanopyGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, side: THREE.DoubleSide }), beachCount);
  const mUmbPole = new THREE.InstancedMesh(umbPoleGeo, new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.65, metalness: 0.2 }), beachCount);
  const mLounger = new THREE.InstancedMesh(loungerGeo, new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.72 }), beachCount);
  const umbCols = [0x0284c7, 0xf1efe9, 0x0ea5e9, 0xd97706, 0xf8fafc, 0x0f766e];
  const uCol = new THREE.Color();
  for (let i = 0; i < beachCount; i++) {
    // Gom cụm theo nhóm 6 dù (2 hàng ngang) tập trung đẹp khu Quảng trường 2/4 & công viên biển
    const grp = Math.floor(i / 6);
    const inGrp = i % 6;
    const zBase = -720 + grp * 88;
    const z = zBase + (inGrp % 3) * 7.8 + (h01(i * 4.1) - 0.5) * 1.4;
    const waveC = Math.sin(z * 0.022) * 3.8 + Math.cos(z * 0.058) * 1.9;
    const baseCoastX = 36.0 + z * 0.138 + Math.max(0.0, z - 220.0) * 0.145 + Math.max(0.0, -450.0 - z) * 0.04 + waveC;
    const rowOff = Math.floor(inGrp / 3) * 6.5;
    const bx = baseCoastX + ((z > -80 && z < 210) ? 10.0 : 2.0) + rowOff + h01(i * 3.7) * 2.5;
    dummy.position.set(bx, 0.02, z);
    dummy.rotation.set(0, -0.14 + (h01(i * 7.1) - 0.5) * 0.20, 0);
    dummy.scale.setScalar(0.95 + h01(i * 5.3) * 0.16);
    dummy.updateMatrix();
    mUmb.setMatrixAt(i, dummy.matrix);
    mUmbPole.setMatrixAt(i, dummy.matrix);
    mLounger.setMatrixAt(i, dummy.matrix);
    uCol.setHex(umbCols[grp % umbCols.length]);
    mUmb.setColorAt(i, uCol);
  }
  mUmb.instanceMatrix.needsUpdate = true;
  mUmb.instanceColor.needsUpdate = true;
  mUmbPole.instanceMatrix.needsUpdate = true;
  mLounger.instanceMatrix.needsUpdate = true;
  mUmb.castShadow = false; mUmb.receiveShadow = true;
  mUmbPole.castShadow = false;
  mLounger.castShadow = false; mLounger.receiveShadow = true;
  mUmb.layers.set(LAYER_MAIN_ONLY);
  mUmbPole.layers.set(LAYER_MAIN_ONLY);
  mLounger.layers.set(LAYER_MAIN_ONLY);
  group.add(mUmb, mUmbPole, mLounger);

  // 6b) 14 tàu gỗ du lịch & thuyền đánh cá Nha Trang neo ngoài vịnh biển (2 draw call!)
  const boatCount = 14;
  const hull = new THREE.BoxGeometry(2.6, 1.15, 7.8); hull.translate(0, 0.35, 0);
  const bow = new THREE.ConeGeometry(1.45, 2.6, 4); bow.rotateY(Math.PI * 0.25); bow.rotateX(Math.PI * 0.5); bow.scale(0.92, 0.48, 1.0); bow.translate(0, 0.45, 4.9);
  const hullGeo = mergeGeometries([toNI(hull), toNI(bow)], false);
  const cab = new THREE.BoxGeometry(1.9, 1.35, 3.6); cab.translate(0, 1.55, -0.5);
  const roof = new THREE.BoxGeometry(2.3, 0.16, 4.4); roof.translate(0, 2.28, -0.3);
  const cabGeo = mergeGeometries([toNI(cab), toNI(roof)], false);
  const mBoatHull = new THREE.InstancedMesh(hullGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 }), boatCount);
  const mBoatCab = new THREE.InstancedMesh(cabGeo, new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.72 }), boatCount);
  const boatCols = [0x1d4ed8, 0x0284c7, 0x0f766e, 0xb91c1c, 0x1e3a5f];
  for (let i = 0; i < boatCount; i++) {
    const z = -620 + i * 86 + (h01(i * 8.3) - 0.5) * 35;
    const coastX = 72.0 + z * 0.138 + Math.max(0.0, z - 220.0) * 0.145 + Math.max(0.0, -450.0 - z) * 0.04;
    const bx = coastX + 68 + h01(i * 5.7) * 145;
    const sc = 0.85 + h01(i * 3.1) * 0.55;
    dummy.position.set(bx, -0.22, z);
    dummy.rotation.set(0, -0.4 + h01(i * 9.7) * 0.9, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    mBoatHull.setMatrixAt(i, dummy.matrix);
    mBoatCab.setMatrixAt(i, dummy.matrix);
    uCol.setHex(boatCols[i % boatCols.length]);
    mBoatHull.setColorAt(i, uCol);
  }
  mBoatHull.instanceMatrix.needsUpdate = true;
  mBoatHull.instanceColor.needsUpdate = true;
  mBoatCab.instanceMatrix.needsUpdate = true;
  mBoatHull.layers.set(LAYER_MAIN_ONLY);
  mBoatCab.layers.set(LAYER_MAIN_ONLY);
  group.add(mBoatHull, mBoatCab);

  // 7) Cụm bụi cây nhiệt đới tự nhiên (tụ cụm ngẫu nhiên, thay hàng khóm hoa đều 7 m!) + 64 nắp cống rãnh đường Trần Phú
  const drainPts = [];
  if (tpRoute.length > 4) {
    let dAcc = 0;
    for (let i = 1; i < tpRoute.length; i++) {
      const a = tpRoute[i - 1], b = tpRoute[i];
      if (a[1] < -2120 || b[1] < -2120) continue; // bỏ qua Cầu Trần Phú
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.5) continue;
      const lx = dz / len, lz = -dx / len; // trái = dải phân cách; phải (-lx,-lz) = bó vỉa biển
      const yaw = Math.atan2(dx, dz);
      // 64 nắp cống thoát nước gang sát bó vỉa phải đường Trần Phú
      let dt = dAcc;
      while (dt < len && drainPts.length < 64) {
        const u = dt / len;
        drainPts.push({ x: a[0] + dx * u - lx * 3.85, z: a[1] + dz * u - lz * 3.85, yaw });
        dt += 32.0;
      }
      dAcc = Math.max(0, dt - len);
    }
  }
  buildMedianPlanting(group, tpRoute, tpMed, inRoad, yPlaza);
  if (drainPts.length) {
    const drainTex = makeCanvasTex(64, 64, (ctx, w, h) => {
      ctx.fillStyle = '#262b31'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#0d1014';
      for (let x = 6; x < w - 6; x += 8) ctx.fillRect(x, 6, 4, h - 12);
      ctx.strokeStyle = '#475569'; ctx.lineWidth = 4; ctx.strokeRect(2, 2, w - 4, h - 4);
    });
    const dGeo = new THREE.PlaneGeometry(0.46, 0.72); dGeo.rotateX(-Math.PI * 0.5);
    const mDrain = new THREE.InstancedMesh(dGeo, new THREE.MeshStandardMaterial({ map: drainTex, roughness: 0.65, metalness: 0.45, polygonOffset: true, polygonOffsetFactor: -2 }), drainPts.length);
    for (let i = 0; i < drainPts.length; i++) {
      dummy.position.set(drainPts[i].x, 0.012, drainPts[i].z);
      dummy.rotation.set(0, drainPts[i].yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mDrain.setMatrixAt(i, dummy.matrix);
    }
    mDrain.instanceMatrix.needsUpdate = true;
    mDrain.receiveShadow = true;
    mDrain.layers.set(LAYER_MAIN_ONLY);
    group.add(mDrain);
  }

  return {
    group,
    update(camPos) { parked?.update(camPos); },
    night: { medianHeads, cafes: cafePlacements },
    stats: {
      motos: motoPlacements.length,
      cafeSets: cafePlacements.length,
      medianLamps: medianLamps.length,
      qcvnSigns: qcvnPlacements.length,
      verticalShopSigns: vShopPlacements.length,
      utilityPoles: poleList.length,
      wireSegs: wireVerts.length / 6,
      beachSets: beachCount,
      bayBoats: boatCount,
      stormDrains: drainPts.length,
      drainPoints: drainPts, // vị trí nắp cống, cho vật lý mặt đường
    },
    setNight(isNight) {
      nightLampHeadMat.emissiveIntensity = isNight ? 2.4 : 0;
      vShopMat.emissiveIntensity = isNight ? 0.85 : 0;
      civicBannerMat.emissiveIntensity = isNight ? 0.22 : 0;
    },
  };
}
