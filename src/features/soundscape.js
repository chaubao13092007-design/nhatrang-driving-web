// Không gian âm thanh quanh xe: tiếng dội từ nhà cửa, tiếng từng chiếc xe chạy gần, chim, dế, còi tàu ở Ga, và thanh âm lượng.
import * as THREE from 'three';
import { registerFeature } from '../core/features.js';
import { StreetEcho, SpaceProbe } from '../audio_reverb.js';
import { TrafficVoices } from '../audio_traffic.js';

const KEY = 'nt_volume';
const GA = [-1385, -935]; // khu nhà ga, chỗ tàu kéo còi
let echo = null, voices = null, probe = null, bufs = null, birdT = 3, trainT = 40, cricket = null, hum = null, forest = null;
const L = { x: 0, z: 0, rx: 1, rz: 0, vx: 0, vz: 0 }, f = new THREE.Vector3(), NONE = [];

const mk = (ac, dur, fn) => { const sr = ac.sampleRate, n = Math.floor(sr * dur), b = ac.createBuffer(1, n, sr), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = fn(i / sr); return b; };

function buildBuffers(ac) {
  // chim sẻ, chào mào: vài nốt líu lo, mỗi nốt trượt cao độ nhanh
  const birds = [0, 1, 2, 3, 4].map((k) => {
    const n = 2 + (k % 4), notes = Array.from({ length: n }, (_, i) => ({ t: i * (0.11 + 0.03 * k), f: 2700 + 420 * ((k * 7 + i * 3) % 5), s: ((k + i) % 2 ? 1 : -1) * (5000 + 900 * k), d: 0.05 + 0.02 * ((k + i) % 3) }));
    return mk(ac, n * 0.2 + 0.1, (t) => { let y = 0; for (const q of notes) { const u = t - q.t; if (u > 0 && u < q.d) y += Math.sin(6.2832 * (q.f * u + 0.5 * q.s * u * u)) * Math.sin(Math.PI * u / q.d) ** 2; } return y * 0.5; });
  });
  const crk = mk(ac, 2.4, (t) => { const p = (t % 0.8), k = Math.floor(p / 0.045); return k < 4 ? Math.sin(6.2832 * 4350 * t) * Math.sin(Math.PI * ((p / 0.045) % 1)) ** 2 * 0.5 : 0; });
  // còi đầu máy diesel: hợp âm 5 kèn hơi, một dài một ngắn
  const horn = mk(ac, 4.6, (t) => {
    const e = t < 2.6 ? Math.min(1, t / 0.09) * Math.min(1, (2.6 - t) / 0.18) : t > 3.1 && t < 4.3 ? Math.min(1, (t - 3.1) / 0.09) * Math.min(1, (4.3 - t) / 0.2) : 0;
    if (!e) return 0;
    let y = 0; for (const q of [311, 370, 415, 494, 622]) y += Math.tanh(1.8 * Math.sin(6.2832 * q * t * (1 - 0.012 * Math.exp(-t * 9))));
    return y * 0.13 * e;
  });
  // ve rừng: tiếng rít ~5 kHz phập phồng, vài con lệch nhau
  const cic = mk(ac, 4, (t) => (Math.sin(6.2832 * 5200 * t) * (0.5 + 0.5 * Math.sin(6.2832 * 190 * t)) * (0.55 + 0.45 * Math.sin(6.2832 * 0.5 * t)) + Math.sin(6.2832 * 4100 * t) * Math.max(0, Math.sin(6.2832 * 0.75 * t)) * (0.5 + 0.5 * Math.sin(6.2832 * 145 * t))) * 0.3);
  return { birds, crk, horn, cic };
}

// phát một tiếng tại vị trí trong thế giới (nghe theo hướng và khoảng cách)
export function playAt(audio, buf, x, z, vol, { ref = 4, rate = 1, send = true } = {}) {
  const ac = audio.ctx, s = ac.createBufferSource(), g = ac.createGain(), p = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain(), lp = ac.createBiquadFilter();
  const dx = x - L.x, dz = z - L.z, d = Math.hypot(dx, dz);
  s.buffer = buf; s.playbackRate.value = rate; g.gain.value = vol / (1 + (d / ref) ** 1.2);
  lp.type = 'lowpass'; lp.frequency.value = Math.max(700, 12000 / (1 + d / 60));
  if (p.pan) p.pan.value = Math.max(-0.95, Math.min(0.95, (dx * L.rx + dz * L.rz) / Math.max(d, 3)));
  s.connect(lp); lp.connect(g); g.connect(p); p.connect(audio.worldBus);
  if (send && echo) { const e = ac.createGain(); e.gain.value = 0.5; g.connect(e); e.connect(echo.input); }
  s.start(); s.onended = () => { p.disconnect(); g.disconnect(); };
}

function build(audio) {
  const ac = audio.ctx;
  echo = new StreetEcho(audio); voices = new TrafficVoices(audio); bufs = buildBuffers(ac);
  const loop = (buf, dest) => { const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(dest); s.start(0, Math.random()); };
  cricket = ac.createGain(); cricket.gain.value = 0; loop(bufs.crk, cricket); cricket.connect(audio.worldBus);
  // tiếng phố ì ầm xa xa
  hum = ac.createGain(); hum.gain.value = 0;
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260;
  loop(audio.noiseBuf, lp); lp.connect(hum); hum.connect(audio.worldBus);
  forest = buildForestBed(ac, audio, loop);
}

// Vùng núi: gió luồn tán cây (ù + xào xạc, từng đợt) và ve / côn trùng ban ngày
function buildForestBed(ac, audio, loop) {
  const band = (type, f, Q) => {
    const fl = ac.createBiquadFilter(), g = ac.createGain(), sway = ac.createGain(); fl.type = type; fl.frequency.value = f; fl.Q.value = Q; g.gain.value = 0;
    loop(audio.noiseBuf, fl); fl.connect(sway); sway.connect(g); g.connect(audio.worldBus);
    return { g, sway };
  };
  const wind = band('bandpass', 380, 0.5), leaves = band('highpass', 3200, 0.5);
  // hai dao động chậm lệch chu kỳ làm gió thổi từng cơn
  for (const [f, depth] of [[0.11, 0.3], [0.27, 0.18]]) {
    const o = ac.createOscillator(); o.frequency.value = f;
    for (const t of [wind, leaves]) { const d = ac.createGain(); d.gain.value = depth; o.connect(d); d.connect(t.sway.gain); }
    o.start();
  }
  const cic = ac.createGain(); cic.gain.value = 0; loop(bufs.cic, cic); cic.connect(audio.worldBus);
  return { wind: wind.g, leaves: leaves.g, cic };
}

function volumeUI(ctx) {
  let v = 1;
  try { const s = parseFloat(localStorage.getItem(KEY)); if (s >= 0 && s <= 1.5) v = s; } catch { /* trình duyệt chặn lưu */ }
  ctx.audio.setVolume(v);
  const at = document.getElementById('btn-roadfeel');
  if (!at) return;
  const el = document.createElement('label');
  el.className = 'ctrl-btn'; el.style.cssText = 'display:flex;align-items:center;gap:8px;cursor:default';
  el.innerHTML = '<span>🔊 Âm lượng</span><input id="vol-slider" type="range" min="0" max="150" step="5" style="flex:1;min-width:70px;accent-color:#38bdf8"><span id="vol-out" style="min-width:36px;text-align:right"></span>';
  at.before(el);
  const r = el.querySelector('input'), o = el.querySelector('#vol-out');
  r.value = Math.round(v * 100); o.textContent = r.value + '%';
  r.addEventListener('input', () => { const q = r.value / 100; o.textContent = r.value + '%'; ctx.audio.setVolume(q); try { localStorage.setItem(KEY, String(q)); } catch { /* bỏ qua */ } });
  r.addEventListener('change', () => r.blur()); // trả bàn phím về cho xe
}

registerFeature({
  id: 'soundscape',
  order: 70,
  init(ctx) {
    probe = new SpaceProbe(ctx.RAPIER, ctx.world);
    ctx.audio.whenBuilt(build);
    ctx.sound = { playAt: (...a) => ctx.audio.started && ctx.audio.ctx && playAt(ctx.audio, ...a), probe, get echo() { return echo; }, get voices() { return voices; } };
    volumeUI(ctx);
  },
  update(dt, ctx) {
    const a = ctx.audio, car = ctx.car, p = car.carGroup.position, city = p.x > ctx.cityWestLimit;
    car.inCity = city;
    if (!echo || !a.ctx) return;
    // tạm dừng, chuyển thẻ: im tiếng thế giới
    const e = ctx.camera.matrixWorld.elements, foot = !!ctx.player?.active, el = Math.hypot(e[0], e[2]) || 1;
    L.x = ctx.camera.position.x; L.z = ctx.camera.position.z; L.rx = e[0] / el; L.rz = e[2] / el;
    const lv = car.body.linvel();
    L.vx = foot ? 0 : lv.x; L.vz = foot ? 0 : lv.z;

    f.set(0, 0, -1).applyQuaternion(car.carGroup.quaternion); f.y = 0; f.normalize();
    probe.step(p, f.x, f.z, car.body, dt);
    // camera ngoài xe nghe trái/phải theo hướng nhìn, trong xe theo hướng xe: chỉ đảo khi camera quay ngược đầu xe
    const flip = L.rx * -f.z + L.rz * f.x < -0.3;
    for (let i = 0; i < 4; i++) echo.setWall(flip && i < 2 ? 1 - i : i, probe.walls[i]);
    const mtn = !!ctx.map.inMountain;
    // bờ biển: cùng đường mép cát như main.js; càng gần cát càng thoáng
    const coast = 24 + p.z * 0.138 + Math.max(0, p.z - 220) * 0.145 + Math.max(0, -450 - p.z) * 0.04;
    const sea = city ? Math.max(0, Math.min(1, (p.x - coast + 110) / 100)) : 0;
    echo.setSpace(mtn ? 0 : city ? probe.street : probe.street * 0.4, probe.roof, mtn ? 0.8 : 0, sea);

    const T = ctx.map.traffic; // bên đang chạy: phố hoặc đèo (src/features/traffic.js)
    if (ctx.paused || !T || (!city && !ctx.map.inMountain)) voices.mute(); else voices.update(dt, T.near || NONE, L, 1);

    const night = !!ctx.map._isNight, rain = ctx.weather.rainIntensity, mode = ctx.map._timeMode, busy = Math.min(1, (T?.near?.length || 0) / 25);
    a._set(cricket.gain, (city || mtn) && night && rain < 0.1 && !ctx.paused ? (mtn ? 0.05 : 0.035) * (1 - 0.75 * busy) : 0, 0.8);
    const bed = mtn && !ctx.paused ? 1 : 0, gale = 1 + Math.min(1, rain) * 0.8;
    a._set(forest.wind.gain, bed * 0.11 * gale, 1.2);
    a._set(forest.leaves.gain, bed * 0.035 * gale, 1.2);
    a._set(forest.cic.gain, bed && !night && rain < 0.1 ? 0.022 : 0, 1.5);
    a._set(hum.gain, city && !ctx.paused ? (night ? 0.05 : 0.12) * (0.4 + 0.6 * probe.street) : 0, 0.8);
    if (ctx.paused) return;
    if ((birdT -= dt) < 0) {
      const dawn = mode === 'dawn';
      birdT = ((dawn ? 0.8 : 2.2) + Math.random() * (dawn ? 2.5 : 7)) * (mtn ? 0.55 : 1); // rừng nhiều chim hơn phố
      if (!night && rain < 0.05) { const an = Math.random() * 6.283, d = 6 + Math.random() * 22; playAt(a, bufs.birds[Math.floor(Math.random() * 5)], L.x + Math.cos(an) * d, L.z + Math.sin(an) * d, 0.20, { rate: 0.9 + Math.random() * 0.35, send: false }); }
    }
    const dg = Math.hypot(L.x - GA[0], L.z - GA[1]);
    if (city && dg < 1100 && (trainT -= dt) < 0) { trainT = 100 + Math.random() * 160; playAt(a, bufs.horn, GA[0], GA[1], 0.75, { ref: 90 }); }
  },
});
