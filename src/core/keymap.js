// =====================================================================================
// [PHASE 0.5] BẢNG PHÍM DUY NHẤT TOÀN GAME — không trùng phím, không đụng phím trình duyệt
// -------------------------------------------------------------------------------------
// Quy tắc (MASTER_PLAN v3.1, Phase 0.5 + Quy tắc 7):
//   1. Phím ĐANG CHẠY (owner: 'main.js') giữ nguyên 100%. main.js vẫn tự xử lý các phím này như cũ;
//      bảng dưới chỉ ghi lại để không ai lấy trùng. Test test/contracts/keymap_test.ts đối chiếu
//      bảng này với từng phím thật trong src/main.js, lệch là test báo lỗi.
//   2. Cấm dùng phím hệ thống trình duyệt: F1, F5, F6, F7, F10, F11, F12.
//   3. Phím MỚI chỉ gán vào ô trống thật (status: 'reserved'). Tính năng của Phase sau gọi
//      onKeyAction('tenHanhDong', { down, up }) để nhận phím; chưa ai nhận thì phím đó không làm gì
//      và cũng KHÔNG chặn hành vi mặc định của trình duyệt (game y hệt trước).
//
// preventDefault:
//   'always'          luôn chặn mặc định trình duyệt (vd F2)
//   'unlessAlt'       chặn, trừ khi đang giữ Alt (F4: Alt+F4 vẫn đóng cửa sổ)
//   'unlessEditable'  chặn, trừ khi đang gõ trong ô nhập / ô chọn (Tab, Backspace)
//   false             không chặn
// =====================================================================================

export const FORBIDDEN_BROWSER_KEYS = Object.freeze(['F1', 'F5', 'F6', 'F7', 'F10', 'F11', 'F12']);

const A = 'active';
const R = 'reserved';

/**
 * @typedef {{action:string, codes:string[], owner:string, status:'active'|'reserved',
 *            label:string, mode?:'press'|'hold', preventDefault?:false|'always'|'unlessAlt'|'unlessEditable'}} KeyBinding
 */

/** @type {ReadonlyArray<KeyBinding>} */
export const KEY_BINDINGS = Object.freeze([
  // ---------- Lái xe (main.js: vòng lặp đọc keys[] mỗi khung hình) ----------
  { action: 'throttle', codes: ['KeyW', 'ArrowUp'], owner: 'main.js', status: A, mode: 'hold', label: 'Ga — đi bộ: đi tới' },
  { action: 'brake', codes: ['KeyS', 'ArrowDown'], owner: 'main.js', status: A, mode: 'hold', label: 'Phanh — đi bộ: đi lùi' },
  { action: 'steerLeft', codes: ['KeyA', 'ArrowLeft'], owner: 'main.js', status: A, mode: 'hold', label: 'Đánh lái trái — đi bộ: sang trái' },
  { action: 'steerRight', codes: ['KeyD', 'ArrowRight'], owner: 'main.js', status: A, mode: 'hold', label: 'Đánh lái phải — đi bộ: sang phải' },
  { action: 'clutch', codes: ['ShiftLeft', 'ShiftRight'], owner: 'main.js', status: A, mode: 'hold', label: 'Đạp côn — đi bộ: chạy nhanh' },
  { action: 'shiftUp', codes: ['KeyE'], owner: 'main.js', status: A, label: 'Lên số' },
  { action: 'shiftDown', codes: ['KeyQ'], owner: 'main.js', status: A, label: 'Về số' },
  { action: 'parkingBrake', codes: ['Space'], owner: 'main.js', status: A, mode: 'hold', preventDefault: 'always', label: 'Phanh tay — đi bộ: nhảy' },
  { action: 'ignition', codes: ['KeyI'], owner: 'main.js', status: A, mode: 'hold', label: 'Giữ để đề nổ / tắt máy' },
  { action: 'horn', codes: ['KeyG'], owner: 'main.js', status: A, mode: 'hold', label: 'Còi' },
  { action: 'toggleTransmission', codes: ['KeyM'], owner: 'main.js', status: A, label: 'Đổi số sàn / tự động' },
  { action: 'toggleAutoClutch', codes: ['KeyU'], owner: 'main.js', status: A, label: 'Bật/tắt hỗ trợ côn' },
  { action: 'toggleSteerMode', codes: ['KeyK'], owner: 'main.js', status: A, label: 'Đổi kiểu vô lăng Real/Pad' },
  { action: 'toggleTcs', codes: ['KeyT'], owner: 'main.js', status: A, label: 'Bật/tắt TRC + VSC' },
  { action: 'toggleAbs', codes: ['KeyB'], owner: 'main.js', status: A, label: 'Bật/tắt ABS' },
  // ---------- Đèn & xi-nhan ----------
  { action: 'toggleHeadlight', codes: ['KeyL'], owner: 'main.js', status: A, label: 'Đèn cốt' },
  { action: 'toggleHighBeam', codes: ['KeyJ'], owner: 'main.js', status: A, label: 'Đèn pha' },
  { action: 'flashHighBeam', codes: ['KeyF'], owner: 'main.js', status: A, mode: 'hold', label: 'Nháy pha (giữ = sáng pha liên tục)' },
  { action: 'signalLeft', codes: ['KeyZ'], owner: 'main.js', status: A, label: 'Xi-nhan trái' },
  { action: 'signalRight', codes: ['KeyC'], owner: 'main.js', status: A, label: 'Xi-nhan phải' },
  { action: 'hazard', codes: ['KeyH'], owner: 'main.js', status: A, label: 'Đèn khẩn cấp' },
  // ---------- Camera & giao diện ----------
  { action: 'cameraCycle', codes: ['KeyV'], owner: 'main.js', status: A, label: 'Đổi góc nhìn — đi bộ: ngôi thứ nhất/thứ ba' },
  { action: 'lookLeft', codes: ['Comma'], owner: 'main.js', status: A, mode: 'hold', label: 'Ngoái nhìn trái — đi bộ: xoay camera' },
  { action: 'lookRight', codes: ['Period'], owner: 'main.js', status: A, mode: 'hold', label: 'Ngoái nhìn phải — đi bộ: xoay camera' },
  { action: 'fovDown', codes: ['BracketLeft'], owner: 'main.js', status: A, label: 'Giảm FOV 5°' },
  { action: 'fovUp', codes: ['BracketRight'], owner: 'main.js', status: A, label: 'Tăng FOV 5°' },
  { action: 'toggleOnFoot', codes: ['KeyP'], owner: 'main.js', status: A, label: 'Xuống xe đi bộ / lên xe' },
  { action: 'cinemaMode', codes: ['KeyO'], owner: 'main.js', status: A, label: 'Chế độ ảnh điện ảnh' },
  { action: 'exitCinema', codes: ['Escape'], owner: 'main.js', status: A, label: 'Thoát chế độ ảnh (chỉ khi đang bật)' },
  { action: 'toggleCockpitHud', codes: ['KeyN'], owner: 'main.js', status: A, label: 'Ẩn/hiện bảng đồng hồ phụ' },
  { action: 'resetCar', codes: ['KeyR'], owner: 'main.js', status: A, label: 'Đặt lại xe' },
  { action: 'help', codes: ['Slash'], owner: 'main.js', status: A, preventDefault: 'always', label: 'Bảng hướng dẫn (tạm dừng game)' },
  { action: 'perfPanel', codes: ['F3'], owner: 'main.js', status: A, preventDefault: 'always', label: 'Bảng hiệu năng' },
  // ---------- Dịch chuyển nhanh ----------
  { action: 'teleportNhaTrang', codes: ['Digit1'], owner: 'main.js', status: A, label: 'Trần Phú – Tháp Trầm Hương' },
  { action: 'teleportPass', codes: ['Digit2'], owner: 'main.js', status: A, label: 'Đèo Khánh Lê' },
  { action: 'teleportDalat', codes: ['Digit3'], owner: 'main.js', status: A, label: 'Đà Lạt' },
  { action: 'teleportHanoi', codes: ['Digit4'], owner: 'main.js', status: A, label: 'Hà Nội' },
  { action: 'teleportGa', codes: ['Digit5'], owner: 'main.js', status: A, label: 'Ga Nha Trang' },
  { action: 'teleportHaQuang2', codes: ['Digit6'], owner: 'main.js', status: A, label: 'KĐT Hà Quang 2' },

  // ---------- Ô GIỮ CHỖ cho các Phase sau (chưa làm gì cho tới khi có tính năng nhận) ----------
  { action: 'infotainmentTab', codes: ['F2'], owner: 'phase-4', status: R, preventDefault: 'always', label: 'Chuyển tab màn hình taplo' },
  { action: 'seatMirrorAdjust', codes: ['F4'], owner: 'phase-4', status: R, preventDefault: 'unlessAlt', label: 'Chỉnh ghế & gương' },
  { action: 'wipers', codes: ['KeyX'], owner: 'phase-4', status: R, label: 'Cần gạt mưa (4 nấc)' },
  { action: 'windowToggle', codes: ['KeyY'], owner: 'phase-4', status: R, label: 'Hạ / nâng kính cửa sổ' },
  { action: 'garage', codes: ['Tab'], owner: 'phase-3', status: R, preventDefault: 'unlessEditable', label: 'Mở nhanh Garage đổi xe' },
  { action: 'teleportHonBa', codes: ['Digit7'], owner: 'phase-6b', status: R, label: 'Dịch chuyển Hòn Bà' },
  { action: 'rewind', codes: ['Backspace'], owner: 'phase-11', status: R, mode: 'hold', preventDefault: 'unlessEditable', label: 'Giữ để tua lại (60 s)' },
  { action: 'replay', codes: ['F8'], owner: 'phase-11', status: R, preventDefault: 'always', label: 'Mở trình Replay' },
]);

/**
 * Tay cầm (chuẩn Xbox, Gamepad API "standard"). CHỈ ĐỂ TRA CỨU khi chọn nút cho tính năng mới —
 * nguồn thật vẫn là src/gamepad.js (RobloxGamepadController), Phase 0.5 không đổi tay cầm.
 * Kiểu 1 / Kiểu 2: giữ View + chạm Y để đổi.
 */
export const GAMEPAD_BUTTONS = Object.freeze([
  { index: 0, name: 'A', layout1: 'Chạm: đổi góc nhìn · giữ 1 s: TRC+VSC', layout2: 'Như kiểu 1' },
  { index: 1, name: 'B', layout1: 'Đèn (chạm/chạm đôi/giữ)', layout2: 'Lên số' },
  { index: 2, name: 'X', layout1: 'Giữ 1 s: số sàn ↔ tự động', layout2: 'Về số' },
  { index: 3, name: 'Y', layout1: 'Chạm: hướng dẫn · giữ 0,5 s: hỗ trợ côn', layout2: 'Như kiểu 1' },
  { index: 4, name: 'LB', layout1: 'Về số', layout2: 'Xi-nhan trái' },
  { index: 5, name: 'RB', layout1: 'Lên số', layout2: 'Xi-nhan phải' },
  { index: 6, name: 'LT', layout1: 'Phanh', layout2: 'Phanh' },
  { index: 7, name: 'RT', layout1: 'Ga', layout2: 'Ga' },
  { index: 8, name: 'View', layout1: 'Chạm: ngoái nhìn sau · giữ 1 s: đặt lại xe', layout2: 'Như kiểu 1' },
  { index: 9, name: 'Menu', layout1: 'Đèn khẩn cấp', layout2: 'Đèn khẩn cấp' },
  { index: 10, name: 'L3', layout1: 'Còi', layout2: 'Còi' },
  { index: 11, name: 'R3', layout1: '(trống)', layout2: '(trống)' },
  { index: 12, name: 'D-pad ↑', layout1: 'Giữ: đề nổ / tắt máy', layout2: 'Như kiểu 1' },
  { index: 13, name: 'D-pad ↓', layout1: 'Phanh tay', layout2: 'Phanh tay' },
  { index: 14, name: 'D-pad ←', layout1: 'Xi-nhan trái', layout2: 'Giữ 1 s: số sàn ↔ tự động' },
  { index: 15, name: 'D-pad →', layout1: 'Xi-nhan phải', layout2: 'Đèn' },
]);

// ---------- Tra cứu nhanh ----------
/** @type {Map<string, KeyBinding>} */
const CODE_TO_BINDING = new Map();
/** @type {Map<string, KeyBinding>} */
const ACTION_TO_BINDING = new Map();
for (const b of KEY_BINDINGS) {
  ACTION_TO_BINDING.set(b.action, b);
  for (const c of b.codes) if (!CODE_TO_BINDING.has(c)) CODE_TO_BINDING.set(c, b);
}

export function bindingForCode(code) {
  return CODE_TO_BINDING.get(code) || null;
}

export function bindingForAction(action) {
  return ACTION_TO_BINDING.get(action) || null;
}

/** Trả về danh sách lỗi của bảng phím (rỗng = hợp lệ). */
export function validateKeymap(bindings = KEY_BINDINGS) {
  const problems = [];
  const seenCode = new Map();
  const seenAction = new Set();
  for (const b of bindings) {
    if (!b.action || !Array.isArray(b.codes) || b.codes.length === 0) {
      problems.push(`Dòng thiếu action/codes: ${JSON.stringify(b)}`);
      continue;
    }
    if (seenAction.has(b.action)) problems.push(`Trùng tên hành động "${b.action}"`);
    seenAction.add(b.action);
    if (b.status !== A && b.status !== R) problems.push(`"${b.action}" có status lạ: ${b.status}`);
    for (const c of b.codes) {
      if (FORBIDDEN_BROWSER_KEYS.includes(c)) problems.push(`"${b.action}" dùng phím trình duyệt bị cấm ${c}`);
      if (seenCode.has(c)) problems.push(`Phím ${c} bị gán 2 lần: "${seenCode.get(c)}" và "${b.action}"`);
      else seenCode.set(c, b.action);
    }
  }
  return problems;
}

{
  const problems = validateKeymap();
  if (problems.length) console.error('[keymap] Bảng phím có lỗi:\n- ' + problems.join('\n- '));
}

// ---------- Nhận phím cho tính năng mới ----------
/** @type {Map<string, {down?:Function, up?:Function}>} */
const handlers = new Map();
const heldByFeature = new Set();

/**
 * Tính năng của Phase sau nhận một hành động trong bảng (chỉ ô 'reserved', hoặc hành động mới
 * đã thêm vào bảng). Không được nhận phím của main.js (cấm sửa phím cũ đang chạy).
 * Trả về hàm gỡ.
 */
export function onKeyAction(action, { down, up } = {}) {
  const b = ACTION_TO_BINDING.get(action);
  if (!b) throw new Error(`[keymap] Chưa có hành động "${action}" trong KEY_BINDINGS — thêm vào bảng trước`);
  if (b.owner === 'main.js') throw new Error(`[keymap] "${action}" là phím đang chạy của main.js, không được nhận lại`);
  if (handlers.has(action)) throw new Error(`[keymap] "${action}" đã có tính năng khác nhận`);
  handlers.set(action, { down, up });
  return () => handlers.delete(action);
}

function isEditableTarget(t) {
  if (!t || typeof t !== 'object') return false;
  const tag = (t.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!t.isContentEditable;
}

function shouldPreventDefault(b, e) {
  const p = b.preventDefault;
  if (!p) return false;
  if (p === 'unlessAlt') return !e.altKey;
  if (p === 'unlessEditable') return !isEditableTarget(e.target);
  return true;
}

/**
 * Gọi ở đầu trình nghe keydown của main.js. Trả về true nếu phím đã được một tính năng nhận
 * (main.js bỏ qua phím đó). Không có tính năng nào nhận → trả false, không chặn gì.
 */
export function featureKeyDown(e) {
  if (handlers.size === 0) return false;
  const b = CODE_TO_BINDING.get(e.code);
  if (!b || b.owner === 'main.js') return false;
  const h = handlers.get(b.action);
  if (!h) return false;
  if (b.preventDefault === 'unlessEditable' && isEditableTarget(e.target)) return false;
  if (b.preventDefault === 'unlessAlt' && e.altKey) return false;
  if (shouldPreventDefault(b, e)) e.preventDefault();
  if (e.repeat || heldByFeature.has(e.code)) return true;
  heldByFeature.add(e.code);
  try {
    h.down?.(e);
  } catch (err) {
    console.error(`[keymap] Lỗi khi xử lý phím "${b.action}":`, err);
  }
  return true;
}

/** Gọi ở đầu trình nghe keyup của main.js. */
export function featureKeyUp(e) {
  if (!heldByFeature.has(e.code)) return false;
  heldByFeature.delete(e.code);
  const b = CODE_TO_BINDING.get(e.code);
  const h = b && handlers.get(b.action);
  try {
    h?.up?.(e);
  } catch (err) {
    console.error(`[keymap] Lỗi khi nhả phím "${b?.action}":`, err);
  }
  return true;
}
