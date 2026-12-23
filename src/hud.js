// Toyota Vios 1.5E MT Analog + Digital Instrument Cluster & Vietnamese HUD
export class VehicleHUD {
  constructor() {
    this.tachoCanvas = document.getElementById('tacho-canvas');
    this.tctx = this.tachoCanvas ? this.tachoCanvas.getContext('2d') : null;

    this.elGear = document.getElementById('hud-gear');
    this.elTransMode = document.getElementById('hud-trans-mode');
    this.elSpeed = document.getElementById('hud-speed');
    this.elEngine = document.getElementById('ind-engine');
    this.elLeft = document.getElementById('ind-left');
    this.elRight = document.getElementById('ind-right');
    this.elLampPark = document.getElementById('lamp-park');
    this.elLampAbs = document.getElementById('lamp-abs');
    this.elLampHead = document.getElementById('lamp-head');

    this.barClutch = document.getElementById('bar-clutch');
    this.barBrake = document.getElementById('bar-brake');
    this.barGas = document.getElementById('bar-gas');

    this.elSteerWheel = document.getElementById('steer-mini-wheel');
    this.elSteerDeg = document.getElementById('hud-steer-deg');
    this.btnIgnition = document.getElementById('btn-ignition');
    this.btnHandbrake = document.getElementById('btn-handbrake');

    this.elCompass = document.getElementById('hud-compass');
    this.elRegionTitle = document.getElementById('hud-region-title');
    this.elRegionSub = document.getElementById('hud-region-sub');
    this.elToast = document.getElementById('toast-msg');
    this.elStreetBanner = document.getElementById('street-banner');
    this.elStreetName = document.getElementById('street-banner-name');
    this.elCluster = document.getElementById('bottom-cluster');
    this._lastRoad = null;
    this._streetTimer = null;

    this.lastToastText = '';
    this.toastTimer = null;
    this.fpsFrames = 0;
    this.fpsLast = performance.now();
    this.currentFps = 60;
    this._tachoBg = null;
    this._lastTachoRpm = -1;
  }

  showToast(msg, durationMs = 2800) {
    if (!this.elToast || !msg) return;
    this.elToast.textContent = msg;
    this.elToast.classList.remove('toast-hidden');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.elToast.classList.add('toast-hidden');
    }, durationMs);
  }

  _ensureTachoBg(w, h) {
    const maxRpm = this._tachoMax || 8000, red = this._tachoRed || 6300, K = maxRpm / 1000;
    if (this._tachoBg && this._tachoBg.width === w && this._tachoBg.height === h && this._tachoKey === maxRpm + red) return this._tachoBg;
    this._tachoKey = maxRpm + red;
    const off = document.createElement('canvas');
    off.width = w; off.height = h;
    const ctx = off.getContext('2d');
    const cx = w / 2, cy = h / 2, r = 72;
    const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, r + 8);
    grad.addColorStop(0, '#142033');
    grad.addColorStop(1, '#090e18');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(cx, cy, r + 6, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.stroke();
    const startA = (135 * Math.PI) / 180, spanA = (270 * Math.PI) / 180;
    ctx.beginPath(); ctx.arc(cx, cy, r - 6, startA + (Math.min(red, maxRpm - 500) / maxRpm) * spanA, startA + spanA);
    ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 6; ctx.stroke();
    ctx.font = 'bold 12px Segoe UI, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let k = 0; k <= K; k++) {
      const a = startA + (k / K) * spanA;
      const isRed = k * 1000 >= Math.min(red, maxRpm - 500);
      ctx.strokeStyle = isRed ? '#f87171' : '#e2e8f0'; ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 12), cy + Math.sin(a) * (r - 12));
      ctx.lineTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
      ctx.stroke();
      ctx.fillStyle = isRed ? '#fca5a5' : '#cbd5e1';
      ctx.fillText(String(k), cx + Math.cos(a) * (r - 24), cy + Math.sin(a) * (r - 24));
      if (k < K) {
        const aHalf = startA + ((k + 0.5) / K) * spanA;
        ctx.strokeStyle = 'rgba(148,163,184,0.5)'; ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(aHalf) * (r - 8), cy + Math.sin(aHalf) * (r - 8));
        ctx.lineTo(cx + Math.cos(aHalf) * (r - 2), cy + Math.sin(aHalf) * (r - 2));
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#64748b'; ctx.font = 'bold 9.5px Segoe UI, sans-serif';
    ctx.fillText('x1000 RPM', cx, cy + 25);
    this._tachoBg = off;
    return off;
  }

  drawTachometer(rpm) {
    const ctx = this.tctx;
    if (!ctx || !this.tachoCanvas.offsetParent) return; // ẩn ở chế độ Khoang lái: khỏi vẽ
    if (Math.abs(rpm - this._lastTachoRpm) < 15 && this._lastTachoRpm >= 0) return;
    this._lastTachoRpm = rpm;
    const w = this.tachoCanvas.width, h = this.tachoCanvas.height;
    const cx = w / 2, cy = h / 2, r = 72;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(this._ensureTachoBg(w, h), 0, 0);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px Segoe UI, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round(rpm)}`, cx, cy + 40);
    const startA = (135 * Math.PI) / 180, spanA = (270 * Math.PI) / 180;
    const max = this._tachoMax || 8000;
    const needleA = startA + (Math.max(0, Math.min(max, rpm)) / max) * spanA;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(needleA);
    ctx.beginPath(); ctx.moveTo(-10, -2.5); ctx.lineTo(r - 12, 0); ctx.lineTo(-10, 2.5); ctx.closePath();
    ctx.fillStyle = '#fb7185'; // bỏ shadowBlur=8 gây tốn CPU Chrome mỗi khung
    ctx.fill(); ctx.restore();
    ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#334155'; ctx.fill();
  }

  update(car, carPos, yawRad, steerMode) {
    // bảng số liệu trên màn hình: 30 lần/giây là đủ mượt, đỡ một nửa việc cho trình duyệt
    const tHud = performance.now();
    if (tHud - (this._tHud || 0) < 30) return;
    this._tHud = tHud;
    // FPS counter
    this.fpsFrames++;
    const now = performance.now();
    if (now - this.fpsLast >= 500 && this.fpsFrames >= 2) {
      this.currentFps = Math.max(1, Math.round((this.fpsFrames * 1000) / (now - this.fpsLast)));
      this.fpsFrames = 0;
      this.fpsLast = now;
    }

    const tMax = car.C.tachMax ?? 8000;
    if (tMax !== (this._tachoMax || 8000)) this._lastTachoRpm = -1;
    this._tachoMax = tMax;
    this._tachoRed = car.C.tachMax ? car.C.redlineRPM - 500 : 6300;
    this.drawTachometer(car.rpm);

    if (this.elGear) this.elGear.textContent = car.getGearText();
    if (this.elTransMode) {
      this.elTransMode.textContent = car.C.dct
        ? `${car.C.gears.length} cấp (${car.transmission === 'Manual' ? 'Tay' : 'Tự động'})`
        : car.transmission === 'Manual'
        ? (car.autoClutch ? '5MT (Tự côn)' : '5MT (Có côn)')
        : 'AT';
    }
    if (this.elSpeed) this.elSpeed.textContent = String(Math.round(Math.abs(car.speedMS) * 3.6));
    if (this.elCluster) this.elCluster.classList.toggle('redline', (car.rpm || 0) > (car.C ? car.C.redlineRPM - 450 : 5850));

    // Pedals
    if (this.barClutch) this.barClutch.style.height = `${Math.round(car.clutchPedal * 100)}%`;
    if (this.barBrake) this.barBrake.style.height = `${Math.round(car.brakePedal * 100)}%`;
    if (this.barGas) this.barGas.style.height = `${Math.round(car.throttle * 100)}%`;

    // Engine status
    if (this.elEngine) {
      if (car.cranking && !car.engineOn) {
        this.elEngine.textContent = 'ĐANG ĐỀ...';
        this.elEngine.className = 'status-chip crank';
      } else if (car.engineOn) {
        this.elEngine.textContent = 'MÁY NỔ';
        this.elEngine.className = 'status-chip ok';
      } else {
        this.elEngine.textContent = 'MÁY TẮT';
        this.elEngine.className = 'status-chip warn';
      }
    }
    if (this.btnIgnition) {
      this.btnIgnition.classList.toggle('running', car.engineOn);
      this.btnIgnition.textContent = car.engineOn ? '🟢 TẮT MÁY (Giữ I)' : '⚡ ĐỀ MÁY (Giữ I)';
    }

    // Turn signals
    const sig = car.signalLamps(now);
    const leftOn = sig.L;
    const rightOn = sig.R;
    if (this.elLeft) this.elLeft.classList.toggle('on', leftOn);
    if (this.elRight) this.elRight.classList.toggle('on', rightOn);

    // Warning lamps
    if (this.elLampPark) this.elLampPark.classList.toggle('active', car.parkingBrake);
    if (this.btnHandbrake) this.btnHandbrake.classList.toggle('active', car.parkingBrake);
    if (this.elLampAbs) {
      this.elLampAbs.className = car.absActive ? 'lamp active' : (car.abs ? 'lamp ok' : 'lamp');
    }
    if (this.elLampHead) this.elLampHead.classList.toggle('head-on', car.headlightsOn);

    // Steering mini-wheel
    const wheelVisualDeg = (car.steerAngle * 180 / Math.PI) * car.C.steeringRatio;
    if (this.elSteerWheel) {
      this.elSteerWheel.style.transform = `rotate(${wheelVisualDeg.toFixed(1)}deg)`;
    }
    if (this.elSteerDeg) {
      this.elSteerDeg.textContent = `${Math.round(wheelVisualDeg)}° • ${steerMode === 'Real' ? 'Giữ góc (K)' : 'Tự trả (K)'}`;
    }

    // Toast messages from physics
    // [SỬA tay cầm vòng 3] Hiện lại cả khi cùng một câu được báo lần nữa (vd. bị từ chối sang số lần hai), nhờ số thứ tự lời nhắn
    if (car.message && (car.message !== this.lastToastText || car._msgSeq !== this.lastMsgSeq)) {
      this.lastToastText = car.message;
      this.lastMsgSeq = car._msgSeq;
      this.showToast(car.message);
    }

    // Compass & Region detection (world units = meters; -Z North, +X East, -X West, +Z South)
    const deg = (((yawRad * 180) / Math.PI) % 360 + 360) % 360;
    const dirs = ['BẮC', 'ĐÔNG BẮC', 'ĐÔNG', 'ĐÔNG NAM', 'NAM', 'TÂY NAM', 'TÂY', 'TÂY BẮC'];
    const dirName = dirs[Math.round(deg / 45) % 8];
    if (this.elCompass) this.elCompass.textContent = `${dirName} ${Math.round(deg)}°`;

    if (this.elRegionTitle && this.elRegionSub) {
      let region = 'TP. NHA TRANG • ĐƯỜNG TRẦN PHÚ & THÁP TRẦM HƯƠNG';
      const roadNow = (this.map && this.map.city && this.map.city.nearestRoad) ? this.map.city.nearestRoad(carPos.x, carPos.z) : null;
      if (roadNow && roadNow !== this._lastRoad && this.elStreetBanner && this.elStreetName) {
        this._lastRoad = roadNow;
        this.elStreetName.textContent = roadNow.toLocaleUpperCase('vi-VN');
        this.elStreetBanner.classList.add('show');
        if (this._streetTimer) clearTimeout(this._streetTimer);
        this._streetTimer = setTimeout(() => this.elStreetBanner.classList.remove('show'), 2600);
      }
      // [MỚI khuôn thành phố] Nha Trang 1:1 (OSM): hiện tên đường gần nhất; 3 bản đồ kia đã dời nên trừ độ dời trước khi so
      const off = this.otherOffset || { x: 0, z: 0 };
      const lx = carPos.x - off.x, lz = carPos.z - off.z;
      const mountain = this.mountainAt?.(carPos);
      if (mountain) region = mountain;
      else if (this.inNhaTrang && this.inNhaTrang(carPos)) {
        const rn = this.roadName ? this.roadName(carPos.x, carPos.z) : null;
        region = rn ? `TP. NHA TRANG • ${rn.toUpperCase()}` : 'TP. NHA TRANG';
      } else if (lx < -760) {
        region = 'TP. ĐÀ LẠT • HỒ XUÂN HƯƠNG & QUẢNG TRƯỜNG LÂM VIÊN';
      } else if (lx < -200) {
        region = 'QL.27C • ĐÈO KHÁNH LÊ (CUA TAY ÁO LÊN ĐÀ LẠT)';
      } else if (lz < -780) {
        if (lx < -140 && lz < -980) {
          region = 'THỦ ĐÔ HÀ NỘI • QUẢNG TRƯỜNG BA ĐÌNH & LĂNG BÁC';
        } else {
          region = 'THỦ ĐÔ HÀ NỘI • HỒ HOÀN KIẾM & 36 PHỐ PHƯỜNG';
        }
      } else if (lz < -310) {
        region = 'QUỐC LỘ 1A HƯỚNG HÀ NỘI';
      } else {
        region = 'NÚT NỐI ĐÈO KHÁNH LÊ / QL.1A';
      }
      if (this._lastRegion !== region) {
        this._lastRegion = region;
        this.elRegionTitle.textContent = region;
      }
      const subText = `Độ cao: +${Math.max(0, carPos.y - 0.5).toFixed(1)} m • Tọa độ: (${Math.round(carPos.x)}, ${Math.round(carPos.z)}) • ${this.currentFps} FPS`;
      if (this._lastRegionSub !== subText) {
        this._lastRegionSub = subText;
        this.elRegionSub.textContent = subText;
      }
    }
  }
}
