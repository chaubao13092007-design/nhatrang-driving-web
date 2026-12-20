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

    this.lastToastText = '';
    this.toastTimer = null;
    this.fpsFrames = 0;
    this.fpsLast = performance.now();
    this.currentFps = 60;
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

  drawTachometer(rpm) {
    const ctx = this.tctx;
    if (!ctx) return;
    const w = this.tachoCanvas.width;
    const h = this.tachoCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const r = 72;

    ctx.clearRect(0, 0, w, h);

    // Dial background
    const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, r + 8);
    grad.addColorStop(0, '#142033');
    grad.addColorStop(1, '#090e18');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.stroke();

    // Angle sweep: 135 deg to 405 deg (270 deg span for 0..8000 RPM)
    const startA = (135 * Math.PI) / 180;
    const spanA = (270 * Math.PI) / 180;
    const maxRpm = 8000;

    // Redline arc (6300..8000 RPM)
    const redStart = startA + (6300 / maxRpm) * spanA;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 6, redStart, startA + spanA);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Ticks & Numbers
    ctx.font = 'bold 12px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let k = 0; k <= 8; k++) {
      const frac = k / 8;
      const a = startA + frac * spanA;
      const isRed = k * 1000 >= 6300;
      ctx.strokeStyle = isRed ? '#f87171' : '#e2e8f0';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 12), cy + Math.sin(a) * (r - 12));
      ctx.lineTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
      ctx.stroke();

      ctx.fillStyle = isRed ? '#fca5a5' : '#cbd5e1';
      ctx.fillText(String(k), cx + Math.cos(a) * (r - 24), cy + Math.sin(a) * (r - 24));

      if (k < 8) {
        const aHalf = startA + ((k + 0.5) / 8) * spanA;
        ctx.strokeStyle = 'rgba(148,163,184,0.5)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(aHalf) * (r - 8), cy + Math.sin(aHalf) * (r - 8));
        ctx.lineTo(cx + Math.cos(aHalf) * (r - 2), cy + Math.sin(aHalf) * (r - 2));
        ctx.stroke();
      }
    }

    // Label
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 9.5px Segoe UI, sans-serif';
    ctx.fillText('x1000 RPM', cx, cy + 25);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px Segoe UI, sans-serif';
    ctx.fillText(`${Math.round(rpm)}`, cx, cy + 40);

    // Needle
    const clamped = Math.max(0, Math.min(maxRpm, rpm));
    const needleA = startA + (clamped / maxRpm) * spanA;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(needleA);
    ctx.beginPath();
    ctx.moveTo(-10, -2.5);
    ctx.lineTo(r - 12, 0);
    ctx.lineTo(-10, 2.5);
    ctx.closePath();
    ctx.fillStyle = '#fb7185';
    ctx.shadowColor = '#f43f5e';
    ctx.shadowBlur = 8;
    ctx.fill();
    ctx.restore();

    // Center cap
    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#334155';
    ctx.fill();
  }

  update(car, carPos, yawRad, steerMode) {
    // FPS counter
    this.fpsFrames++;
    const now = performance.now();
    if (now - this.fpsLast >= 500) {
      this.currentFps = Math.round((this.fpsFrames * 1000) / (now - this.fpsLast));
      this.fpsFrames = 0;
      this.fpsLast = now;
    }

    this.drawTachometer(car.rpm);

    if (this.elGear) this.elGear.textContent = car.getGearText();
    if (this.elTransMode) {
      this.elTransMode.textContent = car.transmission === 'Manual'
        ? (car.autoClutch ? '5MT (Tự côn)' : '5MT (Có côn)')
        : 'AT';
    }
    if (this.elSpeed) this.elSpeed.textContent = String(Math.round(Math.abs(car.speedMS) * 3.6));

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
    const deg = (((-yawRad * 180) / Math.PI) % 360 + 360) % 360;
    const dirs = ['BẮC', 'ĐÔNG BẮC', 'ĐÔNG', 'ĐÔNG NAM', 'NAM', 'TÂY NAM', 'TÂY', 'TÂY BẮC'];
    const dirName = dirs[Math.round(deg / 45) % 8];
    if (this.elCompass) this.elCompass.textContent = `${dirName} ${Math.round(deg)}°`;

    if (this.elRegionTitle && this.elRegionSub) {
      let region = 'TP. NHA TRANG • ĐƯỜNG TRẦN PHÚ & THÁP TRẦM HƯƠNG';
      // [MỚI khuôn thành phố] Nha Trang 1:1 (OSM): hiện tên đường gần nhất; 3 bản đồ kia đã dời nên trừ độ dời trước khi so
      const off = this.otherOffset || { x: 0, z: 0 };
      const lx = carPos.x - off.x, lz = carPos.z - off.z;
      if (this.inNhaTrang && this.inNhaTrang(carPos)) {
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
      this.elRegionTitle.textContent = region;
      this.elRegionSub.innerHTML = `Độ cao: <b>+${Math.max(0, carPos.y - 0.5).toFixed(1)} m</b> • Tọa độ: (${Math.round(carPos.x)}, ${Math.round(carPos.z)}) • <b>${this.currentFps}</b> FPS`;
    }
  }
}
