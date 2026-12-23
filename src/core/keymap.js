// BẢNG PHÍM DUY NHẤT của game. Thêm phím mới: thêm 1 dòng vào BINDINGS rồi gọi keymap.on('tên-hành-động', fn).
// Kiểm tra trùng phím và phím cấm chạy ngay lúc nạp trang, sai là báo lỗi liền.
//
// where: 'any' (mọi lúc) | 'drive' (đang lái) | 'foot' (đang đi bộ)
// hold:  true = phím giữ, vòng lặp chính tự đọc keymap.held(code); không có hành động khi nhấn
// block: 'press' = chặn hành vi trình duyệt ở lần nhấn đầu | 'always' = chặn cả khi lặp phím

export const FORBIDDEN_KEYS = ['F1', 'F5', 'F6', 'F7', 'F10', 'F11', 'F12'];

export const BINDINGS = [
  // ── Lái (phím giữ) ──
  { code: 'KeyW', where: 'any', hold: true, label: 'Ga / đi tới' },
  { code: 'KeyS', where: 'any', hold: true, label: 'Phanh / đi lùi' },
  { code: 'KeyA', where: 'any', hold: true, label: 'Rẽ trái' },
  { code: 'KeyD', where: 'any', hold: true, label: 'Rẽ phải' },
  { code: 'ArrowUp', where: 'any', hold: true, label: 'Ga / đi tới' },
  { code: 'ArrowDown', where: 'any', hold: true, label: 'Phanh / đi lùi' },
  { code: 'ArrowLeft', where: 'any', hold: true, label: 'Rẽ trái' },
  { code: 'ArrowRight', where: 'any', hold: true, label: 'Rẽ phải' },
  { code: 'ShiftLeft', where: 'any', hold: true, label: 'Côn / chạy nhanh' },
  { code: 'ShiftRight', where: 'any', hold: true, label: 'Côn / chạy nhanh' },
  { code: 'Comma', where: 'any', hold: true, label: 'Ngoái nhìn trái' },
  { code: 'Period', where: 'any', hold: true, label: 'Ngoái nhìn phải' },
  { code: 'KeyI', where: 'drive', hold: true, label: 'Đề nổ máy (giữ)' },
  { code: 'KeyG', where: 'drive', hold: true, label: 'Còi (giữ)' },

  // ── Mọi lúc ──
  { code: 'F3', where: 'any', action: 'perf', block: 'always', label: 'Bảng hiệu năng' },
  { code: 'F9', where: 'any', action: 'mark-spot', block: 'always', label: 'Đánh dấu chỗ đường sai' },
  { code: 'KeyP', where: 'any', action: 'on-foot', label: 'Xuống / lên xe' },
  { code: 'KeyO', where: 'any', action: 'photo', label: 'Photo Mode (chụp ảnh)' },
  { code: 'Escape', where: 'any', action: 'escape', label: 'Đóng bảng đang mở' },
  { code: 'Slash', where: 'any', action: 'help', block: 'press', label: 'Hướng dẫn' },
  { code: 'Digit1', where: 'any', action: 'tp-nhatrang', label: 'Tới Trần Phú' },
  { code: 'Digit2', where: 'any', action: 'tp-pass', label: 'Tới đèo Khánh Lê' },
  { code: 'Digit3', where: 'any', action: 'tp-dalat', label: 'Tới chợ đêm Đà Lạt' },
  { code: 'Digit4', where: 'any', action: 'tp-hanoi', label: 'Tới Hà Nội' },
  { code: 'Digit5', where: 'any', action: 'tp-ga', label: 'Tới Ga Nha Trang' },
  { code: 'Digit6', where: 'any', action: 'tp-haquang2', label: 'Tới Hà Quang 2' },
  { code: 'KeyV', where: 'any', action: 'camera', label: 'Đổi góc nhìn' },
  { code: 'KeyR', where: 'any', action: 'reset', label: 'Đặt lại xe' },

  // ── Đi bộ ──
  { code: 'Space', where: 'foot', action: 'jump', block: 'press', label: 'Nhảy' },

  // ── Đang lái ──
  { code: 'Space', where: 'drive', action: 'parking-brake', block: 'press', label: 'Phanh tay' },
  { code: 'KeyE', where: 'drive', action: 'shift-up', label: 'Lên số' },
  { code: 'KeyQ', where: 'drive', action: 'shift-down', label: 'Xuống số' },
  { code: 'KeyM', where: 'drive', action: 'transmission', label: 'Số sàn / tự động' },
  { code: 'KeyU', where: 'drive', action: 'auto-clutch', label: 'Hỗ trợ côn' },
  { code: 'KeyK', where: 'drive', action: 'steer-mode', label: 'Kiểu vô lăng' },
  { code: 'KeyT', where: 'drive', action: 'tcs', label: 'TRC + VSC' },
  { code: 'KeyB', where: 'drive', action: 'abs', label: 'ABS' },
  { code: 'BracketLeft', where: 'drive', action: 'fov-down', label: 'Thu hẹp góc nhìn' },
  { code: 'BracketRight', where: 'drive', action: 'fov-up', label: 'Mở rộng góc nhìn' },
  { code: 'KeyL', where: 'drive', action: 'headlight', label: 'Đèn cốt' },
  { code: 'KeyJ', where: 'drive', action: 'high-beam', label: 'Đèn pha' },
  { code: 'KeyF', where: 'drive', action: 'flash', label: 'Nháy pha (giữ = sáng)' },
  { code: 'KeyZ', where: 'drive', action: 'signal-left', label: 'Xi-nhan trái' },
  { code: 'KeyC', where: 'drive', action: 'signal-right', label: 'Xi-nhan phải' },
  { code: 'KeyH', where: 'drive', action: 'hazard', label: 'Đèn khẩn cấp' },
  { code: 'KeyN', where: 'drive', action: 'hud-panel', label: 'Bảng đồng hồ phụ' },

  // ── Phím dành sẵn cho các giai đoạn sau (chưa có ai xử lý thì trình duyệt vẫn nhận phím như thường) ──
  { code: 'KeyX', where: 'drive', action: 'wiper', label: 'Gạt mưa' },
  { code: 'KeyY', where: 'drive', action: 'window', label: 'Hạ / nâng kính' },
  { code: 'F2', where: 'drive', action: 'infotainment', block: 'always', label: 'Màn hình giữa' },
  { code: 'F4', where: 'drive', action: 'seat-mirror', block: 'always', noAlt: true, label: 'Chỉnh ghế và gương' },
  { code: 'Tab', where: 'any', action: 'garage', block: 'always', label: 'Garage' },
  { code: 'Digit7', where: 'any', action: 'tp-honba', label: 'Tới Hòn Bà' },
  { code: 'Digit0', where: 'any', action: 'career', label: 'Sổ hành trình (tiền, bản đồ khám phá)' },
  { code: 'Digit8', where: 'any', action: 'tp-chodam', label: 'Tới Chợ Đầm' },
  { code: 'Backspace', where: 'drive', action: 'rewind', block: 'always', label: 'Tua lại (giữ)' },
  { code: 'F8', where: 'any', action: 'replay', block: 'always', label: 'Xem lại' },
];

// Trùng phím khi 2 dòng cùng code và phạm vi giao nhau ('any' giao với tất cả).
export function findKeyConflicts(list = BINDINGS) {
  const out = [];
  list.forEach((a, i) => {
    if (FORBIDDEN_KEYS.includes(a.code)) out.push(`${a.code}: phím trình duyệt, không được dùng`);
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (a.code === b.code && (a.where === b.where || a.where === 'any' || b.where === 'any')) {
        out.push(`${a.code}: "${a.label}" trùng "${b.label}"`);
      }
    }
  });
  return out;
}

const isTyping = (el) => !!el && (el.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName));

export class Keymap {
  constructor({ isOnFoot = () => false } = {}) {
    const bad = findKeyConflicts();
    if (bad.length) throw new Error('Bảng phím sai: ' + bad.join('; '));
    this.isOnFoot = isOnFoot;
    this.keys = {}; // trạng thái giữ phím, main.js đọc trực tiếp keys['KeyW']…
    this.downFns = new Map();
    this.upFns = new Map();
    this.byCode = new Map();
    for (const b of BINDINGS) {
      if (!b.action) continue;
      if (!this.byCode.has(b.code)) this.byCode.set(b.code, []);
      this.byCode.get(b.code).push(b);
    }
  }

  // Gắn xử lý cho 1 hành động: down chạy khi nhấn, up (tuỳ chọn) khi nhả. Mỗi hành động chỉ có 1 người xử lý.
  on(action, down, up = null) {
    if (!BINDINGS.some((b) => b.action === action)) throw new Error(`keymap.on: hành động lạ "${action}"`);
    if (this.downFns.has(action)) throw new Error(`keymap.on: "${action}" đã có người xử lý`);
    this.downFns.set(action, down);
    if (up) this.upFns.set(action, up);
  }

  held(code) { return !!this.keys[code]; }

  _find(code) {
    const list = this.byCode.get(code);
    if (!list) return null;
    const foot = this.isOnFoot();
    for (const b of list) if (b.where === 'any' || (b.where === 'foot') === foot) return b;
    return null;
  }

  handleDown(e) {
    const b = this._find(e.code);
    const fn = b && this.downFns.get(b.action);
    const skip = !fn || (b.noAlt && e.altKey) || (e.code === 'Tab' && isTyping(e.target));
    if (!skip && b.block === 'always') e.preventDefault();
    if (this.keys[e.code]) return; // lặp phím
    this.keys[e.code] = true;
    if (skip) return;
    if (b.block === 'press') e.preventDefault();
    fn(e);
  }

  handleUp(e) {
    this.keys[e.code] = false;
    const b = this._find(e.code);
    if (b) this.upFns.get(b.action)?.(e);
  }

  attach(target = window) {
    target.addEventListener('keydown', (e) => this.handleDown(e));
    target.addEventListener('keyup', (e) => this.handleUp(e));
  }
}
