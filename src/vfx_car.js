import * as THREE from 'three';

// Hiệu ứng vật lý xúc giác cho xe Toyota Vios (0 GC mỗi frame, ~3 lệnh vẽ tổng cộng!):
// - Khói lốp trắng ấm khi trượt/đề-pa/phanh tay drift & màn bụi nước trắng mát sau bánh sau khi đường ướt > 40 km/h.
// - Vệt cháy lốp đen (skidmarks) ring-buffer 260 đoạn nối liền dưới mặt đường.
// - 2 nón ánh sáng đèn pha volumetric mềm ban đêm / hoàng hôn / mưa giông.

const SMOKE_MAX = 220;
const SKID_MAX = 260;

function makeSmokeTex() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(245, 248, 252, 0.82)');
  g.addColorStop(0.45, 'rgba(226, 232, 240, 0.44)');
  g.addColorStop(1.0, 'rgba(226, 232, 240, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeBeamTex() {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 256;
  const ctx = cv.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, 'rgba(255, 238, 200, 0.24)');
  g.addColorStop(0.32, 'rgba(255, 230, 185, 0.09)');
  g.addColorStop(1.0, 'rgba(255, 226, 175, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 256);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class VehicleVFX {
  constructor(scene, car) {
    this.scene = scene;
    this.car = car;

    // 1) Pool hạt khói lốp + bụi nước đường ướt
    this._sPos = new Float32Array(SMOKE_MAX * 3);
    this._sCol = new Float32Array(SMOKE_MAX * 3);
    this._sVel = new Float32Array(SMOKE_MAX * 3);
    this._sLife = new Float32Array(SMOKE_MAX); // 0 = dead, 0..1 remaining
    this._sMaxLife = new Float32Array(SMOKE_MAX);
    this._sCursor = 0;

    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(this._sPos, 3));
    sGeo.setAttribute('color', new THREE.BufferAttribute(this._sCol, 3));
    this.smokeMat = new THREE.PointsMaterial({
      map: makeSmokeTex(),
      size: 1.85,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      vertexColors: true,
    });
    this.smokePoints = new THREE.Points(sGeo, this.smokeMat);
    this.smokePoints.frustumCulled = false;
    this.smokePoints.userData.ignoreGTAO = true;
    this.smokePoints.renderOrder = 15;
    scene.add(this.smokePoints);

    // 2) Ring-buffer vệt cháy lốp trên mặt nhựa
    this._skidPos = new Float32Array(SKID_MAX * 6 * 3);
    this._skidGeo = new THREE.BufferGeometry();
    this._skidGeo.setAttribute('position', new THREE.BufferAttribute(this._skidPos, 3));
    this._skidMat = new THREE.MeshBasicMaterial({
      color: 0x0a0d12,
      transparent: true,
      opacity: 0.50,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.skidMesh = new THREE.Mesh(this._skidGeo, this._skidMat);
    this.skidMesh.frustumCulled = false;
    this.skidMesh.userData.ignoreGTAO = true;
    this.skidMesh.renderOrder = 4;
    scene.add(this.skidMesh);
    this._skidCursor = 0;
    this._prevWheelPos = [null, null, null, null];

    // 3) 2 nón ánh sáng đèn pha volumetric mềm gắn trực tiếp vào đầu xe Vios (-Z forward!)
    const beamGeo = new THREE.ConeGeometry(1.45, 11.0, 14, 1, true);
    beamGeo.translate(0, -5.5, 0);
    beamGeo.rotateX(Math.PI * 0.5); // tip at origin, opens toward -Z!
    this.beamMat = new THREE.MeshBasicMaterial({
      map: makeBeamTex(),
      color: 0xffe7be,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
    });
    this.beamL = new THREE.Mesh(beamGeo, this.beamMat);
    this.beamR = new THREE.Mesh(beamGeo, this.beamMat);
    this.beamL.position.set(-0.66, 0.66, -2.06);
    this.beamR.position.set(0.66, 0.66, -2.06);
    this.beamL.rotation.x = 0.06;
    this.beamR.rotation.x = 0.06;
    this.beamL.userData.ignoreGTAO = true;
    this.beamR.userData.ignoreGTAO = true;
    this.beamL.visible = false;
    this.beamR.visible = false;
    car.carGroup.add(this.beamL, this.beamR);

    this._tmpW = new THREE.Vector3();
    this._tmpUp = new THREE.Vector3();
    this._tmpRight = new THREE.Vector3();
    this._emitAccum = 0;
  }

  emitPuff(x, y, z, vx, vy, vz, isSpray = false, life = 0.95) {
    const i = this._sCursor;
    this._sCursor = (this._sCursor + 1) % SMOKE_MAX;
    this._sPos[i * 3 + 0] = x + (Math.random() - 0.5) * 0.24;
    this._sPos[i * 3 + 1] = y + 0.14;
    this._sPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.24;
    this._sVel[i * 3 + 0] = vx + (Math.random() - 0.5) * 0.9;
    this._sVel[i * 3 + 1] = vy + 0.55 + Math.random() * 0.65;
    this._sVel[i * 3 + 2] = vz + (Math.random() - 0.5) * 0.9;
    // Khói lốp ấm nhẹ vs bụi nước đường ướt xanh trắng mát
    this._sCol[i * 3 + 0] = isSpray ? 0.78 : 0.92;
    this._sCol[i * 3 + 1] = isSpray ? 0.88 : 0.91;
    this._sCol[i * 3 + 2] = isSpray ? 0.98 : 0.89;
    this._sLife[i] = life;
    this._sMaxLife[i] = life;
  }

  stampSkid(ax, ay, az, bx, by, bz, rightX, rightZ) {
    const hw = 0.125;
    const base = this._skidCursor * 18;
    this._skidCursor = (this._skidCursor + 1) % SKID_MAX;
    const p = this._skidPos;
    // quad = 2 triangles
    const aLx = ax - rightX * hw, aLz = az - rightZ * hw;
    const aRx = ax + rightX * hw, aRz = az + rightZ * hw;
    const bLx = bx - rightX * hw, bLz = bz - rightZ * hw;
    const bRx = bx + rightX * hw, bRz = bz + rightZ * hw;
    p[base + 0] = aLx;  p[base + 1] = ay;  p[base + 2] = aLz;
    p[base + 3] = aRx;  p[base + 4] = ay;  p[base + 5] = aRz;
    p[base + 6] = bRx;  p[base + 7] = by;  p[base + 8] = bRz;
    p[base + 9] = aLx;  p[base + 10] = ay; p[base + 11] = aLz;
    p[base + 12] = bRx; p[base + 13] = by; p[base + 14] = bRz;
    p[base + 15] = bLx; p[base + 16] = by; p[base + 17] = bLz;
    this._skidGeo.attributes.position.needsUpdate = true;
  }

  update(dt, wetness = 0.4, isNight = false, rain = 0.0, paused = false) {
    const car = this.car;
    if (!car) return;

    // 1) Đèn pha volumetric (dịu nhẹ, chỉ hiện ban đêm hoặc mưa lớn tránh loá trắng ban ngày)
    const hi = car.highBeam || car.flashTimer > 0;
    const showBeam = !!car.headlightsOn && (isNight || rain > 0.45);
    this.beamL.visible = this.beamR.visible = showBeam;
    if (showBeam) {
      this.beamMat.opacity = isNight ? (hi ? 0.095 : 0.055) : 0.028;
      const sc = hi ? 1.38 : 1.0;
      this.beamL.scale.set(1.0 + (hi ? 0.10 : 0), 1.0, sc);
      this.beamR.scale.set(1.0 + (hi ? 0.10 : 0), 1.0, sc);
    }

    if (paused) return;

    // 2) Emit khói lốp & bụi nước theo độ trượt thực tế từng bánh
    const wheels = car.wheels || [];
    const speed = Math.abs(car.speedMS || 0);
    const R = car.C?.wheelRadius || 0.30;
    this._tmpUp.set(0, 1, 0).applyQuaternion(car.carGroup.quaternion);
    this._tmpRight.set(1, 0, 0).applyQuaternion(car.carGroup.quaternion);
    this._emitAccum += dt;
    const canEmit = this._emitAccum >= 0.025;
    if (canEmit) this._emitAccum = 0;

    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i];
      if (!w?.grounded || !w.steerNode) {
        this._prevWheelPos[i] = null;
        continue;
      }
      w.steerNode.getWorldPosition(this._tmpW);
      const cx = this._tmpW.x - this._tmpUp.x * R;
      const cy = this._tmpW.y - this._tmpUp.y * R + 0.032;
      const cz = this._tmpW.z - this._tmpUp.z * R;
      const slip = w.slip || 0;
      const isSmoking = slip > 0.52 || (car.parkingBrake && speed > 4.2 && !w.front) || (this.forceSmoke && !w.front);
      const isSpraying = wetness > 0.52 && speed > 10.5 && !w.front;

      if (canEmit && isSmoking) {
        this.emitPuff(cx, cy, cz, 0, 0.2, 0, false, 1.05);
        this.emitPuff(cx, cy + 0.08, cz, 0, 0.35, 0, false, 0.85);
      } else if (canEmit && isSpraying) {
        this.emitPuff(cx, cy + 0.05, cz, 0, 0.12, 0, true, 0.45);
      }

      if (isSmoking) {
        const prev = this._prevWheelPos[i];
        if (prev) {
          const dist = Math.hypot(cx - prev[0], cz - prev[2]);
          if (dist > 0.28 && dist < 4.5) {
            this.stampSkid(prev[0], prev[1], prev[2], cx, cy, cz, this._tmpRight.x, this._tmpRight.z);
            this._prevWheelPos[i] = [cx, cy, cz];
          }
        } else {
          this._prevWheelPos[i] = [cx, cy, cz];
        }
      } else {
        this._prevWheelPos[i] = null;
      }
    }

    // 3) Integrate pool hạt khói/nước
    let dirty = false;
    for (let i = 0; i < SMOKE_MAX; i++) {
      if (this._sLife[i] <= 0) continue;
      this._sLife[i] -= dt;
      if (this._sLife[i] <= 0) {
        this._sPos[i * 3 + 1] = -9999; // ẩn hạt hết hạn
        dirty = true;
        continue;
      }
      this._sPos[i * 3 + 0] += this._sVel[i * 3 + 0] * dt;
      this._sPos[i * 3 + 1] += this._sVel[i * 3 + 1] * dt;
      this._sPos[i * 3 + 2] += this._sVel[i * 3 + 2] * dt;
      this._sVel[i * 3 + 0] *= 0.94;
      this._sVel[i * 3 + 1] *= 0.97;
      this._sVel[i * 3 + 2] *= 0.94;
      dirty = true;
    }
    if (dirty) {
      this.smokePoints.geometry.attributes.position.needsUpdate = true;
      this.smokePoints.geometry.attributes.color.needsUpdate = true;
    }
  }
}
