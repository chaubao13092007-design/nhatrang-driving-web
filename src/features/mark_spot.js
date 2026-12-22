// F9: đánh dấu chỗ đường sai so với ngoài đời. Lưu vào máy và chép cả danh sách (toạ độ game + link Google Maps) vào bộ nhớ tạm để dán gửi đi.
import { registerFeature } from '../core/features.js';

const KEY = 'nt_mark_spots';
const LAT0 = 12.2405598, LON0 = 109.1969531; // gốc bản đồ = Tháp Trầm Hương (nt_city.json → origin)

const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
const line = (m, i) => {
  const lat = LAT0 - m.z / 110624, lon = LON0 + m.x / 108805;
  return `${i + 1}. ${m.road || 'đường không tên'} (x ${m.x}, z ${m.z}, hướng ${m.h}°) https://www.google.com/maps/@${lat.toFixed(6)},${lon.toFixed(6)},90m/data=!3m1!1e3`;
};

registerFeature({
  id: 'mark-spot',
  order: 95,
  init(ctx) {
    ctx.keymap.on('mark-spot', async () => {
      const p = ctx.car.carGroup.position, e = ctx.car.carGroup.matrixWorld.elements;
      const r = ctx.map.city?.contains(p.x, p.z) ? ctx.map.city.roadInfo(p.x, p.z, -e[8], -e[10]) : null;
      const list = [...load(), { x: Math.round(p.x), z: Math.round(p.z), h: Math.round((Math.atan2(-e[8], e[10]) * 180 / Math.PI + 360) % 360), road: r?.name || '' }].slice(-40);
      try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* chế độ ẩn danh: chỉ chép */ }
      let ok = true;
      try { await navigator.clipboard.writeText(list.map(line).join('\n')); } catch { ok = false; }
      ctx.hud.showToast(ok ? `Đã đánh dấu chỗ thứ ${list.length} và chép danh sách, dán (Ctrl+V) để gửi` : `Đã đánh dấu chỗ thứ ${list.length}`, 3200);
    });
  },
});
