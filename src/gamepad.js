// Exact 1:1 Port of Roblox Studio CarClient.client.lua Gamepad Controls & Haptics
// Standard W3C Gamepad Mapping (Xbox / PlayStation DualSense / XInput):
//   RT (btn 7): Throttle | LT (btn 6): Brake | Left Stick X (axis 0): Steer | L3 (btn 10): Horn
//   Right Stick (axes 2,3): Pull Down (<=35 deg, starting from centre) = Clutch (latched!), Left/Right = Look with Mirror Detents (38/56 deg), Push Up = Look Back (-172 deg)
//   Kiểu nút 1 (mặc định): RB (btn 5) / LB (btn 4) = Lên / Về số, RB + LB cùng lúc = về N
//   Kiểu nút 2 (số ở nút mặt, như Forza): B (btn 1) / X (btn 2) = Lên / Về số, B + X cùng lúc = về N;
//     LB / RB = xi-nhan trái / phải (LB + RB = khẩn cấp), đèn ở D-pad →, giữ D-pad ← 1 giây = Số sàn <-> Tự động.
//     Đổi kiểu: giữ View rồi chạm Y.
//     Kiểu 2 số sàn (tắt hỗ trợ côn): đang chạy thì côn tự nhấp lúc sang số; dừng xe thì côn giữ tới khi kéo cần phải thay.
//   D-pad Down (btn 13): Parking Brake (dưới ~10 km/h: bấm = kéo/nhả; nhanh hơn: chỉ phanh khi đang giữ)
//   Hold D-pad Up (btn 12): Ignition Start/Stop (Manual: clutch in)
//   Menu (btn 9): chạm = đèn khẩn cấp (cả hai kiểu)
//   D-pad Left/Right (btn 14/15, kiểu 1): chạm = xi-nhan nháy 3 lần (chuyển làn), giữ 0,3 s = xi-nhan giữ luôn (tự tắt khi trả lái),
//     bấm cả trái + phải = đèn khẩn cấp (Hazard)
//   Bấm D-pad bằng ngón cái trái: nếu cần trái bật về giữa đúng lúc đó thì giữ nguyên góc lái (không tự trả lái)
//   A (btn 0): Tap = Camera, Hold 1.0s = TCS
//   Nút đèn (B ở kiểu 1, D-pad → ở kiểu 2): chạm = bật/tắt đèn, giữ 0,4 s = pha, chạm hai lần (giữ lần hai) = nháy pha suốt lúc giữ
//   X (btn 2, kiểu 1): Hold 1.0s = Manual <-> Auto
//   Y (btn 3): Tap = Help/Pause, Hold 0.5s = Auto-Clutch toggle
//   View/Select (btn 8): Tap = ngoái nhìn sau (số lùi: giữ nguyên; số tiến: 1,2 s), Hold 1.0s = Reset Car
//   Giữ View rồi chạm D-pad ↑ = đổi nấc gạt mưa; giữ View rồi chạm D-pad ↓ = hạ/nâng kính
//     (lúc đó View không tính là chạm/giữ, D-pad không đề máy / không kéo phanh tay)
//   Vô lăng (cơ bản, không phản lực): chọn/dò trục trong bảng "Chỉnh tay cầm / vô lăng" (features/gamepad_settings.js)
//   R3 (btn 11): Intentionally Unbound (prevents accidental press while pulling right stick for clutch!)

const LOOK_MAX_DEG = 110;

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

// Cấu hình tay cầm: bảng chỉnh (features/gamepad_settings.js) ghi vào đây, các hàm bên dưới đọc từ đây.
export const PAD_DEFAULTS = Object.freeze({
  stickDeadzone: 0.05, // vùng chết cần trái
  stickCurve: 1.12, // độ cong cần trái
  steerSens: 1, // độ nhạy lái
  triggerDeadzone: 0.04, // vùng chết cò
  triggerFull: 0.97, // cò tới đây là hết
  brakeGamma: 2.3, // độ cong phanh
  brakeLinear: 0.1, // phần thẳng ở đầu cò phanh
  throttleGamma: 1.3, // độ cong ga
  rumble: 1, // độ mạnh rung (0–1,5)
  triggerRumble: true, // rung ở cò (nếu tay cầm có)
});
export const PAD = {
  ...PAD_DEFAULTS,
  device: 'auto', // 'auto' | 'pad' | 'wheel'
  wheel: {
    range: 900, // góc quay của vô lăng thật, độ
    steer: { axis: 0, invert: false },
    throttle: { axis: -1, invert: false, rest: 1, full: -1 },
    brake: { axis: -1, invert: false, rest: 1, full: -1 },
    clutch: { axis: -1, invert: false, rest: 1, full: -1 },
  },
};

const WHEEL_RE = /wheel|vô lăng|driving force|g2[579]\b|g92[03]|fanatec|thrustmaster (?!.*(eswap|dual|gamepad))|moza|simagic/i;
export function isWheelPad(gp) {
  if (!gp) return false;
  return PAD.device === 'wheel' || (PAD.device === 'auto' && WHEEL_RE.test(gp.id || ''));
}

export function triggerValue(v) {
  if (v <= PAD.triggerDeadzone) return 0;
  return clamp((v - PAD.triggerDeadzone) / (PAD.triggerFull - PAD.triggerDeadzone), 0, 1);
}

export function throttleCurve(r) {
  return Math.pow(r, PAD.throttleGamma);
}

// Vô lăng thật -> góc bánh trước (rad, + = trái). x: trục -1..1 (+ = trái). Giữ đúng tỉ số lái của xe (Vios 15,2)
// quanh giữa; vô lăng quay được ít hơn vô lăng xe (~1050°) thì 1/4 cuối hành trình bù dần để vẫn đánh được hết lái.
export function wheelRoadAngle(x, rangeDeg, C) {
  const a = Math.min(1, Math.abs(x));
  const linear = (a * (rangeDeg / 2)) / C.steeringRatio; // độ ở bánh
  const extra = Math.max(0, C.maxSteerDeg - rangeDeg / 2 / C.steeringRatio);
  const u = clamp((a - 0.75) / 0.25, 0, 1);
  return Math.sign(x) * Math.min(C.maxSteerDeg, linear + extra * u * u) * (Math.PI / 180);
}

// [SỬA tay cầm] Cò có lò xo nhẹ và hành trình ngắn hơn bàn đạp thật, nên cho đường cong:
// phanh mũ 2,2 (bóp nửa cò ≈ 0,3 g như đạp nhẹ phanh thật — đo trong bài thử, mũ 1,7 cho 0,41 g), ga mũ 1,3.
// [SỬA tay cầm vòng 2] thêm một phần thẳng nhỏ ở đầu cò: bóp nhẹ 20% đã rà phanh ~0,1 g (trước ~0,08 g), nửa cò vẫn ≈ 0,3 g
export function brakeCurve(r) {
  return clamp(Math.pow(r, PAD.brakeGamma) + PAD.brakeLinear * r * (1 - r) * (1 - r), 0, 1);
}

// [SỬA tay cầm] Cần phải -> bàn đạp côn: đoạn giữa (vùng côn bắt) được kéo giãn ra cho dễ giữ côn.
//   cần 0–0,2 -> côn 0–0,25 | cần 0,2–0,85 -> côn 0,25–0,70 (gồm cả vùng bắt 0,28–0,68) | cần 0,85–1 -> côn 0,70–1
function clutchMap(s) {
  if (s <= 0) return 0;
  if (s < 0.2) return s * 1.25;
  if (s < 0.85) return 0.25 + ((s - 0.2) / 0.65) * 0.45;
  return clamp(0.7 + ((s - 0.85) / 0.15) * 0.3, 0, 1);
}

const CLUTCH_CONE_DEG = 35; // [SỬA tay cầm vòng 5] 28° -> 35°: kéo cần xuống hơi lệch vẫn nhận côn

export function stickValue(x) {
  const m = Math.abs(x);
  if (m <= PAD.stickDeadzone) return 0;
  const t = clamp((m - PAD.stickDeadzone) / (1 - PAD.stickDeadzone), 0, 1);
  let v = Math.pow(t, PAD.stickCurve);
  // độ nhạy: > 1 nhân thẳng; < 1 giảm ở đoạn giữa nhưng đẩy hết cần vẫn đánh được hết lái
  const k = PAD.steerSens;
  if (k !== 1) v = k > 1 ? Math.min(1, v * k) : k * v + (1 - k) * v * v * v * v;
  return Math.sign(x) * v;
}

// [SỬA chân thật] Vô lăng ảo (tay cầm + bàn phím), tách thành lớp thuần để thử nghiệm được.
//  - Bỏ giới hạn GÓC lái theo tốc độ (trước: góc tối đa = 34,5°/(1 + 0,18·(v−6)), ~7° ở 100 km/h; xe thật không có).
//    Góc đó nay chỉ là "vùng lái mịn": cần trái 0–85% vẫn cho góc y như trước (giữ độ nhạy đã chỉnh), 85–98% cần
//    là vùng đánh lái lớn, lên tới hết lái 34,5°.
//  - Thay bằng giới hạn TỐC ĐỘ QUAY: trong vùng mịn nhanh như trước (0,30 s tới mép vùng ở tốc độ cao); qua khỏi vùng
//    mịn bánh quay chậm hơn (~19°/s bánh ≈ 285°/s vô lăng ở 100 km/h) -> giật cần không bị quá lái, nhưng giữ hết cần
//    đủ lâu (tránh vật cản khẩn cấp) vẫn đánh lái lớn được.
//  - Buông cần / buông phím: vô lăng tự về theo mô-men tự cân bằng của lốp (car.steerTorqueCol từ physics.js): chạy nhanh,
//    đang cua thì về mạnh; đứng yên không về; bánh trước trượt (SAT tụt) thì về yếu hẳn; xe văng đuôi thì vô lăng tự
//    xoay theo hướng bánh đang lăn (tự bẻ lái ngược) như xe thật buông tay.
const DEG = Math.PI / 180;
const STEER_KNEE = 0.78; // cần (sau đường cong cần) tới đây là hết vùng lái mịn
const STEER_KNEE_END = 0.98; // cần từ đây trở lên = hết lái (bỏ 2% mép cho cần mòn)

export class SteerController {
  // cản của trục lái + mô-tơ trợ lực khi buông tay (Nm ở trục lái cho mỗi rad/s ở bánh): RET_DAMP0 + RET_DAMP_V·v —
  // trợ lực điện thật tăng cản theo tốc độ cho vô lăng khỏi lắc khi buông tay ở tốc độ cao (ước tính)
  static RET_DAMP0 = 2.6;
  static RET_DAMP_V = 1.35;
  static RET_MAX = 1.8; // rad/s bánh: tự về nhanh nhất khi buông cần/phím

  constructor() {
    this.angle = 0; // rad ở bánh, + = trái
    this.lastSrc = 'kb'; // lần cuối đánh lái bằng gì ('pad' / 'kb')
    this.wheelFrac = 0; // góc hiện tại quy ra độ đẩy cần (cho giữ góc lái khi bấm D-pad)
  }

  // góc biên vùng lái mịn (rad): giảm dần theo tốc độ để nửa–3/4 cần khớp vùng bám đỉnh, dễ kiểm soát
  static fineRad(C, v) {
    return (C.maxSteerDeg * DEG) / (1 + Math.max(0, v - 7) * 0.15);
  }

  // tốc độ quay bánh tối đa ngoài vùng lái mịn (rad/s ở bánh): 1,10 (~63°/s) ở 22 km/h -> 0,52 (~30°/s) ở 120 km/h
  static extRate(v) {
    return 1.1 + (0.52 - 1.1) * clamp((v - 6) / 27.3, 0, 1);
  }

  // độ đẩy cần (đã qua đường cong cần, -1..1) -> góc bánh mục tiêu
  static mapStick(s, fine, full) {
    const a = Math.min(1, Math.abs(s));
    const sg = Math.sign(s);
    if (a <= STEER_KNEE) return sg * Math.min(a * fine, full);
    const u = clamp((a - STEER_KNEE) / (STEER_KNEE_END - STEER_KNEE), 0, 1);
    // nối trơn (cùng độ dốc) với vùng mịn, rồi tăng dần tới hết lái ở 98% cần
    return sg * (STEER_KNEE * fine + (STEER_KNEE_END - STEER_KNEE) * fine * u + Math.max(0, full - STEER_KNEE_END * fine) * u * u);
  }

  // ngược lại: góc bánh -> độ đẩy cần tương ứng
  static unmapStick(ang, fine, full) {
    const a = Math.abs(ang);
    if (fine <= 0) return 0;
    if (a <= STEER_KNEE * fine) return ang / fine;
    let lo = STEER_KNEE, hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (SteerController.mapStick(mid, fine, full) < a) lo = mid; else hi = mid;
    }
    return Math.sign(ang) * (lo + hi) / 2;
  }

  // vô lăng thật: đặt thẳng góc bánh (rad, + = trái), không qua giới hạn tốc độ của vô lăng ảo
  setDirect(car, ang) {
    const full = car.C.maxSteerDeg * DEG;
    this.angle = clamp(ang, -full, full);
    this.lastSrc = 'pad';
    this.wheelFrac = SteerController.unmapStick(this.angle, SteerController.fineRad(car.C, Math.abs(car.speedMS || 0)), full);
    return this.angle;
  }

  // dt: giây; cmd: lệnh lái đã chọn (tay cầm hoặc phím, + = trái); kbCmd: phím; mode: 'Pad' | 'Real'
  step(dt, car, cmd, kbCmd, mode = 'Pad') {
    const C = car.C;
    const v = Math.abs(car.speedMS || 0);
    const full = C.maxSteerDeg * DEG;
    const fine = SteerController.fineRad(C, v);
    const ext = SteerController.extRate(v);
    let a = this.angle;
    if (cmd !== 0) this.lastSrc = cmd === kbCmd && kbCmd !== 0 ? 'kb' : 'pad';
    // tiến về target, tốc độ rateIn khi còn trong vùng mịn, rateExt khi đã ra ngoài (không vọt qua mép vùng trong một khung)
    const moveOut = (target, rateIn, rateExt) => {
      const dir = Math.sign(target - a);
      let step = rateExt * dt;
      if (Math.abs(a) < fine) {
        // phần thời gian còn trong vùng mịn đi nhanh, phần còn lại (đã qua mép vùng) đi chậm
        const tIn = (fine - Math.abs(a)) / rateIn;
        step = tIn >= dt ? rateIn * dt : (fine - Math.abs(a)) + rateExt * (dt - tIn);
      }
      return a + dir * Math.min(Math.abs(target - a), step);
    };
    if (mode === 'Pad' && cmd !== 0) {
      const target = this.lastSrc === 'pad' ? SteerController.mapStick(cmd, fine, full) : Math.sign(cmd) * full;
      const outward = a === 0 || (Math.sign(target - a) === Math.sign(a) && Math.sign(target) === Math.sign(a));
      if (this.lastSrc === 'pad') {
        // thời gian đi từ giữa tới mép vùng mịn: đứng yên 0,36 s, ~21 km/h 0,26 s, từ ~72 km/h 0,14 s
        const k = clamp((v - 6) / 14, 0, 1);
        const kLow = clamp((v - 2.8) / 3.2, 0, 1);
        const T = v < 6 ? 0.36 + (0.26 - 0.36) * kLow : 0.26 + (0.14 - 0.26) * k;
        if (outward) a = moveOut(target, fine / T, ext);
        else a += Math.sign(target - a) * Math.min(Math.abs(target - a), (Math.max(fine, Math.min(full, Math.abs(a))) / T) * dt);
      } else {
        // [giữ từ SỬA vòng kiểm tra 5] phím A/D: 1,0 rad/s, chậm dần trên ~30 km/h; ra ngoài vùng mịn chậm hơn nữa
        // (giữ A lâu ở tốc độ cao không còn bị chặn ở ~7°, mà xoay tiếp chậm: chạm/nhịp phím để cua mượt)
        const kb = 1.0 / (1 + Math.max(0, v - 8) * 0.10);
        if (outward) a = moveOut(target, kb, Math.min(kb, ext) * 0.6);
        else a += Math.sign(target - a) * Math.min(Math.abs(target - a), kb * Math.max(1, Math.abs(a) / fine) * dt);
      }
    } else if (mode !== 'Pad' && cmd !== 0) {
      // Vô lăng XOAY (phím K): giữ = xoay 1,55 rad/s (theo độ đẩy cần), ngoài vùng mịn chậm lại như trên; tới hết lái
      const r = Math.abs(a) < fine || Math.sign(cmd) !== Math.sign(a) ? 1.55 : Math.min(1.55, ext);
      a = clamp(a + cmd * r * dt, -full, full);
    } else {
      // Buông tay: vô lăng tự quay về góc mà mô-men tự cân bằng bằng 0, nhanh chậm theo độ lớn mô-men (chia cho cản trục lái).
      // Bước bị chặn không vượt qua điểm cân bằng (ổn định cả khi khung hình dài).
      // Mô-men tính theo góc thanh răng (trễ sau vô lăng ~0,06 s), nên điểm cân bằng cũng lấy theo góc thanh răng.
      const col = car.steerTorqueCol || 0;
      const stiff = car.steerTorqueStiff || 0;
      if (stiff > 1e-3 && v > 0.3) {
        const free = (car.rackAngle ?? a) + col / stiff; // mô-men = −độ cứng × (góc − góc cân bằng)
        const damp = SteerController.RET_DAMP0 + SteerController.RET_DAMP_V * v;
        const rate = Math.min(Math.abs(col) / damp, SteerController.RET_MAX);
        a += Math.sign(free - a) * Math.min(Math.abs(free - a), rate * dt);
      }
      // bàn phím không giữ được góc giữa: đứng yên / chạy chậm buông phím vô lăng vẫn trả về như trước (1,45 rad/s), chạy
      // nhanh thì thêm ít nhất ~34°/s ở bánh cho cú chạm phím 0,1 s ở 100 km/h vẫn chỉ dạt nhẹ như chuyển làn
      if (this.lastSrc === 'kb' && mode === 'Pad') {
        const floor = (1.45 * clamp(1 - v / 8, 0, 1) + 0.6) * dt;
        a -= Math.sign(a) * Math.min(Math.abs(a), floor);
      } else if (this.lastSrc === 'pad' && mode === 'Pad' && v > 0.5) {
        // Tay cầm: đứng yên vẫn giữ nguyên góc lái như xe thật; khi xe đang lăn thì thêm sàn tự trả nhẹ
        // (và hỗ trợ khi lốp trượt nặng mất SAT) để thoát cua chậm / hết lết tốc độ cao không bị treo vô lăng.
        const rollIn = clamp((v - 0.5) / 2.5, 0, 1);
        const base = (0.45 + 0.35 * clamp(v / 20, 0, 1)) * rollIn;
        const pull = base * clamp(Math.abs(a) / (15 * DEG), 0.25, 1.4);
        const plowBoost = (car.satDrop || 0) > 0.3 ? (car.satDrop - 0.3) * 1.1 * rollIn : 0;
        a -= Math.sign(a) * Math.min(Math.abs(a), (pull + plowBoost) * dt);
      }
      if (Math.abs(a) < 2e-4 && v > 1) a = 0;
    }
    this.angle = clamp(a, -full, full);
    this.wheelFrac = SteerController.unmapStick(this.angle, fine, full);
    return this.angle;
  }
}

export class RobloxGamepadController {
  constructor(actions) {
    this.actions = actions; // callbacks: shiftUp, shiftDown, shiftNeutral, parkingBrakePress/Release, latchTurnSignal, cancelSignalLatch, toggleCam, toggleTCS, toggleHeadlight, toggleABS, toggleTrans, toggleHelp, toggleAutoClutch, resetCar, setTurnSignal, playClick, say
    this.connected = false;
    this.activeIndex = -1;
    this.padName = '';

    // Exact Roblox latch & hold states
    this.stickClutchLatched = false;
    this.stickClutchArmed = true; // chỉ cho vào côn khi cần phải xuất phát từ giữa đi thẳng xuống
    this.rearLookLatched = false;
    this.shiftPending = 0; // [MỚI] +1/-1: chờ ~60 ms xem có bấm thêm nút kia (LB+RB = về N) không
    this.shiftPendingT = 0;
    this.shiftComboLock = false;
    this.bDownT = -1; // [MỚI] nút B: giữ = pha, chạm hai lần = nháy pha
    this.bHoldFired = false;
    this.bConsumed = false;
    this.bTapWait = -1;
    this.dpadHoldDir = 0; // -1 left, +1 right, 0 none
    this.dpadHoldTime = 0;
    this.dpadHazardFired = false;
    this.dpadLatchFired = false; // [MỚI vòng 2] giữ 0,3 s = xi-nhan giữ luôn
    this.flashHeld = false; // [MỚI vòng 2] nháy pha sáng suốt lúc giữ nút
    this.t = 0; // đồng hồ riêng của tay cầm (giây)
    // [MỚI vòng 2] giữ góc lái khi ngón cái trái rời cần để bấm D-pad
    this.prevSteer = 0;
    this.snapT = -1; this.snapVal = 0; // lúc cần trái vừa bật về giữa
    this.lastDpadPressT = -10;
    this.steerHold = null; this.steerHoldUntil = Infinity;
    // [SỬA tay cầm vòng 3] lịch sử cần trái ~0,1 s (theo thời gian, không theo khung hình) + giữ góc lái êm
    this.steerHist = []; // { t, s }
    this.steerHoldFrom = 0; this.steerHoldT = 1; // dịch dần từ góc đang có về góc giữ trong 0,1 s
    this.wheelFrac = 0; // main.js ghi: góc vô lăng hiện tại / góc tối đa (cùng dấu với steer)
    this.shiftQueue = 0; // [vòng 3] lần bấm thêm cùng chiều khi lần trước chưa chạy xong
    this.shiftClutchMax = 0; // [vòng 3] côn lớn nhất từ khung trước lúc bấm tới lúc sang số
    this.prevClutchOut = 0;
    this.dipT = -1; this.dipHold = false; this.dipLevel = 0; // [vòng 3] kiểu 2: tự nhấp côn khi sang số
    this.dipRelease = 0.3; // [vòng 4] thời gian tự nhả côn (về số làm máy vọt lên nhiều thì nhả chậm hơn)
    this.dipThrT = 0; this.dipHintShown = false; // [vòng 4] nhắc khi côn đang được giữ mà bóp ga
    this.liftWait = 0; this.clutchHist = []; // [vòng 5] kiểu 2: ngón cái nhấc khỏi cần côn để bấm B/X
    this.prevRAng = null; // [vòng 6] góc cần phải khung trước (đo tốc độ quét cần)
    this.lastShiftPressT = -10; this.lastShiftDir = 0; // [vòng 6] kiểu 2: B rồi X bằng một ngón (cách nhau tới 0,2 s) = về N
    this.rearGlanceT = 0; // [vòng 3] chạm View ở số tiến: ngoái nhìn sau một lúc
    this.clutchDownZoneT = 0; // [MỚI vòng 2] cần phải nằm trong vùng côn bao lâu (để nhận côn cả khi đi vòng từ góc nhìn gương)
    // [MỚI vòng 2] kiểu nút: 1 = số ở RB/LB (mặc định), 2 = số ở B/X (như Forza)
    this.layout = 1;
    try { if (globalThis.localStorage?.getItem('vios.padLayout') === '2') this.layout = 2; } catch (_) {}

    this.prevBtns = new Array(20).fill(false);
    this.holds = {}; // btnIndex -> { t, fired, hinted }

    // Smooth critically damped head-look spring (k = 175, exact from CarClient.client.lua)
    this.lookYaw = 0;
    this.lookYawVel = 0;

    // Haptics rate limiter
    this._hapticTimer = 0;
    // tổ hợp View + D-pad: nút D-pad đang thuộc tổ hợp thì bỏ việc gốc tới khi thả
    this.viewCombo = { 12: false, 13: false };
    this.viewUsed = false;
    // vô lăng: trục bàn đạp đã từng báo giá trị khác 0 chưa (trước đó trình duyệt báo 0 -> tưởng đạp nửa chừng)
    this.axisSeen = [];

    window.addEventListener('gamepadconnected', (e) => {
      this.activeIndex = e.gamepad.index;
      this.connected = true;
      this.padName = e.gamepad.id;
      this.actions.onConnect?.(e.gamepad);
    });

    window.addEventListener('gamepaddisconnected', (e) => {
      if (e.gamepad.index === this.activeIndex) {
        this.activeIndex = -1;
        this.connected = false;
        this.stickClutchLatched = false;
        this.actions.onDisconnect?.();
      }
    });
  }

  // Pick the active real gamepad (filters out virtual/empty pads)
  getActiveGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    if (this.activeIndex >= 0 && pads[this.activeIndex] && pads[this.activeIndex].connected) {
      return pads[this.activeIndex];
    }
    for (const gp of pads) {
      if (gp && gp.connected && gp.buttons.length >= 12) {
        this.activeIndex = gp.index;
        this.connected = true;
        this.padName = gp.id;
        return gp;
      }
    }
    this.connected = false;
    return null;
  }

  poll(dt, car) {
    const gp = this.getActiveGamepad();
    const out = {
      connected: false,
      throttle: 0,
      brake: 0,
      brakeRaw: 0, // vị trí cò phanh thật (trước khi uốn cong) — dùng để nhận biết bóp phanh gấp
      clutch: 0,
      steer: 0,
      ignitionHeld: false,
      horn: false,
      targetLookYaw: null, // degrees, null if neutral
    };

    // Auto-clear rear look latch when shifting into forward gear (exact CarClient line 1006)
    if (
      this.rearLookLatched &&
      ((car.transmission === 'Manual' && car.gear >= 1) ||
        (car.transmission === 'Auto' && car.selector === 'D'))
    ) {
      this.rearLookLatched = false;
    }

    if (!gp) {
      this.stickClutchLatched = false;
      if (this.rearLookLatched) out.targetLookYaw = -172;
      this.rearGlanceT = 0;
      return out;
    }

    out.connected = true;
    this.t += dt;
    this._lastDt = dt;
    const btns = gp.buttons;
    const isDown = (i) => !!(btns[i] && (btns[i].pressed || btns[i].value > 0.5));
    const val = (i) => (btns[i] ? btns[i].value : 0);

    // Bảng chọn đang mở (garage): D-pad, A, B điều khiển bảng; xe chỉ còn nhận phanh
    if (this.menu) {
      for (const i of [0, 1, 3, 12, 13, 14, 15]) if (isDown(i) && !this.prevBtns[i]) { this.actions.playClick?.(true); this.menu?.(i); }
      out.brakeRaw = triggerValue(val(6)); out.brake = brakeCurve(out.brakeRaw);
      this.holds = {}; this.viewUsed = false;
      for (let i = 0; i < Math.min(btns.length, 20); i++) this.prevBtns[i] = isDown(i);
      return out;
    }

    // Giữ View + D-pad →: chạm = mở xem lại, giữ = tua lại tới khi buông
    if (this.rewindT == null && isDown(8) && isDown(15) && !this.prevBtns[15]) this.rewindT = 0;
    if (this.rewindT != null) {
      const before = this.rewindT; this.viewUsed = true;
      if (isDown(15)) { this.rewindT += dt; if (before < 0.3 && this.rewindT >= 0.3) this.actions.rewind?.(true); }
      else { this.rewindT = null; if (before >= 0.3) this.actions.rewind?.(false); else this.actions.replay?.(); }
      this.holds = {};
      for (let i = 0; i < Math.min(btns.length, 20); i++) this.prevBtns[i] = isDown(i);
      return out;
    }

    // 0. Giữ View + chạm D-pad ← = chọn xe, D-pad ↑ = gạt mưa, D-pad ↓ = hạ/nâng kính
    for (const i of [12, 13, 14]) {
      if (isDown(8) && isDown(i) && !this.prevBtns[i]) {
        this.viewCombo[i] = true;
        this.viewUsed = true;
        this.actions.playClick?.(true);
        if (i === 14) { this.actions.garage?.(); for (let k = 0; k < Math.min(btns.length, 20); k++) this.prevBtns[k] = isDown(k); return out; }
        if (i === 12) this.actions.wiper?.();
        else this.actions.window?.();
      }
    }

    // 1. Analog Triggers & Left Stick Steer
    const wheel = isWheelPad(gp);
    out.wheel = wheel;
    if (wheel) {
      this.readWheel(gp, car, out);
    } else {
      out.throttle = throttleCurve(triggerValue(val(7))); // RT / R2
      out.brakeRaw = triggerValue(val(6));                // LT / L2
      out.brake = brakeCurve(out.brakeRaw);
      out.steer = -stickValue(gp.axes[0] || 0); // + = turn left in Three.js, - = turn right
      out.steer = this.holdSteerForDpad(out.steer, isDown);
    }
    out.horn = isDown(10);               // L3 (press left stick)
    out.ignitionHeld = isDown(12) && !this.viewCombo[12]; // Hold D-pad Up = Ignition Start / Stop

    // 2. Right Stick (axes[2] = X, -axes[3] = Y so Down = -1 exactly like Roblox Thumbstick2!)
    // (vô lăng: các trục này là bàn đạp, không đọc làm cần phải)
    const rawX = wheel ? 0 : gp.axes[2] || 0;
    const rawY = wheel ? 0 : -(gp.axes[3] || 0);
    const mag = Math.hypot(rawX, rawY);
    const ang = (Math.atan2(Math.abs(rawX), Math.max(-rawY, 1e-4)) * 180) / Math.PI; // 0° = straight down, 90° = horizontal
    const ang2 = (Math.atan2(Math.abs(rawX), -rawY) * 180) / Math.PI; // [vòng 6] 0° xuống … 90° ngang … 180° lên
    // [vòng 6] tốc độ quét cần theo góc (độ/giây), chỉ khi cần đẩy ra mép
    const rAng = (Math.atan2(rawX, -rawY) * 180) / Math.PI;
    let rAngVel = 0;
    if (mag >= 0.5 && this.prevRAng !== null && dt > 0) {
      let d = rAng - this.prevRAng; if (d > 180) d -= 360; if (d < -180) d += 360;
      rAngVel = Math.abs(d) / dt;
    }
    this.prevRAng = mag >= 0.5 ? rAng : null;

    let gpClutch = 0; // độ kéo cần (0–1), chưa đổi sang bàn đạp
    if (mag < 0.2) this.stickClutchArmed = true; // cần về giữa thì sẵn sàng nhận côn lần sau
    // [SỬA tay cầm vòng 2] đang nhìn gương rồi vòng cần xuống thẳng (không qua giữa) để đạp côn khi phanh: nằm yên trong
    // vùng côn ~0,12 s là nhận côn (vòng qua nhanh thì không, nên quay đầu nhìn không bị dính côn).
    const inDownZone = rawY < -0.14 && ang <= CLUTCH_CONE_DEG;
    // [SỬA tay cầm vòng 6] chỉ tính là "nằm yên trong vùng côn" khi cần gần như đứng yên (quét dưới ~90°/s); quét cần
    // dọc mép dưới từ gương phải sang gương trái thì không bị dính côn.
    this.clutchDownZoneT = inDownZone && rAngVel < 90 ? this.clutchDownZoneT + dt : 0;
    if (inDownZone && this.clutchDownZoneT >= 0.12) this.stickClutchArmed = true;
    if (this.stickClutchLatched) {
      // [SỬA tay cầm vòng 6] đang giữ côn thì côn theo độ đẩy cần ra khỏi giữa theo BẤT KỲ hướng nào (xoay cần lên để
      // ngoái nhìn sau vẫn giữ côn, như chân vẫn đạp côn khi quay đầu); chỉ nhả khi cần về giữa.
      if (mag <= 0.16) {
        this.stickClutchLatched = false;
      } else {
        gpClutch = clamp((Math.min(mag, 1) - 0.12) / 0.8, 0, 1);
      }
    } else if (this.stickClutchArmed && inDownZone) {
      gpClutch = clamp((Math.min(mag, 1) - 0.14) / 0.78, 0, 1);
      if (gpClutch >= 0.15) this.stickClutchLatched = true;
    } else if (mag >= 0.2 && !inDownZone) {
      // cần rời khỏi giữa theo hướng khác (quay đầu nhìn gương...) -> không được tính là côn cho tới khi về giữa
      this.stickClutchArmed = false;
    }
    out.clutch = wheel ? this.wheelClutch : clutchMap(gpClutch);
    // [MỚI tay cầm vòng 5] Kiểu 2: đang giữ côn bằng cần phải mà nhấc ngón cái để bấm B/X thì cần bật về giữa, côn tụt
    // ngay -> chết máy / giật xe. Nếu côn tụt từ ≥ 0,6 về 0 trong ~50 ms (đo theo thời gian, không theo khung hình),
    // giữ côn ở mức cũ tối đa 0,35 s chờ bấm B/X. Bấm thì côn tự nhấp lo tiếp (dừng xe: giữ tới khi kéo lại cần);
    // không bấm thì nhả qua đoạn ăn côn trong ~0,45 s như chân người, không thả cụp.
    {
      const hist = this.clutchHist;
      let peak = 0;
      for (const h of hist) if (this.t - h.t <= 0.05 + 1e-6) peak = Math.max(peak, h.c);
      hist.push({ t: this.t, c: out.clutch });
      while (hist.length && this.t - hist[0].t > 0.1) hist.shift();
      const l2 = !wheel && this.layout === 2 && car.transmission === 'Manual' && !car.autoClutch;
      if (l2 && peak >= 0.6 && out.clutch < 0.05 && this.dipT < 0) {
        this.dipT = 0.1; this.dipLevel = peak; this.liftWait = 0.35;
        this.dipHold = false; this.dipRelease = 0.45;
        hist.length = 0;
      }
    }
    // [MỚI tay cầm vòng 3] Kiểu nút 2: ngón cái phải vừa giữ côn (cần phải) vừa bấm B/X nên không làm cùng lúc được.
    // Khi xe đang chạy, bấm B/X là côn tự nhấp (vào hết trong 0,04 s, nhả ra trong 0,3 s sau khi vào số).
    // Khi xe gần đứng yên, côn được giữ tới khi bạn kéo cần phải xuống thay (để tự nhả côn khi cho xe đi / dừng xe).
    if (this.dipT >= 0) {
      this.dipT += dt;
      const moving = Math.abs(car.speedMS) > 3;
      if (this.liftWait > 0 && this.shiftPending === 0) {
        this.liftWait -= dt; // chờ bấm B/X, giữ côn như cũ
        if (out.clutch >= this.dipLevel) { this.dipT = -1; this.liftWait = 0; } // kéo lại cần: cần phải giữ côn tiếp
      } else if (this.shiftPending !== 0 || this.dipT < 0.1) this.dipLevel = Math.max(this.dipLevel, Math.min(1, this.dipT / 0.04));
      else if (this.dipHold && !moving && car.gear !== 0) {
        this.dipLevel = 1;
        if (out.clutch >= 0.85) this.dipT = -1; // cần phải đã giữ côn thay
        // [MỚI tay cầm vòng 4] bóp ga mà côn vẫn đang được giữ: máy rú mà xe đứng yên -> nhắc cách cho xe chạy
        this.dipThrT = out.throttle > 0.1 ? this.dipThrT + dt : 0;
        if (this.dipThrT >= 0.4 && !this.dipHintShown) {
          this.dipHintShown = true;
          this.actions.say?.('Côn đang được giữ: kéo cần phải xuống rồi nhả từ từ để xe chạy');
        }
      } else {
        this.dipHold = false;
        // [SỬA tay cầm vòng 4] nhả nhanh tới điểm côn bắt đầu ăn, đi chậm qua đoạn ăn côn (dipRelease), rồi nhả hết
        // như chân người lái: lên số ~0,3 s qua đoạn ăn côn; về số làm máy vọt lên nhiều thì ~0,8 s cho đỡ giật.
        const bEnd = car.C?.clutchBiteEnd ?? 0.68, bStart = car.C?.clutchBiteStart ?? 0.28;
        const inBite = this.dipLevel <= bEnd + 1e-6 && this.dipLevel > bStart;
        const rate = inBite ? (bEnd - bStart) / this.dipRelease : 1 / 0.08;
        this.dipLevel = Math.max(0, this.dipLevel - dt * rate);
        if (this.dipLevel <= 0) this.dipT = -1;
      }
      if (this.dipT < 0) this.dipLevel = 0;
      out.clutch = Math.max(out.clutch, this.dipLevel);
    }
    out.clutchDip = this.dipT >= 0;

    // Right Stick Horizontal Look with Mirror Detents (38° Left Mirror, 56° Right Mirror, max 110°)
    const uX = Math.abs(rawX) > 0.18 ? clamp((Math.abs(rawX) - 0.18) / 0.78, 0, 1) : 0;
    const uAng = clamp((ang - 30) / 60, 0, 1);
    const w = clamp(gpClutch / 0.25, 0, 1);
    const u = uX * (1 - w) + uAng * w;
    let gpLookDeg = null;
    if (u > 0.005) {
      const dir = Math.sign(rawX);
      const mirrorDeg = dir < 0 ? 38 : 56;
      let deg;
      if (u < 0.38) deg = mirrorDeg * (u / 0.38);
      else if (u <= 0.62) deg = mirrorDeg; // Mirror detent!
      else deg = mirrorDeg + ((u - 0.62) / 0.38) * (LOOK_MAX_DEG - mirrorDeg);
      // [MỚI tay cầm vòng 6] đang giữ côn mà xoay cần quá ngang (lên trên) -> ngoái nhìn sau 150–172°
      if (w > 0.5 && ang2 > 90) {
        deg = ang2 < 120 ? LOOK_MAX_DEG + ((ang2 - 90) / 30) * (150 - LOOK_MAX_DEG) : 150 + ((ang2 - 120) / 60) * 22;
      }
      gpLookDeg = -(dir || 1) * deg;
    } else if (w > 0.5 && ang2 > 150) {
      gpLookDeg = -172; // cần đẩy thẳng lên khi đang giữ côn
    }

    const gpLookBack = !this.stickClutchLatched && gpClutch < 0.05 && rawY > 0.5
      ? clamp((rawY - 0.5) / 0.4, 0, 1)
      : 0;

    this.rearGlanceT = Math.max(0, this.rearGlanceT - dt);
    if (gpLookBack > 0.6 || this.rearLookLatched || this.rearGlanceT > 0) {
      out.targetLookYaw = -172; // Look back over right shoulder
    } else if (gpLookDeg !== null) {
      out.targetLookYaw = gpLookDeg;
    }

    // 3. Sang số. Kiểu 1: RB = lên số, LB = về số. Kiểu 2: B = lên số, X = về số.
    //    Bấm hai nút số gần như cùng lúc (trong 60 ms) = rút về N; mỗi lần bấm chờ 60 ms (người không cảm thấy) để biết có phải bấm đôi không.
    const UP = this.layout === 2 ? 1 : 5;
    const DOWN = this.layout === 2 ? 2 : 4;
    // [SỬA tay cầm vòng 4] Kiểu 2: LB/RB = xi-nhan trái/phải (như gạt cần xi-nhan mà tay không rời vô lăng),
    // đèn chuyển sang D-pad →, giữ D-pad ← 1 giây = Số sàn ↔ Tự động. Kiểu 1 giữ nguyên.
    const LIGHT = this.layout === 2 ? 15 : 1;
    const TRANS = this.layout === 2 ? 14 : 2;
    const IND_L = this.layout === 2 ? 4 : 14;
    const IND_R = this.layout === 2 ? 5 : 15;
    const upNew = isDown(UP) && !this.prevBtns[UP];
    const downNew = isDown(DOWN) && !this.prevBtns[DOWN];
    if (!isDown(UP) && !isDown(DOWN)) this.shiftComboLock = false;
    // vô lăng có bàn đạp côn thật thì không tự nhấp côn
    const autoDip = !(wheel && PAD.wheel.clutch.axis >= 0) && this.layout === 2 && car.transmission === 'Manual' && !car.autoClutch;
    const startDip = () => {
      if (!autoDip) return;
      if (this.dipT < 0 || this.dipT >= 0.1) { this.dipT = 0; this.dipLevel = Math.max(this.dipLevel, 0); }
      this.dipHold = Math.abs(car.speedMS) <= 3;
      this.dipRelease = 0.3; this.dipThrT = 0; this.dipHintShown = false; this.liftWait = 0;
    };
    const inComboWin = this.shiftPendingT < 0.06;
    if ((upNew && downNew) || (this.shiftPending === 1 && downNew && inComboWin) || (this.shiftPending === -1 && upNew && inComboWin)) {
      this.shiftPending = 0;
      this.shiftQueue = 0;
      this.shiftComboLock = true;
      startDip();
      // [SỬA tay cầm vòng 4] kiểu 2: côn tự nhấp lo phần côn, nên về N không bị từ chối dù côn chưa kịp vào
      this.actions.shiftNeutral?.(autoDip ? 1 : Math.max(this.shiftClutchMax, this.prevClutchOut, out.clutch));
      if (autoDip) this.dipLevel = 1;
    } else if (!this.shiftComboLock && autoDip && this.shiftPending === 0 && (upNew || downNew) &&
      this.lastShiftDir === (upNew ? -1 : 1) && this.t - this.lastShiftPressT <= 0.2) {
      // [MỚI tay cầm vòng 6] kiểu 2: một ngón cái bấm B rồi X (hoặc X rồi B) cách nhau tới 0,2 s -> về N, không lên rồi xuống số
      this.shiftQueue = 0;
      this.shiftComboLock = true;
      this.lastShiftDir = 0;
      startDip();
      this.dipLevel = 1;
      this.actions.shiftNeutral?.(1);
    } else if (!this.shiftComboLock) {
      const dir = upNew ? 1 : downNew ? -1 : 0;
      if (dir !== 0) { this.lastShiftPressT = this.t; this.lastShiftDir = dir; }
      if (dir !== 0) {
        if (this.shiftPending === dir) {
          // [SỬA tay cầm vòng 3] bấm nhanh hai lần cùng chiều: xếp hàng lần thứ hai, không bỏ mất
          this.shiftQueue = Math.min(this.shiftQueue + 1, 3);
        } else {
          this.shiftPending = dir; this.shiftPendingT = 0; this.shiftQueue = 0;
          this.shiftClutchMax = Math.max(this.prevClutchOut, out.clutch);
          startDip();
        }
      }
    }
    if (this.shiftPending !== 0) {
      this.shiftPendingT += dt;
      // [SỬA tay cầm vòng 3] lấy côn lớn nhất từ lúc bấm tới lúc sang số (nhả cần phải ngay sau khi bấm vẫn được)
      this.shiftClutchMax = Math.max(this.shiftClutchMax, out.clutch);
      // [SỬA tay cầm vòng 5] bấm nút số cùng lúc với kéo côn: chờ côn thêm tới 0,18 s (như tay đẩy cần số tới khi chân
      // đạp hết côn), đủ côn là vào số ngay. Vẫn giữ 60 ms đầu để nhận bấm đôi về N.
      const needC = car.C?.clutchShiftMin ?? 0.78;
      const waitClutch = car.transmission === 'Manual' && !car.autoClutch && !autoDip &&
        this.shiftClutchMax < needC && this.shiftPendingT < 0.18;
      if (this.shiftPendingT >= 0.06 && !waitClutch) {
        const dirNow = this.shiftPending;
        // vòng tua máy lúc này (côn đang đạp nên có thể chỉ cầm chừng ~800) so với vòng tua số mới sẽ kéo lên
        const rpmFrom = car.engineOn ? car.rpm : 0;
        if (dirNow === 1) this.actions.shiftUp?.(this.shiftClutchMax);
        else this.actions.shiftDown?.(this.shiftClutchMax);
        // [MỚI tay cầm vòng 4] kiểu 2 về số làm máy vọt lên > 800 v/p: côn tự nhả chậm (0,7 s) cho đỡ giật, như người lái nhả côn từ từ
        if (autoDip) {
          const rpmTo = typeof car.rpmInGear === 'function' && car.gear > 0 ? car.rpmInGear(car.gear) : 0;
          this.dipRelease = rpmFrom > 0 && rpmTo - rpmFrom > 1500 ? 1.0 : rpmFrom > 0 && rpmTo - rpmFrom > 800 ? 0.8 : 0.3;
        }
        if (this.shiftQueue > 0) {
          this.shiftQueue--;
          this.shiftPendingT = 0;
          this.shiftClutchMax = out.clutch;
          if (autoDip) { this.dipT = 0; this.dipLevel = 1; }
        } else this.shiftPending = 0;
      }
    }
    this.prevClutchOut = out.clutch;

    // 3a. Phanh tay (D-pad xuống): dưới ~10 km/h bấm = kéo/nhả (khoá lại như cần phanh tay thật);
    //     nhanh hơn thì chỉ phanh khi đang giữ, buông ra là nhả (không lỡ tay khoá bánh sau khi đang chạy).
    if (this.viewCombo[13]) { /* đang là tổ hợp View + D-pad ↓: không đụng phanh tay */ }
    else if (isDown(13) && !this.prevBtns[13]) this.actions.parkingBrakePress?.();
    else if (!isDown(13) && this.prevBtns[13]) this.actions.parkingBrakeRelease?.();

    // 3b. Nút đèn (B ở kiểu 1, D-pad → ở kiểu 2): chạm = bật/tắt đèn (chờ 0,25 s xem có chạm lần hai),
    //     chạm hai lần = nháy pha (sáng suốt lúc còn giữ lần chạm thứ hai), giữ 0,4 s = bật/tắt pha — như cần đèn xe thật.
    const bDown = isDown(LIGHT);
    const bWas = this.prevBtns[LIGHT];
    if (bDown && !bWas) {
      if (this.bTapWait >= 0) {
        this.bTapWait = -1;
        this.bConsumed = true;
        this.flashHeld = true;
        this.actions.flashHighBeam?.();
      } else {
        this.bConsumed = false;
      }
      this.bDownT = 0;
      this.bHoldFired = false;
    } else if (bDown && this.bDownT >= 0) {
      this.bDownT += dt;
      if (!this.bHoldFired && !this.bConsumed && this.bDownT >= 0.4) {
        this.bHoldFired = true;
        this.actions.toggleHighBeam?.();
      }
    } else if (!bDown && bWas) {
      if (!this.bHoldFired && !this.bConsumed) this.bTapWait = 0;
      this.bDownT = -1;
      this.flashHeld = false;
    }
    if (this.bTapWait >= 0) {
      this.bTapWait += dt;
      if (this.bTapWait > 0.25) {
        this.bTapWait = -1;
        this.actions.toggleHeadlight?.();
      }
    }
    out.flashHeld = this.flashHeld;

    // 4. D-pad trái (14) / phải (15): chạm = xi-nhan chuyển làn (nháy 3 lần), giữ 0,3 s = xi-nhan giữ luôn,
    //    bấm cả hai bên = đèn khẩn cấp. [vòng 3] bỏ "giữ 1 s = đèn khẩn cấp" (xe thật có nút khẩn cấp riêng).
    const lDown = isDown(IND_L), rDown = isDown(IND_R);
    const lNew = lDown && !this.prevBtns[IND_L], rNew = rDown && !this.prevBtns[IND_R];
    if ((lNew && rDown) || (rNew && lDown)) {
      // bấm cả hai bên: đèn khẩn cấp (bỏ xi-nhan vừa bật bởi lần giữ trước đó nếu có)
      if (this.dpadLatchFired) this.actions.cancelSignalLatch?.();
      this.dpadHoldDir = 2; // 2 = đang bấm cả hai, chờ thả hết
      this.dpadHazardFired = true;
      this.actions.toggleHazard?.();
    } else if (this.dpadHoldDir === 2) {
      if (!lDown && !rDown) this.dpadHoldDir = 0;
    } else {
      for (const [btnIdx, dir, down] of [[IND_L, -1, lDown], [IND_R, 1, rDown]]) {
        const was = this.prevBtns[btnIdx];
        if (down && !was) {
          this.dpadHoldDir = dir;
          this.dpadHoldTime = 0;
          this.dpadHazardFired = false;
          this.dpadLatchFired = false;
        } else if (!down && was && this.dpadHoldDir === dir) {
          if (!this.dpadHazardFired && !this.dpadLatchFired) this.actions.toggleTurnSignal?.(dir);
          this.dpadHoldDir = 0;
          this.dpadHoldTime = 0;
        }
      }
      if (this.dpadHoldDir === -1 || this.dpadHoldDir === 1) {
        this.dpadHoldTime += dt;
        if (this.dpadHoldTime >= 0.3 && !this.dpadLatchFired && !this.dpadHazardFired) {
          this.dpadLatchFired = true;
          this.actions.latchTurnSignal?.(this.dpadHoldDir);
        }
      }
    }

    // 4b. Đổi kiểu nút: giữ View rồi chạm Y (View lúc đó không tính là chạm/giữ nữa)
    if (isDown(8) && isDown(3) && !this.prevBtns[3]) {
      this.layout = this.layout === 2 ? 1 : 2;
      try { globalThis.localStorage?.setItem('vios.padLayout', String(this.layout)); } catch (_) {}
      if (this.holds[8]) this.holds[8].fired = true;
      this.yConsumed = true;
      this.shiftPending = 0; this.shiftQueue = 0; this.dipT = -1; this.dipLevel = 0;
      this.bTapWait = -1;
      this.actions.playClick?.(true);
      this.actions.say?.(this.layout === 2
        ? (car.transmission === 'Manual' && !car.autoClutch
          ? '🎮 Kiểu nút 2: B = lên số, X = về số, B+X = về N · LB/RB = xi-nhan · D-pad → = đèn. Xe đang chạy: bấm B/X là côn tự nhấp. Lúc dừng: côn được giữ tới khi bạn kéo cần phải xuống'
          : '🎮 Kiểu nút 2: B = lên số, X = về số, B+X = về N · LB/RB = xi-nhan · D-pad → = đèn · giữ D-pad ← 1 s = đổi số sàn/tự động')
        : '🎮 Kiểu nút 1: RB = lên số, LB = về số, RB+LB = về N · B = đèn · giữ X 1 s = đổi số sàn/tự động');
      this.actions.layoutChanged?.(this.layout);
    }

    // 5. Tap / Hold Buttons matching CarClient.client.lua PAD table:
    const transHint = this.layout === 2 ? 'Giữ D-pad ← 1 giây để đổi Số sàn ↔ Tự động' : 'Giữ X 1 giây để đổi Số sàn ↔ Tự động';
    const padDefs = {
      0: { tap: () => this.actions.toggleCam?.(), hold: () => this.actions.toggleTCS?.(), holdTime: 1.0 },
      // [MỚI tay cầm vòng 4] nút Menu (≡) = nút đèn khẩn cấp (xe thật có nút riêng giữa táp-lô)
      9: { tap: () => this.actions.toggleHazard?.() },
      [TRANS]: { hold: () => this.actions.toggleTrans?.(), holdTime: 1.0, hint: transHint },
      3: { tap: () => this.actions.toggleHelp?.(), hold: () => this.actions.toggleAutoClutch?.(), holdTime: 0.5, hint: 'Giữ Y 0.5s để bật/tắt Hỗ trợ côn (chạm = hướng dẫn)' },
      8: {
        tap: () => {
          // [SỬA tay cầm vòng 3] số lùi: chạm = ngoái nhìn sau và giữ nguyên (chạm lại để thôi).
          // số tiến / N: chạm = ngoái nhìn sau 1,2 s rồi tự quay lại (như liếc qua vai khi chuyển làn, lùi chuồng)
          const reverse = car.transmission === 'Manual' ? car.gear === -1 : car.selector === 'R';
          if (reverse || this.rearLookLatched) this.rearLookLatched = !this.rearLookLatched;
          else this.rearGlanceT = this.rearGlanceT > 0 ? 0 : 1.2;
          this.actions.playClick?.(true);
        },
        hold: () => this.actions.resetCar?.(),
        holdTime: 1.0,
        hint: 'Giữ View 1 giây để đặt lại xe (chạm nhanh = ngoái nhìn sau · giữ View + chạm Y = đổi kiểu nút · View + D-pad ↑/↓ = gạt mưa / kính · View + D-pad ← = chọn xe, → = xem lại, giữ → = tua lại)',
      },
    };

    // đã dùng View làm tổ hợp: lần giữ này không còn là "chạm = nhìn sau" / "giữ = đặt lại xe"
    if (this.viewUsed && this.holds[8]) this.holds[8].fired = true;

    for (const key of Object.keys(padDefs)) {
      const idx = Number(key);
      const def = padDefs[idx];
      const down = isDown(idx);
      const was = this.prevBtns[idx];
      if (down && !was) {
        if (idx === 3 && this.yConsumed) continue;
        this.holds[idx] = { t: 0, fired: false, hinted: false };
      } else if (down && this.holds[idx]) {
        const h = this.holds[idx];
        h.t += dt;
        if (def.hold && !h.fired) {
          if (h.t >= def.holdTime) {
            h.fired = true;
            def.hold();
          } else if (def.hint && !h.hinted && h.t > 0.22) {
            h.hinted = true;
            this.actions.say?.(def.hint);
          }
        }
      } else if (!down && was) {
        const h = this.holds[idx];
        delete this.holds[idx];
        if (idx === 3) this.yConsumed = false;
        if (h && !h.fired && def.tap) def.tap();
      }
    }
    if (this.viewUsed && this.holds[8]) this.holds[8].fired = true; // View và D-pad xuống cùng một khung
    if (!isDown(8)) this.viewUsed = false;
    for (const i of [12, 13]) if (!isDown(i)) this.viewCombo[i] = false;
    // nút vừa đổi vai trò khi đổi kiểu nút: bỏ trạng thái giữ cũ
    for (const k of Object.keys(this.holds)) if (!(k in padDefs)) delete this.holds[k];

    // Save button states for next frame
    for (let i = 0; i < Math.min(btns.length, 20); i++) {
      this.prevBtns[i] = isDown(i);
    }

    // 6. Dual-Rumble Haptics (Clutch Bite, Engine Lug, Tire Slip / ABS)
    this.updateHaptics(gp, dt, car);

    return out;
  }

  // [MỚI tay cầm vòng 2, SỬA vòng 3, 5, 6] Ngón cái trái vừa lái (cần trái) vừa bấm D-pad: nhấc ngón khỏi cần để bấm D-pad
  // thì cần bật về giữa, làm vô lăng tự trả lái giữa cua. Cách giữ góc lái (đo theo thời gian thật, không theo khung hình):
  //  - "cần bật về giữa" = lúc này cần ~0 nhưng trong khoảng max(50 ms, 2,5 khung) vừa qua có lúc ≥ 0,03 (góc nhỏ cũng tính);
  //    góc giữ = góc lớn nhất trong khoảng đó.
  //  - Nếu lúc đó đang bấm D-pad (hoặc vừa bấm ≤ 80 ms trước) -> giữ góc ngay.
  //  - Nếu không -> 0,25 s đầu vô lăng chỉ tự trả chậm như khi buông tay lái (~0,8 s mới về thẳng), rồi mới trả lái bình
  //    thường. Bấm nút D-pad bất kỳ trong 0,25 s đó (ngón cái đi sang D-pad mất 100–200 ms) thì vô lăng dịch êm lại góc cũ
  //    trong 0,12 s.
  //  - Thôi giữ khi thả D-pad + 0,3 s, hoặc khi cần trái được đẩy lại. Buông cần từ từ (trả lái bằng tay) thì không giữ.
  holdSteerForDpad(steer, isDown) {
    const dpadAny = isDown(12) || isDown(13) || isDown(14) || isDown(15);
    const dpadNew = (isDown(12) && !this.prevBtns[12]) || (isDown(13) && !this.prevBtns[13]) ||
      (isDown(14) && !this.prevBtns[14]) || (isDown(15) && !this.prevBtns[15]);
    if (dpadNew) this.lastDpadPressT = this.t;
    const t = this.t;
    const hist = this.steerHist;
    // giá trị cần lớn nhất (theo độ lớn) trong max(50 ms, 2,5 khung hình) trước khung này
    const win = Math.max(0.05, 2.5 * (this._lastDt || 1 / 60));
    let peak = 0;
    for (const h of hist) if (t - h.t <= win + 1e-6 && Math.abs(h.s) > Math.abs(peak)) peak = h.s;
    hist.push({ t, s: steer });
    while (hist.length && t - hist[0].t > Math.max(0.1, win)) hist.shift();

    // cần trái được đẩy lại -> thôi giữ / thôi tự trả chậm
    if (Math.abs(steer) >= 0.05) {
      this.steerHold = null;
      this.snapT = -1;
      return steer;
    }
    // vừa bật về giữa? (bật nhanh: lúc này gần 0, còn ít ra 0,03 trong khoảng vừa qua)
    if (this.steerHold === null && this.snapT < 0 && Math.abs(steer) < 0.02 && Math.abs(peak) >= 0.03) {
      this.snapT = t;
      this.snapVal = peak;
      if (dpadAny || t - this.lastDpadPressT <= 0.08) {
        this.steerHold = peak; this.steerHoldFrom = peak; this.steerHoldT = 1;
        this.steerHoldUntil = Infinity;
      }
    }
    // bấm nút D-pad nào trong 0,25 s sau khi cần bật về giữa -> vô lăng dịch êm lại góc cũ trong 0,12 s
    if (this.steerHold === null && this.snapT >= 0 && dpadNew && t - this.snapT <= 0.25) {
      const frac = this.snapVal !== 0 ? clamp(this.wheelFrac / this.snapVal, 0, 1) : 0; // phần góc lái còn lại so với lúc bật về
      this.steerHold = this.snapVal;
      this.steerHoldFrom = this.snapVal * frac;
      this.steerHoldT = 0;
      this.steerHoldUntil = Infinity;
    }
    if (this.steerHold !== null) {
      if (dpadAny) this.steerHoldUntil = Infinity;
      else if (this.steerHoldUntil === Infinity) this.steerHoldUntil = t + 0.3;
      if (t >= this.steerHoldUntil) {
        this.steerHold = null;
        this.snapT = -1;
        return steer;
      }
      this.steerHoldT = Math.min(1, this.steerHoldT + this._lastDt / 0.12);
      return this.steerHoldFrom + (this.steerHold - this.steerHoldFrom) * this.steerHoldT;
    }
    if (this.snapT >= 0) {
      if (t - this.snapT > 0.25) this.snapT = -1;
      // [SỬA delay tay cầm] Không giữ cưỡng bức góc lái khi người chơi buông cần bình thường (không bấm D-pad);
      // chỉ lưu snapT/snapVal để nếu bấm D-pad trong 0,25 s tới thì vô lăng vẫn quay lại góc cũ.
      return steer;
    }
    return steer;
  }

  // vô lăng: đọc trục lái / ga / phanh / côn theo cấu hình đã dò
  readWheel(gp, car, out) {
    const cfg = PAD.wheel;
    const s = gp.axes[cfg.steer.axis] || 0;
    const left = clamp(cfg.steer.invert ? s : -s, -1, 1);
    out.wheelAngle = car.C ? wheelRoadAngle(left, cfg.range, car.C) : 0;
    out.throttle = this.pedal(gp, cfg.throttle);
    out.brakeRaw = out.brake = this.pedal(gp, cfg.brake);
    this.wheelClutch = this.pedal(gp, cfg.clutch);
  }

  pedal(gp, p) {
    if (p.axis < 0 || p.axis >= gp.axes.length || p.full === p.rest) return 0;
    const v = gp.axes[p.axis] || 0;
    if (v !== 0) this.axisSeen[p.axis] = true;
    else if (p.rest !== 0 && !this.axisSeen[p.axis]) return 0;
    let r = clamp((v - p.rest) / (p.full - p.rest), 0, 1);
    if (p.invert) r = 1 - r;
    return r < 0.03 ? 0 : Math.min(1, r / 0.97);
  }

  // nút "Rung thử" trong bảng chỉnh: trả về false nếu tay cầm / trình duyệt không rung được
  testRumble() {
    const act = this.getActiveGamepad()?.vibrationActuator;
    if (!act || typeof act.playEffect !== 'function') return false;
    const k = PAD.rumble;
    const trig = PAD.triggerRumble && Array.isArray(act.effects) && act.effects.includes('trigger-rumble');
    const fx = { duration: 400, strongMagnitude: Math.min(1, 0.6 * k), weakMagnitude: Math.min(1, 0.6 * k) };
    if (trig) { fx.leftTrigger = fx.rightTrigger = Math.min(1, 0.5 * k); }
    try { act.playEffect(trig ? 'trigger-rumble' : 'dual-rumble', fx)?.catch?.(() => {}); } catch (_) { return false; }
    this._hTestT = 0.45; // trong lúc thử thì rung của game không đè lên
    return true;
  }

  // [MỚI tay cầm vòng 4] vào số trượt (kêu rột rột): rung nhẹ 0,15 s
  pulseGrind() { this._hGrindT = 0.15; }

  // Smooth critically damped head-look spring (k=175)
  stepLookYaw(dt, targetDeg) {
    const steps = Math.max(1, Math.ceil(dt / (1 / 60)));
    const h = dt / steps;
    const k = 175;
    const c = 2 * Math.sqrt(k);
    for (let i = 0; i < steps; i++) {
      this.lookYawVel += (k * (targetDeg - this.lookYaw) - c * this.lookYawVel) * h;
      this.lookYawVel = clamp(this.lookYawVel, -380, 380);
      this.lookYaw += this.lookYawVel * h;
    }
    return this.lookYaw;
  }

  // [SỬA tay cầm, viết lại vòng rung] Rung tay cầm:
  //  - ABS: rung đập đúng nhịp van xả áp của ABS vật lý (~9–12 lần/giây trên đường khô, như bàn đạp phanh rung); tay cầm có rung cò thì rung mạnh ở cò trái
  //  - đề máy: rung đều ~9 nhịp/giây; máy nổ: một cú rung mạnh ngắn; tắt máy: rùng nhẹ ngắn
  //  - vào số (cả số tự động): một cái giật nhẹ; máy ì: rung nặng; vòng tua cao: rè rất nhẹ, chạm giới hạn vòng tua: đập
  //  - cò phải rung khi bánh trước quay trượt; cua sát giới hạn bám: rung nhẹ từ ~90% giới hạn
  //    (và rè rất nhẹ sớm hơn, khi mô-men tự cân bằng của lốp qua đỉnh rồi tụt — vô lăng "nhẹ tay")
  //  - mặt đường: gờ, ổ gà, vạch rung, đường xấu -> rè nhẹ theo độ giật của bánh; cú dằn mạnh -> một cú "thịch";
  //    bánh trái thiên motor trái, bánh phải thiên motor phải. Đường phẳng thì im.
  //  - va chạm: cả hai motor rung mạnh 0,12–0,37 s theo tốc độ va (sự kiện va của vật lý); quẹt dọc tường: rè motor nhỏ
  //  - game tạm dừng (mở bảng hướng dẫn): tắt rung
  updateHaptics(gp, dt, car) {
    const act = gp.vibrationActuator;
    if (!act || typeof act.playEffect !== 'function') {
      // [MỚI rung] trình duyệt / tay cầm không cho rung (vd. Firefox): báo một lần
      if (!this._noRumbleWarned && !isWheelPad(gp)) {
        this._noRumbleWarned = true;
        this.actions.say?.('Tay cầm sẽ không rung trên trình duyệt này. Rung cần Chrome, Edge hoặc Safari.');
      }
      return;
    }
    const hasTrig = PAD.triggerRumble && Array.isArray(act.effects) && act.effects.includes('trigger-rumble');
    const send = (strong, weak, lt, rt, dur) => {
      try {
        if (hasTrig) {
          act.playEffect('trigger-rumble', { duration: dur, strongMagnitude: strong, weakMagnitude: weak, leftTrigger: lt, rightTrigger: rt });
        } else {
          act.playEffect('dual-rumble', { duration: dur, strongMagnitude: strong, weakMagnitude: weak });
        }
      } catch (_) {
        // Ignore browser autoplay/focus haptic restrictions
      }
    };

    // [MỚI rung] game tạm dừng (vật lý không chạy bước nào): tắt rung một lần rồi im
    const sc = car.stepCount || 0;
    if (this._hStep === undefined) this._hStep = sc;
    if (sc === this._hStep) this._hFrozenT = (this._hFrozenT || 0) + dt; else this._hFrozenT = 0;
    this._hStep = sc;
    if (this._hFrozenT > 0.1) {
      if (!this._hSilenced) {
        this._hSilenced = true;
        try { if (typeof act.reset === 'function') act.reset(); else send(0, 0, 0, 0, 20); } catch (_) {}
      }
      return;
    }
    this._hSilenced = false;

    // sự kiện (luôn theo dõi, kể cả giữa hai nhịp rung)
    // [SỬA rung] theo số thật đang vào (số tự động cũng có cái giật nhẹ khi hộp số chuyển số)
    const gearKey = car.gear;
    if (this._hGear === undefined) this._hGear = gearKey;
    if (gearKey !== this._hGear) { this._hGear = gearKey; this._hGearT = car.transmission === 'Manual' ? 0.07 : 0.06; }
    if (this._hEngine === undefined) this._hEngine = car.engineOn;
    if (this._hStall === undefined) this._hStall = car.stallSeq || 0;
    const stalledNow = (car.stallSeq || 0) !== this._hStall;
    if (car.engineOn && !this._hEngine) this._hCatchT = 0.16;
    if (!car.engineOn && this._hEngine && !stalledNow) this._hOffT = 0.25; // [MỚI rung] tắt máy: rùng nhẹ
    this._hEngine = car.engineOn;
    // [MỚI tay cầm vòng 4] chết máy: một cú rung mạnh ~0,2 s
    if (stalledNow) { this._hStall = car.stallSeq || 0; this._hStallT = 0.2; }
    this._hTestT = Math.max(0, (this._hTestT || 0) - dt);
    for (const k of ['_hStallT', '_hGrindT', '_hGearT', '_hCatchT', '_hOffT', '_hThudT', '_hCrashT']) this[k] = Math.max(0, (this[k] || 0) - dt);
    this._hCrankT = car.cranking && !car.engineOn ? (this._hCrankT || 0) + dt : 0;

    // [MỚI rung] mặt đường: lấy độ giật mạnh nhất của từng bánh (vật lý ghi lại) và cú chạm cao su chặn
    const vMS = Math.abs(car.speedMS || 0);
    let roadL = 0, roadR = 0, hitL = false, hitR = false;
    for (const w of car.wheels || []) {
      const pk = w.cgPeak || 0; w.cgPeak = 0;
      const hit = !!w.bumpHit; w.bumpHit = false;
      if (w.isLeft) { roadL = Math.max(roadL, pk); hitL = hitL || hit; } else { roadR = Math.max(roadR, pk); hitR = hitR || hit; }
    }
    if (vMS > 1) {
      this._hRoadL = Math.max(this._hRoadL || 0, roadL);
      this._hRoadR = Math.max(this._hRoadR || 0, roadR);
      const pkMax = Math.max(roadL, roadR);
      if (pkMax > 2.5 || hitL || hitR) {
        const mag = clamp(0.5 + (pkMax - 2.5) * 0.2, 0.5, 0.9);
        if (this._hThudT <= 0 || mag > (this._hThudMag || 0)) {
          this._hThudT = clamp(0.08 + (mag - 0.5) * 0.17, 0.08, 0.15);
          this._hThudMag = mag;
          this._hThudSide = (hitL || roadL >= roadR) ? (hitR || roadR >= roadL ? 0 : -1) : 1;
        }
      }
    }
    // [SỬA chân thật va chạm] va chạm: theo sự kiện va của vật lý (car.crashSeq, tốc độ lún vào lúc chạm), thay cho việc đoán
    // từ vận tốc thân xe đổi > 1 m/s trong một khung (va chạm giờ mềm, kéo dài ~0,07 s nên cách cũ đoán sai độ mạnh)
    const cs = car.crashSeq || 0;
    const tp = car.teleportSeq || 0;
    if (this._hCrashSeq === undefined || this._hTp !== tp) this._hCrashSeq = cs;
    this._hTp = tp;
    if (cs !== this._hCrashSeq) {
      this._hCrashSeq = cs;
      const v = car.lastCrash ? car.lastCrash.speed || 0 : 0;
      const sev = clamp((v - 1) / 12, 0, 1); // 1 m/s chạm nhẹ ... 13 m/s (~47 km/h) mạnh nhất
      const mag = 0.45 + sev * 0.55;
      if (mag >= (this._hCrashT > 0 ? this._hCrashMag : 0)) { this._hCrashMag = mag; this._hCrashT = 0.12 + sev * 0.25; }
    }

    this._hapticTimer += dt;
    if (this._hapticTimer < 0.04) return;
    this._hapticTimer = Math.min(this._hapticTimer - 0.04, 0.04); // nhịp đều 40 ms
    this._absPhase = !this._absPhase;

    const lug = car.engineOn && car.rpm < 680 ? clamp((680 - car.rpm) / 260, 0, 1) * 0.45 : 0;
    // [MỚI tay cầm vòng 4] máy ì: số cao, vòng tua dưới ~1300 mà đạp ga trên 40% -> rung nặng, đập chậm
    const inGear = car.transmission === 'Manual' ? car.gear > 0 && car.clutchPedal < 0.3 : false;
    const lugLoad = car.engineOn && inGear && car.throttle > 0.4 && car.rpm < 1300 && car.rpm >= 680
      ? clamp((1300 - car.rpm) / 400, 0.3, 1) * (this._absPhase ? 0.5 : 0.3) : 0;
    const stallP = this._hStallT > 0 ? 0.85 : 0;
    const grindP = this._hGrindT > 0 ? 0.3 : 0;
    // [SỬA rung] đề máy: nhịp đều ~9 lần/giây như máy đề quay, không còn rung ngẫu nhiên
    const crankOn = this._hCrankT > 0 && Math.sin(2 * Math.PI * 9 * this._hCrankT) >= 0;
    const crank = this._hCrankT > 0 ? (crankOn ? 0.45 : 0.12) : 0;
    const catchP = this._hCatchT > 0 ? 0.75 : 0;
    const offP = this._hOffT > 0 ? (this._absPhase ? 0.4 : 0.15) : 0;
    // [SỬA rung] ABS: tay cầm có rung cò -> cò trái rung mạnh, motor lớn chỉ nhẹ; không có -> như cũ
    // [SỬA chân thật] rung theo nhịp ABS thật của vật lý: chỉ đập khi có kênh ABS vừa xả áp kể từ lần đọc trước (cờ vật lý tự bật, tay cầm đọc rồi xoá),
    // thay vì nhịp cố định 12,5 lần/giây không khớp ABS
    // (một nhịp rung 40 ms đập thì nhịp sau nghỉ, để hai lần xả áp sát nhau không dính thành một cú rung dài)
    if (car.absDump) { this._absPend = true; car.absDump = false; }
    const absOn = car.absActive && !!this._absPend && !this._absWasOn;
    if (absOn || !car.absActive) this._absPend = false;
    this._absWasOn = absOn;
    const absPulse = car.absActive ? (absOn ? (hasTrig ? 0.25 : 0.7) : 0) : 0;
    const bite = (car.clutchSlip || 0) * 0.35;
    const gearP = this._hGearT > 0 ? (car.transmission === 'Manual' ? 0.4 : 0.25) : 0;
    const slip = car.tireSlip > 0.45 ? (car.tireSlip - 0.45) * 0.5 : 0;
    // [SỬA rung] cua tới giới hạn bám: lốp trước tới ~90% giới hạn là bắt đầu rè nhẹ (0,15), tăng dần khi quá;
    // đuôi xe trượt (thừa lái) -> rung mạnh hơn, đập theo nhịp để phân biệt được.
    const fl = car.frontSlipLat || 0;
    // [SỬA chân thật] báo sớm hơn nữa theo mô-men tự cân bằng (SAT): SAT qua đỉnh rồi tụt (vô lăng xe thật "nhẹ tay" đi)
    // -> rè rất nhẹ ở motor nhỏ. Chỉ rõ khi độ tụt đang TĂNG (đánh thêm lái / vào cua nhanh hơn); giữ nguyên thì nhỏ dần
    // gần như im trong ~1 s, để không rung liên tục. Mức rung 90% giới hạn bám bên dưới vẫn giữ như cũ.
    const drop = car.absActive ? 0 : (car.satDrop || 0);
    // (SAT bắt đầu tụt ~1,5% khi bánh trước tới ~70% góc trượt đỉnh; 25% khi đã trượt quá đỉnh ~1,5 lần)
    // mốc so sánh: theo độ tụt đi xuống ngay, đi lên chậm (~0,6 s) -> "đang tụt thêm" = độ tụt cao hơn mốc
    const ref = this._hSatRef ?? drop;
    this._hSatRef = drop < ref ? drop : ref + (drop - ref) * 0.065; // mỗi nhịp 40 ms
    const fresh = clamp((drop - this._hSatRef) / 0.02, 0, 1); // tụt chậm rì rì (giữ cua) thì coi như không mới
    const satCue = drop > 0.015 ? (0.06 + clamp((drop - 0.015) / 0.25, 0, 1) * 0.12) * (0.3 + 0.7 * fresh) : 0;
    const under = Math.max(satCue, fl >= 0.9 ? 0.15 + clamp((fl - 0.9) / 0.4, 0, 1) * 0.35 : 0);
    const over = clamp(((car.rearSlipLat || 0) - 0.8) / 0.5, 0, 1);
    const corner = car.absActive ? 0 : under + over * (this._absPhase ? 0.55 : 0.3);
    // [SỬA tay cầm vòng 3] cò phải chỉ rung khi bánh trước (bánh kéo) quay trượt theo chiều chạy
    const fLong = car.drivenSlipLong ?? car.frontSlipLong ?? 0;
    const spin = car.throttle > 0.2 && car.brakePedal < 0.05 && fLong > 1.5 ? clamp((fLong - 1.5) * 0.25, 0, 0.8) : 0;
    // [MỚI rung] vòng tua cao: rè rất nhẹ trên 78% vạch đỏ (Vios ~4900 v/p); chạm giới hạn vòng tua thì đập
    const redline = car.C?.redlineRPM ?? 6300;
    const revStart = redline * 0.78;
    let revs = 0;
    if (car.engineOn && car.rpm > revStart) {
      revs = car.rpm >= redline - 60 ? (this._absPhase ? 0.15 : 0.03) : 0.04 + clamp((car.rpm - revStart) / (redline - revStart), 0, 1) * 0.1;
    }
    // [MỚI rung] mặt đường: rè nhẹ theo độ giật (0,3–2 m/s), bánh trái -> motor trái (lớn), bánh phải -> motor phải (nhỏ)
    const tex = (v) => clamp((v - 0.3) / 1.7, 0, 1) * 0.35;
    const tL = tex(this._hRoadL || 0), tR = tex(this._hRoadR || 0);
    this._hRoadL = 0; this._hRoadR = 0;
    let roadStrong = tL * 0.8 + tR * 0.3, roadWeak = tR * 0.8 + tL * 0.3;
    if (this._hThudT > 0) {
      const m = this._hThudMag || 0.5, side = this._hThudSide || 0;
      roadStrong = Math.max(roadStrong, m * (side > 0 ? 0.6 : 1));
      roadWeak = Math.max(roadWeak, m * (side < 0 ? 0.6 : 1));
    }
    const crash = this._hCrashT > 0 ? this._hCrashMag || 0.6 : 0;
    // [MỚI chân thật va chạm] quẹt dọc tường/lan can: rè ở motor nhỏ theo độ mạnh của tiếng cọ
    const scrapeP = clamp(car.scrapeLevel || 0, 0, 1) * clamp((car.scrapeSpeed || 0) / 4, 0, 1) * (this._absPhase ? 0.45 : 0.3);

    // cát: rè trầm nặng ở motor lớn, mạnh dần theo tốc độ, đập lợn cợn
    const sand = car.surfaceName === 'sand' && vMS > 0.5
      ? (0.1 + clamp(vMS / 12, 0, 1) * 0.3) * (this._absPhase ? 1 : 0.7) : 0;
    // lề đá dăm / đất: xét từng bánh, bánh trái -> motor trái, bánh phải -> motor phải
    let gravL = 0, gravR = 0;
    if (vMS > 0.5) {
      const g = (0.14 + clamp(vMS / 14, 0, 1) * 0.3) * (this._absPhase ? 1 : 0.65);
      for (const w of car.wheels || []) if (w.grounded && (w.loose === 1 || w.loose === 2)) { if (w.isLeft) gravL += g * 0.5; else gravR += g * 0.5; }
    }
    // trượt nước theo từng bánh: nước cản (N) + mức nổi lốp do surface_physics ghi; bánh trái -> motor trái, phải -> phải
    let waterL = 0, waterR = 0;
    if (vMS > 3) {
      for (const w of car.wheels || []) {
        if (!w.grounded) continue;
        const s = clamp((w.waterDrag || 0) / 300, 0, 1) * 0.2 + (w.aqua || 0) * 0.25;
        if (w.isLeft) waterL = Math.max(waterL, s); else waterR = Math.max(waterR, s);
      }
    }

    const k = PAD.rumble; // độ mạnh rung người chơi chọn
    const strong = Math.min(1, k * Math.max(clamp(lug + lugLoad + crank + catchP + absPulse + stallP + offP + roadStrong + sand + gravL + gravR * 0.25 + waterL + waterR * 0.15, 0, 0.9), crash));
    const weak = Math.min(1, k * Math.max(clamp(bite + slip + gearP + crank * 0.6 + corner + grindP + revs + roadWeak + scrapeP + sand * 0.25 + gravR + gravL * 0.25 + waterR + waterL * 0.15, 0, 0.8), crash));
    const lt = hasTrig ? Math.min(1, k * (absOn ? 0.95 : 0)) : 0;
    const rt = hasTrig ? Math.min(1, k * spin) : 0;
    if (this._hTestT > 0) return; // đang rung thử

    // [SỬA rung] mỗi lệnh rung kéo dài 100 ms (đủ phủ khung hình 30 khung/giây, không hở); lệnh sau thay lệnh trước.
    // Khi vừa hết rung (hoặc nhịp tắt của ABS / giới hạn vòng tua) thì gửi một lệnh rung 0 để dừng ngay.
    const active = strong > 0.04 || weak > 0.04 || lt > 0.04 || rt > 0.04;
    if (active) {
      send(strong, weak, lt, rt, 100);
      this._hSending = true;
    } else if (this._hSending) {
      send(0, 0, 0, 0, 40);
      this._hSending = false;
    }
  }

}
