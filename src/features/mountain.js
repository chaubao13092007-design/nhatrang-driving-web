// Khu đèo Khánh Lê: điểm dịch chuyển, bản đồ nhỏ, cập nhật địa hình mỗi khung, và nối đường ở hai đầu đèo.
import * as THREE from 'three';
import { makeForestKit, ForestField } from '../forest_kit.js';
import { FOREST_CELL, cellRng } from '../forest_field.js';
import { LAYER_MAIN_ONLY } from '../city_nt.js';
import { registerFeature } from '../core/features.js';
import { OTHER_MAPS_OFFSET as OFS } from '../world.js';
import { freezeTree } from '../core/static_group.js';
import { singlePass } from '../core/render_tweaks.js';

const LEVEL = { Thap: 0, Vua: 1, Cao: 2, SieuThuc: 3 };
let armed = false, mapped = null, kit = null, field = null, lastX = 1e9, lastZ = 1e9;
const wheels = [0, 1, 2, 3].map(() => new THREE.Vector3(0, -1e4, 0));

function buildForest(ctx) {
  kit = makeForestKit(); kit.bake(ctx.renderer);
  for (const m of [kit.nearMat, kit.midMat, kit.groundMat, kit.impMat]) m.color.setRGB(0.84, 0.73, 0.80); // lá ngoài đời xỉn hơn ảnh vẽ
  field = new ForestField({ kit, parent: ctx.scene, layer: LAYER_MAIN_ONLY, camera: ctx.camera, provider: (i, j, s, r) => ctx.map.mountain.provider(i, j, s, r), groundAt: (x, z, G) => ctx.map.mountain.groundAt(x, z, G) });
  field.setQuality(LEVEL[ctx.gfx.name] ?? 1);
}

function minimapCanvas(M) {
  const f = M.f, n = 1024, h = M.half, cv = document.createElement('canvas'); cv.width = cv.height = n;
  const c = cv.getContext('2d'), im = c.createImageData(n, n), m = 257, H = new Float32Array(m * m), top = f.S.y.reduce((a, b) => Math.max(a, b)) + 200; // tính một lần: để trong vòng lặp dưới thì đứng hình ~1 phút
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) H[j * m + i] = f.dem(-h + i * 2 * h / (m - 1), -h + j * 2 * h / (m - 1));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = Math.min(m - 2, x >> 2), j = Math.min(m - 2, y >> 2), k = j * m + i, dx = H[k + 1] - H[k], dz = H[k + m] - H[k], s = Math.max(0.25, Math.min(1.5, 0.8 + (dx + dz) * 0.022)), e = Math.max(0, Math.min(1, (H[k] + 100) / top)), o = (y * n + x) * 4;
    im.data[o] = (16 + 44 * e) * s; im.data[o + 1] = (40 + 38 * e) * s; im.data[o + 2] = (26 + 24 * e) * s; im.data[o + 3] = 255;
  }
  c.putImageData(im, 0, 0);
  const S = f.S, P = (v) => (v + h) / (2 * h) * n; c.lineJoin = 'round';
  for (const [w, col] of [[5, '#0b1220'], [2.6, '#cbd5e1']]) { c.lineWidth = w; c.strokeStyle = col; c.beginPath(); for (let i = 0; i < S.n; i += 2) c[i ? 'lineTo' : 'moveTo'](P(S.x[i]), P(S.z[i])); c.stroke(); }
  return cv;
}

registerFeature({
  id: 'mountain',
  order: 15,
  init(ctx) {
    const M = ctx.map.mountain;
    if (!M) return;
    M.trunks = (p) => M.forestTrunks(p, FOREST_CELL, cellRng);
    const L = M.f.S.len, a = M.at(60, 2.0), T = ctx.teleports;
    Object.assign(T.pass, { x: a.x, y: a.y + 0.65, z: a.z, yaw: a.yaw });
    const top = M.at(L - 90, -2.0, -1);
    T.passTop = { x: top.x, y: top.y + 0.65, z: top.z, yaw: top.yaw, label: 'Đỉnh đèo Khánh Lê — xuống dốc về Khánh Vĩnh, Nha Trang' };
    T.honba.load = async () => {
      ctx.hud.showToast('Đang dựng đường lên Hòn Bà…', 15000);
      const H = await ctx.map.loadHonBa(); // lần sau gọi lại dùng bản đã dựng
      H.trunks = (p) => H.forestTrunks(p, FOREST_CELL, cellRng);
      freezeTree(H.group); singlePass(H.group);
      const b = H.at(60, H.f.halfW * 0.5); delete T.honba.load;
      Object.assign(T.honba, { x: b.x, y: b.y + 0.65, z: b.z, yaw: b.yaw });
    };
  },
  onPresetChange(name) { field?.setQuality(LEVEL[name] ?? 1); },
  update(dt, ctx) {
    const M = ctx.map.mountain, p = ctx.car.carGroup.position;
    if (!M) return;
    if (field) field.group.visible = ctx.map.inMountain;
    if (ctx.map.inMountain) {
      const cam = ctx.camera.position;
      if (!field) buildForest(ctx);
      if (mapped !== M) { mapped = M; const h = M.half; ctx.minimap?.setAlt?.(M.mini ||= minimapCanvas(M), { x0: M.off.x - h, x1: M.off.x + h, z0: M.off.z - h, z1: M.off.z + h }); }
      if (Math.hypot(cam.x - lastX, cam.z - lastZ) > 150) field.prime(ctx.camera); // vừa dịch chuyển: dựng đủ rừng ngay
      lastX = cam.x; lastZ = cam.z;
      ctx.car.wheels.forEach((w, i) => { if (w.grounded && w.hitPoint) wheels[i].set(w.hitPoint.x, w.hitPoint.y, w.hitPoint.z); else wheels[i].y = -1e4; });
      kit.update(ctx.time, 0.3 + 0.5 * ctx.weather.rainIntensity);
      field.setMirror(ctx.camMode === 'Cockpit');
      field.update(ctx.camera, wheels, dt);
      M.update(ctx.camera.position, { wet: ctx.weather.wetness, night: !!ctx.map._isNight });
      M.site?.update(!!ctx.map._isNight, ctx.weather.wetness);
      const S = M.f.S, q = M.f.near(p.x - M.off.x, p.z - M.off.z);
      const honba = M.id === 'honba', end = q.d < 12 && !ctx.paused ? (q.s > S.len - 28 && !honba ? 1 : q.s < 26 ? -1 : 0) : 0;
      if (!end) armed = true;
      else if (armed && ctx.car.speedMS > 1) { armed = false; ctx.teleportTo(honba ? { ...ctx.teleports.haquang2, label: 'Ra QL.1A, về lại Nha Trang' } : end > 0 ? { x: -803 + OFS.x, y: 46.7, z: -170 + OFS.z, yaw: 90, label: 'Hết đèo Khánh Lê — vào TP. Đà Lạt' } : ctx.teleports.haquang2); }
    } else if (p.x < ctx.cityWestLimit) {
      // từ Đà Lạt đi ra phía đông, hoặc từ QL.1A rẽ lên đèo
      const x = p.x - OFS.x, z = p.z - OFS.z, east = Math.hypot(x + 772, z + 168) < 13;
      if (!east) armed = true; else if (armed && ctx.car.speedMS > 1) { armed = false; ctx.teleportTo(ctx.teleports.passTop); }
    } else armed = false;
  },
});
