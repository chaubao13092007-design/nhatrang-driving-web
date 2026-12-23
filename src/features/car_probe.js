// Xe phản chiếu đúng nhà cửa, cây, đèn đường quanh nó (chế độ Cao và Siêu thực). Thấp/Vừa vẫn phản chiếu bầu trời chung.
import { registerFeature } from '../core/features.js';
import { EnvProbe } from '../env_probe.js';

let body = [];
let probe = null, mats = [], on = false, applied = false;

function collect(car, mirrors) {
  const set = new Set();
  car.modelWrap?.traverse((o) => {
    if (!o.isMesh || /Interior|Steering|DashCluster/.test(o.name)) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m?.isMeshStandardMaterial && !/Interior|Cabin|Fabric/i.test(m.name || '')) set.add(m);
    }
  });
  if (mirrors?.fallbackMat) set.add(mirrors.fallbackMat);
  mats = [...set];
}
let muon = false;
function tra(ctx) { muon = false; ctx.scene.environment = ctx.map.envRT.texture; ctx.weather._envOn = false; }
function apply(tex) {
  for (const m of mats) { m.envMap = tex; m.needsUpdate = true; }
  applied = !!tex;
}

registerFeature({
  id: 'car-probe',
  order: 80,
  init(ctx) { collect(ctx.car, ctx.mirrors); },
  onVehicleChange(car, ctx) { if (applied) apply(null); collect(car, ctx?.mirrors); },
  onPresetChange(name, ctx) {
    on = name === 'Cao' || name === 'SieuThuc';
    if (!on && applied) apply(null);
    if (!on && muon && ctx) tra(ctx);
  },
  update(dt, ctx) {
    if (!on || ctx.paused) return;
    probe ||= new EnvProbe(ctx.renderer, ctx.scene);
    const { car, weather, vfx, map, player } = ctx;
    _p.copy(car.carGroup.position); _p.y += 0.6;
    // ẩn thân xe nhưng GIỮ 2 đèn pha: số đèn trong cảnh đổi là mọi shader phải biên dịch lại một bản riêng (khựng vài giây)
    if (body.length !== car.carGroup.children.length) body = car.carGroup.children.slice();
    hide.length = 7; hide[6] = map.skyLayers?.stars || null; // sao vẽ bằng chấm cỡ cố định: vào ảnh phản chiếu nhỏ thì thành đốm to loang lổ trên kính
    for (const c of body) if (!c.isLight) hide.push(c);
    hide[0] = null; hide[1] = car.contactShadow; hide[2] = weather.rainMesh; hide[3] = weather.splashMesh;
    hide[4] = vfx.smokePoints; hide[5] = player.active ? null : player.root || null;
    probe.update(dt, _p, `${map._timeMode}|${Math.round(weather.overcast * 12)}|${Math.round(weather.darken * 12)}`, hide, () => map.city?.setRoadReflection?.(null, 0, 1, 1));
    if (!applied && probe.texture && probe.t >= 1) apply(probe.texture);
    // ảnh chụp quanh xe cũng làm ánh nền cho cả cảnh: hẻm nhỏ thì tối và ám màu tường, ngã tư thì sáng, mặt đường nắng hắt ấm lên nhà
    if (probe.texture && probe.t >= 1 && !map._isNight) { if (ctx.scene.environment !== probe.texture) ctx.scene.environment = probe.texture; muon = true; }
    else if (muon && map._isNight) tra(ctx);
  },
});
import { Vector3 } from 'three';
const _p = new Vector3(), hide = [];
