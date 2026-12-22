// Radar GPS xoay theo hướng lái (Forza Horizon / GTA V style) dựng 1:1 từ dữ liệu OSM thật của Nha Trang.
// Vẽ toàn bộ bờ biển, vịnh, đường phố và 6 di tích lớn lên canvas offscreen 1024×1024 đúng 1 lần duy nhất → 0 tải CPU!

export class GPSMinimap {
  constructor(canvasId = 'minimap-canvas') {
    this.canvas = typeof document !== 'undefined' ? document.getElementById(canvasId) : null;
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
    this.off = null;
    this.ready = false;
    this.zoomWide = false;
    this._lastDraw = 0;
    this._landmarks = [];
    this._route = null;
    this._dest = null;
    this.hasRoute = false;
    // Khung tọa độ bản đồ Nha Trang (mét quanh Tháp Trầm Hương)
    this.bounds = { x0: -2500, x1: 1100, z0: -3050, z1: 1950 };
    this.offSize = 1024;
    if (this.canvas) {
      this.canvas.addEventListener('click', () => { this.zoomWide = !this.zoomWide; });
    }
  }

  init(cityData, poiData = null) {
    if (!this.ctx || !cityData) return;
    const S = this.offSize;
    const off = document.createElement('canvas');
    off.width = off.height = S;
    const ctx = off.getContext('2d');
    const b = this.bounds;
    const toX = (x) => ((x - b.x0) / (b.x1 - b.x0)) * S;
    const toY = (z) => ((z - b.z0) / (b.z1 - b.z0)) * S;

    // 1) Nền đất liền đô thị Nha Trang tối xanh sang trọng
    ctx.fillStyle = '#0f1726';
    ctx.fillRect(0, 0, S, S);

    // 2) Đường bờ biển vịnh Nha Trang (x > coastX là biển xanh thẫm!)
    ctx.beginPath();
    ctx.moveTo(S, 0);
    ctx.lineTo(toX(220), 0);
    for (let z = -3050; z <= 1950; z += 50) {
      const coastX = 72.0 + z * 0.138 + Math.max(0.0, z - 220.0) * 0.145 + Math.max(0.0, -450.0 - z) * 0.04;
      ctx.lineTo(toX(coastX), toY(z));
    }
    ctx.lineTo(S, S);
    ctx.closePath();
    ctx.fillStyle = '#0c3048';
    ctx.fill();
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.25)';
    ctx.lineWidth = 4;
    ctx.stroke();

    // 3) Vẽ toàn bộ mạng lưới đường thật từ OSM road_names
    const majorNames = new Set(['Trần Phú', 'Phạm Văn Đồng', '2 Tháng 4', '23 Tháng 10', 'Lê Hồng Phong', 'Lê Thánh Tôn', 'Thái Nguyên', 'Nguyễn Thị Minh Khai', 'Yersin', 'Lý Tự Trọng']);
    const rn = cityData.road_names || {};
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Đường nhỏ trước
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2.0;
    for (const [name, lines] of Object.entries(rn)) {
      if (majorNames.has(name)) continue;
      for (const pts of lines) {
        if (!pts || pts.length < 2) continue;
        ctx.beginPath();
        ctx.moveTo(toX(pts[0][0]), toY(pts[0][1]));
        for (let i = 1; i < pts.length; i++) ctx.lineTo(toX(pts[i][0]), toY(pts[i][1]));
        ctx.stroke();
      }
    }
    // Đại lộ & trục ven biển Trần Phú nổi bật
    for (const [name, lines] of Object.entries(rn)) {
      if (!majorNames.has(name)) continue;
      ctx.strokeStyle = name === 'Trần Phú' ? '#94a3b8' : '#64748b';
      ctx.lineWidth = name === 'Trần Phú' ? 5.2 : 3.6;
      for (const pts of lines) {
        if (!pts || pts.length < 2) continue;
        ctx.beginPath();
        ctx.moveTo(toX(pts[0][0]), toY(pts[0][1]));
        for (let i = 1; i < pts.length; i++) ctx.lineTo(toX(pts[i][0]), toY(pts[i][1]));
        ctx.stroke();
      }
    }

    // 4) Điểm mốc di tích biểu tượng
    this._landmarks = [
      { x: 0, z: 0, c: '#38bdf8', label: 'TT' },            // Tháp Trầm Hương
      { x: -1385.8, z: -878.5, c: '#f59e0b', label: 'GA' }, // Ga Nha Trang
      { x: -960.6, z: -689.2, c: '#e2e8f0', label: 'NT' },  // Nhà Thờ Núi
      { x: -192.2, z: -2732.7, c: '#f97316', label: 'PN' }, // Po Nagar
      { x: -1779.7, z: -1182.3, c: '#fde047', label: 'LS' },// Chùa Long Sơn
      { x: -571.4, z: -1626.6, c: '#ef4444', label: 'CD' }, // Chợ Đầm
    ];
    if (poiData?.landmarks) {
      for (const lm of poiData.landmarks) {
        if (lm.style === 'muongthanh' || lm.style === 'vinpearl') {
          this._landmarks.push({ x: lm.x, z: lm.z, c: '#22d3ee', label: '' });
        }
      }
    }
    this.off = off;
    this.ready = true;
  }

  // Bản đồ của khu khác (đèo): off = canvas 1024×1024, bounds theo toạ độ thế giới
  setAlt(off, bounds) { this.alt = { off, bounds }; }

  setRoute(waypoints = null, dest = null) {
    this._route = Array.isArray(waypoints) && waypoints.length ? waypoints : null;
    this._dest = dest || null;
    this.hasRoute = !!(this._route && this._dest);
  }

  // heading: hướng mũi xe, rad, thuận chiều kim đồng hồ từ hướng bắc
  update(pos, heading, speedKmh = 0, nowMs = performance.now()) {
    const yawRad = -heading; // góc xoay bản đồ để mũi xe luôn chỉ lên trên
    if (!this.ready || !this.ctx || !pos) return;
    if (nowMs - this._lastDraw < 33) return; // 30 Hz mượt & nhẹ CPU
    this._lastDraw = nowMs;

    const ctx = this.ctx;
    const w = this.canvas.width, h = this.canvas.height;
    const r = Math.min(w, h) * 0.5;
    const cb = this.bounds, alt = this.alt && pos.x > this.alt.bounds.x0 && pos.x < this.alt.bounds.x1 && pos.z > this.alt.bounds.z0 && pos.z < this.alt.bounds.z1 ? this.alt : null;
    const b = alt ? alt.bounds : cb;
    const pxPerM = this.offSize / (b.x1 - b.x0);
    const pyPerM = this.offSize / (b.z1 - b.z0);
    const altK = (this.offSize / (cb.x1 - cb.x0)) / pxPerM; // giữ cùng tỉ lệ nhìn thấy với bản đồ thành phố
    const spdZoom = 1.0 - Math.min(0.28, Math.max(0, (speedKmh - 25) / 130) * 0.28);
    const scale = (this.zoomWide ? 0.42 : 1.15) * spdZoom * altK * (alt ? 0.6 : 1);

    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.arc(r, r, r - 2, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = alt ? '#0d1a14' : '#0c3048';
    ctx.fillRect(0, 0, w, h);

    // Xoay radar hướng về phía trước xe (heading-up!)
    ctx.translate(r, r);
    ctx.rotate(yawRad);
    ctx.scale(scale, scale);
    const ux = (pos.x - b.x0) * pxPerM;
    const uy = (pos.z - b.z0) * pyPerM;
    ctx.drawImage(alt ? alt.off : this.off, -ux, -uy);

    // Tuyến dẫn đường GPS phát sáng màu cyan + vòng đích vàng
    if (this._route && this._route.length) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let i = 0; i < this._route.length; i++) {
        const pt = this._route[i];
        ctx.lineTo((pt[0] - b.x0) * pxPerM - ux, (pt[1] - b.z0) * pyPerM - uy);
      }
      ctx.strokeStyle = 'rgba(2, 132, 199, 0.45)';
      ctx.lineWidth = 7.0 / scale;
      ctx.stroke();
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 3.4 / scale;
      ctx.stroke();
      ctx.restore();
    }
    if (this._dest) {
      const dx = (this._dest.x - b.x0) * pxPerM - ux;
      const dy = (this._dest.z - b.z0) * pyPerM - uy;
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(dx, dy, 6.2 / scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6 / scale;
      ctx.stroke();
    }

    // Vẽ chấm di tích nổi bật (không xoay chữ!)
    for (const lm of this._landmarks) {
      const lx = (lm.x - b.x0) * pxPerM - ux;
      const ly = (lm.z - b.z0) * pyPerM - uy;
      if (Math.hypot(lx, ly) * scale > r + 6) continue;
      ctx.fillStyle = lm.c;
      ctx.beginPath();
      ctx.arc(lx, ly, lm.label ? 5.2 / scale : 3.2 / scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(15,23,42,0.9)';
      ctx.lineWidth = 1.4 / scale;
      ctx.stroke();
    }
    ctx.restore();

    // Vòng viền kính & mũi tên Bắc nhỏ
    ctx.save();
    const northX = r + Math.sin(yawRad) * (r - 12);
    const northY = r - Math.cos(yawRad) * (r - 12);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath(); ctx.arc(northX, northY, 8.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f87171';
    ctx.font = 'bold 10px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', northX, northY + 0.5);

    // Mũi tên chỉ hướng tới điểm đích khi nằm ngoài radar
    if (this._dest) {
      const dWx = (this._dest.x - pos.x) * pxPerM;
      const dWy = (this._dest.z - pos.z) * pyPerM;
      const screenDist = Math.hypot(dWx, dWy) * scale;
      if (screenDist > r - 12) {
        const ang = Math.atan2(dWy, dWx) + yawRad;
        const ax = r + Math.cos(ang) * (r - 12);
        const ay = r + Math.sin(ang) * (r - 12);
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(ang);
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.moveTo(6, 0);
        ctx.lineTo(-5, -4.5);
        ctx.lineTo(-2.5, 0);
        ctx.lineTo(-5, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Mũi tên người chơi cyan ở chính giữa radar
    ctx.translate(r, r);
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(6.5, 7);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-6.5, 7);
    ctx.closePath();
    ctx.fillStyle = '#38bdf8';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }
}
