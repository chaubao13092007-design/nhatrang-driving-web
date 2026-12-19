import * as THREE from 'three';

// [SỬA chân thật] Đầu người lái trong khoang lái (trước đây camera gắn cứng vào thân xe).
// Người thật ngồi trên ghế đệm, cổ như một lò xo có giảm chấn:
//  - phanh gấp đầu nhích về trước, tăng tốc ngả về sau, vào cua dạt ra phía ngoài cua (~4 cm ở 1 g, trễ ~0,1–0,2 s);
//  - qua gờ, đệm ghế và cột sống làm đầu nhún nhẹ theo gia tốc đứng (dưới ~1 cm);
//  - mắt và cổ tự giữ thăng bằng: bù ~40 % độ nghiêng thân xe cho đường chân trời, chỉ bù rất ít độ chúi;
//  - đi nhanh thì góc nhìn nới rộng nhẹ (+4° trên ~110 km/h) để có cảm giác lao đi.
// Mọi chuyển động đều tính theo bước vật lý cố định (120 Hz) nên mượt, có giới hạn, và đứng yên khi game tạm dừng.
// Biên độ, độ trễ là ƯỚC TÍNH hợp lý (chưa có số đo đầu người lái Vios), không phải số liệu xe thật.
const G = 9.81;
const DEG = Math.PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class CockpitHead {
  constructor(opts = {}) {
    this.P = Object.assign({
      gainLong: 0.040, // m mỗi g: phanh 1 g -> đầu nhích về trước 4 cm
      gainLat: 0.035, // m mỗi g: cua 1 g -> đầu dạt ra ngoài 3,5 cm (vai và dây an toàn giữ bớt)
      gainVert: 0.015, // m mỗi g theo phương đứng (đệm ghế ~4 Hz), giới hạn bởi maxVert
      accClampG: 1.5, // gia tốc ngang/dọc đưa vào lò xo tối đa 1,5 g: va tường (140–230 g trong 1 bước) không làm camera văng
      accVertClampG: 1.2,
      accTau: 0.03, // lọc nhiễu gia tốc ngang/dọc (s)
      accVertTau: 0.015,
      omega: 2 * Math.PI * 2.2, // tần số riêng của "cổ" (~2,2 Hz) -> trễ ~0,15 s
      zeta: 0.9, // gần tới hạn: không lắc lư lâu
      omegaV: 2 * Math.PI * 4, // người trên đệm ghế dao động đứng ~4 Hz
      zetaV: 0.55,
      impulseK: 0.1, // phần va đập vượt ngưỡng kẹp -> cú giật ngắn của đầu (m/s đầu cho mỗi m/s xe)
      impulseMax: 1.5, // m/s (đầu vẫn bị kẹp trong maxHoriz)
      maxHoriz: 0.06, // dịch đầu tối đa 6 cm
      maxVert: 0.010, // nhún đứng tối đa 1 cm
      rollComp: 0.4, // bù 40 % độ nghiêng ngang thân xe
      maxRollComp: 4 * DEG,
      rollTau: 0.12, // phản xạ giữ thăng bằng của cổ có trễ
      pitchComp: 0.15, // chỉ bù 15 % phần chúi/ngóc NHANH (phanh, ga), dốc dài thì nhìn theo xe
      pitchBaseTau: 1.5,
      maxPitchComp: 1.0 * DEG,
      nodPerM: 15 * DEG, // đầu gật nhẹ theo độ dịch trước/sau (4 cm -> 0,6°)
      fovAddMax: 4, // độ
      fovFromKmh: 45,
      fovToKmh: 110,
      fovTau: 0.6,
      shakeMax: 0.007, // [MỚI chân thật va chạm] m, rung khung xe tối đa khi va
      shakeTau: 0.05, // s
    }, opts);
    this.off = new THREE.Vector3(); // độ dịch mắt theo trục thân xe (x phải, y lên, z về sau), mét
    this._vel = new THREE.Vector3();
    this._af = new THREE.Vector3();
    this._prev = new THREE.Vector3();
    this._a = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._qi = new THREE.Quaternion();
    this._v = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._target = new THREE.Vector3();
    this._compQ = new THREE.Quaternion();
    this._euler = new THREE.Euler(0, 0, 0, 'ZXY');
    this._shake = new THREE.Vector3(); // [MỚI chân thật va chạm] rung ngắn của thân xe khi va
    this.reset();
  }

  reset() {
    this.off.set(0, 0, 0);
    this._vel.set(0, 0, 0);
    this._af.set(0, 0, 0);
    this._hasPrev = false;
    this.rollComp = 0; // rad, quay camera so với thân xe quanh trục dọc (bù nghiêng)
    this.pitchComp = 0; // rad, bù chúi
    this.nod = 0; // rad, gật đầu theo độ dịch
    this._pitchBase = null;
    this.fovAdd = this.fovAdd || 0;
    this._shake.set(0, 0, 0);
    this._shakeT = 1e9;
    this._shakeA = 0;
  }

  /** Gọi sau mỗi car.step (bước cố định). Không gọi khi tạm dừng -> đầu đứng yên. */
  step(dt, car) {
    const P = this.P;
    if (car.teleportSeq !== this._seq) { this._seq = car.teleportSeq; this.reset(); this._crashSeq = car.crashSeq; }
    // [MỚI chân thật va chạm] bỏ phần rung của bước trước khỏi lò xo đầu, rung tính lại ở cuối bước
    this.off.sub(this._shake);
    if (car.crashSeq !== this._crashSeq) {
      this._crashSeq = car.crashSeq;
      const v = car.lastCrash ? car.lastCrash.speed || 0 : 0; // m/s
      // biên độ rung khung xe ước tính: ~2 mm khi chạm 10 km/h, tối đa 7 mm từ ~45 km/h; tắt dần trong ~0,15 s
      const a = Math.min(P.shakeMax, v * 0.0006);
      if (a > this._shakeA * Math.exp(-this._shakeT / P.shakeTau)) { this._shakeA = a; this._shakeT = 0; }
    }
    const lv = car.body.linvel();
    const r = car.body.rotation();
    this._q.set(r.x, r.y, r.z, r.w);
    this._v.set(lv.x, lv.y, lv.z);
    if (!this._hasPrev) { this._prev.copy(this._v); this._hasPrev = true; }

    // gia tốc thân xe (không tính trọng lực) đổi sang trục thân xe, kẹp biên độ rồi lọc nhiễu
    const a = this._a.subVectors(this._v, this._prev).divideScalar(dt);
    this._prev.copy(this._v);
    if (!Number.isFinite(a.x + a.y + a.z)) a.set(0, 0, 0);
    a.applyQuaternion(this._qi.copy(this._q).invert());
    // va chạm cứng: phần vượt ngưỡng không đưa vào lò xo mà thành một cú giật ngắn có giới hạn
    const hMax = P.accClampG * G, hMag = Math.hypot(a.x, a.z);
    if (hMag > hMax) {
      const ex = (1 - hMax / hMag) * dt, jx = -P.impulseK * a.x * ex, jz = -P.impulseK * a.z * ex, jm = Math.hypot(jx, jz);
      const ks = jm > P.impulseMax ? P.impulseMax / jm : 1;
      this._vel.x += jx * ks; this._vel.z += jz * ks;
      a.x *= hMax / hMag; a.z *= hMax / hMag;
    }
    const vMax = P.accVertClampG * G;
    if (Math.abs(a.y) > vMax) {
      this._vel.y += clamp(-P.impulseK * (a.y - Math.sign(a.y) * vMax) * dt, -P.impulseMax * 0.25, P.impulseMax * 0.25);
      a.y = Math.sign(a.y) * vMax;
    }
    const kH = 1 - Math.exp(-dt / P.accTau), kV = 1 - Math.exp(-dt / P.accVertTau);
    this._af.x += (a.x - this._af.x) * kH;
    this._af.z += (a.z - this._af.z) * kH;
    this._af.y += (a.y - this._af.y) * kV;

    // đầu "trễ" ngược chiều gia tốc: xe giảm tốc (gia tốc hướng về sau, +z) -> đầu về trước (-z)
    const t = this._target.set(-P.gainLat * this._af.x / G, -P.gainVert * this._af.y / G, -P.gainLong * this._af.z / G);
    // lò xo-giảm chấn (tích phân nửa ẩn, chia nhỏ bước cho ổn định với mọi dt)
    const n = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / n, w2 = P.omega * P.omega, c = 2 * P.zeta * P.omega;
    const w2v = P.omegaV * P.omegaV, cv = 2 * P.zetaV * P.omegaV;
    for (let k = 0; k < n; k++) {
      this._vel.x += (w2 * (t.x - this.off.x) - c * this._vel.x) * h;
      this._vel.y += (w2v * (t.y - this.off.y) - cv * this._vel.y) * h;
      this._vel.z += (w2 * (t.z - this.off.z) - c * this._vel.z) * h;
      this.off.addScaledVector(this._vel, h);
    }
    const hm = Math.hypot(this.off.x, this.off.z);
    if (hm > P.maxHoriz) { this.off.x *= P.maxHoriz / hm; this.off.z *= P.maxHoriz / hm; this._vel.x *= 0.5; this._vel.z *= 0.5; }
    if (Math.abs(this.off.y) > P.maxVert) { this.off.y = Math.sign(this.off.y) * P.maxVert; this._vel.y *= 0.5; }
    // rung khung xe sau cú va: dao động ~19 Hz đứng, ~13 Hz ngang, tắt dần
    this._shakeT += dt;
    const sa = this._shakeA * Math.exp(-this._shakeT / P.shakeTau);
    if (sa > 1e-5) {
      const w = 2 * Math.PI * this._shakeT;
      this._shake.set(sa * 0.6 * Math.sin(13 * w + 1.3), sa * Math.sin(19 * w), sa * 0.4 * Math.sin(16 * w + 0.7));
    } else this._shake.set(0, 0, 0);
    this.off.add(this._shake);

    // độ nghiêng thân xe so với phương ngang thật
    const right = this._tmp.set(1, 0, 0).applyQuaternion(this._q);
    const roll = Math.asin(clamp(right.y, -1, 1)); // + = bên phải nhô lên
    const fwd = this._tmp.set(0, 0, -1).applyQuaternion(this._q);
    const pitch = Math.asin(clamp(fwd.y, -1, 1)); // + = ngóc đầu
    if (this._pitchBase === null) this._pitchBase = pitch;
    this._pitchBase += (pitch - this._pitchBase) * (1 - Math.exp(-dt / P.pitchBaseTau));
    const kR = 1 - Math.exp(-dt / P.rollTau);
    this.rollComp += (clamp(-P.rollComp * roll, -P.maxRollComp, P.maxRollComp) - this.rollComp) * kR;
    this.pitchComp += (clamp(-P.pitchComp * (pitch - this._pitchBase), -P.maxPitchComp, P.maxPitchComp) - this.pitchComp) * kR;
    this.nod = P.nodPerM * this.off.z;

    // góc nhìn nới theo tốc độ (cộng vào FOV người chơi chỉnh, không ghi đè)
    const kmh = Math.abs(this._v.dot(fwd)) * 3.6;
    const s = clamp((kmh - P.fovFromKmh) / (P.fovToKmh - P.fovFromKmh), 0, 1);
    this.fovAdd += (P.fovAddMax * s * s * (3 - 2 * s) - this.fovAdd) * (1 - Math.exp(-dt / P.fovTau));
  }

  /** Quay bù (đặt giữa hướng thân xe và hướng nhìn của người chơi). */
  compQuat() {
    this._euler.set(this.pitchComp + this.nod, 0, this.rollComp, 'ZXY');
    return this._compQ.setFromEuler(this._euler);
  }
}
