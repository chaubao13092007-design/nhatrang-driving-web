// Không khí theo giờ, thời tiết và nơi chốn: mù nhẹ ven biển, hơi nước khi mưa, sương đêm quanh đèn, biển sương dưới đèo lúc sáng sớm.
// Đổ số vào src/volumetrics.js + src/ssr_pass.js; cách vẽ xem src/atmosphere_pass.js.
import { registerFeature } from '../core/features.js';
import { troi } from '../bau_troi.js';

const LEVEL = {
  Thap: { ssr: 0, vol: 0 }, Vua: { ssr: 20, vol: 8, lights: 2, gi: [1, 4] }, Cao: { ssr: 28, vol: 14, lights: 3, gi: [2, 7] }, SieuThuc: { ssr: 40, vol: 20, lights: 4, gi: [3, 9] },
};
// mù đều (1/m) lúc trời quang; sương thung lũng (chỉ khu đèo): độ đặc và cao độ mặt trên tính từ chân đèo (m)
const TIME = {
  dawn: { haze: 0.00080, sea: 0.0034, top: 300, xa: 0.00021, tia: 0.26 }, noon: { haze: 0.00030, sea: 0, top: 0, xa: 0.00012, tia: 0.16 },
  sunset: { haze: 0.00080, sea: 0.0020, top: 210, xa: 0.00017, tia: 0.24 }, night: { haze: 0.0011, sea: 0.0045, top: 260 },
};
// Hòn Bà: tầng mây vắt ngang sườn núi. Chỉ dày lên khi xe lên gần mây (chân núi trời vẫn quang); lên khỏi mây thì nhìn xuống biển mây
const HONBA = { dawn: [0.0100, 1130], noon: [0.0040, 1000], sunset: [0.0065, 1060], night: [0.0060, 1080] };
const cur = { haze: 0, low: 0, sea: 0, top: 200 };
let key = '';

registerFeature({
  id: 'atmosphere',
  order: 75, // sau lưới đèn
  init(ctx) { ctx.postfx.atmos.sun = ctx.map.sun; ctx.postfx.atmos.mu = { map: ctx.map, scene: ctx.scene, dac: 0, tat: 0, goc: 0, tran: 1, am: 0 }; this.onPresetChange(ctx.gfx.name, ctx); },
  onPresetChange(name, ctx) { ctx.postfx.atmos.configure(LEVEL[name] || LEVEL.Vua); },
  update(dt, ctx) {
    const { map, weather, car, postfx } = ctx, A = postfx.atmos, u = A.vol.u, mode = map._timeMode || 'dawn', T = TIME[mode] || TIME.dawn, rain = weather.rainIntensity;
    A.wet = weather.wetness;
    A.ssr.mat.uniforms.uRain.value = rain; A.ssr.mat.uniforms.uTime.value = u.uTime.value = ctx.time;
    const X = A.mu, nui = !!map.inMountain; X.dac = (T.xa || 0) * (nui ? 0.8 : 1) * (1 + (weather.fogMult - 1) * 1.6); X.tat = nui ? 0.0012 : 0.0035; X.goc = nui ? car.carGroup.position.y - 60 : 0; X.tran = 0.9; X.am = weather.overcast; X.tia = (T.tia || 0) * weather.sunMul * weather.sunMul;
    const mt = map.inMountain && map.mountain, damp = Math.max(0, weather.overcast - 0.3);
    const want = {
      haze: T.haze * (mt ? 1.5 : 1) * (1 + damp * 1.2) + rain * 0.0022,
      low: rain * 0.0040 + (mt ? 0.0010 : 0), // hơi nước sát đất
      sea: mt ? T.sea + rain * 0.005 : 0,
      top: mt ? Math.max(T.top, rain * 420) : 200,
    };
    if (mt && mt.id === 'honba') {
      const [d, top] = HONBA[mode] || HONBA.dawn, h = Math.min(1, Math.max(0, (car.carGroup.position.y - (top - 330)) / 280));
      want.sea = d * h * h * (3 - 2 * h) * (0.75 + 0.5 * weather.overcast) + rain * 0.004; want.top = top + rain * 120;
    }
    const k2 = `${mode}|${mt ? mt.id : 0}`, k = k2 !== key ? 1 : 1 - Math.exp(-dt / 4); key = k2; // đổi giờ / đổi khu: đặt ngay; đổi thời tiết: chuyển dần
    for (const n in cur) cur[n] += (want[n] - cur[n]) * k;
    u.uHaze.value.set(cur.haze, cur.low, mt ? 0.12 : 0.30);
    u.uGround.value = mt ? car.carGroup.position.y - 0.5 : 0;
    u.uSea.value.set(cur.sea > 1e-5 ? cur.sea : 0, cur.top, 45);
    u.uSunDir.value.copy(map.lightDir);
    u.uSun.value.copy(map.sun.color).multiplyScalar(map._isNight ? 0 : map._baseSunIntensity * 1.4 * weather.sunMul * weather.sunMul);
    if (map._isNight) u.uAmb.value.copy(ctx.scene.fog.color); else u.uAmb.value.copy(troi.nen).multiplyScalar(0.7).lerp(ctx.scene.fog.color, weather.overcast);
    const fc = ctx.scene.fog.color; u.uHor.value.set(fc.r, fc.g, fc.b, mt ? 0.92 : 0);
    const lit = car.headlightsOn && (map._isNight || rain > 0.4), I = car.headSpotL?.intensity || 0, hi = car.highBeam || car.flashTimer > 0;
    u.uHead.value.set(lit ? (hi ? 1350 : I) : 0, lit && hi ? I : 0);
    if (lit) u.uCarInv.value.copy(car.carGroup.matrixWorld).invert();
    if (ctx.vfx) ctx.vfx.realBeam = A.volOn; // chùm đèn pha thật trong sương thay cho nón sáng giả
  },
});
