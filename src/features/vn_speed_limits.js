// =====================================================================================
// [PHASE 8] Tính năng: giới hạn tốc độ theo luật Việt Nam + biển P.127 (QCVN 41:2024/BGTVT)
// -------------------------------------------------------------------------------------
// Cắm vào game qua src/features/index.js (1 dòng). Không sửa main.js / city_nt.js.
//   init      : tải assets/data/nt_speed_limits.json, dựng lưới tra cứu, dựng biển 3D vào nhóm Nha Trang,
//               gắn biển tròn nhỏ vào góc bản đồ GPS.
//   update    : ~5 lần/giây tra tốc độ tối đa theo vị trí + hướng xe, cập nhật biển góc bản đồ;
//               dựng/gỡ va chạm cột biển trong bán kính 60 m quanh xe.
// Phase 9 (giao thông AI) có thể dùng ctx.speedLimits.at(x, z, hx, hz) để lấy tốc độ đoạn đường.
// =====================================================================================

import { registerFeature } from '../core/features.js';
import { versioned } from '../core/asset_versions.js';
import { buildSpeedIndex, querySpeedLimit, buildSignMeshes, createSpeedBadge, probeGroundY, SIGN } from '../vn_signage.js';

const QUERY_EVERY = 0.2;   // s
const HOLD_GAP = 1.5;      // s — giữ số cũ khi đi qua chỗ không khớp đường (giữa ngã tư rộng, bãi đỗ)
const OVER_MARGIN = 3;     // km/h — vượt quá bao nhiêu thì biển góc bản đồ nhấp nháy đỏ
const PHYS_IN = 60, PHYS_OUT = 80, PHYS_EVERY = 0.3; // m, m, s

const state = {
  index: null, signs: [], meshes: null, badge: null,
  acc: 0, physAcc: 0, prevWay: -1, current: null, lostFor: 0, night: null,
  colliders: new Map(), // chỉ số biển → collider
  groundY: [], // chỉ số biển → cao độ chân cột đã dò được (null = chưa dò được, ô đường quanh đó chưa có va chạm)
  world: null,
};

/**
 * Dò mặt đất dưới biển i nếu chưa có; đặt lại hình biển theo cao độ dò được. Trả cao độ chân cột đã dò được, hoặc
 * null nếu chưa dò được (va chạm ô đường quanh đó chưa nạp). exclude: va chạm của chính cột (khi dò lại).
 */
function resolveGround(ctx, i, exclude = undefined) {
  const known = state.groundY[i];
  if (known != null) return known;
  const s = state.signs[i];
  const y = probeGroundY(ctx.world, ctx.RAPIER, s[0], s[1], SIGN.ground, exclude);
  if (y == null) return null;
  state.groundY[i] = y;
  state.meshes?.setBaseY(i, y);
  return y;
}

function inData(index, x, z) {
  const b = index.bbox;
  return x > b.x0 - 50 && x < b.x1 + 50 && z > b.z0 - 50 && z < b.z1 + 50;
}

function makePoleCollider(ctx, i, baseY) {
  const s = state.signs[i];
  const h = SIGN.centerHeight + SIGN.diameter * 0.1;
  const desc = ctx.RAPIER.ColliderDesc.cylinder(h / 2, SIGN.poleRadius + 0.01)
    .setTranslation(s[0], baseY + h / 2, s[1]).setFriction(0.8);
  return ctx.world.createCollider(desc);
}

function streamPoleColliders(ctx, x, z) {
  const { world, RAPIER } = ctx;
  if (!world || !RAPIER?.ColliderDesc) return;
  for (const [i, col] of state.colliders) {
    const s = state.signs[i];
    if (Math.hypot(s[0] - x, s[1] - z) > PHYS_OUT) {
      world.removeCollider(col, false);
      state.colliders.delete(i);
    } else if (state.groundY[i] == null) {
      // cột đang đứng ở cao độ mặc định vì lần dò trước chưa thấy mặt đất: dò lại (bỏ qua chính cột), thấy thì dựng lại
      const y = resolveGround(ctx, i, col);
      if (y != null) {
        world.removeCollider(col, false);
        state.colliders.set(i, makePoleCollider(ctx, i, y));
      }
    }
  }
  for (let i = 0; i < state.signs.length; i++) {
    if (state.colliders.has(i)) continue;
    const s = state.signs[i];
    if (Math.abs(s[0] - x) > PHYS_IN || Math.abs(s[1] - z) > PHYS_IN) continue;
    if (Math.hypot(s[0] - x, s[1] - z) > PHYS_IN) continue;
    const baseY = resolveGround(ctx, i) ?? SIGN.ground; // dò TRƯỚC khi có va chạm cột (tia không gặp chính cột)
    state.colliders.set(i, makePoleCollider(ctx, i, baseY));
  }
}

registerFeature({
  id: 'vn-speed-limits',
  order: 800,

  async init(ctx) {
    const res = await fetch(versioned('./assets/data/nt_speed_limits.json'));
    if (!res.ok) throw new Error(`Không tải được nt_speed_limits.json (${res.status})`);
    const data = await res.json();
    state.index = buildSpeedIndex(data);
    state.world = ctx.world || null;
    state.signs = data.signs || [];
    const parent = ctx.map?.ntGroup || ctx.scene;
    if (parent && state.signs.length) {
      state.meshes = buildSignMeshes(state.signs);
      parent.add(state.meshes.group);
    }
    // Chân cột theo mặt đất thật (dốc, cầu): dò ngay những biển có va chạm đường đã nạp, số còn lại dò khi xe tới gần
    state.groundY = state.signs.map(() => null);
    for (let i = 0; i < state.signs.length; i++) resolveGround(ctx, i);
    state.badge = createSpeedBadge();
    // Cho các Phase sau (giao thông AI, GPS) tra tốc độ đoạn đường
    ctx.speedLimits = {
      at: (x, z, hx = 0, hz = 0) => querySpeedLimit(state.index, x, z, hx, hz),
      get current() { return state.current; },
      law: data.law,
    };
    if (typeof window !== 'undefined' && window.__SIM) window.__SIM.speedLimits = ctx.speedLimits;
  },

  update(dt, ctx) {
    if (!state.index) return;
    const car = ctx.car;
    const g = car?.carGroup;
    if (!g) return;
    const p = g.position; // đang đi bộ thì bên dưới ẩn biển góc bản đồ và không tra, nên chỉ cần vị trí xe

    // ban đêm: màng phản quang mặt biển sáng nhẹ
    const night = !!ctx.map?._isNight;
    if (night !== state.night) { state.night = night; state.meshes?.setNight(night); }

    state.physAcc += dt;
    if (state.physAcc >= PHYS_EVERY) {
      state.physAcc = 0;
      streamPoleColliders(ctx, g.position.x, g.position.z);
    }

    state.acc += dt;
    if (state.acc < QUERY_EVERY) return;
    const step = state.acc;
    state.acc = 0;

    if (ctx.player?.active || !inData(state.index, p.x, p.z)) {
      state.current = null; state.prevWay = -1;
      state.badge?.set(null);
      return;
    }
    // hướng: theo vận tốc khi xe đang chạy (kể cả lùi), theo mũi xe khi đứng yên
    const e = g.matrixWorld.elements; // trục -Z cục bộ = mũi xe
    let hx = -e[8], hz = -e[10];
    const n = Math.hypot(hx, hz) || 1;
    hx /= n; hz /= n;
    if ((car.speedMS || 0) < -0.5) { hx = -hx; hz = -hz; }

    const r = querySpeedLimit(state.index, p.x, p.z, hx, hz, state.prevWay);
    if (r) {
      state.current = r; state.prevWay = r.way; state.lostFor = 0;
    } else {
      state.lostFor += step;
      if (state.lostFor > HOLD_GAP) { state.current = null; state.prevWay = -1; }
    }
    const cur = state.current;
    const kmh = Math.abs(car.speedMS || 0) * 3.6;
    state.badge?.set(cur ? cur.limit : null, cur?.source, !!cur && kmh > cur.limit + OVER_MARGIN);
  },

  dispose() {
    state.meshes?.dispose();
    state.badge?.dispose();
    const world = state.world;
    if (world) for (const col of state.colliders.values()) world.removeCollider(col, false);
    state.colliders.clear();
    state.groundY = [];
    state.index = null; state.meshes = null; state.badge = null; state.current = null;
  },
});
