import * as THREE from 'three';
import { VIOS_CONFIG } from '../physics.js';

// VehicleSpec = mọi thứ cần để đặt 1 xe vào game. Thêm xe mới (giai đoạn 3-S) = thêm 1 spec, không sửa physics.js.
// config: bộ thông số vật lý cùng dạng VIOS_CONFIG. Xe khác nên viết { ...VIOS_CONFIG, mass: … } để không thiếu khoá.

const NEED_CONFIG = Object.keys(VIOS_CONFIG);

export function validateVehicleSpec(spec) {
  const bad = [];
  for (const k of ['id', 'name', 'model']) if (typeof spec?.[k] !== 'string' || !spec[k]) bad.push(`thiếu ${k}`);
  if (!spec?.eyeModel?.isVector3) bad.push('thiếu eyeModel (vị trí mắt người lái)');
  const c = spec?.config || {};
  for (const k of NEED_CONFIG) {
    if (!(k in c)) bad.push(`config thiếu ${k}`);
    else if (typeof c[k] !== typeof VIOS_CONFIG[k]) bad.push(`config.${k} sai kiểu`);
    else if (typeof c[k] === 'number' && !Number.isFinite(c[k])) bad.push(`config.${k} không phải số`);
  }
  if (!(c.mass > 300 && c.mass < 5000)) bad.push('config.mass vô lý');
  if (!(c.frontWeight > 0.25 && c.frontWeight < 0.75)) bad.push('config.frontWeight phải trong 0,25–0,75');
  if (bad.length) throw new Error(`Xe "${spec?.id}": ${bad.join('; ')}`);
  return spec;
}

export const VIOS_SPEC = validateVehicleSpec({
  id: 'vios',
  name: 'Toyota Vios 1.5E MT',
  model: './assets/models/vios_15emt.glb',
  eyeModel: new THREE.Vector3(0.34, 1.19, 0.08), // mắt người lái trong toạ độ mô hình
  config: VIOS_CONFIG, // dùng thẳng, không chép số
});

export const VEHICLE_SPECS = { vios: VIOS_SPEC };
