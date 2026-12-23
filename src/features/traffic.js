// Xe cộ trên phố và trên đèo: nhịp mô phỏng, mật độ theo mức đồ hoạ / giờ / mưa, còi xe.
// ctx.map.traffic = bên đang chạy (phố: ctx.map.trafficNT; đèo Khánh Lê / Hòn Bà / chợ đêm Đà Lạt: dựng khi đi tới lần đầu); ngoài các vùng đó = null.
import * as THREE from 'three';
import { registerFeature } from '../core/features.js';
import { buildRuralTraffic, buildDaLatTraffic } from '../traffic_nt.js';

const LEVEL = { Thap: 0, Vua: 1, Cao: 2, SieuThuc: 3 };
const P = { x: 0, z: 0, yaw: 0, v: 0 };
const f = new THREE.Vector3(), cam = new THREE.Vector3(), cf = new THREE.Vector3();
let hornCar = null, hornMoto = null, lx = null, lz = 0, crash = 0;

// không cho xe hiện ra ngay trong tầm nhìn
const seen = (x, z, d, far, cone, near) => { if (d > far) return false; const dx = x - cam.x, dz = z - cam.z, l = Math.hypot(dx, dz) || 1; return (dx * cf.x + dz * cf.z) / l > cone || d < near; };
const vis = (x, z, d) => seen(x, z, d, 225, 0.55, 60);
const visRural = (x, z, d) => seen(x, z, d, 430, 0.4, 80); // đường núi nhìn được xa hơn (xe vẽ tới 420 m)

const rural = new Map(); // khu núi → giao thông của nó
let level = 1, home = null, dalat = null;

// Chọn bên chạy theo chỗ xe đang đứng; bên cũ xoá hết xe, trả hộp va chạm
function pick(ctx) {
  const city = ctx.map.trafficNT, g = ctx.car.carGroup.position;
  if (!city) return null;
  let T = null;
  if (ctx.missions?.mode === 'timeattack') T = null; // đua tính giờ trên đèo: đường trống
  else if (g.x >= ctx.cityWestLimit) T = city;
  else if (ctx.map.daLat?.contains(g.x, g.z)) T = dalat ||= buildDaLatTraffic(city, ctx.map.daLat);
  else for (const M of ctx.map.mountains || []) if (M.contains(g.x, g.z)) { T = rural.get(M); if (!T) { rural.set(M, T = buildRuralTraffic(city, M)); T.setLevel(level); } break; }
  const old = ctx.map.traffic;
  if (T !== old) {
    old?.reset();
    if (T) T.setLevel(level);
    const fg = city.fleet.group;
    if (T) (T === city ? home : ctx.scene).add(fg);
    fg.visible = !!T;
    ctx.map.traffic = T; lx = null;
  }
  return T;
}

function makeHorn(ac, f1, f2, dur) {
  const n = Math.floor(ac.sampleRate * dur), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0), s = (p) => Math.tanh(Math.sin(p) * 2.2);
  for (let i = 0; i < n; i++) { const t = i / ac.sampleRate, e = Math.min(1, t / 0.012) * Math.min(1, (dur - t) / 0.05); d[i] = (s(t * f1 * 6.283) + s(t * f2 * 6.283)) * 0.32 * e; }
  return b;
}

registerFeature({
  id: 'traffic',
  order: 20,
  init(ctx) {
    const T = ctx.map.trafficNT;
    if (!T) return;
    home = T.fleet.group.parent; ctx.map.traffic = T;
    this.onPresetChange(ctx.gfx.name, ctx);
    this.onVehicleChange(ctx.car, ctx);
  },
  // dọn chỗ TRƯỚC khi đặt xe xuống, kẻo bước vật lý kế tiếp xe rơi trúng đầu xe khác (mỗi xe bọc 1 lần)
  onVehicleChange(car, ctx) {
    if (!ctx.map.trafficNT || car._clearsTraffic) return;
    car._clearsTraffic = true;
    const tp = car.teleport;
    car.teleport = function (x, y, z, ...r) { ctx.map.traffic?.clearAround(x, z, 14); return tp.call(this, x, y, z, ...r); };
  },
  onPresetChange(name, ctx) { level = LEVEL[name] ?? 1; ctx.map.traffic?.setLevel(level); },
  fixedStep(dt, ctx) {
    const T = pick(ctx), g = ctx.car.carGroup.position;
    if (!T) return;
    const jump = lx === null ? 0 : Math.hypot(g.x - lx, g.z - lz);
    if (jump > 90) T.reset(); else if (jump > 1.5) T.clearAround(g.x, g.z, 14); // vừa dịch chuyển hoặc đặt lại xe
    lx = g.x; lz = g.z;
    f.set(0, 0, -1).applyQuaternion(ctx.car.carGroup.quaternion);
    P.x = g.x; P.z = g.z; P.yaw = Math.atan2(f.x, f.z); P.v = ctx.car.speedMS;
    const city = T === ctx.map.trafficNT || T === dalat;
    T.fixedStep(dt, P, T === ctx.map.trafficNT ? ctx.crowd?.crossers : null, city ? vis : visRural);
    if (ctx.car.crashSeq !== undefined && ctx.car.crashSeq !== crash) { crash = ctx.car.crashSeq; T.onPlayerHit(); }
  },
  update(dt, ctx) {
    const T = pick(ctx);
    if (!T) return;
    cam.copy(ctx.camera.position); ctx.camera.getWorldDirection(cf); cf.y = 0; cf.normalize();
    const night = !!ctx.map._isNight, m = ctx.map._timeMode;
    T.setConditions(night ? 0.5 : m === 'dawn' ? 0.8 : m === 'sunset' ? 1.15 : 1, 1 - ctx.weather.rainIntensity);
    T.draw(cam, night || ctx.weather.rainIntensity > 0.5, ctx.time);
    const a = ctx.audio;
    while (T.horns.length) {
      const h = T.horns.pop(), d = Math.hypot(h.x - cam.x, h.z - cam.z);
      if (ctx.paused || !a?.started || !a.ctx || d > 70) continue;
      hornCar ||= makeHorn(a.ctx, 415, 520, 0.42); hornMoto ||= makeHorn(a.ctx, 470, 474, 0.20);
      ctx.sound?.playAt(h.kind === 'scooter' ? hornMoto : hornCar, h.x, h.z, 0.5, { ref: 5, rate: (h.kind === 'bus' || h.kind === 'truck' ? 0.72 : 1) * (0.96 + Math.random() * 0.08) });
    }
  },
});
