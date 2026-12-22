// Cho nhà cửa, cột, biển, núi nghỉ tính vị trí mỗi khung (src/core/static_group.js); xe trong khoang lái thì vẽ xe trước, phố sau.
import { registerFeature } from '../core/features.js';
import { freezeStatic, staticTick } from '../core/static_group.js';

const MOVING = /VehicleFleet|People|TramHuong/; // nhóm có vật tự chạy
const first = []; // lưới đục của xe

registerFeature({
  id: 'static-world',
  order: 990,
  init(ctx) {
    const { map, car } = ctx;
    (map.ntGroup?.children || []).forEach((c, i) => { if (c.children.length && !MOVING.test(c.name)) freezeStatic(c, i); });
    if (map.mountain) freezeStatic(map.mountain.group, 3);
    // khu khác (Đà Lạt, Hà Nội) có vật tự chạy: chỉ nghỉ khi đang ẩn
    const o = map.otherRegion;
    if (o) { const f = o.updateMatrixWorld; o.updateMatrixWorld = function (force) { if (force || this.visible) f.call(this, force); }; }
    car.carGroup.traverse((m) => {
      const mt = Array.isArray(m.material) ? m.material[0] : m.material;
      if (m.isMesh && mt && !mt.transparent && !(mt.transmission > 0) && !m.renderOrder) first.push(m);
    });
  },
  onCameraModeChange(mode) {
    // Trong khoang lái, táp-lô và cột kính che ~60 % màn hình: vẽ trước thì card khỏi tô phần phố nằm khuất phía sau
    for (const m of first) m.renderOrder = mode === 'Cockpit' ? -20 : 0;
  },
  update() { staticTick(); },
});
