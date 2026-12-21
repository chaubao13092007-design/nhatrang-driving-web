import * as THREE from 'three';

// Hệ thống thời tiết nhiệt đới Nha Trang & không khí biển AAA:
// - 4 trạng thái: Nắng biển / Mây gió biển / Mưa rào / Mưa giông biển (có sấm chớp!).
// - 2.200 vệt mưa 3D GPU InstancedMesh nghiêng theo tốc độ xe (1 lệnh vẽ duy nhất!).
// - 360 hạt bụi nắng / sương biển lơ lửng ven đường Trần Phú lúc bình minh & hoàng hôn.
// - 14 cánh chim hải âu lượn trên vịnh Nha Trang cạnh Tháp Trầm Hương.
// - Lớp nước mưa chạy trên kính chắn gió trong góc nhìn Khoang lái (<canvas id="rain-glass">).

export const WEATHER_PRESETS = {
  clear:  { label: 'Nắng biển', wetness: 0.35, rain: 0.00, fogMult: 1.00, cloudBoost: 0.00, darken: 0.00, lightning: false },
  cloudy: { label: 'Mây gió biển', wetness: 0.55, rain: 0.00, fogMult: 1.28, cloudBoost: 0.22, darken: 0.28, lightning: false },
  rain:   { label: 'Mưa rào Nha Trang', wetness: 0.96, rain: 0.72, fogMult: 1.65, cloudBoost: 0.36, darken: 0.52, lightning: false },
  storm:  { label: 'Mưa giông biển', wetness: 1.00, rain: 1.00, fogMult: 2.05, cloudBoost: 0.44, darken: 0.72, lightning: true },
};

const RAIN_COUNT = 2200;
const RAIN_SPAN_XZ = 56;
const RAIN_SPAN_Y = 28;
const SPLASH_COUNT = 120;
const DUST_COUNT = 90;
const GULL_COUNT = 14;

function makeRainStreakTex() {
  const cv = document.createElement('canvas');
  cv.width = 16; cv.height = 64;
  const ctx = cv.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  g.addColorStop(0.35, 'rgba(230, 242, 255, 0.65)');
  g.addColorStop(0.65, 'rgba(230, 242, 255, 0.90)');
  g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(5, 0, 6, 64);
  const t = new THREE.CanvasTexture(cv);
  return t;
}

function makeSplashRingTex() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const ctx = cv.getContext('2d');
  ctx.strokeStyle = 'rgba(218, 236, 252, 0.72)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(32, 32, 22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(218, 236, 252, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(32, 32, 12, 0, Math.PI * 2);
  ctx.stroke();
  return new THREE.CanvasTexture(cv);
}

export class WeatherSystem {
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.onThunder = opts.onThunder || null;
    this.mode = 'clear';
    this.wetness = WEATHER_PRESETS.clear.wetness;
    this.rainIntensity = 0.0;
    this.fogMult = 1.0;
    this.cloudBoost = 0.0;
    this.darken = 0.0;
    this.lightningFlash = 0.0;
    this._stormTimer = 6.0;
    this._time = 0;

    // 1) Mưa 3D GPU Instanced (rõ nét tự nhiên trong đêm bão nhưng không chói sọc cyan!)
    const rGeo = new THREE.PlaneGeometry(0.022, 1.40);
    this.rainMat = new THREE.MeshBasicMaterial({
      map: makeRainStreakTex(),
      color: 0xdce8f4,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
    });
    this.rainMesh = new THREE.InstancedMesh(rGeo, this.rainMat, RAIN_COUNT);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.rainMesh.userData.ignoreGTAO = true;
    this.rainMesh.renderOrder = 20;
    scene.add(this.rainMesh);

    this._rainOffsets = new Float32Array(RAIN_COUNT * 4); // ox, oy, oz, speedScale
    for (let i = 0; i < RAIN_COUNT; i++) {
      this._rainOffsets[i * 4 + 0] = (Math.random() - 0.5) * RAIN_SPAN_XZ;
      this._rainOffsets[i * 4 + 1] = Math.random() * RAIN_SPAN_Y;
      this._rainOffsets[i * 4 + 2] = (Math.random() - 0.5) * RAIN_SPAN_XZ;
      this._rainOffsets[i * 4 + 3] = 0.85 + Math.random() * 0.45;
    }

    // 1b) 120 vòng nước mưa bắn trên mặt đường quanh xe
    const spGeo = new THREE.PlaneGeometry(0.28, 0.28);
    spGeo.rotateX(-Math.PI * 0.5);
    this.splashMat = new THREE.MeshBasicMaterial({
      map: makeSplashRingTex(),
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.splashMesh = new THREE.InstancedMesh(spGeo, this.splashMat, SPLASH_COUNT);
    this.splashMesh.frustumCulled = false;
    this.splashMesh.visible = false;
    this.splashMesh.userData.ignoreGTAO = true;
    this.splashMesh.renderOrder = 6;
    scene.add(this.splashMesh);
    this._splashes = Array.from({ length: SPLASH_COUNT }, () => ({
      ox: (Math.random() - 0.5) * 34,
      oz: (Math.random() - 0.5) * 34,
      ph: Math.random(),
      spd: 1.4 + Math.random() * 1.4,
    }));

    // 2) Hạt bụi nắng / hơi biển mịn ven bờ (bình minh & hoàng hôn)
    const dPos = new Float32Array(DUST_COUNT * 3);
    for (let i = 0; i < DUST_COUNT; i++) {
      dPos[i * 3 + 0] = (Math.random() - 0.5) * 44;
      dPos[i * 3 + 1] = 0.6 + Math.random() * 14;
      dPos[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    const dCv = document.createElement('canvas');
    dCv.width = dCv.height = 32;
    const dCtx = dCv.getContext('2d');
    const dg = dCtx.createRadialGradient(16, 16, 1, 16, 16, 15);
    dg.addColorStop(0, 'rgba(255, 240, 210, 0.9)');
    dg.addColorStop(1, 'rgba(255, 240, 210, 0.0)');
    dCtx.fillStyle = dg;
    dCtx.fillRect(0, 0, 32, 32);
    this.dustMat = new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(dCv),
      color: 0xffe8c2,
      size: 0.11,
      transparent: true,
      opacity: 0.11,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dustPoints = new THREE.Points(dGeo, this.dustMat);
    this.dustPoints.frustumCulled = false;
    this.dustPoints.userData.ignoreGTAO = true;
    scene.add(this.dustPoints);
    this._dustBase = dPos;

    // 3) 14 chim hải âu lượn trên vịnh biển Nha Trang (cánh lớn hơn & đầu cánh xám để dễ nhận ra!)
    const gPos = new Float32Array([
      0, 0, -0.33,  -1.17, 0.21, 0.18,   0, 0, 0.30,
      0, 0, -0.33,   0, 0, 0.30,         1.17, 0.21, 0.18,
    ]);
    const gCol = new Float32Array([
      0.98, 0.99, 1.0,  0.34, 0.40, 0.48,  0.96, 0.98, 1.0,
      0.98, 0.99, 1.0,  0.96, 0.98, 1.0,   0.34, 0.40, 0.48,
    ]);
    const gGeo = new THREE.BufferGeometry();
    gGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
    gGeo.setAttribute('color', new THREE.BufferAttribute(gCol, 3));
    gGeo.computeVertexNormals();
    this.gullMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.gullMesh = new THREE.InstancedMesh(gGeo, this.gullMat, GULL_COUNT);
    this.gullMesh.frustumCulled = false;
    this.gullMesh.userData.ignoreGTAO = true;
    scene.add(this.gullMesh);
    this._gulls = Array.from({ length: GULL_COUNT }, (_, i) => ({
      cx: 28 + (i % 4) * 26,
      cz: -120 + Math.floor(i / 4) * 85,
      r: 22 + (i % 5) * 9,
      y: 19 + (i % 6) * 3.1,
      spd: (0.20 + (i % 3) * 0.06) * (i % 2 ? 1 : -1),
      ph: i * 1.15,
    }));

    // 4) Canvas giọt nước trượt trên kính chắn gió (chỉ bật ở góc nhìn Khoang lái khi đang mưa!)
    this.glassCanvas = typeof document !== 'undefined' ? document.getElementById('rain-glass') : null;
    this.gctx = this.glassCanvas ? this.glassCanvas.getContext('2d') : null;
    this._drops = Array.from({ length: 75 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1.5 + Math.random() * 2.8,
      v: 0.06 + Math.random() * 0.14,
      len: 10 + Math.random() * 26,
    }));

    this._dummy = new THREE.Object3D();
    this._qRot = new THREE.Quaternion();
    this._vFwd = new THREE.Vector3();
  }

  setMode(mode, instant = false) {
    if (!WEATHER_PRESETS[mode]) mode = 'clear';
    this.mode = mode;
    if (instant) {
      const p = WEATHER_PRESETS[mode];
      this.wetness = p.wetness;
      this.rainIntensity = p.rain;
      this.fogMult = p.fogMult;
      this.cloudBoost = p.cloudBoost;
      this.darken = p.darken;
      this.lightningFlash = 0;
    }
    return WEATHER_PRESETS[mode];
  }

  update(dt, camPos, carVel, camera, timeMode, isCockpit, paused = false, groundY = 0.0) {
    if (!paused) this._time += dt;
    const p = WEATHER_PRESETS[this.mode] || WEATHER_PRESETS.clear;
    const k = Math.min(1, dt * 1.6);
    this.wetness += (p.wetness - this.wetness) * k;
    this.rainIntensity += (p.rain - this.rainIntensity) * k;
    this.fogMult += (p.fogMult - this.fogMult) * k;
    this.cloudBoost += (p.cloudBoost - this.cloudBoost) * k;
    this.darken += (p.darken - this.darken) * k;

    // 1) Mưa 3D
    const activeRain = this.rainIntensity > 0.02;
    this.rainMesh.visible = activeRain;
    if (activeRain) {
      const isNight = timeMode === 'night';
      this.rainMat.color.setHex(isNight ? 0xbcd6ec : 0xe4effa);
      this.rainMat.opacity = Math.min(0.38, this.rainIntensity * (isNight ? 0.36 : 0.26));
      const drawN = Math.max(1, Math.floor(RAIN_COUNT * this.rainIntensity));
      this.rainMesh.count = drawN;
      const vx = carVel ? carVel.x : 0;
      const vz = carVel ? carVel.z : 0;
      const tiltX = Math.max(-0.55, Math.min(0.55, vz * 0.015));
      const tiltZ = Math.max(-0.55, Math.min(0.55, -vx * 0.015));
      const windDrift = this._time * 2.2;
      const fallT = this._time * 24.0;
      const yaw = camera ? Math.atan2(camera.position.x - camPos.x, camera.position.z - camPos.z) : 0;
      this._dummy.scale.set(1, 0.85 + Math.min(0.95, Math.hypot(vx, vz) * 0.025), 1);
      for (let i = 0; i < drawN; i++) {
        const ox = this._rainOffsets[i * 4 + 0];
        const oy = this._rainOffsets[i * 4 + 1];
        const oz = this._rainOffsets[i * 4 + 2];
        const sp = this._rainOffsets[i * 4 + 3];
        const px = camPos.x + ((((ox + windDrift - camPos.x) % RAIN_SPAN_XZ) + RAIN_SPAN_XZ * 1.5) % RAIN_SPAN_XZ) - RAIN_SPAN_XZ * 0.5;
        const pz = camPos.z + ((((oz - camPos.z) % RAIN_SPAN_XZ) + RAIN_SPAN_XZ * 1.5) % RAIN_SPAN_XZ) - RAIN_SPAN_XZ * 0.5;
        const py = camPos.y - 6.0 + (((oy - fallT * sp) % RAIN_SPAN_Y) + RAIN_SPAN_Y) % RAIN_SPAN_Y;
        this._dummy.position.set(px, py, pz);
        this._dummy.rotation.set(tiltX, yaw + (i & 3) * 0.785, tiltZ + 0.08);
        this._dummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, this._dummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }

    // 1b) Vòng nước mưa bắn trên mặt đường
    const showSplash = this.rainIntensity > 0.15;
    this.splashMesh.visible = showSplash;
    if (showSplash) {
      this.splashMat.opacity = Math.min(0.32, (this.rainIntensity - 0.12) * 0.34);
      const spN = Math.max(1, Math.floor(SPLASH_COUNT * this.rainIntensity));
      this.splashMesh.count = spN;
      for (let i = 0; i < spN; i++) {
        const sp = this._splashes[i];
        if (!paused) sp.ph = (sp.ph + dt * sp.spd) % 1.0;
        const sc = 0.25 + sp.ph * 1.45;
        this._dummy.position.set(camPos.x + sp.ox, groundY + 0.025, camPos.z + sp.oz);
        this._dummy.rotation.set(0, 0, 0);
        this._dummy.scale.set(sc, 1, sc);
        this._dummy.updateMatrix();
        this.splashMesh.setMatrixAt(i, this._dummy.matrix);
      }
      this.splashMesh.instanceMatrix.needsUpdate = true;
    }

    // 2) Bụi nắng / sương biển lơ lửng (mảnh nhẹ tự nhiên, hết lỗi đốm tuyết trắng!)
    const wantDust = (timeMode === 'dawn' || timeMode === 'sunset') && this.rainIntensity < 0.2;
    this.dustPoints.visible = wantDust;
    if (wantDust) {
      this.dustMat.color.setHex(timeMode === 'sunset' ? 0xffcb8e : 0xffeacc);
      this.dustMat.opacity = 0.11 * (1.0 - this.rainIntensity);
      this.dustPoints.position.set(
        camPos.x + Math.sin(this._time * 0.25) * 1.8,
        camPos.y - 2.5 + Math.cos(this._time * 0.18) * 0.8,
        camPos.z + Math.cos(this._time * 0.22) * 1.8
      );
    }

    // 3) Hải âu lượn trên vịnh biển Nha Trang
    const showGulls = this.rainIntensity < 0.55 && timeMode !== 'night';
    this.gullMesh.visible = showGulls;
    if (showGulls) {
      for (let i = 0; i < GULL_COUNT; i++) {
        const g = this._gulls[i];
        const a = this._time * g.spd + g.ph;
        const x = g.cx + Math.cos(a) * g.r;
        const z = g.cz + Math.sin(a) * g.r;
        const y = g.y + Math.sin(a * 2.0 + g.ph) * 1.4;
        const flap = 0.72 + Math.sin(this._time * 5.2 + g.ph) * 0.52;
        this._dummy.position.set(x, y, z);
        this._dummy.rotation.set(0, -a + (g.spd > 0 ? Math.PI * 0.5 : -Math.PI * 0.5), Math.sin(a) * 0.18);
        this._dummy.scale.set(1.25, flap, 1.15);
        this._dummy.updateMatrix();
        this.gullMesh.setMatrixAt(i, this._dummy.matrix);
      }
      this.gullMesh.instanceMatrix.needsUpdate = true;
    }

    // 4) Sấm chớp khi mưa giông biển
    if (p.lightning && !paused) {
      this._stormTimer -= dt;
      if (this._stormTimer <= 0) {
        this._stormTimer = 7.5 + Math.random() * 8.5;
        this.lightningFlash = 1.0;
        if (this.onThunder) this.onThunder(0.55 + Math.random() * 1.45, 0.75 + Math.random() * 0.25);
      }
    }
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 4.2);

    // 5) Giọt nước trên kính chắn gió (góc nhìn Khoang lái)
    if (this.glassCanvas && this.gctx) {
      const showGlass = isCockpit && activeRain;
      this.glassCanvas.style.display = showGlass ? 'block' : 'none';
      if (showGlass) {
        const w = this.glassCanvas.width = window.innerWidth;
        const h = this.glassCanvas.height = window.innerHeight;
        const ctx = this.gctx;
        ctx.clearRect(0, 0, w, h);
        const spdFactor = carVel ? 1.0 + Math.min(2.6, Math.hypot(carVel.x, carVel.z) * 0.06) : 1.0;
        const count = Math.floor(this._drops.length * this.rainIntensity);
        ctx.strokeStyle = 'rgba(220, 242, 255, 0.28)';
        ctx.fillStyle = 'rgba(225, 245, 255, 0.34)';
        for (let i = 0; i < count; i++) {
          const d = this._drops[i];
          if (!paused) {
            d.y = (d.y + d.v * dt * spdFactor) % 1.0;
            d.x = (d.x + (d.x - 0.5) * 0.08 * dt * spdFactor + 1.0) % 1.0;
          }
          const px = d.x * w, py = d.y * h;
          ctx.lineWidth = Math.max(1, d.r * 0.55);
          ctx.beginPath();
          ctx.moveTo(px, py - d.len * spdFactor * 0.5);
          ctx.lineTo(px, py);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(px, py, d.r * 0.72, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
}
