import * as THREE from 'three';

// =====================================================================================
// ĐỒNG HỒ THẬT TRÊN TÁP-LÔ (cụm đồng hồ sau vô lăng)
// -------------------------------------------------------------------------------------
// [SỬA chân thật] Trước đây: một tấm 2D xám nổi đè lên ảnh chụp đồng hồ trong mô hình (hai phong cách,
// nhìn như dán chồng). Bây giờ: tháo hẳn mặt đồng hồ ảnh chụp (và 2 kim 3D đứng yên của nó) khỏi lưới
// Vios_Interior_Dash, rồi đặt mặt đồng hồ sống vào ĐÚNG mặt phẳng, đúng đường viền lục giác của nó
// (đo từ hình học model: x 0,1883–0,4676; y 0,8802–1,0204; z 0,6344), nằm gọn trong hốc đồng hồ.
// Bố cục theo Vios 1.5E MT 2019–2023 (thông số: cụm đồng hồ "Analog"): 2 vòng analog – tua bên trái,
// tốc độ bên phải – và màn hình đơn sắc ở giữa (nhiệt độ nước, nhiên liệu dạng vạch, ODO/TRIP).
//  - Kim là vật thể 3D nằm trước mặt số ~2,5 mm (có thị sai như kim thật), quay mỗi khung hình,
//    chuyển động như kim bước (stepper) có giảm chấn tới hạn ~70 ms → kim tua rung theo nhịp cắt xăng.
//  - Mặt số chỉ vẽ lại khi màn hình giữa / đèn báo đổi (không tải lại texture mỗi khung).
//  - Máy tắt: đèn nền tắt, kim về 0. Đang đề: đèn ắc quy, dầu, check engine sáng rồi tắt khi nổ.
// =====================================================================================

const W = 1024;
const H = 512;
// Mặt đồng hồ trong model (toạ độ model; +X là bên trái xe, người lái nhìn về +Z)
const FACE = { x0: 0.1883, x1: 0.4676, y0: 0.8802, y1: 1.0204, z: 0.6344 };
// Đường viền lục giác của mặt đồng hồ (theo chiều người lái nhìn: trái→phải, dưới→trên)
const OUTLINE = [
  [0.4676, 0.8802], [0.1883, 0.8802], [0.1883, 0.9807], [0.2235, 1.0204], [0.4346, 1.0204], [0.4676, 0.9807],
];
// Ô ảnh chụp đồng hồ trong atlas 2048² (để tìm và tháo các tam giác của nó)
const PHOTO_UV = { u0: 0.5, u1: 0.75, v0: 0.75, v1: 1.0 };

const TACHO = { x: 232, y: 300, r: 186, max: 8 };
const SPEEDO = { x: 792, y: 300, r: 186, max: 220 };
const REDLINE = 6300; // [SỬA chân thật] = redlineRPM trong physics.js (trước vẽ đỏ từ 6500)
// [SỬA chân thật] Đồng hồ tốc độ xe thật chỉ lố: UN ECE R39 mục 5.3 – tốc độ chỉ không được nhỏ hơn tốc độ thật,
// 0 ≤ V1 − V2 ≤ 0,1·V2 + 4 km/h. Xe thật thường lố vài %: chọn +3 % (ước tính). HUD trên màn hình vẫn là số thật.
const SPEEDO_OVERREAD = 1.03;
const TANK_L = 42; // bình xăng Vios 1.5E MT: 42 lít (bonbanh.com, thông số 2020)

const A0 = THREE.MathUtils.degToRad(225); // góc bắt đầu thang đo (chiều kim đồng hồ)
const SWEEP = THREE.MathUtils.degToRad(260);
const PX = (FACE.x1 - FACE.x0) / W; // mét trên 1 điểm ảnh canvas

function dialAngle(frac) {
  // 0 ở góc dưới-trái, tăng theo chiều kim đồng hồ
  return A0 - SWEEP * THREE.MathUtils.clamp(frac, -0.01, 1.02);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
const LCD = { x: 434, y: 236, w: 156, h: 196 };
const LCD_ON = '#d8ecff'; // chữ màn hình đơn sắc (trắng hơi xanh)
const LCD_GHOST = '#121820'; // vạch LCD tắt (mờ, như LCD thật)

// Vẽ phần tĩnh. glow=false: màu ban ngày (sơn vạch trắng, vành crôm). glow=true: phần có đèn nền xuyên qua.
function drawFace(ctx, glow) {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = glow ? '#000' : '#08090b';
  ctx.fillRect(0, 0, W, H);

  const dial = (d, major, minorPer, labelFn, redFrom, unit, unitScale) => {
    if (!glow) {
      // mặt số đen nhám, tối dần ra mép (hốc đồng hồ che bớt sáng)
      const g = ctx.createRadialGradient(d.x, d.y - 40, 20, d.x, d.y, d.r + 10);
      g.addColorStop(0, '#16191d');
      g.addColorStop(1, '#050607');
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r + 2, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
      // vành crôm
      const c = ctx.createLinearGradient(d.x, d.y - d.r, d.x, d.y + d.r);
      c.addColorStop(0, '#d9dde2');
      c.addColorStop(0.45, '#6d737b');
      c.addColorStop(0.55, '#9aa1a9');
      c.addColorStop(1, '#3a3f45');
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r + 6, 0, Math.PI * 2);
      ctx.strokeStyle = c;
      ctx.lineWidth = 9;
      ctx.stroke();
    }
    // viền xanh mảnh phía trong vành (phong cách cụm đồng hồ Vios)
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r - 2, 0, Math.PI * 2);
    ctx.strokeStyle = glow ? '#1d4fa8' : '#2a5bc4';
    ctx.lineWidth = 3;
    ctx.stroke();
    // vùng đỏ
    if (redFrom !== undefined) {
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r - 13, -dialAngle(redFrom), -dialAngle(1), false);
      ctx.strokeStyle = glow ? '#c01818' : '#d0272f';
      ctx.lineWidth = 12;
      ctx.stroke();
    }
    const steps = major * minorPer;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const a = dialAngle(f);
      const isMajor = i % minorPer === 0;
      const r1 = d.r - (isMajor ? 30 : 18);
      const r2 = d.r - 7;
      const red = redFrom !== undefined && f >= redFrom - 1e-6;
      ctx.beginPath();
      ctx.moveTo(d.x + Math.cos(a) * r1, d.y - Math.sin(a) * r1);
      ctx.lineTo(d.x + Math.cos(a) * r2, d.y - Math.sin(a) * r2);
      ctx.strokeStyle = red ? '#ff3b30' : glow ? '#cfe2ff' : '#eef1f4';
      ctx.lineWidth = isMajor ? 5 : 2.2;
      ctx.stroke();
      if (isMajor) {
        const lr = d.r - 56;
        ctx.fillStyle = red ? '#ff3b30' : glow ? '#cfe2ff' : '#eef2f6';
        ctx.font = `600 ${d === TACHO ? 34 : 28}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(labelFn(i / minorPer), d.x + Math.cos(a) * lr, d.y - Math.sin(a) * lr);
      }
    }
    ctx.fillStyle = glow ? '#9fb6d6' : '#a6aeb7';
    ctx.font = `500 ${unitScale}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(unit, d.x, d.y + 78);
  };
  dial(TACHO, 8, 5, (k) => String(k), REDLINE / 1000 / TACHO.max, 'x1000r/min', 19);
  dial(SPEEDO, 11, 2, (k) => String(k * 20), undefined, 'km/h', 22);

  // khung màn hình đơn sắc ở giữa
  if (!glow) {
    roundRect(ctx, LCD.x - 6, LCD.y - 6, LCD.w + 12, LCD.h + 12, 14);
    ctx.fillStyle = '#2a2f36';
    ctx.fill();
    roundRect(ctx, LCD.x, LCD.y, LCD.w, LCD.h, 10);
    ctx.fillStyle = '#020304';
    ctx.fill();
  }
}

// Một dải vạch kiểu LCD (n vạch, bật k vạch), từ trái sang phải
function barRow(ctx, x, y, w, h, n, k, color) {
  const gap = 3;
  const bw = (w - gap * (n - 1)) / n;
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = i < k ? color : LCD_GHOST;
    // vạch cao dần như đồng hồ Toyota
    const hh = h * (0.55 + 0.45 * (i / (n - 1)));
    ctx.fillRect(x + i * (bw + gap), y + h - hh, bw, hh);
  }
}

function makeCanvas() {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  return c;
}

function makeTex(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Khoang lái bị mui, hốc đồng hồ che: giảm ánh sáng gián tiếp như vật liệu nội thất (physics.js)
function cabinOcclusion(mat, key) {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <aomap_fragment>',
      '#include <aomap_fragment>\n\treflectedLight.indirectDiffuse *= 0.4;\n\treflectedLight.indirectSpecular *= 0.45;'
    );
  };
  mat.customProgramCacheKey = () => key;
}

// Toạ độ canvas (px) → toạ độ model trên mặt đồng hồ
function canvasToModel(px, py) {
  return [FACE.x1 - (px / W) * (FACE.x1 - FACE.x0), FACE.y1 - (py / H) * (FACE.y1 - FACE.y0)];
}

// Tháo các tam giác dùng ô ảnh chụp đồng hồ (mặt số + 2 kim 3D đứng yên) khỏi lưới táp-lô
function removePhotoCluster(root) {
  let dash = null;
  root.traverse((o) => { if (!dash && o.isMesh && o.name === 'Vios_Interior_Dash') dash = o; });
  if (!dash || !dash.geometry || !dash.geometry.index || !dash.geometry.attributes.uv) return 0;
  const g = dash.geometry;
  const idx = g.index.array;
  const uv = g.attributes.uv;
  const pos = g.attributes.position;
  const keep = [];
  let removed = 0;
  for (let t = 0; t < idx.length; t += 3) {
    let u = 0, v = 0, inside = true;
    for (let k = 0; k < 3; k++) {
      const i = idx[t + k];
      u += uv.getX(i) / 3;
      v += uv.getY(i) / 3;
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      // chỉ trong khung mặt đồng hồ (phòng khi ô atlas dùng lại chỗ khác)
      if (x < FACE.x0 - 0.002 || x > FACE.x1 + 0.002 || y < FACE.y0 - 0.002 || y > FACE.y1 + 0.002 || Math.abs(z - FACE.z) > 0.003) inside = false;
    }
    if (inside && u > PHOTO_UV.u0 && u < PHOTO_UV.u1 && v > PHOTO_UV.v0 && v < PHOTO_UV.v1) { removed++; continue; }
    keep.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  if (removed) g.setIndex(keep);
  return removed;
}

// Mặt đồng hồ: lục giác phẳng đúng đường viền model, mặt nhìn về người lái (−Z model)
function buildFaceGeometry() {
  const verts = [], uvs = [], index = [];
  for (const [x, y] of OUTLINE) {
    verts.push(x, y, FACE.z);
    uvs.push((FACE.x1 - x) / (FACE.x1 - FACE.x0), (y - FACE.y0) / (FACE.y1 - FACE.y0));
  }
  for (let i = 1; i < OUTLINE.length - 1; i++) index.push(0, i, i + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // bảo đảm pháp tuyến hướng về người lái (−Z)
  if (g.attributes.normal.getZ(0) > 0) {
    const a = g.index.array;
    for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; }
    g.computeVertexNormals();
  }
  return g;
}

// Kim thuôn: gốc ngắn phía sau tâm, đầu nhọn; trục +X cục bộ, quay quanh +Z cục bộ
function needleGeometry(lenPx, tailPx) {
  const L = lenPx * PX, T = tailPx * PX;
  const wB = 5.5 * PX, wT = 1.6 * PX;
  const s = new THREE.Shape();
  s.moveTo(-T, -wB * 0.8);
  s.lineTo(L, -wT);
  s.lineTo(L, wT);
  s.lineTo(-T, wB * 0.8);
  s.closePath();
  return new THREE.ShapeGeometry(s);
}

export class DashCluster {
  constructor(car) {
    this.car = car;
    this.odoKm = 12846.2;
    this.tripKm = 0;
    // [MỚI chân thật] nhiên liệu và nhiệt độ nước làm mát (giả lập nhẹ, không có cơ chế hết xăng)
    this.fuelL = TANK_L * 0.68;
    this.ambientC = 30; // Nha Trang
    this.coolantC = this.ambientC; // game bắt đầu = vừa nổ máy nguội
    this.fuelShown = this.fuelL / TANK_L; // kim/vạch xăng lọc rất chậm như phao xăng thật
    // kim: góc (đơn vị vòng tua / km/h) + vận tốc, giảm chấn tới hạn
    this._needle = { rpm: 0, kmh: 0 };
    this._vel = { rpm: 0, kmh: 0 };
    this._key = '';
    this._absHold = 0; // giữ đèn ABS thêm chút để mắt kịp thấy

    this.face = makeCanvas();
    drawFace(this.face.getContext('2d'), false);
    this.faceGlow = makeCanvas();
    drawFace(this.faceGlow.getContext('2d'), true);

    this.canvas = makeCanvas();
    this.ctx = this.canvas.getContext('2d');
    this.glowCanvas = makeCanvas();
    this.gctx = this.glowCanvas.getContext('2d');
    this.tex = makeTex(this.canvas);
    this.glowTex = makeTex(this.glowCanvas);

    this.mat = new THREE.MeshStandardMaterial({
      map: this.tex,
      emissiveMap: this.glowTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0,
      roughness: 0.32, // mặt kính đồng hồ hơi bóng
      metalness: 0.0,
      envMapIntensity: 0.6,
    });
    cabinOcclusion(this.mat, 'vios-cluster-face');

    const parent = car.interiorGroup || car.modelWrap;
    this.removedTris = parent ? removePhotoCluster(parent) : 0;

    this.mesh = new THREE.Mesh(buildFaceGeometry(), this.mat);
    this.mesh.name = 'DashCluster_Live';
    this.mesh.receiveShadow = true;
    if (parent) parent.add(this.mesh);

    // kim 3D + nắp tâm
    this.needleMat = new THREE.MeshStandardMaterial({
      color: 0xff5a1e, emissive: new THREE.Color(0xff4a14), emissiveIntensity: 0, roughness: 0.4, metalness: 0,
    });
    this.hubMat = new THREE.MeshStandardMaterial({ color: 0x2b2f35, roughness: 0.35, metalness: 0.55 });
    cabinOcclusion(this.hubMat, 'vios-cluster-hub');
    // hai đồng hồ cùng bán kính → dùng chung hình kim và nắp tâm (bớt bộ nhớ GPU)
    const needleGeo = needleGeometry(TACHO.r - 16, 17);
    const hubGeo = new THREE.CircleGeometry(25 * PX, 28);
    const makeDial = (d) => {
      const grp = new THREE.Group();
      const [mx, my] = canvasToModel(d.x, d.y);
      grp.position.set(mx, my, FACE.z);
      grp.rotation.y = Math.PI; // cục bộ: +X sang phải người lái, +Y lên, +Z về phía người lái
      const n = new THREE.Mesh(needleGeo, this.needleMat);
      n.position.z = 0.0025;
      const hub = new THREE.Mesh(hubGeo, this.hubMat);
      hub.position.z = 0.0034;
      grp.add(n, hub);
      parent && parent.add(grp);
      return n;
    };
    this.tachNeedle = makeDial(TACHO);
    this.speedNeedle = makeDial(SPEEDO);
    this.draw(0);
  }

  _simFluids(dt) {
    const car = this.car;
    const on = !!car.engineOn;
    const rpm = on ? car.rpm || 0 : 0;
    const thr = THREE.MathUtils.clamp(car.throttle || 0, 0, 1);
    // nhiên liệu (lít/giờ, ước tính đơn giản): không tải ~0,65 L/h; đạp hết ga ở 6300 v/ph ~25 L/h.
    // Cắt xăng khi nhả ga lúc xe chạy (rpm > 1500) hoặc chạm giới hạn vòng tua → 0.
    if (on) {
      const cut = car.fuelCut || (thr < 0.02 && rpm > 1500);
      const lph = cut ? 0 : 0.25 + (rpm / 1000) * (0.5 + 3.5 * thr);
      this.fuelL = Math.max(TANK_L * 0.04, this.fuelL - (lph * dt) / 3600);
    }
    // phao xăng + mạch lọc: đồng hồ xăng thật phản ứng rất chậm (hàng chục giây)
    this.fuelShown += (this.fuelL / TANK_L - this.fuelShown) * (1 - Math.exp(-dt / 20));
    // nhiệt độ nước: nóng dần khi máy chạy (không tải ~4–5 phút từ 30 °C lên 90 °C; chạy có tải nhanh hơn),
    // van hằng nhiệt giữ quanh 90 °C; tắt máy thì nguội chậm.
    const T = this.coolantC;
    if (on) {
      const heat = 0.18 + 0.22 * (rpm / 3000) * (0.4 + 0.6 * thr); // °C/s
      if (T < 88) this.coolantC = Math.min(88, T + heat * dt);
      else this.coolantC += (90 + 3 * thr - T) * (1 - Math.exp(-dt / 30));
    } else {
      this.coolantC += (this.ambientC - T) * (1 - Math.exp(-dt / 900));
    }
  }

  update(dt) {
    const car = this.car;
    const kmh = Math.abs(car.speedMS || 0) * 3.6;
    this.odoKm += (kmh * dt) / 3600;
    this.tripKm += (kmh * dt) / 3600;
    this._simFluids(dt);
    // [SỬA chân thật] kim kiểu động cơ bước có giảm chấn tới hạn (ω = 28 rad/s ≈ trễ 70 ms), giải chính xác
    // theo dt nên ổn định ở mọi tốc độ khung hình; kim tua rung theo nhịp cắt xăng (car.fuelCut) như xe thật.
    const on = car.engineOn || car.cranking;
    const tgt = { rpm: on ? car.rpm || 0 : 0, kmh: on ? kmh * SPEEDO_OVERREAD : 0 };
    const w = 28;
    const ex = Math.exp(-w * dt);
    for (const k of ['rpm', 'kmh']) {
      const e0 = this._needle[k] - tgt[k];
      const v0 = this._vel[k];
      const c = v0 + w * e0;
      this._needle[k] = tgt[k] + (e0 + c * dt) * ex;
      this._vel[k] = (v0 - w * c * dt) * ex;
    }
    this._placeNeedles();
    // mặt số (màn hình giữa, đèn báo) chỉ vẽ lại khi nội dung đổi
    this.draw(performance.now(), false);
  }

  _placeNeedles() {
    this.tachNeedle.rotation.z = dialAngle(this._needle.rpm / 1000 / TACHO.max);
    this.speedNeedle.rotation.z = dialAngle(this._needle.kmh / SPEEDO.max);
  }

  _lamps(now) {
    const car = this.car;
    const blink = Math.floor(now / 360) % 2 === 0;
    const lamps = [];
    const starting = car.cranking && !car.engineOn;
    const sig = car.signalLamps ? car.signalLamps(now) : { L: false, R: false };
    if (sig.L) lamps.push({ x: 352, y: 58, t: '◀', c: '#22e06a', s: 40 });
    if (sig.R) lamps.push({ x: 672, y: 58, t: '▶', c: '#22e06a', s: 40 });
    if (car.highBeamLit && car.highBeamLit()) lamps.push({ x: 512, y: 58, t: '≣D', c: '#3b82ff', s: 30 });
    else if (car.headlightsOn) lamps.push({ x: 512, y: 58, t: '≡D', c: '#22e06a', s: 30 });
    if (car.parkingBrake) lamps.push({ x: 512, y: 470, t: '(P)', c: '#ff3b3b', s: 28 });
    if (starting) {
      lamps.push({ x: 430, y: 470, t: '▭±', c: '#ff3b3b', s: 26 });
      lamps.push({ x: 594, y: 470, t: 'OIL', c: '#ff3b3b', s: 22 });
      lamps.push({ x: 512, y: 112, t: 'CHECK', c: '#ffb020', s: 22 });
    }
    if (car.absActive) this._absHold = now + 600;
    if (!car.abs || (now < this._absHold && blink)) lamps.push({ x: 420, y: 112, t: 'ABS', c: '#ffb020', s: 22 });
    if (!car.tcs) {
      lamps.push({ x: 604, y: 112, t: 'TRC OFF', c: '#ffb020', s: 18 });
      lamps.push({ x: 512, y: 204, t: 'VSC OFF', c: '#ffb020', s: 18 });
    }
    if ((car.tcsActive || car.vscActive) && blink) lamps.push({ x: 512, y: 112, t: '≋', c: '#ffb020', s: 26 });
    return lamps;
  }

  // force=true: luôn vẽ lại (dùng khi chụp ảnh/kiểm tra)
  draw(now, force = true) {
    const car = this.car;
    const lit = car.engineOn || car.cranking;
    this._placeNeedles();
    const lamps = lit ? this._lamps(now) : [];
    const gear = lit && typeof car.getGearText === 'function' ? car.getGearText() : '';
    const fuelBars = Math.max(1, Math.ceil(this.fuelShown * 8 - 0.15));
    const T = this.coolantC;
    // vạch nhiệt Toyota: vùng bình thường (75–105 °C) đứng yên ở giữa
    const tempBars = T < 50 ? 1 : T < 75 ? 1 + Math.round(((T - 50) / 25) * 2) : T <= 105 ? 4 : Math.min(8, 4 + Math.ceil((T - 105) / 4));
    const key = [lit, gear, Math.floor(this.odoKm), this.tripKm.toFixed(1), fuelBars, tempBars, lamps.map((l) => l.t).join(), car.headlightsOn].join('|');
    if (!force && key === this._key) return;
    this._key = key;

    for (const [ctx, base] of [[this.ctx, this.face], [this.gctx, this.faceGlow]]) {
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(base, 0, 0);
      if (!lit) continue;
      // màn hình đơn sắc giữa
      const x = LCD.x + 12, w = LCD.w - 24;
      ctx.textBaseline = 'middle';
      // nhiệt độ nước: C [8 vạch] H
      ctx.fillStyle = LCD_ON;
      ctx.font = `600 16px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText('C', x, LCD.y + 30);
      ctx.textAlign = 'right';
      ctx.fillText('H', x + w, LCD.y + 30);
      barRow(ctx, x + 16, LCD.y + 18, w - 32, 22, 8, tempBars, tempBars >= 7 ? '#ff4b4b' : LCD_ON);
      // số đang vào (chỉ báo vị trí số)
      ctx.fillStyle = LCD_ON;
      ctx.textAlign = 'center';
      ctx.font = `700 52px ${FONT}`;
      ctx.fillText(gear, LCD.x + LCD.w / 2, LCD.y + 78);
      // nhiên liệu: E [8 vạch] F
      ctx.font = `600 16px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText('E', x, LCD.y + 128);
      ctx.textAlign = 'right';
      ctx.fillText('F', x + w, LCD.y + 128);
      barRow(ctx, x + 16, LCD.y + 116, w - 32, 22, 8, fuelBars, fuelBars <= 1 ? '#ffb020' : LCD_ON);
      // ODO / TRIP
      ctx.fillStyle = LCD_ON;
      ctx.textAlign = 'center';
      ctx.font = `500 17px ${FONT}`;
      ctx.fillText(`ODO ${String(Math.floor(this.odoKm)).padStart(6, '0')}`, LCD.x + LCD.w / 2, LCD.y + 160);
      ctx.fillText(`TRIP ${this.tripKm.toFixed(1)}`, LCD.x + LCD.w / 2, LCD.y + 182);
      // đèn báo
      for (const l of lamps) {
        ctx.font = `700 ${l.s}px ${FONT}`;
        ctx.fillStyle = l.c;
        ctx.fillText(l.t, l.x, l.y);
      }
    }
    this.tex.needsUpdate = true;
    this.glowTex.needsUpdate = true;
    // [SỬA chân thật] đèn nền: ban ngày sáng đủ đọc trong bóng hốc đồng hồ; bật đèn xe thì chiết áp
    // giảm độ sáng để ban đêm đọc rõ mà không chói. Kim luôn có đèn khi máy chạy.
    this.mat.emissiveIntensity = lit ? (car.headlightsOn ? 0.5 : 0.85) : 0;
    this.needleMat.emissiveIntensity = lit ? (car.headlightsOn ? 0.55 : 0.8) : 0;
  }
}
