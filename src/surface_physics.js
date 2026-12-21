// =====================================================================================
// [PHASE 3] MẶT ĐƯỜNG VẬT LÝ — surface_physics.js
// -------------------------------------------------------------------------------------
// Thêm "cảm giác mặt đường" cho xe trong physics.js, theo đúng 3 điều kiện của MASTER_PLAN v3.1 (mục 0.3 & Phase 3):
//  (a) Cú dằn rời rạc CHỈ ở nơi nhìn thấy có vật thật: mỗi vật (nắp cống, khe co giãn cầu, gờ giảm tốc sơn nổi, đường
//      sỏi...) phải được đăng ký kèm tên mesh đang vẽ nó (`source`). Không có vật đăng ký thì độ cao mặt đường cộng thêm
//      đúng bằng 0 → nhựa phẳng vẫn phẳng, không có "ổ gà tàng hình".
//  (b) Công tắc BẬT/TẮT (`Mặt đường vật lý` trong bảng Tiện ích, nhớ qua localStorage). TẮT thì physics.js chạy đúng
//      đường code cũ, từng phép tính như trước Phase 3.
//  (c) KHÔNG sửa bất kỳ số nào trong VIOS_CONFIG: mọi hằng số của mặt đường nằm ở SURFACE_DEFAULTS bên dưới
//      (xe khác có thể ghi đè qua spec.surface).
//
// Mỗi bước vật lý 120 Hz, khi công tắc BẬT, physics.js hỏi file này 4 việc:
//  1. heightAt(x, z)      độ cao cộng thêm (m) vào mặt đường dưới từng điểm dò của bánh (nắp cống trũng −1 cm...)
//  2. classifyWheel(...)  bánh này đang ở loại mặt gì: nhựa khô/ướt, vũng nước (bao sâu), cát, sỏi
//                         → hệ số bám riêng từng bánh, cản lăn riêng từng bánh, lực cản nước
//  3. brakeFade(w)        phanh nóng quá thì yếu đi (đổ đèo rà phanh lâu)
//  4. updateThermal(...)  cập nhật nhiệt đĩa phanh / lốp sau bước tính
// =====================================================================================

// ---------------------------------------------------------------- hằng số (KHÔNG thuộc VIOS_CONFIG)
export const SURFACE_DEFAULTS = Object.freeze({
  // Vũng nước (trượt nước từng bánh)
  hydroStartKmh: 65, // dưới tốc độ này lốp còn rẽ nước kịp (rãnh lốp thoát nước)
  hydroFullKmh: 115, // tới tốc độ này lốp nổi hẳn trên vũng sâu
  hydroMaxLoss: 0.8, // vũng sâu nhất + nhanh nhất: lốp chỉ còn 20% độ bám
  waterDragK: 0.85, // N/(m/s)² lực cản nước mỗi bánh ở vũng sâu nhất (~420 N ở 80 km/h)
  waterDragMax: 900, // N
  scrubRadius: 0.035, // m, cánh tay đòn quanh trụ lái: lực cản nước kéo bánh về phía vũng → vô lăng lệch
  puddleMinWet: 0.2, // độ ướt thời tiết (0..1) mới bắt đầu đọng vũng
  // Cát / sỏi (giữ đúng số cát cũ của physics.js để cát khi BẬT và TẮT giống nhau nếu cả 4 bánh trong cát)
  sandGrip: 0.56,
  sandRoll: 4.2,
  // Nhiệt phanh (đĩa trước thông gió, sau tang trống — Vios E)
  brakeAmbientC: 30,
  brakeHeatCapF: 2100, // J/K mỗi đĩa trước thông gió (~4,5 kg gang)
  brakeHeatCapR: 1900, // J/K mỗi trống sau
  brakeCoolBaseF: 2.0, // W/K đứng yên (ước tính)
  brakeCoolPerMsF: 0.32, // W/K thêm mỗi m/s (gió lùa qua đĩa; ước tính)
  brakeCoolBaseR: 1.5,
  brakeCoolPerMsR: 0.22,
  brakeRadArea: 0.07, // m² mặt toả nhiệt bức xạ
  brakeEmissivity: 0.55,
  // Ngưỡng mờ phanh theo má phanh zin (NAO / low-metallic) của xe phổ thông:
  //  - má phanh đường phố "khá ổn định tới khoảng 600–700 °F" (≈ 315–370 °C), quá mức đó mờ phanh và mòn nhanh
  //    (Brake & Front End, "Brake Fade (Pads Overheat)");
  //  - luận văn Chalmers 2012:38 (mô phỏng nhiệt phanh Volvo, thử SimAlp đổ đèo): mòn má tăng mạnh trên ~320 °C,
  //    hệ số ma sát đạt đỉnh quanh ~400 °C rồi giảm;
  //  - đĩa trước khi đổ đèo dài không dùng phanh động cơ có thể vượt 1000 °F (≈ 540 °C) (Brake & Front End,
  //    "What Goes Up Must Come Down").
  // Bộ đo headless (10% dốc, 60 km/h, số N, chỉ rà phanh) cho đĩa trước ~5 kW, tới 350 °C sau ~3,4 phút
  // (xuống ~340 m) và tiến về ~570 °C — khớp các số trên, nên GIỮ tốc độ nóng/nguội, chỉ hạ ngưỡng mờ.
  brakeFadeStartC: 350, // bắt đầu yếu phanh (trước đây 450 °C — cao hơn má phanh zin chịu được)
  brakeFadeFullC: 650,
  brakeFadeMin: 0.6, // nóng nhất còn 60% lực phanh
  brakeGlowStartC: 525, // điểm Draper: sắt bắt đầu đỏ mờ thấy được trong tối (trước đây 420 °C)
  brakeGlowFullC: 750,
  // Nhiệt lốp (chỉ để XEM trên Mini Telemetry, không đổi độ bám)
  tyreAmbientC: 32,
  tyreHeatCap: 6000, // J/K lớp mặt lốp
  tyreHeatShare: 0.04,
  tyreCoolBase: 4,
  tyreCoolPerMs: 0.5,
});

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/**
 * Hệ số bám / cản lăn của mặt NHỰA theo độ ướt thời tiết (0..1). Phải giữ ĐÚNG từng phép tính như nhánh
 * "không phải cát" trong SimVehicle.step() của physics.js (test/physics kiểm tra hai bên khớp nhau).
 */
export function asphaltWetFactor(wetness) {
  const wet = clamp(wetness || 0, 0, 1);
  return clamp((wet - 0.35) / 0.65, 0, 1);
}
export const asphaltGripMult = (wetFactor) => 1.0 - 0.28 * wetFactor;
export const asphaltRollMult = (wetFactor) => 1.0 + 0.18 * wetFactor;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------- vũng nước: CHÍNH hàm của shader mặt đường city_nt.js
// Chép từng phép tính rdHash/rdNoise/_pBase/_rdPuddle của shader (GLSL float 32 bit → Math.fround từng bước) để chỗ
// bánh xe "thấy" vũng nước trùng với chỗ mắt người chơi thấy vũng nước trên đường Nha Trang.
const f = Math.fround;
const fract = (x) => f(x - Math.floor(x));
function rdHash(px, py) {
  let x = fract(f(px * f(0.1031)));
  let y = fract(f(py * f(0.1031)));
  let z = fract(f(px * f(0.1031)));
  const d = f(f(f(x * f(y + f(33.33))) + f(y * f(z + f(33.33)))) + f(z * f(x + f(33.33))));
  x = f(x + d); y = f(y + d); z = f(z + d);
  return fract(f(f(x + y) * z));
}
function rdNoise(px, py) {
  const ix = Math.floor(px), iy = Math.floor(py);
  const fx = f(px - ix), fy = f(py - iy);
  const ux = f(f(fx * fx) * f(3 - f(2 * fx)));
  const uy = f(f(fy * fy) * f(3 - f(2 * fy)));
  const a = rdHash(ix, iy), b = rdHash(ix + 1, iy), c = rdHash(ix, iy + 1), d = rdHash(ix + 1, iy + 1);
  const m0 = f(a + f(f(b - a) * ux));
  const m1 = f(c + f(f(d - c) * ux));
  return f(m0 + f(f(m1 - m0) * uy));
}
function glslSmooth(e0, e1, x) {
  const t = clamp(f(f(x - e0) / f(e1 - e0)), 0, 1);
  return f(f(t * t) * f(3 - f(2 * t)));
}
/** 0..1: độ "vũng" tại (x, z) thế giới, giống _rdPuddle của shader (chưa nhân độ ướt, bỏ phần mờ theo khoảng cách camera). */
export function puddleMask(x, z) {
  x = f(x); z = f(z);
  const n1 = rdNoise(f(f(x * f(0.052)) + f(1.4)), f(f(z * f(0.052)) - f(0.8)));
  const n2 = rdNoise(f(f(x * f(0.16)) + f(3.1)), f(f(z * f(0.16)) - f(1.7)));
  const n3 = rdNoise(f(x * f(0.44)), f(z * f(0.44)));
  const pBase = f(f(f(n1 * f(0.62)) + f(n2 * f(0.28))) + f(n3 * f(0.10)));
  return glslSmooth(f(0.47), f(0.66), pBase);
}

// ---------------------------------------------------------------- vật thể mặt đường (điều kiện a)
// Mỗi vật: { type, x, z, yaw, w, l, height, source, ... }  (m; yaw quanh trục đứng như THREE: 0 = dài theo trục z)
//  - 'grate'  nắp cống/song chắn rác: trũng `height` âm (vd −0,010), mép vát `edge`
//  - 'strip'  khe co giãn cầu (âm) hoặc gờ giảm tốc sơn nổi (dương), mép vát `edge`
//  - 'gravel' vùng sỏi/đất: mấp mô ±`amp` m theo nhiễu, kèm `grip`, `roll`
const CELL = 4;
const grid = new Map();
const features = [];
let featureSeq = 0;
const puddleColliders = new Set(); // handle Rapier của mặt đường có shader vũng nước (city_nt.js)
let puddleOverride = null; // chỉ dùng cho bộ đo headless

function cellKey(ix, iz) { return ix * 73856093 ^ iz * 19349663; }

/** Đăng ký một vật mặt đường. BẮT BUỘC có `source` = mesh nhìn thấy được đang vẽ vật đó. Trả về id để gỡ. */
export function registerRoadFeature(def) {
  if (!def || typeof def.source !== 'string' || !def.source.trim()) {
    throw new Error('[surface_physics] Vật mặt đường phải có `source` (mesh nhìn thấy được) — không tạo cú dằn tàng hình');
  }
  if (!['grate', 'strip', 'gravel'].includes(def.type)) throw new Error(`[surface_physics] type lạ: ${def.type}`);
  for (const k of ['x', 'z', 'w', 'l']) if (!Number.isFinite(def[k])) throw new Error(`[surface_physics] thiếu số ${k}`);
  const yaw = def.yaw || 0;
  const ft = {
    id: ++featureSeq,
    type: def.type, source: def.source,
    x: def.x, z: def.z, cos: Math.cos(yaw), sin: Math.sin(yaw),
    hw: def.w * 0.5, hl: def.l * 0.5,
    height: def.height ?? (def.type === 'grate' ? -0.010 : 0),
    edge: def.edge ?? (def.type === 'gravel' ? 1.0 : 0.03),
    amp: def.amp ?? 0.035,
    grip: def.grip ?? 0.72,
    roll: def.roll ?? 2.2,
    cells: [],
  };
  if (ft.type !== 'gravel' && Math.abs(ft.height) > 0.06) throw new Error('[surface_physics] Cao/sâu quá 6 cm: dựng hình va chạm thật thay vì cú dằn');
  const r = Math.hypot(ft.hw, ft.hl);
  for (let ix = Math.floor((ft.x - r) / CELL); ix <= Math.floor((ft.x + r) / CELL); ix++) {
    for (let iz = Math.floor((ft.z - r) / CELL); iz <= Math.floor((ft.z + r) / CELL); iz++) {
      const k = cellKey(ix, iz);
      let list = grid.get(k);
      if (!list) grid.set(k, (list = []));
      list.push(ft);
      ft.cells.push(k);
    }
  }
  features.push(ft);
  return ft.id;
}

export function unregisterRoadFeature(id) {
  const i = features.findIndex((ft) => ft.id === id);
  if (i < 0) return false;
  const ft = features[i];
  for (const k of ft.cells) {
    const list = grid.get(k);
    if (!list) continue;
    const j = list.indexOf(ft);
    if (j >= 0) list.splice(j, 1);
    if (!list.length) grid.delete(k);
  }
  features.splice(i, 1);
  return true;
}

export function clearRoadFeatures() {
  features.length = 0;
  grid.clear();
}

export function listRoadFeatures() {
  return features.map((ft) => ({ id: ft.id, type: ft.type, x: ft.x, z: ft.z, source: ft.source }));
}

/** city_nt.js gọi khi tạo/gỡ va chạm mặt đường có shader vũng nước. */
export function markPuddleCollider(collider) { if (collider) puddleColliders.add(collider.handle); }
export function unmarkPuddleCollider(collider) { if (collider) puddleColliders.delete(collider.handle); }
/** Chỉ cho bộ đo headless: thay hàm vũng nước + coi mọi mặt là đường có vũng (null để trả lại). */
export function setPuddleOverride(fn) { puddleOverride = fn; }

function localOf(ft, x, z) {
  const dx = x - ft.x, dz = z - ft.z;
  // trục l theo hướng yaw (như THREE rotation.y: z cục bộ quay sang), trục w vuông góc
  const u = dx * ft.cos - dz * ft.sin; // ngang (w)
  const v = dx * ft.sin + dz * ft.cos; // dọc (l)
  return [u, v];
}

function gravelNoise(x, z) {
  // hai lớp nhiễu giá trị (dùng lại rdNoise) → −1..1, bước sóng ~0,6 m và ~0,25 m
  return (rdNoise(x * 1.6, z * 1.6) - 0.5) * 1.4 + (rdNoise(x * 4.1 + 7.3, z * 4.1 - 2.9) - 0.5) * 0.6;
}

/** Độ cao cộng thêm (m) của mặt đường tại (x, z): 0 tuyệt đối nếu không có vật đăng ký ở đó. */
export function heightAt(x, z) {
  const list = grid.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
  if (!list) return 0;
  let h = 0;
  for (let i = 0; i < list.length; i++) {
    const ft = list[i];
    const [u, v] = localOf(ft, x, z);
    const du = ft.hw - Math.abs(u), dv = ft.hl - Math.abs(v);
    if (du <= 0 || dv <= 0) continue;
    const e = smooth(0, ft.edge, Math.min(du, dv));
    if (ft.type === 'gravel') h += ft.amp * gravelNoise(x, z) * e;
    else h += ft.height * e;
  }
  return h;
}

function gravelAt(x, z) {
  const list = grid.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
  if (!list) return null;
  for (let i = 0; i < list.length; i++) {
    const ft = list[i];
    if (ft.type !== 'gravel') continue;
    const [u, v] = localOf(ft, x, z);
    if (Math.abs(u) < ft.hw && Math.abs(v) < ft.hl) return ft;
  }
  return null;
}

// ---------------------------------------------------------------- công tắc (điều kiện b)
const LS_KEY = 'nt_surface_physics';
let globalEnabled = true;
try {
  const v = globalThis.localStorage?.getItem(LS_KEY);
  if (v === '0') globalEnabled = false;
} catch { /* không có localStorage (headless) */ }
const listeners = new Set();
export function isSurfacePhysicsEnabled() { return globalEnabled; }
export function setSurfacePhysicsEnabled(on) {
  globalEnabled = !!on;
  try { globalThis.localStorage?.setItem(LS_KEY, globalEnabled ? '1' : '0'); } catch { /* bỏ qua */ }
  for (const fn of listeners) fn(globalEnabled);
}
export function onSurfacePhysicsChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// ---------------------------------------------------------------- trạng thái riêng mỗi xe
export class SurfacePhysics {
  /** @param car SimVehicle; @param cfg ghi đè SURFACE_DEFAULTS (spec.surface) */
  constructor(car, cfg = null) {
    this.car = car;
    this.cfg = cfg ? Object.freeze({ ...SURFACE_DEFAULTS, ...cfg }) : SURFACE_DEFAULTS;
    this.local = null; // null = theo công tắc chung; true/false = ép riêng xe này (bộ đo)
    for (const w of car.wheels) {
      w.brakeTemp = this.cfg.brakeAmbientC;
      w.tyreTemp = this.cfg.tyreAmbientC;
      w.water = 0; w.sGrip = 1; w.sRoll = 1; w.sKind = 'asphalt'; w.waterDrag = 0; w.hydro = 0;
    }
    this.brakeGlow = 0;
    this.maxBrakeTemp = this.cfg.brakeAmbientC;
  }

  get enabled() { return this.local === null ? globalEnabled : this.local; }

  /** Đầu mỗi bước: đọc thời tiết. env.puddleScale = 0 khi đồ hoạ không vẽ vũng nước (đồ hoạ Thấp) → không có vũng. */
  beginStep(env) {
    const wet = clamp(env?.wetness || 0, 0, 1);
    this.water = clamp((wet - this.cfg.puddleMinWet) / (1 - this.cfg.puddleMinWet), 0, 1) * clamp(env?.puddleScale ?? 1, 0, 1);
    this.sandAt = typeof env?.sandAt === 'function' ? env.sandAt : null;
    this.envSand = env?.surface === 'sand';
    // Độ bám / cản lăn của NHỰA theo mưa (cùng công thức physics.js dùng khi xe không ở trên cát).
    // Cần khi tâm xe ở trên cát (physics.js đưa hệ số cát) mà một bánh vẫn còn trên nhựa ướt.
    const wf = asphaltWetFactor(env?.wetness);
    this.asphaltGrip = asphaltGripMult(wf);
    this.asphaltRoll = asphaltRollMult(wf);
  }

  /**
   * Loại mặt đường dưới một bánh (sau khi dò tia). Ghi vào w: sGrip, sRoll, water, hydro, waterDrag, sKind.
   * baseGrip/baseRoll = hệ số chung theo thời tiết của physics.js (giống hệt đường cũ khi không có gì đặc biệt).
   */
  classifyWheel(w, hit, baseGrip, baseRoll, speedMS) {
    const c = this.cfg;
    w.sGrip = baseGrip; w.sRoll = baseRoll; w.water = 0; w.hydro = 0; w.waterDrag = 0;
    w.sKind = baseGrip < 1 ? 'wet' : 'asphalt';
    if (!w.hitPoint) return;
    const x = w.hitPoint.x, z = w.hitPoint.z;
    // cát: từng bánh (main.js đưa hàm sandAt cùng công thức bờ cát cũ); không có hàm thì theo cả xe như cũ
    const inSand = this.sandAt ? this.sandAt(x, w.hitPoint.y, z) : this.envSand;
    if (inSand) { w.sGrip = c.sandGrip; w.sRoll = c.sandRoll; w.sKind = 'sand'; return; }
    if (this.sandAt && this.envSand) { // xe "trong cát" theo tâm xe nhưng bánh này còn trên nhựa: lấy độ bám nhựa ĐÚNG theo mưa
      w.sGrip = this.asphaltGrip; w.sRoll = this.asphaltRoll; w.sKind = this.asphaltGrip < 1 ? 'wet' : 'asphalt';
    }
    const gv = features.length ? gravelAt(x, z) : null;
    if (gv) { w.sGrip *= gv.grip; w.sRoll *= gv.roll; w.sKind = 'gravel'; }
    // vũng nước: chỉ trên mặt đường có shader vũng (hoặc bộ đo ép), khi trời đủ ướt
    if (this.water > 0 && hit && hit.collider && (puddleOverride || puddleColliders.has(hit.collider.handle))) {
      const pm = puddleOverride ? puddleOverride(x, z) : puddleMask(x, z);
      const depth = pm * this.water;
      if (depth > 0.01) {
        const kmh = Math.abs(speedMS) * 3.6;
        w.water = depth;
        w.hydro = depth * smooth(c.hydroStartKmh, c.hydroFullKmh, kmh) * c.hydroMaxLoss;
        w.sGrip *= 1 - w.hydro;
        const v = Math.abs(speedMS); // tốc độ xe (m/s): nước cản tỉ lệ v²
        w.waterDrag = Math.min(c.waterDragMax, c.waterDragK * depth * v * v);
        w.sKind = 'puddle';
      }
    }
  }

  /** Hệ số lực phanh do nóng (1 = bình thường). */
  brakeFade(w) {
    const c = this.cfg;
    if (w.brakeTemp <= c.brakeFadeStartC) return 1;
    return 1 - (1 - c.brakeFadeMin) * smooth(c.brakeFadeStartC, c.brakeFadeFullC, w.brakeTemp);
  }

  /** Sau khi cập nhật vòng quay bánh: nhiệt phanh (vào: công phanh trên đĩa; ra: gió + bức xạ) và nhiệt lốp. */
  updateThermal(dt, speedMS) {
    const c = this.cfg;
    const v = Math.abs(speedMS);
    let maxT = 0, glow = 0;
    for (const w of this.car.wheels) {
      const front = w.front;
      const capJ = front ? c.brakeHeatCapF : c.brakeHeatCapR;
      const hA = (front ? c.brakeCoolBaseF : c.brakeCoolBaseR) + (front ? c.brakeCoolPerMsF : c.brakeCoolPerMsR) * v;
      // bánh bó cứng (ω = 0) thì công ma sát nằm ở mặt lốp, không ở đĩa
      const pIn = Math.abs((w.brakeTUsed || 0) * w.omega);
      const Tk = w.brakeTemp + 273.15, Ta = c.brakeAmbientC + 273.15;
      const pRad = c.brakeEmissivity * 5.670e-8 * c.brakeRadArea * (Tk * Tk * Tk * Tk - Ta * Ta * Ta * Ta);
      w.brakeTemp += (dt * (pIn - hA * (w.brakeTemp - c.brakeAmbientC) - pRad)) / capJ;
      if (w.brakeTemp < c.brakeAmbientC) w.brakeTemp = c.brakeAmbientC;
      maxT = Math.max(maxT, w.brakeTemp);
      w.brakeGlow = smooth(c.brakeGlowStartC, c.brakeGlowFullC, w.brakeTemp);
      glow = Math.max(glow, w.brakeGlow);
      // lốp: công trượt (lực × vận tốc trượt) một phần vào mặt lốp; chỉ hiển thị
      const pSlip = w.grounded ? Math.abs((w.fxLast || 0) * ((w.omega * this.car.C.wheelRadius) - (w.vx || 0))) + Math.abs((w.lastFy || 0) * (w.vy || 0)) : 0;
      const hT = c.tyreCoolBase + c.tyreCoolPerMs * v;
      const pRoll = 0.3 * 0.011 * Math.abs(w.fz || 0) * v; // ~30% công cản lăn làm nóng mặt lốp
      w.tyreTemp += (dt * (pSlip * c.tyreHeatShare + pRoll - hT * (w.tyreTemp - c.tyreAmbientC))) / c.tyreHeatCap;
      if (w.tyreTemp < c.tyreAmbientC) w.tyreTemp = c.tyreAmbientC;
    }
    this.maxBrakeTemp = maxT;
    this.brakeGlow = glow;
  }
}
