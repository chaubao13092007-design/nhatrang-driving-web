import * as THREE from 'three';

// =====================================================================================
// ĐỒNG HỒ THẬT TRÊN TÁP-LÔ (cụm đồng hồ sau vô lăng)
// -------------------------------------------------------------------------------------
// Ảnh cụm đồng hồ trong mô hình xe chỉ là hình chụp, kim đứng yên. Ở đây vẽ một mặt đồng hồ
// sống (vòng tua, tốc độ, số đang vào, công-tơ-mét, đèn báo) lên đúng vị trí mặt đồng hồ đó.
// Khi ngồi trong xe, người lái nhìn đồng hồ qua khoảng trống phía trên vô lăng như xe thật,
// nên bảng đồng hồ phụ dưới màn hình được ẩn đi (phím N để hiện lại).
//  - Máy tắt: đồng hồ tắt đèn, kim về 0.
//  - Đang đề: các đèn báo (ắc quy, dầu, check engine) sáng như xe thật, rồi tắt khi nổ.
// =====================================================================================

const W = 1024;
const H = 560;
const TACHO = { x: 236, y: 292, r: 206, max: 8 };
const SPEEDO = { x: 788, y: 292, r: 206, max: 220 };
const A0 = THREE.MathUtils.degToRad(225); // góc bắt đầu thang đo (chiều kim đồng hồ)
const SWEEP = THREE.MathUtils.degToRad(260);

function dialAngle(frac) {
  // 0 ở góc dưới-trái, tăng theo chiều kim đồng hồ
  return A0 - SWEEP * THREE.MathUtils.clamp(frac, 0, 1.02);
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

function drawFace(ctx) {
  ctx.clearRect(0, 0, W, H);
  // nền mặt đồng hồ
  roundRect(ctx, 6, 6, W - 12, H - 12, 90);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#15181c');
  bg.addColorStop(1, '#07080a');
  ctx.fillStyle = bg;
  ctx.fill();

  const dial = (d, major, minorPer, labelFn, redFrom) => {
    // vành
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r + 6, 0, Math.PI * 2);
    ctx.strokeStyle = '#3a4048';
    ctx.lineWidth = 8;
    ctx.stroke();
    // vùng đỏ
    if (redFrom !== undefined) {
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r - 14, -dialAngle(redFrom), -dialAngle(1), false);
      ctx.strokeStyle = '#d0272f';
      ctx.lineWidth = 16;
      ctx.stroke();
    }
    const steps = major * minorPer;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const a = dialAngle(f);
      const isMajor = i % minorPer === 0;
      const r1 = d.r - (isMajor ? 34 : 20);
      const r2 = d.r - 4;
      ctx.beginPath();
      ctx.moveTo(d.x + Math.cos(a) * r1, d.y - Math.sin(a) * r1);
      ctx.lineTo(d.x + Math.cos(a) * r2, d.y - Math.sin(a) * r2);
      ctx.strokeStyle = redFrom !== undefined && f >= redFrom - 1e-6 ? '#ff4b4b' : '#e8edf2';
      ctx.lineWidth = isMajor ? 6 : 2.5;
      ctx.stroke();
      if (isMajor) {
        const lr = d.r - 66;
        ctx.fillStyle = '#eef2f6';
        ctx.font = '600 38px "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(labelFn(i / minorPer), d.x + Math.cos(a) * lr, d.y - Math.sin(a) * lr);
      }
    }
  };
  dial(TACHO, 8, 5, (k) => String(k), 6.5 / 8);
  dial(SPEEDO, 11, 2, (k) => String(k * 20));

  ctx.fillStyle = '#9aa4ae';
  ctx.font = '500 22px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('x1000r/min', TACHO.x, TACHO.y + 92);
  ctx.fillText('km/h', SPEEDO.x, SPEEDO.y + 92);
}

export class DashCluster {
  constructor(car) {
    this.car = car;
    this.odoKm = 12846.2;
    this.tripKm = 0;
    this._acc = 0;
    this._needle = { rpm: 0, kmh: 0 };

    this.face = document.createElement('canvas');
    this.face.width = W;
    this.face.height = H;
    drawFace(this.face.getContext('2d'));

    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d');

    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;

    this.mat = new THREE.MeshStandardMaterial({
      map: this.tex,
      emissiveMap: this.tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0,
      roughness: 0.35,
      metalness: 0.0,
      transparent: true,
      alphaTest: 0.5,
    });

    // Mặt đồng hồ trong mô hình (toạ độ mô hình): x 0,232–0,414; y 0,880–0,981; z ≈ 0,634, quay về người lái
    const geo = new THREE.PlaneGeometry(0.182, 0.0995);
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.name = 'DashCluster_Live';
    this.mesh.position.set(0.323, 0.9305, 0.6305);
    this.mesh.rotation.y = Math.PI; // mặt phẳng nhìn về phía người lái (-Z mô hình)
    this.mesh.receiveShadow = true;
    const parent = car.interiorGroup || car.modelWrap;
    if (parent) parent.add(this.mesh);
    this.draw(0);
  }

  update(dt) {
    const car = this.car;
    const kmh = Math.abs(car.speedMS || 0) * 3.6;
    this.odoKm += (kmh * dt) / 3600;
    this.tripKm += (kmh * dt) / 3600;
    // kim có quán tính nhẹ như kim thật
    const on = car.engineOn || car.cranking;
    const tRpm = car.engineOn || car.cranking ? car.rpm || 0 : 0;
    const k = 1 - Math.exp(-dt * 14);
    this._needle.rpm += (tRpm - this._needle.rpm) * k;
    this._needle.kmh += ((on ? kmh : 0) - this._needle.kmh) * k;
    this._acc += dt;
    if (this._acc >= 1 / 24) {
      this._acc = 0;
      this.draw(performance.now());
    }
  }

  draw(now) {
    const ctx = this.ctx;
    const car = this.car;
    const lit = car.engineOn || car.cranking;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(this.face, 0, 0);
    if (!lit) {
      // tắt máy: chỉ còn mặt đồng hồ tối, kim nằm ở 0
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      roundRect(ctx, 6, 6, W - 12, H - 12, 90);
      ctx.fill();
    }

    const needle = (d, frac) => {
      const a = dialAngle(frac);
      ctx.save();
      ctx.shadowColor = lit ? 'rgba(255,90,40,0.9)' : 'transparent';
      ctx.shadowBlur = lit ? 14 : 0;
      ctx.beginPath();
      ctx.moveTo(d.x - Math.cos(a) * 28, d.y + Math.sin(a) * 28);
      ctx.lineTo(d.x + Math.cos(a) * (d.r - 18), d.y - Math.sin(a) * (d.r - 18));
      ctx.strokeStyle = lit ? '#ff6a2a' : '#7a3a22';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
      ctx.beginPath();
      ctx.arc(d.x, d.y, 24, 0, Math.PI * 2);
      ctx.fillStyle = '#1c2026';
      ctx.fill();
    };
    needle(TACHO, this._needle.rpm / 1000 / TACHO.max);
    needle(SPEEDO, this._needle.kmh / SPEEDO.max);

    if (!lit) {
      this.tex.needsUpdate = true;
      this.mat.emissiveIntensity = 0;
      return;
    }

    // ô giữa: số đang vào + công-tơ-mét
    const cx = W / 2;
    ctx.fillStyle = '#05070a';
    roundRect(ctx, cx - 74, 170, 148, 210, 18);
    ctx.fill();
    ctx.strokeStyle = '#2d333b';
    ctx.lineWidth = 3;
    ctx.stroke();
    const gear = typeof car.getGearText === 'function' ? car.getGearText() : '';
    ctx.fillStyle = '#e9f6ff';
    ctx.font = '700 92px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(gear, cx, 245);
    ctx.font = '500 22px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#9fd8ff';
    ctx.fillText(`ODO ${Math.floor(this.odoKm)}`, cx, 322);
    ctx.fillText(`TRIP ${this.tripKm.toFixed(1)}`, cx, 354);

    // đèn báo
    const blink = Math.floor(now / 360) % 2 === 0;
    const lamps = [];
    const starting = car.cranking && !car.engineOn;
    const sig = car.signalLamps ? car.signalLamps(now) : { L: false, R: false };
    if (sig.L) lamps.push({ x: cx - 110, y: 70, t: '◀', c: '#22e06a' });
    if (sig.R) lamps.push({ x: cx + 110, y: 70, t: '▶', c: '#22e06a' });
    if (car.parkingBrake) lamps.push({ x: cx, y: 430, t: '(P)', c: '#ff3b3b' });
    if (starting) {
      lamps.push({ x: cx - 70, y: 480, t: '▭±', c: '#ff3b3b' });
      lamps.push({ x: cx + 70, y: 480, t: 'OIL', c: '#ff3b3b' });
      lamps.push({ x: cx, y: 520, t: 'CHECK', c: '#ffb020' });
    }
    if (!car.abs) lamps.push({ x: cx - 80, y: 125, t: 'ABS', c: '#ffb020' });
    if (!car.tcs) lamps.push({ x: cx + 80, y: 125, t: 'TRC OFF', c: '#ffb020' });
    if ((car.tcsActive || car.vscActive) && blink) lamps.push({ x: cx, y: 125, t: '≋', c: '#ffb020' });
    if (car.highBeamLit && car.highBeamLit()) lamps.push({ x: cx, y: 70, t: '≣D', c: '#3b82ff' }); // đèn pha (xanh dương)
    else if (car.headlightsOn) lamps.push({ x: cx, y: 70, t: '≡D', c: '#22e06a' });
    ctx.font = '700 30px "Segoe UI", Arial, sans-serif';
    for (const l of lamps) {
      if (!l.c) continue;
      ctx.fillStyle = l.c;
      ctx.shadowColor = l.c;
      ctx.shadowBlur = 12;
      ctx.fillText(l.t, l.x, l.y);
    }
    ctx.shadowBlur = 0;

    this.tex.needsUpdate = true;
    // đèn nền đồng hồ: ban đêm (bật đèn) sáng hơn một chút
    this.mat.emissiveIntensity = car.headlightsOn ? 0.75 : 0.55;
  }
}
