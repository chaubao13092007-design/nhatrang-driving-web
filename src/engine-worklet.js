// [MỚI âm thanh chân thật] Bộ tổng hợp tiếng máy 2NR-FE (4 xi-lanh thẳng hàng, 4 kỳ) chạy trong AudioWorklet.
// Không dùng bản ghi âm: tiếng máy được dựng từ chuỗi XUNG NỔ thật theo thời gian:
//  - mỗi vòng quay trục khuỷu có 2 lần nổ (4 xi-lanh / 2 vòng một chu trình) -> tần số nổ = vòng tua / 60 × 2 (bậc 2)
//  - mỗi xung có độ lớn theo tải (ga × mô-men), lệch nhẹ giữa các xi-lanh và ngẫu nhiên giữa các kỳ nổ
//    -> sinh các bậc 0,5 / 1 / 1,5 (tiếng 'rung' khi cầm chừng) bên cạnh bậc 2, 4, 6...
//  - nhả ga / cắt xăng: không cháy, chỉ còn xung nén-xả yếu, êm và ít bậc thấp; thỉnh thoảng nổ lép bép nhẹ trong ống xả
//  - xung đi qua ống xả (sóng phản xạ trong ống, khoảng 1,5 m) rồi mới ra ngoài; ống nạp có hộp lọc gió cộng hưởng
// 3 kênh ra: 0 = ống xả, 1 = cổ hút / tiếng hút gió, 2 = thân máy (tiếng gõ khi chịu tải, xu-páp, mô-tơ đề).

class Biquad {
  // bộ lọc dải thông (đỉnh 0 dB) theo công thức RBJ
  constructor(f, Q, sr) {
    const w = (2 * Math.PI * f) / sr, al = Math.sin(w) / (2 * Q), a0 = 1 + al;
    this.b0 = al / a0; this.b2 = -al / a0; this.a1 = (-2 * Math.cos(w)) / a0; this.a2 = (1 - al) / a0;
    this.x1 = 0; this.x2 = 0; this.y1 = 0; this.y2 = 0;
  }
  run(x) {
    const y = this.b0 * x + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

class ViosEngine extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 0, minValue: 0, maxValue: 9000, automationRate: 'k-rate' },
      { name: 'load', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }, // tải đốt cháy
      { name: 'throttle', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'run', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }, // có xăng + đánh lửa
      { name: 'crank', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }, // mô-tơ đề đang quay
    ];
  }

  constructor() {
    super();
    const sr = sampleRate;
    this.sr = sr;
    this.seed = 0x2468ace1;
    // tham số đã làm mượt từng mẫu (tránh tiếng 'lạo xạo' khi đổi theo khối 128 mẫu)
    this.r = 0; this.l = 0; this.th = 0; this.rn = 0; this.cr = 0;
    this.aR = 1 - Math.exp(-1 / (0.006 * sr));
    this.aL = 1 - Math.exp(-1 / (0.012 * sr));
    this.aLd = 1 - Math.exp(-1 / (0.003 * sr));
    // nhịp nổ
    this.ev = 0; this.jit = 0; this.cyl = 0;
    // độ lệch cố định giữa 4 xi-lanh (thứ tự nổ 1-3-4-2): máy thật không bao giờ đều tuyệt đối
    this.bias = [0.16, -0.10, 0.07, -0.13];
    // xung ống xả (hai hàm mũ: dâng nhanh, tắt chậm), xung nạp, xung gõ thân máy, xu-páp, nổ lép bép
    this.e1 = 0; this.e2 = 0; this.dE1 = 0.99; this.dE2 = 0.9; this.rasp = 0;
    // xung bơm khi hãm động cơ / cắt xăng (máy vẫn quay có xăng chờ): đi qua lọc thông cao ~250 Hz -> ít bậc thấp
    this.q1 = 0; this.q2 = 0; this.qx = 0; this.qy = 0; this.qA = Math.exp(-2 * Math.PI * 250 / sr);
    this.i1 = 0; this.i2 = 0;
    this.dI1 = Math.exp(-1 / (0.0035 * sr)); this.dI2 = Math.exp(-1 / (0.0006 * sr));
    this.k1 = 0; this.dK = Math.exp(-1 / (0.00018 * sr));
    this.tk = 0; this.dT = Math.exp(-1 / (0.0003 * sr));
    this.pop = 0; this.dPop = Math.exp(-1 / (0.004 * sr)); this.ovT = 0;
    // chặn thành phần một chiều (xung toàn dương)
    this.hpA = Math.exp(-2 * Math.PI * 22 / sr);
    this.dcx0 = 0; this.dcy0 = 0; this.dcx1 = 0; this.dcy1 = 0;
    // ống xả: sóng đi - phản xạ ở đầu hở (đảo dấu), cả hệ ~3,5 m: khứ hồi ~2 × 3,5 m / 500 m/s = 14 ms, mất năng lượng cao tần mỗi lượt
    this.D = Math.round(0.014 * sr);
    this.dl = new Float32Array(4096); this.dw = 0; this.lp = 0;
    this.aLp = 1 - Math.exp(-2 * Math.PI * 1700 / sr);
    this.refl = -0.35;
    // cổ hút: hộp lọc gió (cộng hưởng Helmholtz ~165 Hz), ống góp nạp (~480 Hz), tiếng gió ùa (~650 Hz)
    this.helm = new Biquad(165, 1.6, sr);
    this.runner = new Biquad(480, 2.5, sr);
    this.roar = new Biquad(650, 0.9, sr);
    this.hissZ = 0; this.aHiss = Math.exp(-2 * Math.PI * 2500 / sr);
    // thân máy: hai mode rung của thân/nắp máy, tiếng xu-páp, chổi than + bánh răng mô-tơ đề
    this.blk1 = new Biquad(1150, 5, sr);
    this.blk2 = new Biquad(2350, 7, sr);
    this.valve = new Biquad(2700, 2.5, sr);
    this.stBP = new Biquad(950, 0.9, sr);
    this.sPh = 0;
  }

  rand() {
    let x = this.seed;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.seed = x >>> 0;
    return this.seed / 4294967296;
  }

  fire(rpm) {
    const sr = this.sr, l = this.l;
    const rf = Math.min(1.25, rpm / 6000);
    this.cyl = (this.cyl + 1) & 3;
    const lowRpm = rpm < 1300 ? 1 : 0.3;
    const comb = this.rn > 0.5 && l > 0.02;
    // lệch thời điểm nổ ngẫu nhiên nhỏ (cầm chừng, ít tải lệch nhiều hơn)
    this.jit = (this.rand() * 2 - 1) * (0.005 + 0.012 * (1 - l) * lowRpm);
    let A, tauR;
    if (comb) {
      // độ biến thiên giữa các kỳ nổ: lớn khi cầm chừng/tải nhẹ (máy 'rung' nhẹ), nhỏ khi đạp ga sâu
      const cov = 0.03 + 0.10 * (1 - l) * lowRpm;
      A = (0.2 + 0.8 * Math.pow(l, 1.6)) * (1 + this.bias[this.cyl] * (1.25 - l) + (this.rand() * 2 - 1) * cov);
      A *= 0.55 + 0.45 * rf;
      tauR = 0.0005 - 0.00032 * l; // tải cao: áp suất dâng gắt hơn -> nhiều bậc hài cao (tiếng 'gắt')
      this.k1 += 0.06 * A + A * A * (0.2 + 0.8 * l) * (0.4 + 0.6 * rf); // gõ thân máy: luôn có chút ít, mạnh dần theo tải
      this.rasp = 0.4 * l * rf;
      this.ovT = 0;
    } else {
      // không cháy (nhả ga ở vòng tua cao, cắt xăng, đề máy, máy đang tắt dần): chỉ còn xung nén - xả yếu, êm
      A = 0.3 * (0.5 + rf) * (1 + (this.rand() * 2 - 1) * 0.08) * (this.cr > 0.5 ? 1.7 : 1);
      tauR = 0.0008;
      this.rasp = 0.12 * rf;
      if (this.rn > 0.5 && rpm > 1100) {
        // hãm động cơ: thỉnh thoảng hơi xăng sót cháy trong ống xả -> lép bép nhẹ, chủ yếu ngay sau khi nhả ga
        const p = 0.022 * Math.exp(-this.ovT / 1.2) + 0.003;
        if (this.rand() < p) this.pop += 0.25 + 0.35 * this.rand();
      }
    }
    // xung không cháy ngắn hơn (áp xả thấp, xả nhanh) nên ít năng lượng ở các bậc thấp
    const tauD = (0.0015 + 0.0026 * Math.sqrt(1000 / Math.max(rpm, 500))) * (comb ? 1 : 0.55);
    this.dE1 = Math.exp(-1 / (tauD * sr));
    this.dE2 = Math.exp(-1 / (tauR * sr));
    if (!comb && this.rn > 0.5) { this.q1 += A * 1.6; this.q2 += A * 1.6; } else { this.e1 += A; this.e2 += A; }
  }

  intake(rpm) {
    // xu-páp nạp đóng: sóng áp trong cổ hút, mạnh khi bướm ga mở rộng
    const rf = Math.min(1.25, rpm / 6000);
    const A = (0.12 + 0.88 * this.th) * (0.4 + 0.6 * rf);
    this.i1 += A; this.i2 += A;
  }

  process(_inputs, outputs, P) {
    const out = outputs[0];
    if (!out || out.length < 3) return true;
    const o0 = out[0], o1 = out[1], o2 = out[2];
    const n = o0.length, sr = this.sr;
    const tR = P.rpm[0], tL = P.load[0], tT = P.throttle[0], tRun = P.run[0], tCr = P.crank[0];
    for (let i = 0; i < n; i++) {
      this.r += (tR - this.r) * this.aR;
      this.l += (tL - this.l) * this.aLd; // tải đổi nhanh: cắt xăng ở vạch đỏ nghe 'bụp bụp' rõ
      this.th += (tT - this.th) * this.aL;
      this.rn += (tRun - this.rn) * this.aL;
      this.cr += (tCr - this.cr) * this.aL;
      const rpm = this.r;
      if (this.rn > 0.5 && this.l <= 0.02) this.ovT += 1 / sr;
      if (rpm > 25) {
        const prev = this.ev;
        this.ev += rpm / 30 / sr;
        if (prev < 0.5 && this.ev >= 0.5) this.intake(rpm);
        if ((prev < 0.22 && this.ev >= 0.22) || (prev < 0.72 && this.ev >= 0.72)) this.tk += (0.5 + 0.5 * Math.min(1, rpm / 6000)) * (0.7 + 0.6 * this.rand());
        if (this.ev >= 1 + this.jit) { this.ev -= 1 + this.jit; this.fire(rpm); }
      }
      const nz = this.rand() * 2 - 1;
      // --- ống xả ---
      const pulse = this.e1 - this.e2;
      this.e1 *= this.dE1; this.e2 *= this.dE2;
      const qp = this.q1 - this.q2;
      this.q1 *= this.dE1; this.q2 *= this.dE2;
      this.qy = qp - this.qx + this.qA * this.qy; this.qx = qp;
      let x = pulse + this.qy + nz * (pulse + qp) * this.rasp + nz * this.pop;
      this.pop *= this.dPop;
      const y0 = x - this.dcx0 + this.hpA * this.dcy0; this.dcx0 = x; this.dcy0 = y0;
      const d = this.dl[(this.dw - this.D + 4096) & 4095];
      this.lp += (d - this.lp) * this.aLp;
      const ex = y0 + this.refl * this.lp;
      this.dl[this.dw] = ex; this.dw = (this.dw + 1) & 4095;
      o0[i] = ex;
      // --- cổ hút ---
      const ip = this.i1 - this.i2;
      this.i1 *= this.dI1; this.i2 *= this.dI2;
      const y1 = ip - this.dcx1 + this.hpA * this.dcy1; this.dcx1 = ip; this.dcy1 = y1;
      const rf = Math.min(1.25, rpm / 6000);
      this.hissZ = nz - this.aHiss * (nz - this.hissZ); // nz - lowpass(nz) ≈ thông cao
      // xì gió qua bướm ga hé (ga nhẹ) hoặc đóng hẳn khi hãm động cơ (chân không lớn)
      const ov = this.rn > 0.5 && this.l <= 0.02 && rpm > 1100 ? 0.5 : 0;
      const hiss = (nz - this.hissZ) * rf * (4 * this.th * (1 - this.th) + ov) * 0.08;
      o1[i] = this.helm.run(y1) + 0.4 * this.runner.run(y1) + this.roar.run(nz * ip * 0.8 * this.th) + hiss;
      // --- thân máy ---
      const kk = this.k1; this.k1 *= this.dK;
      const tt = this.tk; this.tk *= this.dT;
      let m = this.blk1.run(kk) + 0.6 * this.blk2.run(kk) + 0.2 * this.valve.run(nz * tt); // xu-páp lách cách: cho tiếng cầm chừng có dải trung (loa laptop nghe được)
      if (this.cr > 0.002) {
        // mô-tơ đề: chậm lại mỗi kỳ nén (nghe 'ừ-ừ-ừ' theo nhịp nén), tiếng rít chổi than + bánh răng đề
        const c = Math.pow(Math.sin(Math.PI * Math.min(1, this.ev)), 4);
        this.sPh += (560 * (1 - 0.22 * c)) / sr;
        this.sPh -= Math.floor(this.sPh);
        const saw = 2 * this.sPh - 1;
        m += this.cr * (0.8 + 0.4 * c) * 0.03 * (0.25 * saw + this.stBP.run(saw * 0.8 + nz * 0.3));
      }
      o2[i] = m;
    }
    return true;
  }
}

registerProcessor('vios-engine', ViosEngine);
