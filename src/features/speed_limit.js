// Biển tốc độ tối đa cạnh bản đồ GPS: đổi theo đoạn đường đang chạy (thẻ maxspeed của OSM; đoạn không ghi thì theo Thông tư
// 38/2024/TT-BGTVT trong khu đông dân cư: 60 km/h đường đôi hoặc một chiều nhiều làn, 50 km/h đường còn lại).
// Quá tốc độ → viền nháy. Đi ngược chiều đường một chiều quá 2 giây → nhắc một lần.
import { registerFeature } from '../core/features.js';

const css = `
#speed-limit{position:fixed;left:150px;bottom:134px;z-index:21;width:50px;height:50px;border-radius:50%;box-sizing:border-box;border:6px solid #c4161c;background:#fff;color:#111214;
 font:700 21px/38px "Roboto Condensed","Arial Narrow",Arial,sans-serif;text-align:center;pointer-events:none;box-shadow:0 4px 14px rgba(0,0,0,.45);font-variant-numeric:tabular-nums}
#speed-limit[hidden]{display:none}
#speed-limit.over{animation:sl-over .7s ease-in-out infinite alternate}
@keyframes sl-over{to{box-shadow:0 0 0 7px rgba(196,22,28,.6)}}
@media (prefers-reduced-motion:reduce){#speed-limit.over{animation:none;box-shadow:0 0 0 6px rgba(196,22,28,.6)}}
body.cinema-mode #speed-limit{display:none}`;

let el, acc = 0, shown = 0, wrongT = 0, warned = null;

registerFeature({
  id: 'speed-limit',
  order: 60,
  init() {
    const st = document.createElement('style');
    st.textContent = css;
    el = document.createElement('div');
    el.id = 'speed-limit'; el.hidden = true; el.title = 'Tốc độ tối đa của đoạn đường này';
    document.head.append(st); document.body.append(el);
  },
  update(dt, ctx) {
    acc += dt;
    if (acc < 0.25 || ctx.paused) return;
    const step = acc; acc = 0;
    const city = ctx.map.city, p = ctx.car.carGroup.position, e = ctx.car.carGroup.matrixWorld.elements;
    const L = Math.hypot(e[8], e[10]) || 1, fx = -e[8] / L, fz = -e[10] / L; // mũi xe là -Z
    const r = city?.contains(p.x, p.z) ? city.roadInfo(p.x, p.z, fx, fz) : null;
    if (!r) { el.hidden = true; shown = 0; return; }
    if (r.limit !== shown) { shown = r.limit; el.textContent = shown; }
    el.hidden = false;
    const v = ctx.car.speedMS * 3.6;
    el.classList.toggle('over', Math.abs(v) > shown + 3);
    const wrong = r.oneway && r.dist < 9 && v > 12 && (r.dx * fx + r.dz * fz) * r.oneway < -0.8;
    wrongT = wrong ? wrongT + step : 0;
    if (!wrong && wrongT === 0 && v > 12 && warned === r.name && r.oneway) warned = null;
    if (wrongT > 2 && warned !== r.name) { warned = r.name; ctx.hud.showToast(`⛔ Đang đi NGƯỢC CHIỀU đường ${r.name}`, 3600); }
  },
});
