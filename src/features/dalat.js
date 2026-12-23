// Chợ đêm Đà Lạt: nạp khu khi đi tới, chuyển sang ban đêm, cập nhật người đi chợ, mặt tiền, cây thông, đèn, bản đồ nhỏ.
import { registerFeature } from '../core/features.js';
import { makeForestKit, ForestField } from '../forest_kit.js';
import { LAYER_MAIN_ONLY } from '../city_nt.js';
import { themChiTiet } from './chi_tiet.js';
import { buildDaLat } from '../dalat_market.js';
import { setPlateProvince } from '../vehicles_ai.js';
import { freezeTree } from '../core/static_group.js';
import { singlePass } from '../core/render_tweaks.js';

const LEVEL = { Thap: 0, Vua: 1, Cao: 2, SieuThuc: 3 };
let field = null, kit = null, trong = false, lx = 1e9, lz = 1e9;

function cay(ctx, R) {
  kit = ctx.forestKit ||= makeForestKit(); if (!kit.baked) { kit.bake(ctx.renderer); for (const m of [kit.nearMat, kit.midMat, kit.groundMat, kit.impMat]) m.color.setRGB(0.84, 0.73, 0.80); }
  field = new ForestField({ kit, parent: ctx.scene, layer: LAYER_MAIN_ONLY, camera: ctx.camera, provider: R.provider, groundAt: (x, z, G) => { G.y = 0; G.nx = G.nz = 0; G.ny = 1; G.kind = 3; return G; } });
  field.setQuality(Math.min(1, LEVEL[ctx.gfx.name] ?? 1));
}
async function nap(ctx) {
  const map = ctx.map; if (map.daLat) return map.daLat;
  const R = await buildDaLat({ RAPIER: map.RAPIER, world: map.world, parent: map.scene, shared: map.city.shared, renderer: ctx.renderer }); themChiTiet(R.group);
  R.group.visible = false; freezeTree(R.group); singlePass(R.group); R.setQuality(ctx.gfx.name); R.setNight(!!map._isNight); map.daLat = R;
  for (const l of R.denTheGioi()) { l.dem = l.cho; ctx.lightGrid?.addStatic(l); } // lưới đèn chỉ chạy ban đêm nên đèn sạp không cần tắt riêng
  return R;
}

registerFeature({
  id: 'dalat',
  order: 16,
  init(ctx) {
    const T = ctx.teleports, map = ctx.map; if (!map.city?.shared) return;
    const load = () => (ctx.hud.showToast('Đang dựng chợ đêm Đà Lạt…', 15000), nap(ctx).then((R) => {
      Object.assign(T.dalat, R.diem('ntmk_nam', 84, -1.9)); delete T.dalat.load;
      Object.assign(T.dalatVao, R.diem('tranquoctoan', (R.D.tim.tranquoctoan.length - 1) * 2 - 26, -2.6)); delete T.dalatVao.load;
    }));
    T.dalat.load = load; T.dalatVao = { label: 'Hết đèo Khánh Lê — vào trung tâm TP. Đà Lạt', load };
    const old = ctx.hud.mountainAt; ctx.hud.mountainAt = (p) => (map.inDaLat ? `TP. ĐÀ LẠT • ${(map.daLat.tenDuong(p.x, p.z) || 'Khu chợ').toUpperCase()}` : old?.(p));
  },
  onPresetChange(name, ctx) { ctx?.map?.daLat?.setQuality(name); field?.setQuality(Math.min(1, LEVEL[name] ?? 1)); },
  update(dt, ctx) {
    const R = ctx.map.daLat; if (field) field.group.visible = !!ctx.map.inDaLat; if (!R) return;
    if (!ctx.map.inDaLat) { if (trong) setPlateProvince('79'); trong = false; return; }
    const c = ctx.camera.position, xa = Math.hypot(c.x - lx, c.z - lz) > 120; lx = c.x; lz = c.z;
    if (!trong) { // vừa tới: chợ đêm thì phải là ban đêm (người chơi đổi giờ lại được)
      trong = true; setPlateProvince('49'); const s = document.getElementById('time-select'); if (s && s.value !== 'night' && !ctx.map._isNight) { s.value = 'night'; s.dispatchEvent(new Event('change')); }
      ctx.minimap?.setAlt?.(...(R.mini ||= R.minimap()));
    }
    if (!field) cay(ctx, R); if (xa) field.prime(ctx.camera);
    kit.update(ctx.time, 0.25 + 0.4 * ctx.weather.rainIntensity); field.setMirror(ctx.camMode === 'Cockpit'); field.update(ctx.camera, null, dt);
    R.update(ctx.paused ? 0 : dt, ctx.time, ctx.camera, ctx.car, ctx.weather.rainIntensity, xa);
  },
});
