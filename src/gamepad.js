// Exact 1:1 Port of Roblox Studio CarClient.client.lua Gamepad Controls & Haptics
// Standard W3C Gamepad Mapping (Xbox / PlayStation DualSense / XInput):
//   RT (btn 7): Throttle | LT (btn 6): Brake | Left Stick X (axis 0): Steer | L3 (btn 10): Horn
//   Right Stick (axes 2,3): Pull Down (<=52 deg) = Clutch (latched!), Left/Right = Look with Mirror Detents (38/56 deg), Push Up = Look Back (-172 deg)
//   RB (btn 5) / LB (btn 4): Shift Up / Down
//   D-pad Down (btn 13): Parking Brake | Hold D-pad Up (btn 12): Ignition Start/Stop
//   D-pad Left/Right (btn 14/15): Turn Signal (Tap), Hazard (Hold >= 0.45s)
//   A (btn 0): Tap = Camera, Hold 1.0s = TCS
//   B (btn 1): Tap = Headlights, Hold 1.0s = ABS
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
    this.rearLookLatched = false;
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
    out.throttle = triggerValue(val(7)); // RT / R2
    out.brake = triggerValue(val(6));    // LT / L2
    out.steer = -stickValue(gp.axes[0] || 0); // + = turn left in Three.js, - = turn right
    out.horn = isDown(10);               // L3 (press left stick)
    out.ignitionHeld = isDown(12);       // Hold D-pad Up = Ignition Start / Stop

    // 2. Right Stick (axes[2] = X, -axes[3] = Y so Down = -1 exactly like Roblox Thumbstick2!)
    const rawX = gp.axes[2] || 0;
    const rawY = -(gp.axes[3] || 0);
    const mag = Math.hypot(rawX, rawY);
    const ang = (Math.atan2(Math.abs(rawX), Math.max(-rawY, 1e-4)) * 180) / Math.PI; // 0° = straight down, 90° = horizontal

    let gpClutch = 0;
    if (this.stickClutchLatched) {
      if (mag <= 0.16 || rawY >= 0.25) {
        this.stickClutchLatched = false;
      } else {
        const upFade = rawY > 0.05 ? clamp((0.25 - rawY) / 0.2, 0, 1) : 1;
        gpClutch = clamp((Math.min(mag, 1) - 0.12) / 0.8, 0, 1) * upFade;
      }
    } else if (rawY < -0.14 && ang <= 52) {
      gpClutch = clamp((Math.min(mag, 1) - 0.14) / 0.78, 0, 1);
      if (gpClutch >= 0.15) this.stickClutchLatched = true;
    }
    out.clutch = gpClutch;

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

    // 3. Instant Press Buttons: RB (5) = Shift Up, LB (4) = Shift Down, D-pad Down (13) = Parking Brake
    if (isDown(5) && !this.prevBtns[5]) this.actions.shiftUp?.();
    if (isDown(4) && !this.prevBtns[4]) this.actions.shiftDown?.();
    if (isDown(13) && !this.prevBtns[13]) this.actions.toggleParkingBrake?.();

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
      1: { tap: () => this.actions.toggleHeadlight?.(), hold: () => this.actions.toggleABS?.(), holdTime: 1.0 },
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

  updateHaptics(gp, dt, car) {
    if (!gp.vibrationActuator || typeof gp.vibrationActuator.playEffect !== 'function') return;
    this._hapticTimer += dt;
    if (this._hapticTimer < 0.08) return;
    this._hapticTimer = 0;

    const lug = car.engineOn && car.rpm < 680 ? clamp((680 - car.rpm) / 260, 0, 1) * 0.45 : 0;
    const bite = (car.clutchSlip || 0) * 0.35;
    const absPulse = car.absActive ? 0.55 : 0;
    const slip = car.tireSlip > 0.45 ? (car.tireSlip - 0.45) * 0.5 : 0;

    const strong = clamp(lug + absPulse, 0, 0.85);
    const weak = clamp(bite + slip, 0, 0.75);

    if (strong > 0.04 || weak > 0.04) {
      try {
        gp.vibrationActuator.playEffect('dual-rumble', {
          duration: 95,
          strongMagnitude: strong,
          weakMagnitude: weak,
        });
      } catch (_) {
        // Ignore browser autoplay/focus haptic restrictions
      }
    }
  }
}
