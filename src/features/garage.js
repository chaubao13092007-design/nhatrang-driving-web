// Garage: đổi xe lúc đang chơi (phím Tab). Mỗi xe dựng MỘT lần khi được chọn lần đầu rồi giữ lại; xe không dùng bị
// rút khỏi thế giới vật lý và ẩn đi nên đổi qua lại không tạo thêm gì. Đèn pha: 2 đèn chung chuyển cha (số đèn
// trong cảnh không đổi). Việc đổi tham chiếu trong vòng lặp chính do ctx.useVehicle (main.js) làm.
import { registerFeature } from '../core/features.js';
import { VEHICLES } from '../vehicles_db.js';
import { ViosVehicle } from '../physics.js';
import { RealMirrorSystem } from '../mirrors.js';
import { CarCluster } from '../gt_cluster.js';
import { buildPlaceholderVisual } from '../gt_placeholder.js';
import { xeCuaToi } from './career.js';

const KEY = 'vios.car', paintKey = (id) => (id === 'supercar_gt' ? 'gt.paint' : `paint.${id}`);
const entries = new Map(); // id -> { id, spec, car, mirrors, dash, eye, hood, taaBox }
let ctxRef = null, panel = null, busy = false, currentId = 'vios';

const css = `
#garage-panel{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:60;background:rgba(9,14,24,.94);border:1px solid rgba(148,163,184,.3);border-radius:14px;padding:16px;width:min(420px,92vw);color:#e2e8f0;font:14px/1.4 system-ui,sans-serif}
#garage-panel[hidden]{display:none}
#garage-panel h3{margin:0 0 10px;font-size:16px}
#garage-panel h3 small{font-weight:400;color:#94a3b8;font-size:12px;margin-left:8px}
#garage-panel button{display:block;width:100%;text-align:left;margin:6px 0 0;padding:10px 12px;border-radius:10px;border:1px solid rgba(148,163,184,.25);background:#111a2b;color:inherit;font:inherit;cursor:pointer}
#garage-panel button b{display:block;font-size:15px}
#garage-panel button span{color:#94a3b8;font-size:12px}
#garage-panel button[aria-pressed="true"]{border-color:#38bdf8;background:#10283f}
#garage-panel button.pad{outline:3px solid #f59e0b;outline-offset:1px}
#garage-panel button.khoa b{color:#94a3b8}
#garage-panel .so-du{margin:12px 0 0;color:#fbbf24;font-weight:600}
#garage-panel .nang{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
#garage-panel .nang b{font-size:13px}#garage-panel .nang em{font-style:normal;color:#38bdf8;letter-spacing:1px}
#garage-panel .paints{display:flex;gap:10px;margin-top:12px}
#garage-panel .credit{margin:12px 0 0;font-size:11px;color:#64748b}
#garage-panel .credit a{color:#94a3b8}
#garage-panel .paints[hidden]{display:none}
#garage-panel .paints i{width:34px;height:34px;border-radius:50%;border:2px solid rgba(148,163,184,.4);cursor:pointer}
#garage-panel .paints i.on{border-color:#38bdf8;box-shadow:0 0 0 2px rgba(56,189,248,.35)}`;

async function loadVisual(ctx, spec) {
  try {
    const [mats, gltf] = await Promise.all([
      import('../car_materials.js'),
      ctx.map.loadGLB(spec.model),
    ]);
    const { buildSupercarVisual, setPaint } = mats, list = mats[spec.paints || 'SUPERCAR_PAINTS'], PAINT = paintKey(spec.id);
    const vis = buildSupercarVisual(gltf.scene, { THREE: ctx.THREE, paints: list });
    let saved = null;
    try { saved = localStorage.getItem(PAINT); } catch { /* trình duyệt chặn lưu */ }
    vis.paints = { list, current: list.some((p) => p.id === saved) ? saved : list[0].id,
      set(id) { this.current = id; setPaint(vis.root, id); try { localStorage.setItem(PAINT, id); } catch { /* bỏ qua */ } } };
    setPaint(vis.root, vis.paints.current);
    return vis;
  } catch (err) {
    console.warn('[garage] chưa nạp được mô hình siêu xe, dùng thân xe tạm:', err?.message || err);
    return buildPlaceholderVisual(spec.config);
  }
}

async function buildEntry(ctx, id) {
  const spec = VEHICLES[id];
  const vis = await loadVisual(ctx, spec);
  const car = new ViosVehicle(ctx.RAPIER, ctx.world, ctx.scene, spec.config);
  car.specId = id;
  car.road = ctx.road;
  car.attachVisual(vis);
  car.setActive(false);
  if (vis.dims.screen) car.screenFace = { ...vis.dims.screen, zMin: vis.dims.zMin };
  const eye = vis.eyeModel || spec.eyeModel;
  const mirrors = new RealMirrorSystem(ctx.renderer, ctx.scene, car, { eyeModel: eye, glass: {
    left: vis.mirrorGlass?.L, right: vis.mirrorGlass?.R, center: vis.mirrorGlass?.C }, clip: spec.mirrorClip });
  const dash = new CarCluster(car, vis.dims.cluster);
  const b = spec.body, H = car.comHeightOffset;
  const taaBox = new ctx.THREE.Box3(new ctx.THREE.Vector3(-b.halfW, 0.04 - H, -b.halfL), new ctx.THREE.Vector3(b.halfW, b.height - H, b.halfL));
  return { id, spec, car, mirrors, dash, eye, hood: spec.hoodCam, taaBox, name: spec.name, paints: vis.paints };
}

async function select(id, { boot = false } = {}) {
  const ctx = ctxRef;
  if (busy || id === currentId || !VEHICLES[id]) return false;
  if (!xeCuaToi.co(id)) { if (!boot) ctx.hud.showToast('Xe này chưa mua'); return false; }
  const old = ctx.car;
  if (ctx.player?.active) { ctx.hud.showToast('Lên xe đã rồi mới đổi xe (phím P)'); return false; }
  if (!boot && Math.abs(old.speedMS) > 2) { ctx.hud.showToast('Dừng hẳn xe rồi mới đổi xe'); return false; }
  busy = true;
  try {
    let e = entries.get(id);
    if (!e) {
      if (!boot) ctx.hud.showToast(`Đang đưa ${VEHICLES[id].name} ra…`, 8000);
      e = await buildEntry(ctx, id);
      entries.set(id, e);
    }
    const car = e.car, prev = ctx.car;
    const p = prev.body.translation(), q = prev.body.rotation();
    const yaw = 2 * Math.atan2(q.y, q.w) * 180 / Math.PI;
    for (const k of ['headlightsOn', 'highBeam', 'tcs', 'abs', 'ctl']) car[k] = prev[k];
    prev.hazard = false; prev.turnSignal = 0;
    car.takeHeadlights(prev);
    prev.setActive(false);
    car.setActive(true);
    car.teleport(p.x, p.y - prev.comHeightOffset + car.comHeightOffset + 0.05, p.z, yaw);
    car.parkingBrake = true;
    currentId = id;
    ctx.useVehicle(e);
    try { localStorage.setItem(KEY, id); } catch { /* trình duyệt chặn lưu */ }
    // biên dịch vật liệu của xe mới ngay (tránh khựng lúc nhìn vào khoang lái)
    if (!e.compiled) {
      e.compiled = true;
      try { await ctx.renderer.compileAsync(car.carGroup, ctx.camera, ctx.scene); } catch { /* biên dịch muộn cũng được */ }
    }
    if (!boot) ctx.hud.showToast(`Đang lái ${e.name} — nhả phanh tay (Space) để đi`, 3200);
    refresh();
    return true;
  } catch (err) {
    console.error('[garage] không đổi được xe:', err);
    ctx.hud.showToast('Không đổi được xe (xem console)');
    return false;
  } finally {
    busy = false;
  }
}

function refresh() {
  for (const b of panel.querySelectorAll('button')) {
    b.setAttribute('aria-pressed', String(b.dataset.car === currentId));
    const id = b.dataset.car, k = b.dataset.nang;
    if (id) { const co = xeCuaToi.co(id); b.classList.toggle('khoa', !co); b.lastChild.textContent = co ? VEHICLES[id].desc : `${b.dataset.hoi ? 'Bấm lần nữa để mua' : '🔒'} ${xeCuaToi.gia(id)} · ${VEHICLES[id].desc}`; }
    if (k) { const m = xeCuaToi.muc(k); b.innerHTML = `<b>${xeCuaToi.NANG[k][0]} <em>${'●'.repeat(m)}${'○'.repeat(3 - m)}</em></b><span>${xeCuaToi.giaNang(k)}</span>`; }
  }
  panel.querySelector('.so-du').textContent = `Đang có ${xeCuaToi.soDu()}`;
  // ô màu sơn: chỉ xe nào có bảng màu mới hiện
  const row = panel.querySelector('.paints'), P = entries.get(currentId)?.paints;
  row.hidden = !P; row.replaceChildren();
  if (P) for (const p of P.list) {
    const s = document.createElement('i');
    s.title = p.name; s.role = 'button';
    s.style.background = '#' + p.color.toString(16).padStart(6, '0');
    s.className = p.id === P.current ? 'on' : '';
    s.addEventListener('click', () => { P.set(p.id); refresh(); });
    row.append(s);
  }
}

function buildPanel(ctx) {
  const st = document.createElement('style');
  st.textContent = css;
  document.head.append(st);
  panel = document.createElement('div');
  panel.id = 'garage-panel';
  panel.hidden = true;
  panel.innerHTML = '<h3>Chọn xe<small>Tab / Esc để đóng · tay cầm: D-pad, A chọn, B đóng</small></h3>';
  for (const [id, spec] of Object.entries(VEHICLES)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.tabIndex = -1;
    b.dataset.car = id;
    const name = document.createElement('b'), desc = document.createElement('span');
    name.textContent = id === 'vios' ? 'Toyota Vios 1.5E MT' : spec.name;
    desc.textContent = spec.desc;
    b.append(name, desc);
    b.addEventListener('click', async () => { b.blur(); if (!xeCuaToi.co(id)) { if (!b.dataset.hoi) { b.dataset.hoi = 1; setTimeout(() => { delete b.dataset.hoi; refresh(); }, 4000); refresh(); return; } delete b.dataset.hoi; const duoc = xeCuaToi.mua(id); refresh(); if (!duoc) return; } if (id === currentId || await select(id)) panel.hidden = true; });
    panel.append(b);
  }
  const nang = document.createElement('div'); nang.className = 'nang';
  for (const k of Object.keys(xeCuaToi.NANG)) { const b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1; b.dataset.nang = k; b.title = 'Nâng cấp cho xe đang lái'; b.addEventListener('click', () => { b.blur(); xeCuaToi.nang(k); refresh(); }); nang.append(b); }
  const du = document.createElement('p'); du.className = 'so-du';
  panel.append(du, nang);
  const wash = document.createElement('button');
  wash.type = 'button'; wash.tabIndex = -1; wash.className = 'wash';
  wash.innerHTML = '<b>🧽 Rửa xe</b><span>Sạch bùn đất bám trên vỏ xe đang lái</span>';
  wash.addEventListener('click', () => { wash.blur(); ctx.bodyDirt?.wash(); });
  panel.append(wash);
  const row = document.createElement('div');
  row.className = 'paints';
  panel.append(row);
  const cr = document.createElement('p'); // CC BY 4.0 bắt buộc ghi công ngay trong game
  cr.className = 'credit';
  cr.innerHTML = 'GT Flat-6 dựng từ <a href="https://sketchfab.com/3d-models/fictional-supercar-v12-goblin-0a20e49ad5774d778567cb5c3f345786" target="_blank" rel="noopener">Fictional supercar – V12 Goblin</a> © ollitei; vô lăng từ <a href="https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept" target="_blank" rel="noopener">CarConcept</a> © 2024 Darmstadt Graphics Group GmbH, Eric Chadwick; GT V8 dựng từ <a href="https://sketchfab.com/3d-models/generic-sport-coupe-car-820a13c4831c41959ce75e6c2014e882" target="_blank" rel="noopener">Generic Sport Coupé Car</a> © MMC Works; tất cả theo <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>, đã chỉnh sửa.';
  panel.append(cr);
  for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'wheel']) panel.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  document.body.append(panel);
  refresh();
}

registerFeature({
  id: 'garage',
  order: 95, // sau các tính năng khác: khi khôi phục xe đã chọn thì chúng đều nghe được onVehicleChange
  init(ctx) {
    ctxRef = ctx;
    const car = ctx.car;
    car.specId = 'vios';
    entries.set('vios', {
      id: 'vios', spec: ctx.spec, car, mirrors: ctx.mirrors, dash: ctx.dash, eye: ctx.spec.eyeModel, hood: [0, 1.06, -1.18],
      taaBox: new ctx.THREE.Box3(new ctx.THREE.Vector3(-1.02, 0.04 - car.comHeightOffset, -2.3), new ctx.THREE.Vector3(1.02, 1.56 - car.comHeightOffset, 2.3)),
      name: 'Toyota Vios', compiled: true,
    });
    buildPanel(ctx);
    ctx.keymap.on('garage', () => { panel.hidden = !panel.hidden; if (!panel.hidden) refresh(); });
    window.addEventListener('keydown', (e) => { if (e.code === 'Escape') panel.hidden = true; });
    // tay cầm: D-pad ↑↓ chọn xe, ←→ đổi màu sơn, A lấy xe, B đóng
    let at = 0;
    const btns = [...panel.querySelectorAll('button')], mark = () => btns.forEach((b, i) => b.classList.toggle('pad', !panel.hidden && !!ctx.gamepad?.connected && i === at));
    const nav = (i) => {
      if (i === 3) return;
      if (i === 1) panel.hidden = true;
      else if (i === 0) btns[at].click();
      else if (i === 12 || i === 13) { at = (at + (i === 12 ? btns.length - 1 : 1)) % btns.length; mark(); }
      else { const P = entries.get(currentId)?.paints; if (P) { const k = P.list.findIndex((p) => p.id === P.current); P.set(P.list[(k + (i === 14 ? P.list.length - 1 : 1)) % P.list.length].id); refresh(); } }
    };
    new MutationObserver(() => { if (!panel.hidden) at = Math.max(0, btns.findIndex((b) => b.dataset.car === currentId)); if (ctx.gamepad) ctx.gamepad.menu = panel.hidden ? null : nav; mark(); }).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
    ctx.garage = {
      select, get current() { return currentId; }, entries,
      // gọi 1 lần sau khi mọi tính năng đã sẵn sàng: lấy lại xe đã chọn lần trước
      async restore() {
        let id = null;
        try { id = localStorage.getItem(KEY); } catch { /* chưa lưu hoặc bị chặn */ }
        if (id && id !== currentId) await select(id, { boot: true });
      },
    };
  },
});
