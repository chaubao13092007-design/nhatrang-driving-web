// Exact 1:1 Port of Roblox Studio CarClient.client.lua Gamepad Controls & Haptics
// Standard W3C Gamepad Mapping (Xbox / PlayStation DualSense / XInput):
//   RT (btn 7): Throttle | LT (btn 6): Brake | Left Stick X (axis 0): Steer | L3 (btn 10): Horn
//   Right Stick (axes 2,3): Pull Down (<=28 deg, starting from centre) = Clutch (latched!), Left/Right = Look with Mirror Detents (38/56 deg), Push Up = Look Back (-172 deg)
//   Kiểu nút 1 (mặc định): RB (btn 5) / LB (btn 4) = Lên / Về số, RB + LB cùng lúc = về N
//   Kiểu nút 2 (số ở nút mặt, như Forza): B (btn 1) / X (btn 2) = Lên / Về số, B + X cùng lúc = về N;
//     đèn chuyển sang RB, giữ LB 1 giây = Số sàn <-> Tự động. Đổi kiểu: giữ View rồi chạm Y.
//   D-pad Down (btn 13): Parking Brake (dưới ~10 km/h: bấm = kéo/nhả; nhanh hơn: chỉ phanh khi đang giữ)
//   Hold D-pad Up (btn 12): Ignition Start/Stop (Manual: clutch in)
//   D-pad Left/Right (btn 14/15): chạm = xi-nhan nháy 3 lần (chuyển làn), giữ 0,3 s = xi-nhan giữ luôn (tự tắt khi trả lái),
//     giữ 1 s hoặc bấm cả trái + phải = đèn khẩn cấp (Hazard)
//   Bấm D-pad bằng ngón cái trái: nếu cần trái bật về giữa đúng lúc đó thì giữ nguyên góc lái (không tự trả lái)
//   A (btn 0): Tap = Camera, Hold 1.0s = TCS
//   Nút đèn (B ở kiểu 1, RB ở kiểu 2): chạm = bật/tắt đèn, giữ 0,4 s = pha, chạm hai lần (giữ lần hai) = nháy pha suốt lúc giữ
//   X (btn 2, kiểu 1): Hold 1.0s = Manual <-> Auto
//   Y (btn 3): Tap = Help/Pause, Hold 0.5s = Auto-Clutch toggle
//   View/Select (btn 8): Tap = Latch Rear Look, Hold 1.0s = Reset Car
//   R3 (btn 11): Intentionally Unbound (prevents accidental press while pulling right stick for clutch!)

const STICK_DEADZONE = 0.07;
const STICK_CURVE = 1.35;
const TRIGGER_DEADZONE = 0.04;
const TRIGGER_FULL = 0.97;
const LOOK_MAX_DEG = 110;

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function triggerValue(v) {
  if (v <= TRIGGER_DEADZONE) return 0;
  return clamp((v - TRIGGER_DEADZONE) / (TRIGGER_FULL - TRIGGER_DEADZONE), 0, 1);
}

// [SỬA tay cầm] Cò có lò xo nhẹ và hành trình ngắn hơn bàn đạp thật, nên cho đường cong:
// phanh mũ 2,2 (bóp nửa cò ≈ 0,3 g như đạp nhẹ phanh thật — đo trong bài thử, mũ 1,7 cho 0,41 g), ga mũ 1,3.
const BRAKE_GAMMA = 2.3;
const THROTTLE_GAMMA = 1.3;
// [SỬA tay cầm vòng 2] thêm một phần thẳng nhỏ ở đầu cò: bóp nhẹ 20% đã rà phanh ~0,1 g (trước ~0,08 g), nửa cò vẫn ≈ 0,3 g
const BRAKE_LINEAR = 0.1;
function brakeCurve(r) {
  return clamp(Math.pow(r, BRAKE_GAMMA) + BRAKE_LINEAR * r * (1 - r) * (1 - r), 0, 1);
}

// [SỬA tay cầm] Cần phải -> bàn đạp côn: đoạn giữa (vùng côn bắt) được kéo giãn ra cho dễ giữ côn.
//   cần 0–0,2 -> côn 0–0,25 | cần 0,2–0,85 -> côn 0,25–0,70 (gồm cả vùng bắt 0,28–0,68) | cần 0,85–1 -> côn 0,70–1
function clutchMap(s) {
  if (s <= 0) return 0;
  if (s < 0.2) return s * 1.25;
  if (s < 0.85) return 0.25 + ((s - 0.2) / 0.65) * 0.45;
  return clamp(0.7 + ((s - 0.85) / 0.15) * 0.3, 0, 1);
}

const CLUTCH_CONE_DEG = 28; // chỉ kéo cần gần thẳng xuống mới là côn (trước là 52°, quay đầu nhìn gương hay bị dính côn)

function stickValue(x) {
  const m = Math.abs(x);
  if (m <= STICK_DEADZONE) return 0;
  const t = clamp((m - STICK_DEADZONE) / (1 - STICK_DEADZONE), 0, 1);
  return Math.sign(x) * Math.pow(t, STICK_CURVE);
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
      return out;
    }

    out.connected = true;
    this.t += dt;
    const btns = gp.buttons;
    const isDown = (i) => !!(btns[i] && (btns[i].pressed || btns[i].value > 0.5));
    const val = (i) => (btns[i] ? btns[i].value : 0);

    // 1. Analog Triggers & Left Stick Steer
    out.throttle = Math.pow(triggerValue(val(7)), THROTTLE_GAMMA); // RT / R2
    out.brakeRaw = triggerValue(val(6));                            // LT / L2
    out.brake = brakeCurve(out.brakeRaw);
    out.steer = -stickValue(gp.axes[0] || 0); // + = turn left in Three.js, - = turn right
    out.steer = this.holdSteerForDpad(out.steer, isDown);
    out.horn = isDown(10);               // L3 (press left stick)
    out.ignitionHeld = isDown(12);       // Hold D-pad Up = Ignition Start / Stop

    // 2. Right Stick (axes[2] = X, -axes[3] = Y so Down = -1 exactly like Roblox Thumbstick2!)
    const rawX = gp.axes[2] || 0;
    const rawY = -(gp.axes[3] || 0);
    const mag = Math.hypot(rawX, rawY);
    const ang = (Math.atan2(Math.abs(rawX), Math.max(-rawY, 1e-4)) * 180) / Math.PI; // 0° = straight down, 90° = horizontal

    let gpClutch = 0; // độ kéo cần (0–1), chưa đổi sang bàn đạp
    if (mag < 0.2) this.stickClutchArmed = true; // cần về giữa thì sẵn sàng nhận côn lần sau
    // [SỬA tay cầm vòng 2] đang nhìn gương rồi vòng cần xuống thẳng (không qua giữa) để đạp côn khi phanh: nằm yên trong
    // vùng côn ~0,12 s là nhận côn (vòng qua nhanh thì không, nên quay đầu nhìn không bị dính côn).
    const inDownZone = rawY < -0.14 && ang <= CLUTCH_CONE_DEG;
    this.clutchDownZoneT = inDownZone ? this.clutchDownZoneT + dt : 0;
    if (inDownZone && this.clutchDownZoneT >= 0.12) this.stickClutchArmed = true;
    if (this.stickClutchLatched) {
      if (mag <= 0.16 || rawY >= 0.25) {
        this.stickClutchLatched = false;
      } else {
        const upFade = rawY > 0.05 ? clamp((0.25 - rawY) / 0.2, 0, 1) : 1;
        gpClutch = clamp((Math.min(mag, 1) - 0.12) / 0.8, 0, 1) * upFade;
      }
    } else if (this.stickClutchArmed && inDownZone) {
      gpClutch = clamp((Math.min(mag, 1) - 0.14) / 0.78, 0, 1);
      if (gpClutch >= 0.15) this.stickClutchLatched = true;
    } else if (mag >= 0.2 && !inDownZone) {
      // cần rời khỏi giữa theo hướng khác (quay đầu nhìn gương...) -> không được tính là côn cho tới khi về giữa
      this.stickClutchArmed = false;
    }
    out.clutch = clutchMap(gpClutch);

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
      gpLookDeg = -dir * deg;
    }

    const gpLookBack = !this.stickClutchLatched && gpClutch < 0.05 && rawY > 0.5
      ? clamp((rawY - 0.5) / 0.4, 0, 1)
      : 0;

    if (gpLookBack > 0.6 || this.rearLookLatched) {
      out.targetLookYaw = -172; // Look back over right shoulder
    } else if (gpLookDeg !== null) {
      out.targetLookYaw = gpLookDeg;
    }

    // 3. Sang số. Kiểu 1: RB = lên số, LB = về số. Kiểu 2: B = lên số, X = về số.
    //    Bấm hai nút số gần như cùng lúc (trong 60 ms) = rút về N; mỗi lần bấm chờ 60 ms (người không cảm thấy) để biết có phải bấm đôi không.
    const UP = this.layout === 2 ? 1 : 5;
    const DOWN = this.layout === 2 ? 2 : 4;
    const LIGHT = this.layout === 2 ? 5 : 1;
    const TRANS = this.layout === 2 ? 4 : 2;
    const upNew = isDown(UP) && !this.prevBtns[UP];
    const downNew = isDown(DOWN) && !this.prevBtns[DOWN];
    if (!isDown(UP) && !isDown(DOWN)) this.shiftComboLock = false;
    if ((upNew && downNew) || (this.shiftPending === 1 && downNew) || (this.shiftPending === -1 && upNew)) {
      this.shiftPending = 0;
      this.shiftComboLock = true;
      this.actions.shiftNeutral?.();
    } else if (!this.shiftComboLock) {
      if (upNew) { this.shiftPending = 1; this.shiftPendingT = 0; }
      else if (downNew) { this.shiftPending = -1; this.shiftPendingT = 0; }
    }
    if (this.shiftPending !== 0) {
      this.shiftPendingT += dt;
      if (this.shiftPendingT >= 0.06) {
        if (this.shiftPending === 1) this.actions.shiftUp?.();
        else this.actions.shiftDown?.();
        this.shiftPending = 0;
      }
    }

    // 3a. Phanh tay (D-pad xuống): dưới ~10 km/h bấm = kéo/nhả (khoá lại như cần phanh tay thật);
    //     nhanh hơn thì chỉ phanh khi đang giữ, buông ra là nhả (không lỡ tay khoá bánh sau khi đang chạy).
    if (isDown(13) && !this.prevBtns[13]) this.actions.parkingBrakePress?.();
    else if (!isDown(13) && this.prevBtns[13]) this.actions.parkingBrakeRelease?.();

    // 3b. Nút đèn (B ở kiểu 1, RB ở kiểu 2): chạm = bật/tắt đèn (chờ 0,25 s xem có chạm lần hai),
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
    //    giữ 1 s hoặc bấm cả hai bên = đèn khẩn cấp.
    const lDown = isDown(14), rDown = isDown(15);
    const lNew = lDown && !this.prevBtns[14], rNew = rDown && !this.prevBtns[15];
    if ((lNew && rDown) || (rNew && lDown)) {
      // bấm cả hai bên: đèn khẩn cấp (bỏ xi-nhan vừa bật bởi lần giữ trước đó nếu có)
      if (this.dpadLatchFired) this.actions.cancelSignalLatch?.();
      this.dpadHoldDir = 2; // 2 = đang bấm cả hai, chờ thả hết
      this.dpadHazardFired = true;
      this.actions.toggleHazard?.();
    } else if (this.dpadHoldDir === 2) {
      if (!lDown && !rDown) this.dpadHoldDir = 0;
    } else {
      for (const [btnIdx, dir, down] of [[14, -1, lDown], [15, 1, rDown]]) {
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
        if (this.dpadHoldTime >= 1.0 && !this.dpadHazardFired) {
          this.dpadHazardFired = true;
          this.actions.cancelSignalLatch?.();
          this.actions.toggleHazard?.();
        }
      }
    }

    // 4b. Đổi kiểu nút: giữ View rồi chạm Y (View lúc đó không tính là chạm/giữ nữa)
    if (isDown(8) && isDown(3) && !this.prevBtns[3]) {
      this.layout = this.layout === 2 ? 1 : 2;
      try { globalThis.localStorage?.setItem('vios.padLayout', String(this.layout)); } catch (_) {}
      if (this.holds[8]) this.holds[8].fired = true;
      this.yConsumed = true;
      this.shiftPending = 0;
      this.bTapWait = -1;
      this.actions.playClick?.(true);
      this.actions.say?.(this.layout === 2
        ? '🎮 Kiểu nút 2: B = lên số, X = về số, B+X = về N · RB = đèn · giữ LB 1 s = đổi số sàn/tự động'
        : '🎮 Kiểu nút 1: RB = lên số, LB = về số, RB+LB = về N · B = đèn · giữ X 1 s = đổi số sàn/tự động');
      this.actions.layoutChanged?.(this.layout);
    }

    // 5. Tap / Hold Buttons matching CarClient.client.lua PAD table:
    const transHint = this.layout === 2 ? 'Giữ LB 1 giây để đổi Số sàn ↔ Tự động' : 'Giữ X 1 giây để đổi Số sàn ↔ Tự động';
    const padDefs = {
      0: { tap: () => this.actions.toggleCam?.(), hold: () => this.actions.toggleTCS?.(), holdTime: 1.0 },
      [TRANS]: { hold: () => this.actions.toggleTrans?.(), holdTime: 1.0, hint: transHint },
      3: { tap: () => this.actions.toggleHelp?.(), hold: () => this.actions.toggleAutoClutch?.(), holdTime: 0.5, hint: 'Giữ Y 0.5s để bật/tắt Hỗ trợ côn (chạm = hướng dẫn)' },
      8: {
        tap: () => {
          this.rearLookLatched = !this.rearLookLatched;
          this.actions.playClick?.(true);
        },
        hold: () => this.actions.resetCar?.(),
        holdTime: 1.0,
        hint: 'Giữ View 1 giây để đặt lại xe (chạm nhanh = ngoái nhìn sau · giữ View + chạm Y = đổi kiểu nút)',
      },
    };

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

  // [MỚI tay cầm vòng 2] Ngón cái trái vừa lái (cần trái) vừa bấm D-pad: khi nhấc ngón khỏi cần để bấm D-pad, cần bật về
  // giữa làm vô lăng tự trả lái giữa cua. Nếu cần bật về giữa trong ~80 ms quanh lúc bấm D-pad thì giữ nguyên góc lái cũ
  // tới khi thả D-pad + 0,15 s, hoặc tới khi cần trái được đẩy lại.
  holdSteerForDpad(steer, isDown) {
    const dpadAny = isDown(12) || isDown(13) || isDown(14) || isDown(15);
    const dpadNew = (isDown(12) && !this.prevBtns[12]) || (isDown(13) && !this.prevBtns[13]) ||
      (isDown(14) && !this.prevBtns[14]) || (isDown(15) && !this.prevBtns[15]);
    if (dpadNew) this.lastDpadPressT = this.t;
    const prev = this.prevSteer;
    this.prevSteer = steer;

    // cần trái được đẩy lại -> bỏ giữ, lái theo cần
    if (Math.abs(steer) >= 0.08) {
      this.steerHold = null;
      this.snapT = -1;
      return steer;
    }
    // vừa bật về giữa (từ ≥0,15 xuống gần 0 trong một khung hình)
    if (Math.abs(prev) >= 0.15 && this.steerHold === null) {
      this.snapT = this.t;
      this.snapVal = prev;
      if (dpadAny || this.t - this.lastDpadPressT <= 0.08) {
        this.steerHold = prev;
        this.steerHoldUntil = Infinity;
      }
    }
    // D-pad bấm ngay sau khi cần bật về -> giữ (trả lại) góc lái cũ. Trong 80 ms đầu góc lái được giữ sẵn; tới 0,2 s
    // (ngón cái đi chậm) thì vô lăng chỉ kịp trả về một chút rồi quay lại góc cũ.
    if (this.steerHold === null && this.snapT >= 0 && dpadNew && this.t - this.snapT <= 0.2) {
      this.steerHold = this.snapVal;
      this.steerHoldUntil = Infinity;
    }
    if (this.steerHold === null && this.snapT >= 0 && this.t - this.snapT <= 0.08) {
      // chờ tối đa 80 ms xem có bấm D-pad không (giữ góc trong lúc chờ)
      return this.snapVal;
    }
    if (this.steerHold !== null) {
      if (dpadAny) this.steerHoldUntil = Infinity;
      else if (this.steerHoldUntil === Infinity) this.steerHoldUntil = this.t + 0.15;
      if (this.t >= this.steerHoldUntil) {
        this.steerHold = null;
        this.snapT = -1;
        return steer;
      }
      return this.steerHold;
    }
    return steer;
  }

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

  // [SỬA tay cầm] Rung tay cầm:
  //  - ABS: rung đập ~12 lần/giây (như bàn đạp phanh rung khi ABS làm việc), không phải rung đều
  //  - đề máy: rung lạch cạch; máy nổ: một cú rung mạnh ngắn
  //  - vào số: một cái giật nhẹ; máy ì (vòng tua quá thấp): rung nặng
  //  - tay cầm có rung ở cò (Xbox): cò trái rung khi ABS, cò phải rung khi bánh trước quay trượt
  //  - [vòng 2] cua sát giới hạn bám: motor nhẹ rung theo độ trượt ngang của lốp trước (thiếu lái) và lốp sau (thừa lái)
  updateHaptics(gp, dt, car) {
    const act = gp.vibrationActuator;
    if (!act || typeof act.playEffect !== 'function') return;

    // sự kiện (luôn theo dõi, kể cả giữa hai nhịp rung)
    const gearKey = car.transmission === 'Manual' ? car.gear : car.selector;
    if (this._hGear === undefined) this._hGear = gearKey;
    if (gearKey !== this._hGear) { this._hGear = gearKey; this._hGearT = 0.07; }
    if (this._hEngine === undefined) this._hEngine = car.engineOn;
    if (car.engineOn && !this._hEngine) this._hCatchT = 0.16;
    this._hEngine = car.engineOn;
    this._hGearT = Math.max(0, (this._hGearT || 0) - dt);
    this._hCatchT = Math.max(0, (this._hCatchT || 0) - dt);

    this._hapticTimer += dt;
    if (this._hapticTimer < 0.04) return;
    this._hapticTimer = Math.min(this._hapticTimer - 0.04, 0.04); // nhịp đều 40 ms -> ABS đập 12,5 lần/giây
    this._absPhase = !this._absPhase;

    const lug = car.engineOn && car.rpm < 680 ? clamp((680 - car.rpm) / 260, 0, 1) * 0.45 : 0;
    const crank = car.cranking && !car.engineOn ? 0.3 + Math.random() * 0.2 : 0;
    const catchP = this._hCatchT > 0 ? 0.75 : 0;
    const absPulse = car.absActive ? (this._absPhase ? 0.7 : 0) : 0;
    const bite = (car.clutchSlip || 0) * 0.35;
    const gearP = this._hGearT > 0 ? 0.4 : 0;
    const slip = car.tireSlip > 0.45 ? (car.tireSlip - 0.45) * 0.5 : 0;
    // [MỚI tay cầm vòng 2] cua tới giới hạn bám: lốp trước quá điểm bám (thiếu lái) -> rung nhẹ rè rè tăng dần;
    // đuôi xe trượt (thừa lái) -> rung mạnh hơn, đập theo nhịp để phân biệt được.
    const under = clamp(((car.frontSlipLat || 0) - 0.85) / 0.45, 0, 1);
    const over = clamp(((car.rearSlipLat || 0) - 0.8) / 0.5, 0, 1);
    const corner = car.absActive ? 0 : under * 0.32 + over * (this._absPhase ? 0.55 : 0.3);
    const spin = car.throttle > 0.2 && car.brakePedal < 0.05 && car.tireSlip > 0.3 ? clamp((car.tireSlip - 0.3) * 1.2, 0, 0.8) : 0;

    const strong = clamp(lug + crank + catchP + absPulse, 0, 0.9);
    const weak = clamp(bite + slip + gearP + crank * 0.6 + corner, 0, 0.8);
    const hasTrig = Array.isArray(act.effects) && act.effects.includes('trigger-rumble');
    const lt = hasTrig ? absPulse : 0;
    const rt = hasTrig ? spin : 0;

    if (strong > 0.04 || weak > 0.04 || lt > 0.04 || rt > 0.04) {
      try {
        if (hasTrig) {
          act.playEffect('trigger-rumble', { duration: 50, strongMagnitude: strong, weakMagnitude: weak, leftTrigger: lt, rightTrigger: rt });
        } else {
          act.playEffect('dual-rumble', { duration: 50, strongMagnitude: strong, weakMagnitude: weak });
        }
      } catch (_) {
        // Ignore browser autoplay/focus haptic restrictions
      }
    }
  }
}
