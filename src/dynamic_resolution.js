import { gpuAverage } from './gpu_timer.js';

// TỰ CHỈNH ĐỘ PHÂN GIẢI: card đồ hoạ quá tải thì vẽ cảnh nhỏ lại (rồi FSR phóng lên), rảnh thì vẽ to ra.
// Đo ms GPU thật theo từng đợt ngắn (~0,4 s mỗi 1,2 s). Trình duyệt không cho đo GPU thì chỉ hạ khi FPS thấp.
const STEPS = [1, 0.87, 0.77, 0.67, 0.58, 0.5];
const BUDGET = 14.2; // ms GPU cho 60 FPS, chừa chỗ cho trình duyệt ghép hình
const TARGET = 12.5; // mức nhắm tới sau khi đổi

export class DynamicResolution {
  constructor(gpu, onScale) {
    this.gpu = gpu;
    this.onScale = onScale;
    this.enabled = true;
    this.i = 0;
    this.sink = null;
    this.lastMs = null;
    this._reset(3);
  }

  get scale() { return STEPS[this.i]; }
  get atMin() { return this.i === STEPS.length - 1; }

  _reset(wait) {
    if (this.sink) { this.gpu.close(this.sink); this.sink = null; }
    this.t = -wait; this.over = 0; this.under = 0; this.frames = 0; this.time = 0;
  }

  // Về mức to nhất (đổi chế độ đồ hoạ) rồi đo lại từ đầu
  restart() { this.i = 0; this._reset(3); }

  _go(i, ms) {
    i = Math.max(0, Math.min(STEPS.length - 1, i));
    if (i === this.i) return;
    this.i = i; this.lastMs = ms;
    this._reset(2);
    this.onScale(this.scale);
  }

  update(dt, paused) {
    if (!this.enabled || paused || document.hidden) { if (this.sink) this._reset(1); return; }
    this.t += dt;
    if (this.t < 0) return;
    this.frames++; this.time += dt;
    const timed = this.gpu?.supported;
    if (timed && !this.sink) this.sink = this.gpu.open();
    if (this.time < 0.4 || (timed && this.sink.frames < 6 && this.time < 2)) return;
    const fps = this.frames / this.time;
    const g = timed ? gpuAverage(this.sink) : null;
    if (this.sink) { this.gpu.close(this.sink); this.sink = null; }
    this.t = -0.8; this.frames = 0; this.time = 0;
    if (fps < 6) return; // đang nạp, hoặc máy không có card đồ hoạ
    const ms = g ? g.total : fps < 50 ? 1000 / fps : TARGET;
    this.lastMs = ms;
    if (ms > BUDGET) { this.over++; this.under = 0; } else { this.over = 0; }
    if (this.over >= 2) {
      const want = this.scale * Math.sqrt(TARGET / ms);
      let i = STEPS.findIndex((s) => s <= want);
      if (i < 0) i = STEPS.length - 1;
      this._go(Math.max(i, this.i + 1), ms);
      return;
    }
    if (!g || this.i === 0) return;
    const next = STEPS[this.i - 1] / this.scale;
    if (ms * next * next < TARGET) { if (++this.under >= 4) this._go(this.i - 1, ms); } else this.under = 0;
  }
}
