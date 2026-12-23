import { LaneSim, KINDS, boxHit } from './lane_sim.js';
import { VehicleFleet } from './vehicles_ai.js';
import { RuralSim } from './lane_rural.js';
import { dalatLaneData, fixUTurn, DALAT_WANT } from './dalat_lanes.js';

// Xe cộ Nha Trang: nối mô phỏng làn đường (lane_sim.js) với hình xe (vehicles_ai.js), va chạm Rapier và âm thanh.
// Mô phỏng chạy 30 Hz ngay trong nhịp vật lý 120 Hz (4 bước vật lý một bước giao thông), hình và hộp va chạm nội suy giữa hai
// bước nên luôn trùng nhau.

const SUB = 4;
const MIX = { sedan: 0.36, hatch: 0.17, suv: 0.25, van: 0.10, truck: 0.07, bus: 0.05 }; // tỉ lệ trong nhóm xe 4 bánh trở lên
const PAINT = [0xf4f5f6, 0xf4f5f6, 0xe9ebed, 0xc3c7cb, 0x8d9297, 0x55595e, 0x1b1d20, 0x1b1d20, 0x7c1518, 0xa3211f, 0x1c2f52, 0x24508c, 0x5a4634, 0x2f4a3a];
const TAXI = [0xf4f5f6, 0x1c8a3c, 0x19b5c4]; // trắng, xanh lá, xanh ngọc
const VAN = [0xf4f5f6, 0xf4f5f6, 0xc3c7cb, 0x2b2e33], TRUCK = [0xf4f5f6, 0x2a62a8, 0x2a62a8, 0xb33a28, 0x3b6f4d], BUS = [0xf4f5f6, 0x1f6fb5, 0xc9372c, 0x2f8f5b];
const MOTO = [0x15171a, 0x15171a, 0xf2f2f0, 0xb21e22, 0x1f3f7a, 0x6d7276, 0x8a1f2e, 0x2e6e68, 0xc9a227];

function colorFor(k, r) {
  if (k === 'scooter') return MOTO[Math.floor(r * MOTO.length)];
  if (k === 'bus') return BUS[Math.floor(r * BUS.length)];
  if (k === 'truck') return TRUCK[Math.floor(r * TRUCK.length)];
  if (k === 'van') return VAN[Math.floor(r * VAN.length)];
  if ((k === 'hatch' && r < 0.45) || (k === 'sedan' && r < 0.22)) return TAXI[Math.floor(r * 977) % 3];
  return PAINT[Math.floor(r * 7919) % PAINT.length];
}
const lerpA = (a, b, t) => { let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return a + d * t; };

export async function buildNhaTrangTraffic({ data, RAPIER, world, parent }) {
  const sim = new LaneSim(data, (Date.now() & 0xffff) | 1);
  const max = { sedan: 40, hatch: 24, suv: 30, van: 14, truck: 12, bus: 10, scooter: 220 };
  const fleet = new VehicleFleet({ parent, layer: 1, max });
  // Hộp va chạm động học: dùng chung một bể (cả đường núi), gắn vào những xe gần người chơi nhất
  const slots = [];
  const mkSlots = (k, n, h) => { const K = KINDS[k]; for (let i = 0; i < n; i++) { const rb = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -500 - slots.length * 5, 0)); world.createCollider(RAPIER.ColliderDesc.cuboid(K.wid / 2, h / 2 + 1, K.len / 2).setFriction(0.5), rb); slots.push({ k, h, rb, v: null }); } };
  if (RAPIER && world) { mkSlots('sedan', 5, 1.4); mkSlots('hatch', 4, 1.45); mkSlots('suv', 5, 1.65); mkSlots('van', 3, 2.2); mkSlots('truck', 3, 2.6); mkSlots('bus', 3, 3.3); mkSlots('scooter', 10, 1.5); }
  return makeTraffic({
    sim, fleet, slots,
    want(level, density, wetK) {
      const big = [12, 20, 28, 36][level] * density, bike = [22, 46, 62, 78][level] * density * (1 - 0.35 * (1 - wetK));
      for (const k of Object.keys(MIX)) sim.want[k] = Math.min(max[k], Math.round(big * MIX[k]));
      sim.want.scooter = Math.min(max.scooter, Math.round(bike));
    },
  });
}

// Xe trên đèo / đường Hòn Bà (src/lane_rural.js): mượn luôn lưới xe, vật liệu và hộp va chạm của thành phố, không tốn thêm bộ nhớ.
// Chỉ một trong hai bên chạy tại một thời điểm (src/features/traffic.js đổi qua lại, bên nghỉ đã reset()).
export function buildRuralTraffic(city, mountain) {
  const sim = new RuralSim(mountain, (Date.now() & 0xffff) | 1);
  return makeTraffic({ sim, fleet: city.fleet, slots: city.slots, tilt: true, want(level, density) { sim.density = [0.35, 0.42, 0.48, 0.55][level] * density; } });
}

// Xe quanh chợ đêm Đà Lạt (src/dalat_lanes.js): cũng mượn lưới xe và hộp va chạm của thành phố
export function buildDaLatTraffic(city, R) {
  const sim = new LaneSim(dalatLaneData(R.D, R.off, R.hAt), (Date.now() & 0xffff) | 1); fixUTurn(sim);
  // bám đúng mặt dốc: trong nút, nội suy độ cao giữa hai đầu đường cong lệch tới 25 cm
  const mv = sim._move; sim._move = function (v, dt) { mv.call(this, v, dt); if (v.dead) return; const h = v.K.wb / 2, a = R.hAt(v.x + v.hx * h - R.off.x, v.z + v.hz * h - R.off.z), b = R.hAt(v.x - v.hx * h - R.off.x, v.z - v.hz * h - R.off.z); v.y = (a + b) / 2 + R.off.y; v.pitch = Math.atan2(a - b, v.K.wb); };
  return makeTraffic({ sim, fleet: city.fleet, slots: city.slots, tilt: true, want(level, density, wetK) { Object.assign(sim.want, DALAT_WANT(level, wetK)); } });
}

function makeTraffic({ sim, fleet, slots, want, tilt = false }) {
  const player = { x: 0, z: 0, yaw: 0, v: 0, hl: 2.21, hw: 0.87 };
  let sub = 0, alpha = 1, level = 1, density = 1, wetK = 1, filled = false, popT = 0;

  const near = [];
  const release = (v) => { if (v.slot) { v.slot.v = null; v.slot.rb.setTranslation({ x: 0, y: -500, z: 0 }, false); v.slot = null; } };
  const overlap = (v, m) => boxHit(player, v.x, v.z, v.yawOut ?? v.yaw, KINDS[v.k].len / 2, KINDS[v.k].wid / 2, m);
  function assignSlots() {
    near.length = 0;
    for (const v of sim.cars) { const d = (v.x - player.x) ** 2 + (v.z - player.z) ** 2; if (d < 60 * 60) { v._d = d; near.push(v); } }
    near.sort((a, b) => a._d - b._d);
    for (const v of near) { if (v._d > 100) break; if (v.slot && overlap(v, Math.abs(player.v) > 2 ? -0.55 : -0.15)) release(v); } // lún quá sâu: thà xuyên qua còn hơn hất văng xe
    for (const s of slots) if (s.v && (s.v.dead || s.v._d > 65 * 65 || !near.includes(s.v))) { s.v.slot = null; s.v = null; s.rb.setTranslation({ x: 0, y: -500, z: 0 }, false); }
    for (const v of near) if (!v.slot) {
      if (v._d < 100 && overlap(v, 0.15)) continue; // không bật hộp va chạm đè lên xe người chơi (xe sẽ bị hất tung)
      const s = slots.find((q) => q.k === v.k && !q.v);
      if (s) { s.v = v; v.slot = s; s.fresh = true; }
    }
  }
  const pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  function poseAt(v, t) {
    if (v.qx === undefined) { v.qx = v.x; v.qy = v.y; v.qz = v.z; v.qyaw = v.yawOut ?? v.yaw; v.qp = v.pitch; }
    pose.x = v.qx + (v.x - v.qx) * t; pose.y = v.qy + (v.y - v.qy) * t; pose.z = v.qz + (v.z - v.qz) * t;
    pose.yaw = lerpA(v.qyaw, v.yawOut ?? v.yaw, t); pose.pitch = v.qp + (v.pitch - v.qp) * t;
    return pose;
  }

  const api = {
    sim, fleet, slots, stats: sim.stats, horns: [],
    get clock() { return sim.time; },
    get count() { return sim.cars.length; },
    canCross: (x, z, dx, dz) => sim.canCross(x, z, dx, dz),
    setLevel(l) { level = l; api._want(); },
    setConditions(d, wet) { if (Math.abs(d - density) > 0.02) { density = d; api._want(); } wetK = wet; },
    _want() { want(level, density, wetK); },
    setNight() {}, // đèn xe do fleet.end({ night }) lo

    // mỗi bước vật lý 120 Hz
    fixedStep(dt, p, crossers, vis) {
      Object.assign(player, p);
      if (++sub >= SUB) {
        sub = 0;
        for (const v of sim.cars) { v.qx = v.x; v.qy = v.y; v.qz = v.z; v.qyaw = v.yawOut ?? v.yaw; v.qp = v.pitch; }
        sim.player = player; sim.obstacles = crossers || sim.obstacles;
        popT += dt * SUB;
        if (!filled) { filled = true; sim.populate(player.x, player.z, null, true); } else if (popT > 0.4) { popT = 0; sim.populate(player.x, player.z, vis); }
        sim.step(dt * SUB);
        for (const e of sim.events) if (api.horns.length < 6) api.horns.push(e);
        assignSlots();
      }
      alpha = (sub + 1) / SUB;
      for (const s of slots) if (s.v) {
        const q = poseAt(s.v, alpha), t = { x: q.x, y: q.y + s.h / 2, z: q.z }, sy = Math.sin(q.yaw / 2), cy = Math.cos(q.yaw / 2), p = tilt ? -q.pitch / 2 : 0, sp = Math.sin(p), cp = Math.cos(p), r = { x: cy * sp, y: sy * cp, z: -sy * sp, w: cy * cp }; // đường dốc: hộp chúc theo mặt đường
        if (s.fresh) { s.fresh = false; s.rb.setTranslation(t, true); s.rb.setRotation(r, true); }
        s.rb.setNextKinematicTranslation(t); s.rb.setNextKinematicRotation(r);
      }
    },
    // dịch chuyển xa: xoá hết, đổ xe mới quanh điểm đến
    reset() { filled = false; api.horns.length = 0; for (const v of [...sim.cars]) { if (v.slot) { v.slot.v = null; v.slot.rb.setTranslation({ x: 0, y: -500, z: 0 }, false); } sim._remove(v); } sim.cars.length = 0; },

    // dịch chuyển gần / đặt lại xe: dọn chỗ quanh điểm đến
    clearAround(x, z, r) { for (const v of [...sim.cars]) if ((v.x - x) ** 2 + (v.z - z) ** 2 < r * r) { release(v); sim._remove(v); } },

    // người chơi vừa đâm vào xe nào thì xe đó dừng lại
    onPlayerHit() { let b = null, d = 49; for (const v of near) if (v._d < d) { d = v._d; b = v; } if (b) { b.v = 0; b.a = -4; b.creep = 0; } },

    draw(camPos, night, time) {
      fleet.begin(camPos);
      for (const v of sim.cars) {
        const q = poseAt(v, alpha);
        if (v.color === undefined) v.color = colorFor(v.k, v.pick);
        const o = v.dr || (v.dr = { seed: v.id, id: v.id, color: v.color, taxi: TAXI.includes(v.color) && (v.k === 'hatch' || v.k === 'sedan') && v.pick < 0.45 });
        o.x = q.x; o.y = q.y; o.z = q.z; o.yaw = q.yaw; o.pitch = -q.pitch; o.roll = v.roll; o.spin = v.spin; o.steer = -v.steer; o.brake = v.brake;
        o.left = v.blink < 0; o.right = v.blink > 0;
        o.flash = v.flash > 0.48 || (v.flash > 0.12 && v.flash < 0.34); // nháy pha 2 cái (v.flash đếm lùi từ 0,7 s, xem lane_sim.js)
        fleet.add(v.k, o);
      }
      fleet.end({ night, time });
    },

    get near() { return near; }, // xe trong 60 m quanh người chơi (dùng cho tiếng xe, src/audio_traffic.js)
  };
  api._want();
  return api;
}
