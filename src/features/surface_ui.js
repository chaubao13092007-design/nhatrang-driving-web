// =====================================================================================
// [PHASE 3] Giao diện cho mặt đường vật lý: 2 nút trong bảng ☰ Tiện ích + bảng Mini Telemetry lái
// -------------------------------------------------------------------------------------
//  - "🛣️ Mặt đường vật lý: BẬT/TẮT"  → surface_physics.setSurfacePhysicsEnabled() (nhớ qua localStorage)
//  - "📊 Telemetry lái: BẬT/TẮT"      → bảng nhỏ góc phải: vòng G, độ nén 4 phuộc, trượt 4 lốp, nhiệt phanh/lốp, mặt đường
// Không đổi phím nào (không đụng keymap.js); chỉ thêm nút vào khối "ĐỒ HOẠ & LÁI XE".
// =====================================================================================
import { registerFeature } from '../core/features.js';
import { isSurfacePhysicsEnabled, setSurfacePhysicsEnabled } from '../surface_physics.js';

const LS_TELE = 'nt_drive_telemetry';
const SURF_NAME = { asphalt: 'nhựa', wet: 'ướt', puddle: 'vũng', sand: 'cát', gravel: 'sỏi' };

let btnSurf = null, btnTele = null, panel = null, gCanvas = null, rows = null;
let teleOn = false, acc = 0;

function setBtn(btn, on, label) {
  if (!btn) return;
  btn.textContent = `${label}: ${on ? 'BẬT' : 'TẮT'}`;
  btn.classList.toggle('active', on);
}

function buildPanel() {
  panel = document.createElement('div');
  panel.id = 'drive-telemetry';
  panel.style.cssText = 'position:fixed;right:12px;top:118px;width:236px;padding:8px 10px;border-radius:10px;'
    + 'background:rgba(8,14,24,0.78);color:#e2e8f0;font:12px/1.35 system-ui,sans-serif;z-index:30;pointer-events:none;display:none;'
    + 'border:1px solid rgba(148,163,184,0.25)';
  const title = document.createElement('div');
  title.textContent = 'TELEMETRY LÁI';
  title.style.cssText = 'font-weight:700;letter-spacing:0.08em;font-size:11px;color:#93c5fd;margin-bottom:4px';
  gCanvas = document.createElement('canvas');
  gCanvas.width = 96; gCanvas.height = 96;
  gCanvas.style.cssText = 'display:block;margin:0 auto 6px;width:96px;height:96px';
  const grid = document.createElement('div');
  grid.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:4px';
  rows = [];
  for (const n of ['FL', 'FR', 'RL', 'RR']) {
    const cell = document.createElement('div');
    cell.style.cssText = 'background:rgba(30,41,59,0.7);border-radius:6px;padding:3px 5px;white-space:pre;font-variant-numeric:tabular-nums';
    cell.textContent = n;
    grid.appendChild(cell);
    rows.push(cell);
  }
  const foot = document.createElement('div');
  foot.style.cssText = 'margin-top:4px;color:#94a3b8;font-size:11px';
  foot.className = 'tele-foot';
  panel.append(title, gCanvas, grid, foot);
  document.body.appendChild(panel);
}

function drawG(g) {
  const c = gCanvas.getContext('2d');
  const w = gCanvas.width, h = gCanvas.height, cx = w / 2, cy = h / 2, R = w / 2 - 4;
  c.clearRect(0, 0, w, h);
  c.strokeStyle = 'rgba(148,163,184,0.45)';
  c.lineWidth = 1;
  for (const k of [0.5, 1.0]) { c.beginPath(); c.arc(cx, cy, R * k, 0, Math.PI * 2); c.stroke(); }
  c.beginPath(); c.moveTo(cx - R, cy); c.lineTo(cx + R, cy); c.moveTo(cx, cy - R); c.lineTo(cx, cy + R); c.stroke();
  const s = R / 1.2; // vòng ngoài = 1 g, chấm tới 1,2 g
  const x = cx + Math.max(-1.2, Math.min(1.2, g.lat)) * s;
  const y = cy - Math.max(-1.2, Math.min(1.2, g.lon)) * s;
  c.fillStyle = '#f97316';
  c.beginPath(); c.arc(x, y, 4.5, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#cbd5e1';
  c.font = '10px system-ui';
  c.fillText(`${Math.hypot(g.lat, g.lon).toFixed(2)} g`, 4, h - 4);
}

function refresh(car) {
  if (!car?.getTelemetry) return;
  const t = car.getTelemetry();
  drawG(t.g);
  t.wheels.forEach((w, i) => {
    const comp = Math.round(w.comp * 1000);
    const slip = Math.round(Math.abs(w.slipRatio) * 100);
    const ang = Math.abs(w.slipAngleDeg).toFixed(1);
    const surf = SURF_NAME[w.surface] || w.surface;
    rows[i].textContent = `${w.name} ${surf}${w.water > 0.05 ? ` ${Math.round(w.water * 100)}%` : ''}\n`
      + `phuộc ${comp >= 0 ? '+' : ''}${comp} mm\n`
      + `trượt ${slip}%  ${ang}°\n`
      + `phanh ${Math.round(w.brakeC ?? 0)}°C\nlốp ${Math.round(w.tyreC ?? 0)}°C`;
    rows[i].style.color = (w.brakeC ?? 0) > 450 ? '#fb923c' : '#e2e8f0';
  });
  panel.querySelector('.tele-foot').textContent = t.surfaceOn ? 'Mặt đường vật lý: BẬT' : 'Mặt đường vật lý: TẮT (nhiệt không cập nhật)';
}

registerFeature({
  id: 'phase3-surface-ui',
  order: 300,
  init() {
    if (typeof document === 'undefined') return;
    const stack = document.querySelector('#quick-drawer .drawer-stack');
    const before = document.getElementById('gp-badge');
    btnSurf = document.createElement('button');
    btnSurf.id = 'btn-surface-physics';
    btnSurf.className = 'ctrl-btn';
    btnSurf.title = 'Nắp cống, vũng nước từng bánh, cát từng bánh, phanh nóng khi đổ đèo. TẮT = vật lý như trước Phase 3';
    btnTele = document.createElement('button');
    btnTele.id = 'btn-drive-telemetry';
    btnTele.className = 'ctrl-btn';
    btnTele.title = 'Bảng nhỏ: vòng G, độ nén 4 phuộc, trượt 4 lốp, nhiệt phanh và lốp';
    if (stack) {
      if (before && before.parentElement === stack) { stack.insertBefore(btnSurf, before); stack.insertBefore(btnTele, before); }
      else stack.append(btnSurf, btnTele);
    }
    buildPanel();
    try { teleOn = globalThis.localStorage?.getItem(LS_TELE) === '1'; } catch { teleOn = false; }
    setBtn(btnSurf, isSurfacePhysicsEnabled(), '🛣️ Mặt đường vật lý');
    setBtn(btnTele, teleOn, '📊 Telemetry lái');
    panel.style.display = teleOn ? 'block' : 'none';
    btnSurf.addEventListener('click', (e) => {
      const on = !isSurfacePhysicsEnabled();
      setSurfacePhysicsEnabled(on);
      setBtn(btnSurf, on, '🛣️ Mặt đường vật lý');
      e.currentTarget.blur();
    });
    btnTele.addEventListener('click', (e) => {
      teleOn = !teleOn;
      try { globalThis.localStorage?.setItem(LS_TELE, teleOn ? '1' : '0'); } catch { /* bỏ qua */ }
      setBtn(btnTele, teleOn, '📊 Telemetry lái');
      panel.style.display = teleOn ? 'block' : 'none';
      e.currentTarget.blur();
    });
  },
  update(dt, ctx) {
    if (!teleOn || !panel) return;
    acc += dt;
    if (acc < 0.1) return; // 10 lần/giây là đủ đọc, không tốn khung hình
    acc = 0;
    refresh(ctx.car);
  },
  dispose() {
    btnSurf?.remove(); btnTele?.remove(); panel?.remove();
  },
});
