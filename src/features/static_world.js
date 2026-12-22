// Bớt việc cho CPU: nhà cửa, cột, biển, núi nghỉ tính vị trí mỗi khung (core/static_group.js); vật đặc một màu gộp lệnh vẽ
// (core/merge_solid.js); bóng của xe và tháp gộp lưới (core/shadow_proxy.js); xe trong khoang lái thì vẽ xe trước, phố sau.
import { registerFeature } from '../core/features.js';
import { freezeTree, skipWhenHidden, staticTick } from '../core/static_group.js';
import { mergeSolidMeshes, mergeSolidInstances, syncSolidPalettes } from '../core/merge_solid.js';
import { addShadowProxy, hookShadowProxies } from '../core/shadow_proxy.js';
import { singlePass } from '../core/render_tweaks.js';

const MOVING = /VehicleFleet|People|TramHuong/; // nhóm có vật tự chạy
const TINY = /^(CanGat|Khoang_)/; // cần gạt, cần số, bàn đạp: cử động và bé tí, bóng không thấy được
let first = [], cockpit = false; // lưới đục của xe
const order = () => { for (const m of first) m.renderOrder = cockpit ? -20 : 0; };

function carParts(car) {
  first = [];
  car.carGroup.traverse((m) => {
    const mt = Array.isArray(m.material) ? m.material[0] : m.material;
    if (m.isMesh && mt && !mt.transparent && !(mt.transmission > 0) && (!m.renderOrder || m.renderOrder === -20) && m.name !== 'BongGop') first.push(m);
  });
}
function carShadow(car) {
  if (car._shadowProxy || !car.modelWrap) return;
  car.carGroup.traverse((o) => { if (TINY.test(o.name)) o.castShadow = false; });
  car._shadowProxy = [...(car.wheels || []).flatMap((w) => addShadowProxy(w.spinNode)), ...addShadowProxy(car.modelWrap, (o) => /Steering|Wheel_/.test(o.name))];
}

registerFeature({
  id: 'static-world',
  order: 990,
  init(ctx) {
    const { map, car } = ctx;
    hookShadowProxies(ctx.renderer);
    const nt = map.ntGroup;
    nt?.updateMatrixWorld(true);
    let saved = 0;
    const each = (o) => { // nhóm công trình, cột đèn từng ô phố
      if (o.name === 'NT_StreetLife' || o.name === 'NT_RealLandmarks_And_POIs') saved += mergeSolidMeshes(o) + mergeSolidInstances(o);
      else if (o.name === 'NT_TramHuong_And_Square24') { for (const c of o.children) if (c.name === 'NT_Square24_Merged') saved += mergeSolidMeshes(c); }
      else if (o.name === 'NT_City_OSM') for (const g of o.children) if (g.name === 'NT_Props') for (const t of g.children) saved += mergeSolidInstances(t);
    };
    (nt?.children || []).slice().forEach(each);
    ctx.mergedDraws = saved;
    nt?.traverse((o) => { if (o.name === 'TT_Petals') addShadowProxy(o.parent); });
    singlePass(ctx.scene);
    for (const c of nt?.children || []) if (c.children.length && !MOVING.test(c.name)) freezeTree(c);
    if (map.mountain) freezeTree(map.mountain.group);
    skipWhenHidden(map.otherRegion); // khu khác (Đà Lạt, Hà Nội) có vật tự chạy: chỉ nghỉ khi đang ẩn
    skipWhenHidden(ctx.player?.root);
    carShadow(car); carParts(car);
  },
  onVehicleChange(car) { carShadow(car); carParts(car); order(); },
  onCameraModeChange(mode) {
    // Trong khoang lái, táp-lô và cột kính che ~60 % màn hình: vẽ trước thì card khỏi tô phần phố nằm khuất phía sau
    cockpit = mode === 'Cockpit'; order();
  },
  update() { staticTick(); syncSolidPalettes(); },
});
