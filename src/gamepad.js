// Exact 1:1 Port of Roblox Studio CarClient.client.lua Gamepad Controls & Haptics
// Standard W3C Gamepad Mapping (Xbox / PlayStation DualSense / XInput):
//   RT (btn 7): Throttle | LT (btn 6): Brake | Left Stick X (axis 0): Steer | L3 (btn 10): Horn
//   Right Stick (axes 2,3): Pull Down (<=28 deg, starting from centre) = Clutch (latched!), Left/Right = Look with Mirror Detents (38/56 deg), Push Up = Look Back (-172 deg)
//   RB (btn 5) / LB (btn 4): Shift Up / Down | RB + LB together = straight to N
//   D-pad Down (btn 13): Parking Brake | Hold D-pad Up (btn 12): Ignition Start/Stop (Manual: clutch in)
//   D-pad Left/Right (btn 14/15): Turn Signal (tap = 3 flashes, tap again = stay on, self-cancels), Hazard (Hold >= 0.45s)
//   A (btn 0): Tap = Camera, Hold 1.0s = TCS
//   B (btn 1): Tap = Headlights on/off, Hold 0.4s = High beam on/off, Double tap = Flash high beam
//   X (btn 2): Hold 1.0s = Manual <-> Auto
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
const BRAKE_GAMMA = 2.2;
const THROTTLE_GAMMA = 1.3;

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
    this.actions = actions; // callbacks: shiftUp, shiftDown, toggleParkingBrake, toggleCam, toggleTCS, toggleHeadlight, toggleABS, toggleTrans, toggleHelp, toggleAutoClutch, resetCar, setTurnSignal, playClick, say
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
    const btns = gp.buttons;
    const isDown = (i) => !!(btns[i] && (btns[i].pressed || btns[i].value > 0.5));
    const val = (i) => (btns[i] ? btns[i].value : 0);

    // 1. Analog Triggers & Left Stick Steer
    out.throttle = Math.pow(triggerValue(val(7)), THROTTLE_GAMMA); // RT / R2
    out.brakeRaw = triggerValue(val(6));                            // LT / L2
    out.brake = Math.pow(out.brakeRaw, BRAKE_GAMMA);
    out.steer = -stickValue(gp.axes[0] || 0); // + = turn left in Three.js, - = turn right
    out.horn = isDown(10);               // L3 (press left stick)
    out.ignitionHeld = isDown(12);       // Hold D-pad Up = Ignition Start / Stop

    // 2. Right Stick (axes[2] = X, -axes[3] = Y so Down = -1 exactly like Roblox Thumbstick2!)
    const rawX = gp.axes[2] || 0;
    const rawY = -(gp.axes[3] || 0);
    const mag = Math.hypot(rawX, rawY);
    const ang = (Math.atan2(Math.abs(rawX), Math.max(-rawY, 1e-4)) * 180) / Math.PI; // 0° = straight down, 90° = horizontal

    let gpClutch = 0; // độ kéo cần (0–1), chưa đổi sang bàn đạp
    if (mag < 0.2) this.stickClutchArmed = true; // cần về giữa thì sẵn sàng nhận côn lần sau
    if (this.stickClutchLatched) {
      if (mag <= 0.16 || rawY >= 0.25) {
        this.stickClutchLatched = false;
      } else {
        const upFade = rawY > 0.05 ? clamp((0.25 - rawY) / 0.2, 0, 1) : 1;
        gpClutch = clamp((Math.min(mag, 1) - 0.12) / 0.8, 0, 1) * upFade;
      }
    } else if (this.stickClutchArmed && rawY < -0.14 && ang <= CLUTCH_CONE_DEG) {
      gpClutch = clamp((Math.min(mag, 1) - 0.14) / 0.78, 0, 1);
      if (gpClutch >= 0.15) this.stickClutchLatched = true;
    } else if (mag >= 0.2) {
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

    // 3. RB (5) = Lên số, LB (4) = Về số, bấm cả hai gần như cùng lúc (trong 60 ms) = rút về N.
    //    Mỗi lần bấm chờ 60 ms (người không cảm thấy) để biết có phải bấm đôi không.
    const rbNew = isDown(5) && !this.prevBtns[5];
    const lbNew = isDown(4) && !this.prevBtns[4];
    if (!isDown(4) && !isDown(5)) this.shiftComboLock = false;
    if ((rbNew && lbNew) || (this.shiftPending === 1 && lbNew) || (this.shiftPending === -1 && rbNew)) {
      this.shiftPending = 0;
      this.shiftComboLock = true;
      this.actions.shiftNeutral?.();
    } else if (!this.shiftComboLock) {
      if (rbNew) { this.shiftPending = 1; this.shiftPendingT = 0; }
      else if (lbNew) { this.shiftPending = -1; this.shiftPendingT = 0; }
    }
    if (this.shiftPending !== 0) {
      this.shiftPendingT += dt;
      if (this.shiftPendingT >= 0.06) {
        if (this.shiftPending === 1) this.actions.shiftUp?.();
        else this.actions.shiftDown?.();
        this.shiftPending = 0;
      }
    }
    if (isDown(13) && !this.prevBtns[13]) this.actions.toggleParkingBrake?.();

    // 3b. Nút B: chạm = bật/tắt đèn (chờ 0,25 s xem có chạm lần hai), chạm hai lần = nháy pha,
    //     giữ 0,4 s = bật/tắt pha (chiếu xa) — giống gạt cần đèn trên xe thật.
    const bDown = isDown(1);
    const bWas = this.prevBtns[1];
    if (bDown && !bWas) {
      if (this.bTapWait >= 0) {
        this.bTapWait = -1;
        this.bConsumed = true;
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
    }
    if (this.bTapWait >= 0) {
      this.bTapWait += dt;
      if (this.bTapWait > 0.25) {
        this.bTapWait = -1;
        this.actions.toggleHeadlight?.();
      }
    }

    // 4. D-pad Left (14) & D-pad Right (15): Tap = Turn Signal, Hold >= 0.45s = Hazard!
    for (const [btnIdx, dir] of [[14, -1], [15, 1]]) {
      const down = isDown(btnIdx);
      const was = this.prevBtns[btnIdx];
      if (down && !was) {
        this.dpadHoldDir = dir;
        this.dpadHoldTime = 0;
        this.dpadHazardFired = false;
      } else if (!down && was && this.dpadHoldDir === dir) {
        if (!this.dpadHazardFired) {
          this.actions.toggleTurnSignal?.(dir);
        }
        this.dpadHoldDir = 0;
        this.dpadHoldTime = 0;
      }
    }
    if (this.dpadHoldDir !== 0) {
      this.dpadHoldTime += dt;
      if (this.dpadHoldTime >= 0.45 && !this.dpadHazardFired) {
        this.dpadHazardFired = true;
        this.actions.toggleHazard?.();
      }
    }

    // 5. Tap / Hold Buttons matching CarClient.client.lua PAD table:
    const padDefs = {
      0: { tap: () => this.actions.toggleCam?.(), hold: () => this.actions.toggleTCS?.(), holdTime: 1.0 },
      2: { hold: () => this.actions.toggleTrans?.(), holdTime: 1.0, hint: 'Giữ X 1 giây để đổi Số sàn ↔ Tự động' },
      3: { tap: () => this.actions.toggleHelp?.(), hold: () => this.actions.toggleAutoClutch?.(), holdTime: 0.5, hint: 'Giữ Y 0.5s để bật/tắt Hỗ trợ côn (chạm = hướng dẫn)' },
      8: {
        tap: () => {
          this.rearLookLatched = !this.rearLookLatched;
          this.actions.playClick?.(true);
        },
        hold: () => this.actions.resetCar?.(),
        holdTime: 1.0,
        hint: 'Giữ View 1 giây để đặt lại xe (chạm nhanh = ngoái nhìn sau)',
      },
    };

    for (const key of Object.keys(padDefs)) {
      const idx = Number(key);
      const def = padDefs[idx];
      const down = isDown(idx);
      const was = this.prevBtns[idx];
      if (down && !was) {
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
        if (h && !h.fired && def.tap) def.tap();
      }
    }

    // Save button states for next frame
    for (let i = 0; i < Math.min(btns.length, 20); i++) {
      this.prevBtns[i] = isDown(i);
    }

    // 6. Dual-Rumble Haptics (Clutch Bite, Engine Lug, Tire Slip / ABS)
    this.updateHaptics(gp, dt, car);

    return out;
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
    const spin = car.throttle > 0.2 && car.brakePedal < 0.05 && car.tireSlip > 0.3 ? clamp((car.tireSlip - 0.3) * 1.2, 0, 0.8) : 0;

    const strong = clamp(lug + crank + catchP + absPulse, 0, 0.9);
    const weak = clamp(bite + slip + gearP + crank * 0.6, 0, 0.8);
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
