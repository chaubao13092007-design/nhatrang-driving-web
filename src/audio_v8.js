// Tiếng máy V8 90° trục khuỷu chữ thập, tăng áp kép (xe hư cấu GT V8), tổng hợp bằng AudioWorklet như audio_flat6.js.
// Một vòng nổ = 720°, 8 lần nổ cách đều 90°, nhưng hai dàn xi-lanh nổ xen kẽ không đều (T P P T P T T P): mỗi dàn một
// ống xả nên tiếng có nhịp ục ục đặc trưng ở các bậc 0,5–3,5. Tăng áp: tiếng hú theo áp nạp (trễ), xì van xả khi nhả ga.
import { Flat6Engine } from './audio_flat6.js';

const WORKLET = `
const TAU = Math.PI * 2;
const BANK = [1, 0.55, 0.6, 0.96, 0.52, 1.04, 0.93, 0.58]; // độ to từng lần nổ theo dàn trái/phải
class V8 extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return ['rpm', 'load', 'throttle', 'run'].map((name) => ({ name, defaultValue: 0, automationRate: 'k-rate' }));
  }
  constructor() {
    super();
    this.phase = 0; this.rpm = 0; this.load = 0; this.thr = 0; this.run = 0;
    this.seed = 31337; this.lp = 0; this.body = 0; this.body2 = 0; this.pop = 0; this.popLp = 0; this.hot = 0; this.popBoost = 0;
    this.boost = 0; this.tp = 0; this.bov = 0; this.b1 = 0; this.b2 = 0; this.dc = 0;
    this.port.onmessage = (e) => { if (e.data === 'pop') this.popBoost = 1; };
  }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 1073741823.5 - 1; }
  process(inputs, outputs, P) {
    const out = outputs[0][0];
    if (!out) return true;
    const sr = sampleRate, n = out.length;
    const rpmT = P.rpm[0], loadT = P.load[0], thrT = P.throttle[0], runT = P.run[0];
    const kr = 1 - Math.exp(-1 / (sr * 0.014)), kl = 1 - Math.exp(-1 / (sr * 0.025));
    if (loadT > 0.4 && rpmT > 3200) this.hot = 1;
    for (let i = 0; i < n; i++) {
      this.rpm += (rpmT - this.rpm) * kr;
      this.load += (loadT - this.load) * kl;
      this.thr += (thrT - this.thr) * kl;
      this.run += (runT - this.run) * kl;
      const rpm = this.rpm, load = this.load, rv = Math.min(1, rpm / 7200);
      this.phase += rpm / 120 / sr;
      if (this.phase >= 1) this.phase -= 1;
      const th = TAU * this.phase, nz = this.rnd();
      // từng lần nổ: xung áp suất nhọn lên nhanh, tắt dần, to nhỏ theo dàn
      const f = this.phase * 8, k = f | 0, a = f - k;
      const amp = BANK[k];
      const pulse = Math.exp(-a * (4.2 - 1.4 * load)) * Math.min(1, a * 14) * amp;
      // cộng hưởng ống xả (thân trầm ~95 Hz và ~210 Hz)
      this.body += (pulse - this.body) * (0.030 + 0.05 * rv);
      this.body2 += (this.body - this.body2) * 0.004;
      let s = (this.body - this.body2) * (1.0 + 0.7 * load);
      // bậc nổ chính (4 lần/vòng) và các bậc trên
      s += (0.13 + 0.10 * load) * Math.sin(8 * th + 0.3)
        + (0.05 + 0.05 * load) * Math.sin(4 * th + 1.1)
        + (0.03 + 0.03 * load) * Math.sin(2 * th + 2.0)
        + (0.02 + 0.06 * load) * rv * Math.sin(16 * th + 0.8)
        + 0.035 * load * rv * rv * Math.sin(24 * th + 2.2);
      // tiếng xé theo từng lần nổ
      this.lp += (nz - this.lp) * (0.05 + 0.2 * rv);
      s += this.lp * pulse * (0.10 + 0.32 * load) * (0.5 + 0.5 * rv);
      s *= 0.42 + 0.58 * Math.min(1, 0.2 + rv);
      // tăng áp: áp nạp lên chậm, hú 3–8 kHz; nhả ga đột ngột thì van xả xì
      const want = load * Math.min(1, Math.max(0, (rpm - 1300) / 2200));
      if (this.boost > 0.45 && this.thr < 0.12 && this.bov < 0.02) this.bov = this.boost;
      this.boost += (want - this.boost) * (want > this.boost ? 2.6 : 5) / sr;
      this.tp += (2600 + 5200 * this.boost) / sr; if (this.tp >= 1) this.tp -= 1;
      s += Math.sin(TAU * this.tp) * 0.013 * this.boost * this.boost;
      if (this.bov > 0.001) {
        const g = 2 * Math.sin(Math.PI * (1500 + 1900 * this.bov) / sr);
        this.b1 += g * this.b2; const hp = nz - this.b1 - 0.6 * this.b2; this.b2 += g * hp;
        s += this.b2 * this.bov * 0.09;
        this.bov *= 1 - 7 / sr;
      }
      // ục ục, nổ lép bép khi nhả ga
      const over = load < 0.06 && this.thr < 0.08 && rpm > 2600 ? this.hot : 0;
      if (this.popBoost > 0 || (over > 0.05 && this.rnd() > 1 - over * 20 / sr)) {
        this.pop = 0.5 + 0.5 * Math.abs(this.rnd());
        this.popBoost = 0;
      }
      if (over > 0) this.hot *= 1 - 0.9 / sr;
      this.popLp += (nz - this.popLp) * 0.13;
      s += this.popLp * this.pop * 0.85;
      this.pop *= 1 - 130 / sr;
      s *= this.run;
      this.dc += (s - this.dc) * 0.0015; s -= this.dc;
      const m = Math.abs(s);
      out[i] = m < 0.7 ? s : Math.sign(s) * (0.7 + 0.2 * Math.tanh((m - 0.7) / 0.2));
    }
    return true;
  }
}
registerProcessor('v8-engine', V8);
`;

export class V8Engine extends Flat6Engine {
  static code = WORKLET;
  static processor = 'v8-engine';
}
