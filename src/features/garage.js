// Garage: đổi xe lúc đang chơi (phím Tab). Mỗi xe dựng MỘT lần khi được chọn lần đầu rồi giữ lại; xe không dùng bị
// rút khỏi thế giới vật lý và ẩn đi nên đổi qua lại không tạo thêm gì. Đèn pha: 2 đèn chung chuyển cha (số đèn
// trong cảnh không đổi). Việc đổi tham chiếu trong vòng lặp chính do ctx.useVehicle (main.js) làm.
import { registerFeature } from '../core/features.js';
import { VEHICLES } from '../vehicles_db.js';
import { ViosVehicle } from '../physics.js';
import { RealMirrorSystem } from '../mirrors.js';
import { CarCluster } from '../gt_cluster.js';
import { buildPlaceholderVisual } from '../gt_placeholder.js';

const KEY = 'vios.car';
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
#garage-panel button[aria-pressed="true"]{border-color:#38bdf8;background:#10283f}`;

async function loadVisual(ctx, spec) {
  try {
    const [{ buildSupercarVisual }, gltf] = await Promise.all([
      import('../car_materials.js'),
      ctx.map.loadGLB(spec.model),
    ]);
    return buildSupercarVisual(gltf.scene, { THREE: ctx.THREE });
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
  const eye = vis.eyeModel || spec.eyeModel;
  const mirrors = new RealMirrorSystem(ctx.renderer, ctx.scene, car, { eyeModel: eye, glass: {
    left: vis.mirrorGlass?.L, right: vis.mirrorGlass?.R, center: vis.mirrorGlass?.C } });
  const dash = new CarCluster(car, vis.dims.cluster);
  const b = spec.body, H = car.comHeightOffset;
  const taaBox = new ctx.THREE.Box3(new ctx.THREE.Vector3(-b.halfW, 0.04 - H, -b.halfL), new ctx.THREE.Vector3(b.halfW, b.height - H, b.halfL));
  return { id, spec, car, mirrors, dash, eye, hood: spec.hoodCam, taaBox, name: spec.name };
}

async function select(id, { boot = false } = {}) {
  const ctx = ctxRef;
  if (busy || id === currentId || !VEHICLES[id]) return false;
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
  for (const b of panel.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.car === currentId));
}

function buildPanel(ctx) {
  const st = document.createElement('style');
  st.textContent = css;
  document.head.append(st);
  panel = document.createElement('div');
  panel.id = 'garage-panel';
  panel.hidden = true;
  panel.innerHTML = '<h3>Chọn xe<small>Tab / Esc để đóng</small></h3>';
  for (const [id, spec] of Object.entries(VEHICLES)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.tabIndex = -1;
    b.dataset.car = id;
    const name = document.createElement('b'), desc = document.createElement('span');
    name.textContent = id === 'vios' ? 'Toyota Vios 1.5E MT' : spec.name;
    desc.textContent = spec.desc;
    b.append(name, desc);
    b.addEventListener('click', async () => { b.blur(); if (id === currentId || await select(id)) panel.hidden = true; });
    panel.append(b);
  }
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
    ctx.keymap.on('garage', () => { panel.hidden = !panel.hidden; });
    window.addEventListener('keydown', (e) => { if (e.code === 'Escape') panel.hidden = true; });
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
