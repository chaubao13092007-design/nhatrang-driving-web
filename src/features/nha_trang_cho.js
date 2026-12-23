// Chợ Đầm (src/cho_dam.js) và Trần Phú về đêm (src/bien_dem.js): dựng lúc nạp game, cập nhật sạp và người mỗi khung.
import { registerFeature } from '../core/features.js';
import { buildChoDam } from '../cho_dam.js';
import { buildBienDem } from '../bien_dem.js';

const MUC = { Thap: [40, 20], Vua: [90, 40], Cao: [130, 60], SieuThuc: [160, 60] };
let khu = [];
const muc = (ten) => khu.forEach((k, i) => k.setLevel((MUC[ten] || MUC.Vua)[i]));
registerFeature({
  id: 'cho-dam-bien-dem',
  order: 60,
  init(ctx) {
    const map = ctx.map, o = { RAPIER: map.RAPIER, world: map.world, parent: map.ntGroup }; if (!map.ntGroup) return;
    khu = [map.choDam = buildChoDam(o)];
    const tuyen = map.city?.data?.route_tran_phu_north; if (tuyen) khu.push(map.bienDem = buildBienDem({ ...o, tuyen, waterMaterials: map.waterMaterials }));
    for (const k of khu) k.setNight(map._isNight);
    muc(ctx.gfx.name);
  },
  onPresetChange(name) { muc(name); },
  update(dt, ctx) {
    if (!khu.length || ctx.map.inMountain || ctx.camera.position.x < ctx.cityWestLimit) return;
    for (const k of khu) { k.setNight(ctx.map._isNight); k.update(ctx.paused ? 0 : dt, ctx.time, ctx.camera.position, ctx.car.carGroup.position, ctx.car.speedMS || 0, ctx.weather.rainIntensity); }
  },
});
