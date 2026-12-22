// Khu đèo Khánh Lê: điểm dịch chuyển, bản đồ nhỏ, cập nhật địa hình mỗi khung, và nối đường ở hai đầu đèo.
import { registerFeature } from '../core/features.js';
import { OTHER_MAPS_OFFSET as OFS } from '../world.js';

let armed = false, note = '';

function minimapCanvas(M) {
  const f = M.f, n = 1024, h = 3600, cv = document.createElement('canvas'); cv.width = cv.height = n;
  const c = cv.getContext('2d'), im = c.createImageData(n, n), m = 257, H = new Float32Array(m * m);
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) H[j * m + i] = f.dem(-h + i * 2 * h / (m - 1), -h + j * 2 * h / (m - 1));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = Math.min(m - 2, x >> 2), j = Math.min(m - 2, y >> 2), k = j * m + i, dx = H[k + 1] - H[k], dz = H[k + m] - H[k], s = Math.max(0.25, Math.min(1.5, 0.8 + (dx + dz) * 0.022)), e = Math.max(0, Math.min(1, (H[k] + 100) / 1100)), o = (y * n + x) * 4;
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
    const L = M.f.S.len, a = M.at(60, 2.0), T = ctx.teleports;
    Object.assign(T.pass, { x: a.x, y: a.y + 0.65, z: a.z, yaw: a.yaw });
    const top = M.at(L - 90, -2.0, -1);
    T.passTop = { x: top.x, y: top.y + 0.65, z: top.z, yaw: top.yaw, label: 'Đỉnh đèo Khánh Lê — xuống dốc về Khánh Vĩnh, Nha Trang' };
    ctx.minimap?.setAlt?.(minimapCanvas(M), { x0: M.off.x - 3600, x1: M.off.x + 3600, z0: M.off.z - 3600, z1: M.off.z + 3600 });
  },
  update(dt, ctx) {
    const M = ctx.map.mountain, p = ctx.car.carGroup.position;
    if (!M) return;
    if (ctx.map.inMountain) {
      M.update(ctx.camera.position, { wet: ctx.weather.wetness, night: !!ctx.map._isNight });
      const S = M.f.S, q = M.f.near(p.x - M.off.x, p.z - M.off.z);
      const end = q.d < 12 && !ctx.paused ? (q.s > S.len - 28 ? 1 : q.s < 26 ? -1 : 0) : 0;
      if (!end) armed = true;
      else if (armed && ctx.car.speedMS > 1) { armed = false; ctx.teleportTo(end > 0 ? { x: -742 + OFS.x, y: 45.7, z: -159 + OFS.z, yaw: 75, label: 'Hết đèo Khánh Lê — vào TP. Đà Lạt' } : ctx.teleports.haquang2); }
    } else if (p.x < ctx.cityWestLimit) {
      // từ Đà Lạt đi ra phía đông, hoặc từ QL.1A rẽ lên đèo
      const x = p.x - OFS.x, z = p.z - OFS.z, east = Math.hypot(x + 672, z + 120) < 16;
      if (!east) armed = true; else if (armed && ctx.car.speedMS > 1) { armed = false; ctx.teleportTo(ctx.teleports.passTop); }
    } else armed = false;
  },
});
