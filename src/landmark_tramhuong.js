import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAYER_MAIN_ONLY } from './city_nt.js?v=20261220audit1';

// Khu vực Tháp Trầm Hương & Quảng trường 2/4 Nha Trang — Bản nâng cấp hậu kiểm định độc lập:
// - Tháp Trầm Hương (tram_huong.glb v5 1:1 mét): 5 cánh sen mở vai đón vòm kính nhọn Gothic, búp sen cao kiêu hãnh,
//   kính xanh sapphire sâu chuẩn không gian tuyến tính (linear-space), đố thép tối mảnh, sóng đá cuộn 3 tầng sắc cạnh,
//   ban đêm hắt sáng chuyển sắc bằng shader trực tiếp trên cánh tháp (xoá hoàn toàn khối nón cắt xuyên cánh!).
// - Sân tháp: đá granite xám than mịn (giảm nhiễu caro), 5 lối nan quạt gọn hẹp căn chuẩn 5 cửa,
//   5 thảm cỏ tam giác/hình thang LỚN bo viền đá ôm quanh 5 cụm sóng.
// - Tiền sảnh phía Nam: lấp kín hoàn toàn khoảng cỏ trống 13 m bằng bãi gạch hồng liền mạch & thảm cỏ tối gọn quanh
//   2 cổng vòm trắng mảnh nhiều nhịp vươn cong, sàn gỗ tếch ghép ván, chữ nổi 3D "WELCOME TO NHA TRANG" vừa khít bệ cây.
// - Quảng trường 2/4: sửa triệt để lỗi giãn dọc 2,20× (hình tròn, sao 4 cánh & hình thoi chuẩn tỉ lệ 1:1 theo mét!),
//   nền hồng đất nung trầm đúng ảnh flycam @dinhlove79, bỏ 20 cây nấm sai thực tế dọc hai bên quảng trường.
// - Công viên phía Bắc: nền cỏ ô-liu tối tự nhiên, 4 lối dạo xám sáng hướng tâm, đài phun nước sẫm màu có tia nước,
//   cây tán lá nhiều lớp có texture đốm lá tự nhiên & 10 cây dừa nghiêng vươn ra mép cát với tàu lá dừa răng cưa alpha-cutout.

function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function makeCanvasTex(w, h, drawFn, repeatX = 1, repeatY = 1) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  return tex;
}

function paintGraniteNoise(ctx, w, h, tileX = 16, tileY = 16, alphaVar = 0.028, seamAlpha = 0.11) {
  for (let y = 0; y < h; y += tileY) {
    for (let x = 0; x < w; x += tileX) {
      const n = hash2(x * 0.37, y * 0.53) - 0.5;
      ctx.fillStyle = n > 0
        ? `rgba(255,255,255,${(n * alphaVar * 2).toFixed(3)})`
        : `rgba(18,22,28,${(-n * alphaVar * 2).toFixed(3)})`;
      ctx.fillRect(x, y, tileX, tileY);
    }
  }
  const nSpecks = Math.min(28000, Math.floor((w * h) / 64));
  for (let i = 0; i < nSpecks; i++) {
    const sx = hash2(i, 1.3) * w;
    const sy = hash2(i, 7.9) * h;
    ctx.fillStyle = hash2(i, 3.1) > 0.5 ? 'rgba(255,255,255,0.036)' : 'rgba(18,22,28,0.042)';
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.strokeStyle = `rgba(34, 40, 48, ${seamAlpha})`;
  ctx.lineWidth = 1;
  for (let i = 0; i <= w; i += tileX) {
    ctx.beginPath(); ctx.moveTo(i + 0.5, 0); ctx.lineTo(i + 0.5, h); ctx.stroke();
  }
  for (let j = 0; j <= h; j += tileY) {
    ctx.beginPath(); ctx.moveTo(0, j + 0.5); ctx.lineTo(w, j + 0.5); ctx.stroke();
  }
}

// Nền sân đá granite xám than mịn quanh Tháp Trầm Hương với 5 lối vào xám sáng gọn gàng căn thẳng vào 5 cửa
function makeTowerTerraceTex(thYaw = 0.138) {
  return makeCanvasTex(1024, 1024, (ctx, w, h) => {
    const cx = w * 0.5, cy = h * 0.5;
    ctx.fillStyle = '#505962';
    ctx.fillRect(0, 0, w, h);
    paintGraniteNoise(ctx, w, h, 14, 14, 0.024, 0.12);

    const wingOff = (26.0 * Math.PI) / 180.0;
    for (let i = 0; i < 5; i++) {
      const worldAng = wingOff + Math.PI / 5 + (i / 5) * Math.PI * 2;
      const canvasAng = worldAng + thYaw;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(canvasAng);
      const grad = ctx.createLinearGradient(85, 0, 470, 0);
      grad.addColorStop(0, '#c2c7cc');
      grad.addColorStop(1, '#adb4bc');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(95, -24);
      ctx.lineTo(476, -52);
      ctx.lineTo(476, 52);
      ctx.lineTo(95, 24);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(46,54,62,0.32)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(52,58,66,0.14)';
      ctx.lineWidth = 1.2;
      for (let d = 130; d < 465; d += 26) {
        const hw = 24 + ((d - 95) / 381) * 28;
        ctx.beginPath(); ctx.moveTo(d, -hw); ctx.lineTo(d, hw); ctx.stroke();
      }
      ctx.restore();
    }

    // Vòng đá granite sáng ôm sát bệ chân tháp
    ctx.fillStyle = '#c0c5ca';
    ctx.beginPath();
    ctx.arc(cx, cy, 242, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 242, 0, Math.PI * 2);
    ctx.clip();
    paintGraniteNoise(ctx, w, h, 14, 14, 0.022, 0.10);
    ctx.restore();
    ctx.strokeStyle = '#3f4750';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Viền bo đá sáng quanh mép sân tháp
    ctx.strokeStyle = '#d0d5d9';
    ctx.lineWidth = 16;
    ctx.strokeRect(8, 8, w - 16, h - 16);
  });
}

// Bề mặt đá granite hồng đất nung trầm dùng riêng cho bãi tiền sảnh nối liền Quảng trường 2/4
function makeTerracottaApronTex() {
  return makeCanvasTex(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#b87a74';
    ctx.fillRect(0, 0, w, h);
    paintGraniteNoise(ctx, w, h, 16, 16, 0.032, 0.11);
  }, 2, 1);
}

// Ván gỗ tếch nâu ấm cho sàn quan sát trung tâm trước Tháp Trầm Hương
function makeTeakDeckTex() {
  return makeCanvasTex(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#7c5538';
    ctx.fillRect(0, 0, w, h);
    const plankH = 16;
    for (let y = 0; y < h; y += plankH) {
      const row = y / plankH;
      const v = (hash2(row, 2.7) - 0.5) * 24;
      const r = Math.min(255, Math.max(0, 134 + v));
      const g = Math.min(255, Math.max(0, 92 + v * 0.72));
      const b = Math.min(255, Math.max(0, 60 + v * 0.55));
      ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
      ctx.fillRect(0, y + 1, w, plankH - 2);
      ctx.strokeStyle = 'rgba(58,34,18,0.16)';
      ctx.lineWidth = 1;
      for (let s = 0; s < 3; s++) {
        const sy = y + 3 + s * 4 + hash2(row, s) * 2;
        ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(w, sy + (hash2(s, row) - 0.5) * 2); ctx.stroke();
      }
      const offset = (row % 3) * 170 + 70;
      ctx.fillStyle = 'rgba(34,20,10,0.48)';
      ctx.fillRect(offset % w, y, 2, plankH);
      ctx.fillRect((offset + 256) % w, y, 2, plankH);
      ctx.fillStyle = 'rgba(32,18,10,0.52)';
      ctx.fillRect(0, y, w, 1.5);
    }
  }, 3, 2);
}

// Bề mặt hàng rào cây xanh cắt tỉa (boxwood hedge) & thảm cỏ tự nhiên
function makeHedgeTex(rx = 5, ry = 1, base = '#20441f', c1 = '#163316', c2 = '#285626', c3 = '#376f2f') {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 3600; i++) {
      const x = hash2(i, 1.7) * w;
      const y = hash2(i, 9.1) * h;
      const r = 2 + hash2(i, 4.3) * 4.2;
      const tone = hash2(i, 6.2);
      ctx.fillStyle = tone < 0.36 ? c1 : (tone < 0.72 ? c2 : c3);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }, rx, ry);
}

// Texture đốm lá nhiệt đới phủ lên tán cây để bỏ hoàn toàn cảm giác hình khối đất nặn trơn láng
function makeFoliageTex() {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#c8d4c2';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2400; i++) {
      const x = hash2(i, 2.3) * w;
      const y = hash2(i, 5.7) * h;
      const rx = 4 + hash2(i, 8.1) * 7;
      const ry = 2.5 + hash2(i, 3.9) * 4.5;
      const ang = hash2(i, 1.1) * Math.PI;
      const t = hash2(i, 4.7);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.fillStyle = t < 0.34 ? '#788e6e' : (t < 0.70 ? '#a9bc9f' : '#d8e6cc');
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }, 2, 2);
}

// Tàu lá dừa răng cưa alpha-cutout chân thực (pinnate coconut frond)
function makePalmFrondTex() {
  return makeCanvasTex(256, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cy = h * 0.5;
    // Sống lá giữa
    ctx.strokeStyle = '#4e7a34';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(w - 4, cy);
    ctx.stroke();
    // Các lá chét răng cưa mảnh tỏa hai bên
    const nLeaf = 26;
    for (let i = 0; i < nLeaf; i++) {
      const u = i / (nLeaf - 1);
      const x0 = 6 + u * (w - 14);
      const len = (h * 0.46) * Math.sin(u * Math.PI * 0.92 + 0.12) * (1.0 - 0.18 * u);
      const tilt = 10 + u * 20;
      for (const s of [-1, 1]) {
        const shade = (i % 3 === 0) ? '#255a24' : ((i % 3 === 1) ? '#32702c' : '#3d8233');
        ctx.fillStyle = shade;
        ctx.beginPath();
        ctx.moveTo(x0, cy + s * 1.5);
        ctx.quadraticCurveTo(x0 + tilt * 0.45, cy + s * len * 0.62, x0 + tilt, cy + s * len);
        ctx.quadraticCurveTo(x0 + tilt * 0.25 + 4, cy + s * len * 0.45, x0 + 5.5, cy + s * 1.5);
        ctx.closePath();
        ctx.fill();
      }
    }
  });
}

// Quảng trường 2/4 — SỬA TRIỆT ĐỂ lỗi giãn dọc 2,20×! Tính đúng pxX, pxY theo kích thước thật 45,0 m × 198,0 m
function makeRealSquare24Tex(worldW = 45.0, worldH = 198.0) {
  return makeCanvasTex(1024, 2048, (ctx, w, h) => {
    const pxX = w / worldW; // ~22.756 px/m
    const pxY = h / worldH; // ~10.343 px/m

    ctx.fillStyle = '#b87a74';
    ctx.fillRect(0, 0, w, h);
    paintGraniteNoise(ctx, w, h, Math.max(8, Math.round(1.6 * pxX)), Math.max(8, Math.round(1.6 * pxY)), 0.032, 0.11);

    // Kích thước hình học chuẩn theo MÉT THẬT (tròn 100% tròn, thoi 100% vuông xoay 45°!)
    const sideWalkW = 1.4;
    const bandM = 2.4;
    const wingM = 8.4; // hai dải hồng đất nung hai bên
    const innerM = worldW - 2 * wingM - 2 * bandM; // 23.4 m cho ô hoa văn trung tâm!
    const colLeftX = wingM * pxX;
    const colRightX = (worldW - wingM - bandM) * pxX;
    const bandWpx = bandM * pxX;
    const bandHpx = bandM * pxY;

    const topApronM = 18.0; // khoảng sân hồng đất nung rộng đón ngay trước WELCOME TO NHA TRANG & 2 cột đèn pha
    const bayM = innerM;    // ô vuông 23.4 × 23.4 m chuẩn tỉ lệ 1:1!
    const nBays = 6;        // 18 + 6 * (2.4 + 23.4) + 2.4 = 175.2 m (còn sân khấu phía Nam!)

    // 2 dải đá xám sáng chạy dọc
    ctx.fillStyle = '#dcded9';
    ctx.fillRect(colLeftX, topApronM * pxY, bandWpx, (nBays * (bayM + bandM) + bandM) * pxY);
    ctx.fillRect(colRightX, topApronM * pxY, bandWpx, (nBays * (bayM + bandM) + bandM) * pxY);

    // Các dải đá xám sáng chạy ngang chia 6 ô hoa văn vuông chuẩn
    for (let b = 0; b <= nBays; b++) {
      const yM = topApronM + b * (bayM + bandM);
      ctx.fillStyle = '#dcded9';
      ctx.fillRect(sideWalkW * pxX, yM * pxY, (worldW - 2 * sideWalkW) * pxX, bandHpx);
    }

    // 6 hoa văn ngôi sao 4 cánh cong trên nền HỒNG ĐẤT NUNG TRẦM (khớp ảnh @dinhlove79!)
    const midX = w * 0.5;
    for (let b = 0; b < nBays; b++) {
      const bayTopM = topApronM + b * (bayM + bandM) + bandM;
      const midYM = bayTopM + bayM * 0.5;
      const midY = midYM * pxY;

      // Nền hồng đất nung ấm áp bên trong ô (KHÔNG còn nền trắng xoá!)
      ctx.fillStyle = '#ba7c77';
      ctx.fillRect(colLeftX + bandWpx, bayTopM * pxY, innerM * pxX, bayM * pxY);

      // 4 cánh sao cong xám ghi (1:1 theo mét -> đối xứng hoàn hảo!)
      const rStarM = bayM * 0.455;
      const rx = rStarM * pxX;
      const ry = rStarM * pxY;

      ctx.save();
      ctx.translate(midX, midY);

      ctx.fillStyle = '#9aa1a8';
      ctx.strokeStyle = '#3d444c';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-rx, -ry);
      ctx.quadraticCurveTo(0, -ry * 0.36, rx, -ry);
      ctx.quadraticCurveTo(rx * 0.36, 0, rx, ry);
      ctx.quadraticCurveTo(0, ry * 0.36, -rx, ry);
      ctx.quadraticCurveTo(-rx * 0.36, 0, -rx, -ry);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Vòng tròn mảnh chuẩn 1:1 bao 4 cánh sao
      const rCircM = bayM * 0.39;
      ctx.strokeStyle = '#4a515a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, rCircM * pxX, rCircM * pxY, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Hình thoi/vuông xoay 45° màu vàng cát ấm chuẩn 1:1 ở tâm!
      const dmM = bayM * 0.255;
      ctx.fillStyle = '#c9a374';
      ctx.strokeStyle = '#5a4a3c';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(0, -dmM * pxY);
      ctx.lineTo(dmM * pxX, 0);
      ctx.lineTo(0, dmM * pxY);
      ctx.lineTo(-dmM * pxX, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    // Lối dạo lát đá xám sáng chạy dọc 2 mép ngoài sân quảng trường
    ctx.fillStyle = '#d2d5d1';
    ctx.fillRect(0, 0, sideWalkW * pxX, h);
    ctx.fillRect((worldW - sideWalkW) * pxX, 0, sideWalkW * pxX, h);
  });
}

// Dựng chữ nổi 3D vừa khít bên trong bệ cây xanh (không bị tràn hai đầu!)
function add3DBlockText(batcher, matFace, matBack, text, centerX, baseY, centerZ, yaw, letterH = 0.72, depth = 0.20, strokeW = 0.105) {
  const GLYPHS = {
    A: [[0.04, 0, 0.48, 0.98], [0.96, 0, 0.52, 0.98], [0.24, 0.38, 0.76, 0.38]],
    C: [[0.14, 0.05, 0.88, 0.05], [0.14, 0.95, 0.88, 0.95], [0.08, 0.10, 0.08, 0.90]],
    E: [[0.10, 0.02, 0.10, 0.98], [0.10, 0.95, 0.88, 0.95], [0.10, 0.50, 0.74, 0.50], [0.10, 0.05, 0.88, 0.05]],
    G: [[0.14, 0.05, 0.88, 0.05], [0.14, 0.95, 0.88, 0.95], [0.08, 0.10, 0.08, 0.90], [0.90, 0.06, 0.90, 0.48], [0.54, 0.46, 0.90, 0.46]],
    H: [[0.10, 0.02, 0.10, 0.98], [0.90, 0.02, 0.90, 0.98], [0.10, 0.50, 0.90, 0.50]],
    L: [[0.10, 0.02, 0.10, 0.98], [0.10, 0.05, 0.90, 0.05]],
    M: [[0.08, 0.02, 0.08, 0.98], [0.92, 0.02, 0.92, 0.98], [0.10, 0.94, 0.50, 0.30], [0.90, 0.94, 0.50, 0.30]],
    N: [[0.10, 0.02, 0.10, 0.98], [0.90, 0.02, 0.90, 0.98], [0.14, 0.92, 0.86, 0.08]],
    O: [[0.14, 0.05, 0.86, 0.05], [0.14, 0.95, 0.86, 0.95], [0.10, 0.10, 0.10, 0.90], [0.90, 0.10, 0.90, 0.90]],
    R: [[0.10, 0.02, 0.10, 0.98], [0.10, 0.95, 0.84, 0.95], [0.84, 0.52, 0.84, 0.92], [0.10, 0.50, 0.82, 0.50], [0.46, 0.46, 0.88, 0.04]],
    T: [[0.04, 0.95, 0.96, 0.95], [0.50, 0.02, 0.50, 0.94]],
    W: [[0.04, 0.96, 0.24, 0.04], [0.24, 0.04, 0.50, 0.62], [0.50, 0.62, 0.76, 0.04], [0.76, 0.04, 0.96, 0.96]],
  };
  const charW = letterH * 0.60;
  const gap = letterH * 0.22;
  const spaceW = letterH * 0.42;
  let totalW = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    totalW += (ch === ' ' ? spaceW : charW) + (i < text.length - 1 ? gap : 0);
  }
  const cs = Math.cos(yaw), ss = Math.sin(yaw);
  let cursor = -totalW * 0.5;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === ' ') {
      cursor += spaceW + gap;
      continue;
    }
    const segs = GLYPHS[ch];
    if (segs) {
      for (const [x0, y0, x1, y1] of segs) {
        const lx0 = cursor + x0 * charW;
        const lx1 = cursor + x1 * charW;
        const ly0 = y0 * letterH;
        const ly1 = y1 * letterH;
        const dx = lx1 - lx0, dy = ly1 - ly0;
        const len = Math.hypot(dx, dy) + strokeW * 0.28;
        const mx = (lx0 + lx1) * 0.5;
        const my = (ly0 + ly1) * 0.5;
        const angZ = Math.atan2(dy, dx);
        const wx = centerX + mx * cs;
        const wz = centerZ - mx * ss;
        const bx = wx - ss * 0.048;
        const bz = wz - cs * 0.048;
        batcher.add(matBack, new THREE.BoxGeometry(len + 0.036, strokeW + 0.036, depth * 0.92), bx, baseY + my, bz, 0, yaw, angZ, 1, 1, 1, false);
        batcher.add(matFace, new THREE.BoxGeometry(len, strokeW, depth * 0.62), wx + ss * 0.025, baseY + my, wz + cs * 0.025, 0, yaw, angZ, 1, 1, 1, true);
      }
    }
    cursor += charW + gap;
  }
}

function makeVietnamFlagTex() {
  return makeCanvasTex(512, 342, (ctx, w, h) => {
    ctx.fillStyle = '#da251d';
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0.0, 'rgba(0,0,0,0.12)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.08)');
    g.addColorStop(0.7, 'rgba(0,0,0,0.08)');
    g.addColorStop(1.0, 'rgba(255,255,255,0.05)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const cx = w * 0.5, cy = h * 0.5, R = h * 0.30, r = R * 0.382;
    ctx.fillStyle = '#ffff00';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI * 0.5 + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? R : r;
      const x = cx + Math.cos(a) * rad;
      const y = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  });
}

function makeStageLedTex() {
  return makeCanvasTex(1024, 384, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0.0, '#7f1d1d');
    bg.addColorStop(0.5, '#b91c1c');
    bg.addColorStop(1.0, '#7f1d1d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fde047';
    ctx.font = '800 54px "Segoe UI", Arial, sans-serif';
    ctx.fillText('QUẢNG TRƯỜNG 2/4 • NHA TRANG', w * 0.5, h * 0.38);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 34px "Segoe UI", Arial, sans-serif';
    ctx.fillText('CHÀO MỪNG ĐẾN VỚI THÀNH PHỐ BIỂN KHÁNH HÒA', w * 0.5, h * 0.68);
  });
}

// Quầng đèn mềm tự nhiên (tắt mượt theo bình phương bán kính, không còn vầng vàng chói kiểu trứng ốp la!)
function makeSoftPoolTex() {
  return makeCanvasTex(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0.0, 'rgba(255, 228, 175, 0.55)');
    g.addColorStop(0.32, 'rgba(255, 214, 148, 0.28)');
    g.addColorStop(0.68, 'rgba(255, 198, 126, 0.08)');
    g.addColorStop(1.0, 'rgba(255, 185, 110, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

// Vòm bê tông trắng thanh thoát nhiều nhịp (bỏ khối hầm chữ U thô dày!)
function makeSlimArchGeo(outerR, innerR, legH, depth) {
  const shape = new THREE.Shape();
  shape.moveTo(-outerR, 0);
  shape.lineTo(-outerR, legH);
  shape.absarc(0, legH, outerR, Math.PI, 0, true);
  shape.lineTo(outerR, 0);
  shape.lineTo(innerR, 0);
  shape.lineTo(innerR, legH);
  shape.absarc(0, legH, innerR, 0, Math.PI, false);
  shape.lineTo(-innerR, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
    curveSegments: 24,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

// Khối thảm cỏ hình thang/tam giác cong lớn ôm quanh bệ sóng Tháp Trầm Hương
function makeWedgePlanterGeo(rIn, rOut, halfAng, height, segs = 12) {
  const shape = new THREE.Shape();
  for (let i = 0; i <= segs; i++) {
    const a = -halfAng + (i / segs) * (halfAng * 2);
    const x = Math.cos(a) * rOut;
    const y = Math.sin(a) * rOut;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const a = -halfAng + (i / segs) * (halfAng * 2);
    shape.lineTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 10 });
  geo.rotateX(Math.PI * 0.5); // xoay vào mặt phẳng XZ: (x, y, z) -> (x, -z, y) -> đáy trên ở y=0
  geo.translate(0, height, 0);
  return geo;
}

function makeBatcher() {
  const map = new Map();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  return {
    add(mat, geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, castShadow = true) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) {
        g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      }
      e.set(rx, ry, rz, 'YXZ');
      q.setFromEuler(e);
      p.set(x, y, z);
      s.set(sx, sy, sz);
      m.compose(p, q, s);
      g.applyMatrix4(m);
      geo.dispose();
      let b = map.get(mat);
      if (!b) { b = { geos: [], castShadow: false }; map.set(mat, b); }
      if (castShadow) b.castShadow = true;
      b.geos.push(g);
    },
    addBox(mat, w, h, d, x, y, z, ry = 0, castShadow = true) {
      this.add(mat, new THREE.BoxGeometry(w, h, d), x, y, z, 0, ry, 0, 1, 1, 1, castShadow);
    },
    build(parent, name) {
      const grp = new THREE.Group();
      grp.name = name;
      let draws = 0;
      for (const [mat, b] of map) {
        if (!b.geos.length) continue;
        const merged = mergeGeometries(b.geos, false);
        b.geos.forEach((g) => g.dispose());
        if (!merged) continue;
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = b.castShadow;
        mesh.receiveShadow = true;
        grp.add(mesh);
        draws++;
      }
      parent.add(grp);
      return { grp, draws };
    },
  };
}

export function buildTramHuongSquare({ RAPIER, world, parent, thRoot, thX = 0, thZ = 0, yPlaza = 0.15 }) {
  const group = new THREE.Group();
  group.name = 'NT_TramHuong_And_Square24';
  parent.add(group);

  const createdTextures = [];
  const createdMaterials = [];
  const trackTex = (t) => { createdTextures.push(t); return t; };
  const trackMat = (m) => { createdMaterials.push(m); return m; };

  const addFixedBox = (cx, cy, cz, hx, hy, hz, yaw = 0) => {
    if (!RAPIER || !world) return;
    const rb = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(cx, cy, cz)
        .setRotation({ x: 0, y: Math.sin(yaw * 0.5), z: 0, w: Math.cos(yaw * 0.5) })
    );
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(0.85), rb);
  };
  const addFixedCyl = (cx, cy, cz, hh, r) => {
    if (!RAPIER || !world) return;
    const rb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx, cy, cz));
    world.createCollider(RAPIER.ColliderDesc.cylinder(hh, r).setFriction(0.85), rb);
  };

  // 1) Vật liệu PBR chuẩn linear-space cho Tháp Trầm Hương v5 (kính xanh sapphire sâu, hắt sáng chuyển sắc ban đêm!)
  const thNightU = { value: 0.0 };
  const makeCobaltGlassMat = (isPhysical, emitScale) => {
    const cls = isPhysical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
    const opts = isPhysical
      ? { color: 0x052855, metalness: 0.45, roughness: 0.06, reflectivity: 1.0, clearcoat: 1.0, clearcoatRoughness: 0.06, side: THREE.DoubleSide }
      : { color: 0x083468, metalness: 0.38, roughness: 0.08, side: THREE.DoubleSide };
    const m = trackMat(new cls(opts));
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uThNight = thNightU;
      sh.uniforms.uThEmit = { value: emitScale };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vThWPos;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvThWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uThNight;\nuniform float uThEmit;\nvarying vec3 vThWPos;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float _h = clamp((vThWPos.y - 0.8) / 26.0, 0.0, 1.0);
          float _ang = atan(vThWPos.z, vThWPos.x);
          // Giá trị màu TUYẾN TÍNH chuẩn (linear) để ra sắc xanh sapphire-navy sâu như ảnh @dinhlove79!
          vec3 _deep = vec3(0.003, 0.015, 0.068);
          vec3 _sky  = vec3(0.011, 0.056, 0.175);
          diffuseColor.rgb = mix(_deep, _sky, smoothstep(0.0, 0.90, _h));
          // Mặt nạ dải tối ngang giữa các sàn để ban đêm vẫn đọc rõ kính từng tầng (không bị bệt kem phẳng!)
          float _fy = fract((vThWPos.y - 0.65) / 3.40);
          float _band = smoothstep(0.16, 0.28, _fy) * (1.0 - smoothstep(0.74, 0.86, _fy));
          float _roomVar = 0.55 + 0.45 * sin(floor((vThWPos.y - 0.65) / 3.40) * 2.3 + _ang * 5.0);
          float _litMask = mix(_band, 0.85, step(17.8, vThWPos.y));`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          totalEmissiveRadiance += vec3(1.0, 0.72, 0.28) * _litMask * _roomVar * uThEmit * uThNight;`
        );
    };
    m.customProgramCacheKey = () => isPhysical ? 'ntTramHuongGlassPhysV3' : 'ntTramHuongGlassStdV3';
    return m;
  };

  // Shader hắt sáng kiến trúc chuyển sắc từ chân lên đỉnh cho cánh sen & sóng đá (thay thế hoàn toàn 5 khối nón cắt xuyên!)
  const makeGradientTowerStucco = (hexColor, roughness, gradStrength = 0.16, cacheKey = 'ntThStuccoW') => {
    const m = trackMat(new THREE.MeshStandardMaterial({
      color: hexColor,
      roughness,
      metalness: 0.03,
      side: THREE.DoubleSide,
      shadowSide: THREE.FrontSide,
    }));
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uThNight = thNightU;
      sh.uniforms.uGradStr = { value: gradStrength };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vThWPos;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvThWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uThNight;\nuniform float uGradStr;\nvarying vec3 vThWPos;')
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          float _up = uThNight * (0.025 + uGradStr * exp(-max(0.0, vThWPos.y - 0.5) * 0.125));
          totalEmissiveRadiance += vec3(1.0, 0.78, 0.44) * _up;`
        );
    };
    m.customProgramCacheKey = () => cacheKey;
    return m;
  };

  const matTowerWhite = makeGradientTowerStucco(0xf7f5f0, 0.46, 0.15, 'ntThStuccoWhiteV3');
  const matTowerWave = makeGradientTowerStucco(0xf0e9da, 0.56, 0.18, 'ntThStuccoWaveV3');
  const matTowerGold = trackMat(new THREE.MeshStandardMaterial({
    color: 0xe3be74, roughness: 0.34, metalness: 0.42, emissive: 0xffc86b, emissiveIntensity: 0.0,
  }));
  const matTowerMullion = trackMat(new THREE.MeshStandardMaterial({
    color: 0x263546, roughness: 0.28, metalness: 0.66,
  }));
  const matTowerPlinth = trackMat(new THREE.MeshStandardMaterial({
    color: 0xd0d5da, roughness: 0.72, metalness: 0.04,
  }));
  const matTowerSwallow = trackMat(new THREE.MeshStandardMaterial({
    color: 0xdfd0b2, roughness: 0.42, metalness: 0.22,
  }));
  const matGlassCore = makeCobaltGlassMat(true, 0.34);
  const matBudWin = makeCobaltGlassMat(false, 0.85);

  if (thRoot) {
    thRoot.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      const oldMat = o.material;
      if (o.name.includes('GlassCore')) {
        o.material = matGlassCore;
      } else if (o.name.includes('BudWindows')) {
        o.material = matBudWin;
      } else if (o.name.includes('PetalGoldTrim')) {
        o.material = matTowerGold;
      } else if (o.name.includes('Petals') || o.name.includes('BudFrames') || o.name.includes('RoofParapet')) {
        o.material = matTowerWhite;
      } else if (o.name.includes('Waves')) {
        o.material = matTowerWave;
      } else if (o.name.includes('Mullions')) {
        o.material = matTowerMullion;
      } else if (o.name.includes('Plinth')) {
        o.material = matTowerPlinth;
      } else if (o.name.includes('Swallows')) {
        o.material = matTowerSwallow;
      }
      // Giải phóng vật liệu GLB cũ tránh rò GPU memory
      if (oldMat && oldMat !== o.material) {
        if (Array.isArray(oldMat)) oldMat.forEach((mm) => mm?.dispose?.());
        else oldMat.dispose?.();
      }
    });
  }

  // Vật liệu khu vực Quảng trường & Công viên
  const foliageTex = trackTex(makeFoliageTex());
  const palmFrondTex = trackTex(makePalmFrondTex());
  const hedgeTex = trackTex(makeHedgeTex(5, 1));
  const parkLawnTex = trackTex(makeHedgeTex(8, 8, '#285422', '#1d4019', '#2e5e27', '#3a6e2e'));
  const teakTex = trackTex(makeTeakDeckTex());
  const apronTex = trackTex(makeTerracottaApronTex());
  const towerTerraceTex = trackTex(makeTowerTerraceTex(0.138));
  const sq24Tex = trackTex(makeRealSquare24Tex(45.0, 198.0));
  const flagTex = trackTex(makeVietnamFlagTex());
  const ledTex = trackTex(makeStageLedTex());
  const poolTex = trackTex(makeSoftPoolTex());

  const matWhiteArch = trackMat(new THREE.MeshStandardMaterial({ color: 0xf4f5f7, roughness: 0.40 }));
  const matLetter3D = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.30, emissive: 0xfff5de, emissiveIntensity: 0.03 }));
  const matLetterBack = trackMat(new THREE.MeshStandardMaterial({ color: 0x1b3024, roughness: 0.68 }));
  const matSlate = trackMat(new THREE.MeshStandardMaterial({ color: 0x505962, roughness: 0.80 }));
  const matLightStone = trackMat(new THREE.MeshStandardMaterial({ color: 0xd0d4d8, roughness: 0.68 }));
  const matBrick = trackMat(new THREE.MeshStandardMaterial({ color: 0x9b5746, roughness: 0.80 }));
  const matTimberDeck = trackMat(new THREE.MeshStandardMaterial({ map: teakTex, roughness: 0.76 }));
  const matHedge = trackMat(new THREE.MeshStandardMaterial({ map: hedgeTex, roughness: 0.90 }));
  const matLawn = trackMat(new THREE.MeshStandardMaterial({ map: parkLawnTex, roughness: 0.94, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  const matGrass = trackMat(new THREE.MeshStandardMaterial({ color: 0x2c5c26, roughness: 0.92 }));
  const matLeafDark = trackMat(new THREE.MeshStandardMaterial({ color: 0x1f4f20, map: foliageTex, roughness: 0.88 }));
  const matLeafMid = trackMat(new THREE.MeshStandardMaterial({ color: 0x2e682a, map: foliageTex, roughness: 0.86 }));
  const matLeafBright = trackMat(new THREE.MeshStandardMaterial({ color: 0x3e7d34, map: foliageTex, roughness: 0.84 }));
  const matPalmFrond = trackMat(new THREE.MeshStandardMaterial({ map: palmFrondTex, alphaTest: 0.45, roughness: 0.78, side: THREE.DoubleSide }));
  const matTrunk = trackMat(new THREE.MeshStandardMaterial({ color: 0x564130, roughness: 0.94 }));
  const matWhiteWash = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6eaed, roughness: 0.84 }));
  const matFlowerRed = trackMat(new THREE.MeshStandardMaterial({ color: 0xc42b57, roughness: 0.82 }));
  const matFlowerGold = trackMat(new THREE.MeshStandardMaterial({ color: 0xdfa01f, roughness: 0.80 }));
  const matFlowerPink = trackMat(new THREE.MeshStandardMaterial({ color: 0xd96b98, roughness: 0.82 }));
  const matPinkRing = trackMat(new THREE.MeshStandardMaterial({ color: 0xbd7772, roughness: 0.78 }));
  const matWater = trackMat(new THREE.MeshStandardMaterial({ color: 0x18607a, roughness: 0.08, metalness: 0.34 }));
  const matSteel = trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.78, roughness: 0.24 }));
  const matGold = trackMat(new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.82, roughness: 0.26 }));
  const matRedCarpet = trackMat(new THREE.MeshStandardMaterial({ color: 0xa61e22, roughness: 0.72 }));
  const matLampHead = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: 0xffe0a3, emissiveIntensity: 0.0, roughness: 0.30 }));
  const matBenchWood = trackMat(new THREE.MeshStandardMaterial({ color: 0x845534, roughness: 0.78 }));
  const matUmbCream = trackMat(new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: 0.76, side: THREE.DoubleSide }));
  const matUmbBlue = trackMat(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.76, side: THREE.DoubleSide }));
  const matApron = trackMat(new THREE.MeshStandardMaterial({ map: apronTex, roughness: 0.80, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));

  const B = makeBatcher();

  // Cây nhiệt đới tán rậm tự nhiên không đều (texture đốm lá + nhiều nhánh vươn + bỏ dáng nấm trơn láng!)
  const addLushTree = (tx, tz, sc = 1.0, seed = 0, castSh = false) => {
    const th = (2.8 + hash2(seed, 1.4) * 1.1) * sc;
    B.add(matTrunk, new THREE.CylinderGeometry(0.13 * sc, 0.24 * sc, th, 7), tx, yPlaza + th * 0.5, tz, 0, seed, (hash2(seed, 2.2) - 0.5) * 0.08, 1, 1, 1, castSh);
    // 3 nhánh chạc tỏa tự nhiên
    for (let br = 0; br < 3; br++) {
      const ba = seed * 1.3 + (br / 3) * Math.PI * 2;
      B.add(
        matTrunk,
        new THREE.CylinderGeometry(0.06 * sc, 0.11 * sc, 1.7 * sc, 5),
        tx + Math.cos(ba) * 0.48 * sc,
        yPlaza + th * 0.86,
        tz + Math.sin(ba) * 0.48 * sc,
        Math.sin(ba) * 0.48,
        ba,
        -Math.cos(ba) * 0.48,
        1, 1, 1, false,
      );
    }
    const baseLobes = [
      [0.0,   0.95,  0.0,  2.10, 1.15, 2.00, matLeafDark],
      [-1.35, 0.65,  0.65, 1.55, 0.92, 1.45, matLeafDark],
      [ 1.32, 0.82, -0.58, 1.48, 0.96, 1.42, matLeafMid],
      [ 0.55, 1.48,  0.72, 1.38, 0.88, 1.32, matLeafBright],
      [-0.65, 1.42, -0.78, 1.32, 0.84, 1.28, matLeafMid],
      [ 1.08, 1.18,  0.92, 1.18, 0.78, 1.14, matLeafBright],
      [-1.12, 1.12, -0.98, 1.16, 0.76, 1.12, matLeafDark],
      [ 0.12, 1.78, -0.15, 1.18, 0.80, 1.14, matLeafBright],
      [-0.38, 0.55,  1.28, 1.28, 0.78, 1.22, matLeafMid],
      [ 0.42, 0.62, -1.32, 1.24, 0.76, 1.18, matLeafDark],
      [ 0.85, 0.45,  1.15, 1.05, 0.68, 1.02, matLeafDark],
      [-0.95, 1.58,  0.42, 1.02, 0.70, 0.98, matLeafBright],
    ];
    for (let k = 0; k < baseLobes.length; k++) {
      const [ox, oy, oz, sx, sy, sz, m] = baseLobes[k];
      const ang = seed * 1.17;
      const rx = ox * Math.cos(ang) - oz * Math.sin(ang);
      const rz = ox * Math.sin(ang) + oz * Math.cos(ang);
      const j = 0.86 + hash2(seed + k, 3.7) * 0.28;
      B.add(m, new THREE.IcosahedronGeometry(1.0, 1), tx + rx * sc, yPlaza + th + oy * sc * 0.72, tz + rz * sc, hash2(k, seed) * 0.5, k + seed, 0, sx * sc * j, sy * sc * (0.88 + hash2(seed, k) * 0.26), sz * sc * j, castSh && k < 3);
    }
  };

  // Cây dừa biển cong nghiêng với 14 tàu lá alpha-cutout răng cưa tự nhiên (bỏ dải hộp cứng!)
  const addLeaningPalm = (px, pz, py, height = 9.8, leanAngle = 0.0, leanAmt = 2.6, seed = 0) => {
    const segs = 8;
    const dx = Math.cos(leanAngle), dz = Math.sin(leanAngle);
    let prevX = px, prevY = py, prevZ = pz;
    for (let s = 1; s <= segs; s++) {
      const t = s / segs;
      const curX = px + dx * leanAmt * (t * t);
      const curY = py + height * t;
      const curZ = pz + dz * leanAmt * (t * t);
      const mx = (prevX + curX) * 0.5, my = (prevY + curY) * 0.5, mz = (prevZ + curZ) * 0.5;
      const dir = new THREE.Vector3(curX - prevX, curY - prevY, curZ - prevZ);
      const len = dir.length();
      const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      const eul = new THREE.Euler().setFromQuaternion(quat, 'YXZ');
      const rBot = 0.24 - 0.11 * ((s - 1) / segs);
      const rTop = 0.24 - 0.11 * t;
      const trunkMat = s === 1 ? matWhiteWash : matTrunk;
      B.add(trunkMat, new THREE.CylinderGeometry(rTop, rBot, len + 0.08, 7), mx, my, mz, eul.x, eul.y, eul.z, 1, 1, 1, true);
      prevX = curX; prevY = curY; prevZ = curZ;
    }
    const nFronds = 14;
    for (let f = 0; f < nFronds; f++) {
      const fa = (f / nFronds) * Math.PI * 2 + seed * 0.7;
      const pitchBase = f % 3 === 0 ? 0.44 : (f % 3 === 1 ? 0.18 : -0.10);
      const flen = 3.85 + (f % 3) * 0.45;
      const segF = 3;
      let fx = prevX, fy = prevY, fz = prevZ;
      for (let k = 0; k < segF; k++) {
        const u0 = k / segF;
        const u1 = (k + 1) / segF;
        const slen = flen / segF;
        const elev = pitchBase - (k * 0.44);
        const nx = fx + Math.cos(fa) * Math.cos(elev) * slen;
        const ny = fy + Math.sin(elev) * slen;
        const nz = fz + Math.sin(fa) * Math.cos(elev) * slen;
        const mx = (fx + nx) * 0.5, my = (fy + ny) * 0.5, mz = (fz + nz) * 0.5;
        const pitchSeg = Math.atan2(ny - fy, Math.hypot(nx - fx, nz - fz));
        const blade = new THREE.PlaneGeometry(slen * 1.14, 1.42);
        blade.rotateX(-Math.PI * 0.5);
        // Ánh xạ đúng phân đoạn U của texture lá dừa răng cưa!
        const uv = blade.attributes.uv;
        for (let vi = 0; vi < uv.count; vi++) {
          uv.setX(vi, u0 + uv.getX(vi) * (u1 - u0));
        }
        B.add(matPalmFrond, blade, mx, my, mz, 0, -fa, pitchSeg, 1, 1, 1, k < 2);
        fx = nx; fy = ny; fz = nz;
      }
    }
  };

  // 2) NỀN SÂN THÁP TRẦM HƯƠNG (đá xám than mịn + 5 lối nan quạt gọn hẹp + 5 THẢM CỎ TAM GIÁC LỚN bo viền đá!)
  const thYaw = 0.138;
  const csT = Math.cos(thYaw), ssT = Math.sin(thYaw);
  const toTh = (lx, lz) => [thX - 0.5 + lx * csT + lz * ssT, thZ + 2.0 - lx * ssT + lz * csT];

  const towerTerrace = new THREE.Mesh(
    new THREE.PlaneGeometry(45.0, 52.0),
    trackMat(new THREE.MeshStandardMaterial({
      map: towerTerraceTex,
      roughness: 0.80,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    }))
  );
  towerTerrace.rotation.order = 'YXZ';
  towerTerrace.rotation.set(-Math.PI * 0.5, thYaw, 0);
  towerTerrace.position.set(thX - 0.5, yPlaza + 0.026, thZ + 2.0);
  towerTerrace.receiveShadow = true;
  group.add(towerTerrace);

  // Vòng viền đá mảnh đỡ sát dưới bệ ngôi sao của tram_huong.glb v5
  B.add(matSlate, new THREE.CylinderGeometry(13.45, 13.65, 0.06, 40), thX, yPlaza + 0.03, thZ, 0, 0, 0, 1, 1, 1, false);

  // 5 thảm cỏ hình tam giác/hình thang cong LỚN ôm khít giữa 5 lối nan quạt (chuẩn ảnh @dinhlove79 & @nhadatkhanhhoa!)
  const wingOff = (26.0 * Math.PI) / 180.0;
  for (let i = 0; i < 5; i++) {
    const a = wingOff + (i / 5) * Math.PI * 2;
    B.add(matLightStone, makeWedgePlanterGeo(11.9, 19.8, 0.36, 0.16, 10), thX, yPlaza + 0.02, thZ, 0, -a, 0, 1, 1, 1, false);
    B.add(matLawn, makeWedgePlanterGeo(12.25, 19.45, 0.33, 0.18, 10), thX, yPlaza + 0.04, thZ, 0, -a, 0, 1, 1, 1, false);
    // Bụi cây xanh thấp tự nhiên trải trên thảm cỏ tam giác lớn
    for (let k = -2; k <= 2; k++) {
      const sa = a + k * 0.11;
      const sr = 14.8 + (Math.abs(k) % 2) * 1.9 + (hash2(i, k) - 0.5) * 0.8;
      const sx = thX + Math.cos(sa) * sr;
      const sz = thZ + Math.sin(sa) * sr;
      B.add(k % 2 === 0 ? matLeafDark : matLeafMid, new THREE.IcosahedronGeometry(0.66 + hash2(k, i) * 0.25, 1), sx, yPlaza + 0.44, sz, 0, i + k, 0, 1.32, 0.52, 1.18, true);
    }
  }

  // Bờ kè biển phía Đông Tháp Trầm Hương + 5 cây bóng mát + cầu thang gạch nâu góc Đông Bắc
  const [mwX, mwZ] = toTh(22.3, 0);
  B.addBox(matLightStone, 0.55, 0.95, 51.4, mwX, yPlaza - 0.34, mwZ, thYaw, false);
  B.addBox(matWhiteArch, 0.68, 0.14, 51.6, mwX, yPlaza + 0.14, mwZ, thYaw, false);
  addFixedBox(mwX, yPlaza + 0.2, mwZ, 0.45, 0.9, 25.7, thYaw);
  for (let i = 0; i < 5; i++) {
    const [tx, tz] = toTh(19.6, -18 + i * 9.2);
    B.addBox(matLightStone, 1.8, 0.14, 1.8, tx, yPlaza + 0.07, tz, thYaw, false);
    addLushTree(tx, tz, 0.78, i * 1.3, true);
  }
  for (let st = 0; st < 5; st++) {
    const [bx, bz] = toTh(23.1 + st * 0.55, -16.5);
    B.addBox(matBrick, 0.58, 0.24, 9.5, bx, yPlaza - 0.05 - st * 0.18, bz, thYaw, false);
  }

  // 3) LẤP KÍN HOÀN TOÀN KHOẢNG CỎ 13 m GIỮA SÂN THÁP VÀ QUẢNG TRƯỜNG 2/4!
  // Thảm cỏ xanh ô-liu tối cắt tỉa chạy liền dưới 2 cổng vòm trắng & sàn gỗ tếch
  const [fcLawnX, fcLawnZ] = toTh(-0.5, 31.8);
  const fcLawnMesh = new THREE.Mesh(new THREE.PlaneGeometry(46.0, 12.6), matLawn);
  fcLawnMesh.rotation.order = 'YXZ';
  fcLawnMesh.rotation.set(-Math.PI * 0.5, thYaw, 0);
  fcLawnMesh.position.set(fcLawnX, yPlaza + 0.018, fcLawnZ);
  fcLawnMesh.receiveShadow = true;
  group.add(fcLawnMesh);

  // 2 cổng vòm trắng mảnh nhiều nhịp uốn cong theo nhịp sóng (bỏ hoàn toàn khối hầm U dày thô!)
  const addSculpturalWhiteArchway = (lx, lz, yawLocal, baseOuterR = 2.48, baseLegH = 3.25, ribs = 5) => {
    const [ax, az] = toTh(lx, lz);
    const ry = thYaw + yawLocal;
    B.addBox(matBrick, baseOuterR * 2.22, 0.22, 4.6, ax, yPlaza + 0.11, az, ry, false);
    B.addBox(matLightStone, baseOuterR * 2.32, 0.08, 4.8, ax, yPlaza + 0.20, az, ry, false);
    for (let r = 0; r < ribs; r++) {
      const f = (r - (ribs - 1) * 0.5) * 0.82;
      const distNorm = Math.abs(r - (ribs - 1) * 0.5) / Math.max(1, (ribs - 1) * 0.5);
      const sc = 1.0 - distNorm * 0.13; // vòm giữa cao nhất, giảm dần duyên dáng ra trước/sau!
      const rx = ax + Math.sin(ry) * f;
      const rz = az + Math.cos(ry) * f;
      const archGeo = makeSlimArchGeo(baseOuterR * sc, (baseOuterR - 0.28) * sc, baseLegH * sc, 0.20);
      B.add(matWhiteArch, archGeo, rx, yPlaza + 0.22, rz, 0, ry, 0, 1, 1, 1, true);
    }
    // Va chạm Rapier cho 2 chân cột cổng vòm
    for (const s of [-1, 1]) {
      addFixedBox(ax + Math.cos(ry) * s * (baseOuterR - 0.16), yPlaza + 1.8, az - Math.sin(ry) * s * (baseOuterR - 0.16), 0.35, 1.8, 2.2, ry);
      const fx = ax + Math.cos(ry) * s * (baseOuterR + 0.55);
      const fz = az - Math.sin(ry) * s * (baseOuterR + 0.55);
      B.add(matLeafDark, new THREE.IcosahedronGeometry(0.76, 1), fx, yPlaza + 0.48, fz, 0, s, 0, 1.28, 0.56, 1.18, true);
      B.add(s > 0 ? matFlowerRed : matFlowerPink, new THREE.IcosahedronGeometry(0.32, 1), fx + Math.cos(ry) * s * 0.16, yPlaza + 0.78, fz - Math.sin(ry) * s * 0.16, 0, s * 2, 0, 1.22, 0.46, 0.96, false);
    }
  };
  addSculpturalWhiteArchway(-13.8, 29.0, 0, 2.48, 3.25, 5);
  addSculpturalWhiteArchway(13.8, 29.0, 0, 2.48, 3.25, 5);

  // Dãy 8 vòm trắng mảnh lượn sóng dọc mép Tây sân tháp sát đường Trần Phú (khớp ảnh @nhadatkhanhhoa!)
  for (let i = 0; i < 8; i++) {
    const [px, pz] = toTh(-21.2, 4.0 + i * 2.25);
    const ry = thYaw + Math.PI * 0.5;
    const waveH = 1.65 + 1.25 * Math.sin((i / 7) * Math.PI);
    B.add(matWhiteArch, makeSlimArchGeo(1.18, 0.94, waveH, 0.18), px, yPlaza + 0.04, pz, 0, ry, 0, 1, 1, 1, true);
  }
  const [westColX, westColZ] = toTh(-21.2, 12.0);
  addFixedBox(westColX, yPlaza + 1.4, westColZ, 0.45, 1.4, 9.6, thYaw);

  // Sàn gỗ tếch ghép ván thật chính giữa hai cổng vòm trắng
  const [dkX, dkZ] = toTh(0, 29.5);
  B.addBox(matTimberDeck, 21.2, 0.34, 7.4, dkX, yPlaza + 0.17, dkZ, thYaw, false);
  B.addBox(matBrick, 21.8, 0.15, 8.0, dkX, yPlaza + 0.075, dkZ, thYaw, false);

  // Bệ cây xanh cắt tỉa vuông vắn (14,6 m) + CHỮ NỔI 3D "WELCOME TO NHA TRANG" (~12,1 m) NẰM GỌN BÊN TRONG + cụm hoa bụi tự nhiên!
  const [wlX, wlZ] = toTh(0, 34.4);
  B.addBox(matLightStone, 22.8, 0.18, 3.0, wlX, yPlaza + 0.09, wlZ, thYaw, false);
  B.addBox(matGrass, 22.2, 0.24, 2.55, wlX, yPlaza + 0.13, wlZ, thYaw, false);
  const [hgX, hgZ] = toTh(0, 34.50);
  B.addBox(matHedge, 14.6, 0.68, 1.05, hgX, yPlaza + 0.54, hgZ, thYaw, true);
  addFixedBox(hgX, yPlaza + 0.65, hgZ, 7.4, 0.70, 0.62, thYaw);
  // 2 cụm luống hoa bụi tự nhiên đa tầng (bỏ hoàn toàn khối hộp phẳng hồng/vàng kiểu Lego!)
  for (const sSide of [-1, 1]) {
    const [fx, fz] = toTh(sSide * 9.0, 34.50);
    B.addBox(matHedge, 2.6, 0.34, 1.15, fx, yPlaza + 0.36, fz, thYaw, false);
    for (let k = -2; k <= 2; k++) {
      const [bx, bz] = toTh(sSide * 9.0 + k * 0.48, 34.50 + (k % 2) * 0.18);
      const fm = (sSide < 0 ? (k % 2 === 0 ? matFlowerRed : matFlowerPink) : (k % 2 === 0 ? matFlowerGold : matFlowerRed));
      B.add(fm, new THREE.IcosahedronGeometry(0.28 + (Math.abs(k) % 2) * 0.06, 1), bx, yPlaza + 0.58, bz, 0, k + sSide, 0, 1.18, 0.62, 1.05, false);
    }
  }
  const [wSignX, wSignZ] = toTh(0, 34.54);
  add3DBlockText(B, matLetter3D, matLetterBack, 'WELCOME TO NHA TRANG', wSignX, yPlaza + 0.88, wSignZ, thYaw, 0.72, 0.20, 0.105);

  // Vạch qua đường ngựa vằn trên 2 chiều đường Trần Phú
  const matZebra = trackMat(new THREE.MeshStandardMaterial({ color: 0xeef2f6, roughness: 0.72, polygonOffset: true, polygonOffsetFactor: -2 }));
  for (const [cx, cz, cyaw] of [[-46.2, -28.0, 0.11], [-41.8, 22.0, 0.11], [-36.4, 74.0, 0.11]]) {
    for (let s = -9; s <= 9; s++) {
      if (Math.abs(s) <= 2) continue;
      const off = s * 1.08;
      B.addBox(matZebra, 0.48, 0.03, 3.6, cx + Math.cos(cyaw) * off, 0.035, cz - Math.sin(cyaw) * off, cyaw, false);
    }
  }

  // 4) QUẢNG TRƯỜNG 2/4 — CHUẨN TỈ LỆ 1:1 KHÔNG GIÃN DỌC + BÃI GẠCH HỒNG TIỀN SẢNH LIỀN MẠCH
  const sqX = 15.2, sqZ = 140.0, sqYaw = 0.138;
  const cs = Math.cos(sqYaw), ss = Math.sin(sqYaw);
  const toSq = (lx, lz) => [sqX + lx * cs + lz * ss, sqZ - lx * ss + lz * cs];

  // Bãi gạch hồng đất nung nối liền từ dưới chữ WELCOME TO NHA TRANG tới mép Bắc sqPlane (xoá sạch khoảng hở 13 m!)
  const [apX, apZ] = toSq(0, -101.8);
  const apronMesh = new THREE.Mesh(new THREE.PlaneGeometry(45.0, 9.2), matApron);
  apronMesh.rotation.order = 'YXZ';
  apronMesh.rotation.set(-Math.PI * 0.5, sqYaw, 0);
  apronMesh.position.set(apX, yPlaza + 0.020, apZ);
  apronMesh.receiveShadow = true;
  group.add(apronMesh);

  const sqPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(45.0, 198.0),
    trackMat(new THREE.MeshStandardMaterial({
      map: sq24Tex,
      roughness: 0.80,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    }))
  );
  sqPlane.rotation.order = 'YXZ';
  sqPlane.rotation.set(-Math.PI * 0.5, sqYaw, 0);
  sqPlane.position.set(sqX, yPlaza + 0.022, sqZ);
  sqPlane.receiveShadow = true;
  group.add(sqPlane);

  // Dải cỏ xanh sạch thoáng dọc hai bên Quảng trường 2/4 + ghế đá + đèn công viên mảnh (BỎ HOÀN TOÀN 20 cây nấm sai thực tế!)
  for (const sideX of [-19.4, 19.6]) {
    for (let seg = 0; seg < 5; seg++) {
      const lz = -72 + seg * 34;
      const [gx, gz] = toSq(sideX, lz);
      B.addBox(matLightStone, 3.6, 0.14, 27.5, gx, yPlaza + 0.07, gz, sqYaw, false);
      B.addBox(matGrass, 3.1, 0.18, 26.8, gx, yPlaza + 0.10, gz, sqYaw, false);
      const [lx, lzz] = toSq(sideX + (sideX < 0 ? 1.0 : -1.0), lz + 13.8);
      B.add(matSteel, new THREE.CylinderGeometry(0.06, 0.10, 4.4, 7), lx, yPlaza + 2.2, lzz, 0, 0, 0, 1, 1, 1, true);
      B.addBox(matLampHead, 0.36, 0.14, 0.24, lx, yPlaza + 4.45, lzz, sqYaw, false);
      const [bx, bz] = toSq(sideX + (sideX < 0 ? 2.4 : -2.4), lz);
      B.addBox(matBenchWood, 0.55, 0.10, 2.2, bx, yPlaza + 0.46, bz, sqYaw, false);
      B.addBox(matSlate, 0.50, 0.42, 0.16, bx, yPlaza + 0.21, bz - 0.82, sqYaw, false);
      B.addBox(matSlate, 0.50, 0.42, 0.16, bx, yPlaza + 0.21, bz + 0.82, sqYaw, false);
    }
  }

  for (let lz = -90; lz <= 92; lz += 10.0) {
    if (Math.abs(lz + 40) < 6 || Math.abs(lz - 20) < 6 || Math.abs(lz - 70) < 6) {
      for (let st = 0; st < 4; st++) {
        const [bx, bz] = toSq(22.6 + st * 0.58, lz);
        B.addBox(matBrick, 0.60, 0.22, 6.8, bx, yPlaza - 0.08 - st * 0.16, bz, sqYaw, false);
      }
      continue;
    }
    const [bx, bz] = toSq(22.1, lz);
    B.addBox(matWhiteArch, 0.45, 0.62, 9.4, bx, yPlaza + 0.31, bz, sqYaw, false);
  }

  // 5) ĐÀI CỘT CỜ TỔ QUỐC 20 m & SÂN KHẤU SỰ KIỆN
  const [fcX, fcZ] = toSq(7.5, 42.0);
  B.addBox(matSlate, 11.4, 0.30, 11.4, fcX, yPlaza + 0.15, fcZ, sqYaw, false);
  B.addBox(matLightStone, 9.2, 0.30, 9.2, fcX, yPlaza + 0.45, fcZ, sqYaw, false);
  B.addBox(matBrick, 7.0, 0.32, 7.0, fcX, yPlaza + 0.76, fcZ, sqYaw, true);
  B.add(matLightStone, new THREE.CylinderGeometry(1.05, 1.42, 1.35, 8), fcX, yPlaza + 1.60, fcZ, 0, sqYaw, 0, 1, 1, 1, true);
  B.add(matSteel, new THREE.CylinderGeometry(0.11, 0.24, 19.5, 12), fcX, yPlaza + 12.0, fcZ, 0, 0, 0, 1, 1, 1, true);
  B.add(matGold, new THREE.SphereGeometry(0.30, 12, 10), fcX, yPlaza + 21.9, fcZ, 0, 0, 0, 1, 1, 1, false);
  addFixedBox(fcX, yPlaza + 0.9, fcZ, 5.7, 0.9, 5.7, sqYaw);

  const flagW = 4.8, flagH = 3.2;
  const flagGeo = new THREE.PlaneGeometry(flagW, flagH, 16, 4);
  flagGeo.translate(flagW * 0.5 + 0.14, 0, 0);
  const flagBaseX = Float32Array.from(flagGeo.attributes.position.array);
  const flagMat = trackMat(new THREE.MeshStandardMaterial({
    map: flagTex, roughness: 0.55, side: THREE.DoubleSide, emissive: 0xaa2018, emissiveIntensity: 0.0,
  }));
  const flagMesh = new THREE.Mesh(flagGeo, flagMat);
  flagMesh.position.set(fcX, yPlaza + 19.9, fcZ);
  flagMesh.rotation.y = sqYaw - 0.35;
  flagMesh.castShadow = true;
  group.add(flagMesh);

  const [stX, stZ] = toSq(-1.0, 78.0);
  B.addBox(matSlate, 22.0, 1.05, 9.6, stX, yPlaza + 0.52, stZ, sqYaw, true);
  B.addBox(matRedCarpet, 21.6, 0.12, 9.2, stX, yPlaza + 1.10, stZ, sqYaw, false);
  for (const sx of [-10.2, 10.2]) {
    const [px, pz] = toSq(-1.0 + sx, 81.2);
    B.addBox(matSteel, 0.50, 7.8, 0.50, px, yPlaza + 5.0, pz, sqYaw, true);
  }
  const [topX, topZ] = toSq(-1.0, 81.2);
  B.addBox(matRedCarpet, 21.8, 0.85, 1.4, topX, yPlaza + 8.9, topZ, sqYaw, false);
  const ledMat = trackMat(new THREE.MeshStandardMaterial({ map: ledTex, roughness: 0.25, emissive: 0xffffff, emissiveMap: ledTex, emissiveIntensity: 0.18 }));
  const [ledX, ledZ] = toSq(-1.0, 80.5);
  const ledMesh = new THREE.Mesh(new THREE.PlaneGeometry(17.5, 6.2), ledMat);
  ledMesh.position.set(ledX, yPlaza + 5.1, ledZ);
  ledMesh.rotation.y = sqYaw + Math.PI;
  group.add(ledMesh);
  addFixedBox(stX, yPlaza + 1.0, stZ, 11.2, 1.1, 5.0, sqYaw);

  // 6) CÔNG VIÊN ĐÀI PHUN NƯỚC PHÍA BẮC — NỀN CỎ Ô-LIU TỐI + 4 LỐI DẠO + NƯỚC XANH SÂU + 10 DỪA RĂNG CƯA NE!
  const [npX, npZ] = toTh(-2.0, -56.0);
  const npLawn = new THREE.Mesh(new THREE.PlaneGeometry(54.0, 68.0), matLawn);
  npLawn.rotation.order = 'YXZ';
  npLawn.rotation.set(-Math.PI * 0.5, thYaw, 0);
  npLawn.position.set(npX, yPlaza + 0.015, npZ);
  npLawn.receiveShadow = true;
  group.add(npLawn);

  const [pkX, pkZ] = toTh(-6.5, -49.0);
  // 4 lối dạo lát đá xám sáng hướng tâm nối đài phun nước với Trần Phú, sân tháp & bờ biển
  for (let i = 0; i < 4; i++) {
    const a = thYaw + (i * Math.PI) / 2;
    B.addBox(matLightStone, 3.2, 0.05, 42.0, pkX, yPlaza + 0.028, pkZ, a, false);
  }
  B.add(matLightStone, new THREE.CylinderGeometry(13.6, 13.8, 0.07, 36), pkX, yPlaza + 0.035, pkZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matPinkRing, new THREE.CylinderGeometry(13.0, 13.1, 0.095, 36), pkX, yPlaza + 0.048, pkZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matGrass, new THREE.CylinderGeometry(8.5, 8.7, 0.15, 32), pkX, yPlaza + 0.095, pkZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matWhiteArch, new THREE.CylinderGeometry(3.6, 3.8, 0.62, 24), pkX, yPlaza + 0.42, pkZ, 0, 0, 0, 1, 1, 1, true);
  B.add(matWater, new THREE.CylinderGeometry(3.15, 3.15, 0.12, 24), pkX, yPlaza + 0.72, pkZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matWhiteArch, new THREE.CylinderGeometry(1.75, 0.62, 1.35, 18), pkX, yPlaza + 1.42, pkZ, 0, 0, 0, 1, 1, 1, true);
  B.add(matWater, new THREE.CylinderGeometry(1.52, 1.52, 0.08, 16), pkX, yPlaza + 2.08, pkZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matWhiteArch, new THREE.CylinderGeometry(0.95, 0.36, 1.05, 16), pkX, yPlaza + 2.55, pkZ, 0, 0, 0, 1, 1, 1, true);
  addFixedCyl(pkX, yPlaza + 0.6, pkZ, 0.65, 3.8);

  // Chùm tia nước mảnh đa cung phun từ tầng giữa & đỉnh đài phun nước
  const sprayMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0xdff2fc, transparent: true, opacity: 0.56, depthWrite: false, side: THREE.DoubleSide,
  }));
  sprayMat.userData.keepBasic = true;
  const sprayGroup = new THREE.Group();
  sprayGroup.position.set(pkX, yPlaza + 2.85, pkZ);
  const centerJet = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.22, 2.35, 8, 1, true), sprayMat);
  centerJet.position.y = 1.05;
  sprayGroup.add(centerJet);
  for (let j = 0; j < 8; j++) {
    const a = (j / 8) * Math.PI * 2;
    const arc = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.032, 5, 14, Math.PI * 0.72), sprayMat);
    arc.position.set(Math.cos(a) * 1.15, -0.55, Math.sin(a) * 1.15);
    arc.rotation.y = -a;
    arc.rotation.z = 0.42;
    sprayGroup.add(arc);
  }
  sprayGroup.traverse((o) => { if (o.isMesh) o.layers.set(LAYER_MAIN_ONLY); });
  group.add(sprayGroup);

  // Rặng cây bóng mát nhiệt đới rậm rạp phủ quanh công viên phía Bắc (có đốm lá tự nhiên!)
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const rad = 14.2 + (i % 4) * 4.8;
    const [tx, tz] = toTh(-4.5 + Math.cos(a) * rad * 1.16, -52.0 + Math.sin(a) * rad * 1.0);
    if (tx < -26) continue;
    const sc = 1.02 + (i % 4) * 0.25;
    addLushTree(tx, tz, sc, i * 1.7, i % 2 === 0);
  }
  for (const [gx, gz, gsc] of [
    [-8, -28, 1.22], [6, -29, 1.16], [15, -34, 1.20],
    [-16, -34, 1.28], [2, -78, 1.42], [14, -76, 1.32],
  ]) {
    const [tx, tz] = toTh(gx, gz);
    addLushTree(tx, tz, gsc, gx * 0.7, true);
  }

  // 10 cây dừa biển nghiêng dời ra mép bờ kè / bãi cát phía Đông Bắc (thoáng khỏi tán cây lớn!)
  for (let i = 0; i < 10; i++) {
    const lz = -86.0 + i * 7.8;
    const lx = 23.8 + (i % 3) * 1.8;
    const [px, pz] = toTh(lx, lz);
    const leanAng = -0.32 + (i % 3) * 0.22;
    addLeaningPalm(px, pz, yPlaza - 0.12, 9.2 + (i % 4) * 1.15, leanAng, 2.4 + (i % 2) * 0.9, i * 2.1);
  }

  // 7) 2 CỘT ĐÈN PHA CAO TRÊN BÃI HỒNG TIỀN SẢNH + 4 CỘT DỌC QUẢNG TRƯỜNG & 1 MESH QUẦNG ĐÈN ĐÊM GỘP DUY NHẤT!
  const poolMat = trackMat(new THREE.MeshBasicMaterial({
    map: poolTex,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  }));
  poolMat.userData.keepBasic = true;
  const plazaNightGroup = new THREE.Group();
  plazaNightGroup.name = 'NT_Square24_NightPools';

  const mastWorldPts = [
    toTh(-13.8, 39.2),
    toTh(13.8, 39.2),
    toSq(-18.5, -10),
    toSq(18.5, -10),
    toSq(-18.5, 65),
    toSq(18.5, 65),
  ];
  const poolGeos = [];
  for (const [wx, wz] of mastWorldPts) {
    B.add(matLightStone, new THREE.CylinderGeometry(0.42, 0.50, 0.65, 10), wx, yPlaza + 0.325, wz, 0, 0, 0, 1, 1, 1, false);
    B.add(matSteel, new THREE.CylinderGeometry(0.13, 0.24, 15.2, 8), wx, yPlaza + 7.6, wz, 0, 0, 0, 1, 1, 1, true);
    B.add(matSteel, new THREE.TorusGeometry(0.85, 0.08, 6, 12), wx, yPlaza + 15.1, wz, Math.PI * 0.5, 0, 0, 1, 1, 1, false);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      B.addBox(matLampHead, 0.46, 0.20, 0.30, wx + Math.cos(a) * 0.85, yPlaza + 15.0, wz + Math.sin(a) * 0.85, a, false);
    }
    addFixedCyl(wx, yPlaza + 2.0, wz, 2.0, 0.48);
    const pg = new THREE.PlaneGeometry(24, 24);
    pg.rotateX(-Math.PI * 0.5);
    pg.translate(wx, yPlaza + 0.06, wz);
    poolGeos.push(pg);
  }
  const thPg = new THREE.PlaneGeometry(34, 34);
  thPg.rotateX(-Math.PI * 0.5);
  thPg.translate(thX, yPlaza + 0.06, thZ);
  poolGeos.push(thPg);

  const mergedPools = mergeGeometries(poolGeos, false);
  poolGeos.forEach((g) => g.dispose());
  if (mergedPools) {
    const poolsMesh = new THREE.Mesh(mergedPools, poolMat);
    poolsMesh.layers.set(LAYER_MAIN_ONLY);
    plazaNightGroup.add(poolsMesh);
  }
  plazaNightGroup.visible = false;
  group.add(plazaNightGroup);

  // 8) DÃY DÙ BÃI BIỂN TRẮNG KEM & XANH BIỂN
  for (let i = 0; i < 16; i++) {
    const lz = -95 + i * 16.5;
    const rowOff = (i % 2) * 7.0;
    const [ux, uz] = toSq(33.0 + rowOff, lz);
    const uy = 0.0;
    B.add(matSteel, new THREE.CylinderGeometry(0.038, 0.038, 2.4, 6), ux, uy + 1.2, uz, 0, 0, 0, 1, 1, 1, false);
    B.add(i % 4 === 0 ? matUmbBlue : matUmbCream, new THREE.ConeGeometry(1.75, 0.62, 8, 1, true), ux, uy + 2.38, uz, 0, i * 0.5, 0, 1, 1, 1, true);
    B.addBox(matUmbCream, 1.75, 0.22, 0.66, ux + 0.2, uy + 0.24, uz - 0.72, sqYaw, false);
    B.addBox(matUmbCream, 1.75, 0.22, 0.66, ux + 0.2, uy + 0.24, uz + 0.72, sqYaw, false);
  }

  const built = B.build(group, 'NT_Square24_Merged');
  built.grp.traverse((o) => { if (o.isMesh) o.layers.set(LAYER_MAIN_ONLY); });

  let lastFlagTick = -1;
  return {
    group,
    draws: built.draws + 8,
    setNight(isNight) {
      const k = isNight ? 1 : 0;
      thNightU.value = k;
      matTowerGold.emissiveIntensity = 0.30 * k;
      matLampHead.emissiveIntensity = 2.0 * k;
      matLetter3D.emissiveIntensity = 0.03 + 0.16 * k;
      ledMat.emissiveIntensity = 0.18 + 0.85 * k;
      flagMat.emissiveIntensity = 0.24 * k;
      plazaNightGroup.visible = !!isNight;
    },
    update(timeSec) {
      const tick = Math.floor(timeSec * 30);
      if (tick !== lastFlagTick) {
        lastFlagTick = tick;
        const pos = flagGeo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const bx = flagBaseX[i * 3];
          const by = flagBaseX[i * 3 + 1];
          const t = Math.max(0, (bx - 0.14) / flagW);
          const wave = Math.sin(t * 5.2 - timeSec * 4.2) * 0.28 * t + Math.sin(t * 9.5 - timeSec * 6.5 + by) * 0.08 * t;
          pos.setZ(i, wave);
        }
        pos.needsUpdate = true;
        flagGeo.computeVertexNormals();
      }
      const pulse = 0.94 + 0.10 * Math.sin(timeSec * 5.4);
      sprayGroup.scale.set(1.0, pulse, 1.0);
      sprayGroup.rotation.y = timeSec * 0.7;
    },
    dispose() {
      group.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
      createdTextures.forEach((t) => t.dispose());
      createdMaterials.forEach((m) => m.dispose());
      parent.remove(group);
    },
  };
}
