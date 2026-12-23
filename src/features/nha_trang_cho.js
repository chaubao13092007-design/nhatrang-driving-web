// Chợ Đầm (src/cho_dam.js): dựng khi xe tới gần lần đầu, cập nhật sạp và người mỗi khung.
import { registerFeature } from '../core/features.js';
import { buildChoDam, CHO_DAM } from '../cho_dam.js';

const MUC = { Thap: 40, Vua: 90, Cao: 130, SieuThuc: 160 };
let cho = null;
registerFeature({
  id: 'cho-dam',
  order: 60,
  init(ctx) {
    const map = ctx.map; if (!map.ntGroup) return;
    cho = map.choDam = buildChoDam({ RAPIER: map.RAPIER, world: map.world, parent: map.ntGroup });
    cho.setNight(map._isNight); cho.setLevel(MUC[ctx.gfx.name] ?? 90);
  },
  onPresetChange(name) { cho?.setLevel(MUC[name] ?? 90); },
  update(dt, ctx) {
    if (!cho || ctx.map.inMountain || ctx.camera.position.x < ctx.cityWestLimit) return;
    cho.setNight(ctx.map._isNight); cho.update(ctx.paused ? 0 : dt, ctx.time, ctx.camera.position, ctx.car.carGroup.position, ctx.car.speedMS || 0, ctx.weather.rainIntensity);
  },
});
export { CHO_DAM };
