import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAYER_MAIN_ONLY } from './city_nt.js?v=20261221p0ktx2';

// Khu vực Tháp Trầm Hương & Quảng trường 2/4 Nha Trang — Hậu kiểm định vòng 2:
// - Tháp Trầm Hương (tram_huong.glb v6): 5 vòm kính nhọn Gothic thật khép kín trên đỉnh, sóng đá 3 tầng đặc chắc
//   không hở gầm, kính sapphire sâu + đố tối mảnh, búp sen đêm sáng đều (hết đường cắt ngang tại y = 21 m).
// - Sân tháp: texture đúng tỉ lệ 45×52 m căn đúng tâm tháp (cx, cy), 5 lối nan quạt thẳng cửa & chạm mép sân,
//   5 thảm cỏ tam giác lớn sạch sẽ kèm cụm bụi cây nhỏ tự nhiên góc trong.
// - Công viên phía Bắc: gộp toàn bộ cỏ ô-liu tối, 4 lối dạo xám sáng, vòng đỏ hồng & viền đá đài phun nước
//   vào 1 texture North Park duy nhất (hết hoàn toàn lỗi polygonOffset nuốt lối đi!) + mờ cạnh Bắc tự nhiên.
// - Tiền sảnh & Quảng trường 2/4: gộp liền 1 mặt phẳng 45×205,4 m (hết vết cắt ngang dưới cột đèn pha!),
//   hoa văn đúng ảnh @dinhlove79 (sao 4 cánh cong + vòng tròn xám + hình vuông vàng cát nằm ngang!),
//   tường rào sóng 10 vòm vuông góc đường Trần Phú, thảm hoa kết cấu mịn, dải cây bờ kè phía Đông liên tục.
// - Cây xanh & dừa biển: tán bàng/me Tây xoè rộng hoà vào nhau; lá dừa gấp chữ V (±22°) bớt rũ gãy và dời hết
//   10 cây dừa NE vào trong bờ kè (không đâm xuyên cầu thang gạch!).
// - Vật lý & bộ nhớ: thêm collider kè Đông Quảng trường 2/4, sửa góc chân ghế/ghế bãi biển qua toSq(),
//   theo dõi & huỷ toàn bộ Rapier RigidBody trong dispose(), gộp unique oldMat trước khi dispose().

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

function paintGraniteNoise(ctx, w, h, tileX = 16, tileY = 16, alphaVar = 0.026, seamAlpha = 0.11, speckDiv = 64) {
  for (let y = 0; y < h; y += tileY) {
    for (let x = 0; x < w; x += tileX) {
      const n = hash2(x * 0.37, y * 0.53) - 0.5;
      ctx.fillStyle = n > 0
        ? `rgba(255,255,255,${(n * alphaVar * 2).toFixed(3)})`
        : `rgba(18,22,28,${(-n * alphaVar * 2).toFixed(3)})`;
      ctx.fillRect(x, y, tileX, tileY);
    }
  }
  if (speckDiv > 0) {
    const nSpecks = Math.min(24000, Math.floor((w * h) / speckDiv));
    for (let i = 0; i < nSpecks; i++) {
      const sx = hash2(i, 1.3) * w;
      const sy = hash2(i, 7.9) * h;
      ctx.fillStyle = hash2(i, 3.1) > 0.5 ? 'rgba(255,255,255,0.034)' : 'rgba(18,22,28,0.040)';
      ctx.fillRect(sx, sy, 2, 2);
    }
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

// Sân đá granite xám than quanh Tháp Trầm Hương — đúng tỉ lệ 45×52 m, tâm căn chuẩn vào (thX, thZ)!
function makeTowerTerraceTex(worldW = 45.0, worldH = 52.0, offX = 0.5, offZ = -2.0, thYaw = 0.138) {
  return makeCanvasTex(1024, 1024, (ctx, w, h) => {
    const pxX = w / worldW;
    const pxY = h / worldH;
    // Đúng toạ độ tâm tháp trong không gian local của PlaneGeometry (đặt tại thX - 0.5, thZ + 2.0)
    const cx = (worldW * 0.5 + offX) * pxX;
    const cy = (worldH * 0.5 + offZ) * pxY;

    ctx.fillStyle = '#505962';
    ctx.fillRect(0, 0, w, h);
    paintGraniteNoise(ctx, w, h, Math.max(8, Math.round(1.2 * pxX)), Math.max(8, Math.round(1.2 * pxY)), 0.022, 0.11, 80);

    // 5 lối đi lát đá xám sáng hướng tâm theo đúng mét thật (chạy dài ra sát mép sân, không cụt lửng!)
    const wingOff = (26.0 * Math.PI) / 180.0;
    ctx.save();
    ctx.beginPath();
    ctx.rect(14, 14, w - 28, h - 28);
    ctx.clip();
    for (let i = 0; i < 5; i++) {
      const worldAng = wingOff + Math.PI / 5 + (i / 5) * Math.PI * 2;
      const a = worldAng + thYaw;
      const ca = Math.cos(a), sa = Math.sin(a);
      const nx = -sa, ny = ca;
      const r0 = 5.0, r1 = 36.0;
      const hw0 = 1.65, hw1 = 2.65;
      const pts = [
        [cx + (ca * r0 - nx * hw0) * pxX, cy + (sa * r0 - ny * hw0) * pxY],
        [cx + (ca * r1 - nx * hw1) * pxX, cy + (sa * r1 - ny * hw1) * pxY],
        [cx + (ca * r1 + nx * hw1) * pxX, cy + (sa * r1 + ny * hw1) * pxY],
        [cx + (ca * r0 + nx * hw0) * pxX, cy + (sa * r0 + ny * hw0) * pxY],
      ];
      ctx.fillStyle = '#bcc2c8';
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < 4; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(46,54,62,0.34)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.restore();

    // Vòng tròn đá granite sáng chuẩn 1:1 theo mét căn đúng tâm tháp (không chạy lại 24k hạt trong clip!)
    ctx.fillStyle = '#c1c6cb';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 12.6 * pxX, 12.6 * pxY, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, 12.6 * pxX, 12.6 * pxY, 0, 0, Math.PI * 2);
    ctx.clip();
    paintGraniteNoise(ctx, w, h, Math.max(8, Math.round(1.2 * pxX)), Math.max(8, Math.round(1.2 * pxY)), 0.018, 0.09, 0);
    ctx.restore();
    ctx.strokeStyle = '#3f4750';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Viền bo đá sáng quanh mép sân tháp
    ctx.strokeStyle = '#cfd4d8';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, w - 14, h - 14);
  });
}

// Toàn bộ Công viên phía Bắc (cỏ ô-liu tối, 4 lối dạo xám sáng, vòng đỏ hồng đài phun nước & mờ viền Bắc!)
// Gộp vào 1 texture duy nhất để TRIỆT TIÊU hoàn toàn lỗi polygonOffset che lấp lối đi!
function makeNorthParkTex(worldW = 45.0, worldH = 66.0, fountainLX = -6.3, fountainLZ = 8.0) {
  return makeCanvasTex(1024, 1024, (ctx, w, h) => {
    const pxX = w / worldW;
    const pxY = h / worldH;
    // Center of plane is at (0,0) in local park coords -> (fountainLX, fountainLZ) where +Z is downward on canvas
    const fx = (worldW * 0.5 + fountainLX) * pxX;
    const fy = (worldH * 0.5 + fountainLZ) * pxY;

    // 1) Nền cỏ ô-liu tối tự nhiên có đốm sắc lá
    ctx.fillStyle = '#285422';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 9500; i++) {
      const x = hash2(i, 1.7) * w;
      const y = hash2(i, 9.1) * h;
      const r = 3 + hash2(i, 4.3) * 7.5;
      const tone = hash2(i, 6.2);
      ctx.fillStyle = tone < 0.35 ? '#1f421a' : (tone < 0.72 ? '#2e5d27' : '#3a6f2e');
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2) 4 lối dạo lát đá granite xám sáng rộng 3,4 m toả từ đài phun nước ra 4 hướng
    const pathW = 3.4;
    ctx.fillStyle = '#c5c9cd';
    ctx.fillRect(0, fy - pathW * 0.5 * pxY, w, pathW * pxY);
    ctx.fillRect(fx - pathW * 0.5 * pxX, 0, pathW * pxX, h);
    ctx.strokeStyle = 'rgba(55,62,70,0.28)';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, fy - pathW * 0.5 * pxY, w, pathW * pxY);
    ctx.strokeRect(fx - pathW * 0.5 * pxX, 0, pathW * pxX, h);
    // Viền đá sáng dọc bờ Tây (Trần Phú) và bờ Đông (kè biển)
    ctx.fillStyle = '#cfd3d6';
    ctx.fillRect(0, 0, 0.9 * pxX, h);
    ctx.fillRect(w - 0.9 * pxX, 0, 0.9 * pxX, h);

    // 3) Vòng dạo tròn màu hồng đất nung trầm (r_out = 13.0 m, r_in = 8.5 m) đúng chuẩn @dinhlove79 & @nhadatkhanhhoa!
    ctx.fillStyle = '#b47773';
    ctx.beginPath();
    ctx.ellipse(fx, fy, 13.4 * pxX, 13.4 * pxY, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d3d7da';
    ctx.lineWidth = 10;
    ctx.stroke();

    // Bãi cỏ tròn trung tâm quanh đài phun nước 3 tầng
    ctx.fillStyle = '#2d5f26';
    ctx.beginPath();
    ctx.ellipse(fx, fy, 8.6 * pxX, 8.6 * pxY, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d3d7da';
    ctx.lineWidth = 6;
    ctx.stroke();

    // 4) Làm mờ alpha nhẹ 5,5 m cuối mép Bắc để hoà tự nhiên với cỏ công viên thành phố (không cắt cạnh gắt!)
    const fadePx = 5.5 * pxY;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    const g = ctx.createLinearGradient(0, 0, 0, fadePx);
    g.addColorStop(0.0, 'rgba(0,0,0,1.0)');
    g.addColorStop(1.0, 'rgba(0,0,0,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, fadePx);
    ctx.restore();
  });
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
      ctx.fillStyle = `rgb(${Math.min(255, Math.max(0, 134 + v)) | 0},${Math.min(255, Math.max(0, 92 + v * 0.72)) | 0},${Math.min(255, Math.max(0, 60 + v * 0.55)) | 0})`;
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

// Bề mặt hàng rào cây xanh cắt tỉa (boxwood hedge) & cỏ viền sân
function makeHedgeTex(rx = 5, ry = 1, base = '#20441f', c1 = '#163316', c2 = '#285626', c3 = '#376f2f') {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 3200; i++) {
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

// Bề mặt thảm hoa rực rỡ tự nhiên mật độ cao (bỏ hẳn khối cầu màu kiểu bánh macaron!)
function makeFloralBedTex(c1 = '#be2b58', c2 = '#df6896', c3 = '#e3a528') {
  return makeCanvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#204b1f';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1600; i++) {
      const x = hash2(i, 2.1) * w;
      const y = hash2(i, 7.3) * h;
      const r = 2 + hash2(i, 4.1) * 3.8;
      ctx.fillStyle = hash2(i, 5.5) > 0.5 ? '#183b18' : '#2f652b';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 520; i++) {
      const x = hash2(i, 3.3) * w;
      const y = hash2(i, 8.7) * h;
      const r = 1.6 + hash2(i, 6.1) * 2.8;
      const t = hash2(i, 9.4);
      ctx.fillStyle = t < 0.45 ? c1 : (t < 0.80 ? c2 : c3);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 2, 1);
}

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

function makePalmFrondTex() {
  return makeCanvasTex(256, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cy = h * 0.5;
    ctx.strokeStyle = '#4e7a34';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(w - 4, cy); ctx.stroke();
    const nLeaf = 28;
    for (let i = 0; i < nLeaf; i++) {
      const u = i / (nLeaf - 1);
      const x0 = 5 + u * (w - 12);
      const len = (h * 0.47) * Math.sin(u * Math.PI * 0.92 + 0.14) * (1.0 - 0.14 * u);
      const tilt = 10 + u * 22;
      for (const s of [-1, 1]) {
        ctx.fillStyle = (i % 3 === 0) ? '#255a24' : ((i % 3 === 1) ? '#32702c' : '#3d8233');
        ctx.beginPath();
        ctx.moveTo(x0, cy + s * 1.5);
        ctx.quadraticCurveTo(x0 + tilt * 0.45, cy + s * len * 0.62, x0 + tilt, cy + s * len);
        ctx.quadraticCurveTo(x0 + tilt * 0.25 + 4.5, cy + s * len * 0.45, x0 + 6.0, cy + s * 1.5);
        ctx.closePath();
        ctx.fill();
      }
    }
  });
}

// Quảng trường 2/4 — 1 MẶT PHẲNG DUY NHẤT (45×205,4 m) + hoạ tiết CHUẨN @dinhlove79:
// nền hồng đất nung trầm (#a67775), dải xám ấm (#c8cbc6), sao 4 cánh cong mềm + vòng tròn xám + ô vuông vàng cát nằm ngang!
function makeRealSquare24Tex(worldW = 45.0, worldH = 205.4) {
  return makeCanvasTex(1024, 2048, (ctx, w, h) => {
    const pxX = w / worldW;
    const pxY = h / worldH;

    ctx.fillStyle = '#a67775';
    ctx.fillRect(0, 0, w, h);
    paintGraniteNoise(ctx, w, h, Math.max(8, Math.round(1.6 * pxX)), Math.max(8, Math.round(1.6 * pxY)), 0.028, 0.10, 72);

    const sideWalkW = 1.4;
    const bandM = 2.4;
    const wingM = 8.4;
    const innerM = worldW - 2 * wingM - 2 * bandM; // 23.4 m ô vuông chuẩn 1:1
    const colLeftX = wingM * pxX;
    const colRightX = (worldW - wingM - bandM) * pxX;
    const bandWpx = bandM * pxX;
    const bandHpx = bandM * pxY;

    const topApronM = 25.4; // liền mạch hoàn toàn từ dưới WELCOME TO NHA TRANG qua 2 cột đèn pha!
    const bayM = innerM;
    const nBays = 6;

    // 2 dải đá xám ấm chạy dọc
    ctx.fillStyle = '#c8cbc6';
    ctx.fillRect(colLeftX, topApronM * pxY, bandWpx, (nBays * (bayM + bandM) + bandM) * pxY);
    ctx.fillRect(colRightX, topApronM * pxY, bandWpx, (nBays * (bayM + bandM) + bandM) * pxY);

    // Các dải đá xám ấm chạy ngang
    for (let b = 0; b <= nBays; b++) {
      const yM = topApronM + b * (bayM + bandM);
      ctx.fillStyle = '#c8cbc6';
      ctx.fillRect(sideWalkW * pxX, yM * pxY, (worldW - 2 * sideWalkW) * pxX, bandHpx);
    }

    const midX = w * 0.5;
    for (let b = 0; b < nBays; b++) {
      const bayTopM = topApronM + b * (bayM + bandM) + bandM;
      const midY = (bayTopM + bayM * 0.5) * pxY;

      // Nền hồng bụi trầm bên trong ô
      ctx.fillStyle = '#a87a77';
      ctx.fillRect(colLeftX + bandWpx, bayTopM * pxY, innerM * pxX, bayM * pxY);

      ctx.save();
      ctx.translate(midX, midY);

      // 1) Ngôi sao 4 cánh cong mềm xám ghi (pull = 0.48 mềm mại chuẩn ảnh @dinhlove79!)
      const rStarM = bayM * 0.465;
      const rx = rStarM * pxX;
      const ry = rStarM * pxY;
      ctx.fillStyle = '#8e959c';
      ctx.strokeStyle = '#474e56';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-rx, -ry);
      ctx.quadraticCurveTo(0, -ry * 0.48, rx, -ry);
      ctx.quadraticCurveTo(rx * 0.48, 0, rx, ry);
      ctx.quadraticCurveTo(0, ry * 0.48, -rx, ry);
      ctx.quadraticCurveTo(-rx * 0.48, 0, -rx, -ry);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 2) Đĩa tròn xám sáng phủ nhẹ tạo 4 cánh thấu kính ở 4 hướng B/N/Đ/T
      const rCircM = bayM * 0.365;
      ctx.fillStyle = 'rgba(188, 192, 196, 0.78)';
      ctx.strokeStyle = '#4e555e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, rCircM * pxX, rCircM * pxY, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 3) Ô VUÔNG CÁT VÀNG ĐẶT THẲNG TRỤC (không xoay 45°, khớp ảnh @dinhlove79!)
      const sqHalfM = bayM * 0.205;
      ctx.fillStyle = '#c49e72';
      ctx.strokeStyle = '#5c4d3e';
      ctx.lineWidth = 3.5;
      ctx.fillRect(-sqHalfM * pxX, -sqHalfM * pxY, sqHalfM * 2 * pxX, sqHalfM * 2 * pxY);
      ctx.strokeRect(-sqHalfM * pxX, -sqHalfM * pxY, sqHalfM * 2 * pxX, sqHalfM * 2 * pxY);

      ctx.restore();
    }

    // Lối dạo đá xám ấm liền mạch chạy dọc 2 mép ngoài từ đầu bãi tiền sảnh tới cuối sân khấu!
    ctx.fillStyle = '#c2c5c1';
    ctx.fillRect(0, 0, sideWalkW * pxX, h);
    ctx.fillRect((worldW - sideWalkW) * pxX, 0, sideWalkW * pxX, h);
  });
}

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
    if (ch === ' ') { cursor += spaceW + gap; continue; }
    const segs = GLYPHS[ch];
    if (segs) {
      for (const [x0, y0, x1, y1] of segs) {
        const lx0 = cursor + x0 * charW, lx1 = cursor + x1 * charW;
        const ly0 = y0 * letterH, ly1 = y1 * letterH;
        const dx = lx1 - lx0, dy = ly1 - ly0;
        const len = Math.hypot(dx, dy) + strokeW * 0.28;
        const mx = (lx0 + lx1) * 0.5, my = (ly0 + ly1) * 0.5;
        const angZ = Math.atan2(dy, dx);
        const wx = centerX + mx * cs;
        const wz = centerZ - mx * ss;
        batcher.add(matBack, new THREE.BoxGeometry(len + 0.036, strokeW + 0.036, depth * 0.92), wx - ss * 0.048, baseY + my, wz - cs * 0.048, 0, yaw, angZ, 1, 1, 1, false);
        batcher.add(matFace, new THREE.BoxGeometry(len, strokeW, depth * 0.62), wx + ss * 0.025, baseY + my, wz + cs * 0.025, 0, yaw, angZ, 1, 1, 1, true);
      }
    }
    cursor += charW + gap;
  }
}

function makeVietnamFlagTex() {
  return makeCanvasTex(512, 342, (ctx, w, h) => {
    ctx.fillStyle = '#da251d'; ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0.0, 'rgba(0,0,0,0.12)'); g.addColorStop(0.35, 'rgba(255,255,255,0.08)');
    g.addColorStop(0.7, 'rgba(0,0,0,0.08)'); g.addColorStop(1.0, 'rgba(255,255,255,0.05)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const cx = w * 0.5, cy = h * 0.5, R = h * 0.30, r = R * 0.382;
    ctx.fillStyle = '#ffff00'; ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI * 0.5 + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? R : r;
      if (i === 0) ctx.moveTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
      else ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
    ctx.closePath(); ctx.fill();
  });
}

function makeStageLedTex() {
  return makeCanvasTex(1024, 384, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0.0, '#7f1d1d'); bg.addColorStop(0.5, '#b91c1c'); bg.addColorStop(1.0, '#7f1d1d');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#facc15'; ctx.lineWidth = 8; ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fde047'; ctx.font = '800 54px "Segoe UI", Arial, sans-serif';
    ctx.fillText('QUẢNG TRƯỜNG 2/4 • NHA TRANG', w * 0.5, h * 0.38);
    ctx.fillStyle = '#ffffff'; ctx.font = '700 34px "Segoe UI", Arial, sans-serif';
    ctx.fillText('CHÀO MỪNG ĐẾN VỚI THÀNH PHỐ BIỂN KHÁNH HÒA', w * 0.5, h * 0.68);
  });
}

function makeSoftPoolTex() {
  return makeCanvasTex(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0.0, 'rgba(255, 228, 175, 0.55)');
    g.addColorStop(0.32, 'rgba(255, 214, 148, 0.28)');
    g.addColorStop(0.68, 'rgba(255, 198, 126, 0.08)');
    g.addColorStop(1.0, 'rgba(255, 185, 110, 0.0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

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
    depth, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 2, curveSegments: 24,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

function makeWedgePlanterGeo(rIn, rOut, halfAng, height, segs = 12) {
  const shape = new THREE.Shape();
  for (let i = 0; i <= segs; i++) {
    const a = -halfAng + (i / segs) * (halfAng * 2);
    const x = Math.cos(a) * rOut, y = Math.sin(a) * rOut;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const a = -halfAng + (i / segs) * (halfAng * 2);
    shape.lineTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 10 });
  geo.rotateX(Math.PI * 0.5);
  geo.translate(0, height, 0);
  return geo;
}

function makeBatcher() {
  const map = new Map();
  const q = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4();
  const p = new THREE.Vector3(), s = new THREE.Vector3();
  return {
    add(mat, geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, castShadow = true) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      e.set(rx, ry, rz, 'YXZ'); q.setFromEuler(e); p.set(x, y, z); s.set(sx, sy, sz); m.compose(p, q, s);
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
  const createdBodies = [];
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
    createdBodies.push(rb);
  };
  const addFixedCyl = (cx, cy, cz, hh, r) => {
    if (!RAPIER || !world) return;
    const rb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx, cy, cz));
    world.createCollider(RAPIER.ColliderDesc.cylinder(hh, r).setFriction(0.85), rb);
    createdBodies.push(rb);
  };

  // 1) Vật liệu PBR chuẩn linear-space cho Tháp Trầm Hương v6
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
          vec3 _deep = vec3(0.003, 0.015, 0.068);
          vec3 _sky  = vec3(0.011, 0.056, 0.175);
          diffuseColor.rgb = mix(_deep, _sky, smoothstep(0.0, 0.90, _h));
          float _isBud = step(17.8, vThWPos.y);
          float _fy = fract((vThWPos.y - 0.65) / 3.40);
          float _band = smoothstep(0.08, 0.15, _fy) * (1.0 - smoothstep(0.85, 0.92, _fy));
          float _roomVar = 0.60 + 0.40 * sin(floor((vThWPos.y - 0.65) / 3.40) * 2.3 + _ang * 5.0);
          float _var = mix(_roomVar, 0.78 + 0.22 * smoothstep(18.0, 24.5, vThWPos.y), _isBud);
          float _litMask = mix(_band, 0.88, _isBud);`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          // Thực tế ban đêm (YouTube night walk & Alamy 2024): bên trong kính hắt XANH DƯƠNG SÂU!
          totalEmissiveRadiance += vec3(0.10, 0.44, 1.0) * _litMask * _var * uThEmit * uThNight;`
        );
    };
    m.customProgramCacheKey = () => isPhysical ? 'ntTramHuongGlassPhysV5' : 'ntTramHuongGlassStdV5';
    return m;
  };

  const makeGradientTowerStucco = (hexColor, roughness, gradStrength, cacheKey) => {
    const m = trackMat(new THREE.MeshStandardMaterial({
      color: hexColor, roughness, metalness: 0.03, side: THREE.DoubleSide, shadowSide: THREE.FrontSide,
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
          // Thực tế ban đêm: đèn hắt mặt ngoài từ chân tháp lên tạo tương phản sáng–tối khối 3D rõ nét!
          float _up = uThNight * (0.008 + uGradStr * exp(-max(0.0, vThWPos.y - 0.5) * 0.19));
          totalEmissiveRadiance += vec3(0.86, 0.93, 1.0) * _up;`
        );
    };
    m.customProgramCacheKey = () => cacheKey;
    return m;
  };

  const matTowerWhite = makeGradientTowerStucco(0xf7f5f0, 0.46, 0.14, 'ntThStuccoWhiteV6');
  const matTowerWave = makeGradientTowerStucco(0xf0e9da, 0.56, 0.18, 'ntThStuccoWaveV6');
  const matTowerSpandrel = trackMat(new THREE.MeshStandardMaterial({
    color: 0xdad9d3, roughness: 0.56, metalness: 0.04,
  }));
  const matTowerGold = trackMat(new THREE.MeshStandardMaterial({
    color: 0xe3be74, roughness: 0.34, metalness: 0.42, emissive: 0xffd28a, emissiveIntensity: 0.0,
  }));
  const matTowerMullion = trackMat(new THREE.MeshStandardMaterial({
    color: 0x1f2d3d, roughness: 0.28, metalness: 0.68,
  }));
  const matTowerPlinth = trackMat(new THREE.MeshStandardMaterial({
    color: 0xd0d5da, roughness: 0.72, metalness: 0.04,
  }));
  const matTowerSwallow = trackMat(new THREE.MeshStandardMaterial({
    color: 0xe8cf94, roughness: 0.38, metalness: 0.28, emissive: 0xffe4a8, emissiveIntensity: 0.0,
  }));
  const matGlassCore = makeCobaltGlassMat(true, 0.52);
  const matBudWin = makeCobaltGlassMat(false, 1.15);

  // Gom unique oldMat vào Set trước khi dispose() để tránh double-dispose!
  if (thRoot) {
    const oldMatsToDispose = new Set();
    thRoot.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      const oldMat = o.material;
      let next = oldMat;
      if (o.name.includes('GlassCore')) next = matGlassCore;
      else if (o.name.includes('BudWindows')) next = matBudWin;
      else if (o.name.includes('Spandrels')) next = matTowerSpandrel;
      else if (o.name.includes('PetalGoldTrim')) next = matTowerGold;
      else if (o.name.includes('Petals') || o.name.includes('BudFrames') || o.name.includes('RoofParapet')) next = matTowerWhite;
      else if (o.name.includes('Waves')) next = matTowerWave;
      else if (o.name.includes('Mullions')) next = matTowerMullion;
      else if (o.name.includes('Plinth')) next = matTowerPlinth;
      else if (o.name.includes('Swallows')) next = matTowerSwallow;
      if (next !== oldMat) {
        if (Array.isArray(oldMat)) oldMat.forEach((mm) => { if (mm) oldMatsToDispose.add(mm); });
        else if (oldMat) oldMatsToDispose.add(oldMat);
        o.material = next;
      }
    });
    for (const mm of oldMatsToDispose) mm.dispose?.();
  }

  // Vật liệu khu vực Quảng trường & Công viên
  const thYaw = 0.138;
  const csT = Math.cos(thYaw), ssT = Math.sin(thYaw);
  const toTh = (lx, lz) => [thX - 0.5 + lx * csT + lz * ssT, thZ + 2.0 - lx * ssT + lz * csT];

  const foliageTex = trackTex(makeFoliageTex());
  const palmFrondTex = trackTex(makePalmFrondTex());
  const hedgeTex = trackTex(makeHedgeTex(5, 1));
  const turfTex = trackTex(makeHedgeTex(6, 4, '#2a5a24', '#1f461b', '#31682a', '#3f7934'));
  const floralRedTex = trackTex(makeFloralBedTex('#be2b58', '#df6896', '#e3a528'));
  const floralGoldTex = trackTex(makeFloralBedTex('#d98d1a', '#e8b93a', '#c93855'));
  const teakTex = trackTex(makeTeakDeckTex());
  const towerTerraceTex = trackTex(makeTowerTerraceTex(45.0, 52.0, 0.5, -2.0, thYaw));
  const northParkTex = trackTex(makeNorthParkTex(45.0, 66.0, -6.3, 8.0));
  const sq24Tex = trackTex(makeRealSquare24Tex(45.0, 205.4));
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
  // BỎ polygonOffset trên matLawn để không bao giờ nuốt lối đi / vòng đá!
  const matLawn = trackMat(new THREE.MeshStandardMaterial({ map: turfTex, roughness: 0.94 }));
  const matGrass = trackMat(new THREE.MeshStandardMaterial({ map: turfTex, roughness: 0.92 }));
  const matFloralRed = trackMat(new THREE.MeshStandardMaterial({ map: floralRedTex, roughness: 0.88 }));
  const matFloralGold = trackMat(new THREE.MeshStandardMaterial({ map: floralGoldTex, roughness: 0.88 }));
  const matLeafDark = trackMat(new THREE.MeshStandardMaterial({ color: 0x1c491d, map: foliageTex, roughness: 0.88 }));
  const matLeafMid = trackMat(new THREE.MeshStandardMaterial({ color: 0x2a6127, map: foliageTex, roughness: 0.86 }));
  const matLeafBright = trackMat(new THREE.MeshStandardMaterial({ color: 0x397430, map: foliageTex, roughness: 0.84 }));
  const matPalmFrond = trackMat(new THREE.MeshStandardMaterial({ map: palmFrondTex, alphaTest: 0.45, roughness: 0.78, side: THREE.DoubleSide }));
  const matTrunk = trackMat(new THREE.MeshStandardMaterial({ color: 0x564130, roughness: 0.94 }));
  const matWhiteWash = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6eaed, roughness: 0.84 }));
  const matFlowerRed = trackMat(new THREE.MeshStandardMaterial({ color: 0xc42b57, roughness: 0.82 }));
  const matFlowerPink = trackMat(new THREE.MeshStandardMaterial({ color: 0xd96b98, roughness: 0.82 }));
  const matWater = trackMat(new THREE.MeshStandardMaterial({ color: 0x18607a, roughness: 0.08, metalness: 0.34 }));
  const matSteel = trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.78, roughness: 0.24 }));
  const matGold = trackMat(new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.82, roughness: 0.26 }));
  const matRedCarpet = trackMat(new THREE.MeshStandardMaterial({ color: 0xa61e22, roughness: 0.72 }));
  const matLampHead = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: 0xffe0a3, emissiveIntensity: 0.0, roughness: 0.30 }));
  const matBenchWood = trackMat(new THREE.MeshStandardMaterial({ color: 0x845534, roughness: 0.78 }));
  const matUmbCream = trackMat(new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: 0.76, side: THREE.DoubleSide }));
  const matUmbBlue = trackMat(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.76, side: THREE.DoubleSide }));

  const B = makeBatcher();

  // Tán cây nhiệt đới xoè rộng kiểu bàng/me Tây (hoà thành mảng rừng xanh thẫm như ảnh @dinhlove79!)
  // Thẻ lá botanical alpha-cutout đồng bộ với cây phố city_nt.js (bỏ bánh kếp icosphere!)
  const makePlazaLeafTex = () => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const ctx = cv.getContext('2d');
    const cols = ['#1e4d22', '#286429', '#35792e', '#458d34'];
    for (let i = 0; i < 48; i++) {
      const a = i * 2.39996;
      const r = Math.sqrt((i + 0.5) / 48) * 90;
      ctx.save(); ctx.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); ctx.rotate(a + 0.5);
      ctx.fillStyle = cols[i % 4];
      ctx.beginPath(); ctx.ellipse(0, 0, 28, 13, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const matPlazaLeaf = trackMat(new THREE.MeshStandardMaterial({ map: makePlazaLeafTex(), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.80 }));

  const addLushTree = (tx, tz, sc = 1.0, seed = 0, castSh = false) => {
    const th = (2.6 + hash2(seed, 1.4) * 1.15) * sc;
    B.add(matTrunk, new THREE.CylinderGeometry(0.13 * sc, 0.24 * sc, th, 7), tx, yPlaza + th * 0.5, tz, 0, seed, (hash2(seed, 2.2) - 0.5) * 0.08, 1, 1, 1, castSh);
    for (let br = 0; br < 3; br++) {
      const ba = seed * 1.3 + (br / 3) * Math.PI * 2;
      const bg = new THREE.CylinderGeometry(0.055 * sc, 0.11 * sc, 1.55 * sc, 5);
      bg.translate(0, 0.775 * sc, 0);
      B.add(matTrunk, bg, tx, yPlaza + th * 0.78, tz, Math.sin(ba) * 0.46, ba, -Math.cos(ba) * 0.46, 1, 1, 1, false);
    }
    for (let k = 0; k < 20; k++) {
      const phi = k * 2.39996 + seed;
      const t = (k + 0.5) / 20;
      const ringR = Math.pow(t, 0.54) * 2.65 * sc;
      const cx = tx + Math.cos(phi) * ringR;
      const cz = tz + Math.sin(phi) * ringR;
      const cy = yPlaza + th + (0.28 + (1.0 - t * 0.58) * 1.55 + Math.sin(k * 2.7 + seed) * 0.18) * sc;
      const sz = (2.15 + (k % 4) * 0.28) * sc;
      B.add(matPlazaLeaf, new THREE.PlaneGeometry(sz, sz * 0.86), cx, cy, cz, (k % 2 ? 0.52 : -0.44), phi + (k % 3) * 0.4, (hash2(seed, k) - 0.5) * 0.4, 1, 1, 1, false);
    }
  };

  // Cây dừa biển cong nghiêng với 14 tàu lá gấp chữ V (±22°) bớt rũ gãy -> dày dặn mọi góc nhìn!
  const addLeaningPalm = (px, pz, py, height = 9.8, leanAngle = 0.0, leanAmt = 2.5, seed = 0) => {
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
      B.add(s === 1 ? matWhiteWash : matTrunk, new THREE.CylinderGeometry(rTop, rBot, len + 0.08, 7), mx, my, mz, eul.x, eul.y, eul.z, 1, 1, 1, true);
      prevX = curX; prevY = curY; prevZ = curZ;
    }
    const nFronds = 14;
    for (let f = 0; f < nFronds; f++) {
      const fa = (f / nFronds) * Math.PI * 2 + seed * 0.7;
      const pitchBase = f % 3 === 0 ? 0.42 : (f % 3 === 1 ? 0.20 : 0.0);
      const flen = 3.9 + (f % 3) * 0.42;
      const segF = 3;
      let fx = prevX, fy = prevY, fz = prevZ;
      for (let k = 0; k < segF; k++) {
        const u0 = k / segF, u1 = (k + 1) / segF;
        const slen = flen / segF;
        const elev = pitchBase - (k * 0.28);
        const nx = fx + Math.cos(fa) * Math.cos(elev) * slen;
        const ny = fy + Math.sin(elev) * slen;
        const nz = fz + Math.sin(fa) * Math.cos(elev) * slen;
        const mx = (fx + nx) * 0.5, my = (fy + ny) * 0.5, mz = (fz + nz) * 0.5;
        const pitchSeg = Math.atan2(ny - fy, Math.hypot(nx - fx, nz - fz));
        // Hai nửa lá gập chữ V ±22° tạo khối 3D đầy đặn khi nhìn ngang từ mặt đất!
        for (const side of [-1, 1]) {
          const half = new THREE.PlaneGeometry(slen * 1.14, 0.74);
          half.rotateX(-Math.PI * 0.5);
          half.translate(0, 0, side * 0.36);
          half.rotateX(side * 0.38);
          const uv = half.attributes.uv;
          for (let vi = 0; vi < uv.count; vi++) {
            uv.setX(vi, u0 + uv.getX(vi) * (u1 - u0));
            uv.setY(vi, side > 0 ? 0.5 + uv.getY(vi) * 0.5 : uv.getY(vi) * 0.5);
          }
          B.add(matPalmFrond, half, mx, my, mz, 0, -fa, pitchSeg, 1, 1, 1, k < 2);
        }
        fx = nx; fy = ny; fz = nz;
      }
    }
  };

  // 2) NỀN SÂN THÁP TRẦM HƯƠNG (căn chuẩn tâm tháp, tỉ lệ 45×52 m)
  const towerTerrace = new THREE.Mesh(
    new THREE.PlaneGeometry(45.0, 52.0),
    trackMat(new THREE.MeshStandardMaterial({
      map: towerTerraceTex, roughness: 0.80, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    }))
  );
  towerTerrace.rotation.order = 'YXZ';
  towerTerrace.rotation.set(-Math.PI * 0.5, thYaw, 0);
  towerTerrace.position.set(thX - 0.5, yPlaza + 0.026, thZ + 2.0);
  towerTerrace.receiveShadow = true;
  group.add(towerTerrace);

  B.add(matSlate, new THREE.CylinderGeometry(13.45, 13.65, 0.06, 40), thX, yPlaza + 0.03, thZ, 0, 0, 0, 1, 1, 1, false);

  // 5 thảm cỏ hình thang/tam giác cong lớn sạch sẽ + bụi cây nhỏ tự nhiên sát góc trong (bỏ hoàn toàn đệm rùa!)
  const wingOff = (26.0 * Math.PI) / 180.0;
  for (let i = 0; i < 5; i++) {
    const a = wingOff + (i / 5) * Math.PI * 2;
    B.add(matLightStone, makeWedgePlanterGeo(12.1, 19.8, 0.36, 0.16, 10), thX, yPlaza + 0.02, thZ, 0, -a, 0, 1, 1, 1, false);
    B.add(matLawn, makeWedgePlanterGeo(12.45, 19.45, 0.33, 0.18, 10), thX, yPlaza + 0.04, thZ, 0, -a, 0, 1, 1, 1, false);
    for (let k = -2; k <= 2; k++) {
      const sa = a + k * 0.10 + (hash2(i, k) - 0.5) * 0.04;
      const sr = 13.2 + (Math.abs(k) % 2) * 0.9;
      const sx = thX + Math.cos(sa) * sr, sz = thZ + Math.sin(sa) * sr;
      const rr = 0.26 + hash2(k, i) * 0.16;
      B.add(k % 2 === 0 ? matLeafDark : matLeafMid, new THREE.IcosahedronGeometry(rr, 1), sx, yPlaza + 0.28 + rr * 0.4, sz, 0, i + k, 0, 1.15, 0.72, 1.08, false);
    }
  }

  // Bờ kè biển phía Đông Tháp Trầm Hương + dải bồn cây bụi liên tục + 6 cây tán gọn rậm rạp (khớp ảnh @dinhlove79!)
  const [mwX, mwZ] = toTh(22.3, 0);
  B.addBox(matLightStone, 0.55, 0.95, 51.4, mwX, yPlaza - 0.34, mwZ, thYaw, false);
  B.addBox(matWhiteArch, 0.68, 0.14, 51.6, mwX, yPlaza + 0.14, mwZ, thYaw, false);
  addFixedBox(mwX, yPlaza + 0.2, mwZ, 0.45, 0.9, 25.7, thYaw);
  const [ebX, ebZ] = toTh(20.4, 0.0);
  B.addBox(matLightStone, 2.7, 0.16, 42.6, ebX, yPlaza + 0.08, ebZ, thYaw, false);
  B.addBox(matHedge, 2.2, 0.28, 42.0, ebX, yPlaza + 0.18, ebZ, thYaw, false);
  for (let i = 0; i < 6; i++) {
    const [tx, tz] = toTh(20.4, -15.5 + i * 6.2);
    addLushTree(tx, tz, 0.72 + (i % 2) * 0.12, i * 1.4, true);
  }
  for (let k = -9; k <= 9; k++) {
    const [sx, sz] = toTh(20.3 + (k % 2) * 0.25, k * 2.1);
    B.add(k % 2 === 0 ? matLeafDark : matLeafMid, new THREE.IcosahedronGeometry(0.55 + (Math.abs(k) % 2) * 0.18, 1), sx, yPlaza + 0.52, sz, 0, k, 0, 1.35, 0.62, 1.25, false);
  }
  for (let st = 0; st < 5; st++) {
    const [bx, bz] = toTh(23.1 + st * 0.55, -16.5);
    B.addBox(matBrick, 0.58, 0.24, 9.5, bx, yPlaza - 0.05 - st * 0.18, bz, thYaw, false);
  }

  // 3) TIỀN SẢNH PHÍA NAM: thảm cỏ ô-liu tối + lối đá đi xuyên qua 2 cổng vòm + dãy 10 vòm sóng VUÔNG GÓC đường Trần Phú!
  const [fcLawnX, fcLawnZ] = toTh(-0.5, 31.8);
  const fcLawnMesh = new THREE.Mesh(new THREE.PlaneGeometry(46.0, 12.6), matLawn);
  fcLawnMesh.rotation.order = 'YXZ';
  fcLawnMesh.rotation.set(-Math.PI * 0.5, thYaw, 0);
  fcLawnMesh.position.set(fcLawnX, yPlaza + 0.018, fcLawnZ);
  fcLawnMesh.receiveShadow = true;
  group.add(fcLawnMesh);

  const addSculpturalWhiteArchway = (lx, lz, yawLocal, baseOuterR = 2.48, baseLegH = 3.25, ribs = 5) => {
    const [ax, az] = toTh(lx, lz);
    const ry = thYaw + yawLocal;
    B.addBox(matBrick, baseOuterR * 2.22, 0.22, 4.6, ax, yPlaza + 0.11, az, ry, false);
    B.addBox(matLightStone, baseOuterR * 2.32, 0.08, 4.8, ax, yPlaza + 0.20, az, ry, false);
    // Lối đi lát đá sáng chạy thẳng xuyên qua cổng vòm nối bãi gạch hồng lên sân tháp!
    const [pwX, pwZ] = toTh(lx, lz + 1.0);
    B.addBox(matLightStone, baseOuterR * 2.05, 0.06, 13.5, pwX, yPlaza + 0.03, pwZ, thYaw, false);
    const totalSpan = (ribs - 1) * 0.82;
    for (let r = 0; r < ribs; r++) {
      const f = (r - (ribs - 1) * 0.5) * 0.82;
      const distNorm = Math.abs(r - (ribs - 1) * 0.5) / Math.max(1, (ribs - 1) * 0.5);
      const sc = 1.0 - distNorm * 0.13;
      const rx = ax + Math.sin(ry) * f, rz = az + Math.cos(ry) * f;
      B.add(matWhiteArch, makeSlimArchGeo(baseOuterR * sc, (baseOuterR - 0.28) * sc, baseLegH * sc, 0.20), rx, yPlaza + 0.22, rz, 0, ry, 0, 1, 1, 1, true);
    }
    // 2 thanh giằng dọc mảnh nối liền 5 nhịp vòm trắng
    for (const sSide of [-1, 1]) {
      const sx = ax + Math.cos(ry) * sSide * (baseOuterR * 0.72);
      const sz = az - Math.sin(ry) * sSide * (baseOuterR * 0.72);
      B.addBox(matWhiteArch, 0.12, 0.12, totalSpan + 0.2, sx, yPlaza + baseLegH + baseOuterR * 0.62, sz, ry, true);
      addFixedBox(ax + Math.cos(ry) * sSide * (baseOuterR - 0.16), yPlaza + 1.8, az - Math.sin(ry) * sSide * (baseOuterR - 0.16), 0.35, 1.8, 2.2, ry);
      // Bụi hoa thấp kết cấu mịn ôm hai chân cổng (bỏ dáng bánh cupcake!)
      const fx = ax + Math.cos(ry) * sSide * (baseOuterR + 0.65);
      const fz = az - Math.sin(ry) * sSide * (baseOuterR + 0.65);
      B.addBox(sSide > 0 ? matFloralRed : matFloralGold, 1.35, 0.32, 2.2, fx, yPlaza + 0.16, fz, ry, false);
      for (let t = -1; t <= 1; t++) {
        B.add(sSide > 0 ? matFlowerRed : matFlowerPink, new THREE.IcosahedronGeometry(0.16, 1), fx + Math.sin(ry) * t * 0.45, yPlaza + 0.38, fz + Math.cos(ry) * t * 0.45, 0, t, 0, 1.2, 0.7, 1.1, false);
      }
    }
  };
  addSculpturalWhiteArchway(-13.8, 29.0, 0, 2.48, 3.25, 5);
  addSculpturalWhiteArchway(13.8, 29.0, 0, 2.48, 3.25, 5);

  // Dãy 10 vòm sóng trắng VUÔNG GÓC đường Trần Phú (ry = thYaw, hết lỗi hàng rào xoay 90°!) + 2 thanh giằng dọc
  const wStart = 3.5, wStep = 1.35, wCount = 10;
  for (let i = 0; i < wCount; i++) {
    const [px, pz] = toTh(-21.0, wStart + i * wStep);
    const waveH = 1.65 + 1.25 * Math.sin((i / (wCount - 1)) * Math.PI);
    B.add(matWhiteArch, makeSlimArchGeo(1.18, 0.94, waveH, 0.16), px, yPlaza + 0.04, pz, 0, thYaw, 0, 1, 1, 1, true);
  }
  const wMidZ = wStart + (wCount - 1) * wStep * 0.5;
  for (const sSide of [-1, 1]) {
    const [stx, stz] = toTh(-21.0 + sSide * 0.98, wMidZ);
    B.addBox(matWhiteArch, 0.10, 0.10, (wCount - 1) * wStep + 0.2, stx, yPlaza + 2.38, stz, thYaw, true);
  }
  const [westColX, westColZ] = toTh(-21.0, wMidZ);
  addFixedBox(westColX, yPlaza + 1.4, westColZ, 1.15, 1.4, (wCount * wStep) * 0.5, thYaw);

  // Bức tường bia tên "THÁP TRẦM HƯƠNG" gắn huy hiệu tròn vàng quay thẳng ra đường Trần Phú (theo ảnh du khách chụp gần!)
  const thMonTex = trackTex(makeCanvasTex(1024, 340, (ctx, w, h) => {
    ctx.fillStyle = '#ecebe6';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#9aa1a8';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    // Huy hiệu tròn biểu tượng búp sen Tháp Trầm Hương bên trái
    const ecx = 165, ecy = h * 0.5;
    ctx.fillStyle = '#0d4a84';
    ctx.beginPath(); ctx.arc(ecx, ecy, 88, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#d4a644';
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.fillStyle = '#f8f6f0';
    ctx.beginPath();
    ctx.moveTo(ecx, ecy - 58);
    ctx.quadraticCurveTo(ecx + 32, ecy - 4, ecx + 22, ecy + 44);
    ctx.lineTo(ecx - 22, ecy + 44);
    ctx.quadraticCurveTo(ecx - 32, ecy - 4, ecx, ecy - 58);
    ctx.closePath();
    ctx.fill();
    // Chữ nổi vàng kim "THÁP TRẦM HƯƠNG"
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#9e721e';
    ctx.font = '900 72px "Segoe UI", Arial, sans-serif';
    ctx.fillText('THÁP TRẦM HƯƠNG', 284, h * 0.44);
    ctx.fillStyle = '#475569';
    ctx.font = '700 32px "Segoe UI", Arial, sans-serif';
    ctx.fillText('TRAM HUONG TOWER • NHA TRANG', 286, h * 0.69);
  }));
  const thMonMat = trackMat(new THREE.MeshStandardMaterial({
    map: thMonTex, roughness: 0.42, metalness: 0.14,
    emissive: 0xffffff, emissiveMap: thMonTex, emissiveIntensity: 0.0,
  }));
  const [tmX, tmZ] = toTh(-21.8, 18.8);
  const tmMesh = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 1.85, 0.42),
    [matLightStone, matLightStone, matLightStone, matLightStone, thMonMat, thMonMat],
  );
  tmMesh.position.set(tmX, yPlaza + 0.96, tmZ);
  tmMesh.rotation.y = thYaw - Math.PI * 0.5;
  tmMesh.castShadow = true;
  tmMesh.receiveShadow = true;
  group.add(tmMesh);
  addFixedBox(tmX, yPlaza + 0.95, tmZ, 0.35, 1.0, 2.9, thYaw);

  // Sàn gỗ tếch ghép ván thật chính giữa hai cổng vòm trắng
  const [dkX, dkZ] = toTh(0, 29.5);
  B.addBox(matTimberDeck, 21.2, 0.34, 7.4, dkX, yPlaza + 0.17, dkZ, thYaw, false);
  B.addBox(matBrick, 21.8, 0.15, 8.0, dkX, yPlaza + 0.075, dkZ, thYaw, false);

  // Bệ cây xanh cắt tỉa (14,6 m) + CHỮ NỔI 3D "WELCOME TO NHA TRANG" (~12,1 m) + bồn hoa thảm tự nhiên
  const [wlX, wlZ] = toTh(0, 34.4);
  B.addBox(matLightStone, 22.8, 0.18, 3.0, wlX, yPlaza + 0.09, wlZ, thYaw, false);
  B.addBox(matGrass, 22.2, 0.24, 2.55, wlX, yPlaza + 0.13, wlZ, thYaw, false);
  const [hgX, hgZ] = toTh(0, 34.50);
  B.addBox(matHedge, 14.6, 0.68, 1.05, hgX, yPlaza + 0.54, hgZ, thYaw, true);
  addFixedBox(hgX, yPlaza + 0.65, hgZ, 7.4, 0.70, 0.62, thYaw);
  for (const sSide of [-1, 1]) {
    const [fx, fz] = toTh(sSide * 9.05, 34.50);
    B.addBox(matHedge, 2.7, 0.30, 1.20, fx, yPlaza + 0.32, fz, thYaw, false);
    B.addBox(sSide < 0 ? matFloralRed : matFloralGold, 2.55, 0.14, 1.04, fx, yPlaza + 0.50, fz, thYaw, false);
    for (let k = -4; k <= 4; k++) {
      const [bx, bz] = toTh(sSide * 9.05 + k * 0.24, 34.50 + (hash2(sSide, k) - 0.5) * 0.55);
      B.add(k % 2 === 0 ? matFlowerRed : matFlowerPink, new THREE.IcosahedronGeometry(0.11 + (Math.abs(k) % 2) * 0.03, 1), bx, yPlaza + 0.60, bz, 0, k, 0, 1.2, 0.65, 1.1, false);
    }
  }
  const [wSignX, wSignZ] = toTh(0, 34.54);
  add3DBlockText(B, matLetter3D, matLetterBack, 'WELCOME TO NHA TRANG', wSignX, yPlaza + 0.88, wSignZ, thYaw, 0.72, 0.20, 0.105);

  // Vạch sang đường phẳng sát mặt nhựa y = 0.008 (xoá hộp dày 3 cm từng nuốt bóng tiếp xúc gầm xe!)
  const matZebra = trackMat(new THREE.MeshStandardMaterial({
    color: 0xe6ecf2,
    roughness: 0.48,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  }));
  const zGeo = new THREE.PlaneGeometry(0.48, 3.6);
  zGeo.rotateX(-Math.PI * 0.5);
  const zebraList = [];
  for (const [cx, cz, cyaw] of [[-46.2, -28.0, 0.11], [-41.8, 22.0, 0.11], [-36.4, 74.0, 0.11]]) {
    for (let s = -9; s <= 9; s++) {
      if (Math.abs(s) <= 2) continue;
      const off = s * 1.08;
      zebraList.push([cx + Math.cos(cyaw) * off, cz - Math.sin(cyaw) * off, cyaw]);
    }
  }
  const zebraMesh = new THREE.InstancedMesh(zGeo, matZebra, zebraList.length);
  zebraMesh.receiveShadow = true;
  zebraMesh.renderOrder = 1;
  const zD = new THREE.Object3D();
  for (let i = 0; i < zebraList.length; i++) {
    zD.position.set(zebraList[i][0], 0.008, zebraList[i][1]);
    zD.rotation.set(0, zebraList[i][2], 0);
    zD.updateMatrix();
    zebraMesh.setMatrixAt(i, zD.matrix);
  }
  zebraMesh.instanceMatrix.needsUpdate = true;
  group.add(zebraMesh);

  // 4) QUẢNG TRƯỜNG 2/4 — 1 MẶT PHẲNG LIỀN MẠCH 45×205,4 m (xoá sạch apronMesh & vết nối ngang!)
  const sqX = 15.2, sqZ = 140.0, sqYaw = 0.138;
  const cs = Math.cos(sqYaw), ss = Math.sin(sqYaw);
  const toSq = (lx, lz) => [sqX + lx * cs + lz * ss, sqZ - lx * ss + lz * cs];

  const sqPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(45.0, 205.4),
    trackMat(new THREE.MeshStandardMaterial({
      map: sq24Tex, roughness: 0.82, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    }))
  );
  sqPlane.rotation.order = 'YXZ';
  sqPlane.rotation.set(-Math.PI * 0.5, sqYaw, 0);
  sqPlane.position.set(sqX - 3.7 * ss, yPlaza + 0.022, sqZ - 3.7 * cs);
  sqPlane.receiveShadow = true;
  group.add(sqPlane);

  // Dải cỏ xanh LIÊN TỤC có texture dọc hai bên Quảng trường 2/4 + ghế đá căn chuẩn bằng toSq()!
  for (const sideX of [-19.4, 19.6]) {
    const [gx, gz] = toSq(sideX, 5.0);
    B.addBox(matLightStone, 3.5, 0.12, 166.0, gx, yPlaza + 0.06, gz, sqYaw, false);
    B.addBox(matGrass, 3.0, 0.16, 165.0, gx, yPlaza + 0.09, gz, sqYaw, false);
    for (let seg = 0; seg < 5; seg++) {
      const lz = -62 + seg * 34;
      const [lx, lzz] = toSq(sideX + (sideX < 0 ? 1.0 : -1.0), lz + 14.0);
      B.add(matSteel, new THREE.CylinderGeometry(0.06, 0.10, 4.4, 7), lx, yPlaza + 2.2, lzz, 0, 0, 0, 1, 1, 1, true);
      B.addBox(matLampHead, 0.36, 0.14, 0.24, lx, yPlaza + 4.45, lzz, sqYaw, false);
      const seatX = sideX + (sideX < 0 ? 2.4 : -2.4);
      const [bx, bz] = toSq(seatX, lz);
      const [leg1X, leg1Z] = toSq(seatX, lz - 0.82);
      const [leg2X, leg2Z] = toSq(seatX, lz + 0.82);
      B.addBox(matBenchWood, 0.55, 0.10, 2.2, bx, yPlaza + 0.46, bz, sqYaw, false);
      B.addBox(matSlate, 0.50, 0.42, 0.16, leg1X, yPlaza + 0.21, leg1Z, sqYaw, false);
      B.addBox(matSlate, 0.50, 0.42, 0.16, leg2X, yPlaza + 0.21, leg2Z, sqYaw, false);
    }
  }

  // Bờ kè biển phía Đông Quảng trường 2/4 kèm Rapier collider (chừa đúng 3 lối cầu thang!)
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
    addFixedBox(bx, yPlaza + 0.35, bz, 0.35, 0.65, 4.7, sqYaw);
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

  // 6) CÔNG VIÊN ĐÀI PHUN NƯỚC PHÍA BẮC — 1 MẶT PHẲNG DUY NHẤT (4 lối dạo + vòng đỏ hồng HIỆN 100%!)
  const [npX, npZ] = toTh(-0.2, -57.0); // mép Nam chạm đúng lz = -24.0 sát mép Bắc sân tháp (0 m chồng lấn!)
  const npMat = trackMat(new THREE.MeshStandardMaterial({
    map: northParkTex, transparent: true, alphaTest: 0.02, roughness: 0.90,
  }));
  const npPlane = new THREE.Mesh(new THREE.PlaneGeometry(45.0, 66.0), npMat);
  npPlane.rotation.order = 'YXZ';
  npPlane.rotation.set(-Math.PI * 0.5, thYaw, 0);
  npPlane.position.set(npX, yPlaza + 0.028, npZ);
  npPlane.receiveShadow = true;
  group.add(npPlane);

  const [pkX, pkZ] = toTh(-6.5, -49.0);
  B.add(matWhiteArch, new THREE.CylinderGeometry(3.6, 3.8, 0.62, 24), pkX, yPlaza + 0.42, pkZ, 0, 0, 0, 1, 1, 1, true);
  B.add(matWater, new THREE.CylinderGeometry(3.15, 3.15, 0.12, 24), pkX, yPlaza + 0.72, pkZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matWhiteArch, new THREE.CylinderGeometry(1.75, 0.62, 1.35, 18), pkX, yPlaza + 1.42, pkZ, 0, 0, 0, 1, 1, 1, true);
  B.add(matWater, new THREE.CylinderGeometry(1.52, 1.52, 0.08, 16), pkX, yPlaza + 2.08, pkZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matWhiteArch, new THREE.CylinderGeometry(0.95, 0.36, 1.05, 16), pkX, yPlaza + 2.55, pkZ, 0, 0, 0, 1, 1, 1, true);
  addFixedCyl(pkX, yPlaza + 0.6, pkZ, 0.65, 3.8);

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

  // Rặng cây bóng mát tán xoè rộng hoà vào nhau quanh công viên phía Bắc
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const rad = 14.6 + (i % 4) * 4.6;
    const [tx, tz] = toTh(-4.5 + Math.cos(a) * rad * 1.14, -52.0 + Math.sin(a) * rad * 0.98);
    if (tx < -25) continue;
    addLushTree(tx, tz, 1.04 + (i % 4) * 0.22, i * 1.7, i % 2 === 0);
  }
  for (const [gx, gz, gsc] of [
    [-8, -28, 1.24], [6, -29, 1.18], [15, -34, 1.20],
    [-16, -34, 1.28], [2, -78, 1.44], [14, -76, 1.32],
  ]) {
    const [tx, tz] = toTh(gx, gz);
    addLushTree(tx, tz, gsc, gx * 0.7, true);
  }

  // 10 cây dừa biển nghiêng gọn TRONG mép công viên Bắc (lz = -84..-28, KHÔNG đâm cầu thang gạch lz = -16.5!)
  for (let i = 0; i < 10; i++) {
    const lz = -84.0 + i * 6.2;
    const lx = 18.2 + (i % 3) * 1.35;
    const [px, pz] = toTh(lx, lz);
    const leanAng = -0.28 + (i % 3) * 0.18;
    addLeaningPalm(px, pz, yPlaza - 0.04, 9.2 + (i % 4) * 1.15, leanAng, 2.3 + (i % 2) * 0.85, i * 2.1);
  }

  // 7) 2 CỘT ĐÈN PHA CAO TRÊN BÃI HỒNG TIỀN SẢNH + 4 CỘT DỌC QUẢNG TRƯỜNG & 1 MESH QUẦNG ĐÈN ĐÊM GỘP
  const poolMat = trackMat(new THREE.MeshBasicMaterial({
    map: poolTex, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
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

  // 8) DÃY DÙ & GHẾ BÃI BIỂN (căn chuẩn bằng toSq() không bị lệch 8°!)
  for (let i = 0; i < 16; i++) {
    const lz = -95 + i * 16.5;
    const lx = 33.0 + (i % 2) * 7.0;
    const [ux, uz] = toSq(lx, lz);
    const [l1x, l1z] = toSq(lx + 0.2, lz - 0.72);
    const [l2x, l2z] = toSq(lx + 0.2, lz + 0.72);
    B.add(matSteel, new THREE.CylinderGeometry(0.038, 0.038, 2.4, 6), ux, 1.2, uz, 0, 0, 0, 1, 1, 1, false);
    B.add(i % 4 === 0 ? matUmbBlue : matUmbCream, new THREE.ConeGeometry(1.75, 0.62, 8, 1, true), ux, 2.38, uz, 0, i * 0.5, 0, 1, 1, 1, true);
    B.addBox(matUmbCream, 1.75, 0.22, 0.66, l1x, 0.24, l1z, sqYaw, false);
    B.addBox(matUmbCream, 1.75, 0.22, 0.66, l2x, 0.24, l2z, sqYaw, false);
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
      matTowerSwallow.emissiveIntensity = 0.10 * k;
      matLampHead.emissiveIntensity = 2.0 * k;
      matLetter3D.emissiveIntensity = 0.03 + 0.36 * k;
      thMonMat.emissiveIntensity = 0.34 * k;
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
          const bx = flagBaseX[i * 3], by = flagBaseX[i * 3 + 1];
          const t = Math.max(0, (bx - 0.14) / flagW);
          pos.setZ(i, Math.sin(t * 5.2 - timeSec * 4.2) * 0.28 * t + Math.sin(t * 9.5 - timeSec * 6.5 + by) * 0.08 * t);
        }
        pos.needsUpdate = true;
        flagGeo.computeVertexNormals();
      }
      sprayGroup.scale.set(1.0, 0.94 + 0.10 * Math.sin(timeSec * 5.4), 1.0);
      sprayGroup.rotation.y = timeSec * 0.7;
    },
    dispose() {
      group.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
      createdTextures.forEach((t) => t.dispose());
      createdMaterials.forEach((m) => m.dispose());
      if (world && createdBodies.length) {
        for (const rb of createdBodies) {
          try { world.removeRigidBody(rb); } catch { /* đã huỷ */ }
        }
        createdBodies.length = 0;
      }
      parent.remove(group);
    },
  };
}
