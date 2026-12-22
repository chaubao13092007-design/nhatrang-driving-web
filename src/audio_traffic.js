// TIẾNG XE QUANH MÌNH: 7 giọng, mỗi giọng là một xe thật đang chạy gần nhất (đúng vị trí, tốc độ, ga, hiệu ứng Doppler).
// Tiếng máy dựng từ chuỗi hoà âm của chu trình 4 kỳ (bậc 0,5 = một lần nổ của một xi-lanh):
//  - xe máy 1 xi-lanh: nổ thưa, "bạch bạch"; ô tô 4 xi-lanh: êm, bậc 2 trội; xe tải, buýt máy dầu: gõ nặng, nhiều bậc cao.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const N = 7;

function wave(ctx, amp) {
  const n = 220, re = new Float32Array(n), im = new Float32Array(n);
  for (let k = 1; k < n; k++) { const a = amp(k), ph = k * k * 0.035; re[k] = a * Math.cos(ph); im[k] = a * Math.sin(ph); }
  return ctx.createPeriodicWave(re, im);
}

// mức to, độ to tiếng lốp
const KIND = { scooter: ['moto', 0.42, 0.25], sedan: ['car', 0.20, 0.8], hatch: ['car', 0.20, 0.75], suv: ['car', 0.24, 0.9], van: ['diesel', 0.32, 0.9], truck: ['diesel', 0.55, 1.1], bus: ['diesel', 0.62, 1.3] };

function rpmOf(type, v, a, r) {
  if (type === 'moto') return v < 0.6 && a < 0.3 ? 1650 + r * 200 : 3000 + v * 235 + clamp(a, 0, 2) * 1100; // hộp số vô cấp: vừa ga là vòng tua vọt lên
  const g = type === 'diesel' ? [3.2, 6, 10, 15, 40] : [4, 8, 13, 19, 45], idle = type === 'diesel' ? 620 : 780, top = type === 'diesel' ? 1900 : 2500;
  let i = 0; while (i < 4 && v > g[i]) i++;
  const lo = i ? g[i - 1] * 0.62 : 0;
  return Math.max(idle + r * 40, idle + (top - idle) * clamp((v - lo) / (g[i] - lo), 0, 1) * (0.72 + 0.28 * clamp(a, 0, 1.5)));
}

export class TrafficVoices {
  constructor(audio) {
    const ctx = audio.ctx;
    this.audio = audio;
    this.waves = {
      moto: wave(ctx, (k) => (k === 1 ? 0.75 : 1) / Math.pow(k, 0.42) * Math.exp(-k / 70)),
      car: wave(ctx, (k) => (k % 4 === 0 ? 1.5 : k % 2 === 0 ? 0.32 : 0.12) / Math.pow(k, 0.62) * Math.exp(-k / 45)),
      diesel: wave(ctx, (k) => (k % 4 === 0 ? 1.4 : k % 2 === 0 ? 0.5 : 0.3) / Math.pow(k, 0.38) * Math.exp(-k / 85)),
    };
    const gain = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const nz = ctx.createBufferSource(); nz.buffer = audio.noiseBuf; nz.loop = true; nz.start();
    this.v = Array.from({ length: N }, () => {
      const osc = ctx.createOscillator(), eng = gain(0), bp = ctx.createBiquadFilter(), tyre = gain(0), am = gain(1), lp = ctx.createBiquadFilter(), out = gain(0), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : gain(1);
      osc.setPeriodicWave(this.waves.car); osc.frequency.value = 20; osc.start();
      bp.type = 'bandpass'; bp.frequency.value = 850; bp.Q.value = 0.6; lp.type = 'lowpass'; lp.frequency.value = 5000;
      osc.connect(eng); eng.connect(lp); nz.connect(bp); bp.connect(tyre); tyre.connect(lp); lp.connect(am); am.connect(out); out.connect(pan);
      pan.connect(audio.worldBus);
      return { osc, eng, bp, tyre, lp, out, pan, car: null, type: '', ax: 0, pv: 0, fade: 0 };
    });
    this.pick = [];
  }

  // cars: xe quanh đây; L = { x, z, rx, rz (vectơ sang phải), vx, vz }
  update(dt, cars, L, level) {
    const au = this.audio, P = this.pick; P.length = 0;
    for (const c of cars) {
      if (c.dead) continue;
      const d = Math.hypot(c.x - L.x, c.z - L.z);
      if (d > 62) continue;
      c._aud = KIND[c.k][1] / (1 + d * d / 60) * (c.v < 0.5 ? 0.5 : 1) * (c.voice ? 1.35 : 1); // đang kêu thì ưu tiên giữ, khỏi đổi giọng xoành xoạch
      P.push(c);
    }
    P.sort((a, b) => b._aud - a._aud);
    if (P.length > N) P.length = N;
    for (const s of this.v) {
      if (s.car && !P.includes(s.car)) { s.car.voice = null; s.car = null; s.fade = 0.12; au._set(s.out.gain, 0, 0.03); }
      if (!s.car && s.fade > 0) s.fade -= dt;
    }
    for (const c of P) {
      if (c.voice) continue;
      const s = this.v.find((q) => !q.car && q.fade <= 0);
      if (!s) break;
      s.car = c; c.voice = s; s.pv = c.v; s.ax = 0;
      const type = KIND[c.k][0];
      if (s.type !== type) { s.type = type; s.osc.setPeriodicWave(this.waves[type]); }
      s.osc.frequency._last = undefined;
    }
    for (const s of this.v) {
      const c = s.car;
      if (!c) continue;
      const K = KIND[c.k], dx = c.x - L.x, dz = c.z - L.z, d = Math.max(1.2, Math.hypot(dx, dz));
      if (dt > 0) { s.ax += ((c.v - s.pv) / dt - s.ax) * Math.min(1, dt * 5); s.pv = c.v; }
      const away = ((c.hx * c.v - L.vx) * dx + (c.hz * c.v - L.vz) * dz) / d, dop = 343 / (343 + clamp(away, -60, 60));
      const rpm = rpmOf(s.type, c.v, s.ax, c.r1) * (c.rpmK || 1); // đổ đèo về số thấp: máy rú cao
      const load = clamp(0.45 + s.ax * 0.35 + Math.max(0, c.grade || 0) * 5, 0.25, 1); // leo dốc: máy gằn
      au._set(s.osc.frequency, (rpm / 120) * dop, 0.04);
      au._set(s.eng.gain, K[1] * load * (0.7 + rpm / 9000), 0.06);
      au._set(s.tyre.gain, K[2] * 0.42 * Math.min(1.4, (c.v / 14) ** 2), 0.06);
      au._set(s.bp.frequency, (650 + 22 * c.v) * dop, 0.06);
      au._set(s.lp.frequency, clamp(9000 / (1 + d / 14), 900, 7500), 0.08);
      au._set(s.out.gain, (level * 3.2) / (1 + (d / 3.2) ** 1.25), 0.04);
      if (s.pan.pan) au._set(s.pan.pan, clamp((dx * L.rx + dz * L.rz) / Math.max(d, 3), -0.92, 0.92), 0.04);
    }
  }
  mute() { for (const s of this.v) { if (s.car) { s.car.voice = null; s.car = null; } this.audio._set(s.out.gain, 0, 0.05); } }
}
