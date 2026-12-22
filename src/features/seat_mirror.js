// F4: bảng chỉnh ghế, góc nhìn và 3 gương (chỉ ở góc nhìn Khoang lái). Lưu trong localStorage.
import { registerFeature } from '../core/features.js';

const KEY = 'nt_seat_mirror';
// [khoá, nhãn, nhỏ nhất, lớn nhất, bước, mặc định, đơn vị]
const SEAT = [
  ['fwd', 'Ghế tới / lui', -12, 12, 1, 0, ' cm'],
  ['up', 'Ghế cao / thấp', -6, 6, 1, 0, ' cm'],
  ['side', 'Ghế trái / phải', -4, 4, 1, 0, ' cm'],
  ['fov', 'Góc nhìn', 45, 80, 1, 60, '°'],
];
const MIRRORS = [['left', 'Gương trái'], ['center', 'Gương giữa'], ['right', 'Gương phải']];
const AXES = [['pitch', 'Xuống / lên'], ['yaw', 'Trái / phải']];

const css = `
#seat-panel{position:fixed;left:14px;top:64px;z-index:23;width:292px;max-height:calc(100vh - 80px);overflow-y:auto;padding:12px 14px;border-radius:14px;
 background:rgba(8,13,24,.9);border:1px solid rgba(56,189,248,.24);box-shadow:0 12px 34px rgba(0,0,0,.45);font-size:12px;color:#e2e8f0}
#seat-panel[hidden]{display:none}
#seat-panel h3{font-size:13px;color:#7dd3fc;display:flex;justify-content:space-between;align-items:center;margin-bottom:4px}
#seat-panel h3 small{color:#64748b;font-weight:500;font-size:11px}
#seat-panel h4{font-size:11px;color:#94a3b8;margin:8px 0 2px;border-top:1px solid rgba(148,163,184,.18);padding-top:6px}
#seat-panel label{display:grid;grid-template-columns:86px 1fr 46px;gap:8px;align-items:center;height:22px}
#seat-panel input{width:100%;accent-color:#38bdf8;cursor:pointer}
#seat-panel output{text-align:right;font-variant-numeric:tabular-nums;color:#f8fafc}
#seat-panel button{margin-top:10px;width:100%;padding:7px;border-radius:9px;border:1px solid rgba(56,189,248,.4);background:rgba(3,105,161,.35);color:#e0f2fe;font:600 12px inherit;cursor:pointer}
#seat-panel button:hover{background:rgba(3,105,161,.7)}
body.cinema-mode #seat-panel,body.on-foot #seat-panel{display:none}`;

let panel, spotBox = null;
const values = {};
const inputs = new Map();

function defs() {
  const out = SEAT.map(([k, , min, max, , def]) => [k, min, max, def]);
  for (const [m] of MIRRORS) for (const [a] of AXES) out.push([`${m}.${a}`, -8, 8, 0]);
  out.push(['spot', 0, 1, 1]);
  return out;
}

function load() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* chưa lưu hoặc bị chặn */ }
  for (const [k, min, max, def] of defs()) {
    const v = Number(saved[k]);
    values[k] = k in saved && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
  }
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(values)); } catch { /* bỏ qua */ } };

function apply(ctx) {
  // carGroup: -Z là mũi xe, +X là bên phải
  ctx.seat.x = values.side / 100;
  ctx.seat.y = values.up / 100;
  ctx.seat.z = -values.fwd / 100;
  ctx.seat.fov = values.fov;
  ctx.mirrors.setSpots?.(values.spot !== 0);
  for (const [m] of MIRRORS) ctx.mirrors.setAim(m, values[`${m}.pitch`], values[`${m}.yaw`]);
}

function sync() {
  if (spotBox) spotBox.checked = values.spot !== 0;
  for (const [k, { el, out, unit }] of inputs) {
    el.value = values[k];
    out.textContent = `${k !== 'fov' && values[k] > 0 ? '+' : ''}${values[k]}${unit}`;
  }
}

function row(ctx, key, label, min, max, step, unit) {
  const l = document.createElement('label');
  const span = document.createElement('span');
  span.textContent = label;
  const el = document.createElement('input');
  Object.assign(el, { type: 'range', min, max, step, tabIndex: -1 });
  el.dataset.key = key;
  const out = document.createElement('output');
  el.addEventListener('input', () => { values[key] = Number(el.value); sync(); apply(ctx); save(); });
  el.addEventListener('change', () => el.blur()); // trả phím mũi tên lại cho việc lái
  el.addEventListener('keydown', (e) => e.preventDefault());
  l.append(span, el, out);
  inputs.set(key, { el, out, unit });
  return l;
}

function build(ctx) {
  const st = document.createElement('style');
  st.textContent = css;
  panel = document.createElement('div');
  panel.id = 'seat-panel';
  panel.hidden = true;
  panel.innerHTML = '<h3>Ghế và gương <small>F4 / Esc để đóng</small></h3>';
  for (const [k, label, min, max, step, , unit] of SEAT) panel.append(row(ctx, k, label, min, max, step, unit));
  for (const [m, title] of MIRRORS) {
    const h = document.createElement('h4');
    h.textContent = title;
    panel.append(h);
    for (const [a, label] of AXES) panel.append(row(ctx, `${m}.${a}`, label, -8, 8, 0.5, '°'));
  }
  const sl = document.createElement('label'), sb = document.createElement('input'), st2 = document.createElement('span');
  sl.style.gridTemplateColumns = '18px 1fr'; sl.style.marginTop = '8px';
  Object.assign(sb, { type: 'checkbox', tabIndex: -1 });
  st2.textContent = 'Gương cầu lồi nhỏ ở góc gương cửa';
  sb.addEventListener('change', () => { values.spot = sb.checked ? 1 : 0; apply(ctx); save(); sb.blur(); });
  sl.append(sb, st2); panel.append(sl); spotBox = sb;
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = 'Về mặc định';
  reset.addEventListener('click', () => {
    for (const [k, , , def] of defs()) values[k] = def;
    sync(); apply(ctx); save(); reset.blur();
  });
  panel.append(reset);
  // kéo thanh trượt không làm xoay đầu người lái
  for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'wheel']) panel.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  document.head.append(st);
  document.body.append(panel);
}

registerFeature({
  id: 'seat-mirror',
  order: 71,
  init(ctx) {
    load();
    build(ctx);
    sync();
    apply(ctx);
    ctx.keymap.on('seat-mirror', () => {
      if (ctx.camMode !== 'Cockpit') { ctx.hud.showToast('Chỉnh ghế và gương chỉ dùng trong khoang lái — bấm V để vào'); return; }
      panel.hidden = !panel.hidden;
    });
    window.addEventListener('keydown', (e) => { if (e.code === 'Escape') panel.hidden = true; });
  },
  onCameraModeChange(mode) { if (mode !== 'Cockpit') panel.hidden = true; },
  onVehicleChange(car, ctx) { apply(ctx); }, // gương của xe mới cũng theo góc đã chỉnh
});
