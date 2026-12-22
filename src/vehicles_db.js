// Kho xe của game. Mỗi xe = 1 spec (xem core/vehicle_spec.js): thông số vật lý cùng dạng VIOS_CONFIG + mô hình.
// GT Flat-6 là xe HƯ CẤU (siêu xe máy đặt sau); không dùng tên hay logo hãng nào.
import * as THREE from 'three';
import { VIOS_CONFIG } from './physics.js';
import { VIOS_SPEC, validateVehicleSpec } from './core/vehicle_spec.js';

export const SUPERCAR_CONFIG = {
  ...VIOS_CONFIG,
  rootName: 'GT_Root',
  drive: 'rear',
  mass: 1450,
  wheelbase: 2.548, // theo mô hình (dims trong supercar_gt.glb)
  trackFront: 1.499,
  trackRear: 1.699,
  wheelRadius: 0.35,
  tyreWidth: 0.29,
  wheelInertia: 1.4,
  frontWeight: 0.4,
  comHeight: 0.46,
  inertiaPitch: 1750,
  inertiaYaw: 1900,
  inertiaRoll: 520,

  // treo cứng kiểu đường đua
  rideHeight: 0.46,
  staticSag: 0.058,
  restLength: 0.205,
  restLengthFront: 0.212,
  springKFront: 58000,
  springKRear: 92000,
  damperBumpFront: 3600,
  damperReboundFront: 5600,
  damperBumpRear: 5200,
  damperReboundRear: 8200,
  damperKneeVel: 0.18,
  bumpStopJounce: 0.04,
  bumpStopJounceRear: 0.04,
  unsprungMass: 40,
  tyreVertK: 320000,
  tyreVertC: 1600,
  tyreMaxDefl: 0.04,
  antiRollFront: 38000,
  antiRollRear: 24000,
  rollCenterFront: 0.06,
  rollCenterRear: 0.09,
  antiDive: 0.2,
  antiSquat: 0.2,
  staticCamberFront: -1.8,
  staticCamberRear: -1.6,
  camberGainFront: -8,
  camberGainRear: -10,
  camberGripLoss: 0.01,

  // lốp bán đua
  grip: 1.63,
  gripFront: 1.0,
  gripRear: 1.07,
  loadSensitivity: 0.08,
  peakSlipRatio: 0.1,
  peakSlipAngleDegFront: 6.6,
  peakSlipAngleDegRear: 6.2,
  corneringLoadExp: 0.22,
  tyreRelaxLength: 0.16,
  gripLongFactor: 0.93,
  slideGripMin: 0.84,

  // flat-6 4.0 hút khí tự nhiên
  engineInertia: 0.13,
  idleRPM: 850,
  stallRPM: 400,
  redlineRPM: 9000,
  revCutRPM: 9000,
  revResumeRPM: 8850,
  tachMax: 10000,
  frictionBase: 22,
  frictionPerRPM: 0.0085,
  closedThrottlePump: 4,
  idleTorqueMax: 90,
  idleFullRPM: 850,
  throttleExp: 1.0,
  throttleResponse: 22,
  torqueCurve: [
    [1000, 270], [2000, 340], [3000, 385], [4000, 405], [5000, 432],
    [6000, 460], [6300, 465], [7000, 456], [8000, 446], [8500, 434], [9000, 405],
  ],

  // ly hợp kép 7 cấp
  dct: true,
  dctShiftTime: 0.06,
  dctLaunchRPM: 4600,
  gears: [3.75, 2.38, 1.72, 1.34, 1.11, 0.96, 0.84],
  reverseRatio: 3.42,
  finalDrive: 3.97,
  drivetrainEff: 0.92,
  clutchMaxTorque: 800,
  downshiftOverRPM: -100,

  // vi sai chống trượt
  lsdPreload: 90,
  lsdPowerLock: 0.3,
  lsdCoastLock: 0.45,

  // phanh gốm
  brakeForce: 22800,
  brakeBias: 0.62,
  handbrakeForce: 8000,
  brakeLagApply: 0.035,
  brakeHeatCap: [7.5 * 800, 6.5 * 800],
  brakeFadeShift: 400, // gốm: tới ~730 °C mới bắt đầu mờ
  brakeHotC: 780,
  absDecelThr: 22,
  absAccelThr: 18,

  // khí động: ép ~400 kg ở 200 km/h (38 % cầu trước), Vmax ~300 km/h
  downforceK: 1.27,
  downforceFront: 0.38,
  dragCoef: 0.47,
  rollingResistance: 0.012,
  rollingResistanceSpeed: 0.15,

  maxSteerDeg: 32,
  steeringRatio: 13,
  steerComplianceDegPerKN: 0.025,
  steerLagS: 0.015,
  satTrail0: 0.022,
  casterTrail: 0.022,
  epsAssistLow: 3.5,
  epsAssistHigh: 1.6,

  // kiểm soát lực kéo + ổn định nhẹ (phím T tắt)
  trcSlipOn: 1.25,
  trcBrakeForce: 1500,
  vscDeadband: 0.12,
  vscGainOver: 14000,
  vscGainUnder: 5000,
  vscMaxBrake: 5000,
  vscUndersteerK: 0.0012,

  headlightPos: [0.47, 0.02, -2.12],
  hullScale: [1.17, 0.7, 1.0],
};

export const SUPERCAR_SPEC = validateVehicleSpec({
  id: 'supercar_gt',
  name: 'GT Flat-6',
  desc: 'Siêu xe máy sau 518 mã lực · cầu sau · ly hợp kép 7 cấp',
  model: './assets/models/supercar_gt.glb',
  eyeModel: new THREE.Vector3(0.34, 1.05, -0.18), // mắt người lái trong toạ độ mô hình (mô hình có eyeModel thì dùng của nó)
  config: SUPERCAR_CONFIG,
  cluster: { pos: [0.34, 0.83, 0.5], width: 0.3, tilt: -0.12 }, // đồng hồ canvas (toạ độ mô hình)
  hoodCam: [0, 1.0, -1.3], // toạ độ carGroup, y tính từ mặt đường
  steeringTilt: 20,
  mirrorClip: { center: 2.75 }, // xe không có kính hậu: gương giữa là màn hình camera, bắt đầu từ sau đuôi xe
  body: { halfW: 1.06, height: 1.2, halfL: 2.36 }, // hộp bao cho TAA
});

export const VEHICLES = {
  vios: { ...VIOS_SPEC, desc: 'Sedan 107 mã lực · cầu trước · số sàn 5 cấp' },
  supercar_gt: SUPERCAR_SPEC,
};
