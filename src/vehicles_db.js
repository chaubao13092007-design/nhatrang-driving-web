// =====================================================================================
// [PHASE 3] DANH SÁCH XE — vehicles_db.js (theo hợp đồng src/core/vehicle_spec.js)
// -------------------------------------------------------------------------------------
//  - vios_15emt : xe chính. Dùng NGUYÊN đối tượng VIOS_CONFIG (qua VIOS_SPEC), không sao chép, không gõ lại số.
//  - supercar_gt: siêu xe trình diễn (tên hư cấu, không logo; lấy cảm hứng xe thể thao động cơ đặt sau 4.0L, cầu sau,
//                 ly hợp kép 7 cấp). Phần VẬT LÝ đã chạy được (bộ đo test/physics). Phần HÌNH (model Blender + sơn
//                 car_materials.js) do Gemini Neon làm: khi chưa có file .glb thì `modelReady: false` và Garage ẩn xe này.
//
// Số của siêu xe là ƯỚC TÍNH theo thông số công bố của dòng xe cùng loại (khối lượng, công suất, tỉ số truyền), ghi
// chú ngay cạnh từng số. Không số nào của Vios bị đổi.
// =====================================================================================

import { SimVehicle, VIOS_COLLISION, VIOS_CONFIG } from './physics.js';
import { getVehicleSpec, listVehicleSpecs, registerVehicleSpec, VIOS_SPEC } from './core/vehicle_spec.js';

const SUPERCAR_PHYSICS = Object.freeze({
  ...VIOS_CONFIG, // các khoá còn lại (VSC/TRC/ABS/EPS...) dùng chung cách tính; dưới đây ghi đè những gì khác xe thể thao
  mass: 1450, // kg có người lái
  wheelbase: 2.457,
  trackFront: 1.60,
  trackRear: 1.56,
  wheelRadius: 0.35, // lốp trước 275/35R20, sau 335/30R21 → bán kính trung bình ~0,35 m
  wheelInertia: 1.3,
  frontWeight: 0.40, // máy đặt sau: 40/60
  comHeight: 0.45,
  inertiaPitch: 1950,
  inertiaYaw: 2100, // ≈ m·a·b
  inertiaRoll: 430,
  restLength: 0.30,
  restLengthFront: 0.308, // trước nhẹ hơn → lò xo nén ít hơn, chân dài hơn chút để thân nằm ngang
  springKFront: 52000, // tần số treo ~2,3 Hz trước
  springKRear: 88000, // ~2,4 Hz sau
  damperBumpFront: 3500,
  damperReboundFront: 5000,
  damperBumpRear: 4500,
  damperReboundRear: 6500,
  bumpStopJounce: 0.04,
  bumpStopJounceRear: 0.045,
  unsprungMass: 42,
  tyreVertK: 300000,
  tyreVertC: 1500,
  antiRollFront: 35000,
  antiRollRear: 25000,
  rollCenterFront: 0.05,
  rollCenterRear: 0.08,
  staticCamberFront: -1.8,
  staticCamberRear: -1.5,
  camberGainFront: -2.0,
  camberGainRear: -2.5,
  grip: 1.22, // lốp bán đua (semi-slick): ~1,25 g cua không lực ép
  gripFront: 1.0,
  gripRear: 1.10, // lốp sau rộng hơn nhiều (335 vs 275)
  peakSlipRatio: 0.10,
  peakSlipAngleDegFront: 6.5,
  peakSlipAngleDegRear: 6.0,
  gripLongFactor: 1.20, // [sửa vòng kiểm tra 2] lốp bán đua bám dọc cao hơn: phanh 100–0 ~31 m (~1,25 g) thay vì 34 m (1,14 g); ước tính cho lốp loại này, chưa có số đo công bố đúng xe
  slideGripMin: 0.80,
  tyreRelaxLength: 0.18,
  // Máy 4.0L 6 xy-lanh nằm ngang hút khí tự nhiên: ~518 mã lực @ 8500, 465 Nm @ 6300, vạch đỏ 9000
  engineInertia: 0.12,
  idleRPM: 950,
  stallRPM: 500,
  redlineRPM: 9000,
  revCutRPM: 9050,
  revResumeRPM: 8850,
  frictionBase: 18,
  frictionPerRPM: 0.008,
  idleTorqueMax: 60,
  idleFullRPM: 950,
  idleLaunchTorqueMax: 150,
  idleLaunchFullRPM: 560,
  torqueCurve: Object.freeze([
    Object.freeze([1000, 250]), Object.freeze([2000, 330]), Object.freeze([3000, 380]), Object.freeze([4000, 420]),
    Object.freeze([5000, 445]), Object.freeze([6300, 465]), Object.freeze([7500, 455]), Object.freeze([8500, 434]),
    Object.freeze([9000, 410]),
  ]),
  // Hộp số ly hợp kép 7 cấp
  gears: Object.freeze([3.75, 2.38, 1.72, 1.34, 1.11, 0.96, 0.84]),
  reverseRatio: 3.0,
  // Giới hạn tốc độ lùi kiểu ECU (ước tính; xe thể thao hộp số ly hợp kép thường khoá lùi chậm). Không có thì số lùi 3,0 ×
  // cầu 4,97 cho phép tới ~80 km/h ở vạch đỏ (bản kiểm tra đo được ~59 km/h sau 4 s ga 40%).
  reverseMaxKmh: 30,
  finalDrive: 4.71, // [sửa vòng kiểm tra 2] số 7 ở 9000 v/p ≈ 300 km/h; tối đa ~292 km/h do lực cản gió ở ~8800 v/p (xe cùng loại công bố 296 km/h). Trước 4,97 chạm vạch đỏ ở 284 km/h
  drivetrainEff: 0.90,
  clutchMaxTorque: 750,
  dct: Object.freeze({
    shiftTime: 0.06, // s ly hợp mở khi sang số
    cooldown: 0.25, // s tối thiểu giữa hai lần tự sang số
    launchRPM: 2200, // khởi hành: ly hợp bắt đầu đóng từ đây...
    launchSpanRPM: 1800, // ...đóng hẳn khi máy cao hơn thêm chừng này
    launchSpeed: 6, // m/s: chậm hơn mức này ở số 1/R thì ly hợp còn trượt điều khiển
    engageRate: 14,
  }),
  // Phanh gốm, khí động
  brakeForce: 28000, // ~1,9 g
  brakeBias: 0.60,
  handbrakeForce: 6000,
  dragCoef: 0.48, // ½ρ·Cd·A với Cd ~0,39, A ~2,0 m²
  downforceCoef: 1.27, // N/(m/s)²: ~400 kg lực ép ở 200 km/h
  downforceFront: 0.40,
  maxSteerDeg: 32,
  steeringRatio: 13.5,
  vscUndersteerK: 0.0025,
  vscMinSpeed: 4.2,
});

// [PHASE 3 sửa sau kiểm tra] Vỏ va chạm RIÊNG của siêu xe (trước đây mượn hình Vios: dài 4,39 m, cao 1,48 m).
// Chưa có model .glb nên vỏ dựng theo kích thước công bố của xe thể thao cùng loại (dài ~4,57 m, rộng thân ~1,85 m không
// gương, cao ~1,28 m; nhô trước ~0,98 m, nhô sau ~1,14 m với chiều dài cơ sở 2,457 m). Khi Gemini có model thật, thay bằng
// điểm lấy từ lưới thân xe như Vios. Trục thân xe giống Vios: −z mũi, +y lên, gốc ở giữa hai trục bánh.
// Mặt đất ở y ≈ −0,47 (tính như physics.js: 0,04 − chân treo ở trọng tâm + 0,14 − bán kính bánh); đáy vỏ cao 0,30 m như Vios
// để gờ, vỉa chỉ chạm qua bánh xe.
const SC_GROUND = 0.04 - (0.308 * 0.40 + 0.30 * 0.60) + 0.14 - 0.35; // ≈ −0,473
const SC_BOTTOM = SC_GROUND + 0.30;
const SC_TOP = SC_GROUND + 1.26;
const SC_FRONT = -1.2285 - 0.98, SC_REAR = 1.2285 + 1.14, SC_HALF_W = 0.925;
// mỗi mặt cắt dọc thân: [z, nửa rộng thân, cao mép thân trên (so với đất), nửa rộng mui/kính, cao đỉnh (so với đất)]
const SC_SECTIONS = [
  [SC_FRONT, 0.70, 0.55, 0.45, 0.60], // mũi thấp
  [-1.85, 0.88, 0.68, 0.60, 0.74], // trên bánh trước (ca-pô thấp)
  [-1.00, 0.92, 0.80, 0.66, 0.92], // chân kính chắn gió
  [-0.30, 0.925, 0.86, 0.62, 1.26], // đầu mui
  [0.45, 0.925, 0.88, 0.60, 1.24], // cuối mui
  [1.35, 0.925, 0.90, 0.55, 1.02], // hông sau nở trên bánh sau
  [SC_REAR, 0.80, 0.80, 0.50, 0.90], // đuôi
];
const SC_HALF_PTS = [];
for (const [z, hw, belt, rw, top] of SC_SECTIONS) {
  SC_HALF_PTS.push(hw, SC_BOTTOM, z, hw, SC_GROUND + belt, z, rw, SC_GROUND + top, z, 0, SC_GROUND + top, z);
}
export const SUPERCAR_GT_COLLISION = Object.freeze({
  halfPts: Object.freeze(SC_HALF_PTS),
  frontZ: SC_FRONT, rearZ: SC_REAR, halfW: SC_HALF_W, bottom: SC_BOTTOM, top: SC_TOP,
  // Vùng hấp thụ cùng chiều sâu và cùng lực như Vios (mũi 0,64 m, đuôi 0,55 m, hông 0,16 m, mui 0,13 m): chưa có số riêng
  crush: Object.freeze({
    ...VIOS_COLLISION.crush,
    coreFront: SC_FRONT + 0.64, coreRear: SC_REAR - 0.55, coreHalfW: SC_HALF_W - 0.16,
    coreBottom: SC_BOTTOM - 0.02, coreTop: SC_TOP - 0.13,
  }),
  zoneFrontZ: -1.25, zoneRearZ: 1.30, zoneRoofY: SC_GROUND + 0.88,
});

export const SUPERCAR_GT_SPEC = Object.freeze({
  id: 'supercar_gt',
  name: 'Siêu xe GT trình diễn',
  kind: 'supercar',
  drivetrain: 'RWD',
  transmissions: Object.freeze(['Auto']), // ly hợp kép (tự đóng/mở côn)
  modelUrl: './assets/models/supercar_gt.glb', // Gemini Neon dựng (Phase 3, phần hình)
  audioProfile: 'flat6_na',
  modelReady: false, // đổi thành true khi có file .glb đã chuẩn hoá tên node (tools/vehicles/prepare_vehicle.py)
  physics: SUPERCAR_PHYSICS,
  collision: SUPERCAR_GT_COLLISION,
  surface: Object.freeze({ brakeHeatCapF: 3400, brakeHeatCapR: 3000, brakeFadeStartC: 650, brakeFadeFullC: 900, brakeGlowStartC: 525, brakeGlowFullC: 800, scrubRadius: 0.02 }),
  notes: 'Tên hư cấu, không logo. Số vật lý là ước tính theo xe cùng loại.',
});

if (!getVehicleSpec(SUPERCAR_GT_SPEC.id)) registerVehicleSpec(SUPERCAR_GT_SPEC);

/** Xe hiện chọn được trong Garage (có model). */
export function listGarageVehicles() {
  return listVehicleSpecs().filter((s) => s.modelReady !== false);
}

/** Tạo xe theo id (mặc định Vios). */
export function makeVehicle(RAPIER, world, scene, id = VIOS_SPEC.id) {
  const spec = getVehicleSpec(id);
  if (!spec) throw new Error(`[vehicles_db] Không có xe "${id}"`);
  return new SimVehicle(RAPIER, world, scene, spec);
}

export { VIOS_SPEC };
