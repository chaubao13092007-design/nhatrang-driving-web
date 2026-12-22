import * as THREE from 'three';

// Mẹo giảm việc cho CPU, gọi 1 lần lúc khởi động.

// 1) Ảnh bóng: three.js dùng CHUNG một vật liệu độ sâu cho lưới thường và InstancedMesh, cứ đổi qua đổi lại là phải tra lại chương trình
//    shader (~0,05 ms/lần, vài chục lần mỗi khung). Cho InstancedMesh vật liệu độ sâu riêng.
const mk = () => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
const plain = mk(), colored = mk();
Object.defineProperty(THREE.InstancedMesh.prototype, 'customDepthMaterial', {
  configurable: true,
  get() {
    if (this._cdm !== undefined) return this._cdm;
    const m = this.material;
    if (!m || Array.isArray(m) || m.alphaTest > 0 || m.alphaMap || m.displacementMap || this.morphTexture) return undefined;
    return this.instanceColor ? colored : plain;
  },
  set(v) { this._cdm = v; },
});

// 2) Vật trong suốt hai mặt: three.js vẽ 2 lần và đặt needsUpdate 3 lần mỗi khung (dò lại shader từng ấy lần). Vẽ 1 lần cho ra
//    đúng số lớp như cũ, chỉ khác thứ tự mặt trước/sau (mắt không thấy trên kính mỏng, tia nước, bóng mờ).
export function singlePass(root) {
  root.traverse((o) => {
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m && m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass) m.forceSinglePass = true;
  });
}
