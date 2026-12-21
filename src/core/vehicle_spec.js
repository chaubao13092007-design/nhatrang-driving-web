// =====================================================================================
// [PHASE 0.5] VEHICLE SPEC — hợp đồng chung mô tả một chiếc xe (Phase 3 dựng SimVehicle từ đây)
// -------------------------------------------------------------------------------------
// - Vios KHÔNG gõ lại số: VIOS_SPEC.physics chính là đối tượng VIOS_CONFIG trong physics.js
//   (cùng một tham chiếu, không sao chép). Sửa VIOS_CONFIG là spec đổi theo; spec không bao giờ
//   ghi đè số nào của VIOS_CONFIG (MASTER_PLAN v3.1, mục 0.3: cấm sửa số trong VIOS_CONFIG).
// - validateVehicleSpec(spec) trả về danh sách lỗi (rỗng = hợp lệ) để xe mới (siêu xe, 3B tải/khách)
//   bị bắt lỗi ngay khi khai báo thiếu/sai số.
// - Các hàm specXxx() đọc số dẫn xuất (vòng tua đỏ, cầu dẫn động...) để gamepad.js / audio.js
//   ở Phase 10 thôi hardcode theo Vios (vd ngưỡng rung 5000 v/p → redline × 0,78).
// =====================================================================================

import { VIOS_CONFIG } from '../physics.js';

export const DRIVETRAINS = Object.freeze(['FWD', 'RWD', 'AWD']);

/** Số bắt buộc trong spec.physics (đúng tên khoá của VIOS_CONFIG). */
export const REQUIRED_PHYSICS_NUMBERS = Object.freeze([
  'mass', 'wheelbase', 'trackFront', 'trackRear', 'wheelRadius', 'wheelInertia', 'frontWeight', 'comHeight',
  'inertiaPitch', 'inertiaYaw', 'inertiaRoll',
  'restLength', 'springKFront', 'springKRear',
  'grip', 'peakSlipRatio', 'peakSlipAngleDegFront', 'peakSlipAngleDegRear',
  'engineInertia', 'idleRPM', 'stallRPM', 'redlineRPM',
  'reverseRatio', 'finalDrive', 'drivetrainEff',
  'clutchMaxTorque', 'clutchBiteStart', 'clutchBiteEnd',
  'brakeForce', 'brakeBias', 'handbrakeForce',
  'maxSteerDeg', 'steeringRatio',
]);

/**
 * @typedef {{
 *   id: string, name: string, kind: 'car'|'supercar'|'truck'|'bus',
 *   drivetrain: 'FWD'|'RWD'|'AWD', transmissions: Array<'Manual'|'Auto'>,
 *   modelUrl: string, physics: Record<string, any>,
 *   audioProfile?: string, notes?: string,
 * }} VehicleSpec
 */

/** Toyota Vios 1.5E MT — lấy thẳng VIOS_CONFIG. */
export const VIOS_SPEC = Object.freeze({
  id: 'vios_15emt',
  name: 'Toyota Vios 1.5E MT',
  kind: 'car',
  drivetrain: 'FWD', // physics.js: "2NR-FE 1.5L + 5-speed manual, FWD"
  transmissions: Object.freeze(['Manual', 'Auto']),
  modelUrl: './assets/models/vios_15emt.glb',
  audioProfile: 'i4_2nrfe',
  physics: VIOS_CONFIG,
});

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** @returns {string[]} danh sách lỗi; rỗng nghĩa là spec hợp lệ */
export function validateVehicleSpec(spec) {
  const e = [];
  if (!spec || typeof spec !== 'object') return ['spec không phải đối tượng'];
  if (typeof spec.id !== 'string' || !/^[a-z0-9_]+$/.test(spec.id)) e.push('id phải là chữ thường/số/gạch dưới');
  if (typeof spec.name !== 'string' || !spec.name) e.push('thiếu name');
  if (!['car', 'supercar', 'truck', 'bus'].includes(spec.kind)) e.push(`kind lạ: ${spec.kind}`);
  if (!DRIVETRAINS.includes(spec.drivetrain)) e.push(`drivetrain phải là ${DRIVETRAINS.join('/')}`);
  if (!Array.isArray(spec.transmissions) || spec.transmissions.length === 0 ||
      spec.transmissions.some((t) => t !== 'Manual' && t !== 'Auto')) e.push('transmissions phải gồm Manual và/hoặc Auto');
  if (typeof spec.modelUrl !== 'string' || !/\.glb$/.test(spec.modelUrl)) e.push('modelUrl phải là file .glb');
  if (typeof spec.modelUrl === 'string' && spec.modelUrl.includes('?')) e.push('modelUrl không kèm chuỗi phiên bản (stamp_versions.py tự thêm)');

  const p = spec.physics;
  if (!p || typeof p !== 'object') {
    e.push('thiếu physics');
    return e;
  }
  for (const k of REQUIRED_PHYSICS_NUMBERS) {
    if (!isNum(p[k])) e.push(`physics.${k} phải là số`);
  }
  if (isNum(p.mass) && p.mass <= 0) e.push('physics.mass phải > 0');
  if (isNum(p.frontWeight) && (p.frontWeight <= 0 || p.frontWeight >= 1)) e.push('physics.frontWeight phải trong (0, 1)');
  if (isNum(p.idleRPM) && isNum(p.stallRPM) && !(p.stallRPM < p.idleRPM)) e.push('physics.stallRPM phải < idleRPM');
  if (isNum(p.idleRPM) && isNum(p.redlineRPM) && !(p.idleRPM < p.redlineRPM)) e.push('physics.idleRPM phải < redlineRPM');
  if (isNum(p.clutchBiteStart) && isNum(p.clutchBiteEnd) &&
      !(p.clutchBiteStart >= 0 && p.clutchBiteStart < p.clutchBiteEnd && p.clutchBiteEnd <= 1)) {
    e.push('physics.clutchBiteStart < clutchBiteEnd trong [0, 1]');
  }
  if (!Array.isArray(p.gears) || p.gears.length < 1 || p.gears.some((g) => !isNum(g) || g <= 0)) {
    e.push('physics.gears phải là mảng tỉ số > 0');
  } else {
    for (let i = 1; i < p.gears.length; i++) {
      if (!(p.gears[i] < p.gears[i - 1])) { e.push('physics.gears phải giảm dần (số 1 lớn nhất)'); break; }
    }
  }
  if (!Array.isArray(p.torqueCurve) || p.torqueCurve.length < 2) {
    e.push('physics.torqueCurve cần ít nhất 2 điểm [rpm, Nm]');
  } else {
    let prev = -Infinity;
    for (const pt of p.torqueCurve) {
      if (!Array.isArray(pt) || pt.length !== 2 || !isNum(pt[0]) || !isNum(pt[1]) || pt[1] < 0) {
        e.push('physics.torqueCurve: mỗi điểm là [rpm, Nm ≥ 0]');
        break;
      }
      if (!(pt[0] > prev)) { e.push('physics.torqueCurve: rpm phải tăng dần'); break; }
      prev = pt[0];
    }
  }
  return e;
}

/** Vòng tua đỏ (v/p) của xe. */
export function specRedline(spec) {
  return spec.physics.redlineRPM;
}

/** true nếu bánh trước có kéo (FWD/AWD) — Phase 10 chọn frontSlipLong hay rearSlipLong cho rung tay cầm. */
export function specDrivesFront(spec) {
  return spec.drivetrain === 'FWD' || spec.drivetrain === 'AWD';
}

/** true nếu bánh sau có kéo (RWD/AWD). */
export function specDrivesRear(spec) {
  return spec.drivetrain === 'RWD' || spec.drivetrain === 'AWD';
}

/** Danh sách xe đã khai báo. Phase 3 thêm siêu xe qua registerVehicleSpec(). */
const SPECS = new Map([[VIOS_SPEC.id, VIOS_SPEC]]);

export function registerVehicleSpec(spec) {
  const problems = validateVehicleSpec(spec);
  if (problems.length) throw new Error(`[vehicle_spec] "${spec?.id}" sai:\n- ${problems.join('\n- ')}`);
  if (SPECS.has(spec.id)) throw new Error(`[vehicle_spec] Trùng id xe "${spec.id}"`);
  SPECS.set(spec.id, spec);
  return spec;
}

export function getVehicleSpec(id) {
  return SPECS.get(id) || null;
}

export function listVehicleSpecs() {
  return [...SPECS.values()];
}
