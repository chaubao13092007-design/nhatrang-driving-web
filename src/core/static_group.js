// VẬT ĐỨNG YÊN: three.js mỗi lần vẽ (cảnh chính, từng gương, ảnh phản chiếu) đều đi hết cây vật thể để tính lại vị trí, kể cả vật
// đang ẩn. Nhà, cột, biển báo... gần 4.000 vật không bao giờ động đậy → chỉ dò lại 1 lần mỗi PERIOD khung (vật mới nạp vào kịp có chỗ).
// Đo thật trên 780M: bớt 2–3 ms CPU mỗi khung, thêm ~1 ms ở gương.
const PERIOD = 45;
let frame = 0;
export function staticTick() { frame++; }
export function freezeStatic(root, phase = 0) {
  if (!root || root._frozen) return;
  const full = root.updateMatrixWorld;
  let next = 0;
  root._frozen = true;
  root.updateMatrixWorld = function (force) {
    if (!force && frame < next) return;
    next = frame + PERIOD + (phase % 7); // các nhóm lệch nhau cho khỏi dồn vào một khung
    full.call(this, force);
  };
  root.thaw = () => { next = 0; }; // vừa thêm vật cần hiện ngay thì gọi
}
