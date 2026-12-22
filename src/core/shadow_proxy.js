import * as THREE from 'three';
import { bakeGeometry } from './merge_solid.js';

// BÓNG ĐỔ GỘP: ảnh bóng chỉ cần hình khối, không cần vật liệu. Xe Vios có 37 mảnh × 2 tầng bóng = 75 lệnh vẽ mỗi khung chỉ để ra một
// cái bóng → dựng sẵn 1–2 lưới gộp chỉ có vị trí, chỉ hiện trong lúc vẽ bóng; các mảnh gốc thôi đổ bóng.
// Chỉ gộp những mảnh KHÔNG động đậy so với `root`; mảnh động thì truyền `skip` hoặc gọi riêng cho nhánh của nó.
const proxies = [];
let hooked = null;

export function hookShadowProxies(renderer) {
  if (hooked) return;
  hooked = renderer;
  const f = renderer.shadowMap.render;
  renderer.shadowMap.render = function (...a) {
    for (const m of proxies) m.visible = true;
    try { return f.apply(this, a); } finally { for (const m of proxies) m.visible = false; }
  };
}

export function addShadowProxy(root, skip = () => false) {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert(), by = new Map(), done = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.castShadow || o.isInstancedMesh || o.isSkinnedMesh || o.customDepthMaterial || skip(o)) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material], g = o.geometry;
    if (mats.some((m) => m && (m.alphaTest > 0 || m.alphaMap || m.displacementMap))) return;
    const matrix = inv.clone().multiply(o.matrixWorld), runs = Array.isArray(o.material) ? g.groups : [{ start: 0, count: g.index ? g.index.count : g.attributes.position.count, materialIndex: 0 }];
    for (const r of runs) {
      const m = mats[r.materialIndex]; if (!m || !m.visible) continue;
      const key = `${m.side}|${m.shadowSide}`;
      if (!by.has(key)) by.set(key, { m, parts: [] });
      by.get(key).parts.push({ geometry: g, matrix, start: r.start, count: r.count });
    }
    done.push(o);
  });
  if (done.length < 2 && !(done[0] && Array.isArray(done[0].material))) return [];
  const out = [];
  for (const { m, parts } of by.values()) {
    const p = new THREE.Mesh(bakeGeometry(parts, false), new THREE.MeshBasicMaterial({ side: m.side, shadowSide: m.shadowSide }));
    p.name = 'BongGop'; p.castShadow = true; p.visible = false; p.userData.keepBasic = true;
    root.add(p); proxies.push(p); out.push(p);
  }
  for (const o of done) o.castShadow = false;
  return out;
}
export function removeShadowProxy(list) {
  for (const p of list) { const i = proxies.indexOf(p); if (i >= 0) proxies.splice(i, 1); p.removeFromParent(); p.geometry.dispose(); p.material.dispose(); }
}
