// Bảng chỉnh tay cầm / vô lăng (mở từ ngăn cài đặt nhanh). Lưu trong localStorage khoá nt_gamepad.
import { registerFeature } from '../core/features.js';
import { PAD, PAD_DEFAULTS, isWheelPad, stickValue, triggerValue, throttleCurve, brakeCurve } from '../gamepad.js';

const KEY = 'nt_gamepad';
// [khoá, nhãn, nhỏ nhất, lớn nhất, bước, hệ số hiển thị, đơn vị]
const SLIDERS = [
  ['stickDeadzone', 'Vùng chết cần', 0, 0.25, 0.01, 100, '%'],
  ['stickCurve', 'Độ cong cần', 1, 2.2, 0.01, 1, ''],
  ['steerSens', 'Độ nhạy lái', 0.6, 1.4, 0.05, 1, '×'],
  ['triggerDeadzone', 'Vùng chết cò', 0, 0.2, 0.01, 100, '%'],
  ['brakeGamma', 'Độ cong phanh', 1.2, 3, 0.05, 1, ''],
  ['throttleGamma', 'Độ cong ga', 1, 2.2, 0.05, 1, ''],
  ['rumble', 'Độ mạnh rung', 0, 1.5, 0.05, 100, '%'],
];
const PARTS = [['steer', 'Trục lái', 'Xoay vô lăng hết sang TRÁI rồi trả giữa'], ['throttle', 'Ga', 'Đạp hết ga rồi nhả'],
  ['brake', 'Phanh', 'Đạp hết phanh rồi nhả'], ['clutch', 'Côn', 'Đạp hết côn rồi nhả']];
const BARS = [['steer', 'Lái'], ['brake', 'Phanh'], ['throttle', 'Ga']];
const SCAN_S = 4; // giây chờ khi dò trục

const css = `
#pad-panel{position:fixed;left:14px;top:64px;z-index:23;width:312px;max-height:calc(100vh - 80px);overflow-y:auto;padding:12px 14px;border-radius:14px;
 background:rgba(8,13,24,.92);border:1px solid rgba(56,189,248,.24);box-shadow:0 12px 34px rgba(0,0,0,.45);font-size:12px;color:#e2e8f0}
#pad-panel[hidden],#pad-panel [hidden]{display:none}
#pad-panel h3{font-size:13px;color:#7dd3fc;display:flex;justify-content:space-between;align-items:center;margin-bottom:4px}
#pad-panel h3 small{color:#64748b;font-weight:500;font-size:11px;cursor:pointer}
#pad-panel h4{font-size:11px;color:#94a3b8;margin:8px 0 2px;border-top:1px solid rgba(148,163,184,.18);padding-top:6px}
#pad-panel label{display:grid;grid-template-columns:96px 1fr 46px;gap:8px;align-items:center;height:22px}
#pad-panel input[type=range]{width:100%;accent-color:#38bdf8;cursor:pointer}
#pad-panel input[type=checkbox]{accent-color:#38bdf8;justify-self:start}
#pad-panel select{grid-column:2 / 4;background:#0f172a;color:#e2e8f0;border:1px solid rgba(148,163,184,.35);border-radius:6px;font:inherit}
#pad-panel output{text-align:right;font-variant-numeric:tabular-nums;color:#f8fafc}
#pad-panel .name{color:#cbd5e1;margin:2px 0 4px;overflow-wrap:anywhere}
#pad-panel .bar{display:grid;grid-template-columns:44px 1fr 80px;gap:8px;align-items:center;height:18px}
#pad-panel .track{position:relative;height:10px;background:rgba(148,163,184,.18);border-radius:5px;overflow:hidden}
#pad-panel .track i{position:absolute;top:0;bottom:0}
#pad-panel .raw{background:rgba(148,163,184,.55)}
#pad-panel .out{background:#38bdf8;top:3px!important;bottom:3px!important}
#pad-panel .part{display:grid;grid-template-columns:52px 52px 1fr auto;gap:8px;align-items:center;height:24px}
#pad-panel button{margin-top:8px;width:100%;padding:7px;border-radius:9px;border:1px solid rgba(56,189,248,.4);background:rgba(3,105,161,.35);color:#e0f2fe;font:600 12px inherit;cursor:pointer}
#pad-panel .part button{margin:0;padding:2px}
#pad-panel button:hover{background:rgba(3,105,161,.7)}
#pad-panel .note{color:#94a3b8;font-size:11px;min-height:14px;margin-top:2px}
body.cinema-mode #pad-panel,body.on-foot #pad-panel{display:none}`;

let panel, nameEl, noteEl, wheelBox, deviceEl, rangeEl, rangeOut, trigEl;
const sliders = new Map(), bars = new Map(), parts = new Map();
let scan = null; // đang dò trục: { part, end, lo, hi }

const num = (v, min, max, def) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def);
const freshWheel = () => ({
  range: 900, steer: { axis: 0, invert: false },
  throttle: { axis: -1, invert: false, rest: 1, full: -1 },
  brake: { axis: -1, invert: false, rest: 1, full: -1 },
  clutch: { axis: -1, invert: false, rest: 1, full: -1 },
});

function load() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* chưa lưu hoặc bị chặn */ }
  for (const [k, , min, max] of SLIDERS) PAD[k] = num(s[k], min, max, PAD_DEFAULTS[k]);
  PAD.triggerRumble = s.triggerRumble !== false;
  PAD.device = ['auto', 'pad', 'wheel'].includes(s.device) ? s.device : 'auto';
  const w = freshWheel(), sw = s.wheel || {};
  w.range = num(sw.range, 270, 900, 900);
  for (const [p] of PARTS) {
    const a = sw[p];
    if (!a || !Number.isInteger(a.axis)) continue;
    w[p].axis = a.axis;
    w[p].invert = !!a.invert;
    if (p !== 'steer') { w[p].rest = num(a.rest, -1.5, 1.5, 1); w[p].full = num(a.full, -1.5, 1.5, -1); }
  }
  PAD.wheel = w;
}

function save() {
  const s = { device: PAD.device, triggerRumble: PAD.triggerRumble, wheel: PAD.wheel };
  for (const [k] of SLIDERS) s[k] = PAD[k];
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* bỏ qua */ }
}

function sync() {
  for (const [k, { el, out, mul, unit }] of sliders) {
    el.value = PAD[k];
    out.textContent = `${Math.round(PAD[k] * mul * 100) / 100}${unit}`;
  }
  trigEl.checked = PAD.triggerRumble;
  deviceEl.value = PAD.device;
  rangeEl.value = PAD.wheel.range;
  rangeOut.textContent = `${PAD.wheel.range}°`;
  for (const [p, { axisEl, inv }] of parts) {
    const a = PAD.wheel[p].axis;
    axisEl.textContent = a < 0 ? 'chưa dò' : `trục ${a}`;
    inv.checked = PAD.wheel[p].invert;
  }
}

function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

function slider(label, min, max, step, onInput) {
  const input = el('input', { type: 'range', min, max, step, tabIndex: -1 });
  const out = el('output');
  input.addEventListener('input', () => { onInput(Number(input.value)); sync(); save(); });
  input.addEventListener('change', () => input.blur()); // trả phím mũi tên lại cho việc lái
  input.addEventListener('keydown', (e) => e.preventDefault());
  return { row: el('label', {}, el('span', { textContent: label }), input, out), input, out };
}

function button(text, onClick) {
  const b = el('button', { type: 'button', textContent: text, tabIndex: -1 });
  b.addEventListener('click', () => { b.blur(); onClick(); });
  return b;
}

function build(ctx) {
  const close = el('small', { textContent: 'Esc / bấm đây để đóng' });
  close.addEventListener('click', () => { panel.hidden = true; scan = null; });
  panel = el('div', { id: 'pad-panel', hidden: true }, el('h3', {}, 'Tay cầm và vô lăng ', close));
  nameEl = el('div', { className: 'name' });
  panel.append(nameEl);

  for (const [k, label] of BARS) {
    const raw = el('i', { className: 'raw' }), out = el('i', { className: 'out' }), text = el('output');
    panel.append(el('div', { className: 'bar' }, el('span', { textContent: label }), el('div', { className: 'track' }, raw, out), text));
    bars.set(k, { raw, out, text, last: '' });
  }
  panel.append(el('div', { className: 'note', textContent: 'Xám: vị trí thật. Xanh: sau khi chỉnh đường cong.' }), el('h4', { textContent: 'Cần và cò' }));

  for (const [k, label, min, max, step, mul, unit] of SLIDERS) {
    const s = slider(label, min, max, step, (v) => { PAD[k] = v; });
    sliders.set(k, { el: s.input, out: s.out, mul, unit });
    panel.append(s.row);
  }
  trigEl = el('input', { type: 'checkbox', tabIndex: -1 });
  trigEl.addEventListener('change', () => { PAD.triggerRumble = trigEl.checked; trigEl.blur(); save(); });
  panel.append(el('label', {}, el('span', { textContent: 'Rung ở cò' }), trigEl));
  panel.append(button('Rung thử', () => {
    noteEl.textContent = ctx.gamepad.testRumble() ? '' : 'Tay cầm hoặc trình duyệt này không rung được';
  }));
  noteEl = el('div', { className: 'note' });
  panel.append(noteEl);

  deviceEl = el('select', { tabIndex: -1 });
  for (const [v, t] of [['auto', 'Tự nhận'], ['pad', 'Tay cầm'], ['wheel', 'Vô lăng']]) deviceEl.append(el('option', { value: v, textContent: t }));
  deviceEl.addEventListener('change', () => { PAD.device = deviceEl.value; deviceEl.blur(); save(); });
  panel.append(el('h4', { textContent: 'Vô lăng (không có phản lực)' }), el('label', {}, el('span', { textContent: 'Loại thiết bị' }), deviceEl));

  wheelBox = el('div', { hidden: true });
  const range = slider('Góc quay', 270, 900, 10, (v) => { PAD.wheel.range = v; });
  rangeEl = range.input;
  rangeOut = range.out;
  wheelBox.append(range.row);
  for (const [p, label, hint] of PARTS) {
    const axisEl = el('span');
    const inv = el('input', { type: 'checkbox', tabIndex: -1 });
    inv.addEventListener('change', () => { PAD.wheel[p].invert = inv.checked; inv.blur(); save(); });
    const b = button('Dò', () => {
      scan = { part: p, end: performance.now() + SCAN_S * 1000, lo: null, hi: null };
      noteEl.textContent = `${hint} (${SCAN_S} giây)`;
    });
    wheelBox.append(el('div', { className: 'part' }, el('span', { textContent: label }), axisEl,
      el('span', {}, inv, ' đảo chiều'), b));
    parts.set(p, { axisEl, inv });
  }
  panel.append(wheelBox);

  panel.append(button('Về mặc định', () => {
    for (const [k] of SLIDERS) PAD[k] = PAD_DEFAULTS[k];
    PAD.triggerRumble = PAD_DEFAULTS.triggerRumble;
    PAD.device = 'auto';
    PAD.wheel = freshWheel();
    scan = null;
    sync(); save();
  }));
  // kéo thanh trượt không làm xoay đầu người lái
  for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'wheel']) panel.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  document.head.append(el('style', { textContent: css }));
  document.body.append(panel);
}

// Dò trục: trong SCAN_S giây, trục nào đổi nhiều nhất là trục cần tìm; vị trí cuối (đã nhả) là vị trí nghỉ.
function runScan(gp) {
  const n = gp.axes.length;
  if (!scan.lo) { scan.lo = Array.from(gp.axes); scan.hi = Array.from(gp.axes); }
  for (let i = 0; i < n; i++) {
    const v = gp.axes[i];
    if (v < scan.lo[i]) scan.lo[i] = v;
    if (v > scan.hi[i]) scan.hi[i] = v;
  }
  if (performance.now() < scan.end) return; // đếm giờ thật, máy chậm cũng đúng 4 giây
  let best = -1, span = 0.4;
  for (let i = 0; i < n; i++) if (scan.hi[i] - scan.lo[i] > span) { span = scan.hi[i] - scan.lo[i]; best = i; }
  const p = scan.part;
  if (best < 0) noteEl.textContent = 'Không thấy trục nào chuyển động, bấm Dò lại';
  else {
    const rest = gp.axes[best];
    const full = Math.abs(scan.hi[best] - rest) >= Math.abs(scan.lo[best] - rest) ? scan.hi[best] : scan.lo[best];
    const cfg = PAD.wheel[p];
    cfg.axis = best;
    // trục lái: quy ước xoay trái ra số âm; ra số dương thì đảo
    if (p === 'steer') cfg.invert = full > 0;
    else Object.assign(cfg, { rest, full, invert: false });
    noteEl.textContent = `Đã nhận trục ${best}`;
    sync(); save();
  }
  scan = null;
}

function drawBar(key, raw, out, centered) {
  const b = bars.get(key);
  const text = `${Math.round(raw * 100)} → ${Math.round(out * 100)}%`;
  if (text === b.last) return; // không đổi thì khỏi vẽ lại
  b.last = text;
  b.text.textContent = text;
  for (const [e, v] of [[b.raw, raw], [b.out, out]]) {
    e.style.left = centered ? `${50 + Math.min(0, v) * 50}%` : '0';
    e.style.width = `${Math.abs(v) * (centered ? 50 : 100)}%`;
  }
}

registerFeature({
  id: 'gamepad-settings',
  order: 72,
  init(ctx) {
    load();
    build(ctx);
    sync();
    document.getElementById('btn-gamepad')?.addEventListener('click', (e) => {
      e.currentTarget.blur();
      panel.hidden = !panel.hidden;
      scan = null;
      document.getElementById('quick-drawer')?.classList.add('hidden');
    });
    window.addEventListener('keydown', (e) => { if (e.code === 'Escape') { panel.hidden = true; scan = null; } });
  },
  update(dt, ctx) {
    if (panel.hidden) return;
    const gp = ctx.gamepad.getActiveGamepad();
    const name = gp ? gp.id : 'Chưa cắm tay cầm';
    if (nameEl.textContent !== name) nameEl.textContent = name;
    const wheel = gp ? isWheelPad(gp) : PAD.device === 'wheel';
    if (wheelBox.hidden === wheel) wheelBox.hidden = !wheel;
    if (!gp) { for (const [k] of BARS) drawBar(k, 0, 0, k === 'steer'); return; }
    if (scan) runScan(gp);
    if (wheel) {
      const c = PAD.wheel, s = gp.axes[c.steer.axis] || 0;
      const x = c.steer.invert ? -s : s; // + = phải
      drawBar('steer', x, x, true);
      for (const k of ['brake', 'throttle']) { const v = ctx.gamepad.pedal(gp, c[k]); drawBar(k, v, v, false); }
    } else {
      const x = gp.axes[0] || 0;
      drawBar('steer', x, stickValue(x), true);
      const lt = gp.buttons[6]?.value || 0, rt = gp.buttons[7]?.value || 0;
      drawBar('brake', lt, brakeCurve(triggerValue(lt)), false);
      drawBar('throttle', rt, throttleCurve(triggerValue(rt)), false);
    }
  },
});
