// Bảng số liệu lái: vòng lực G + 4 bánh (nén phuộc, mức dùng độ bám, nhiệt phanh, nổi nước). Mặc định tắt.
// Vẽ bằng 1 canvas 2D khoảng 20 lần/giây.
import { registerFeature } from '../core/features.js';

const KEY = 'nt_telemetry';
const W = 196, H = 292; // px CSS, khớp #telemetry trong styles.css
const PERIOD = 0.05; // s giữa hai lần vẽ
const G = 9.81;
const GX = W / 2, GY = 68, GR = 52; // tâm vòng G, bán kính ứng với 1 g
const TRAIL = 16; // số điểm vệt mờ (~0,8 s)
const NAMES = ['FL', 'FR', 'RL', 'RR'];
const FONT = 'system-ui, "Segoe UI", sans-serif';
const F_TINY = `600 9px ${FONT}`, F_LABEL = `800 10px ${FONT}`, F_VAL = `700 11px ${FONT}`, F_TEMP = `700 13px ${FONT}`;

let on = false, box = null, g = null, btn = null;
let prevVx = 0, prevVz = 0, prevVy = 0, hasPrev = false;
let steps = 0, stepDt = 1 / 120, since = 0;
let latG = 0, lonG = 0, head = 0, count = 0;
const trail = new Float32Array(TRAIL * 2);
let right = null, fwd = null; // THREE.Vector3 dùng lại

function reset() {
  hasPrev = false; steps = 0; since = 0; latG = lonG = 0; head = count = 0;
}

// Gia tốc = hiệu vận tốc thân xe qua đúng số bước vật lý đã chạy, đổi về trục xe rồi lọc mượt.
function sample(car) {
  if (!steps) return;
  const v = car.body.linvel();
  const T = steps * stepDt;
  steps = 0;
  if (hasPrev) {
    const ax = (v.x - prevVx) / T, ay = (v.y - prevVy) / T, az = (v.z - prevVz) / T;
    if (ax * ax + ay * ay + az * az < 3600) { // > 6 g là do dịch chuyển/đặt lại xe, bỏ qua
      const q = car.carGroup.quaternion;
      right.set(1, 0, 0).applyQuaternion(q);
      fwd.set(0, 0, -1).applyQuaternion(q);
      const k = 1 - Math.exp(-T / 0.12);
      latG += ((ax * right.x + ay * right.y + az * right.z) / G - latG) * k;
      lonG += ((ax * fwd.x + ay * fwd.y + az * fwd.z) / G - lonG) * k;
    }
  }
  prevVx = v.x; prevVy = v.y; prevVz = v.z; hasPrev = true;
}

function text(s, x, y, font, color, align = 'left') {
  g.font = font; g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y);
}

function circle(x, y, r, stroke, width) {
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
  g.strokeStyle = stroke; g.lineWidth = width; g.stroke();
}

function drawG() {
  circle(GX, GY, GR, 'rgba(148,163,184,0.55)', 1.2);
  circle(GX, GY, GR / 2, 'rgba(148,163,184,0.28)', 1);
  g.strokeStyle = 'rgba(148,163,184,0.2)';
  g.beginPath(); g.moveTo(GX - GR, GY); g.lineTo(GX + GR, GY); g.moveTo(GX, GY - GR); g.lineTo(GX, GY + GR); g.stroke();
  text('0,5', GX + 3, GY - GR / 2 - 2, F_TINY, '#64748b');
  text('1 g', GX + 3, GY - GR + 10, F_TINY, '#64748b');
  text('LỰC G', 10, 15, F_LABEL, '#38bdf8');
  // Chấm theo hướng người trong xe bị ép: phanh -> lên trên, cua trái -> sang phải.
  let x = -latG, y = lonG;
  const m = Math.hypot(x, y);
  if (m > 1.2) { x *= 1.2 / m; y *= 1.2 / m; }
  trail[head * 2] = GX + x * GR; trail[head * 2 + 1] = GY + y * GR;
  head = (head + 1) % TRAIL;
  if (count < TRAIL) count++;
  g.fillStyle = '#38bdf8';
  for (let i = 0; i < count; i++) {
    const j = (head - count + i + TRAIL) % TRAIL;
    g.globalAlpha = 0.45 * (i + 1) / count;
    g.beginPath(); g.arc(trail[j * 2], trail[j * 2 + 1], 2.4, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;
  g.fillStyle = '#f8fafc';
  g.beginPath(); g.arc(GX + x * GR, GY + y * GR, 4.2, 0, Math.PI * 2); g.fill();
  circle(GX + x * GR, GY + y * GR, 4.2, '#0ea5e9', 1.6);
  text('ngang', 10, 108, F_TINY, '#94a3b8');
  text(Math.abs(latG).toFixed(2), 10, 121, F_VAL, '#e2e8f0');
  text('dọc', W - 10, 108, F_TINY, '#94a3b8', 'right');
  text(Math.abs(lonG).toFixed(2), W - 10, 121, F_VAL, '#e2e8f0', 'right');
}

function drawWheel(car, i) {
  const w = car.wheels[i], C = car.C;
  const left = i % 2 === 0;
  const x = left ? 8 : 100, y = i < 2 ? 130 : 210, bw = 88, bh = 74;
  g.fillStyle = 'rgba(30,41,59,0.72)';
  g.fillRect(x, y, bw, bh);

  // Thanh nén phuộc ở mép ngoài; vạch trắng = đứng yên, đỏ = chạm cao su chặn
  const max = w.staticComp + 0.12;
  const bumpAt = w.staticComp + (w.front ? C.bumpStopJounce : C.bumpStopJounceRear);
  const comp = Math.min(Math.max(w.comp, 0), max);
  const sx = left ? x + 5 : x + bw - 11, top = y + 6, len = bh - 12;
  g.fillStyle = 'rgba(2,6,23,0.8)'; g.fillRect(sx, top, 6, len);
  const fill = (len * comp) / max;
  g.fillStyle = w.comp > bumpAt ? '#fb7185' : '#38bdf8';
  g.fillRect(sx, top + len - fill, 6, fill);
  g.fillStyle = '#f8fafc';
  g.fillRect(sx - 1, top + len - (len * w.staticComp) / max, 8, 1);

  const tx = left ? x + 17 : x + 7;
  text(NAMES[i], tx, y + 15, F_LABEL, w.grounded ? '#cbd5e1' : '#64748b');
  if (w.grounded && w.aqua > 0.1) { // bánh đang nổi trên nước
    g.fillStyle = '#3b82f6';
    g.beginPath(); g.arc(tx + 24, y + 11, 4, 0, Math.PI * 2); g.fill();
    circle(tx + 24, y + 11, 4, '#bfdbfe', 1);
  }

  // Mức dùng độ bám: 100 % = lốp ở đỉnh bám, hơn nữa là trượt
  const s = w.grounded ? Math.hypot((w.kappa || 0) / C.peakSlipRatio, (w.tanA || 0) / (w.ap || 1)) : 0;
  const col = s > 1 ? '#fb7185' : s > 0.7 ? '#facc15' : '#4ade80';
  text('bám', tx, y + 30, F_TINY, '#94a3b8');
  text(w.grounded ? `${Math.min(999, Math.round(s * 100))}%` : 'nhấc', tx + 64, y + 30, F_VAL, w.grounded ? col : '#64748b', 'right');
  g.fillStyle = 'rgba(2,6,23,0.8)'; g.fillRect(tx, y + 35, 64, 6);
  g.fillStyle = col; g.fillRect(tx, y + 35, 64 * Math.min(1, s), 6);

  const t = w.discT === undefined ? 30 : w.discT;
  text('đĩa', tx, y + 64, F_TINY, '#94a3b8');
  text(`${Math.round(t)}°C`, tx + 64, y + 64, F_TEMP, t > 550 ? '#fb7185' : t > 450 ? '#fb923c' : t > 330 ? '#facc15' : '#e2e8f0', 'right');
}

function draw(car) {
  g.clearRect(0, 0, W, H);
  drawG();
  for (let i = 0; i < 4; i++) drawWheel(car, i);
}

function sync() {
  box.classList.toggle('hidden', !on);
  if (!btn) return;
  btn.textContent = `📊 Số liệu lái: ${on ? 'BẬT' : 'TẮT'}`;
  btn.classList.toggle('active', on);
}

registerFeature({
  id: 'telemetry',
  order: 90,
  init(ctx) {
    right = new ctx.THREE.Vector3(); fwd = new ctx.THREE.Vector3();
    box = document.createElement('canvas');
    box.id = 'telemetry';
    box.setAttribute('aria-label', 'Bảng số liệu lái: lực G và trạng thái 4 bánh');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    box.width = W * dpr; box.height = H * dpr;
    g = box.getContext('2d');
    g.scale(dpr, dpr);
    document.body.appendChild(box);
    btn = document.getElementById('btn-telemetry');
    try { on = localStorage.getItem(KEY) === '1'; } catch { /* trình duyệt chặn lưu */ }
    sync();
    btn?.addEventListener('click', () => {
      on = !on;
      try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* bỏ qua */ }
      reset();
      sync();
    });
  },
  fixedStep(dt) {
    if (on) { steps++; stepDt = dt; }
  },
  update(dt, ctx) {
    if (!on || ctx.paused) return;
    const cls = document.body.classList;
    if (ctx.player.active || cls.contains('on-foot') || cls.contains('cinema-mode')) { reset(); return; }
    since += dt;
    if (since < PERIOD) return;
    since %= PERIOD;
    sample(ctx.car);
    draw(ctx.car);
  },
  onVehicleChange() { reset(); },
  dispose() { box?.remove(); },
});
