// Tiếng máy flat-6 4.0 hút khí tự nhiên (xe hư cấu GT Flat-6), tổng hợp hoàn toàn bằng Web Audio (AudioWorklet).
// Một vòng nổ = 720° (tần số rpm/120). 6 xi-lanh nổ cách đều 120° theo thứ tự 1-6-2-4-3-5 nên bậc 3 (rpm/60·3 Hz)
// làm chủ. Trộn thêm: bậc 1,5 / 4,5 / 6 / 9 theo tải (hai dàn ống xả không đều), tiếng xé theo từng lần nổ, tiếng hút
// gió khi mở lớn bướm ga trên 6000 v/p, hú cao gần 9000, nổ lép bép khi nhả ga trên ~5000 v/p, cạch của ly hợp kép.
// Mã worklet nằm trong chuỗi (nạp qua Blob) nên không cần thêm tệp tĩnh. process() không cấp phát gì.

const WORKLET = `
const TAU = Math.PI * 2;
const ORDER = [1, 6, 2, 4, 3, 5];                       // thứ tự nổ
const CYL_AMP = [0, 1.0, 0.93, 0.97, 0.9, 1.04, 0.95];  // mỗi xi-lanh một chút khác nhau
class Flat6 extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return ['rpm', 'load', 'throttle', 'run'].map((name) => ({ name, defaultValue: 0, automationRate: 'k-rate' }));
  }
  constructor() {
    super();
    this.phase = 0; this.rpm = 0; this.load = 0; this.thr = 0; this.run = 0;
    this.seed = 22222; this.lp = 0; this.bp1 = 0; this.bp2 = 0; this.pop = 0; this.popLp = 0; this.hot = 0; this.popBoost = 0;
    this.port.onmessage = (e) => { if (e.data === 'pop') this.popBoost = 1; };
  }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 1073741823.5 - 1; }
  process(inputs, outputs, P) {
    const out = outputs[0][0];
    if (!out) return true;
    const sr = sampleRate, n = out.length;
    const rpmT = P.rpm[0], loadT = P.load[0], thrT = P.throttle[0], runT = P.run[0];
    const kr = 1 - Math.exp(-1 / (sr * 0.012)), kl = 1 - Math.exp(-1 / (sr * 0.02));
    // nhả ga ở vòng tua cao: ống xả còn nóng, nhiên liệu cháy lép bép (tắt dần ~1,5 s)
    if (loadT > 0.4 && rpmT > 4500) this.hot = 1;
    for (let i = 0; i < n; i++) {
      this.rpm += (rpmT - this.rpm) * kr;
      this.load += (loadT - this.load) * kl;
      this.thr += (thrT - this.thr) * kl;
      this.run += (runT - this.run) * kl;
      const rpm = this.rpm, load = this.load;
      this.phase += rpm / 120 / sr;
      if (this.phase >= 1) this.phase -= 1;
      const th = TAU * this.phase; // một vòng 720°
      const hi = Math.min(1, Math.max(0, (rpm - 6000) / 3000)), rv = Math.min(1, rpm / 9000);
      // các bậc (bậc o = hài thứ 2o của vòng nổ)
      let s = (0.30 + 0.10 * load) * Math.sin(6 * th)
        + (0.035 + 0.055 * load) * Math.sin(3 * th + 0.7)
        + (0.02 + 0.085 * load) * Math.sin(9 * th + 1.9)
        + (0.025 + 0.06 * load + 0.05 * hi) * Math.sin(12 * th + 0.4)
        + (0.008 + 0.04 * load + 0.085 * hi * hi) * Math.sin(18 * th + 2.6)
        + 0.015 * load * Math.sin(th + 0.3);
      // tiếng xé của từng lần nổ: ồn lọc thấp, bao theo góc từ lúc nổ
      const f = this.phase * 6, k = f | 0, a = f - k;
      const env = Math.exp(-a * 5) * CYL_AMP[ORDER[k % 6]];
      const nz = this.rnd();
      this.lp += (nz - this.lp) * (0.08 + 0.25 * rv);
      s += this.lp * env * (0.07 + 0.2 * load) * (0.4 + 0.6 * rv);
      s *= 0.35 + 0.65 * Math.min(1, 0.25 + rv);
      // hút gió: ồn cộng hưởng dải quanh 1,1–1,9 kHz, mở theo bướm ga trên 6000
      const open = Math.max(0, this.thr - 0.4) / 0.6 * Math.min(1, Math.max(0, (rpm - 5600) / 900));
      const g = 2 * Math.sin(Math.PI * (1100 + 800 * hi) / sr);
      this.bp1 += g * this.bp2;
      const hp = nz - this.bp1 - 0.28 * this.bp2;
      this.bp2 += g * hp;
      s += this.bp2 * open * 0.035 * (0.7 + 0.3 * env);
      // lép bép khi nhả ga
      const over = load < 0.06 && this.thr < 0.08 && rpm > 5000 ? this.hot : 0;
      if (this.popBoost > 0 || (over > 0.05 && this.rnd() > 1 - over * 24 / sr)) {
        this.pop = 0.55 + 0.45 * Math.abs(this.rnd());
        this.popBoost = 0;
      }
      if (over > 0) this.hot *= 1 - 0.8 / sr;
      this.popLp += (nz - this.popLp) * 0.22;
      s += this.popLp * this.pop * 0.75;
      this.pop *= 1 - 190 / sr;
      s *= this.run;
      // giới hạn mềm chỉ đụng tới đỉnh hiếm: không bao giờ vượt 0,9
      const m = Math.abs(s);
      out[i] = m < 0.7 ? s : Math.sign(s) * (0.7 + 0.2 * Math.tanh((m - 0.7) / 0.2));
    }
    return true;
  }
}
registerProcessor('flat6-engine', Flat6);
`;

export class Flat6Engine {
  static code = WORKLET;
  static processor = 'flat6-engine';

  // send(node, mứcNgoài, mứcTrong): đường nối sẵn của VehicleAudio
  constructor(ctx, send) {
    this.ctx = ctx;
    this.node = null;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    send(this.out, 0.95, 0.55);
    this.ready = this._load();
  }

  async _load() {
    if (!this.ctx.audioWorklet) return;
    const url = URL.createObjectURL(new Blob([this.constructor.code], { type: 'text/javascript' }));
    try {
      await this.ctx.audioWorklet.addModule(url);
      const node = new AudioWorkletNode(this.ctx, this.constructor.processor, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
      node.connect(this.out);
      const P = node.parameters;
      this.p = { rpm: P.get('rpm'), load: P.get('load'), throttle: P.get('throttle'), run: P.get('run') };
      this.node = node;
    } catch (e) {
      console.warn('[âm thanh] không chạy được worklet tiếng máy:', this.constructor.processor, e?.message || e);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  pop() { this.node?.port.postMessage('pop'); }
}
