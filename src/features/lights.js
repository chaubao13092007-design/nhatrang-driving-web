// Gom mọi nguồn sáng nhỏ ban đêm vào lưới đèn (src/light_grid_2d.js): đèn đường, đèn phanh/đèn hậu xe người chơi...
import { Vector3 } from 'three';
import { registerFeature } from '../core/features.js';
import { LightGrid } from '../light_grid_2d.js';

const LEVEL = { Thap: 0, Vua: 4, Cao: 6, SieuThuc: 8 }; // số đèn xét mỗi điểm ảnh
const DOWN = [0, -1, 0], LAMP = [150, 112, 66];
const grid = new LightGrid();
let per = 4;
const _p = new Vector3(), _b = new Vector3();
const tail = [0, 1].map(() => ({ x: 0, y: 0, z: 0, r: 13, c: [0, 0, 0], dir: [0, 0, 0], cos: 0.05, fog: 0.35 }));

function streetLamps(ctx) {
  const list = [];
  for (const [x, z, yaw, y] of ctx.map.city?.data?.lamps || []) {
    list.push({ x: x - Math.sin(yaw) * 2.04, y: (y ?? 0.15) + 8.42, z: z - Math.cos(yaw) * 2.04, r: 27, c: LAMP, dir: DOWN, cos: 0.22, fog: 1 });
  }
  return list;
}

registerFeature({
  id: 'lights',
  order: 70,
  init(ctx) {
    ctx.lightGrid = grid;
    grid.setStatic(streetLamps(ctx));
    // vật liệu trong khoang lái: nóc xe che đèn trên cao
    ctx.car.modelWrap?.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (m?.isMeshStandardMaterial && (/Interior|Steering|DashCluster/.test(o.name) || /Interior|Cabin|Fabric/i.test(m.name || ''))) { m.defines = { ...m.defines, LG_CABIN: '' }; m.needsUpdate = true; }
      }
    });
    this.onPresetChange(ctx.gfx.name);
  },
  onPresetChange(name) { per = LEVEL[name] ?? 4; },
  update(dt, ctx) {
    const on = per > 0 && !!ctx.map._isNight;
    grid.setEnabled(on, per);
    if (!on) return;
    grid.begin();
    const { car } = ctx, g = car.carGroup;
    // đèn hậu + đèn phanh xe mình hắt đỏ xuống đường phía sau
    const k = (car.headlightsOn ? 1.1 : 0) + (car.brakePedal > 0.02 ? 7 : 0);
    if (k > 0) {
      _b.set(0, -0.12, 1).normalize().applyQuaternion(g.quaternion);
      for (let i = 0; i < 2; i++) {
        const t = tail[i]; g.localToWorld(_p.set(i ? 0.68 : -0.68, 0.33, 2.32));
        t.x = _p.x; t.y = _p.y; t.z = _p.z; t.c[0] = k; t.c[1] = k * 0.035; t.c[2] = k * 0.02;
        t.dir[0] = _b.x; t.dir[1] = _b.y; t.dir[2] = _b.z;
        grid.add(t);
      }
    }
    const f = ctx.player?.active ? ctx.player.pos : g.position;
    grid.commit(f.x, f.z);
  },
});
