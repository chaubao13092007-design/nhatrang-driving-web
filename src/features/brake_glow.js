// Đĩa phanh đỏ lên khi nóng. Mô hình có sẵn đĩa phanh sau nan mâm (các ô màu hàng 2–3, cột 4–5 của ảnh atlas bánh),
// nên chỉ vẽ chồng một lớp màu nung đỏ lên đúng các tam giác đó; nan mâm che như thật vì vẫn so độ sâu.
// Bắt đầu ửng ~450 °C, rõ ở 650 °C. Không nóng thì lớp này tắt (không tốn lệnh vẽ).
import { registerFeature } from '../core/features.js';

const T_START = 450, T_CLEAR = 650, T_MAX = 800;
let layers = []; // { wheel, mesh }

function discGeometry(THREE, geo) {
  const pos = geo.attributes.position, uv = geo.attributes.uv, idx = geo.index;
  if (!uv || !idx) return null;
  const out = [];
  for (let i = 0; i < idx.count; i += 3) {
    let u = 0, v = 0, x = 0, y = 0, z = 0;
    for (let k = 0; k < 3; k++) {
      const a = idx.getX(i + k);
      u += uv.getX(a) / 3; v += uv.getY(a) / 3;
      x += pos.getX(a) / 3; y += pos.getY(a) / 3; z += pos.getZ(a) / 3;
    }
    const row = Math.floor(v * 8), col = Math.floor(u * 8);
    if (row < 2 || row > 3 || col < 4 || col > 5 || Math.abs(x) > 0.035 || Math.hypot(y, z) > 0.13) continue;
    out.push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
  }
  if (!out.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', pos); // dùng chung đỉnh với lưới bánh
  g.setIndex(out);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.14);
  return g;
}

function glowMaterial(THREE) {
  const mat = new THREE.MeshBasicMaterial({
    color: 0x000000, transparent: true, opacity: 0, depthWrite: false,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  mat.name = 'Vios_BrakeGlow';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vDisc;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vDisc = position.yz;');
    // vành ma sát (ngoài) sáng nhất, moay-ơ giữa tối hơn
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vDisc;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.a *= mix(0.2, 1.0, smoothstep(0.035, 0.085, length(vDisc)));');
  };
  mat.customProgramCacheKey = () => 'vios-brake-glow';
  return mat;
}

function build(car, THREE) {
  clear();
  if (car.specId && car.specId !== 'vios') return; // dựa trên ảnh atlas bánh Vios; xe khác tự làm đĩa đỏ trong vật liệu
  for (const w of car.wheels) {
    const wheelMesh = w.spinNode.children.find((c) => c.isMesh);
    const geo = wheelMesh && discGeometry(THREE, wheelMesh.geometry);
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, glowMaterial(THREE));
    mesh.name = `BrakeGlow_${w.name}`;
    mesh.visible = false;
    wheelMesh.add(mesh);
    layers.push({ wheel: w, mesh });
  }
}

function clear() {
  for (const { mesh } of layers) {
    mesh.removeFromParent();
    mesh.material.dispose();
    mesh.geometry.dispose();
  }
  layers = [];
}

registerFeature({
  id: 'brake-glow',
  init(ctx) { build(ctx.car, ctx.THREE); },
  onVehicleChange(car, ctx) { build(car, ctx.THREE); },
  update() {
    for (let i = 0; i < layers.length; i++) {
      const { wheel, mesh } = layers[i];
      const t = wheel.discT || 0;
      mesh.visible = t > T_START;
      if (!mesh.visible) continue;
      // phủ dần lên mặt đĩa (đĩa trong mô hình khá sáng nên cộng màu sẽ ra hồng nhạt); màu đỏ sẫm -> đỏ cam
      const k = Math.min(1, (t - T_START) / (T_CLEAR - T_START));
      const hot = Math.min(1, Math.max(0, (t - T_CLEAR) / (T_MAX - T_CLEAR)));
      mesh.material.opacity = Math.min(0.95, Math.sqrt(k));
      mesh.material.color.setRGB(0.15 + 1.25 * k + 1.2 * hot, 0.002 + 0.037 * k + 0.22 * hot, 0.002);
    }
  },
  dispose: clear,
});
