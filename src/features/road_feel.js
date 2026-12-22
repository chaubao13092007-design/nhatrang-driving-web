// Nối mặt đường vật lý vào xe: thời tiết → vũng nước, nắp cống → dằn nhẹ, công tắc bật/tắt, nhắc khi phanh quá nóng.
import { registerFeature } from '../core/features.js';
import { RoadSurface } from '../surface_physics.js';

const KEY = 'nt_road_feel';
const HOT_C = 380; // má phanh bắt đầu mờ
let hotWarned = 0;

registerFeature({
  id: 'road-feel',
  order: 10,
  init(ctx) {
    const west = ctx.cityWestLimit;
    const road = new RoadSurface({ inCity: (x) => x > west });
    road.setCovers(ctx.map.streetLife?.stats?.drainPoints || ctx.map.streetLife?.drainPoints);
    ctx.road = ctx.car.road = road;

    const btn = document.getElementById('btn-roadfeel');
    const sync = () => {
      if (!btn) return;
      btn.textContent = `🛣️ Mặt đường vật lý: ${road.enabled ? 'BẬT' : 'TẮT'}`;
      btn.classList.toggle('active', road.enabled);
    };
    try { road.enabled = localStorage.getItem(KEY) !== '0'; } catch { /* trình duyệt chặn lưu */ }
    sync();
    btn?.addEventListener('click', () => {
      road.enabled = !road.enabled;
      try { localStorage.setItem(KEY, road.enabled ? '1' : '0'); } catch { /* bỏ qua */ }
      sync();
      ctx.hud.showToast(road.enabled ? 'Mặt đường vật lý: BẬT (nhám nhẹ, nắp cống, vũng nước)' : 'Mặt đường vật lý: TẮT (đường phẳng lý tưởng)');
    });
  },
  onVehicleChange(car, ctx) { car.road = ctx.road; },
  update(dt, ctx) {
    ctx.road.setWeather(ctx.weather.wetness);
    ctx.road.sand = ctx.surface === 'sand';
    ctx.road.loose = ctx.map.inMountain ? ctx.map.mountain : null;
    hotWarned = Math.max(0, hotWarned - dt);
    const t = Math.max(ctx.car.wheels[0].discT || 0, ctx.car.wheels[1].discT || 0);
    if (t > (ctx.car.C.brakeHotC ?? HOT_C) && hotWarned === 0 && !ctx.paused) {
      hotWarned = 25;
      ctx.hud.showToast(`Phanh đang rất nóng (${Math.round(t / 10) * 10}°C) — về số thấp để hãm bằng động cơ`, 4200);
    }
  },
});
