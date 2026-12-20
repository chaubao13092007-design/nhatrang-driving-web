import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAYER_MAIN_ONLY } from './city_nt.js?v=20261220audit1';

// Khu vực Tháp Trầm Hương & Quảng trường 2/4 Nha Trang — Dựng chuẩn 1:1 theo 3 video flycam TikTok thực tế:
// - Tháp Trầm Hương (tram_huong.glb 1:1 mét điêu khắc bằng Blender 5.3): 5 cánh sen trắng dày cong viền vàng champagne,
//   5 mặt kính xanh coban sâu với đố sàn 3D & mái đón, 5 cụm sóng đá trắng kem chân tháp khớp 100% OSM way 232454020,
//   đài quan sát búp sen chóp nhọn liền khối.
// - Sân tháp: đá granite xám đậm có vân hạt & mạch gạch, 5 lối nan quạt xám sáng căn thẳng vào 5 cửa tháp,
//   5 thảm cỏ & bụi cây tam giác bo viền đá dọc 5 cánh sóng, kè biển phía Đông & cầu thang gạch nâu góc Đông Bắc.
// - Tiền sảnh phía Nam: 2 cổng vòm bê tông trắng dày nhiều nhịp điêu khắc, sàn gỗ tếch ghép ván thật,
//   bệ cây cắt tỉa gắn CHỮ NỔI 3D "WELCOME TO NHA TRANG", dãy 6 vòm trắng ven Trần Phú, 2 cột đèn pha cao.
// - Quảng trường 2/4: gạch đá granite hồng đất nung có vân đá & mạch gạch + ngôi sao 4 cánh cong & thoi vàng cát chuẩn 1:1.
// - Công viên phía Bắc: lối vòng tròn đỏ hồng, đài phun nước 3 tầng có tia nước, rặng cây tán dày đổ bóng & 10 cây dừa nghiêng vươn ra cát NE.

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

function paintGraniteNoise(ctx, w, h, tile = 16, alphaVar = 0.065, seamAlpha = 0.16) {
  for (let y = 0; y < h; y += tile) {
    for (let x = 0; x < w; x += tile) {
      const n = hash2(x * 0.37, y * 0.53) - 0.5;
      ctx.fillStyle = n > 0
        ? `rgba(255,255,255,${(n * alphaVar * 2).toFixed(3)})`
        : `rgba(20,25,32,${(-n * alphaVar * 2).toFixed(3)})`;
      ctx.fillRect(x, y, tile, tile);
    }
  }
  // Hạt khoáng đá mịn tự nhiên (weathered granite speckle)
  for (let i = 0; i < Math.floor((w * h) / 48); i++) {
    const sx = hash2(i, 1.3) * w;
    const sy = hash2(i, 7.9) * h;
    const light = hash2(i, 3.1) > 0.5;
    ctx.fillStyle = light ? 'rgba(255,255,255,0.055)' : 'rgba(18,22,28,0.065)';
    ctx.fillRect(sx, sy, 2, 2);
  }
  // Mạch gạch đá chìm nhẹ
  ctx.strokeStyle = `rgba(38, 44, 52, ${seamAlpha})`;
  ctx.lineWidth = 1;
  for (let i = 0; i <= w; i += tile) {
    ctx.beginPath(); ctx.moveTo(i + 0.5, 0); ctx.lineTo(i + 0.5, h); ctx.stroke();
  }
  for (let j = 0; j <= h; j += tile) {
    ctx.beginPath(); ctx.moveTo(0, j + 0.5); ctx.lineTo(w, j + 0.5); ctx.stroke();
  }
}

// Nền sân đá granite xám đậm quanh Tháp Trầm Hương với 5 lối vào xám sáng hướng thẳng vào 5 cửa tháp
function makeTowerTerraceTex(thYaw = 0.138) {
  return makeCanvasTex(1024, 1024, (ctx, w, h) => {
    const cx = w * 0.5, cy = h * 0.5;
    // Nền đá granite xám đậm (slate grey) có vân & biến thiên màu nhẹ theo từng viên
    ctx.fillStyle = '#5c6670';
    ctx.fillRect(0, 0, w, h);
    paintGraniteNoise(ctx, w, h, 24, 0.08, 0.16);

    // 5 lối đi lát đá xám sáng hình nan quạt căn chuẩn vào 5 khe cửa kính (cánh tháp 26° + k*72° -> cửa 62° + k*72°)
    const wingOff = (26.0 * Math.PI) / 180.0;
    for (let i = 0; i < 5; i++) {
      const worldAng = wingOff + Math.PI / 5 + (i / 5) * Math.PI * 2;
      const canvasAng = worldAng + thYaw;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(canvasAng);
      const grad = ctx.createLinearGradient(85, 0, 470, 0);
      grad.addColorStop(0, '#c6cbd0');
      grad.addColorStop(1, '#a9b1b9');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(92, -32);
      ctx.lineTo(472, -82);
      ctx.lineTo(472, 82);
      ctx.lineTo(92, 32);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(56,64,74,0.28)';
      ctx.lineWidth = 3;
      ctx.stroke();
      // Mạch gạch dọc trên từng lối nan quạt
      ctx.strokeStyle = 'rgba(55,62,70,0.16)';
      ctx.lineWidth = 1.5;
      for (let d = 130; d < 460; d += 26) {
        const hw = 32 + ((d - 92) / 380) * 50;
        ctx.beginPath(); ctx.moveTo(d, -hw); ctx.lineTo(d, hw); ctx.stroke();
      }
      ctx.restore();
    }

    // Vòng đá granite sáng ôm quanh bệ chân 5 cánh tháp
    ctx.fillStyle = '#c4c9ce';
    ctx.beginPath();
    ctx.arc(cx, cy, 240, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 240, 0, Math.PI * 2);
    ctx.clip();
    paintGraniteNoise(ctx, w, h, 24, 0.05, 0.12);
    ctx.restore();
    ctx.strokeStyle = '#47505a';
    ctx.lineWidth = 7;
    ctx.stroke();

    // Viền bo đá sáng quanh mép sân tháp
    ctx.strokeStyle = '#d4d8dc';
    ctx.lineWidth = 18;
    ctx.strokeRect(9, 9, w - 18, h - 18);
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
      const r = Math.min(255, Math.max(0, 136 + v));
      const g = Math.min(255, Math.max(0, 94 + v * 0.72));
      const b = Math.min(255, Math.max(0, 62 + v * 0.55));
      ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
      ctx.fillRect(0, y + 1, w, plankH - 2);
      // Sớ gỗ tếch mảnh
      ctx.strokeStyle = 'rgba(58,34,18,0.16)';
      ctx.lineWidth = 1;
      for (let s = 0; s < 3; s++) {
        const sy = y + 3 + s * 4 + hash2(row, s) * 2;
        ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(w, sy + (hash2(s, row) - 0.5) * 2); ctx.stroke();
      }
      // Mối nối đầu ván so le
      const offset = (row % 3) * 170 + 70;
      ctx.fillStyle = 'rgba(34,20,10,0.48)';
      ctx.fillRect(offset % w, y, 2, plankH);
      ctx.fillRect((offset + 256) % w, y, 2, plankH);
      // Khe tối giữa các thanh gỗ
      ctx.fillStyle = 'rgba(32,18,10,0.52)';
      ctx.fillRect(0, y, w, 1.5);
    }
  }, 3, 2);
}

// Bề mặt hàng rào cây xanh cắt tỉa (boxwood hedge) cho bệ chữ "WELCOME TO NHA TRANG"
function makeHedgeTex() {
  return makeCanvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#254e24';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2200; i++) {
      const x = hash2(i, 1.7) * w;
      const y = hash2(i, 9.1) * h;
      const r = 2 + hash2(i, 4.3) * 3.5;
      const tone = hash2(i, 6.2);
      ctx.fillStyle = tone < 0.35 ? '#1c3e1c' : (tone < 0.72 ? '#2e612b' : '#3e7c36');
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 5, 1);
}

// Hoạ tiết mặt sân Quảng trường 2/4 CHUẨN 1:1 theo video flycam (@dinhlove79 & @flycamhenrycuong), bổ sung vân đá granite tự nhiên
function makeRealSquare24Tex() {
  return makeCanvasTex(1024, 2048, (ctx, w, h) => {
    ctx.fillStyle = '#b67872';
    ctx.fillRect(0, 0, w, h);
    paintGraniteNoise(ctx, w, h, 32, 0.072, 0.16);

    const bandW = 54;
    const colLeft = 232;
    const colRight = w - 232 - bandW;
    const bayH = 358;
    const topPad = 62;

    // 2 dải đá xám sáng chạy dọc
    ctx.fillStyle = '#dedfdc';
    ctx.fillRect(colLeft, topPad, bandW, h - topPad - 36);
    ctx.fillRect(colRight, topPad, bandW, h - topPad - 36);

    const nBays = 5;
    for (let b = 0; b <= nBays; b++) {
      const y = topPad + b * bayH;
      ctx.fillStyle = '#dedfdc';
      ctx.fillRect(24, y, w - 48, bandW);
    }

    const midX = w * 0.5;
    const innerW = colRight - (colLeft + bandW);
    for (let b = 0; b < nBays; b++) {
      const topY = topPad + b * bayH + bandW;
      const innerH = bayH - bandW;
      const midY = topY + innerH * 0.5;

      ctx.fillStyle = '#e5e7e4';
      ctx.fillRect(colLeft + bandW, topY, innerW, innerH);

      const rx = innerW * 0.45;
      const ry = innerH * 0.45;
      ctx.save();
      ctx.translate(midX, midY);

      ctx.fillStyle = '#8b929a';
      ctx.strokeStyle = '#3f464e';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-rx, -ry);
      ctx.quadraticCurveTo(0, -ry * 0.40, rx, -ry);
      ctx.quadraticCurveTo(rx * 0.40, 0, rx, ry);
      ctx.quadraticCurveTo(0, ry * 0.40, -rx, ry);
      ctx.quadraticCurveTo(-rx * 0.40, 0, -rx, -ry);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#4f565f';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 0.89, ry * 0.89, 0, 0, Math.PI * 2);
      ctx.stroke();

      const dm = Math.min(rx, ry) * 0.62;
      ctx.fillStyle = '#c5a076';
      ctx.strokeStyle = '#5e4e3f';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, -dm);
      ctx.lineTo(dm, 0);
      ctx.lineTo(0, dm);
      ctx.lineTo(-dm, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Phủ lớp hạt khoáng & mạch đá granite mịn lên toàn bộ hoa văn cho chân thực như đá lát ngoài trời
    paintGraniteNoise(ctx, w, h, 32, 0.038, 0.09);

    ctx.fillStyle = '#d4d6d3';
    ctx.fillRect(0, 0, 26, h);
    ctx.fillRect(w - 26, 0, 26, h);
  });
}

// Dựng chữ nổi 3D thật sự (khối đặc + viền hông tối nhẹ để đọc siêu rõ trên nền sáng & ban đêm!)
function add3DBlockText(batcher, matFace, matBack, text, centerX, baseY, centerZ, yaw, letterH = 0.94, depth = 0.24, strokeW = 0.135) {
  const GLYPHS = {
    A: [[0, 0, 0.48, 1], [1, 0, 0.52, 1], [0.22, 0.40, 0.78, 0.40]],
    C: [[0.1, 0.05, 0.9, 0.05], [0.1, 0.95, 0.9, 0.95], [0.06, 0.08, 0.06, 0.92]],
    E: [[0.08, 0, 0.08, 1], [0.08, 0.95, 0.9, 0.95], [0.08, 0.5, 0.74, 0.5], [0.08, 0.05, 0.9, 0.05]],
    G: [[0.1, 0.05, 0.9, 0.05], [0.1, 0.95, 0.9, 0.95], [0.06, 0.08, 0.06, 0.92], [0.92, 0.05, 0.92, 0.5], [0.52, 0.48, 0.92, 0.48]],
    H: [[0.1, 0, 0.1, 1], [0.9, 0, 0.9, 1], [0.1, 0.5, 0.9, 0.5]],
    L: [[0.1, 0, 0.1, 1], [0.1, 0.05, 0.92, 0.05]],
    M: [[0.06, 0, 0.06, 1], [0.94, 0, 0.94, 1], [0.08, 0.96, 0.5, 0.28], [0.92, 0.96, 0.5, 0.28]],
    N: [[0.1, 0, 0.1, 1], [0.9, 0, 0.9, 1], [0.12, 0.94, 0.88, 0.06]],
    O: [[0.1, 0.05, 0.9, 0.05], [0.1, 0.95, 0.9, 0.95], [0.08, 0.08, 0.08, 0.92], [0.92, 0.08, 0.92, 0.92]],
    R: [[0.1, 0, 0.1, 1], [0.1, 0.95, 0.85, 0.95], [0.85, 0.52, 0.85, 0.95], [0.1, 0.5, 0.85, 0.5], [0.46, 0.48, 0.92, 0.0]],
    T: [[0.0, 0.95, 1.0, 0.95], [0.5, 0, 0.5, 0.95]],
    W: [[0.04, 1, 0.24, 0], [0.24, 0, 0.5, 0.64], [0.5, 0.64, 0.76, 0], [0.76, 0, 0.96, 1]],
  };
  const charW = letterH * 0.64;
  const gap = letterH * 0.25;
  const spaceW = letterH * 0.48;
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
        const len = Math.hypot(dx, dy) + strokeW * 0.52;
        const mx = (lx0 + lx1) * 0.5;
        const my = (ly0 + ly1) * 0.5;
        const angZ = Math.atan2(dy, dx);
        const wx = centerX + mx * cs;
        const wz = centerZ - mx * ss;
        // Khối chân viền đậm lùi 0.04 m giúp chữ trắng nổi bật tuyệt đối cả trước nền tháp trắng lẫn ban đêm!
        const bx = wx - ss * 0.055;
        const bz = wz - cs * 0.055;
        batcher.add(matBack, new THREE.BoxGeometry(len + 0.045, strokeW + 0.045, depth * 0.92), bx, baseY + my, bz, 0, yaw, angZ, 1, 1, 1, false);
        batcher.add(matFace, new THREE.BoxGeometry(len, strokeW, depth * 0.65), wx + ss * 0.03, baseY + my, wz + cs * 0.03, 0, yaw, angZ, 1, 1, 1, true);
      }
    }
    cursor += charW + gap;
  }
}

// Lá cờ Tổ quốc Việt Nam (tỉ lệ 3:2 chuẩn, sao vàng 5 cánh sắc nét)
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

function makeSoftPoolTex() {
  return makeCanvasTex(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0.0, 'rgba(255, 232, 178, 0.90)');
    g.addColorStop(0.42, 'rgba(255, 196, 102, 0.40)');
    g.addColorStop(1.0, 'rgba(255, 160, 60, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

// Tạo vòm bê tông trắng dày điêu khắc (ExtrudeGeometry mặt cắt chữ U dày) thay vì ống dây mảnh
function makeThickArchGeo(outerR, innerR, legH, depth) {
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
    bevelThickness: 0.045,
    bevelSize: 0.035,
    bevelSegments: 2,
    curveSegments: 22,
  });
  geo.translate(0, 0, -depth * 0.5);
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

  // 1) Gán vật liệu PBR cao cấp cho mô hình Tháp Trầm Hương 1:1 mới (điêu khắc bằng Blender 5.3).
  // Đố ngang 6 tầng, đố dọc mảnh và mái đón cửa đã được dựng 3D THẬT trong GLB -> kính coban giữ sạch bóng mượt phản chiếu trời biển!
  const glassCoreMats = [];
  const budWinMats = [];
  const petalMats = [];
  const goldMats = [];
  const thNightU = { value: 0.0 };
  const makeCobaltGlassMat = (isPhysical, emitScale) => {
    const cls = isPhysical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
    const opts = isPhysical
      ? { color: 0x063f76, metalness: 0.42, roughness: 0.06, reflectivity: 1.0, clearcoat: 0.9, clearcoatRoughness: 0.08, side: THREE.DoubleSide }
      : { color: 0x0b528f, metalness: 0.36, roughness: 0.09, side: THREE.DoubleSide };
    const m = new cls(opts);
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
          // Sắc kính xanh coban sâu phản chiếu ánh trời biển, có chiều sâu tầng bên trong
          vec3 _deep = vec3(0.020, 0.14, 0.34);
          vec3 _sky  = vec3(0.055, 0.31, 0.62);
          diffuseColor.rgb = mix(_deep, _sky, smoothstep(0.0, 0.85, _h));
          float _roomVar = 0.58 + 0.42 * sin(floor((vThWPos.y - 0.7) / 3.65) * 2.1 + _ang * 5.0);`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          totalEmissiveRadiance += vec3(1.0, 0.74, 0.32) * _roomVar * uThEmit * uThNight;`
        );
    };
    m.customProgramCacheKey = () => isPhysical ? 'ntTramHuongGlassPhysV2' : 'ntTramHuongGlassStdV2';
    return m;
  };

  if (thRoot) {
    thRoot.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      if (o.name.includes('GlassCore')) {
        o.material = makeCobaltGlassMat(true, 0.82);
        glassCoreMats.push(o.material);
      } else if (o.name.includes('BudWindows')) {
        o.material = makeCobaltGlassMat(false, 1.25);
        budWinMats.push(o.material);
      } else if (o.name.includes('PetalGoldTrim')) {
        o.material = new THREE.MeshStandardMaterial({
          color: 0xe3be74,
          roughness: 0.34,
          metalness: 0.40,
          emissive: 0xffc86b,
          emissiveIntensity: 0.0,
        });
        goldMats.push(o.material);
      } else if (o.name.includes('Petals') || o.name.includes('BudFrames') || o.name.includes('RoofParapet')) {
        o.material = new THREE.MeshStandardMaterial({
          color: 0xf7f5f0,
          roughness: 0.46,
          metalness: 0.03,
          emissive: 0xffd596,
          emissiveIntensity: 0.0,
          side: THREE.DoubleSide,
          shadowSide: THREE.FrontSide,
        });
        petalMats.push(o.material);
      } else if (o.name.includes('Waves')) {
        o.material = new THREE.MeshStandardMaterial({
          color: 0xf1eadb,
          roughness: 0.56,
          metalness: 0.02,
          emissive: 0xffcf88,
          emissiveIntensity: 0.0,
        });
        petalMats.push(o.material);
      } else if (o.name.includes('Mullions')) {
        o.material = new THREE.MeshStandardMaterial({
          color: 0xdde3e9,
          roughness: 0.30,
          metalness: 0.52,
        });
      } else if (o.name.includes('Plinth')) {
        o.material = new THREE.MeshStandardMaterial({
          color: 0xd2d7dc,
          roughness: 0.72,
          metalness: 0.04,
        });
      } else if (o.name.includes('Swallows')) {
        o.material = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.38,
          emissive: 0xfff3d4,
          emissiveIntensity: 0.0,
        });
        petalMats.push(o.material);
      }
    });
  }

  // Vật liệu khu vực Quảng trường & Công viên
  const matWhiteArch = new THREE.MeshStandardMaterial({ color: 0xf5f6f8, roughness: 0.40 });
  const matLetter3D = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.30, emissive: 0xfff5de, emissiveIntensity: 0.03 });
  const matLetterBack = new THREE.MeshStandardMaterial({ color: 0x1e3328, roughness: 0.65 });
  const matSlate = new THREE.MeshStandardMaterial({ color: 0x56606a, roughness: 0.78 });
  const matLightStone = new THREE.MeshStandardMaterial({ color: 0xd5d8dc, roughness: 0.68 });
  const matBrick = new THREE.MeshStandardMaterial({ color: 0x9e5847, roughness: 0.80 });
  const matTimberDeck = new THREE.MeshStandardMaterial({ map: makeTeakDeckTex(), roughness: 0.74 });
  const matHedge = new THREE.MeshStandardMaterial({ map: makeHedgeTex(), roughness: 0.90 });
  const matGrass = new THREE.MeshStandardMaterial({ color: 0x35692d, roughness: 0.92 });
  const matLeafDark = new THREE.MeshStandardMaterial({ color: 0x1d4d20, roughness: 0.86 });
  const matLeafMid = new THREE.MeshStandardMaterial({ color: 0x2b6429, roughness: 0.84 });
  const matLeafBright = new THREE.MeshStandardMaterial({ color: 0x3a7a32, roughness: 0.83 });
  const matPalmFrond = new THREE.MeshStandardMaterial({ color: 0x306d2c, roughness: 0.78, side: THREE.DoubleSide });
  const matTrunk = new THREE.MeshStandardMaterial({ color: 0x5c4432, roughness: 0.94 });
  const matWhiteWash = new THREE.MeshStandardMaterial({ color: 0xebeef0, roughness: 0.82 });
  const matFlowerRed = new THREE.MeshStandardMaterial({ color: 0xc92858, roughness: 0.82 });
  const matFlowerGold = new THREE.MeshStandardMaterial({ color: 0xe69f1a, roughness: 0.80 });
  const matPinkRing = new THREE.MeshStandardMaterial({ color: 0xc27a75, roughness: 0.78 });
  const matWater = new THREE.MeshStandardMaterial({ color: 0x2fb6ef, roughness: 0.12, metalness: 0.28 });
  const matSteel = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.78, roughness: 0.24 });
  const matGold = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.82, roughness: 0.26 });
  const matRedCarpet = new THREE.MeshStandardMaterial({ color: 0xa61e22, roughness: 0.72 });
  const matLampHead = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: 0xffe0a3, emissiveIntensity: 0.0, roughness: 0.30 });
  const matBenchWood = new THREE.MeshStandardMaterial({ color: 0x845534, roughness: 0.78 });
  const matUmbCream = new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: 0.76, side: THREE.DoubleSide });
  const matUmbBlue = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.76, side: THREE.DoubleSide });

  const B = makeBatcher();

  // Cây nhiệt đới tán đa tầng mượt mà (tùy chọn đổ bóng thật cho rặng cây lớn công viên phía Bắc)
  const addLushTree = (tx, tz, sc = 1.0, seed = 0, castSh = false) => {
    const th = 3.2 * sc;
    B.add(matTrunk, new THREE.CylinderGeometry(0.14 * sc, 0.24 * sc, th, 7), tx, yPlaza + th * 0.5, tz, 0, 0, 0, 1, 1, 1, castSh);
    B.add(matTrunk, new THREE.CylinderGeometry(0.07 * sc, 0.11 * sc, 1.5 * sc, 5), tx - 0.35 * sc, yPlaza + th * 0.88, tz + 0.18 * sc, 0, 0, 0.52, 1, 1, 1, false);
    B.add(matTrunk, new THREE.CylinderGeometry(0.07 * sc, 0.11 * sc, 1.4 * sc, 5), tx + 0.32 * sc, yPlaza + th * 0.85, tz - 0.18 * sc, 0, 0.8, -0.48, 1, 1, 1, false);
    const lobes = [
      [0.0,   1.12,  0.0,  2.15, 1.18, 2.08, matLeafDark],
      [-1.22, 0.72,  0.55, 1.52, 0.92, 1.46, matLeafMid],
      [ 1.18, 0.78, -0.48, 1.48, 0.92, 1.44, matLeafDark],
      [ 0.42, 1.56,  0.65, 1.42, 0.88, 1.38, matLeafBright],
      [-0.52, 1.48, -0.68, 1.36, 0.86, 1.34, matLeafMid],
      [ 0.98, 1.24,  0.82, 1.24, 0.80, 1.20, matLeafBright],
      [-1.02, 1.18, -0.88, 1.20, 0.78, 1.18, matLeafDark],
      [ 0.04, 1.88, -0.06, 1.28, 0.80, 1.25, matLeafBright],
      [-0.22, 0.62,  1.15, 1.30, 0.78, 1.24, matLeafDark],
      [ 0.28, 0.66, -1.18, 1.28, 0.76, 1.22, matLeafMid],
    ];
    for (let k = 0; k < lobes.length; k++) {
      const [ox, oy, oz, sx, sy, sz, m] = lobes[k];
      const ang = seed * 1.1;
      const rx = ox * Math.cos(ang) - oz * Math.sin(ang);
      const rz = ox * Math.sin(ang) + oz * Math.cos(ang);
      B.add(m, new THREE.IcosahedronGeometry(1.0, 1), tx + rx * sc, yPlaza + th + oy * sc * 0.75, tz + rz * sc, 0, k + seed, 0, sx * sc, sy * sc, sz * sc, castSh && k < 3);
    }
  };

  // Cây dừa biển cong nghiêng vươn ra cát vàng (đặc trưng góc Đông Bắc công viên trong ảnh @dinhlove79!)
  const addLeaningPalm = (px, pz, py, height = 9.5, leanAngle = 0.0, leanAmt = 2.6, seed = 0) => {
    const segs = 7;
    const dx = Math.cos(leanAngle), dz = Math.sin(leanAngle);
    let prevX = px, prevY = py, prevZ = pz;
    for (let s = 1; s <= segs; s++) {
      const t = s / segs;
      const curX = px + dx * leanAmt * (t * t);
      const curY = py + height * t;
      const curZ = pz + dz * leanAmt * (t * t);
      const mx = (prevX + curX) * 0.5;
      const my = (prevY + curY) * 0.5;
      const mz = (prevZ + curZ) * 0.5;
      const dir = new THREE.Vector3(curX - prevX, curY - prevY, curZ - prevZ);
      const len = dir.length();
      const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      const eul = new THREE.Euler().setFromQuaternion(quat, 'YXZ');
      const rBot = 0.24 - 0.10 * ((s - 1) / segs);
      const rTop = 0.24 - 0.10 * t;
      const trunkMat = s === 1 ? matWhiteWash : matTrunk;
      B.add(trunkMat, new THREE.CylinderGeometry(rTop, rBot, len + 0.08, 7), mx, my, mz, eul.x, eul.y, eul.z, 1, 1, 1, true);
      prevX = curX; prevY = curY; prevZ = curZ;
    }
    // 12 tàu lá dừa cong vút thuôn nhọn đầu (hết dáng mái chèo chữ nhật!)
    const nFronds = 12;
    for (let f = 0; f < nFronds; f++) {
      const fa = (f / nFronds) * Math.PI * 2 + seed * 0.7;
      const pitchBase = f % 3 === 0 ? 0.42 : (f % 3 === 1 ? 0.16 : -0.08);
      const flen = 3.55 + (f % 3) * 0.42;
      const segF = 4;
      let fx = prevX, fy = prevY, fz = prevZ;
      for (let k = 0; k < segF; k++) {
        const t = k / (segF - 1);
        const slen = flen / segF;
        const elev = pitchBase - t * 0.88;
        const stepH = Math.cos(elev) * slen;
        const stepV = Math.sin(elev) * slen;
        const nx = fx + Math.cos(fa) * stepH;
        const ny = fy + stepV;
        const nz = fz + Math.sin(fa) * stepH;
        const w = k === 0 ? 0.28 : (k === 1 ? 0.62 : (k === 2 ? 0.48 : 0.18));
        const mx = (fx + nx) * 0.5, my = (fy + ny) * 0.5, mz = (fz + nz) * 0.5;
        const pitchSeg = Math.atan2(ny - fy, Math.hypot(nx - fx, nz - fz));
        // Cánh lá hình thoi thuôn nhọn thay vì thanh hộp thô
        const blade = new THREE.BoxGeometry(slen * 1.12, 0.03, w);
        const bp = blade.attributes.position;
        if (k === segF - 1) {
          for (let vi = 0; vi < bp.count; vi++) {
            if (bp.getX(vi) > 0) bp.setZ(vi, bp.getZ(vi) * 0.15);
          }
        }
        B.add(matPalmFrond, blade, mx, my, mz, 0, -fa, pitchSeg, 1, 1, 1, k < 2);
        fx = nx; fy = ny; fz = nz;
      }
    }
  };

  // 2) NỀN SÂN THÁP TRẦM HƯƠNG (đá granite xám đậm có vân + 5 lối nan quạt căn chuẩn vào 5 cửa tháp!)
  const thYaw = 0.138;
  const towerTerrace = new THREE.Mesh(
    new THREE.PlaneGeometry(45.0, 52.0),
    new THREE.MeshStandardMaterial({
      map: makeTowerTerraceTex(thYaw),
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    })
  );
  towerTerrace.rotation.order = 'YXZ';
  towerTerrace.rotation.set(-Math.PI * 0.5, thYaw, 0);
  towerTerrace.position.set(thX - 0.5, yPlaza + 0.026, thZ + 2.0);
  towerTerrace.receiveShadow = true;
  group.add(towerTerrace);

  // Vòng viền đá mảnh đỡ sát dưới bệ ngôi sao của tram_huong.glb mới (KHÔNG xếp chồng 3 khối trụ che mất bệ tháp!)
  B.add(matSlate, new THREE.CylinderGeometry(13.25, 13.45, 0.06, 40), thX, yPlaza + 0.03, thZ, 0, 0, 0, 1, 1, 1, false);

  // 5 thảm cỏ & bụi cây xanh cắt tỉa xen dọc 5 mũi cánh sóng (căn chính xác 26° + i*72°!)
  const wingOff = (26.0 * Math.PI) / 180.0;
  for (let i = 0; i < 5; i++) {
    const a = wingOff + (i / 5) * Math.PI * 2;
    const gx = thX + Math.cos(a) * 14.3;
    const gz = thZ + Math.sin(a) * 14.3;
    B.addBox(matLightStone, 4.6, 0.20, 3.3, gx, yPlaza + 0.10, gz, -a, false);
    B.addBox(matGrass, 4.1, 0.22, 2.8, gx, yPlaza + 0.13, gz, -a, false);
    for (let k = -1; k <= 1; k++) {
      const sx = gx - Math.sin(a) * k * 1.15;
      const sz = gz + Math.cos(a) * k * 1.15;
      B.add(matLeafDark, new THREE.IcosahedronGeometry(0.56, 1), sx, yPlaza + 0.52, sz, 0, i + k, 0, 1.18, 0.58, 1.10, true);
    }
  }

  // Bờ kè biển phía Đông Tháp Trầm Hương + 5 cây xanh tán mềm + cầu thang gạch nâu góc Đông Bắc xuống bãi cát
  const csT = Math.cos(thYaw), ssT = Math.sin(thYaw);
  const toTh = (lx, lz) => [thX - 0.5 + lx * csT + lz * ssT, thZ + 2.0 - lx * ssT + lz * csT];
  const [mwX, mwZ] = toTh(22.3, 0);
  B.addBox(matLightStone, 0.55, 0.95, 51.4, mwX, yPlaza - 0.34, mwZ, thYaw, false);
  B.addBox(matWhiteArch, 0.68, 0.14, 51.6, mwX, yPlaza + 0.14, mwZ, thYaw, false);
  for (let i = 0; i < 5; i++) {
    const [tx, tz] = toTh(19.6, -18 + i * 9.2);
    B.addBox(matLightStone, 1.8, 0.14, 1.8, tx, yPlaza + 0.07, tz, thYaw, false);
    addLushTree(tx, tz, 0.76, i * 1.3, true);
  }
  for (let st = 0; st < 5; st++) {
    const [bx, bz] = toTh(23.1 + st * 0.55, -16.5);
    B.addBox(matBrick, 0.58, 0.24, 9.5, bx, yPlaza - 0.05 - st * 0.18, bz, thYaw, false);
  }

  // 3) TIỀN SẢNH PHÍA NAM: 2 CỔNG VÒM BÊ TÔNG TRẮNG DÀY ĐIÊU KHẮC ĐỒNG TÂM (thay thế hoàn toàn vòng dây mảnh!)
  const addSculpturalWhiteArchway = (lx, lz, yawLocal, outerR = 2.45, legH = 2.95, ribs = 4) => {
    const [ax, az] = toTh(lx, lz);
    const ry = thYaw + yawLocal;
    B.addBox(matBrick, outerR * 2.25, 0.24, 4.2, ax, yPlaza + 0.12, az, ry, false);
    B.addBox(matLightStone, outerR * 2.35, 0.08, 4.4, ax, yPlaza + 0.22, az, ry, false);
    for (let r = 0; r < ribs; r++) {
      const f = (r - (ribs - 1) * 0.5) * 0.88;
      const sc = 1.0 - Math.abs(r - (ribs - 1) * 0.5) * 0.045;
      const rx = ax + Math.sin(ry) * f;
      const rz = az + Math.cos(ry) * f;
      const archGeo = makeThickArchGeo(outerR * sc, (outerR - 0.56) * sc, legH * sc, 0.34);
      B.add(matWhiteArch, archGeo, rx, yPlaza + 0.24, rz, 0, ry, 0, 1, 1, 1, true);
    }
    // Bụi cây xanh cắt tỉa & điểm hoa giấy thấp ôm gọn hai chân cổng vòm
    for (const s of [-1, 1]) {
      const fx = ax + Math.cos(ry) * s * (outerR + 0.45);
      const fz = az - Math.sin(ry) * s * (outerR + 0.45);
      B.add(matLeafDark, new THREE.IcosahedronGeometry(0.72, 1), fx, yPlaza + 0.48, fz, 0, s, 0, 1.25, 0.62, 1.15, true);
      B.add(s > 0 ? matFlowerRed : matFlowerGold, new THREE.IcosahedronGeometry(0.32, 1), fx + Math.cos(ry) * s * 0.15, yPlaza + 0.78, fz - Math.sin(ry) * s * 0.15, 0, s * 2, 0, 1.2, 0.48, 0.95, false);
    }
  };
  addSculpturalWhiteArchway(-13.8, 29.0, 0, 2.45, 2.95, 4);
  addSculpturalWhiteArchway(13.8, 29.0, 0, 2.45, 2.95, 4);

  // Dãy 6 vòm bê tông trắng dày dọc mép Tây sân tháp sát đường Trần Phú
  for (let i = 0; i < 6; i++) {
    const [px, pz] = toTh(-21.2, 6.0 + i * 2.8);
    const ry = thYaw + Math.PI * 0.5;
    B.add(matWhiteArch, makeThickArchGeo(1.52, 1.14, 2.05, 0.26), px, yPlaza + 0.04, pz, 0, ry, 0, 1, 1, 1, true);
  }

  // Sàn gỗ tếch ghép ván thật chính giữa hai cổng vòm trắng
  const [dkX, dkZ] = toTh(0, 29.5);
  B.addBox(matTimberDeck, 21.2, 0.34, 7.4, dkX, yPlaza + 0.17, dkZ, thYaw, false);
  B.addBox(matBrick, 21.8, 0.15, 8.0, dkX, yPlaza + 0.075, dkZ, thYaw, false);

  // Bệ cây xanh cắt tỉa vuông vắn (hedge plinth) + dải hoa thấp tự nhiên + CHỮ NỔI 3D "WELCOME TO NHA TRANG" thật!
  const [wlX, wlZ] = toTh(0, 34.4);
  B.addBox(matLightStone, 23.6, 0.18, 3.2, wlX, yPlaza + 0.09, wlZ, thYaw, false);
  B.addBox(matGrass, 23.0, 0.26, 2.75, wlX, yPlaza + 0.14, wlZ, thYaw, false);
  // Bệ cây xanh cắt tỉa dày nâng đỡ hàng chữ nổi 3D trắng tinh
  const [hgX, hgZ] = toTh(0, 34.55);
  B.addBox(matHedge, 15.8, 0.68, 1.05, hgX, yPlaza + 0.54, hgZ, thYaw, true);
  // 2 luống hoa bụi thấp mảnh chạy song song hai bên chữ (bỏ hoàn toàn bóng tròn kiểu kẹo!)
  for (const sSide of [-1, 1]) {
    const [fx, fz] = toTh(sSide * 9.65, 34.55);
    B.addBox(matHedge, 2.9, 0.42, 1.15, fx, yPlaza + 0.40, fz, thYaw, false);
    B.addBox(sSide < 0 ? matFlowerRed : matFlowerGold, 2.6, 0.16, 0.72, fx, yPlaza + 0.62, fz, thYaw, false);
  }
  const [wSignX, wSignZ] = toTh(0, 34.58);
  add3DBlockText(B, matLetter3D, matLetterBack, 'WELCOME TO NHA TRANG', wSignX, yPlaza + 0.90, wSignZ, thYaw, 0.96, 0.28, 0.135);

  // Vạch qua đường ngựa vằn trên 2 chiều đường Trần Phú
  const matZebra = new THREE.MeshStandardMaterial({ color: 0xeef2f6, roughness: 0.72, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const [cx, cz, cyaw] of [[-46.2, -28.0, 0.11], [-41.8, 22.0, 0.11], [-36.4, 74.0, 0.11]]) {
    for (let s = -9; s <= 9; s++) {
      if (Math.abs(s) <= 2) continue;
      const off = s * 1.08;
      B.addBox(matZebra, 0.48, 0.03, 3.6, cx + Math.cos(cyaw) * off, 0.035, cz - Math.sin(cyaw) * off, cyaw, false);
    }
  }

  // 4) QUẢNG TRƯỜNG 2/4 — LÁT ĐÁ GRANITE HỒNG ĐẤT NUNG + Ô XÁM SÁNG + NGÔI SAO 4 CÁNH CONG
  const sqX = 15.2, sqZ = 140.0, sqYaw = 0.138;
  const cs = Math.cos(sqYaw), ss = Math.sin(sqYaw);
  const toSq = (lx, lz) => [sqX + lx * cs + lz * ss, sqZ - lx * ss + lz * cs];

  const sqPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(45.0, 198.0),
    new THREE.MeshStandardMaterial({
      map: makeRealSquare24Tex(),
      roughness: 0.80,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    })
  );
  sqPlane.rotation.order = 'YXZ';
  sqPlane.rotation.set(-Math.PI * 0.5, sqYaw, 0);
  sqPlane.position.set(sqX, yPlaza + 0.022, sqZ);
  sqPlane.receiveShadow = true;
  group.add(sqPlane);

  for (const sideX of [-19.4, 19.6]) {
    for (let seg = 0; seg < 5; seg++) {
      const lz = -72 + seg * 34;
      const [gx, gz] = toSq(sideX, lz);
      B.addBox(matLightStone, 3.6, 0.14, 27.5, gx, yPlaza + 0.07, gz, sqYaw, false);
      B.addBox(matGrass, 3.1, 0.18, 26.8, gx, yPlaza + 0.10, gz, sqYaw, false);
      for (const offZ of [-8.0, 8.0]) {
        const [tx, tz] = toSq(sideX, lz + offZ);
        addLushTree(tx, tz, 0.72, seg * 3 + offZ, false);
      }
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

  const flagW = 4.8, flagH = 3.2;
  const flagGeo = new THREE.PlaneGeometry(flagW, flagH, 16, 4);
  flagGeo.translate(flagW * 0.5 + 0.14, 0, 0);
  const flagBaseX = Float32Array.from(flagGeo.attributes.position.array);
  const flagTex = makeVietnamFlagTex();
  const flagMat = new THREE.MeshStandardMaterial({
    map: flagTex,
    roughness: 0.55,
    side: THREE.DoubleSide,
    emissive: 0xaa2018,
    emissiveIntensity: 0.0,
  });
  const flagMesh = new THREE.Mesh(flagGeo, flagMat);
  flagMesh.position.set(fcX, yPlaza + 19.9, fcZ);
  flagMesh.rotation.y = sqYaw - 0.35;
  flagMesh.castShadow = true;
  group.add(flagMesh);

  if (RAPIER && world) {
    const rb = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(fcX, yPlaza + 1.0, fcZ)
        .setRotation({ x: 0, y: Math.sin(sqYaw * 0.5), z: 0, w: Math.cos(sqYaw * 0.5) })
    );
    world.createCollider(RAPIER.ColliderDesc.cuboid(4.5, 1.0, 4.5), rb);
  }

  const [stX, stZ] = toSq(-1.0, 78.0);
  B.addBox(matSlate, 22.0, 1.05, 9.6, stX, yPlaza + 0.52, stZ, sqYaw, true);
  B.addBox(matRedCarpet, 21.6, 0.12, 9.2, stX, yPlaza + 1.10, stZ, sqYaw, false);
  for (const sx of [-10.2, 10.2]) {
    const [px, pz] = toSq(-1.0 + sx, 81.2);
    B.addBox(matSteel, 0.50, 7.8, 0.50, px, yPlaza + 5.0, pz, sqYaw, true);
  }
  const [topX, topZ] = toSq(-1.0, 81.2);
  B.addBox(matRedCarpet, 21.8, 0.85, 1.4, topX, yPlaza + 8.9, topZ, sqYaw, false);
  const ledTex = makeStageLedTex();
  const ledMat = new THREE.MeshStandardMaterial({ map: ledTex, roughness: 0.25, emissive: 0xffffff, emissiveMap: ledTex, emissiveIntensity: 0.18 });
  const [ledX, ledZ] = toSq(-1.0, 80.5);
  const ledMesh = new THREE.Mesh(new THREE.PlaneGeometry(17.5, 6.2), ledMat);
  ledMesh.position.set(ledX, yPlaza + 5.1, ledZ);
  ledMesh.rotation.y = sqYaw + Math.PI;
  group.add(ledMesh);
  if (RAPIER && world) {
    const rb = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(stX, yPlaza + 1.0, stZ)
        .setRotation({ x: 0, y: Math.sin(sqYaw * 0.5), z: 0, w: Math.cos(sqYaw * 0.5) })
    );
    world.createCollider(RAPIER.ColliderDesc.cuboid(11.2, 1.1, 5.0), rb);
  }

  // 6) CÔNG VIÊN ĐÀI PHUN NƯỚC VÒNG TRÒN PHÍA BẮC + TÁN CÂY DÀY + 10 DỪA BIỂN NGHIÊNG VƯƠN RA CÁT NE!
  const [pkX, pkZ] = toTh(-6.5, -49.0);
  B.add(matLightStone, new THREE.CylinderGeometry(13.6, 13.8, 0.06, 36), pkX, yPlaza + 0.03, pkZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matPinkRing, new THREE.CylinderGeometry(13.1, 13.2, 0.09, 36), pkX, yPlaza + 0.045, pkZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matGrass, new THREE.CylinderGeometry(8.5, 8.7, 0.15, 32), pkX, yPlaza + 0.095, pkZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matWhiteArch, new THREE.CylinderGeometry(3.6, 3.8, 0.62, 24), pkX, yPlaza + 0.42, pkZ, 0, 0, 0, 1, 1, 1, true);
  B.add(matWater, new THREE.CylinderGeometry(3.15, 3.15, 0.12, 24), pkX, yPlaza + 0.72, pkZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matWhiteArch, new THREE.CylinderGeometry(1.75, 0.62, 1.35, 18), pkX, yPlaza + 1.42, pkZ, 0, 0, 0, 1, 1, 1, true);
  B.add(matWater, new THREE.CylinderGeometry(1.52, 1.52, 0.08, 16), pkX, yPlaza + 2.08, pkZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matWhiteArch, new THREE.CylinderGeometry(0.95, 0.36, 1.05, 16), pkX, yPlaza + 2.55, pkZ, 0, 0, 0, 1, 1, 1, true);

  // Tia nước mảnh văng lên từ đỉnh đài phun nước
  const sprayMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  sprayMat.userData.keepBasic = true;
  const sprayGeo = new THREE.ConeGeometry(0.55, 2.2, 10, 1, true);
  const sprayMesh = new THREE.Mesh(sprayGeo, sprayMat);
  sprayMesh.position.set(pkX, yPlaza + 3.9, pkZ);
  sprayMesh.rotation.x = Math.PI;
  sprayMesh.layers.set(LAYER_MAIN_ONLY);
  group.add(sprayMesh);

  // Rặng cây bóng mát nhiệt đới rậm rạp phủ quanh công viên phía Bắc & liền kề sau lưng tháp (34 cây đổ bóng thật!)
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const rad = 13.6 + (i % 4) * 4.8;
    const [tx, tz] = toTh(-4.5 + Math.cos(a) * rad * 1.18, -52.0 + Math.sin(a) * rad * 1.02);
    if (tx < -26) continue;
    const sc = 1.05 + (i % 4) * 0.26;
    addLushTree(tx, tz, sc, i * 1.7, i % 2 === 0);
  }
  for (const [gx, gz, gsc] of [
    [-8, -28, 1.25], [6, -29, 1.18], [15, -34, 1.22],
    [-16, -34, 1.30], [2, -78, 1.45], [14, -76, 1.35],
  ]) {
    const [tx, tz] = toTh(gx, gz);
    addLushTree(tx, tz, gsc, gx * 0.7, true);
  }

  // 10 cây dừa biển cao nghiêng vươn từ mép bờ kè Đông Bắc ra bãi cát vàng (y hệt ảnh @dinhlove79!)
  for (let i = 0; i < 10; i++) {
    const lz = -86.0 + i * 7.8;
    const lx = 21.8 + (i % 3) * 2.1;
    const [px, pz] = toTh(lx, lz);
    const leanAng = -0.35 + (i % 3) * 0.24; // nghiêng hướng Đông/Đông-Bắc ra biển
    addLeaningPalm(px, pz, yPlaza - 0.05, 8.8 + (i % 4) * 1.15, leanAng, 2.3 + (i % 2) * 0.9, i * 2.1);
  }

  // 7) 2 CỘT ĐÈN PHA CAO ĐỐI XỨNG NGAY TRƯỚC "WELCOME TO NHA TRANG" + 4 CỘT DỌC QUẢNG TRƯỜNG & ÁNH ĐÈN ĐÊM
  const poolTex = makeSoftPoolTex();
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    transparent: true,
    opacity: 0.50,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  poolMat.userData.keepBasic = true;
  const plazaNightGroup = new THREE.Group();
  plazaNightGroup.name = 'NT_Square24_NightPools';

  const mastWorldPts = [
    toTh(-13.8, 39.5),
    toTh(13.8, 39.5),
    toSq(-18.5, -10),
    toSq(18.5, -10),
    toSq(-18.5, 65),
    toSq(18.5, 65),
  ];
  for (const [wx, wz] of mastWorldPts) {
    B.add(matSteel, new THREE.CylinderGeometry(0.13, 0.24, 15.2, 8), wx, yPlaza + 7.6, wz, 0, 0, 0, 1, 1, 1, true);
    B.add(matSteel, new THREE.TorusGeometry(0.85, 0.08, 6, 12), wx, yPlaza + 15.1, wz, Math.PI * 0.5, 0, 0, 1, 1, 1, false);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      B.addBox(matLampHead, 0.46, 0.20, 0.30, wx + Math.cos(a) * 0.85, yPlaza + 15.0, wz + Math.sin(a) * 0.85, a, false);
    }
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), poolMat);
    pm.rotation.x = -Math.PI * 0.5;
    pm.position.set(wx, yPlaza + 0.06, wz);
    plazaNightGroup.add(pm);
  }
  const thPool = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), poolMat);
  thPool.rotation.x = -Math.PI * 0.5;
  thPool.position.set(thX, yPlaza + 0.06, thZ);
  plazaNightGroup.add(thPool);

  // 5 chùm tia sáng kiến trúc dịu nhẹ ôm sát bên trong 5 cánh sen Tháp Trầm Hương ban đêm
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffd27a,
    transparent: true,
    opacity: 0.045,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  beamMat.userData.keepBasic = true;
  for (let i = 0; i < 5; i++) {
    const a = wingOff + (i / 5) * Math.PI * 2;
    const beam = new THREE.Mesh(new THREE.ConeGeometry(1.35, 16.0, 8, 1, true), beamMat);
    beam.position.set(thX + Math.cos(a) * 6.0, yPlaza + 9.2, thZ + Math.sin(a) * 6.0);
    beam.rotation.z = -Math.cos(a) * 0.14;
    beam.rotation.x = Math.sin(a) * 0.14;
    plazaNightGroup.add(beam);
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

  return {
    group,
    draws: built.draws + 7,
    setNight(isNight) {
      const k = isNight ? 1 : 0;
      thNightU.value = k;
      for (const m of petalMats) m.emissiveIntensity = 0.14 * k;
      for (const m of goldMats) m.emissiveIntensity = 0.34 * k;
      matLampHead.emissiveIntensity = 2.0 * k;
      matLetter3D.emissiveIntensity = 0.03 + 0.28 * k;
      ledMat.emissiveIntensity = 0.18 + 0.88 * k;
      flagMat.emissiveIntensity = 0.28 * k;
      plazaNightGroup.visible = !!isNight;
    },
    update(timeSec) {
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
      // Nhịp tia nước đài phun nước phía Bắc nhẹ nhàng
      const pulse = 0.92 + 0.12 * Math.sin(timeSec * 5.4);
      sprayMesh.scale.set(1.0, pulse, 1.0);
      sprayMesh.rotation.y = timeSec * 0.9;
    },
  };
}
