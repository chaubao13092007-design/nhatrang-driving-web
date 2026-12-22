// [SỬA chân thật] Âm thanh xe Toyota Vios 1.5E MT (máy 2NR-FE), toàn bộ là tổng hợp thủ tục bằng Web Audio, không dùng
// bản ghi âm. Các tầng âm thanh (mỗi tầng lấy số liệu thật từ vật lý):
//  - tiếng máy: AudioWorklet (engine-worklet.js) dựng chuỗi xung nổ theo vòng tua và tải; 3 đường ống xả / cổ hút / thân máy
//  - gió (∝ v², cao dần theo tốc độ), lốp lăn trên mặt đường, mặt đường gồ ghề và gờ/ổ gà (theo độ dập của bánh xe)
//  - lốp rít theo độ trượt thật từng bánh (bắt đầu gần đỉnh bám), ABS kêu 'rắc rắc' theo đúng nhịp xả áp của van ABS
//  - hộp số rít nhẹ theo tốc độ trục (rõ ở số 1, số lùi), tiếng vào số 'cạch', nghiến số, đề máy, chết máy rung tắt
//  - xi-nhan tích tắc (rơ-le), còi, va chạm, cọ tường
//  - trong khoang lái: tiếng ngoài bị vách và kính lọc trầm + nhỏ đi; camera ngoài: nghe ống xả rõ hơn
// Hiệu năng: mọi nút âm thanh tạo một lần lúc khởi động; mỗi khung hình chỉ đổi tham số (setTargetAtTime).
// Chỉ bắt đầu sau thao tác đầu tiên của người chơi (chính sách tự phát âm thanh của trình duyệt): main.js gọi init().
import { assetUrl } from './core/asset_versions.js';
import { Flat6Engine } from './audio_flat6.js';
import { V8Engine } from './audio_v8.js';

const WORKLET_ENGINES = { flat6: Flat6Engine, v8: V8Engine }; // tiếng máy tổng hợp cho xe không phải Vios
const WORKLET_URL = new URL(assetUrl('./src/engine-worklet.js'), document.baseURI);

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// răng bánh răng chủ động trên trục sơ cấp từng số (ước tính, không có số liệu Toyota công bố) và số lùi răng thẳng
const GEAR_TEETH = [13, 19, 25, 31, 35];
const REV_TEETH = 12;
const GEAR_WHINE = [0.55, 0.28, 0.12, 0.06, 0.05]; // số thấp rít rõ hơn (bánh răng nhỏ, tải lớn)
const FD_TEETH_RING = 73; // vi sai 4,294 ≈ 73/17 (ước tính)

export class VehicleAudio {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.cabin = false;
    this.engine = null;
    this.fb = null;
    this.windowOpen = 0;   // kính bên lái: 0 đóng … 1 hạ hết (src/features/windows.js)
    this.windowOpen2 = 0;  // kính bên phụ
    this.volume = 1;
    this._ready = [];
    this.engineKind = 'vios'; // 'vios' | khoá của WORKLET_ENGINES
    this.synths = {}; // các máy tổng hợp đã dựng
    this.synth = null; // máy đang dùng (null = Vios)
  }

  // đổi xe: chọn tiếng máy và quên trạng thái sự kiện của xe cũ (không phát tiếng va / chết máy giả)
  setEngine(kind) {
    this.engineKind = kind;
    this._crashSeq = this._stallSeq = this._wasOn = this._absSeq = this._shiftSeq = undefined;
    this._rundown = null;
    this._wasCrank = false;
    if (this.started) this._applyEngine();
  }

  _applyEngine() {
    const kind = this.engineKind, Synth = WORKLET_ENGINES[kind];
    if (Synth) this.synths[kind] ||= new Synth(this.ctx, this._send);
    this.synth = Synth ? this.synths[kind] : null;
    const t = this.ctx.currentTime;
    if (this.engEx) for (const [g, v] of [[this.engEx, 1], [this.engIn, 1], [this.engM, 4]]) g.gain.setTargetAtTime(Synth ? 0 : v, t, 0.02);
    for (const s of Object.values(this.synths)) {
      s.out.gain.setTargetAtTime(s === this.synth ? 1 : 0, t, 0.02);
      if (s !== this.synth && s.p) this._set(s.p.run, 0, 0.02); // qua _set để nhớ giá trị cuối, không thì quay lại xe này sẽ câm
    }
    this._lastApplied = this.engineKind;
  }

  // fn(audio) chạy ngay khi đồ thị âm thanh đã dựng (trình duyệt chỉ cho phát tiếng sau thao tác đầu tiên)
  whenBuilt(fn) { if (this.started) fn(this); else this._ready.push(fn); }
  setVolume(v) { this.volume = v; if (this.started) this.master.gain.setTargetAtTime(0.5 * v, this.ctx.currentTime, 0.03); }

  // Gọi trong sự kiện bấm phím/chuột/tay cầm (trình duyệt chỉ cho phát tiếng sau tương tác)
  init() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    let ctx;
    try { ctx = new AudioCtx({ latencyHint: 'interactive' }); } catch (e) { ctx = new AudioCtx(); }
    this._build(ctx);
  }

  // Cho kiểm thử: dựng trên một context có sẵn (OfflineAudioContext) và chờ tiếng máy nạp xong
  async initWith(ctx) {
    this._build(ctx);
    await this._engineReady;
  }

  _build(ctx) {
    this.ctx = ctx;
    this.started = true;
    const sr = ctx.sampleRate;

    // --- đầu ra: bus ngoài xe, bus trong xe (qua vách/kính), bus tiếng trong khoang -> giới hạn đỉnh -> loa ---
    this.master = ctx.createGain();
    this.master.gain.value = 0.5 * this.volume;
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -3;
    this.limiter.knee.value = 2;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.15;
    this.master.connect(this.limiter);
    this.limiter.connect(ctx.destination);

    this.extBus = ctx.createGain();
    this.extView = ctx.createGain(); this.extView.gain.value = 1;
    this.extBus.connect(this.extView); this.extView.connect(this.master);
    // khoang lái: vách ngăn máy, sàn, kính chặn mạnh tần cao, để lọt tiếng trầm (ù) -> lọc thông thấp + nâng nhẹ tần thấp
    this.cabBus = ctx.createGain();
    const cabLP = ctx.createBiquadFilter(); cabLP.type = 'lowpass'; cabLP.frequency.value = 1100; cabLP.Q.value = 0.5;
    const cabLP2 = ctx.createBiquadFilter(); cabLP2.type = 'lowpass'; cabLP2.frequency.value = 3200; cabLP2.Q.value = 0.6;
    const cabShelf = ctx.createBiquadFilter(); cabShelf.type = 'lowshelf'; cabShelf.frequency.value = 110; cabShelf.gain.value = 4;
    this.cabView = ctx.createGain(); this.cabView.gain.value = 0;
    this.cabBus.connect(cabLP); cabLP.connect(cabLP2); cabLP2.connect(cabShelf); cabShelf.connect(this.cabView); this.cabView.connect(this.master);
    // tiếng phát ra NGAY trong khoang (rơ-le xi-nhan, cần số): không qua lọc, ngoài xe nghe nhỏ
    this.dryBus = ctx.createGain(); this.dryBus.gain.value = 0.25;
    this.dryBus.connect(this.master);

    // tiếng của thế giới quanh xe (tiếng dội từ nhà cửa, xe khác, chim chóc): ngoài xe nghe thẳng, trong xe qua vách kính
    this.worldBus = ctx.createGain();
    const wCab = ctx.createGain(); wCab.gain.value = 0.55;
    this.worldBus.connect(this.extView); this.worldBus.connect(wCab); wCab.connect(this.cabBus);
    // cửa kính bên lái: hạ kính thì tiếng ngoài lọt thẳng vào tai trái, càng hạ càng trong
    this.winIn = ctx.createGain();
    this.winLP = ctx.createBiquadFilter(); this.winLP.type = 'lowpass'; this.winLP.frequency.value = 1800; this.winLP.Q.value = 0.4;
    this.winG = ctx.createGain(); this.winG.gain.value = 0;
    const wPan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if (wPan.pan) wPan.pan.value = -0.38;
    this.extBus.connect(this.winIn); this.worldBus.connect(this.winIn);
    this.winIn.connect(this.winLP); this.winLP.connect(this.winG); this.winG.connect(wPan); wPan.connect(this.cabView);
    this.cabLP = cabLP; this.cabLP2 = cabLP2; this.cabShelf = cabShelf;

    // một bộ đệm ồn trắng dùng chung (mỗi nguồn đọc ở vị trí ngẫu nhiên khác nhau nên không trùng nhau)
    const nLen = Math.floor(sr * 2.0);
    this.noiseBuf = ctx.createBuffer(1, nLen, sr);
    const nd = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < nLen; i++) nd[i] = Math.random() * 2 - 1;
    this.crashNoise = this.noiseBuf;
    const noise = () => {
      const s = ctx.createBufferSource();
      s.buffer = this.noiseBuf; s.loop = true;
      s.start(0, Math.random() * 1.9);
      return s;
    };
    const filt = (type, f, Q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = Q; return b; };
    const gain = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g; };
    // nối một nguồn vào cả hai bus với mức riêng cho ngoài xe / trong xe
    const send = (node, ext, cab) => {
      const ge = gain(ext), gc = gain(cab);
      node.connect(ge); ge.connect(this.extBus);
      node.connect(gc); gc.connect(this.cabBus);
    };
    this._send = send;

    // --- tiếng máy (AudioWorklet) ---
    this._engineReady = this._loadEngine(send, filt, gain);

    // --- gió: ồn lọc dải, to ∝ v², tần số tăng theo tốc độ; thêm tiếng ù thấp (gió đập thân xe) ---
    this.windBP = filt('bandpass', 400, 0.55);
    this.windG = gain();
    noise().connect(this.windBP); this.windBP.connect(this.windG);
    send(this.windG, 0.8, 0.45);
    this.buffLP = filt('lowpass', 150, 0.7);
    this.buffG = gain();
    noise().connect(this.buffLP); this.buffLP.connect(this.buffG);
    send(this.buffG, 0.5, 0.6);
    this._gust = 1;
    // gió lùa qua cửa kính đang hạ: ồn dải giữa, đập phành phạch ~17 lần/giây khi chỉ mở một bên (cộng hưởng khoang xe)
    this.lufBP = filt('bandpass', 420, 0.6);
    this.lufG = gain(); this.lufAM = gain(1);
    this.lufOsc = ctx.createOscillator(); this.lufOsc.frequency.value = 17; this.lufDepth = gain(0);
    this.lufOsc.connect(this.lufDepth); this.lufDepth.connect(this.lufAM.gain); this.lufOsc.start();
    noise().connect(this.lufBP); this.lufBP.connect(this.lufG); this.lufG.connect(this.lufAM); this.lufAM.connect(wPan);

    // --- lốp lăn trên đường: ù trầm (truyền qua thân) + tiếng hoa lốp ---
    this.roadLP = filt('lowpass', 200, 0.7);
    this.roadG = gain();
    noise().connect(this.roadLP); this.roadLP.connect(this.roadG);
    send(this.roadG, 0.9, 0.9);
    this.treadBP = filt('bandpass', 800, 1.2);
    this.treadG = gain();
    noise().connect(this.treadBP); this.treadBP.connect(this.treadG);
    send(this.treadG, 1.0, 0.55);
    // mặt đường gồ ghề (theo độ dập bánh xe của vật lý) + tiếng 'cộc' khi qua gờ/ổ gà/vỉa
    this.roughLP = filt('lowpass', 95, 0.8);
    this.roughG = gain();
    noise().connect(this.roughLP); this.roughLP.connect(this.roughG);
    send(this.roughG, 0.8, 1.0);
    this.thumpOsc = ctx.createOscillator(); this.thumpOsc.type = 'sine'; this.thumpOsc.frequency.value = 55;
    this.thumpG = gain();
    this.thumpOsc.connect(this.thumpG); this.thumpOsc.start();
    this.thumpNLP = filt('lowpass', 320, 0.7);
    this.thumpNG = gain();
    noise().connect(this.thumpNLP); this.thumpNLP.connect(this.thumpNG);
    send(this.thumpG, 0.7, 1.0);
    send(this.thumpNG, 0.8, 0.9);
    this._thumpT = 0;
    this._rough = 0;
    // cát: sột soạt đục, nuốt tiếng hoa lốp; gạch vỉa hè: lộc cộc theo khe gạch 40 cm; vũng nước: ào từng bánh
    this.sandBP = filt('bandpass', 1500, 0.5); this.sandG = gain();
    noise().connect(this.sandBP); this.sandBP.connect(this.sandG); send(this.sandG, 0.8, 0.6);
    this.paveOsc = ctx.createOscillator(); this.paveOsc.type = 'sawtooth'; this.paveOsc.frequency.value = 10;
    this.paveLP = filt('lowpass', 260, 0.8); this.paveG = gain();
    this.paveOsc.connect(this.paveLP); this.paveLP.connect(this.paveG); this.paveOsc.start(); send(this.paveG, 0.7, 0.9);
    this.puddleBP = filt('bandpass', 950, 0.5); this.puddleG = gain();
    noise().connect(this.puddleBP); this.puddleBP.connect(this.puddleG); send(this.puddleG, 1.0, 0.8);
    this._sand = 0; this._pave = 0; this._pud = 0;
    // lề đá dăm / đất: tiếng nghiến lạo xạo + đá văng lộp cộp vào gầm; đất rừng: lá khô giòn. Vòng lặp dựng sẵn, chỉ đổi mức + tốc độ phát.
    const loop = (buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * buf.duration); return s; };
    this.gravBP = filt('bandpass', 2300, 0.7); this.gravG = gain();
    this.gravSrc = loop(this._makeGrains(sr, 260, 0.0022, 0, 11)); this.gravSrc.connect(this.gravBP); this.gravBP.connect(this.gravG); send(this.gravG, 1.0, 0.7);
    this.gravLowG = gain(); const gravLow = filt('lowpass', 420, 0.8);
    noise().connect(gravLow); gravLow.connect(this.gravLowG); send(this.gravLowG, 0.8, 0.9);
    this.stoneG = gain();
    this.stoneSrc = loop(this._makeGrains(sr, 9, 0.006, 1, 23)); this.stoneSrc.connect(this.stoneG); send(this.stoneG, 0.45, 1.0);
    this.leafG = gain(); const leafHP = filt('highpass', 2600, 0.6);
    this.leafSrc = loop(this._makeGrains(sr, 90, 0.0016, 0, 37)); this.leafSrc.connect(leafHP); leafHP.connect(this.leafG); send(this.leafG, 1.0, 0.45);
    this._grav = 0; this._leaf = 0;
    this.bufJoint = [this._makeJoint(sr, 96), this._makeJoint(sr, 78)]; // trục trước, trục sau

    // --- lốp rít: hai giọng (trục trước, trục sau), âm sắc gần như một nốt (600–1200 Hz) có rung ---
    this.sq = [0, 1].map((k) => {
      const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = 800;
      const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = 1600;
      const bp = filt('bandpass', 800, 18);
      const g1 = gain(0.65), g2 = gain(0.18), gn = gain(2.6), sum = gain(1), lvl = gain(0), am = gain(1);
      o1.connect(g1); g1.connect(sum); o2.connect(g2); g2.connect(sum);
      noise().connect(bp); bp.connect(gn); gn.connect(sum);
      sum.connect(lvl); lvl.connect(am);
      // rung (dính - trượt của cao su): điều biên ~13–17 Hz, điều tần chậm ~6–8 Hz
      const lfoA = ctx.createOscillator(); lfoA.frequency.value = 13 + 4 * k;
      const lfoAG = gain(0.35); lfoA.connect(lfoAG); lfoAG.connect(am.gain);
      const lfoF = ctx.createOscillator(); lfoF.frequency.value = 6.3 + 1.7 * k;
      const lfoFG = gain(35); lfoF.connect(lfoFG); lfoFG.connect(o1.detune); lfoFG.connect(o2.detune); lfoFG.connect(bp.detune);
      for (const o of [o1, o2, lfoA, lfoF]) o.start();
      send(am, 1.0, 0.5);
      return { o1, o2, bp, lvl, lfoAG };
    });

    // --- ABS: mỗi lần van xả áp kêu 'rắc' (thủy lực + van điện), bơm hồi dầu kêu rè rè suốt lúc ABS làm việc ---
    this.absBP = filt('bandpass', 230, 1.5);
    this.absG = gain();
    noise().connect(this.absBP); this.absBP.connect(this.absG);
    this.absHP = filt('highpass', 1800, 0.7);
    this.absClickG = gain();
    noise().connect(this.absHP); this.absHP.connect(this.absClickG);
    this.absMotor = ctx.createOscillator(); this.absMotor.type = 'sawtooth'; this.absMotor.frequency.value = 58;
    const absMLP = filt('lowpass', 380, 0.8);
    this.absMotorG = gain();
    this.absMotor.connect(absMLP); absMLP.connect(this.absMotorG); this.absMotor.start();
    send(this.absG, 0.35, 0.9);
    send(this.absClickG, 0.25, 0.7);
    send(this.absMotorG, 0.25, 0.9);
    this._absSeq = undefined;

    // --- hộp số rít (ăn khớp bánh răng số đang cài) + vi sai ---
    this.gearOsc = ctx.createOscillator(); this.gearOsc.type = 'sine'; this.gearOsc.frequency.value = 400;
    this.gearG = gain();
    this.gearOsc.connect(this.gearG); this.gearOsc.start();
    this.fdOsc = ctx.createOscillator(); this.fdOsc.type = 'triangle'; this.fdOsc.frequency.value = 600;
    this.fdG = gain();
    this.fdOsc.connect(this.fdG); this.fdOsc.start();
    send(this.gearG, 0.2, 0.55);
    send(this.fdG, 0.2, 0.45);

    // --- còi đĩa đôi Toyota (~410 Hz + 512 Hz), làm ấm tự nhiên ---
    this.hornGain = gain();
    const h1 = ctx.createOscillator(); h1.type = 'sawtooth'; h1.frequency.value = 410;
    const h2 = ctx.createOscillator(); h2.type = 'sawtooth'; h2.frequency.value = 512;
    const hFilter = filt('lowpass', 1450, 0.7);
    const hPk = ctx.createBiquadFilter(); hPk.type = 'peaking'; hPk.frequency.value = 2400; hPk.Q.value = 2; hPk.gain.value = 3.5;
    h1.connect(hFilter); h2.connect(hFilter); hFilter.connect(hPk); hPk.connect(this.hornGain);
    h1.start(); h2.start();
    send(this.hornGain, 0.9, 0.6);

    // --- va chạm (playImpact) và cọ tường: bus hiệu ứng ---
    this.fxIn = gain(1);
    send(this.fxIn, 1.0, 0.85);
    // [MỚI chân thật va chạm] tiếng cọ/quẹt thân xe dọc tường, lan can: dải ồn sột soạt, cao dần theo tốc độ trượt
    this.scrapeFilter = filt('bandpass', 900, 1.4);
    this.scrapeGain = gain();
    noise().connect(this.scrapeFilter); this.scrapeFilter.connect(this.scrapeGain); this.scrapeGain.connect(this.fxIn);

    // --- [MỚI AAA] Sóng biển Nha Trang định hướng Stereo (bờ Đông), lốp rít nước ướt & mưa ---
    this.surfLP = filt('lowpass', 380, 0.7);
    this.surfG = gain();
    this.surfPan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    this.surfLfo = ctx.createOscillator(); this.surfLfo.frequency.value = 0.13;
    const surfLfoG = gain(0.14); this.surfLfo.connect(surfLfoG); surfLfoG.connect(this.surfG.gain);
    this.surfLfo.start();
    noise().connect(this.surfLP); this.surfLP.connect(this.surfG);
    if (this.surfPan) { this.surfG.connect(this.surfPan); send(this.surfPan, 0.44, 0.12); }
    else { send(this.surfG, 0.42, 0.10); }

    this.wetBP = filt('bandpass', 2600, 0.85);
    this.wetG = gain();
    noise().connect(this.wetBP); this.wetBP.connect(this.wetG);
    send(this.wetG, 0.55, 0.22);

    this.rainExtBP = filt('bandpass', 1900, 0.55);
    this.rainExtG = gain();
    noise().connect(this.rainExtBP); this.rainExtBP.connect(this.rainExtG);
    this.rainExtG.connect(this.extBus);

    this.rainCabBP = filt('bandpass', 920, 0.85);
    this.rainCabG = gain();
    noise().connect(this.rainCabBP); this.rainCabBP.connect(this.rainCabG);
    this.rainCabG.connect(this.cabBus);
    this._stepT = 0;

    // --- tiếng ngắn dựng sẵn thành bộ đệm (không tạo lại mỗi lần phát) ---
    this.bufTick = this._makeClick(sr, 3100, 0.0012, 0.003, 0);
    this.bufTock = this._makeClick(sr, 1650, 0.002, 0.005, 0.5);
    this.bufClunk = this._makeClunk(sr);
    this.bufGrind = this._makeGrind(sr);

    // trạng thái theo dõi sự kiện
    this._crashSeq = undefined;
    this._stallSeq = undefined;
    this._wasOn = undefined;
    this._wasCrank = false;
    this._rundown = null;
    this._lastT = ctx.currentTime;
    if (WORKLET_ENGINES[this.engineKind]) {
      this._applyEngine();
      this._engineReady = Promise.all([this._engineReady, this.synth.ready]);
    }
    for (const fn of this._ready) fn(this);
    this._ready.length = 0;
  }

  async _loadEngine(send, filt, gain) {
    const ctx = this.ctx;
    // đường ống xả: bầu tiêu âm lọc thấp + tiếng 'ù' cộng hưởng ống đuôi; ngoài xe nghe rõ ống xả, trong xe nghe ù trầm
    const exLP = filt('lowpass', 1500, 0.6);
    const exPk = ctx.createBiquadFilter(); exPk.type = 'peaking'; exPk.frequency.value = 105; exPk.Q.value = 1.3; exPk.gain.value = 3;
    const exG = gain(1);
    exLP.connect(exPk); exPk.connect(exG);
    const inLP = filt('lowpass', 2000, 0.7);
    const inG = gain(1);
    inLP.connect(inG);
    const mG = gain(4);
    this.engEx = exG; this.engIn = inG; this.engM = mG;
    send(exG, 1.0, 0.5);
    send(inG, 0.35, 0.55);
    send(mG, 0.45, 0.3);
    try {
      if (!ctx.audioWorklet) throw new Error('no AudioWorklet');
      await ctx.audioWorklet.addModule(WORKLET_URL.href);
      const node = new AudioWorkletNode(ctx, 'vios-engine', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [3] });
      const sp = ctx.createChannelSplitter(3);
      node.connect(sp);
      sp.connect(exLP, 0); sp.connect(inLP, 1); sp.connect(mG, 2);
      this.engine = node;
      this.eP = {
        rpm: node.parameters.get('rpm'), load: node.parameters.get('load'), throttle: node.parameters.get('throttle'),
        run: node.parameters.get('run'), crank: node.parameters.get('crank'),
      };
    } catch (e) {
      // dự phòng (trình duyệt cũ / không phải localhost hay https): 3 sóng đơn như bản trước
      console.warn('Engine worklet unavailable, fallback synth:', e && e.message);
      const f = filt('lowpass', 320, 2.2);
      const g = gain(0);
      const mk = (type, v) => { const o = ctx.createOscillator(); o.type = type; const gg = gain(v); o.connect(gg); gg.connect(f); o.start(); return o; };
      this.fb = { o1: mk('sawtooth', 0.42), o2: mk('triangle', 0.35), o3: mk('sine', 0.28), f, g };
      f.connect(g); g.connect(exLP);
    }
  }

  // đặt giá trị tham số mượt; bỏ qua nếu gần như không đổi (đỡ dồn sự kiện tự động hoá)
  _set(param, v, tau) {
    const last = param._last;
    if (last !== undefined && Math.abs(v - last) <= 1e-4 * (Math.abs(last) + 1e-3)) return;
    param._last = v;
    param.setTargetAtTime(v, this.ctx.currentTime, tau);
  }

  // đường bao 'đánh' ngắn cho một tham số gain (tiếng rắc ABS, tiếng cộc gờ): không tạo nút mới
  _hit(param, peak, t, tau) {
    param.cancelScheduledValues(t);
    param.setValueAtTime(param.value, t);
    param.linearRampToValueAtTime(peak, t + 0.003);
    param.setTargetAtTime(0, t + 0.004, tau);
    param._last = undefined;
  }

  update(state, cabin = false, env = null) {
    if (!this.started || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const dt = clamp(t - this._lastT, 0, 0.1);
    this._lastT = t;
    const C = state.C || {};
    const R = C.wheelRadius || 0.3;
    const v = Math.abs(state.speedMS || 0);

    // --- trong xe / ngoài xe: chuyển mượt ~0,15 s ---
    if (cabin !== this.cabin || this._viewInit === undefined) {
      this.cabin = cabin; this._viewInit = true;
      this.extView.gain.setTargetAtTime(cabin ? 0 : 1, t, 0.05);
      this.cabView.gain.setTargetAtTime(cabin ? 1 : 0, t, 0.05);
      this.dryBus.gain.setTargetAtTime(cabin ? 1 : 0.25, t, 0.05);
    }

    // --- tiếng máy ---
    const on = !!state.engineOn;
    const crank = !!state.cranking && !on;
    let rpm = Math.max(state.rpm || 0, 0);
    if (this._wasOn === undefined) this._wasOn = on;
    if (this._wasOn && !on && !crank) {
      // tắt khoá / chết máy: máy không đứng phắt mà quay chậm dần ~0,5 s rồi giật lùi nhẹ trên chân máy
      this._rundown = { t0: t, rpm0: Math.max(this._lastRpm || 0, 600) };
      this._hit(this.thumpG.gain, 0.5, t + 0.42, 0.09);
      this.thumpOsc.frequency.setValueAtTime(24, t + 0.4);
      this.thumpOsc.frequency.setTargetAtTime(55, t + 0.7, 0.2);
    }
    if (!this._wasCrank && crank) this._playBuf(this.bufClunk, 0.55, 0.05, this.fxIn, 0.7); // tiếng 'cạch' cuộn hút đề
    this._wasCrank = crank;
    this._wasOn = on;
    if (on || crank) this._rundown = null;
    if (this._rundown) {
      const k = (t - this._rundown.t0) / 0.5;
      if (k >= 1) this._rundown = null;
      else rpm = Math.max(rpm, this._rundown.rpm0 * Math.pow(1 - k, 1.6));
    }
    this._lastRpm = rpm;
    const load = on && !state.fuelCut ? clamp(state.engLoad !== undefined ? state.engLoad : state.throttle || 0, 0, 1) : 0;
    const thr = on ? clamp(state.throttle || 0, 0, 1) : 0;
    if (this.synth) {
      const p = this.synth.p;
      if (p) {
        this._set(p.rpm, rpm, 0.012);
        this._set(p.load, load, 0.004);
        this._set(p.throttle, thr, 0.03);
        this._set(p.run, on || this._rundown ? 1 : crank ? 0.4 : 0, 0.01);
      }
      if (this.eP) { this._set(this.eP.run, 0, 0.01); this._set(this.eP.crank, 0, 0.02); }
    } else if (this.engine) {
      this._set(this.eP.rpm, rpm, 0.012);
      this._set(this.eP.load, load, 0.004);
      this._set(this.eP.throttle, thr, 0.03);
      this._set(this.eP.run, on ? 1 : 0, 0.01);
      this._set(this.eP.crank, crank ? 1 : 0, 0.02);
    } else if (this.fb) {
      const fb = this.fb;
      if (on || crank) {
        const f0 = Math.max(14, (rpm / 60) * 2);
        this._set(fb.o1.frequency, f0, 0.025); this._set(fb.o2.frequency, f0 * 2, 0.025); this._set(fb.o3.frequency, f0 * 0.5, 0.025);
        const ld = Math.max(0.1, load);
        this._set(fb.f.frequency, 210 + (rpm / 6300) * 1450 + ld * 480, 0.04);
        this._set(fb.g.gain, crank ? 0.24 : Math.min(0.75, 0.18 + (rpm / 6300) * 0.35 + ld * 0.22), 0.04);
      } else this._set(fb.g.gain, 0, 0.06);
    }

    // --- gió ---
    this._gust = clamp(this._gust + (Math.random() - 0.5) * 1.2 * dt - (this._gust - 1) * 0.8 * dt, 0.8, 1.2);
    const vw = v / 33.3;
    this._set(this.windG.gain, Math.min(4, 1.45 * vw * vw * this._gust), 0.08);
    this._set(this.windBP.frequency, 300 + 22 * v, 0.1);
    this._set(this.buffG.gain, Math.min(3, 1.1 * vw * vw * (2 - this._gust)), 0.1);

    // --- cửa kính ---
    const w0 = clamp(this.windowOpen, 0, 1), w1 = clamp(this.windowOpen2, 0, 1), wo = Math.max(w0, w1 * 0.7);
    this._set(this.winG.gain, 0.62 * Math.pow(wo, 0.6), 0.05);
    this._set(this.winLP.frequency, 1800 * Math.pow(14000 / 1800, wo), 0.05);
    this._set(this.cabLP.frequency, 1100 * Math.pow(2.6, wo), 0.05);
    this._set(this.cabShelf.gain, 4 - 3 * wo, 0.1);
    const vwin = Math.min(v, 45);
    this._set(this.lufG.gain, cabin ? 1.0 * wo * (vwin / 27.8) ** 2 * this._gust : 0, 0.08);
    this._set(this.lufDepth.gain, 0.75 * clamp(w0 - w1, 0, 1) * Math.exp(-(((vwin - 19) / 7) ** 2)), 0.1);
    this._set(this.lufOsc.frequency, 14 + vwin * 0.18, 0.2);

    // --- lốp lăn + mặt đường ---
    const wheels = state.wheels || [];
    let grounded = 0, cg = 0;
    for (const w of wheels) {
      if (w.grounded) grounded++;
      const c = w.cgAud || 0;
      cg += c;
      if (c > 0.35 && t - this._thumpT > 0.07) {
        this._thumpT = t;
        const a = clamp((c - 0.35) / 1.2, 0.05, 1);
        this.thumpOsc.frequency.setValueAtTime(w.front ? 58 : 50, t);
        this._hit(this.thumpG.gain, 0.45 * a, t, 0.05);
        this._hit(this.thumpNG.gain, 0.3 * a, t, 0.03);
      }
      w.cgAud = 0; // đã đọc: xoá đỉnh để lần sau chỉ thấy cú dập mới
    }
    const gnd = grounded / Math.max(1, wheels.length || 4);
    const vr = v / 27.8;
    this._set(this.roadG.gain, Math.min(4, 1.75 * Math.pow(vr, 1.5)) * gnd, 0.08);
    this._set(this.roadLP.frequency, 130 + 5 * v, 0.1);
    let pave = 0, pud = 0;
    for (const w of wheels) if (w.grounded) { if (w.hitPoint && w.hitPoint.y > 0.1 && w.hitPoint.y < 0.3 && state.inCity) pave += 0.25; pud += w.waterDrag || 0; }
    const ks = Math.min(1, dt * 10);
    this._sand += ((state.surfaceName === 'sand' ? gnd : 0) - this._sand) * ks;
    let grav = 0, leaf = 0; // phần bánh đang nằm trên đá dăm / trên lá
    for (const w of wheels) if (w.grounded) { if (w.loose === 1) grav += 0.25; else if (w.loose === 2) { grav += 0.12; leaf += 0.25; } }
    this._grav += (grav - this._grav) * ks;
    this._leaf += (leaf - this._leaf) * ks;
    const roll = Math.min(1, v / 7), sg = Math.sqrt(this._grav);
    this._set(this.gravG.gain, 1.5 * sg * roll, 0.04);
    this._set(this.gravLowG.gain, 0.9 * sg * Math.min(1, v / 12), 0.05);
    this._set(this.gravSrc.playbackRate, 0.55 + Math.min(v, 25) / 14, 0.1);
    this._set(this.stoneG.gain, 0.8 * sg * clamp((v - 2) / 14, 0, 1), 0.06);
    this._set(this.stoneSrc.playbackRate, 0.6 + Math.min(v, 30) / 12, 0.15); // càng nhanh đá văng càng dày
    this._set(this.leafG.gain, 1.4 * Math.sqrt(this._leaf) * roll, 0.05);
    this._set(this.leafSrc.playbackRate, 0.6 + Math.min(v, 20) / 16, 0.1);
    this._pave += ((this._sand > 0.3 ? 0 : pave) - this._pave) * ks;
    this._pud += (clamp(pud / 900, 0, 1) - this._pud) * Math.min(1, dt * 14);
    this._set(this.sandG.gain, 1.1 * this._sand * Math.min(1, v / 9), 0.05);
    this._set(this.sandBP.frequency, 900 + 60 * Math.min(v, 25), 0.1);
    this._set(this.paveG.gain, 0.30 * this._pave * Math.min(1, v / 5), 0.04);
    if (this._pave > 0.01) this._set(this.paveOsc.frequency, Math.max(1.5, v / 0.4), 0.05);
    this._set(this.puddleG.gain, 0.75 * this._pud, 0.03);
    this._set(this.puddleBP.frequency, 700 + 500 * this._pud, 0.05);
    this._set(this.treadG.gain, Math.min(1.5, 0.5 * vr * vr) * gnd * (1 - 0.85 * this._sand) * (1 - 0.6 * this._grav), 0.08);
    this._set(this.treadBP.frequency, 650 + 9 * v, 0.1);
    this._rough += (clamp(cg / 1.5, 0, 1) - this._rough) * Math.min(1, dt * 12);
    this._set(this.roughG.gain, 2.0 * this._rough * Math.min(1, v / 3), 0.04);

    // --- lốp rít: theo độ trượt tổng (dọc + ngang) chuẩn hoá theo đỉnh bám của từng bánh ---
    for (let k = 0; k < 2; k++) {
      let best = 0, bf = 0;
      for (const w of wheels) {
        if (!!w.front !== (k === 0) || !w.grounded) continue;
        const s = w.slip || 0;
        const sv = Math.hypot((w.omega || 0) * R - (w.vx || 0), w.vy || 0); // tốc độ cao su trượt trên đường (m/s)
        const ld = clamp((w.fz || 0) / Math.max(1, w.staticLoad || 3000), 0.3, 1.6);
        // bắt đầu rít khi tới ~85% đỉnh bám, to nhất quanh 1,3–2 lần, bánh bó cứng trượt dài thì rít đục và nhỏ hơn
        let lv = clamp((s - 0.85) / 0.55, 0, 1) * clamp(sv / 2.0, 0, 1) * Math.sqrt(ld);
        if (s > 4) lv *= clamp(1 - (s - 4) / 12, 0.55, 1);
        if (lv > best) {
          best = lv;
          bf = 640 + 300 * clamp((s - 0.85) / 2, 0, 1) + 7 * Math.min(sv, 30) - (s > 4 ? 120 : 0);
        }
      }
      const q = this.sq[k];
      const lvl = 0.3 * best * clamp(v / 2, 0, 1);
      this._set(q.lvl.gain, lvl, 0.012);
      if (best > 0.001) {
        const f = bf * (k === 1 ? 1.07 : 1) * (0.98 + Math.random() * 0.04);
        this._set(q.o1.frequency, f, 0.03);
        this._set(q.o2.frequency, f * 2.01, 0.03);
        this._set(q.bp.frequency, f, 0.03);
      }
    }

    // --- ABS ---
    const aseq = state.absDumpSeq || 0;
    if (this._absSeq === undefined) this._absSeq = aseq;
    if (aseq !== this._absSeq) {
      const n = Math.min(3, Math.abs(aseq - this._absSeq));
      this._absSeq = aseq;
      this._hit(this.absG.gain, 1.6 + 0.45 * n, t, 0.014);
      this._hit(this.absClickG.gain, 0.45, t, 0.004);
    }
    this._set(this.absMotorG.gain, state.absActive ? 0.35 : 0, 0.03);

    // --- hộp số rít theo tốc độ trục ---
    let ratio = 0;
    if (typeof state.getRatio === 'function') ratio = Math.abs(state.getRatio());
    else if (state.gear > 0 && C.gears) ratio = C.gears[state.gear - 1] || 0;
    else if (state.gear === -1) ratio = C.reverseRatio || 3.2;
    const fd = C.finalDrive || 4.294;
    let fOm = 0, nF = 0;
    for (const w of wheels) if (w.front !== (C.drive === 'rear')) { fOm += Math.abs(w.omega || 0); nF++; }
    fOm = nF ? fOm / nF : v / R;
    const wheelRps = fOm / (2 * Math.PI);
    const inRps = wheelRps * fd * ratio;
    const gi = state.gear > 0 ? Math.min(4, state.gear - 1) : -1;
    const teeth = state.gear === -1 ? REV_TEETH : gi >= 0 ? GEAR_TEETH[gi] : 0;
    const wl = state.gear === -1 ? 1.0 : gi >= 0 ? GEAR_WHINE[gi] : 0;
    const torq = 0.35 + 0.65 * clamp(Math.abs(state.lastDriveForce || 0) / 3500, 0, 1);
    const spd = clamp(inRps / 25, 0, 1);
    if (teeth && inRps > 1) this._set(this.gearOsc.frequency, inRps * teeth, 0.03);
    this._set(this.gearG.gain, teeth ? 0.36 * wl * spd * torq : 0, 0.05);
    if (wheelRps > 0.5) this._set(this.fdOsc.frequency, wheelRps * FD_TEETH_RING, 0.03);
    this._set(this.fdG.gain, 0.024 * clamp(wheelRps / 15, 0, 1) * torq, 0.05);

    // --- ly hợp kép: cạch nhỏ khi sang số, lên số ga lớn thì 'bụp' một tiếng ở ống xả ---
    const sh = state.shiftSeq || 0;
    if (this._shiftSeq === undefined) this._shiftSeq = sh;
    if (sh !== this._shiftSeq) {
      this._shiftSeq = sh;
      this._playBuf(this.bufClunk, 0.22, 0.05, this.fxIn, 1.5);
      if (state.shiftDir > 0 && thr > 0.5) this.synth?.pop();
    }

    // --- còi ---
    this._set(this.hornGain.gain, state.horn ? 0.26 : 0.0, 0.012);

    // [MỚI chân thật va chạm] cú va mới (vật lý tăng crashSeq) -> tiếng 'uỵch'; đang quẹt -> tiếng cọ
    const seq = state.crashSeq || 0;
    if (this._crashSeq === undefined) this._crashSeq = seq;
    if (seq !== this._crashSeq) {
      this._crashSeq = seq;
      if (state.lastCrash) this.playImpact(state.lastCrash);
    }
    const sl = Math.min(1, state.scrapeLevel || 0), sv = state.scrapeSpeed || 0;
    this._set(this.scrapeGain.gain, sl * 0.32 * Math.min(1, sv / 3), 0.03);
    this._set(this.scrapeFilter.frequency, 500 + Math.min(sv, 25) * 90, 0.05);

    // --- [MỚI AAA] Âm thanh môi trường Nha Trang (sóng biển, lốp ướt, mưa, bước chân đi bộ) ---
    if (env) {
      const px = env.pos ? env.pos.x : -999;
      const seaProx = px > -140 ? clamp((px + 140) / 170, 0, 1) : 0;
      const surfVol = seaProx * (cabin ? 0.12 : 0.24) * (1.0 + (env.rain || 0) * 0.45);
      this._set(this.surfG.gain, surfVol, 0.25);
      if (this.surfPan && env.yawRad !== undefined) {
        const eastDotRight = Math.cos(env.yawRad);
        this._set(this.surfPan.pan, clamp(eastDotRight * 0.85, -0.85, 0.85), 0.18);
      }

      const wet = clamp(env.wetness || 0, 0, 1);
      const sprayVol = wet > 0.42 ? (wet - 0.42) * 1.4 * Math.min(1.4, Math.pow(v / 22, 1.35)) * gnd : 0;
      this._set(this.wetG.gain, sprayVol, 0.08);

      const rain = clamp(env.rain || 0, 0, 1);
      this._set(this.rainExtG.gain, rain * 0.36, 0.18);
      this._set(this.rainCabG.gain, rain * 0.48, 0.18);

      if (env.onFoot && (env.walkSpeed || 0) > 0.6) {
        const stepPeriod = (env.walkSpeed || 0) > 3.2 ? 0.31 : 0.50;
        this._stepT += env.dt || dt;
        if (this._stepT >= stepPeriod) {
          this._stepT = 0;
          this.playFootstep((env.walkSpeed || 0) > 3.2, px > 42);
        }
      } else {
        this._stepT = 0.22;
      }
    }
  }

  // ---------- bộ đệm tiếng ngắn (dựng một lần) ----------
  // tiếng rơ-le: cú gõ ồn rất ngắn + tiếng ngân kim loại nhỏ; 'tích' cao, 'tắc' đục hơn
  _makeClick(sr, f, tauN, tauR, low) {
    const len = Math.floor(sr * 0.03);
    const b = this.ctx.createBuffer(1, len, sr);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const tt = i / sr;
      d[i] = 0.55 * (Math.random() * 2 - 1) * Math.exp(-tt / tauN)
        + 0.5 * Math.sin(2 * Math.PI * f * tt) * Math.exp(-tt / tauR)
        + low * 0.4 * Math.sin(2 * Math.PI * 190 * tt) * Math.exp(-tt / 0.006);
    }
    return b;
  }

  // vòng lặp 2 giây gồm các hạt ngắn rải ngẫu nhiên (mỗi giây `rate` hạt): sỏi nghiến, lá khô; ring = 1: đá gõ tôn gầm
  _makeGrains(sr, rate, tau, ring, seed) {
    const len = Math.floor(sr * 2), b = this.ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
    let s = seed;
    const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 0) / 4294967296; };
    for (let k = 0; k < rate * 2; k++) {
      const at = Math.floor(rnd() * len), a = 0.25 + 0.75 * rnd() ** 2, t = tau * (0.5 + rnd()), f = 900 + 2200 * rnd();
      for (let i = 0; i < sr * t * 6; i++) {
        const tt = i / sr, e = Math.exp(-tt / t) * a;
        d[(at + i) % len] += e * (ring ? 0.45 * (rnd() * 2 - 1) * Math.exp(-tt / 0.001) + 0.55 * Math.sin(6.2832 * f * tt) : rnd() * 2 - 1);
      }
    }
    return b;
  }

  // một bánh qua khe co giãn: 'cộp' = cao su đập khe thép (trầm) + tiếng thép ngắn
  _makeJoint(sr, f0) {
    const len = Math.floor(sr * 0.11), b = this.ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      d[i] = Math.sin(6.2832 * (f0 - 180 * t) * t) * Math.exp(-t / 0.028) * Math.min(1, t / 0.002)
        + 0.3 * (Math.random() * 2 - 1) * Math.exp(-t / 0.004) + 0.18 * Math.sin(6.2832 * 620 * t) * Math.exp(-t / 0.012);
    }
    return b;
  }

  // trục `rear` (0 trước, 1 sau) vừa qua khe, tốc độ v (m/s), phát sau `delay` giây (đúng nhịp vật lý, không dồn theo khung hình)
  playJoint(rear, v, delay = 0) {
    if (!this.started || !this.ctx) return;
    const ctx = this.ctx, s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = this.bufJoint[rear];
    s.playbackRate.value = 0.94 + Math.random() * 0.12;
    g.gain.value = clamp(0.18 + v / 30, 0.18, 0.95);
    s.connect(g); g.connect(this.extBus); g.connect(this.cabBus);
    s.onended = () => g.disconnect();
    s.start(ctx.currentTime + delay);
  }

  // vào số 'cạch': đồng tốc khớp + cần số chạm khấc: tiếng kim loại ngắn + tiếng 'cục' trầm
  _makeClunk(sr) {
    const len = Math.floor(sr * 0.12);
    const b = this.ctx.createBuffer(1, len, sr);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const tt = i / sr;
      const t2 = Math.max(0, tt - 0.012);
      d[i] = 0.35 * (Math.random() * 2 - 1) * Math.exp(-tt / 0.0015)
        + 0.25 * Math.sin(2 * Math.PI * 1900 * tt) * Math.exp(-tt / 0.006)
        + 0.18 * Math.sin(2 * Math.PI * 3300 * tt) * Math.exp(-tt / 0.004)
        + (tt > 0.012 ? 0.3 * (Math.random() * 2 - 1) * Math.exp(-t2 / 0.002) + 0.2 * Math.sin(2 * Math.PI * 2400 * t2) * Math.exp(-t2 / 0.005) : 0)
        + 0.55 * Math.sin(2 * Math.PI * (120 - 400 * tt) * tt) * Math.exp(-tt / 0.025);
    }
    return b;
  }

  // nghiến số (vào số khi chưa đạp côn): răng bánh răng đập vào nhau rột rột ~38 lần/giây + tiếng rít kim loại
  _makeGrind(sr) {
    const len = Math.floor(sr * 0.3);
    const b = this.ctx.createBuffer(1, len, sr);
    const d = b.getChannelData(0);
    let lp = 0, ph = 0;
    for (let i = 0; i < len; i++) {
      const tt = i / sr;
      const tooth = Math.pow(Math.max(0, Math.sin(2 * Math.PI * 38 * tt)), 3);
      const nz = Math.random() * 2 - 1;
      lp += (nz - lp) * 0.35;
      ph += (1850 + 250 * Math.sin(2 * Math.PI * 7 * tt)) / sr;
      const env = Math.min(1, tt / 0.01) * Math.exp(-tt / 0.16);
      d[i] = env * (0.5 * (nz - lp) * (0.3 + tooth) + 0.25 * Math.sin(2 * Math.PI * ph) * tooth);
    }
    return b;
  }

  _playBuf(buf, vol, rateJit = 0.05, dest = null, rate = 1) {
    if (!this.started || !this.ctx || !buf) return;
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = rate * (1 - rateJit + Math.random() * 2 * rateJit);
    const g = this.ctx.createGain();
    g.gain.value = vol;
    s.connect(g); g.connect(dest || this.dryBus);
    s.start();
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
    out.connect(this.fxIn);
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

  // rơ-le xi-nhan / công tắc: 'tích' (high) và 'tắc'
  playClick(high = true) {
    this._playBuf(high ? this.bufTick : this.bufTock, 0.15, 0.03);
  }

  playShiftClunk() {
    this._playBuf(this.bufClunk, 0.42, 0.06);
  }

  // [MỚI] Tiếng nghiến bánh răng khi sang số không vào được (rột rột ~0,3 s)
  playGrind() {
    this._playBuf(this.bufGrind, 0.5, 0.08);
  }

  // [MỚI AAA] Tiếng sấm rền ngoài vịnh biển khi mưa giông
  playThunder(intensity = 0.9) {
    if (!this.started || !this.ctx || !this.noiseBuf) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const dur = 2.6 + intensity * 1.4;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(160, t);
    lp.frequency.exponentialRampToValueAtTime(48, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.55 * intensity, t + 0.14);
    g.gain.exponentialRampToValueAtTime(0.24 * intensity, t + 0.55);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(lp); lp.connect(g); g.connect(this.master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  // [MỚI AAA] Tiếng bước chân đi bộ / chạy trên vỉa hè & cát biển Nha Trang
  playFootstep(isRun = false, onSand = false) {
    if (!this.started || !this.ctx || !this.noiseBuf) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = onSand ? 620 + Math.random() * 140 : 280 + Math.random() * 120;
    bp.Q.value = onSand ? 0.65 : 1.3;
    const g = ctx.createGain();
    const peak = (isRun ? 0.22 : 0.12) * (onSand ? 0.85 : 1.0);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + (onSand ? 0.14 : 0.08));
    src.connect(bp); bp.connect(g); g.connect(this.master);
    src.start(t, Math.random() * 1.4);
    src.stop(t + 0.18);
  }

  // [MỚI aaa3] Hợp âm báo hiệu qua cổng / hoàn thành nhiệm vụ
  playMissionChime(win = true) {
    if (!this.started || !this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const notes = win ? [523.25, 659.25, 783.99] : [349.23, 293.66];
    notes.forEach((f, idx) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      const g = ctx.createGain();
      const t0 = t + idx * 0.085;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.34);
      o.connect(g); g.connect(this.master);
      o.start(t0); o.stop(t0 + 0.36);
    });
  }
}
