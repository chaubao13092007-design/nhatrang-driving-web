// Gom mọi nguồn sáng nhỏ ban đêm vào lưới đèn (src/light_grid_2d.js): đèn đường, đèn dải phân cách, cột đèn pha quảng trường,
// cửa hàng/quán tầng trệt (đứng yên); đèn tín hiệu, đèn pha + đèn hậu xe AI, đèn hậu xe người chơi (di động).
import { Vector3 } from 'three';
import { registerFeature } from '../core/features.js';
import { signalState } from '../core/signals.js';
import { houseSeed } from '../house_facades.js';
import { LightGrid } from '../light_grid_2d.js';

const LEVEL = { Thap: 3, Vua: 5, Cao: 8, SieuThuc: 8 }; // số đèn xét mỗi điểm ảnh
const DOWN = [0, -1, 0], LAMP = [150, 112, 66], MEDIAN = [115, 86, 50], MAST = [300, 250, 180];
const WARM = [1, 0.66, 0.36], WHITE = [0.82, 0.9, 1];
const grid = new LightGrid();
let per = 4;
const _p = new Vector3(), _b = new Vector3();
const fract = (v) => v - Math.floor(v);

// ---------------------------------------------------------------- đèn đứng yên
function streetLamps(ctx) {
  const list = [];
  for (const [x, z, yaw, y] of ctx.map.city?.data?.lamps || []) {
    list.push({ x: x - Math.sin(yaw) * 2.04, y: (y ?? 0.15) + 8.42, z: z - Math.cos(yaw) * 2.04, r: 25, c: LAMP, dir: DOWN, cos: 0.36, fog: 1 });
  }
  for (const p of ctx.map.streetLife?.night.medianHeads || []) list.push({ x: p.x, y: p.y - 0.1, z: p.z, r: 23, c: MEDIAN, dir: DOWN, cos: 0.36, fog: 1 });
  for (const [x, y, z] of ctx.map.towerFloodlights || []) list.push({ x, y, z, r: 42, c: [66, 69, 72], fog: 0.3 }); // đèn hắt chân Tháp Trầm Hương
  for (const [x, z] of ctx.map.tramHuongSquare?.mastPts || []) list.push({ x, y: 15, z, r: 34, c: MAST, dir: DOWN, cos: 0.25, fog: 1 });
  for (const k of [ctx.map.choDam, ctx.map.bienDem]) if (k) list.push(...k.den);
  if (ctx.map.daLat) list.push(...ctx.map.daLat.denTheGioi()); // chợ đêm Đà Lạt (nạp sau thì features/dalat.js tự thêm)
  return list;
}

// Cửa hàng: ứng viên chia ô 100 m như HouseFronts, xe tới gần mới thả đèn vào lưới.
// Mỗi 7 m chỉ một đèn (mặt tiền hẹp 4 m san sát) để ô lưới 8 đèn không bị tràn.
const SHOP_CELL = 100, SHOP_REACH = 190, GAP = 7;
const shopCells = new Map(), placed = new Map();
let shopCount = 0, fronts = null;
const cellAt = (i, j) => {
  const k = i * 100003 + j;
  let c = shopCells.get(k);
  if (!c) shopCells.set(k, (c = { done: false, extra: [], houses: null }));
  return c;
};
function initShops(ctx) {
  fronts = ctx.map.city?.fronts || null;
  for (const [k, c] of fronts?.cells || []) { let s = shopCells.get(k); if (!s) shopCells.set(k, (s = { done: false, extra: [], houses: null })); s.houses = c.list; }
  const extra = (x, z, nx, nz, out, cd, col) => cellAt(Math.floor(x / SHOP_CELL), Math.floor(z / SHOP_CELL)).extra.push([x + nx * out, z + nz * out, nx, nz, cd, col]);
  // mặt tiền dựng tay: ô kính + biển sáng theo NT_Shops_Emissive; ô 12, 13, 15 của ảnh là cửa cuốn đóng (tools/city/build_shop_pbr.py)
  for (const [x, z, yaw, , , , slot] of ctx.map.heroFacades?.bays || []) {
    if (slot !== 12 && slot !== 13 && slot !== 15) extra(x, z, Math.sin(yaw), Math.cos(yaw), 1.4, 22, slot % 5 === 3 ? WHITE : WARM);
  }
  // quán vỉa hè: bóng đèn treo trên bàn
  for (const q of ctx.map.streetLife?.night.cafes || []) extra(q.x, q.z, 0, 0, 0, 9, WARM);
}

// Tầng trệt nhà ống: tính lại đúng nhánh của shader ntHouse (house_facades.js) để biết căn nào sáng. null = nhà tối.
export function houseLight(g, isCommercial) {
  const [ox, oz, ux, uz, , , W] = g, s = houseSeed(ox, oz);
  const r1 = fract(s * 7), r3 = fract(s * 29);
  if (isCommercial(ox + ux * W * 0.5, oz + uz * W * 0.5) && r1 < 0.72) return Math.floor(r3 * 3.999) > 2 ? null : { cd: 20, col: WARM }; // cửa hàng
  const lit = (r1 >= 0.40 && r1 < 0.62 && r3 >= 0.45) || (r1 >= 0.62 && r1 < 0.88 && r3 >= 0.3); // cửa sắt xếp / cửa kính bật đèn
  if (!lit) return null; // cửa cuốn, cửa gỗ
  return { cd: r1 < 0.62 ? 8 : 13, col: fract(s * 13) >= 0.6 ? WHITE : WARM };
}

function addShop(x, z, nx, nz, cd, col, y) {
  const i = Math.floor(x / GAP), j = Math.floor(z / GAP);
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
    for (const q of placed.get(a * 100003 + b) || []) if ((q[0] - x) ** 2 + (q[1] - z) ** 2 < GAP * GAP) return;
  }
  const k = i * 100003 + j;
  if (!placed.has(k)) placed.set(k, []);
  placed.get(k).push([x, z]);
  const dir = nx || nz ? [nx * 0.5, -0.866, nz * 0.5] : DOWN; // chúc ra vỉa hè, tường sau lưng không bị cháy
  grid.addStatic({ x, y, z, r: 9.5, c: [col[0] * cd, col[1] * cd, col[2] * cd], dir, cos: nx || nz ? -0.1 : -0.3, fog: 0.4 });
  shopCount++;
}

function fillShopCell(c, y) {
  c.done = true;
  for (const e of c.extra) addShop(e[0], e[1], e[2], e[3], e[4], e[5], y + 2.6);
  for (const g of c.houses || []) {
    if (g[6] < 2.8) continue;
    const l = houseLight(g, fronts.isCommercial);
    if (!l) continue;
    const a = g[6] * 0.5, mx = g[0] + g[2] * a, mz = g[1] + g[3] * a;
    if (!fronts._isHero(mx, mz)) addShop(mx - g[4] * 1.2, mz - g[5] * 1.2, -g[4], -g[5], l.cd, l.col, y + 2.6);
  }
}

// ô chưa dựng trong 190 m: mỗi khung một ô (xa hơn tầm lưới nên không thấy bật lên); vừa dịch chuyển thì dựng hết
function loadShops(x, z, y) {
  const n = Math.ceil(SHOP_REACH / SHOP_CELL), ci = Math.floor(x / SHOP_CELL), cj = Math.floor(z / SHOP_CELL);
  let done = false;
  for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) {
    const c = shopCells.get(i * 100003 + j);
    if (!c || c.done) continue;
    const d = Math.hypot(Math.max(i * SHOP_CELL - x, 0, x - (i + 1) * SHOP_CELL), Math.max(j * SHOP_CELL - z, 0, z - (j + 1) * SHOP_CELL));
    if (d > SHOP_REACH || (done && d > 100)) continue;
    fillShopCell(c, y); done = true;
  }
}

// ---------------------------------------------------------------- đèn di động (cấp sẵn, không tạo object mỗi khung)
const NDYN = 64, MAXCARS = 24, NEAR = 70;
const pool = Array.from({ length: NDYN }, () => ({ x: 0, y: 0, z: 0, r: 13, c: [0, 0, 0], dir: [0, -1, 0], cos: 0.05, fog: 0.35 }));
let used = 0;
function dyn(x, y, z, r, cr, cg, cb, dx, dy, dz, cos) {
  if (used >= NDYN) return;
  const t = pool[used++];
  t.x = x; t.y = y; t.z = z; t.r = r; t.c[0] = cr; t.c[1] = cg; t.c[2] = cb; t.dir[0] = dx; t.dir[1] = dy; t.dir[2] = dz; t.cos = cos;
  grid.add(t);
}

let signals = null;
const SIG = { r: [26, 1.1, 0.5], y: [32, 17, 1], g: [1, 24, 10] }, SIG_Y = { r: 5.65, y: 5.33, g: 5.01 };
function initSignals(ctx) {
  // cùng công thức signalPos (city_nt.js) và vị trí bóng (signal_lights.js: x = -2,78 toạ độ trụ)
  signals = (ctx.map.city?.data?.signals || []).map(([x, z, yaw, w, , grp = 0, off = 0]) => {
    const c = Math.cos(yaw), s = Math.sin(yaw), side = w / 2 + 1.0 - 2.78;
    return { x: x + c * side + s * 0.45, z: z - s * side + c * 0.45, dx: s * 0.6, dz: c * 0.6, grp, off };
  });
}
function signalLamps(ctx, fx, fz) {
  const time = ctx.map.trafficNT ? ctx.map.trafficNT.clock : ctx.time;
  for (const p of signals) {
    if ((p.x - fx) ** 2 + (p.z - fz) ** 2 > NEAR * NEAR) continue;
    const k = signalState(time, p.grp, p.off).c, c = SIG[k];
    dyn(p.x, SIG_Y[k], p.z, 15, c[0], c[1], c[2], p.dx, -0.8, p.dz, -0.2);
  }
}

const carD = new Float64Array(MAXCARS), carR = new Array(MAXCARS).fill(null), litCars = new Array(MAXCARS).fill(null);
let nLit = 0;
function unlightCars() { while (nLit > 0) litCars[--nLit].dr.lit = false; }
function carLamps(ctx, fx, fz) {
  const cars = ctx.map.traffic?.sim.cars;
  unlightCars();
  if (!cars) return;
  let n = 0;
  for (let i = 0; i < cars.length; i++) {
    const v = cars[i], o = v.dr;
    if (!o) continue;
    const d = (o.x - fx) ** 2 + (o.z - fz) ** 2;
    if (d > NEAR * NEAR || (n === MAXCARS && d >= carD[n - 1])) continue;
    let k = n < MAXCARS ? n++ : n - 1;
    for (; k > 0 && carD[k - 1] > d; k--) { carD[k] = carD[k - 1]; carR[k] = carR[k - 1]; }
    carD[k] = d; carR[k] = v;
  }
  for (let i = 0; i < n; i++) {
    const v = carR[i], o = v.dr, bike = v.k === 'scooter', s = Math.sin(o.yaw), c = Math.cos(o.yaw), h = v.K.len / 2;
    o.lit = true; litCars[nLit++] = v;
    const front = h + 0.25, I = bike ? 24 : 42;
    dyn(o.x + s * front, o.y + (bike ? 1.15 : 1.05), o.z + c * front, bike ? 17 : 24, I, I * 0.88, I * 0.68, s * 0.99, -0.12, c * 0.99, 0.76);
    const k = (bike ? 0.6 : 1) * (1.1 + (o.brake > 0.05 ? 6 : 0)), back = h + 0.1;
    dyn(o.x - s * back, o.y + 0.7, o.z - c * back, 11, k, k * 0.035, k * 0.02, -s, -0.12, -c, 0.05);
  }
}

function playerTail(ctx) {
  const { car } = ctx, g = car.carGroup;
  // đèn hậu + đèn phanh xe mình hắt đỏ xuống đường phía sau
  const k = (car.headlightsOn ? 1.1 : 0) + (car.brakePedal > 0.02 ? 7 : 0);
  if (k <= 0) return;
  _b.set(0, -0.12, 1).normalize().applyQuaternion(g.quaternion);
  for (let i = 0; i < 2; i++) {
    g.localToWorld(_p.set(i ? 0.68 : -0.68, 0.33, 2.32));
    dyn(_p.x, _p.y, _p.z, 13, k, k * 0.035, k * 0.02, _b.x, _b.y, _b.z, 0.05);
  }
}

let built = false;
registerFeature({
  id: 'lights',
  order: 70,
  init(ctx) {
    ctx.lightGrid = grid;
    this.onVehicleChange(ctx.car);
    this.onPresetChange(ctx.gfx.name);
  },
  onVehicleChange(car) {
    // vật liệu trong khoang lái: nóc xe che đèn trên cao
    car.modelWrap?.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (m?.isMeshStandardMaterial && m.defines?.LG_CABIN === undefined && (/Interior|Steering|DashCluster/.test(o.name) || /Interior|Cabin|Fabric/i.test(m.name || ''))) { m.defines = { ...m.defines, LG_CABIN: '' }; m.needsUpdate = true; }
      }
    });
  },
  onPresetChange(name) { per = LEVEL[name] ?? 5; },
  update(dt, ctx) {
    const on = per > 0 && !!ctx.map._isNight;
    grid.setEnabled(on, per);
    if (!on) { if (nLit) unlightCars(); return; }
    const t0 = performance.now();
    if (!built) { built = true; grid.setStatic(streetLamps(ctx)); initShops(ctx); initSignals(ctx); grid.stats.buildMs = performance.now() - t0; }
    const f = ctx.player?.active ? ctx.player.pos : ctx.car.carGroup.position;
    loadShops(f.x, f.z, 0.15);
    grid.begin(); used = 0;
    playerTail(ctx);
    const nTail = used;
    signalLamps(ctx, f.x, f.z);
    const nSig = used - nTail;
    carLamps(ctx, f.x, f.z);
    grid.commit(f.x, f.z);
    const S = grid.stats;
    S.total = performance.now() - t0; S.shops = shopCount; S.signals = nSig; S.cars = nLit; S.static = grid.nStatic;
  },
});
