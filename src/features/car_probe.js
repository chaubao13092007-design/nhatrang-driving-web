// Xe phản chiếu đúng nhà cửa, cây, đèn đường quanh nó (chế độ Cao và Siêu thực). Thấp/Vừa vẫn phản chiếu bầu trời chung.
import { registerFeature } from '../core/features.js';
import { EnvProbe } from '../env_probe.js';

let probe = null, mats = [], on = false, applied = false;

function collect(car) {
  const set = new Set();
  car.modelWrap?.traverse((o) => {
    if (!o.isMesh || /Interior|Steering|DashCluster/.test(o.name)) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m?.isMeshStandardMaterial && !/Interior|Cabin|Fabric/i.test(m.name || '')) set.add(m);
    }
  });
  mats = [...set];
}
function apply(tex) {
  for (const m of mats) { m.envMap = tex; m.needsUpdate = true; }
  applied = !!tex;
}

registerFeature({
  id: 'car-probe',
  order: 80,
  init(ctx) { collect(ctx.car); },
  onVehicleChange(car) { if (applied) apply(null); collect(car); },
  onPresetChange(name) {
    on = name === 'Cao' || name === 'SieuThuc';
    if (!on && applied) apply(null);
  },
  update(dt, ctx) {
    if (!on || ctx.paused) return;
    probe ||= new EnvProbe(ctx.renderer, ctx.scene);
    const { car, weather, vfx, map, player } = ctx;
    _p.copy(car.carGroup.position); _p.y += 0.6;
    hide[0] = car.carGroup; hide[1] = car.contactShadow; hide[2] = weather.rainMesh; hide[3] = weather.splashMesh;
    hide[4] = vfx.smokePoints; hide[5] = player.active ? null : player.root || null;
    probe.update(dt, _p, `${map._timeMode}|${Math.round(weather.overcast * 12)}|${Math.round(weather.darken * 12)}`, hide, () => map.city?.setRoadReflection?.(null, 0, 1, 1));
    if (!applied && probe.texture && probe.t >= 1) apply(probe.texture);
  },
});
import { Vector3 } from 'three';
const _p = new Vector3(), hide = [];
