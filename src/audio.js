// Procedural WebAudio 4-Cylinder Toyota 2NR-FE 1.5L Engine, Starter, Shift, Blinker & Horn
export class VehicleAudio {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.master = null;
    this.osc1 = null;
    this.osc2 = null;
    this.oscSub = null;
    this.filter = null;
    this.engGain = null;
    this.noiseGain = null;
    this.hornGain = null;
  }

  init() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.started = true;

    this.master = this.ctx.createGain();
    this.master.gain.value = 0.35;
    this.master.connect(this.ctx.destination);

    // 4-cylinder engine firing harmonics (f0 = RPM / 60 * 2)
    this.filter = this.ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 320;
    this.filter.Q.value = 2.2;

    this.engGain = this.ctx.createGain();
    this.engGain.gain.value = 0.0;

    this.osc1 = this.ctx.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc2 = this.ctx.createOscillator();
    this.osc2.type = 'triangle';
    this.oscSub = this.ctx.createOscillator();
    this.oscSub.type = 'sine';

    const g1 = this.ctx.createGain(); g1.gain.value = 0.42;
    const g2 = this.ctx.createGain(); g2.gain.value = 0.35;
    const g3 = this.ctx.createGain(); g3.gain.value = 0.28;

    this.osc1.connect(g1); g1.connect(this.filter);
    this.osc2.connect(g2); g2.connect(this.filter);
    this.oscSub.connect(g3); g3.connect(this.filter);

    this.filter.connect(this.engGain);
    this.engGain.connect(this.master);

    this.osc1.start();
    this.osc2.start();
    this.oscSub.start();

    // Tire rolling / slip white noise
    const bufSize = this.ctx.sampleRate * 1.5;
    const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
    const noise = this.ctx.createBufferSource();
    noise.buffer = noiseBuf;
    noise.loop = true;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 950;
    band.Q.value = 1.8;
    this.noiseGain = this.ctx.createGain();
    this.noiseGain.gain.value = 0;
    noise.connect(band);
    band.connect(this.noiseGain);
    this.noiseGain.connect(this.master);
    noise.start();

    // Dual-tone Toyota Vios horn (400 Hz + 500 Hz)
    this.hornGain = this.ctx.createGain();
    this.hornGain.gain.value = 0;
    const h1 = this.ctx.createOscillator(); h1.type = 'sawtooth'; h1.frequency.value = 410;
    const h2 = this.ctx.createOscillator(); h2.type = 'sawtooth'; h2.frequency.value = 512;
    const hFilter = this.ctx.createBiquadFilter(); hFilter.type = 'lowpass'; hFilter.frequency.value = 1600;
    h1.connect(hFilter); h2.connect(hFilter);
    hFilter.connect(this.hornGain);
    this.hornGain.connect(this.master);
    h1.start(); h2.start();

    // [MỚI chân thật va chạm] tiếng cọ/quẹt thân xe dọc tường, lan can: dải ồn sột soạt, cao dần theo tốc độ trượt
    this.crashNoise = noiseBuf;
    const scr = this.ctx.createBufferSource();
    scr.buffer = noiseBuf;
    scr.loop = true;
    this.scrapeFilter = this.ctx.createBiquadFilter();
    this.scrapeFilter.type = 'bandpass';
    this.scrapeFilter.frequency.value = 900;
    this.scrapeFilter.Q.value = 1.4;
    this.scrapeGain = this.ctx.createGain();
    this.scrapeGain.gain.value = 0;
    scr.connect(this.scrapeFilter);
    this.scrapeFilter.connect(this.scrapeGain);
    this.scrapeGain.connect(this.master);
    scr.start();
  }

  update(state) {
    if (!this.started || !this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = Math.max(state.rpm || 0, 0);

    if (state.engineOn || state.cranking) {
      const f0 = Math.max(14, (rpm / 60) * 2); // 4-cylinder 4-stroke firing freq
      this.osc1.frequency.setTargetAtTime(f0, t, 0.025);
      this.osc2.frequency.setTargetAtTime(f0 * 2.0, t, 0.025);
      this.oscSub.frequency.setTargetAtTime(f0 * 0.5, t, 0.025);

      // [SỬA chân thật] đang cắt xăng ở giới hạn vòng tua thì xi-lanh không nổ: tiếng máy hụt theo nhịp cắt (nghe 'gằn')
      const firing = state.fuelCut ? 0 : 1;
      const load = Math.min(1, Math.max(0.1, state.throttle * 0.8 * firing + (state.clutchSlip || 0) * 0.4));
      const cutoff = 210 + (rpm / 6300) * 1450 + load * 480;
      this.filter.frequency.setTargetAtTime(cutoff, t, 0.04);

      const vol = state.cranking && !state.engineOn
        ? 0.24
        : Math.min(0.75, 0.18 + (rpm / 6300) * 0.35 + load * 0.22);
      this.engGain.gain.setTargetAtTime(vol, t, 0.04);
    } else {
      this.engGain.gain.setTargetAtTime(0.0, t, 0.06);
    }

    const slip = Math.min(1, state.tireSlip || 0);
    const roadRoll = Math.min(0.07, Math.abs(state.speedMS || 0) * 0.0022);
    this.noiseGain.gain.setTargetAtTime(roadRoll + (slip > 0.35 ? (slip - 0.35) * 0.35 : 0), t, 0.05);

    this.hornGain.gain.setTargetAtTime(state.horn ? 0.32 : 0.0, t, 0.015);

    // [MỚI chân thật va chạm] cú va mới (vật lý tăng crashSeq) -> tiếng 'uỵch'; đang quẹt -> tiếng cọ
    const seq = state.crashSeq || 0;
    if (this._crashSeq === undefined) this._crashSeq = seq;
    if (seq !== this._crashSeq) {
      this._crashSeq = seq;
      if (state.lastCrash) this.playImpact(state.lastCrash);
    }
    const sl = Math.min(1, state.scrapeLevel || 0), sv = state.scrapeSpeed || 0;
    if (this.scrapeGain) {
      this.scrapeGain.gain.setTargetAtTime(sl * 0.32 * Math.min(1, sv / 3), t, 0.03);
      this.scrapeFilter.frequency.setTargetAtTime(500 + Math.min(sv, 25) * 90, t, 0.05);
    }
  }

  // [MỚI chân thật va chạm] Tiếng va tổng hợp: tiếng 'uỵch' trầm của thân xe (sóng sin 75 → 38 Hz) + tiếng tôn/nhựa vỡ
  // (ồn dải 0,9–3 kHz) + tiếng tôn ngân ngắn; to và dài theo tốc độ va (đâm nhẹ 5 km/h nghe 'cộp' nhựa, 50 km/h nghe 'rầm').
  playImpact(ev) {
    if (!this.started || !this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const v = Math.max(0, ev.speed || 0); // m/s tốc độ lún vào lúc chạm
    const lvl = Math.min(1, Math.max(0.06, v / 11)); // ~40 km/h là to nhất
    const dur = 0.12 + 0.4 * lvl;
    const out = ctx.createGain();
    out.gain.value = 1;
    out.connect(this.master);
    // thân xe 'uỵch'
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(75 + 30 * (1 - lvl), t);
    o.frequency.exponentialRampToValueAtTime(38, t + dur);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.9 * lvl + 0.1, t + 0.006);
    og.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(og); og.connect(out);
    o.start(t); o.stop(t + dur + 0.02);
    // tôn/nhựa vỡ: ồn qua lọc dải, va mạnh thì thấp và dài hơn
    if (this.crashNoise) {
      const n = ctx.createBufferSource();
      n.buffer = this.crashNoise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2600 - 1500 * lvl;
      bp.Q.value = 0.7;
      const ng = ctx.createGain();
      const nd = 0.05 + 0.55 * lvl * lvl;
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.exponentialRampToValueAtTime(0.25 + 0.6 * lvl, t + 0.004);
      ng.gain.exponentialRampToValueAtTime(0.001, t + nd);
      n.connect(bp); bp.connect(ng); ng.connect(out);
      n.start(t, Math.random() * 0.8); n.stop(t + nd + 0.02);
    }
    // tôn ngân (cộng hưởng tấm thân xe), nhẹ
    for (const f of [410, 655]) {
      const r = ctx.createOscillator();
      r.type = 'triangle';
      r.frequency.value = f * (0.95 + Math.random() * 0.1);
      const rg = ctx.createGain();
      rg.gain.setValueAtTime(0.0001, t);
      rg.gain.exponentialRampToValueAtTime(0.05 + 0.08 * lvl, t + 0.005);
      rg.gain.exponentialRampToValueAtTime(0.0005, t + 0.18 + 0.25 * lvl);
      r.connect(rg); rg.connect(out);
      r.start(t); r.stop(t + 0.45 + 0.25 * lvl);
    }
  }

  playClick(high = true) {
    if (!this.started || !this.ctx) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = high ? 1150 : 840;
    g.gain.setValueAtTime(0.08, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.035);
    osc.connect(g);
    g.connect(this.master);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.04);
  }

  playShiftClunk() {
    if (!this.started || !this.ctx) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(55, this.ctx.currentTime + 0.06);
    g.gain.setValueAtTime(0.16, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.07);
    osc.connect(g);
    g.connect(this.master);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.075);
  }

  // [MỚI] Tiếng nghiến bánh răng khi sang số không vào được (rột rột ~0,25 s)
  playGrind() {
    if (!this.started || !this.ctx) return;
    const t = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.26);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const tooth = Math.sin((i / this.ctx.sampleRate) * Math.PI * 2 * 38) > 0 ? 1 : 0.35; // rột rột 38 lần/giây
      d[i] = (Math.random() * 2 - 1) * tooth;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1900;
    bp.Q.value = 1.3;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.master);
    src.start();
    src.stop(t + 0.27);
  }
}
