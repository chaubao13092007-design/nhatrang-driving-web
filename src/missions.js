import * as THREE from 'three';

// Hệ thống nhiệm vụ & vòng lặp Gameplay AAA cho Nha Trang Driving Web:
// 1. Taxi / Du lịch Nha Trang (6 tuyến thật bám mạng đường OSM, chấm điểm độ êm G-force, thưởng tiền VNĐ & sao).
// 2. Sát hạch Bằng B2 số sàn 5MT (4 bài thi tuần tự, chấm điểm thật từ côn/số/xi-nhan/chết máy/va chạm).
// 3. Time Attack Đèo Khánh Lê QL.27C (6 cổng checkpoint 3D phát sáng dọc 16,8 km QL.27C thật, lưu kỷ lục).

const STORAGE_KEY = 'nt_career_v1';
const OFS_X = -12000;

const TAXI_ROUTES = [
  {
    name: 'Tháp Trầm Hương → Tháp Bà Po Nagar',
    reward: 120000,
    startTp: 'nhatrang',
    waypoints: [
      [-29.1, 69.8], [-38, -120], [-78, -500], [-115, -900], [-152, -1350],
      [-172, -1800], [-178, -2140], [-178, -2530], [-192.2, -2690],
    ],
  },
  {
    name: 'Tháp Trầm Hương → Ga Nha Trang',
    reward: 95000,
    startTp: 'nhatrang',
    waypoints: [
      [-29.1, 69.8], [-44, -140], [-180, -260], [-420, -400], [-680, -560],
      [-980, -720], [-1210, -840], [-1375.8, -908.5],
    ],
  },
  {
    name: 'Ga Nha Trang → Chùa Long Sơn',
    reward: 85000,
    startTp: 'ga',
    waypoints: [
      [-1375.8, -908.5], [-1460, -960], [-1580, -1045], [-1700, -1120], [-1775, -1180],
    ],
  },
  {
    name: 'Tháp Trầm Hương → Chợ Đầm',
    reward: 105000,
    startTp: 'nhatrang',
    waypoints: [
      [-29.1, 69.8], [-48, -180], [-88, -540], [-140, -920], [-250, -1240],
      [-410, -1450], [-565, -1610],
    ],
  },
  {
    name: 'Tháp Trầm Hương → Nhà Thờ Núi',
    reward: 90000,
    startTp: 'nhatrang',
    waypoints: [
      [-29.1, 69.8], [-46, -150], [-220, -280], [-490, -430], [-740, -580], [-955, -695],
    ],
  },
  {
    name: 'Chợ Đầm → KĐT Hà Quang 2',
    reward: 145000,
    startTp: null,
    waypoints: [
      [-571, -1626], [-860, -1480], [-1240, -1220], [-1640, -960],
      [-2060, -720], [-2539.6, -503.4],
    ],
  },
];

// 6 cổng dọc đèo Khánh Lê (vị trí lấy theo tim đường thật của khu đèo khi khởi tạo)
let PASS_CHECKPOINTS = [];
let PASS_ROUTE = [];
function buildPassCheckpoints(mountain) {
  if (!mountain) return;
  const L = mountain.f.S.len, M = [[0.05, 'Khởi leo'], [0.22, 'Cua tay áo 1'], [0.40, 'Mũi đá'], [0.60, 'Sườn vực'], [0.80, 'Rừng thông'], [0.985, 'Đỉnh đèo']];
  PASS_CHECKPOINTS = M.map(([t, label]) => { const p = mountain.at(L * t); return { x: p.x, y: p.y, z: p.z, yaw: p.yaw * Math.PI / 180 + Math.PI, label }; });
  PASS_ROUTE = Array.from({ length: 240 }, (_, i) => { const p = mountain.at(L * i / 239); return [p.x, p.z]; });
}

function fmtMoney(v) {
  return `${Math.round(v).toLocaleString('vi-VN')} đ`;
}

function fmtTime(sec) {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rem = s - m * 60;
  return `${String(m).padStart(2, '0')}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`;
}

export class MissionManager {
  constructor({ scene, car, map, hud, minimap, audio, teleportTo }) {
    this.scene = scene;
    this.car = car;
    this.map = map;
    this.hud = hud;
    this.minimap = minimap;
    this.audio = audio;
    this.teleportTo = teleportTo;

    this.mode = null; // null | 'taxi' | 'b2' | 'timeattack'
    this.routeIdx = 0;
    this.elapsed = 0;
    this.comfort = 100;
    this.score = 100;
    this.stage = 0;
    this.dest = null;
    this.waypoints = null;
    this.cpIdx = 0;
    this._startPos = null;
    this._sawSignal = false;
    this._sawGear3 = false;
    this._sawSpeed45 = false;
    this._lastCrashSeq = car?.crashSeq || 0;
    this._lastEngineOn = !!car?.engineOn;
    this._lastMsgSeq = car?._msgSeq || 0;
    this._lastHudAt = 0;
    this._doneTimer = 0;
    this._doneBanner = '';

    this.taoCuoc = null; this.khiXong = null; this.soDu = null; // features/career.js gắn vào: tạo cuốc theo phố thật, bảng kết quả, số dư
    this.career = this._loadCareer();

    // DOM refs
    this.elHud = typeof document !== 'undefined' ? document.getElementById('mission-hud') : null;
    this.elTitle = typeof document !== 'undefined' ? document.getElementById('mission-title') : null;
    this.elObjective = typeof document !== 'undefined' ? document.getElementById('mission-objective') : null;
    this.elStats = typeof document !== 'undefined' ? document.getElementById('mission-stats') : null;
    this.elCareer = typeof document !== 'undefined' ? document.getElementById('career-summary') : null;

    // 3D Glowing Destination Beacon (1 ring + 1 translucent pillar)
    this.beaconGroup = new THREE.Group();
    this.beaconGroup.visible = false;
    const ringGeo = new THREE.RingGeometry(4.2, 5.4, 32);
    ringGeo.rotateX(-Math.PI * 0.5);
    this.beaconRingMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(ringGeo, this.beaconRingMat);
    ring.position.y = 0.14;
    ring.userData.ignoreGTAO = true;
    const pilGeo = new THREE.CylinderGeometry(3.8, 4.4, 24, 20, 1, true);
    this.beaconPilMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pil = new THREE.Mesh(pilGeo, this.beaconPilMat);
    pil.position.y = 12;
    pil.userData.ignoreGTAO = true;
    this.beaconGroup.add(ring, pil);
    scene.add(this.beaconGroup);

    buildPassCheckpoints(this.map?.mountains?.[0]);
    // 3D Checkpoint Gates for Đèo Khánh Lê Time Attack (cổng Rally thực tế + vạch timing mỏng trên nhựa đường!)
    this.gateGroup = new THREE.Group();
    this.gateGroup.visible = false;
    this.gates = [];
    const postGeo = new THREE.CylinderGeometry(0.13, 0.16, 6.2, 8);
    const barGeo = new THREE.BoxGeometry(13.2, 1.05, 0.24);
    const stripGeo = new THREE.PlaneGeometry(12.2, 0.58);
    stripGeo.rotateX(-Math.PI * 0.5);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.38 });
    const makeRallyBannerTex = (idx, total, label) => {
      const cv = document.createElement('canvas');
      cv.width = 512; cv.height = 64;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = idx === total - 1 ? '#b45309' : '#0f172a';
      ctx.fillRect(0, 0, 512, 64);
      // Viền cờ caro đua xe hai đầu
      for (let side of [0, 464]) {
        for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#0f172a';
          ctx.fillRect(side + c * 16, r * 16, 16, 16);
        }
      }
      ctx.fillStyle = idx === total - 1 ? '#fef08a' : '#38bdf8';
      ctx.font = '800 22px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`QL.27C ĐÈO KHÁNH LÊ  •  CP ${idx + 1}/${total}  •  ${label.toUpperCase()}`, 256, 33);
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    for (let i = 0; i < PASS_CHECKPOINTS.length; i++) {
      const cp = PASS_CHECKPOINTS[i];
      const yaw = cp.yaw;
      const gg = new THREE.Group();
      const bTex = makeRallyBannerTex(i, PASS_CHECKPOINTS.length, cp.label);
      const banMat = new THREE.MeshStandardMaterial({
        map: bTex,
        emissiveMap: bTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.25,
        roughness: 0.5,
      });
      const stripMat = new THREE.MeshBasicMaterial({
        color: i === PASS_CHECKPOINTS.length - 1 ? 0xfacc15 : 0x38bdf8,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const pL = new THREE.Mesh(postGeo, postMat); pL.position.set(-6.5, 3.1, 0);
      const pR = new THREE.Mesh(postGeo, postMat); pR.position.set(6.5, 3.1, 0);
      const bar = new THREE.Mesh(barGeo, banMat); bar.position.set(0, 5.95, 0);
      const strip = new THREE.Mesh(stripGeo, stripMat); strip.position.set(0, 0.03, 0); strip.userData.ignoreGTAO = true;
      gg.add(pL, pR, bar, strip);
      gg.position.set(cp.x, cp.y, cp.z);
      gg.rotation.y = yaw;
      gg.userData.mat = stripMat;
      this.gateGroup.add(gg);
      this.gates.push(gg);
    }
    scene.add(this.gateGroup);

    this._renderCareerSummary();
  }

  _loadCareer() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return { earnings: 0, trips: 0, bestTimeSec: null, b2Passed: false, ...JSON.parse(raw), ...(JSON.parse(raw).passRoute === 'ql27c' ? null : { bestTimeSec: null, passRoute: 'ql27c' }) }; // kỷ lục trên đường đèo cũ (ngắn hơn) không so được
    } catch (_) { /* ignore storage errors */ }
    return { earnings: 0, trips: 0, bestTimeSec: null, b2Passed: false, passRoute: 'ql27c' };
  }

  _saveCareer() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.career));
    } catch (_) { /* ignore */ }
    this._renderCareerSummary();
  }

  _renderCareerSummary() {
    if (!this.elCareer) return;
    const best = this.career.bestTimeSec ? fmtTime(this.career.bestTimeSec) : '--:--';
    this.elCareer.textContent = `💰 ${this.soDu ? this.soDu() : fmtMoney(this.career.earnings)} • ${this.career.trips} cuốc • Kỷ lục đèo: ${best}`;
  }

  _showBeacon(x, y, z, colorHex = 0x22d3ee) {
    this.beaconGroup.position.set(x, y, z);
    this.beaconRingMat.color.setHex(colorHex);
    this.beaconPilMat.color.setHex(colorHex);
    this.beaconGroup.visible = true;
  }

  _hideVisuals() {
    this.beaconGroup.visible = false;
    this.gateGroup.visible = false;
    if (this.minimap?.setRoute) this.minimap.setRoute(null, null);
  }

  stop(toastMsg = null) {
    this.mode = null;
    this.dest = null;
    this.waypoints = null;
    this._doneTimer = 0;
    this._hideVisuals();
    this.elHud?.classList.add('hidden');
    if (toastMsg && this.hud?.showToast) this.hud.showToast(toastMsg, 2400);
  }

  start(mode, opts = {}) {
    this.stop();
    this.mode = mode;
    this.elapsed = 0;
    this.comfort = 100;
    this.score = 100;
    this.stage = 0;
    this._doneTimer = 0;
    this._doneBanner = '';
    this._lastCrashSeq = this.car?.crashSeq || 0;
    this._lastEngineOn = !!this.car?.engineOn;
    this._lastMsgSeq = this.car?._msgSeq || 0;
    this._vaCham = 0; this._gat = 0; this._dangGat = false; this._vmax = 0; this._quang = 0;

    if (mode === 'taxi') {
      const cuoc = opts.routeIdx === undefined ? this.taoCuoc?.() : null;
      const idx = opts.routeIdx !== undefined ? opts.routeIdx % TAXI_ROUTES.length : this.routeIdx;
      this.routeIdx = (idx + 1) % TAXI_ROUTES.length;
      const route = cuoc || TAXI_ROUTES[idx];
      this.currentRoute = route;
      if (!cuoc && route.startTp && this.teleportTo && !opts.noTeleport) this.teleportTo(route.startTp, true);
      const last = route.waypoints[route.waypoints.length - 1];
      this.waypoints = route.waypoints;
      this.dest = { x: last[0], y: 0.0, z: last[1] };
      this._showBeacon(this.dest.x, 0.05, this.dest.z, 0x22d3ee);
      if (this.minimap?.setRoute) this.minimap.setRoute(this.waypoints, this.dest);
      this.hud?.showToast(cuoc ? `🚕 “${cuoc.khach}” · ${(cuoc.dai / 1000).toFixed(1).replace('.', ',')} km · ${fmtMoney(cuoc.reward)}` : `🚕 Nhận cuốc: ${route.name}`, 4200);
    } else if (mode === 'b2') {
      if (this.car && this.car.transmission !== 'Manual') {
        this.car.transmission = 'Manual';
        this.car.gear = 0;
      }
      if (this.teleportTo && !opts.noTeleport) this.teleportTo('nhatrang', true);
      const cp = this.car.carGroup.position;
      this._startPos = { x: cp.x, z: cp.z };
      this._sawSignal = false;
      this._sawGear3 = false;
      this._sawSpeed45 = false;
      // Điểm dừng bài thi 3: phía trước ~180 m dọc Trần Phú
      this.dest = { x: cp.x - 19.5, y: 0.0, z: cp.z - 178.0 };
      this.waypoints = [[cp.x, cp.z], [this.dest.x, this.dest.z]];
      this._showBeacon(this.dest.x, 0.05, this.dest.z, 0xfacc15);
      if (this.minimap?.setRoute) this.minimap.setRoute(this.waypoints, this.dest);
      this.hud?.showToast('🎓 Bắt đầu Sát hạch B2 (Số sàn 5MT) — 100 điểm', 3200);
    } else if (mode === 'timeattack') {
      if (this.teleportTo && !opts.noTeleport) this.teleportTo('pass', true);
      this.cpIdx = 0;
      this.gateGroup.visible = true;
      for (let i = 0; i < this.gates.length; i++) {
        this.gates[i].visible = true;
        this.gates[i].userData.mat.opacity = i === 0 ? 0.85 : 0.28;
      }
      const cp0 = PASS_CHECKPOINTS[0];
      this.dest = { x: cp0.x, y: cp0.y, z: cp0.z };
      this.waypoints = PASS_ROUTE;
      if (this.minimap?.setRoute) this.minimap.setRoute(this.waypoints, this.dest);
      this.hud?.showToast('⏱️ Time Attack Đèo Khánh Lê (QL.27C) — Vượt 6 cổng lên Đà Lạt!', 3200);
    }

    this.elHud?.classList.remove('hidden');
    const cp0 = this.car?.carGroup?.position;
    const dist0 = (this.dest && cp0) ? Math.hypot(cp0.x - this.dest.x, cp0.z - this.dest.z) : 0;
    this._renderHud(dist0, true);
    return { mode: this.mode, dest: this.dest, hasRoute: !!this.minimap?.hasRoute };
  }

  // Xong nhiệm vụ: có bảng kết quả (features/career.js) thì hiện bảng, không thì báo bằng dòng chữ như trước
  _ketQua(r, mode, chu) {
    if (!this.khiXong) { this.hud?.showToast(chu, 4500); this._renderHud(0, true); return; }
    this._doneTimer = 0.01; this.elHud?.classList.add('hidden');
    this.khiXong({ ...r, choiTiep: () => this.start(mode) });
  }

  _renderHud(distM, force = false) {
    if (!this.elHud || !this.mode) return;
    const now = performance.now();
    if (!force && now - this._lastHudAt < 100) return;
    this._lastHudAt = now;

    if (this._doneTimer > 0) {
      if (this.elTitle) this.elTitle.textContent = 'HOÀN THÀNH';
      if (this.elObjective) this.elObjective.textContent = this._doneBanner;
      if (this.elStats) this.elStats.textContent = `Tổng thu nhập: ${fmtMoney(this.career.earnings)}`;
      return;
    }

    if (this.mode === 'taxi') {
      if (this.elTitle) this.elTitle.textContent = '🚕 TAXI DU LỊCH NHA TRANG';
      if (this.elObjective) this.elObjective.textContent = this.currentRoute?.name || '';
      if (this.elStats) {
        this.elStats.textContent = `Còn ${Math.round(distM)} m • Êm ái: ${Math.round(this.comfort)}% • ${fmtTime(this.elapsed)}`;
      }
    } else if (this.mode === 'b2') {
      const steps = [
        'Bài 1: Đề máy & khởi hành số 1 (30 m)',
        'Bài 2: Lên số ≥ 3, đạt 45 km/h & bật xi-nhan',
        `Bài 3: Phanh êm dừng đúng vạch đích (${Math.round(distM)} m)`,
        'Bài 4: Về số 1 khởi hành qua vạch kết thúc',
      ];
      if (this.elTitle) this.elTitle.textContent = '🎓 SÁT HẠCH BẰNG B2 (5MT)';
      if (this.elObjective) this.elObjective.textContent = steps[Math.min(3, this.stage)];
      if (this.elStats) this.elStats.textContent = `Điểm: ${this.score}/100 • ${fmtTime(this.elapsed)}`;
    } else if (this.mode === 'timeattack') {
      const cp = PASS_CHECKPOINTS[Math.min(this.cpIdx, PASS_CHECKPOINTS.length - 1)];
      const best = this.career.bestTimeSec ? ` • Kỷ lục: ${fmtTime(this.career.bestTimeSec)}` : '';
      if (this.elTitle) this.elTitle.textContent = '⏱️ TIME ATTACK ĐÈO KHÁNH LÊ';
      if (this.elObjective) this.elObjective.textContent = `Cổng ${this.cpIdx + 1}/${PASS_CHECKPOINTS.length}: ${cp.label}`;
      if (this.elStats) this.elStats.textContent = `${fmtTime(this.elapsed)} • Còn ${Math.round(distM)} m${best}`;
    }
  }

  update(dt, car, carPos, longG = 0, latG = 0) {
    if (!this.mode || !carPos) return null;

    if (this._doneTimer > 0) {
      this._doneTimer -= dt;
      if (this._doneTimer <= 0) this.stop();
      return { mode: this.mode, done: true };
    }

    this.elapsed += dt;
    const speedKmh = Math.abs(car.speedMS || 0) * 3.6;
    const distM = this.dest ? Math.hypot(carPos.x - this.dest.x, carPos.z - this.dest.z) : 0;

    // Nhấp nhô nhẹ cột ánh sáng đích
    if (this.beaconGroup.visible) {
      this.beaconPilMat.opacity = 0.11 + Math.sin(this.elapsed * 3.2) * 0.045;
      this.beaconRingMat.opacity = 0.62 + Math.sin(this.elapsed * 4.0) * 0.22;
    }

    // Theo dõi va chạm / chết máy / nghiến số
    const crashed = (car.crashSeq || 0) !== this._lastCrashSeq;
    if (crashed) this._lastCrashSeq = car.crashSeq || 0;
    const stalled = this._lastEngineOn && !car.engineOn && speedKmh < 8;
    this._lastEngineOn = !!car.engineOn;
    if (crashed) this._vaCham++;
    this._vmax = Math.max(this._vmax, speedKmh); this._quang += speedKmh / 3.6 * dt;

    if (this.mode === 'taxi') {
      const gTot = Math.hypot(longG, latG);
      if (gTot > 0.55 !== this._dangGat) { this._dangGat = gTot > 0.55; if (this._dangGat) this._gat++; }
      if (gTot > 0.85) this.comfort = Math.max(0, this.comfort - (gTot - 0.85) * 26 * dt);
      if (crashed) {
        this.comfort = Math.max(0, this.comfort - 14);
        this.hud?.showToast('⚠️ Va chạm! Khách giật mình (-14% êm ái)', 2000);
      }
      if (distM < 14 && speedKmh < 18) {
        const stars = this.comfort >= 85 ? 3 : (this.comfort >= 60 ? 2 : 1);
        const goc = this.currentRoute?.reward || 100000, han = this.currentRoute?.han || 0, som = han && this.elapsed < han;
        const boa = Math.round(goc * (stars === 3 ? 0.25 : stars === 2 ? 0 : -0.3) / 1000) * 1000, nhanh = som && stars > 1 ? Math.round(goc * 0.15 / 1000) * 1000 : 0;
        const earned = goc + boa + nhanh;
        this.career.earnings += earned;
        this.career.trips += 1;
        this._saveCareer();
        this.audio?.playMissionChime?.(true);
        this._doneBanner = `${'★'.repeat(stars)} +${fmtMoney(earned)} (Êm ${Math.round(this.comfort)}%)`;
        this._doneTimer = 4.2;
        this._hideVisuals();
        this._ketQua({ ten: this.currentRoute?.name || 'Hoàn thành cuốc', sao: stars, tong: earned, tiep: 'Khách tiếp theo (Enter)', loi: stars === 3 ? 'Khách: “Bác tài chạy êm ghê, cảm ơn nha!”' : stars === 2 ? 'Khách: “Cũng được, cảm ơn anh.”' : 'Khách: “Trời ơi, đi mà say xe luôn!”', dong: [
          ['Tiền cuốc', fmtMoney(goc)], [boa < 0 ? 'Bớt tiền vì xóc' : 'Tiền boa', `${boa > 0 ? '+' : ''}${fmtMoney(boa)}`, boa > 0 ? 'tot' : boa < 0 ? 'xau' : ''], ...(han ? [[`Đúng hẹn (trước ${fmtTime(han).slice(0, 5)})`, nhanh ? `+${fmtMoney(nhanh)}` : som ? 'Đúng giờ' : 'Trễ', som ? 'tot' : 'xau']] : []),
          ['Độ êm', `${Math.round(this.comfort)}%`], ['Phanh gấp, cua gắt', `${this._gat} lần`, this._gat > 6 ? 'xau' : ''], ['Va chạm', `${this._vaCham} lần`, this._vaCham ? 'xau' : 'tot'], ['Thời gian', fmtTime(this.elapsed)], ['Quãng đường', `${(this._quang / 1000).toFixed(2).replace('.', ',')} km`]] }, 'taxi', `🎉 Hoàn thành cuốc! ${this._doneBanner}`);
      }
    } else if (this.mode === 'b2') {
      if (crashed) { this.score = Math.max(0, this.score - 20); this.hud?.showToast('❌ Va chạm (-20 điểm)', 2000); }
      if (stalled && this.stage < 4) { this.score = Math.max(0, this.score - 10); this.hud?.showToast('❌ Chết máy (-10 điểm)', 2000); }
      if (car._msgSeq !== this._lastMsgSeq) {
        this._lastMsgSeq = car._msgSeq;
        if (car.message && car.message.includes('Chưa') && car.message.includes('sang số')) {
          this.score = Math.max(0, this.score - 5);
        }
      }
      const traveled = this._startPos ? Math.hypot(carPos.x - this._startPos.x, carPos.z - this._startPos.z) : 0;
      if (this.stage === 0 && car.engineOn && traveled >= 30) {
        this.stage = 1;
        this.audio?.playMissionChime?.(true);
        this.hud?.showToast('✅ Qua Bài 1! Tăng lên số 3, 45 km/h & bật xi-nhan', 2800);
      } else if (this.stage === 1) {
        if (car.gear >= 3) this._sawGear3 = true;
        if (speedKmh >= 45) this._sawSpeed45 = true;
        const sl = car.signalLamps?.();
        if (sl?.L || sl?.R) this._sawSignal = true;
        if (this._sawGear3 && this._sawSpeed45 && this._sawSignal) {
          this.stage = 2;
          this.audio?.playMissionChime?.(true);
          this.hud?.showToast('✅ Qua Bài 2! Dừng hẳn trong vạch vàng phía trước', 2800);
        }
      } else if (this.stage === 2 && distM < 10 && speedKmh < 1.2) {
        this.stage = 3;
        this._startPos = { x: carPos.x, z: carPos.z };
        this.audio?.playMissionChime?.(true);
        this.hud?.showToast('✅ Dừng chuẩn! Về số 1 khởi hành qua vạch đích (25 m)', 2800);
      } else if (this.stage === 3 && traveled >= 25 && car.gear >= 1) {
        const passed = this.score >= 80;
        const thuongB2 = passed ? (this.career.b2Passed ? 40000 : 150000) : 0;
        if (passed) {
          this.career.b2Passed = true;
          this.career.earnings += thuongB2;
          this._saveCareer();
        }
        this.audio?.playMissionChime?.(passed);
        this._doneBanner = passed
          ? `ĐẠT B2! ${this.score}/100 điểm (+${fmtMoney(thuongB2)})`
          : `CHƯA ĐẠT (${this.score}/100 điểm — cần ≥ 80)`;
        this._doneTimer = 4.5;
        this._hideVisuals();
        this._ketQua({ ten: 'Sát hạch bằng B2', sao: this.score >= 95 ? 3 : this.score >= 80 ? 2 : 0, tong: thuongB2, tiep: 'Thi lại (Enter)', loi: passed ? 'Giám khảo: “Đạt. Lái cẩn thận nhé.”' : 'Giám khảo: “Chưa đạt, về luyện thêm.” Cần từ 80 điểm.', dong: [['Điểm', `${this.score}/100`, passed ? 'tot' : 'xau'], ['Va chạm', `${this._vaCham} lần`, this._vaCham ? 'xau' : 'tot'], ['Thời gian', fmtTime(this.elapsed)]] }, 'b2', this._doneBanner);
      }
    } else if (this.mode === 'timeattack') {
      if (distM < 13.5) {
        this.audio?.playMissionChime?.(true);
        this.gates[this.cpIdx].visible = false;
        this.cpIdx++;
        if (this.cpIdx >= PASS_CHECKPOINTS.length) {
          const cu = this.career.bestTimeSec, isBest = !cu || this.elapsed < cu, tong = 200000 + (isBest && cu ? 100000 : 0);
          if (isBest) this.career.bestTimeSec = this.elapsed;
          this.career.earnings += tong;
          this._saveCareer();
          this._doneBanner = `${isBest ? '🏆 KỶ LỤC MỚI! ' : ''}${fmtTime(this.elapsed)} (+${fmtMoney(tong)})`;
          this._doneTimer = 4.8;
          this._hideVisuals();
          const tb = this._quang / Math.max(1, this.elapsed) * 3.6;
          this._ketQua({ ten: 'Đèo Khánh Lê', sao: tb >= 62 ? 3 : tb >= 48 ? 2 : 1, tong, tiep: 'Chạy lại (Enter)', loi: isBest ? (cu ? `Kỷ lục mới, nhanh hơn ${fmtTime(cu - this.elapsed)}` : 'Kỷ lục đầu tiên của bạn') : `Chậm hơn kỷ lục ${fmtTime(this.elapsed - cu)}`, dong: [['Thời gian', fmtTime(this.elapsed), isBest ? 'tot' : ''], ['Kỷ lục', fmtTime(this.career.bestTimeSec)], ['Tốc độ trung bình', `${Math.round(tb)} km/h`], ['Tốc độ cao nhất', `${Math.round(this._vmax)} km/h`], ['Va chạm', `${this._vaCham} lần`, this._vaCham ? 'xau' : 'tot']] }, 'timeattack', this._doneBanner);
        } else {
          const nxt = PASS_CHECKPOINTS[this.cpIdx];
          this.dest = { x: nxt.x, y: nxt.y, z: nxt.z };
          this.gates[this.cpIdx].userData.mat.opacity = 0.85;
          if (this.minimap?.setRoute) {
            this.minimap.setRoute(PASS_ROUTE, this.dest);
          }
          this.hud?.showToast(`CP ${this.cpIdx}/${PASS_CHECKPOINTS.length} • ${fmtTime(this.elapsed)}`, 1600);
        }
      }
    }

    this._renderHud(distM, false);
    return { mode: this.mode, distM, elapsed: this.elapsed, score: this.score, comfort: this.comfort };
  }
}
