// ÂM THANH DỘI LẠI TỪ PHỐ XÁ. Không dùng bản ghi: xe "nghe" khoảng cách thật tới tường, cột, xe đỗ (tia dò vật lý) rồi dội lại.
//  - Dội sớm: 4 hướng (trái, phải, trước, sau), trễ = 2 × khoảng cách / 343 m/s. Chạy sát tường, qua cột đèn hay hàng xe đỗ
//    với kính hạ sẽ nghe "vù, vù" đúng nhịp từng vật.
//  - Vang dài: phố hẹp hai dãy nhà (~1,1 s) và gầm cầu / hầm (~2,3 s), to nhỏ theo độ kín xung quanh.
//    Rừng rậm: đuôi vang mềm, tán xạ dày, tiếng cao tắt nhanh. Biển trống: chỉ vài tiếng vọng thưa, xa, rất nhỏ.
// Đầu vào chỉ lấy tiếng NGOÀI xe; đầu ra đổ vào audio.worldBus (không quay lại đầu vào nên không hú).

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const C = 343;

// Đáp ứng xung: ồn tắt dần, tiếng cao tắt nhanh hơn tiếng trầm; vài cú dội rời rạc lúc đầu
function impulse(ctx, dur, tauLow, tauHigh, taps, seed) {
  const sr = ctx.sampleRate, n = Math.floor(sr * dur), b = ctx.createBuffer(2, n, sr);
  let s = seed;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return s / 2147483648; };
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    let lo = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, w = rnd();
      lo += (w - lo) * 0.10;
      const up = Math.min(1, t / 0.02);
      d[i] = up * (lo * 2.6 * Math.exp(-t / tauLow) + (w - lo) * 0.5 * Math.exp(-t / tauHigh));
    }
    for (const [t, g] of taps) { const k = Math.floor((t * (1 + ch * 0.07)) * sr); for (let i = 0; i < 60 && k + i < n; i++) d[k + i] += g * rnd() * Math.exp(-i / 18); }
  }
  return b;
}

export class StreetEcho {
  constructor(audio) {
    const ctx = audio.ctx;
    this.audio = audio;
    const gain = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
    this.input = gain(1);
    audio.extBus.connect(this.input);
    this.out = gain(1);
    this.out.connect(audio.worldBus);

    // tường nhà nuốt bớt tiếng cao, đất dội nhiều tiếng trầm: lấy dải giữa cho rõ tiếng dội
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 180;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3600;
    this.input.connect(hp); hp.connect(lp);
    const PAN = [-0.85, 0.85, 0, 0];
    this.side = PAN.map((pan) => {
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : gain(1);
      if (p.pan) p.pan.value = pan;
      p.connect(this.out);
      const taps = [0, 1].map(() => { const dl = ctx.createDelay(0.5), g = gain(0); lp.connect(dl); dl.connect(g); g.connect(p); return { dl, g }; });
      return { taps, k: 0, d: 99 };
    });

    this.late = [
      { buf: impulse(ctx, 1.3, 0.30, 0.16, [[0.031, 0.8], [0.047, 0.6], [0.071, 0.5], [0.096, 0.35]], 7), lvl: 0 },   // phố hẹp
      { buf: impulse(ctx, 2.6, 0.62, 0.40, [[0.012, 0.9], [0.021, 0.8], [0.034, 0.6], [0.052, 0.5]], 21), lvl: 0 },   // gầm cầu, hầm
      { buf: impulse(ctx, 1.8, 0.34, 0.07, [], 33), lvl: 0 },                                                      // rừng rậm
      { buf: impulse(ctx, 1.6, 0.07, 0.03, [[0.19, 0.5], [0.34, 0.32], [0.57, 0.2], [0.92, 0.12]], 45), lvl: 0 }, // biển trống
    ].map((o) => { const cv = ctx.createConvolver(), g = gain(0); cv.buffer = o.buf; cv.connect(g); g.connect(this.out); return { cv, g, on: false }; });
    this._lp = lp;
  }

  // side: 0 trái, 1 phải, 2 trước, 3 sau; d = khoảng cách mét (null: không có gì)
  setWall(i, d) {
    const s = this.side[i], t = this.audio.ctx.currentTime, near = d !== null && d < 70;
    const g = near ? 1.5 / (1 + d * 0.62) : 0;
    let tap = s.taps[s.k];
    if (near && Math.abs(d - s.d) > 1.5) {
      // vật khác hẳn: chuyển sang đường trễ thứ hai, không kéo lê độ trễ (sẽ nghe méo cao độ)
      tap.g.gain.setTargetAtTime(0, t, 0.02);
      s.k ^= 1; tap = s.taps[s.k];
      tap.dl.delayTime.cancelScheduledValues(t);
      tap.dl.delayTime.setValueAtTime((2 * d) / C + 0.002, t);
      tap.g.gain._last = undefined;
    } else if (near) this.audio._set(tap.dl.delayTime, (2 * d) / C + 0.002, 0.05);
    if (near) s.d = d;
    this.audio._set(tap.g.gain, g, near ? 0.018 : 0.06);
  }

  // street, roof, forest, sea: 0–1
  setSpace(street, roof, forest = 0, sea = 0) {
    for (let i = 0; i < 4; i++) {
      const v = i === 0 ? 0.55 * street * (1 - roof) : i === 1 ? 0.95 * roof : i === 2 ? 0.5 * forest * (1 - roof) : 0.35 * sea * (1 - roof) * (1 - street);
      const L = this.late[i], on = v > 0.004;
      if (on !== L.on) { L.on = on; if (on) this._lp.connect(L.cv); else setTimeout(() => { if (!L.on) try { this._lp.disconnect(L.cv); } catch { /* đã tháo */ } }, 1500); }
      this.audio._set(L.g.gain, v, 0.35);
    }
  }
}

// Dò xung quanh bằng tia vật lý: mỗi khung 2 tia hông + 1 tia luân phiên (trước, sau, trời, 8 hướng trên cao)
export class SpaceProbe {
  constructor(RAPIER, world) {
    this.world = world; this.ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
    this.wide = new Float32Array(8).fill(60); this.roofD = 99; this.k = 0;
    this.walls = [null, null, null, null]; this.street = 0; this.roof = 0;
  }
  _cast(p, y, dx, dy, dz, max, body) {
    const r = this.ray; r.origin.x = p.x; r.origin.y = y; r.origin.z = p.z; r.dir.x = dx; r.dir.y = dy; r.dir.z = dz;
    const h = this.world.castRay(r, max, true, undefined, undefined, undefined, body);
    return h ? h.timeOfImpact ?? h.toi : null;
  }
  // fx, fz: hướng mũi (đơn vị)
  step(p, fx, fz, body, dt) {
    const y = p.y + 0.55;
    this.walls[0] = this._cast(p, y, fz, 0, -fx, 60, body);
    this.walls[1] = this._cast(p, y, -fz, 0, fx, 60, body);
    const k = this.k = (this.k + 1) % 11;
    if (k === 0) this.walls[2] = this._cast(p, y, fx, 0, fz, 60, body);
    else if (k === 1) this.walls[3] = this._cast(p, y, -fx, 0, -fz, 60, body);
    else if (k === 2) this.roofD = this._cast(p, p.y + 1.6, 0, 1, 0, 14, body) ?? 99;
    else { const a = (k - 3) * Math.PI / 4; this.wide[k - 3] = this._cast(p, p.y + 4.5, Math.cos(a), 0, Math.sin(a), 60, body) ?? 60; }
    let e = 0;
    for (let i = 0; i < 8; i++) e += clamp(1 - this.wide[i] / 45, 0, 1);
    const w = 1 - Math.exp(-dt * 2.5);
    this.street += (clamp(e / 4.5, 0, 1) - this.street) * w;
    this.roof += ((this.roofD < 13 ? clamp(1.25 - this.roofD / 14, 0, 1) : 0) - this.roof) * (1 - Math.exp(-dt * 6));
  }
}
