// Thân xe tạm bằng hộp khi assets/models/supercar_gt.glb chưa có: trả về đúng hợp đồng của buildSupercarVisual
// (toạ độ mô hình: +Z đầu xe, +X trái, gốc giữa hai cầu trên mặt đất).
import * as THREE from 'three';

export function buildPlaceholderVisual(C) {
  const root = new THREE.Group();
  root.name = 'SupercarPlaceholder';
  const std = (name, color, extra) => new THREE.MeshStandardMaterial({ name, color, roughness: 0.4, metalness: 0.4, ...extra });
  const paint = std('SC_Paint', 0x6e0718), dark = std('SC_Surf', 0x111114, { metalness: 0.1, roughness: 0.8 });
  const box = (w, h, d, x, y, z, m, parent = root) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    b.castShadow = b.receiveShadow = true;
    parent.add(b);
    return b;
  };
  box(1.9, 0.3, 4.3, 0, 0.36, 0, paint);
  box(1.5, 0.05, 1.3, 0, 1.2, -0.45, paint); // mui (để trống quanh mắt cho khoang lái nhìn ra)
  for (const x of [-0.72, 0.72]) for (const z of [0.15, -1.05]) box(0.05, 0.7, 0.05, x, 0.85, z, paint);
  box(1.7, 0.2, 0.9, 0, 0.6, -1.5, paint);
  box(1.6, 0.14, 0.45, 0, 0.73, 0.78, dark); // táp-lô
  const lights = {};
  const lamp = (key, color, x, y, z) => {
    const m = std(`SC_${key}`, color, { emissive: 0x000000 });
    box(0.3, 0.07, 0.04, x, y, z, m);
    (lights[key] ||= []).push(m);
  };
  for (const s of [1, -1]) {
    lamp('head', 0xb8c4d0, s * 0.6, 0.55, 2.16);
    lamp('brake', 0x4a0004, s * 0.6, 0.6, -2.16);
    lamp('rev', 0x8c9298, s * 0.25, 0.45, -2.16);
    lamp(s > 0 ? 'turnL' : 'turnR', 0x3a1c02, s * 0.82, 0.55, 2.15);
    lamp(s > 0 ? 'turnL' : 'turnR', 0x3a1c02, s * 0.85, 0.5, -2.15);
  }
  const R = C.wheelRadius, wheels = {};
  for (const [n, sx, sz] of [['FL', 1, 1], ['FR', -1, 1], ['RL', 1, -1], ['RR', -1, -1]]) {
    const g = new THREE.Group();
    g.position.set(sx * (sz > 0 ? C.trackFront : C.trackRear) / 2, R, sz * C.wheelbase / 2);
    const tyre = new THREE.Mesh(new THREE.CylinderGeometry(R, R, C.tyreWidth, 24).rotateZ(Math.PI / 2), dark);
    g.add(tyre);
    box(C.tyreWidth + 0.01, R * 1.2, 0.06, 0, 0, 0, std('SC_Rim', 0xb0b6be, { metalness: 0.9 }), g);
    root.add(g);
    wheels[n] = g;
  }
  const pivot = new THREE.Group();
  pivot.position.set(0.34, 0.74, 0.5);
  pivot.rotation.set(0.35, Math.PI, 0);
  const steering = new THREE.Group();
  steering.add(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.018, 8, 32), dark));
  box(0.32, 0.03, 0.02, 0, 0, 0, dark, steering);
  pivot.add(steering);
  root.add(pivot);
  const dims = {
    lightPos: new THREE.Vector3(0.6, 0.6, 2.05),
    cluster: { pos: new THREE.Vector3(0.34, 0.86, 0.55), normal: new THREE.Vector3(0, 0.34, -0.94), up: new THREE.Vector3(0, 0.94, 0.34), w: 0.34, h: 0.072 },
  };
  return { root, wheels, calipers: {}, steering, lights, mirrorGlass: {}, eyeModel: new THREE.Vector3(0.36, 1.05, -0.2), dims };
}
