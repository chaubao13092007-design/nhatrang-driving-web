import { Object3D } from 'three';

// VẬT ĐỨNG YÊN: three.js mỗi lần vẽ (cảnh chính, từng gương, ảnh phản chiếu) đều đi hết cây vật thể để tính lại vị trí, kể cả vật
// đang ẩn. Nhà, cột, biển báo... gần 4.000 vật không bao giờ động đậy → chỉ dò lại 1 lần mỗi PERIOD khung.
// Bẫy: cha nào còn matrixAutoUpdate thì LUÔN gọi con với force = true, nên phải bỏ qua force, không thì nhóm chẳng bao giờ được nghỉ.
// Vật mới thêm vào (add) thì cả nhánh được dò lại ngay khung đó.
const PERIOD = 45;
let frame = 0, serial = 0;
export function staticTick() { frame++; }
export function freezeStatic(root) {
  if (!root || root._thaw) return;
  const full = root.updateMatrixWorld, phase = (serial++ * 7) % PERIOD; // các nhóm lệch nhau cho khỏi dồn vào một khung
  let next = 0;
  root.updateMatrixWorld = function (force) {
    if (frame < next) return;
    next = next ? frame + PERIOD : frame + 1 + phase;
    full.call(this, force);
  };
  root._thaw = () => { next = Math.min(next, frame); };
}
// Nhóm to thì cho từng nhánh con nghỉ riêng: mỗi khung chỉ dò một ít, không dồn cả nghìn vật vào một khung
export function freezeTree(root, big = 60) {
  let n = 0; root.traverse(() => n++);
  if (n > big) for (const c of root.children) if (c.children.length) freezeTree(c, big);
  freezeStatic(root);
}
// Nhóm có lúc ẩn hẳn (khu khác, nhân vật khi đang ngồi trong xe): ẩn thì khỏi tính
export function skipWhenHidden(o) {
  if (!o) return;
  const f = o.updateMatrixWorld;
  o.updateMatrixWorld = function (force) { if (this.visible) f.call(this, force); };
}
const add = Object3D.prototype.add;
Object3D.prototype.add = function (...a) {
  add.apply(this, a);
  for (let p = this; p; p = p.parent) p._thaw?.();
  return this;
};
