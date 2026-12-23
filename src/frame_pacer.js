// GIỮ NHỊP KHUNG HÌNH ĐỀU. Màn hình 120-240 Hz mà card vẽ mất 9-12 ms thì khung lúc kịp lúc trễ (8/16/40 ms), nhìn giật dù FPS
// trung bình cao. Ở chế độ "đều", game vẽ mỗi 2 (3, 4…) lần quét màn hình để được khoảng 60-82 khung đều tăm tắp, card cũng mát hơn.
// Đo trên RTX 4060 Laptop, 120 Hz, khoang lái đèo Khánh Lê, mức Cao: khung lệch nhịp 17,4 % -> 0 %.
const KEY = 'vios.nhipKhung';

export class FramePacer {
  constructor() {
    this.enabled = true;
    try { if (globalThis.localStorage?.getItem(KEY) === '0') this.enabled = false; } catch (_) { /* trình duyệt chặn bộ nhớ */ }
    this.period = 0;           // ms một lần quét màn hình
    this.last = 0; this.prev = 0;
    this.buf = [];
  }

  set(on) { this.enabled = !!on; try { globalThis.localStorage?.setItem(KEY, on ? '1' : '0'); } catch (_) { /* bỏ qua */ } }

  get refresh() { return this.period ? 1000 / this.period : 0; }
  get div() { return this.enabled && this.period ? Math.max(1, Math.floor(this.refresh / 58)) : 1; }

  // Gọi ở đầu mỗi requestAnimationFrame; false = bỏ qua lần quét này
  due(now) {
    const d = now - this.prev; this.prev = now;
    if (d > 2 && d < 60) {
      this.buf.push(d);
      if (this.buf.length >= 90) { // chu kỳ quét = khoảng ngắn thường gặp nhất (khung trễ luôn là bội số nên không lẫn vào)
        this.buf.sort((a, b) => a - b); this.period = this.buf[Math.floor(this.buf.length * 0.25)]; this.buf.length = 0;
      }
    }
    if (now - this.last < (this.div - 0.5) * this.period) return false;
    this.last = now;
    return true;
  }
}
