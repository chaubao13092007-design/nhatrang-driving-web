import * as THREE from 'three';

// Hiệu ứng vật lý xúc giác cho xe Toyota Vios (0 GC mỗi frame, ~3 lệnh vẽ tổng cộng!):
// - Khói lốp trắng ấm khi trượt/đề-pa/phanh tay drift & màn bụi nước trắng mát sau bánh sau khi đường ướt > 40 km/h.
// - Vệt cháy lốp đen (skidmarks) ring-buffer 260 đoạn nối liền dưới mặt đường.
// - 2 nón ánh sáng đèn pha volumetric mềm ban đêm / hoàng hôn / mưa giông.

const SMOKE_MAX = 220;
const SKID_MAX = 260;

function makeSmokeTex() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const ctx = cv.getContext('2d');
  // Mây khói nhiều thùy nhiễu hữu cơ (thay vì 1 chấm tròn mịn đơn điệu)
  const puffs = [
    [64, 64, 42, 0.45],
    [48, 56, 30, 0.36],
    [80, 60, 28, 0.34],
    [60, 78, 32, 0.34],
    [74, 48, 24, 0.28],
    [52, 74, 24, 0.28],
    [66, 60, 22, 0.32],
  ];
  for (const [x, y, r, a] of puffs) {
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0.0, `rgba(246, 249, 252, ${a})`);
    g.addColorStop(0.55, `rgba(226, 232, 240, ${a * 0.45})`);
    g.addColorStop(1.0, 'rgba(226, 232, 240, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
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

    // 1) Pool hạt khói lốp + bụi nước đường ướt + bụi cát (Custom Shader Billboard nở to, xoay nhẹ & tan mềm!)
    this._sPos = new Float32Array(SMOKE_MAX * 3);
    this._sCol = new Float32Array(SMOKE_MAX * 3);
    this._sVel = new Float32Array(SMOKE_MAX * 3);
    this._sSize = new Float32Array(SMOKE_MAX);
    this._sAlpha = new Float32Array(SMOKE_MAX);
    this._sRot = new Float32Array(SMOKE_MAX);
    this._sKind = new Uint8Array(SMOKE_MAX); // 0=smoke, 1=spray, 2=sand
    this._sLife = new Float32Array(SMOKE_MAX); // 0 = dead, 0..1 remaining
    this._sMaxLife = new Float32Array(SMOKE_MAX);
    this._sCursor = 0;
    for (let i = 0; i < SMOKE_MAX; i++) this._sPos[i * 3 + 1] = -9999;

    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(this._sPos, 3));
    sGeo.setAttribute('color', new THREE.BufferAttribute(this._sCol, 3));
    sGeo.setAttribute('aSize', new THREE.BufferAttribute(this._sSize, 1));
    sGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this._sAlpha, 1));
    sGeo.setAttribute('aRot', new THREE.BufferAttribute(this._sRot, 1));
    this.smokeMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: makeSmokeTex() },
        uScale: { value: typeof window !== 'undefined' ? window.innerHeight * 0.65 : 460 },
      },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aAlpha;
        attribute float aRot;
        varying vec3 vCol;
        varying float vAlpha;
        varying float vRot;
        uniform float uScale;
        void main() {
          vCol = color;
          vAlpha = aAlpha;
          vRot = aRot;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * (uScale / max(0.5, -mv.z)), 0.0, 220.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec3 vCol;
        varying float vAlpha;
        varying float vRot;
        void main() {
          if (vAlpha <= 0.004) discard;
          vec2 uv = gl_PointCoord - 0.5;
          float c = cos(vRot), s = sin(vRot);
          uv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c) + 0.5;
          vec4 tex = texture2D(uMap, uv);
          float a = tex.a * vAlpha;
          if (a <= 0.004) discard;
          gl_FragColor = vec4(vCol * tex.rgb, a);
        }
      `,
      transparent: true,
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
      opacity: 0.38,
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
    this._tmpFwd = new THREE.Vector3();
    this._emitAccum = 0;
  }

  // đổi xe: khói/vệt lốp và chùm đèn đi theo xe mới
  setCar(car) {
    this.car = car;
    const [x, y, z] = car.headPos;
    this.beamL.position.set(-x - 0.04, y + 0.44, z + 0.02);
    this.beamR.position.set(x + 0.04, y + 0.44, z + 0.02);
    car.carGroup.add(this.beamL, this.beamR);
    this._prevWheelPos.fill(null);
  }

  clear() {
    for (let i = 0; i < SMOKE_MAX; i++) {
      this._sLife[i] = 0;
      this._sAlpha[i] = 0;
      this._sPos[i * 3 + 1] = -9999;
    }
    const attrs = this.smokePoints.geometry.attributes;
    attrs.position.needsUpdate = true;
    attrs.aAlpha.needsUpdate = true;
  }

  emitPuff(x, y, z, vx, vy, vz, isSpray = false, life = 0.95, isSand = false, soil = false) {
    const i = this._sCursor;
    this._sCursor = (this._sCursor + 1) % SMOKE_MAX;
    this._sPos[i * 3 + 0] = x + (Math.random() - 0.5) * 0.24;
    this._sPos[i * 3 + 1] = y + 0.14;
    this._sPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.24;
    this._sVel[i * 3 + 0] = vx + (Math.random() - 0.5) * 0.9;
    this._sVel[i * 3 + 1] = vy + 0.55 + Math.random() * 0.65;
    this._sVel[i * 3 + 2] = vz + (Math.random() - 0.5) * 0.9;
    if (isSand) {
      this._sCol[i * 3 + 0] = soil ? 0.46 : 0.84;
      this._sCol[i * 3 + 1] = soil ? 0.36 : 0.74;
      this._sCol[i * 3 + 2] = soil ? 0.26 : 0.56;
      this._sKind[i] = 2;
    } else if (isSpray) {
      this._sCol[i * 3 + 0] = 0.78;
      this._sCol[i * 3 + 1] = 0.88;
      this._sCol[i * 3 + 2] = 0.98;
      this._sKind[i] = 1;
    } else {
      this._sCol[i * 3 + 0] = 0.93;
      this._sCol[i * 3 + 1] = 0.92;
      this._sCol[i * 3 + 2] = 0.90;
      this._sKind[i] = 0;
    }
    this._sRot[i] = Math.random() * Math.PI * 2;
    this._sSize[i] = isSpray ? 0.45 : 0.55;
    this._sAlpha[i] = 0.08;
    this._sLife[i] = life;
    this._sMaxLife[i] = life;
  }

  stampSkid(ax, ay, az, bx, by, bz, rightX, rightZ) {
    const hw = 0.105;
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

  update(dt, wetness = 0.4, isNight = false, rain = 0.0, paused = false, surface = 'asphalt') {
    const car = this.car;
    if (!car) return;

    // 1) Đèn pha volumetric (dịu nhẹ, chỉ hiện ban đêm hoặc mưa lớn tránh loá trắng ban ngày)
    const hi = car.highBeam || car.flashTimer > 0;
    const showBeam = !this.realBeam && !!car.headlightsOn && (isNight || rain > 0.45);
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
    this._tmpFwd.set(0, 0, -1).applyQuaternion(car.carGroup.quaternion);
    const wakeX = -this._tmpFwd.x * speed * 0.44;
    const wakeZ = -this._tmpFwd.z * speed * 0.44;
    const wakeY = 0.42 + Math.min(1.4, speed * 0.04);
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
      // lốp chỉ bốc khói khi mặt lốp thật sự miết nhanh trên đường (xe đang đứng thì tỉ lệ trượt nhảy lung tung, không tính)
      const rub = Math.hypot((w.omega || 0) * R - (w.vx || 0), w.vy || 0);
      const isSmoking = (slip > 0.52 && rub > 2.2) || (car.parkingBrake && speed > 4.2 && !w.front) || (this.forceSmoke && !w.front);
      const isSpraying = surface !== 'sand' && wetness > 0.52 && speed > 10.5 && !w.front;
      const isSandKick = (surface === 'sand' || (car.surfaceName === 'dirt' && wetness < 0.45)) && speed > 3.5;
      const soil = surface !== 'sand'; // lề đất trên đèo: bụi nâu, mỏng hơn cát

      if (canEmit && isSandKick) {
        this.emitPuff(cx - this._tmpFwd.x * 0.32, cy + 0.08, cz - this._tmpFwd.z * 0.32, wakeX * 0.75, wakeY * 0.8, wakeZ * 0.75, false, soil ? 0.6 : 0.78, true, soil);
      } else if (canEmit && isSmoking) {
        this.emitPuff(cx, cy, cz, wakeX * 0.25, 0.25, wakeZ * 0.25, false, 1.05, false);
        this.emitPuff(cx, cy + 0.08, cz, wakeX * 0.35, 0.40, wakeZ * 0.35, false, 0.85, false);
      } else if (canEmit && isSpraying) {
        // Bụi nước cuốn về phía sau đuôi xe theo dòng khí động học (hết lỗi cục bông dính cạnh bánh!)
        this.emitPuff(cx - this._tmpFwd.x * 0.42, cy + 0.10, cz - this._tmpFwd.z * 0.42, wakeX, wakeY, wakeZ, true, 0.48, false);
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

    // 3) Integrate pool hạt khói/nước/cát (nở to, xoay nhẹ & mờ dần mềm mại)
    if (this.smokeMat.uniforms?.uScale && typeof window !== 'undefined') {
      this.smokeMat.uniforms.uScale.value = window.innerHeight * 0.65;
    }
    let dirty = false;
    for (let i = 0; i < SMOKE_MAX; i++) {
      if (this._sLife[i] <= 0) continue;
      this._sLife[i] -= dt;
      if (this._sLife[i] <= 0) {
        this._sPos[i * 3 + 1] = -9999; // ẩn hạt hết hạn
        this._sAlpha[i] = 0;
        dirty = true;
        continue;
      }
      const maxL = Math.max(0.01, this._sMaxLife[i]);
      const age = Math.min(1, Math.max(0, 1 - this._sLife[i] / maxL));
      const isSpray = this._sKind[i] === 1;
      const fadeIn = age < 0.12 ? (age / 0.12) : 1.0;
      const fadeOut = Math.pow(1 - age, 1.4);
      this._sSize[i] = isSpray ? (0.45 + age * 1.35) : (0.55 + age * 2.65);
      this._sAlpha[i] = (isSpray ? 0.36 : (this._sKind[i] === 2 ? 0.48 : 0.56)) * fadeIn * fadeOut;
      this._sRot[i] += dt * (i % 2 === 0 ? 0.65 : -0.65);
      this._sPos[i * 3 + 0] += this._sVel[i * 3 + 0] * dt;
      this._sPos[i * 3 + 1] += this._sVel[i * 3 + 1] * dt;
      this._sPos[i * 3 + 2] += this._sVel[i * 3 + 2] * dt;
      this._sVel[i * 3 + 0] *= 0.94;
      this._sVel[i * 3 + 1] *= 0.97;
      this._sVel[i * 3 + 2] *= 0.94;
      dirty = true;
    }
    if (dirty) {
      const attrs = this.smokePoints.geometry.attributes;
      attrs.position.needsUpdate = true;
      attrs.color.needsUpdate = true;
      attrs.aSize.needsUpdate = true;
      attrs.aAlpha.needsUpdate = true;
      attrs.aRot.needsUpdate = true;
    }
  }
}
