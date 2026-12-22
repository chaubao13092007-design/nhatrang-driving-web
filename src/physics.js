import * as THREE from 'three';
import { SurfacePhysics, heightAt as SPheightAt } from './surface_physics.js';

// Toyota Vios 1.5E MT (2NR-FE 1.5L + 5-speed manual, FWD).
// [SỬA 2026-12-17] Thông số chỉnh lại cho giống xe thật: trọng tâm thấp và lệch trước 61/39,
// lốp Magic Formula có giảm bám theo tải, côn/chết máy theo mô-men thật, phanh ABS từng bánh.
export const VIOS_CONFIG = {
  // [SỬA 2026-12-17 lần 2] Số liệu lấy theo 3 file bản Roblox (Config.lua, Vios.lua, CarPhysics.lua)
  // trên máy bạn; chỗ nào số Roblox lệch xe Vios thật thì giữ số thật và ghi chú "GIỮ SỐ THẬT".
  mass: 1150, // [SỬA vòng kiểm tra 3] kg, xe + tài xế: Vios E MT nặng 1075–1090 kg không tải + người lái ~70 kg (Roblox 1110)
  wheelbase: 2.55,
  trackFront: 1.475,
  trackRear: 1.46,
  wheelRadius: 0.30,
  wheelInertia: 0.85,
  frontWeight: 0.61,
  comHeight: 0.54, // trọng tâm cao 0,54 m so với mặt đường (sedan hạng B)
  inertiaPitch: 1700, // kg·m² chúi đầu (tăng theo khối lượng mới)
  inertiaYaw: 1850, // kg·m² xoay thân (≈ khối lượng × a × b của xe 1150 kg)
  inertiaRoll: 445, // kg·m² nghiêng thân (tăng theo khối lượng mới)

  // Hệ thống treo (lò xo, giảm chấn, cao su chặn, thanh cân bằng theo bản Roblox)
  restLength: 0.38, // giữ 0,38 vì mô hình 3D bản web đặt bánh theo số này (Roblox 0,40 là theo mô hình Roblox)
  restLengthFront: 0.421, // [MỚI vòng kiểm tra 5] cầu trước gánh 61% nên lò xo trước nén nhiều hơn: cho chân trước dài hơn 4,1 cm để xe đứng yên nằm ngang (trước chúi đầu 1,1°)
  springKFront: 21000,
  springKRear: 17000,
  damperBumpFront: 1500, // [SỬA] theo Roblox
  damperReboundFront: 2100,
  damperBumpRear: 1250,
  damperReboundRear: 1750,
  damperKneeVel: 0.24, // [MỚI] giảm chấn "digressive": nén nhanh quá 0,24 m/s thì cứng thêm ít hơn (êm qua ổ gà)
  highSpeedDamperRatio: 0.32,
  reboundKneeVel: 0.4, // [MỚI vòng kiểm tra 3] chiều trả cũng có van xả khi bánh duỗi nhanh (qua hết gờ bánh rơi xuống nhanh hơn, thân xe không bị 'hẫng')
  reboundHighRatio: 0.5,
  bumpStopJounce: 0.07, // [SỬA vòng kiểm tra 3] nén quá 7 cm so với lúc đứng yên mới chạm cao su chặn (McPherson Vios còn ~7–8 cm hành trình nén)
  bumpStopJounceRear: 0.085, // dầm xoắn sau còn nhiều hành trình nén hơn (~8–9 cm)
  bumpStopLinear: 20000, // [SỬA vòng kiểm tra 3] cao su chặn bằng xốp PU: lúc đầu mềm rồi cứng dần
  bumpStopK: 3000000,
  bumpStopDamper: 1000,
  bumpStopReturn: 0.3, // GIỮ SỐ THẬT: cao su chặn khi bung ra chỉ trả 30% lực (Roblox trả 100%)
  // [MỚI vòng kiểm tra 3] Khối lượng bánh + moay-ơ + phanh (không treo) và độ đàn hồi đứng của lốp:
  // qua gờ, lốp bẹp xuống và bánh nảy lên trước, thân xe chỉ nhận lực qua lò xo + giảm chấn nên êm hơn nhiều.
  unsprungMass: 35, // kg mỗi bánh (lốp 185/60R15 + vành thép + phanh + nửa cánh tay đòn)
  tyreVertK: 200000, // N/m độ cứng đứng của lốp 185/60R15 bơm 2,3 bar
  tyreVertC: 1200, // N·s/m giảm chấn trong thành lốp
  contactOffsets: [-0.2, -0.1, 0, 0.1, 0.2], // [TỐI ƯU] 5 điểm dọc vòng bánh (-44% raycast Rapier trên lưới thành phố; vẫn khớp mô tả & tyreEnvelopeLen)
  tyreEnvelopeLen: 0.32, // m, lốp 'ôm' mấp mô ngắn hơn ~2 lần chiều dài vết tiếp xúc (gờ vuông được làm tròn như lốp thật)
  tyreMaxDefl: 0.07, // m, lốp bẹp tối đa ~7 cm trước khi vành chạm (gờ cao hơn thì vành đẩy bánh lên như bánh cứng)
  antiRollFront: 7000, // [SỬA vòng kiểm tra 3] 4200 → 7000: lốp có độ nhún nên thân nghiêng thêm, tăng thanh cân bằng để giữ ~5,7 °/g
  antiRollRear: 4600, // [SỬA chân thật] 2600 → 4600 (ước tính): dầm xoắn sau tự nó cứng chống nghiêng; độ cứng chống nghiêng sau từ ~38% lên ~42% tổng
  // (xe cầu trước thường 35–45%) -> cầu sau gánh thêm chuyển tải ngang, cầu trước bớt quá tải nên cua tối đa nhích lên chút, đuôi bớt 'đầm'. Trước đó [SỬA vòng kiểm tra 3] 1600 → 2600
  rollCenterFront: 0.09, // [SỬA] tâm nghiêng McPherson trước, theo Roblox
  rollCenterRear: 0.14, // [SỬA] tâm nghiêng dầm xoắn sau, theo Roblox
  antiDive: 0.15, // [MỚI] hình học treo chống chúi đầu khi phanh
  antiSquat: 0.10,
  staticCamberFront: -0.8, // [MỚI] độ chụm bánh (camber) và mất bám khi thân xe nghiêng
  staticCamberRear: -1.2,
  camberGainFront: -3.8,
  camberGainRear: -5.5,
  camberGripLoss: 0.018,

  // Lốp 185/60R15 (Magic Formula, gộp trượt dọc + ngang)
  grip: 0.92, // [SỬA vòng kiểm tra 4] 0.95 → 0.92: lốp xe phổ thông (185/60R15) cua tối đa ~0,8–0,85 g, phanh 100–0 ~42 m như Vios đo thật
  gripFront: 1.0,
  gripRear: 1.05, // [SỬA chân thật] 1.12 → 1.05: lốp sau giống hệt lốp trước, chỉ bám hơn vì chở nhẹ hơn: (tải tĩnh mỗi bánh trước/sau ~3430/2210 N)^0,11 ≈ 1,05
  // (bám theo tải bên dưới chia cho tải tĩnh TỪNG bánh nên phải bù chênh lệch này ở đây). 1,12 (vòng kiểm tra 1) làm đuôi xe bám thừa ~7%, nhả ga/rà phanh trong cua gần như không xoay thêm
  loadSensitivity: 0.11, // [SỬA] bám giảm theo (tải / tải tĩnh)^-0,11 như Roblox
  lowSpeedRef: 2.0,
  peakSlipRatio: 0.12, // [SỬA] theo Roblox
  peakSlipAngleDegFront: 8.4, // [SỬA vòng kiểm tra 3] 9.2 → 8.4: lốp ăn lái nhanh hơn chút, đánh lái gấp xe không 'vọt' quá đà
  peakSlipAngleDegRear: 7.0, // [SỬA chân thật] 5.8 → 7.0 (ước tính): cùng loại lốp với trước (8,4°), thấp hơn ~17% để thay cho độ chụm tự sinh của dầm xoắn khi chịu lực ngang;
  // 5,8° làm cầu sau 'cứng' hơn lốp thật ~30%, góc trượt thân gần như không đổi khi nhả ga. Độ thiếu lái còn ~2,9 °/g (vẫn trong 2–4). Lịch sử: [SỬA vòng kiểm tra 3] 7.0 → 5.8 (giữ độ thiếu lái ~2 °/g, đuôi xe 'đầm' hơn khi đánh lái gấp); [SỬA vòng kiểm tra 1] 8.0 → 7.0: lốp sau 'cứng' hơn lốp trước, trước đây độ thiếu lái chỉ 1,2 °/g
  corneringLoadExp: 0.35, // [MỚI] bánh chịu tải nặng đạt bám đỉnh ở góc trượt lớn hơn -> đầu xe ì như sedan cầu trước
  tyreRelaxLength: 0.22, // [SỬA tay cầm] 0.35 → 0.22: giảm trễ thành lốp khi đánh lái, nhất là lúc chạy chậm
  gripLongFactor: 1.01, // [SỬA vòng kiểm tra 4] 1.08 → 1.01: lốp xe phổ thông bám dọc gần bằng bám ngang (trước phanh 38 m, Vios đo thật 43 m)
  shapeLong: 1.35, // [SỬA vòng kiểm tra 1] Roblox 1.5 làm lốp mất bám quá nhiều khi quay trơn (còn ~71%), nhả côn gấp bánh quay trơn 2 s.
  // 1.35: khi trượt hẳn lốp còn ~85% độ bám tốt nhất (lốp thật trên đường khô 80–90%); bánh quay trơn ~0,8 s.
  shapeLat: 1.41, // [SỬA] TireFalloffLat của Roblox
  slideGripMin: 0.86, // [SỬA vòng kiểm tra 4] 0.82 → 0.86 (không ABS dài hơn có ABS ~23%); [MỚI vòng kiểm tra 3] lốp trượt hẳn (bánh bó cứng khi phanh không ABS) còn ~75% độ bám tốt nhất như lốp thật,
  // trước đây còn ~89% nên phanh bó bánh chỉ dài hơn có ABS 6% (xe thật 15–25%)

  // Máy 2NR-FE 1.5L (107 mã lực @ 6000, 140 Nm @ 4200)
  engineInertia: 0.16, // [SỬA chân thật] 0.125 → 0.16 (ước tính, chưa có nguồn): trục khuỷu + bánh đà máy 1.5L; trước đó vê ga lúc chưa vào số 800 → 6000 v/p chỉ 0,61 s như máy đua
  idleRPM: 800,
  stallRPM: 430, // [SỬA] theo Roblox
  redlineRPM: 6300,
  // [MỚI chân thật] cắt nhiên liệu kiểu bật/tắt ở giới hạn vòng tua (như ECU thật): vượt revCutRPM thì ngắt xăng, có xăng lại khi
  // tụt dưới revResumeRPM hoặc đã ngắt quá revCutMaxTime -> kim vòng tua giật quanh vạch đỏ (~100–200 v/p, chu kỳ ~40–80 ms), xe 'gằn'
  revCutRPM: 6350,
  revResumeRPM: 6200,
  revCutMaxTime: 0.04,
  frictionBase: 11, // [SỬA] theo Roblox
  frictionPerRPM: 0.0065,
  closedThrottlePump: 3, // [MỚI vòng kiểm tra 4, SỬA vòng 5: 8 → 3] N·m cản thêm mỗi 1000 v/p trên pumpStartRPM khi nhả hết ga: phanh động cơ số 3 ở 80 km/h ~0,09 g, số N 6300 → 1000 v/p ~2 s
  pumpStartRPM: 1000, // [SỬA vòng kiểm tra 5] 1500 → 1000
  idleGain: 0.9, // [SỬA vòng kiểm tra 2] 0.55 → 0.9: bộ giữ ga cầm chừng (ECU) phản ứng mạnh hơn khi máy bị kéo tụt vòng tua
  idleTorqueMax: 35, // [SỬA chân thật] 110 → 35 (ước tính, chưa có nguồn): van gió cầm chừng không thể cho mô-men lớn hơn cả lúc đạp hết ga;
  // trước đó số 5 ở 20 km/h không ga xe vẫn tự tăng tốc. Lúc đang nhả côn thì dùng idleLaunchTorqueMax bên dưới
  idleFullRPM: 800, // [MỚI chân thật] dưới mức này bộ giữ ga yếu dần, tới stallRPM thì hết tác dụng (máy quá chậm, cháy không đều): xe ì số cao thì rung rồi chết máy
  idleLaunchTorqueMax: 90, // [MỚI chân thật] lúc đang nhả côn (bàn đạp > idleLaunchPedal) bộ giữ ga mạnh hơn (kiểu 'chống chết máy khi khởi hành'; Vios có hay không chưa kiểm chứng) để nhả côn từ từ không ga vẫn bò được (ước tính)
  idleLaunchFullRPM: 480, // lúc nhả côn chỉ yếu đi sát vòng chết máy (giữ được đề-pa dốc 20% bằng phanh tay như trước)
  idleLaunchPedal: 0.05,
  engineOffDrag: 40, // GIỮ SỐ THẬT: máy tắt mà cài số thì nén xi-lanh giữ xe trên dốc (Roblox chỉ lấy 2 lần ma sát)
  throttleExp: 0.65,
  // [MỚI vòng kiểm tra 2] Kiểm soát lực kéo (TRC) và Hỗ trợ khởi hành ngang dốc (HAC): Vios E 1.5 MT đời 2023–2024
  // có cả hai (bảng thông số bonbanh.com). TRC bật sẵn khi nổ máy như xe thật, phím T để tắt/bật.
  // [MỚI vòng kiểm tra 3] Cân bằng điện tử VSC: thân xe xoay nhanh hơn tay lái yêu cầu (văng đuôi) thì phanh bánh trước phía ngoài,
  // xoay chậm hơn nhiều (trượt đầu) thì phanh bánh sau phía trong và giảm ga. Bật/tắt chung với TRC (phím T).
  vscDeadband: 0.09, // [SỬA tay cầm] 0.05 → 0.09 rad/s: không bóp nhầm phanh sau khi đánh lái bình thường
  vscRefTau: 0.14, // [MỚI tay cầm] s, lọc tốc độ xoay tham chiếu theo quán tính thân xe để tránh kích hoạt giả lúc vừa vào cua
  vscGainOver: 9000, // N phanh mỗi rad/s sai lệch khi văng đuôi
  vscGainUnder: 5000, // N phanh mỗi rad/s sai lệch khi trượt đầu
  vscMaxBrake: 3500, // N lực phanh tối đa VSC bóp vào một bánh
  vscUndersteerK: 0.0036, // rad/(m/s²) ≈ 2 °/g: độ thiếu lái vốn có của xe, để VSC không 'cãi' lúc cua bình thường
  vscMinSpeed: 4.2, // m/s (~15 km/h): chậm hơn thì VSC nghỉ
  trcSlipOn: 1.25, // TRC can thiệp khi bánh trước quay trơn quá 1,25 lần điểm bám tốt nhất
  trcBrakeForce: 1800, // N, lực phanh tối đa TRC bóp vào bánh trước đang quay trơn
  hacGrade: 0.03, // HAC chỉ giữ xe khi dốc từ 3% trở lên
  hacHoldTime: 2.0, // giây, HAC giữ phanh tối đa 2 giây sau khi nhả chân phanh (catalogue Toyota)
  throttleResponse: 14, // [MỚI] bướm ga điện tử phản ứng sau ~0,07 s như Roblox
  torqueCurve: [
    [1000, 98], // [SỬA] theo Roblox
    [2000, 120],
    [3000, 130],
    [4200, 140],
    [5000, 137],
    [6000, 127], // GIỮ SỐ THẬT: Roblox 124 Nm chỉ ra ~104 mã lực, xe thật 107 mã lực @ 6000
    [6300, 118], // GIỮ SỐ THẬT: Roblox 114 Nm
  ],

  // Hộp số sàn 5 cấp (cầu trước, vi sai thường)
  gears: [3.545, 1.913, 1.310, 0.969, 0.815], // [SỬA vòng kiểm tra 1] số 4, 5 theo thông số Toyota (trước 1.027 / 0.850)
  reverseRatio: 3.214,
  finalDrive: 4.294,
  drivetrainEff: 0.91,
  clutchMaxTorque: 260,
  clutchExp: 2, // [SỬA] lực côn = tối đa × e² như Roblox (lần trước e^1,6)
  clutchBiteEnd: 0.68,
  clutchBiteStart: 0.28,
  clutchShiftMin: 0.78,
  torqueConverterK: 215, // chỉ dùng khi chọn hộp số tự động

  // Phanh, gió, lái
  brakeForce: 16000, // [SỬA] theo Roblox
  brakeBias: 0.64, // [SỬA] theo Roblox (có EBD chia lại phanh sau)
  ebd: true, // [MỚI] bánh sau càng nhẹ tải càng bớt phanh
  handbrakeForce: 5500, // [SỬA] theo Roblox
  // [SỬA chân thật] ABS kiểu bộ điều khiển thật (van giữ áp / xả áp / tăng áp từng bánh, trục sau 'chọn bánh yếu'),
  // xét cả độ trượt lẫn gia tốc góc bánh, có ngưỡng trễ. Trước đây chỉ bơm theo độ trượt nên đập 4–6 lần/giây;
  // ABS thật 'có thể đập tới 15 lần/giây' (HowStuffWorks), các số dưới đây là ước tính để ra ~9–12 lần/giây trên đường khô.
  absMinSpeed: 2.0, // m/s (~7 km/h): chậm hơn thì ABS tự tắt như xe thật (bánh có thể bó ngay trước khi dừng)
  absSlipDump: 1.15, // xả áp khi độ trượt > 1,15 lần điểm bám tốt nhất VÀ bánh đang ghìm chậm nhanh hơn absDecelThr
  absSlipHard: 1.6, // trượt quá 1,6 lần điểm bám tốt nhất thì xả áp ngay, không cần xét gia tốc bánh
  absSlipLow: 1.0, // bánh quay lại dưới điểm bám tốt nhất -> thôi giữ áp, tăng áp lại
  absDecelThr: 16, // m/s² (ở vành lốp, ~1,6 g): bánh chậm lại nhanh hơn thân xe nhiều -> sắp bó cứng
  absAccelThr: 12, // m/s²: bánh hết 'bật' quay lên lại (gia tốc vành dưới mức này) thì bắt đầu tăng áp
  absDumpRate: 11, // phần áp lúc sắp bó cứng bị xả mỗi giây (van xả mở)
  absReapplyJump: 0.8, // mở van nạp: áp nhảy nhanh về 80% mức lúc sắp bó cứng...
  absReapplyRate: 4.0, // ...rồi tăng từng nấc chậm (phần áp sắp bó cứng mỗi giây) cho tới khi bánh lại sắp bó
  absHoldMax: 0.06, // s, giữ áp lâu nhất trước khi buộc phải quyết định xả tiếp hay tăng lại
  // [MỚI chân thật] Độ trễ thủy lực bàn đạp -> heo dầu (bầu trợ lực, tổng phanh, đường ống, kẹp phanh): bộ lọc bậc 1 (ước tính)
  brakeLagApply: 0.05, // s, hằng số thời gian khi đạp
  brakeLagRelease: 0.04, // s, khi nhả (dầu hồi về bình nhanh hơn chút)
  dragCoef: 0.40, // [SỬA] theo Roblox
  rollingResistance: 0.011, // [SỬA] theo Roblox
  rollingResistanceSpeed: 0.45, // [SỬA] cản lăn × (1 + 0,45·(v / 100 km/h)²) như Roblox
  maxSteerDeg: 34.5,
  steeringRatio: 15.2, // [SỬA tay cầm] Vios thật ~2,9 vòng vô lăng từ hết lái trái sang hết lái phải (34,5° x 15,2 x 2 ≈ 1050°)
  steerComplianceDegPerKN: 0.10, // [SỬA tay cầm] 0.2 → 0.10: bớt cảm giác đầu xe mềm/cao su khi vào cua
  steerLagS: 0.025, // [SỬA tay cầm] 0.06 → 0.025: bánh xe bám theo vô lăng nhanh hơn, giảm cảm giác trễ
  // [SỬA chân thật] Mô-men tự cân bằng (SAT) truyền lên vô lăng. Chỉ để XUẤT RA (cảm giác tay cầm), không đổi lực lốp.
  // Mọi số dưới đây là ƯỚC TÍNH (không có số đo riêng của Vios):
  satTrail0: 0.026, // m, vệt bánh khí nén khi góc trượt ~0 (≈ 1/6 vết tiếp xúc ~0,15 m của lốp 185/60R15)
  satTrailZeroSlip: 1.7, // vệt khí nén giảm dần, về 0 khi độ trượt = 1,7 lần điểm bám tốt nhất -> SAT đạt đỉnh ở ~57% góc trượt đỉnh
  satTrailMin: -0.004, // m, trượt hẳn thì vệt khí nén hơi âm
  casterTrail: 0.015, // m, vệt bánh cơ khí do góc caster (~4–5°)
  kingpinJackLever: 0.020, // m, KPI + caster nhấc thân xe khi đánh lái -> kéo vô lăng về giữa khi bánh lăn (cả lúc chạy chậm)
  epsAssistLow: 2.5, // trợ lực điện (EPS): mô-men tay = mô-men cột lái / (1 + A); A = 3,1 khi đứng yên...
  epsAssistHigh: 0.6, // ...giảm dần còn ~1,0 ở 100 km/h (vô lăng nặng dần theo tốc độ)
  epsAssistSpeed: 14, // m/s
};

// [MỚI chân thật va chạm] Vỏ va chạm ôm thân hiển thị Vios (một nửa bên phải x ≥ 0, mét, trục thân xe: −z mũi, +y lên).
// Lấy từ đỉnh lưới thân xe (khối lồi, rút gọn còn 55 điểm, thân hiển thị lồi ra ngoài vỏ tối đa 1,5 cm); đáy cắt ở y = −0,20;
// chân gương (0,86; 0,54) hạ về 0,84; 0,40 để hông xe là mặt gần đứng như thân thật (đâm hông không bị lực đặt quá cao làm lật).
const SKIN_HALF_PTS = [
  0.24, -0.12, -2.14, 0.24, -0.01, -2.14, 0.03, -0.2, -2.12, 0.46, -0.2, -2.07, 0.54, -0.1, -2.05, 0.39, 0.09, -2.05, 0, 0.2, -2.04,
  0.59, 0, -2, 0.65, -0.2, -1.96, 0.25, 0.26, -1.93, 0.66, 0.09, -1.91, 0.75, -0.2, -1.85, 0.58, 0.26, -1.85, 0.07, 0.32, -1.84,
  0.72, 0.09, -1.83, 0.69, 0.29, -1.72, 0.73, 0.22, -1.7, 0.59, 0.35, -1.66, 0.81, -0.2, -1.62, 0.82, 0.04, -1.56, 0.84, 0.4, -0.73,
  0.81, -0.2, -0.49, 0.57, 0.78, -0.41, 0, 0.84, -0.36, 0.53, 0.86, -0.15, 0.02, 0.92, 0.01, 0.8, -0.2, 0.07, 0.51, 0.9, 0.26,
  0.01, 0.93, 0.58, 0.52, 0.89, 0.72, 0.51, 0.87, 0.91, 0.58, 0.8, 0.98, 0.83, 0.36, 1.02, 0, 0.91, 1.16, 0.55, 0.78, 1.2,
  0.83, 0.08, 1.56, 0.78, -0.19, 1.63, 0.59, 0.52, 2, 0.72, 0.43, 2.01, 0.73, -0.15, 2.02, 0.7, -0.2, 2.05, 0.63, 0.43, 2.08,
  0.42, 0.53, 2.08, 0.64, -0.19, 2.12, 0.51, 0.43, 2.13, 0.14, 0.55, 2.14, 0.64, -0.02, 2.15, 0, 0.53, 2.17, 0.5, -0.19, 2.18,
  0.3, 0.38, 2.19, 0.53, -0.01, 2.2, 0.38, -0.12, 2.22, 0.04, -0.17, 2.24, 0.23, 0.11, 2.24, 0.05, 0, 2.25,
];
const SKIN_FRONT_Z = -2.14, SKIN_REAR_Z = 2.25, SKIN_HALF_W = 0.86, SKIN_BOTTOM = -0.2, SKIN_TOP = 0.93;
// [MỚI chân thật va chạm] Vùng hấp thụ xung lực (crumple zone). Lực đẩy theo độ lún d của vỏ vào vật cản:
//   chất tải  F = Fp·s²/(1+s²) + ks·(d − ds)²₊ + cl·v·min(1, s),  s = d/d0   (mềm lúc đầu như cản xốp, rồi gần như phẳng
//             như dầm hấp thụ bị bẹp, cứng dần khi sắp lún hết; cl·v: kết cấu cứng hơn khi bị ép nhanh);
//   nhả tải   chỉ trả lại phần đàn hồi (rec = 15% độ lún) -> hệ số phục hồi ~0,1 như va chạm xe thật (gần như không nẩy);
//   phần lún còn lại (xe thật bị bẹp vĩnh viễn, ở đây thân không biến dạng) được đẩy ra từ từ bằng lực nhỏ có giảm chấn
//   (đủ thắng phanh/bánh xe, nhưng tốc độ đẩy ra chỉ vài cm/s), để thân hiển thị không nằm lại trong tường.
// Mốc xe thật (tham khảo chung, chưa có số riêng của Vios): đâm tường cứng ~50–56 km/h, xung lực kéo dài ~0,08–0,1 s,
// lún động ~0,5–0,7 m, trung bình ~20–25 g. Ở đây vùng lún ngắn hơn (tối đa 0,5 m ở mũi) vì thân xe hiển thị không bẹp,
// nên cứng hơn xe thật khoảng 1,5 lần: 50 km/h -> xung ~75–90 ms, lún ~0,22 m. Các số là ƯỚC TÍNH.
const CRUSH = {
  coreFront: -1.50, coreRear: 1.70, coreHalfW: 0.70, coreBottom: -0.22, coreTop: 0.80, // lõi cứng (m, trục thân xe)
  zones: {
    front: { Fp: 250e3, d0: 0.12, ds: 0.45, ks: 1.5e7, cl: 10e3 }, // mũi: lún tới 0,64 m mới chạm lõi
    rear: { Fp: 220e3, d0: 0.12, ds: 0.38, ks: 1.5e7, cl: 10e3 }, // đuôi: 0,55 m
    side: { Fp: 180e3, d0: 0.05, ds: 0.10, ks: 3.0e7, cl: 8e3 }, // hông: 0,16 m
    roof: { Fp: 120e3, d0: 0.04, ds: 0.08, ks: 3.0e7, cl: 6e3 },
  },
  rec: 0.11, // phần độ lún đàn hồi trả lại (tối đa) ...
  unloadK: 6e6, // ...và độ cứng lúc nhả tải (N/m): phần đàn hồi chỉ vài cm -> nẩy lại ~0,07–0,1 vận tốc va (xe thật ~0,1)
  capK: 2.5, // lực vùng hấp thụ tối đa = 2,5·Fp
  pushK: 400e3, pushMax: 20e3, pushC: 60e3, // lực đẩy thân ra khỏi vật cản sau cú va (N/m, N, N·s/m)
  relax: 0.5, relaxAge: 0.3, relaxV: 1.0, // "quên" vết lún 0,5 m/s khi xe nằm/tựa vào vật cản quá 0,3 s và lún/nhả chậm hơn 1 m/s
  mu: 0.4, // ma sát tôn/nhựa với bê tông khi quẹt
  impactMin: 0.6, // m/s: chạm nhẹ hơn thì không tính là cú va (chỉ cọ)
};

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

// [MỚI chân thật va chạm] Hình thân xe nén tạm thời theo độ lún vùng hấp thụ (chỉ phần đầu trước z = −1,05 m và đuôi sau +1,15 m,
// khoang lái không đổi), để mũi/đuôi xe nhìn thấy dừng ở mặt tường thay vì xuyên vào. Hết lún (xe lùi ra) thì hình trở lại:
// KHÔNG lưu hỏng hóc. Làm trong shader đỉnh (không sửa lưới), dùng chung cho mọi vật liệu ngoại thất.
const SQUASH = { f0: -1.05, nose: SKIN_FRONT_Z, r0: 1.15, tail: SKIN_REAR_Z };
// [PHASE 3 sửa sau kiểm tra] Vỏ va chạm của Vios gom thành một gói. Xe khác truyền gói riêng qua spec.collision (cùng các khoá),
// để không mượn hình Vios. Vios dùng đúng các hằng số trên nên va chạm giống hệt từng bit.
export const VIOS_COLLISION = Object.freeze({
  halfPts: SKIN_HALF_PTS, frontZ: SKIN_FRONT_Z, rearZ: SKIN_REAR_Z, halfW: SKIN_HALF_W, bottom: SKIN_BOTTOM, top: SKIN_TOP,
  crush: CRUSH,
  zoneFrontZ: -1.2, zoneRearZ: 1.2, zoneRoofY: 0.6, // ranh vùng hấp thụ: mũi / đuôi / mui / hông (trục thân xe)
});
function addCrushShader(mat, U) {
  if (!mat || mat.userData.crushShader) return;
  mat.userData.crushShader = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prev) prev.call(mat, shader, renderer);
    Object.assign(shader.uniforms, U);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uCrushBody;\nuniform mat4 uCrushBodyInv;\nuniform vec2 uCrush;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  if (uCrush.x + uCrush.y > 0.0) {
    vec3 crB = (uCrushBodyInv * (modelMatrix * vec4(transformed, 1.0))).xyz;
    float crDz = uCrush.x * clamp((${SQUASH.f0.toFixed(3)} - crB.z) / ${(SQUASH.f0 - SQUASH.nose).toFixed(3)}, 0.0, 1.0)
               - uCrush.y * clamp((crB.z - ${SQUASH.r0.toFixed(3)}) / ${(SQUASH.tail - SQUASH.r0).toFixed(3)}, 0.0, 1.0);
    transformed += inverse(mat3(modelMatrix)) * (mat3(uCrushBody) * vec3(0.0, 0.0, crDz));
  }`);
  };
  const key = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : null;
  mat.customProgramCacheKey = () => (key ? key() : '') + '|vios-crush';
}

function sampleCurve(curve, x) {
  if (x <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const a = curve[i - 1];
    const b = curve[i];
    if (x <= b[0]) {
      return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
    }
  }
  return curve[curve.length - 1][1];
}

// [MỚI] giảm chấn digressive (Roblox): dưới "knee" tỉ lệ thuận, trên đó chỉ tăng thêm hiRatio phần
function digressive(v, kLow, knee, hiRatio) {
  const av = Math.abs(v);
  if (av <= knee) return v * kLow;
  return Math.sign(v) * (knee * kLow + (av - knee) * kLow * hiRatio);
}

function ackermann(steerRad, isLeft, wb, track) {
  const s = Math.abs(steerRad);
  if (s < 1e-4) return 0;
  const tanS = Math.tan(s);
  const inner = Math.atan((wb * tanS) / Math.max(wb - 0.5 * track * tanS, 0.3));
  const outer = Math.atan((wb * tanS) / (wb + 0.5 * track * tanS));
  // Positive steerRad = turn left (+Y rotation in Three.js where -Z is forward)
  const isInner = (steerRad > 0 && isLeft) || (steerRad < 0 && !isLeft);
  const raw = isInner ? inner : outer;
  return Math.sign(steerRad) * (s + (raw - s) * 0.85);
}

// [SỬA chân thật] Hình chùm sáng đèn pha vẽ thành ảnh chiếu (SpotLight.map), theo góc ngang h / góc đứng v (độ).
// Cốt: đường cắt ngang -0,57° bên trái (phía xe ngược chiều), bên phải nâng 15° lên tới +1° (soi lề đường, giao thông
// bên phải như Việt Nam), điểm nóng chúc xuống ~1,3°, trên đường cắt chỉ còn ~1 % (chống loá).
// Pha: điểm nóng hẹp ngay trục ngang, không có đường cắt.
const BEAM_HALF_ANGLE = THREE.MathUtils.degToRad(40);
const HEAD_LOW_CD = 145; // cường độ cân chỉnh theo ánh sáng cảnh tối mới (chiếu ~50 m trên nhựa ướt không cháy cột đèn)
const HEAD_HIGH_CD = 320; // pha mạnh gấp >2× cốt, chiếu xa ~80 m không nổ bloom trên thân dừa
function makeBeamTexture(kind) {
  const N = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(N, N);
  const g = (x, s) => Math.exp(-0.5 * (x / s) * (x / s));
  const tA = Math.tan(BEAM_HALF_ANGLE);
  const R2D = 180 / Math.PI;
  const kick = Math.tan(THREE.MathUtils.degToRad(15));
  const low = (h, v) => {
    const cut = h < 0 ? -0.57 : Math.min(-0.57 + h * kick, 1.0);
    const below = Math.min(1, Math.max(0, (cut - v) / 0.45));
    const edge = below * below * (3 - 2 * below);
    // Phân bố theo chiều đứng chọn để mặt đường sáng khá đều từ ~8 m tới ~30 m rồi tắt dần tới ~50-60 m (E ∝ I·cao/d³)
    const beam = 1.0 * g(h - 1.5, 5) * g(v + 1.3, 0.8) + 0.12 * g(h, 14) * g(v + 3, 2) + 0.015 * g(h, 26) * g(v + 6, 5);
    return (beam / 1.1) * edge + 0.011 * g(h, 18) * (1 - edge);
  };
  // Pha: lõi hẹp quanh trục + viền rộng, cộng 75 % chùm cốt (tính theo cd) để phía gần không tối hơn cốt.
  // Theo tính toán: mặt đường còn ~5 % độ rọi của cốt-tại-20 m ở ~50 m (cốt) và ~100 m (pha).
  const high = (h, v) => (1.0 * g(h, 3.4) * g(v - 0.1, 1.5) + 0.22 * g(h, 10) * g(v + 0.4, 2.0) + 0.03 * g(h, 22) * g(v + 1.5, 3.5)) / 1.05
    + 0.75 * low(h, v) * (HEAD_LOW_CD / HEAD_HIGH_CD);
  const f = kind === 'high' ? high : low;
  for (let j = 0; j < N; j++) {
    const tv = (1 - (j + 0.5) / N) * 2 - 1; // dòng trên cùng của ảnh = phía trên
    for (let i = 0; i < N; i++) {
      const th = ((i + 0.5) / N) * 2 - 1;
      const x = th * tA, y = tv * tA;
      const h = Math.atan(x) * R2D;
      const v = Math.atan(y / Math.sqrt(1 + x * x)) * R2D;
      const off = Math.atan(Math.sqrt(x * x + y * y)) / BEAM_HALF_ANGLE; // 1 = mép nón sáng
      const fade = off >= 1 ? 0 : off <= 0.8 ? 1 : 1 - (off - 0.8) / 0.2;
      const lin = Math.min(1, f(h, v) * fade);
      // lưu dạng sRGB để vùng tối có đủ độ mịn (8 bit), three tự đổi lại tuyến tính
      const s = lin <= 0.0031308 ? lin * 12.92 : 1.055 * Math.pow(lin, 1 / 2.4) - 0.055;
      const k = (j * N + i) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = Math.round(s * 255);
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}


// [SỬA] Tách các mặt vải be (trần, cột kính, tấm che nắng) của khoang lái sang vật liệu vải riêng.
// Vải nằm ở ô màu be của ảnh atlas (u ≈ 0,8125, v ≈ 0,1875).
function splitCabinFabric(mesh, baseMat) {
  const g = mesh.geometry;
  const uv = g.attributes.uv;
  if (!uv) return;
  const idx = g.index ? Array.from(g.index.array) : [...Array(g.attributes.position.count).keys()];
  const rest = [], fabric = [];
  for (let i = 0; i < idx.length; i += 3) {
    let u = 0, v = 0;
    for (let k = 0; k < 3; k++) { u += uv.getX(idx[i + k]); v += uv.getY(idx[i + k]); }
    u /= 3; v /= 3;
    (Math.abs(u - 0.8125) < 0.012 && Math.abs(v - 0.1875) < 0.012 ? fabric : rest).push(idx[i], idx[i + 1], idx[i + 2]);
  }
  if (!fabric.length) return;
  const ng = g.clone();
  ng.setIndex([...rest, ...fabric]);
  ng.clearGroups();
  ng.addGroup(0, rest.length, 0);
  ng.addGroup(rest.length, fabric.length, 1);
  mesh.geometry = ng;
  const fab = new THREE.MeshStandardMaterial({
    map: baseMat.map,
    color: new THREE.Color(0.66, 0.66, 0.66),
    roughness: 0.97,
    metalness: 0,
    envMapIntensity: 0.15,
    side: THREE.DoubleSide,
  });
  fab.name = 'Vios_CabinFabric';
  fab.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <aomap_fragment>',
      '#include <aomap_fragment>\n\treflectedLight.indirectDiffuse *= 0.45;\n\treflectedLight.indirectSpecular *= 0.2;'
    );
  };
  fab.customProgramCacheKey = () => 'vios-cabin-fabric';
  mesh.material = [baseMat, fab];
}

// [SỬA chân thật vật liệu] Ảnh atlas của mô hình chia 8 x 8 ô (hàng đếm từ trên xuống). Hai hàng đầu là các ô màu trơn
// dùng cho từng loại bề mặt: (0,0) sơn trắng, (0,1) nhựa đen bóng mờ, (0,2) nhựa đen nhám/hốc bánh, (0,3) cao su lốp,
// (0,7) mặt gương, (1,0)-(1,1) biển số, (1,4) mâm hợp kim, (1,5) và (1,7) mạ crôm (logo, viền đèn).
// Trước đây mọi ô dùng chung một vật liệu (nhám 0,26) nên nhựa, cao su, crôm, mâm đều bóng như nhau.
// Hàm này xếp lại tam giác của lưới theo ô màu và gán mỗi nhóm một vật liệu riêng (không đổi hình, chỉ đổi thứ tự vẽ).
function splitByAtlasCell(mesh, slotOf, mats) {
  const g = mesh.geometry;
  const uv = g.attributes.uv;
  if (!uv) return false;
  const idx = g.index ? g.index.array : null;
  const triCount = idx ? idx.length / 3 : g.attributes.position.count / 3;
  const lists = mats.map(() => []);
  for (let t = 0; t < triCount; t++) {
    let u = 0, v = 0;
    const ii = [0, 1, 2].map((k) => (idx ? idx[t * 3 + k] : t * 3 + k));
    for (const i of ii) { u += uv.getX(i); v += uv.getY(i); }
    const slot = slotOf(Math.floor((v / 3) * 8), Math.floor((u / 3) * 8));
    lists[slot].push(ii[0], ii[1], ii[2]);
  }
  const ng = g.clone();
  const all = [];
  ng.clearGroups();
  lists.forEach((l, s) => {
    if (!l.length) return;
    ng.addGroup(all.length, l.length, s);
    for (const i of l) all.push(i);
  });
  ng.setIndex(g.attributes.position.count > 65535 ? new THREE.Uint32BufferAttribute(all, 1) : new THREE.Uint16BufferAttribute(all, 1));
  mesh.geometry = ng;
  mesh.material = mats;
  return true;
}

// [MỚI chân thật] Biển số Việt Nam hư cấu "79A-000.00" (79 = Khánh Hòa; số 000.00 không bao giờ được cấp nên không trùng xe thật).
// Biển cũ là 30E-826.88 (Hà Nội), có thể trùng biển xe có thật. Nền trắng, viền và chữ đen, biển dài 520 x 110 mm
// (QCVN 08:2024/BCA ban hành kèm Thông tư 81/2024/TT-BCA). Tấm biển trong mô hình đã được kéo đúng 520 x 110 mm.
function makePlateTexture(text = '79A-000.00') {
  const W = 1040, H = 220; // 2 điểm ảnh / mm
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#16181a';
  ctx.fillRect(0, 0, W, H);
  const rr = (x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  };
  ctx.fillStyle = '#f3f4f2';
  rr(2, 2, W - 4, H - 4, 18); ctx.fill();
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 7; // viền đen ~3,5 mm
  rr(12, 12, W - 24, H - 24, 12); ctx.stroke();
  ctx.fillStyle = '#111';
  ctx.font = 'bold 170px "Arial Narrow", "Roboto Condensed", "DejaVu Sans Condensed", "Liberation Sans Narrow", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const tw = ctx.measureText(text).width;
  ctx.save();
  ctx.translate(W / 2, H / 2 + 6);
  ctx.scale(Math.min(1, (W * 0.88) / tw), 1); // chữ hẹp như phông biển số, cao ~80 mm
  ctx.fillText(text, 0, 0);
  ctx.restore();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false; // cùng quy ước UV của glTF
  // tấm biển dùng ô atlas u 0..0,25, v 0,125..0,25 -> kéo ảnh biển ra phủ đúng ô đó
  tex.repeat.set(4, 8);
  tex.offset.set(0, -1);
  tex.anisotropy = 4;
  return tex;
}

// [MỚI chân thật] Bóng tiếp xúc (che khuất ánh sáng trời) dưới gầm xe: dưới gầm và quanh 4 lốp gần như không nhận được
// ánh sáng trời, nên xe thật luôn có một vệt tối mềm ôm sát thân, kể cả khi trời râm, lúc bình minh hay ban đêm.
// Bản đồ bóng của mặt trời không tạo được vệt này. Ảnh: vệt mềm theo hình chữ nhật bo tròn của thân + 4 đốm dưới lốp.
const CSHADOW_W = 2.3, CSHADOW_L = 5.0; // m, mặt phẳng bóng (thân 1,69 x 4,38 m + viền mờ)
function makeContactShadowTexture(trackHalf, wbHalf) {
  const W = 128, H = 280;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(W, H);
  const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const x = ((i + 0.5) / W - 0.5) * CSHADOW_W;
      const z = ((j + 0.5) / H - 0.5) * CSHADOW_L;
      // khoảng cách tới hình chữ nhật bo tròn 1,45 x 4,0 m (gầm xe), viền mờ ~0,38 m
      const dx = Math.max(Math.abs(x) - 0.62, 0), dz = Math.max(Math.abs(z) - 1.9, 0);
      const d = Math.hypot(dx, dz) - 0.12;
      let a = 0.78 * (1 - sstep(-0.12, 0.38, d));
      // tối hơn ở giữa gầm (xa mép, càng ít trời lọt vào)
      a *= 0.75 + 0.25 * (1 - sstep(0, 0.75, Math.abs(x)));
      // đốm đậm dưới chỗ lốp chạm đường
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const r = Math.hypot((x - sx * trackHalf) / 0.16, (z - sz * wbHalf) / 0.34);
        a = Math.max(a, 0.94 * (1 - sstep(0.35, 1.0, r)));
      }
      const k = (j * W + i) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = 0;
      img.data[k + 3] = Math.round(Math.min(1, a) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// [PHASE 3] Spec mặc định của Vios cho SimVehicle (bản đầy đủ là VIOS_SPEC trong core/vehicle_spec.js; physics.js không import
// file đó để tránh vòng import, test/contracts kiểm tra hai bản khớp nhau).
const VIOS_DEFAULT_SPEC = Object.freeze({ id: 'vios_15emt', drivetrain: 'FWD', physics: VIOS_CONFIG });

// [PHASE 3] SimVehicle: một chiếc xe bất kỳ dựng từ VehicleSpec (core/vehicle_spec.js). Toàn bộ vật lý cũ của Vios
// giữ nguyên từng phép tính; chỗ nào trước đây viết cứng "bánh trước kéo" nay đọc từ spec.drivetrain (FWD/RWD).
// Vios (FWD) đi đúng đường code cũ — bộ đo test/physics chứng minh khớp từng bit trên đường phẳng khô.
export class SimVehicle {
  constructor(RAPIER, world, scene, spec = null) {
    this.RAPIER = RAPIER;
    this.world = world;
    this.scene = scene;
    this.spec = spec || VIOS_DEFAULT_SPEC;
    this.C = this.spec.physics;
    if (this.spec.drivetrain !== 'FWD' && this.spec.drivetrain !== 'RWD') {
      throw new Error(`[SimVehicle] Chưa hỗ trợ dẫn động ${this.spec.drivetrain} (mới có FWD, RWD)`);
    }
    this.drivenIdx = this.spec.drivetrain === 'RWD' ? [2, 3] : [0, 1]; // FL, FR, RL, RR

    // Visual Root tracking Rapier chassis RigidBody
    this.carGroup = new THREE.Group();
    this.carGroup.name = this.spec.id === 'vios_15emt' ? 'Vios_Root' : `${this.spec.id}_Root`;
    this.scene.add(this.carGroup);

    this.interiorGroup = new THREE.Group();
    this.steeringPivot = null;
    this.lightMats = { head: [], brake: [], rev: [], turnL: [], turnR: [] };
    this.headSpotL = null;
    this.headSpotR = null;

    // Rapier Chassis RigidBody (center of mass ~0.52 m above ground)
    this.comHeightOffset = 0.52;
    const rbDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(-45.5, 1.2, 11.2)
      // [SỬA] Bỏ "giảm chấn ảo" của Rapier: trước đây nó như một lực cản vô hình ~1400 N ở 90 km/h
      // (xe không lên nổi tốc độ). Lực cản giờ chỉ còn gió + lăn bánh như xe thật.
      .setLinearDamping(0.0)
      .setAngularDamping(0.02)
      .setCanSleep(false);
    this.body = world.createRigidBody(rbDesc);

    // Upper chassis collider (raised slightly above wheels so suspension rays touch ground cleanly)
    // [SỬA] Trọng tâm đặt đúng chỗ của xe thật: cao 0,54 m, lệch về trước để cầu trước gánh 61%.
    // Trước đây khối lượng nằm giữa hộp va chạm (cao ~0,74 m, chia 50/50) nên xe chúi và tự trôi.
    const restAtCom = this.C.restLengthFront * this.C.frontWeight + this.C.restLength * (1 - this.C.frontWeight); // [vòng 5] chân trước dài hơn
    const groundLocalY = 0.04 - restAtCom + 0.14 - this.C.wheelRadius; // ≈ -0.52
    const comLocal = {
      x: 0,
      // [SỬA vòng kiểm tra 1] Rapier tính trọng tâm theo khung của khối va chạm (đặt cao hơn thân 0,22 m),
      // nên phải trừ 0,22 m. Trước đây trọng tâm thực tế nằm ở ~0,76 m thay vì 0,54 m → xe nghiêng quá nhiều.
      // [SỬA chân thật va chạm] khối lõi mới vẫn đặt ở +0,22 m như hộp cũ: trọng tâm/khối lượng/quán tính giống hệt từng bit.
      y: groundLocalY + this.C.comHeight - 0.22,
      z: -this.C.wheelbase * 0.5 + (1 - this.C.frontWeight) * this.C.wheelbase,
    };
    // [SỬA chân thật va chạm] Hai lớp va chạm thay cho hộp cứng 1,66 × 0,88 × 4,16 m (thấp hơn thân thật 0,57 m, ngắn hơn 0,22 m):
    //  - "vỏ" (skin): khối lồi ôm sát thân hiển thị (sai lệch < 1,5 cm, bỏ gương gập được), chỉ để dò chạm, KHÔNG cho Rapier đẩy;
    //    lực đẩy do vùng hấp thụ xung lực tự tính trong stepCrush() theo độ lún + tốc độ lún, nên xe dừng trong ~0,07–0,09 s như xe thật
    //    thay vì 1 bước vật lý (8 ms, 140–230 g);
    //  - "lõi" (core): khối cứng Rapier nhỏ hơn vỏ đúng bằng chiều sâu vùng hấp thụ (mũi 0,50 m, đuôi 0,45 m, hông 0,16 m, mui 0,13 m):
    //    chỉ chạm khi vùng hấp thụ đã lún hết (đâm rất mạnh), và giữ xe không bao giờ xuyên qua tường.
    //  Đáy vỏ/lõi cao như hộp cũ (0,30 m trên mặt đường) để gờ, vỉa, mặt đường vẫn chỉ chạm qua bánh xe như trước.
    const HULL = this.spec.collision || VIOS_COLLISION;
    this.hull = HULL;
    const half = HULL.halfPts;
    const skinPts = [];
    for (let i = 0; i < half.length; i += 3) {
      skinPts.push(half[i], half[i + 1], half[i + 2]);
      if (half[i] > 0.01) skinPts.push(-half[i], half[i + 1], half[i + 2]);
    }
    const CR = HULL.crush;
    // lõi = vỏ co lại: đoạn đầu/đuôi xe (ngoài ±1,0 m) nén theo chiều dọc, bề ngang và chiều cao co đều
    const coreMapZ = (z) => (z < -1.0 ? -1.0 + (z + 1.0) * (CR.coreFront + 1.0) / (HULL.frontZ + 1.0)
      : z > 1.0 ? 1.0 + (z - 1.0) * (CR.coreRear - 1.0) / (HULL.rearZ - 1.0) : z);
    const corePts = [];
    for (let i = 0; i < skinPts.length; i += 3) {
      corePts.push(skinPts[i] * CR.coreHalfW / HULL.halfW, CR.coreBottom + (skinPts[i + 1] - HULL.bottom) * (CR.coreTop - CR.coreBottom) / (HULL.top - HULL.bottom) - 0.22, coreMapZ(skinPts[i + 2]));
    }
    const colDesc = RAPIER.ColliderDesc.convexHull(new Float32Array(corePts))
      .setTranslation(0, 0.22, 0) // điểm lõi đã trừ 0,22 ở trên
      .setMassProperties(
        this.C.mass,
        comLocal,
        { x: this.C.inertiaPitch, y: this.C.inertiaYaw, z: this.C.inertiaRoll },
        { x: 0, y: 0, z: 0, w: 1 }
      )
      .setFriction(0.35)
      .setRestitution(0.05);
    this.chassisCollider = world.createCollider(colDesc, this.body);
    const skinDesc = RAPIER.ColliderDesc.convexHull(new Float32Array(skinPts))
      .setDensity(0)
      .setContactSkin(0.35) // dò trước 0,35 m (xe 120 km/h đi 0,28 m mỗi bước) để lực bắt đầu đúng lúc vỏ chạm, không trễ 1–2 bước
      .setSolverGroups(0); // không nhóm giải lực nào: Rapier vẫn tính điểm chạm nhưng không đẩy
    this.skinCollider = world.createCollider(skinDesc, this.body);
    this.crushCfg = CR;
    this.crushPairs = new Map(); // mỗi vật đang chạm vỏ: độ lún lớn nhất, lực lớn nhất (vòng trễ biến dạng)
    this.crashSeq = 0; // [MỚI va chạm] tăng 1 mỗi cú va (âm thanh, rung tay cầm, camera đọc)
    this.lastCrash = null;
    this.scrapeLevel = 0; // 0..1 độ mạnh tiếng cọ/quẹt dọc vật cản
    this.scrapeSpeed = 0;
    this.crushDepth = 0; // độ lún sâu nhất hiện tại (m) và vùng (front/rear/side/roof), cho hình thân xe nén tạm
    this.crushZone = null;
    this.visCrushF = 0; this.visCrushR = 0; // độ nén hình mũi/đuôi xe (m)
    this.crushU = { uCrushBody: { value: new THREE.Matrix4() }, uCrushBodyInv: { value: new THREE.Matrix4() }, uCrush: { value: new THREE.Vector2() } };

    // 4 Raycast Suspension Wheels (in carGroup local coords: -X Left, +X Right, +Y Up, -Z Forward, +Z Rear)
    const mountY = 0.04;
    const fZ = -this.C.wheelbase * 0.5;
    const rZ = +this.C.wheelbase * 0.5;
    const defs = [
      { name: 'FL', front: true, isLeft: true, mount: new THREE.Vector3(-this.C.trackFront * 0.5, mountY, fZ) },
      { name: 'FR', front: true, isLeft: false, mount: new THREE.Vector3(+this.C.trackFront * 0.5, mountY, fZ) },
      { name: 'RL', front: false, isLeft: true, mount: new THREE.Vector3(-this.C.trackRear * 0.5, mountY, rZ) },
      { name: 'RR', front: false, isLeft: false, mount: new THREE.Vector3(+this.C.trackRear * 0.5, mountY, rZ) },
    ];

    this.wheels = defs.map((d, wi) => {
      const staticLoad = this.C.mass * 9.81 * (d.front ? this.C.frontWeight : 1 - this.C.frontWeight) * 0.5;
      const k = d.front ? this.C.springKFront : this.C.springKRear;
      const rest = d.front ? this.C.restLengthFront : this.C.restLength; // [MỚI vòng kiểm tra 5]
      // [SỬA vòng kiểm tra 3] lò xo chỉ gánh phần thân (tải bánh trừ khối lượng không treo); lốp bẹp thêm tải/độ cứng lốp
      const staticComp = clamp((staticLoad - this.C.unsprungMass * 9.81) / k, 0.03, rest * 0.7);
      const tyreDefl0 = staticLoad / this.C.tyreVertK;
      const steerNode = new THREE.Group();
      const spinNode = new THREE.Group();
      steerNode.position.set(d.mount.x, mountY - (rest - staticComp), d.mount.z);
      steerNode.add(spinNode);
      this.carGroup.add(steerNode);
      return {
        ...d,
        driven: this.drivenIdx.includes(wi), // [PHASE 3] bánh có nhận lực kéo của máy (thay cho w.front viết cứng)
        springK: k,
        rest,
        damperBump: d.front ? this.C.damperBumpFront : this.C.damperBumpRear,
        damperRebound: d.front ? this.C.damperReboundFront : this.C.damperReboundRear,
        staticComp,
        tyreDefl0,
        hub: staticComp, // [MỚI vòng kiểm tra 3] độ nén giảm xóc theo vị trí bánh thật (có quán tính riêng)
        hubVel: 0,
        cgLast: null,
        staticLoad, // [MỚI] tải đứng yên của bánh (dùng cho bám theo tải và EBD)
        compVel: 0,
        tanA: 0,
        camberGrip: 1,
        lastFy: 0,
        comp: staticComp,
        lastComp: staticComp,
        grounded: false,
        omega: 0,
        spin: 0,
        steer: 0,
        fz: staticLoad,
        slip: 0,
        steerNode,
        spinNode,
      };
    });

    // Drivetrain & Control State (starts running in N with handbrake ON so new players can drive right away or practice clutch!)
    this.transmission = 'Manual'; // 'Manual' | 'Auto'
    this.autoClutch = false;
    this.gear = 0; // -1=R, 0=N, 1..5
    this.selector = 'D';
    this.engineOn = true;
    this.cranking = false;
    this.crankTimer = 0;
    this.rpm = this.C.idleRPM;
    this.engineOmega = (this.C.idleRPM * Math.PI * 2) / 60;
    this.fuelCut = false; // [MỚI chân thật] đang cắt xăng ở giới hạn vòng tua (cho âm thanh / tay cầm nếu cần)
    this.fuelCutT = 0;

    this.throttle = 0;
    this.brakePedal = 0;
    this.clutchPedal = 0;
    this.clutchSlip = 0;
    this.parkingBrake = false;
    this.steerAngle = 0; // radians (+ = turn left)
    this.speedMS = 0;
    this.abs = true;
    this.absActive = false;
    this.brakePress = 0; // [MỚI chân thật] áp tổng phanh sau độ trễ thủy lực (0..1 theo bàn đạp)
    this.absDump = false; // [MỚI chân thật] kênh ABS bánh trước vừa xả áp (tay cầm đọc rồi xoá để rung đúng nhịp ABS)
    this.absCh = [0, 1, 2].map(() => ({ st: 0, p: 0, pLock: 0, tHold: 0 })); // FL, FR, trục sau
    this.absDumpSeq = 0; // [MỚI âm thanh] đếm số lần một kênh ABS bắt đầu xả áp (âm thanh 'rắc' theo đúng nhịp van)
    this.engLoad = 0; // [MỚI âm thanh] phần mô-men cháy máy đang tạo so với tối đa ở vòng tua đó (0 = không cháy: nhả ga/cắt xăng)
    this.tcs = true; // [SỬA vòng kiểm tra 2] xe thật bật TRC sẵn mỗi khi nổ máy
    this.tcsActive = false;
    this.trcCut = 1; // phần ga TRC cho phép (1 = không cắt)
    this.hacArmed = false;
    this.hacActive = false;
    this.hacTimer = 0;
    this.lastDriveForce = 0;
    this.vscActive = false;
    this.vscBrake = [0, 0, 0, 0];
    this.vscCut = 1;
    this.tireSlip = 0;

    this.ignitionHeldTime = 0;
    this.ignitionUsed = false;

    this.turnSignal = 0; // -1 trái, 0 tắt, 1 phải (xi-nhan)
    this.hazard = false; // [MỚI] đèn khẩn cấp là công tắc riêng, không dính vào xi-nhan
    this.blinkT0 = 0; // lúc bắt đầu nháy (để lần nháy đầu sáng ngay khi bật)
    this.headlightsOn = false; // đèn chiếu gần (cốt)
    this.highBeam = false; // [MỚI] đèn chiếu xa (pha) — chỉ sáng khi đèn đang bật
    this.flashTimer = 0; // [MỚI] nháy pha xin đường (sáng pha ~0,4 s kể cả khi đèn đang tắt)
    this.horn = false;
    this.ctl = 'kb';
    this.lastDriveGear = 0; // [MỚI tay cầm vòng 2] số tiến vừa rời trước khi về N // [MỚI tay cầm vòng 2] 'pad' khi có tay cầm: lời nhắc ghi nút tay cầm thay vì phím
    this.message = 'Máy đã nổ sẵn (số N) — Giữ Left Shift (côn) + nhấn E vào số 1 để lăn bánh!';
    this._msgSeq = 0;
    this.frontSlipLong = 0;
    this.stallSeq = 0; // [MỚI tay cầm vòng 4] đếm số lần chết máy (cho tay cầm rung)
    this.frontSlipLat = 0; // [MỚI tay cầm vòng 2] góc trượt ngang lốp trước / sau so với điểm bám tốt nhất (1 = tới giới hạn)
    this.rearSlipLat = 0;
    // [SỬA chân thật] mô-men tự cân bằng (SAT) ở vô lăng — xem stepSteerTorque()
    this.steerTorque = 0; // Nm tay người lái cảm thấy (sau trợ lực điện), dấu: + = kéo vô lăng sang trái
    this.steerTorqueCol = 0; // Nm ở trục lái trước trợ lực (lực làm vô lăng tự quay khi buông tay)
    this.steerTorqueStiff = 0; // Nm (trục lái) mỗi rad góc bánh, quanh điểm mô-men = 0
    this.steerFreeAngle = 0; // rad, góc bánh mà mô-men về 0 (buông tay thì vô lăng đi về đây)
    this.frontMz = 0; // Nm, tổng mô-men quanh trụ lái của 2 bánh trước (chưa chia tỉ số lái)
    this.satDrop = 0; // 0..1: SAT đã tụt bao nhiêu so với đỉnh (bánh trước sắp / đang trượt -> vô lăng nhẹ đi)
    this.drivenSlipLong = 0; // [PHASE 3] như frontSlipLong nhưng cho bánh kéo (siêu xe cầu sau)
    // [PHASE 3] Mặt đường vật lý (surface_physics.js): công tắc chung trong bảng Tiện ích; TẮT = đúng đường code cũ
    this.surface = new SurfacePhysics(this, this.spec.surface || null);
    // [PHASE 3] hộp số ly hợp kép (chỉ xe có C.dct, vd siêu xe): trạng thái sang số
    this.dctShiftT = 0;
    this.dctBlipRPM = 0;
    if (this.C.dct) { this.transmission = 'Auto'; this.selector = 'D'; this.gear = 1; }
  }

  /** [PHASE 3] Ép bật/tắt mặt đường vật lý riêng xe này (null = theo công tắc chung). */
  setSurfacePhysics(on) { this.surface.local = on === null ? null : !!on; }

  /** [PHASE 3] Số liệu cho Mini Telemetry: gia tốc G, độ nén 4 phuộc, trượt 4 lốp, nhiệt phanh/lốp. */
  getTelemetry() {
    const names = ['FL', 'FR', 'RL', 'RR'];
    return {
      g: this.telemetryG || { lat: 0, lon: 0 },
      surfaceOn: this.surface.enabled,
      wheels: this.wheels.map((w, i) => ({
        name: names[i],
        comp: w.comp - w.staticComp, // m, + = nén hơn lúc đứng yên
        slipRatio: w.kappa || 0,
        slipAngleDeg: ((w.alpha || 0) * 180) / Math.PI,
        brakeC: w.brakeTemp,
        tyreC: w.tyreTemp,
        surface: w.sKind || 'asphalt',
        water: w.water || 0,
        grounded: !!w.grounded,
      })),
      brakeGlow: this.surface.brakeGlow,
    };
  }

  /** [PHASE 3] Gỡ xe khỏi thế giới (đổi xe trong Garage): va chạm, thân Rapier, hình, vật liệu, texture riêng. */
  dispose() {
    const world = this.world;
    for (const c of [this.skinCollider, this.chassisCollider]) if (c && world.getCollider(c.handle)) world.removeCollider(c, false);
    if (this.body && world.getRigidBody(this.body.handle)) world.removeRigidBody(this.body);
    this.skinCollider = this.chassisCollider = null;
    this.body = null;
    const seen = new Set();
    this.carGroup.traverse((o) => {
      if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        if (seen.has(m)) continue;
        seen.add(m);
        for (const v of Object.values(m)) if (v && v.isTexture && !seen.has(v)) { seen.add(v); v.dispose(); }
        m.dispose();
      }
    });
    if (this.beamTex) for (const t of Object.values(this.beamTex)) t?.dispose?.();
    // [PHASE 3 sửa vòng kiểm tra 2] bóng tiếp xúc dưới gầm gắn thẳng vào scene (không nằm trong carGroup): gỡ riêng
    if (this.contactShadow) {
      const cs = this.contactShadow;
      cs.removeFromParent();
      cs.geometry?.dispose();
      cs.material?.map?.dispose();
      cs.material?.dispose();
      this.contactShadow = null;
    }
    this.carGroup.removeFromParent();
    this.interiorGroup?.removeFromParent?.();
  }

  // [SỬA chân thật] vệt bánh tổng (m) theo độ trượt đã chuẩn hoá s (1 = điểm bám tốt nhất): vệt khí nén giảm dần + caster
  frontTrail(s) {
    const C = this.C;
    const tp = s < C.satTrailZeroSlip
      ? C.satTrail0 * (1 - s / C.satTrailZeroSlip)
      : C.satTrailMin * Math.min(1, (s - C.satTrailZeroSlip) / 0.5);
    return tp + C.casterTrail;
  }

  // [SỬA chân thật] độ trượt mà SAT (lực bên × vệt bánh) đạt đỉnh, tính một lần từ chính mô hình lốp
  satPeakSlip() {
    if (this._satPeakS !== undefined) return this._satPeakS;
    const C = this.C;
    const B = Math.tan(Math.PI / (2 * C.shapeLat));
    let best = 0, bestS = 0.5;
    for (let s = 0.05; s <= 2; s += 0.005) {
      const m = Math.sin(C.shapeLat * Math.atan(B * s)) * this.frontTrail(s);
      if (m > best) { best = m; bestS = s; }
    }
    this._satPeakS = bestS;
    this._satPeakShape = best; // lực bên (chia μ·Fz) × vệt bánh tại đỉnh
    return bestS;
  }

  // [MỚI tay cầm vòng 2] Lời nhắc theo cách điều khiển: có tay cầm thì ghi nút tay cầm
  hint(kbText, padText) {
    return this.ctl === 'pad' ? padText : kbText;
  }
  get clutchHint() { return this.hint('đạp hết côn (Left Shift)', 'kéo hết cần phải xuống (côn)'); }

  say(msg) {
    this._msgSeq++;
    this.message = msg;
  }

  // [MỚI] Trạng thái hai bóng xi-nhan lúc này (dùng chung cho đèn xe, đồng hồ táp-lô và bảng phụ)
  signalLamps(now = performance.now()) {
    const active = this.hazard || this.turnSignal !== 0;
    const on = active && Math.floor((now - (this.blinkT0 || 0)) / 360) % 2 === 0;
    return { L: on && (this.hazard || this.turnSignal === -1), R: on && (this.hazard || this.turnSignal === 1) };
  }

  // [MỚI] Đèn pha đang sáng không (bật pha khi đèn đang bật, hoặc đang nháy pha)
  highBeamLit() {
    return (this.headlightsOn && this.highBeam) || this.flashTimer > 0;
  }

  // [MỚI] Bấm LB + RB cùng lúc: rút cần số thẳng về N (vẫn phải đạp côn như xe thật)
  // clutchSeen: [tay cầm vòng 3] côn lớn nhất tay cầm thấy từ lúc bấm nút tới lúc sang số (nhả côn ngay sau khi bấm vẫn được)
  toNeutral(clutchSeen = 0) {
    if (this.transmission === 'Manual') {
      const effClutch = this.autoClutch ? 1.0 : Math.max(this.clutchPedal, clutchSeen);
      if (effClutch < this.C.clutchShiftMin) {
        this.say(`⚠️ Chưa ${this.clutchHint} nên không rút về N được!`);
        return false;
      }
      if (this.gear === 0) return false;
      this.lastDriveGear = this.gear;
      this.gear = 0;
      this.say('Cần số về N');
      return true;
    }
    if (this.selector === 'N') return false;
    this.selector = 'N';
    return true;
  }

  attachGLB(gltfScene) {
    // vios_15emt.glb has +Z = Front, +X = Left, +Y = Up, ground at Y = 0.
    // Rotating Y by PI aligns +Z -> -Z (Forward), +X -> -X (Left), +Y -> +Y (Up)!
    const modelWrap = new THREE.Group();
    modelWrap.rotation.y = Math.PI;
    modelWrap.position.y = -this.comHeightOffset;
    this.carGroup.add(modelWrap);
    this.modelWrap = modelWrap; // [MỚI] gương thật và đồng hồ táp-lô gắn vào đây

    const wheelMeshes = {};
    let steerMesh = null;

    gltfScene.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.castShadow = true;
      obj.receiveShadow = true;

      // Upgrade PBR materials for glossy automotive clearcoat & crisp sky-reflective glass!
      if (obj.name === 'Vios_Glass') {
        // [SỬA chân thật] Kính cũ màu xanh đen + phản xạ 16 % chỉ cho ~1/3 ánh sáng lọt qua và phủ một lớp màn xám:
        // ban đêm từ ghế lái gần như không thấy vệt đèn pha. Kính ô tô thật cho qua ~75-80 %, phản xạ ~4 % mỗi mặt.
        obj.material = new THREE.MeshPhysicalMaterial({
          color: 0xa9bcc4,
          metalness: 0.12,
          roughness: 0.05,
          transmission: 0.68,
          transparent: true,
          opacity: 0.24,
          reflectivity: 0.5,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
          envMapIntensity: 1.5,
          side: THREE.DoubleSide,
        });
      } else if (obj.name === 'Vios_LightGlass') {
        obj.material = new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          roughness: 0.04,
          clearcoat: 1.0,
          transparent: true,
          opacity: 0.32,
          envMapIntensity: 1.4,
        });
      } else if (obj.material) {
        const src = obj.material;
        if (obj.name.includes('Body')) {
          // [SỬA chân thật vật liệu] Sơn trắng 2 lớp như xe thật: lớp màu trắng không kim loại (kim loại 0,22 cũ làm sơn trắng
          // ngả xám và phản chiếu nhuốm màu như kim loại), hơi nhám dưới lớp bóng; lớp phủ bóng (clearcoat) trong, rất phẳng nên
          // phản chiếu trời/nhà sắc nét. Bỏ hệ số phản chiếu 1,35 (môi trường đã được chỉnh đúng tỉ lệ trong bản sửa ánh sáng).
          obj.material = new THREE.MeshPhysicalMaterial({
            map: src.map || null,
            color: src.color ? src.color.clone() : new THREE.Color(0xf8fafc),
            roughness: 0.34,
            metalness: 0.0,
            clearcoat: 1.0,
            clearcoatRoughness: 0.035,
            envMapIntensity: 1.0,
          });
          obj.material.name = 'Vios_Paint';
        } else {
          obj.material = src.clone();
          if (obj.material.envMapIntensity !== undefined) obj.material.envMapIntensity = 1.0;
        }
      }

      // [MỚI] Kính cửa sổ và kính đèn không chặn nắng: nắng chiếu qua kính vào khoang lái như xe thật
      // (trước đây kính đổ bóng như tấm tôn nên khoang lái chỉ còn ánh sáng trời đều đều, trông bệt và sáng trắng).
      if (obj.name === 'Vios_Glass' || obj.name === 'Vios_LightGlass') obj.castShadow = false;
      // [MỚI chân thật va chạm] ngoại thất nén hình tạm thời khi đâm (khoang lái, vô lăng, bánh, gương trong không đổi)
      if (obj.name && !/Interior|Steering|Wheel|Mirror|DashCluster/.test(obj.name)) {
        for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) addCrushShader(m, this.crushU);
      }

      // [MỚI] Khoang lái bị mui, cột, cửa che bớt ánh sáng trời: giảm phần ánh sáng gián tiếp (trời, môi trường)
      // trên nội thất còn ~40%. Nắng chiếu thẳng qua kính vẫn sáng đủ. Cột A màu be hết bị trắng bệch.
      if (obj.name.includes('Interior') || obj.name === 'Vios_SteeringWheel') {
        const m = obj.material;
        if (m && m.isMeshStandardMaterial) {
          m.onBeforeCompile = (shader) => {
            shader.fragmentShader = shader.fragmentShader.replace(
              '#include <aomap_fragment>',
              '#include <aomap_fragment>\n\treflectedLight.indirectDiffuse *= 0.4;\n\treflectedLight.indirectSpecular *= 0.3;'
            );
          };
          m.customProgramCacheKey = () => 'vios-cabin-occlusion';
          if (m.envMapIntensity !== undefined) m.envMapIntensity = 0.6;
          // [SỬA] Nhựa nội thất trước đây bóng như kính (độ nhám 0,26) → nhựa mờ như xe thật
          m.roughness = 0.68;
          m.metalness = 0;
        }
        // [SỬA] Trần xe, cột kính (cột A) và nỉ màu be: tách ra vật liệu vải mờ, tối hơn, không phản chiếu trời.
        // Trước đây cột A trái hiện thành một mảng trắng to vì vải be dùng chung vật liệu bóng với nhựa.
        if (obj.name === 'Vios_Interior_Cabin' && m && m.isMeshStandardMaterial) splitCabinFabric(obj, m);
      }

      if (obj.name.startsWith('Vios_Wheel_')) {
        wheelMeshes[obj.name.replace('Vios_Wheel_', '')] = obj;
      } else if (obj.name === 'Vios_SteeringWheel') {
        steerMesh = obj;
      } else if (obj.name.includes('Interior')) {
        // Track interior meshes so center rearview mirror can see cleanly out back glass
        obj.userData.isInterior = true;
      }

      if (obj.name === 'Vios_Lights_Head') this.lightMats.head.push(obj.material);
      if (obj.name === 'Vios_Lights_TailBrake') this.lightMats.brake.push(obj.material);
      if (obj.name === 'Vios_Lights_Reverse') this.lightMats.rev.push(obj.material);
      if (obj.name === 'Vios_Lights_TurnL') this.lightMats.turnL.push(obj.material);
      if (obj.name === 'Vios_Lights_TurnR') this.lightMats.turnR.push(obj.material);
    });

    modelWrap.add(gltfScene);
    modelWrap.updateMatrixWorld(true);

    // Move interior cabin meshes into a toggleable group inside modelWrap
    const intMeshes = [];
    gltfScene.traverse((o) => { if (o.isMesh && o.userData.isInterior) intMeshes.push(o); });
    this.interiorGroup = new THREE.Group();
    modelWrap.add(this.interiorGroup);
    intMeshes.forEach((m) => this.interiorGroup.attach(m));

    // Re-parent the 4 wheel meshes into our physics wheel spinNodes with exact centered geometry!
    for (const w of this.wheels) {
      const m = wheelMeshes[w.name];
      if (!m) continue;
      m.geometry = m.geometry.clone();
      m.geometry.computeBoundingBox();
      const center = new THREE.Vector3();
      m.geometry.boundingBox.getCenter(center);
      m.geometry.translate(-center.x, -center.y, -center.z);
      m.position.set(0, 0, 0);
      m.rotation.set(0, Math.PI, 0);
      w.spinNode.add(m);
    }

    // Center steering wheel pivot so it rotates cleanly around its column axis inside cockpit!
    if (steerMesh) {
      steerMesh.geometry = steerMesh.geometry.clone();
      steerMesh.geometry.computeBoundingBox();
      const center = new THREE.Vector3();
      steerMesh.geometry.boundingBox.getCenter(center);
      const worldPivot = center.clone().applyMatrix4(steerMesh.matrixWorld);
      this.carGroup.updateMatrixWorld(true);
      const localPivot = this.carGroup.worldToLocal(worldPivot.clone());

      steerMesh.geometry.translate(-center.x, -center.y, -center.z);
      this.steeringPivot = new THREE.Group();
      this.steeringPivot.position.copy(localPivot);
      // Tilt column ~22 deg like real Toyota Vios steering column
      this.steeringPivot.rotation.x = THREE.MathUtils.degToRad(-22);

      const inner = new THREE.Group();
      this.steeringPivot.add(inner);
      this.carGroup.add(this.steeringPivot);

      steerMesh.position.set(0, 0, 0);
      steerMesh.rotation.set(THREE.MathUtils.degToRad(22), Math.PI, 0);
      inner.add(steerMesh);
      this.steeringSpinner = inner;
    }

    // Add real dual headlight SpotLights for dusk/night driving!
    // [SỬA chân thật] Suy giảm vật lý 1/d² (decay 2), không cắt cự ly; hình chùm (cốt/pha) do ảnh chiếu quyết định.
    // Trục đèn song song mặt đường, độ chúc của chùm cốt nằm trong ảnh chiếu.
    this.beamTex = { low: makeBeamTexture('low'), high: makeBeamTexture('high') };
    const mkHeadSpot = (x) => {
      const s = new THREE.SpotLight(0xfff1dc, 0, 95, BEAM_HALF_ANGLE, 0.16, 1.55);
      s.map = this.beamTex.low;
      s.position.set(x, 0.22, -2.08);
      s.target.position.set(x, 0.22, -40);
      this.carGroup.add(s);
      this.carGroup.add(s.target);
      return s;
    };
    this.headSpotL = mkHeadSpot(-0.62);
    this.headSpotR = mkHeadSpot(+0.62);

    // [MỚI chân thật] Bóng tiếp xúc dưới gầm: mặt phẳng mờ nằm trên mặt đường (không theo thân xe chúi/nghiêng/nảy),
    // đặt theo điểm chạm của 4 bánh trong syncVisuals(); mờ dần khi bánh rời mặt đất.
    const csGeo = new THREE.PlaneGeometry(CSHADOW_W, CSHADOW_L);
    csGeo.rotateX(-Math.PI / 2);
    const csMat = new THREE.MeshBasicMaterial({
      map: makeContactShadowTexture(this.C.trackFront * 0.5, this.C.wheelbase * 0.5),
      color: 0x000000,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
      toneMapped: false,
      fog: true,
    });
    this.contactShadow = new THREE.Mesh(csGeo, csMat);
    this.contactShadow.name = 'Vios_ContactShadow';
    this.contactShadow.renderOrder = 3;
    this.contactShadow.userData.ignoreGTAO = true;
    this.contactShadow.castShadow = false;
    this.contactShadow.receiveShadow = false;
    this.contactShadow.renderOrder = -1; // vẽ trước kính/đèn trong suốt của xe
    this.contactShadow.matrixAutoUpdate = false;
    this.contactShadowAlpha = 0;
    this.scene.add(this.contactShadow);
  }

  // [MỚI chân thật vật liệu] Tách vật liệu theo vùng cho viền/ốp ngoài, bánh xe và đèn pha (xem splitByAtlasCell).
  // Gọi SAU khi dựng gương (RealMirrorSystem lấy tam giác mặt gương ra khỏi lưới viền ngoài trước).
  applyRegionMaterials() {
    if (this._regionMats) return;
    this._regionMats = true;
    const wrap = this.modelWrap;
    if (!wrap) return;
    const atlas = (() => { let m = null; wrap.traverse((o) => { if (!m && o.isMesh && o.name === 'Vios_Exterior_Trim') m = o.material; }); return m; })();
    const map = atlas && atlas.map ? atlas.map : null;
    // nhựa đen bóng mờ (viền kính, cột B, lưới tản nhiệt, chân gương)
    const satinBlack = new THREE.MeshStandardMaterial({ name: 'Vios_SatinBlackPlastic', map, roughness: 0.45, metalness: 0 });
    // nhựa đen nhám (lót hốc bánh, gầm, cản dưới)
    const roughBlack = new THREE.MeshStandardMaterial({ name: 'Vios_RoughBlackPlastic', map, roughness: 0.78, metalness: 0 });
    // mạ crôm (logo Toyota, viền đèn pha, viền đèn sương mù)
    const chrome = new THREE.MeshStandardMaterial({ name: 'Vios_Chrome', color: 0xd9dde2, roughness: 0.1, metalness: 1.0 });
    // mặt gương còn sót (khi tắt gương thật vẫn trông như gương chứ không phải ô màu xám)
    const mirror = new THREE.MeshStandardMaterial({ name: 'Vios_MirrorGlass', color: 0xe6eaee, roughness: 0.03, metalness: 1.0 });
    const plate = new THREE.MeshStandardMaterial({ name: 'Vios_Plate', map: makePlateTexture(), roughness: 0.38, metalness: 0 });
    // bản sao vật liệu gốc: clone() chép cờ userData nhưng không chép shader nén khi đâm, nên xoá cờ để gắn lại
    const keep = (m) => { const c = m.clone(); delete c.userData.crushShader; return c; };

    const crushable = [];
    wrap.traverse((o) => {
      if (!o.isMesh) return;
      if (o.name === 'Vios_Exterior_Trim') {
        const base = keep(o.material);
        const ok = splitByAtlasCell(o, (r, c) => {
          if (r === 0 && c === 1) return 1;
          if (r === 0 && c === 2) return 2;
          if ((r === 1 && c === 5) || (r === 1 && c === 7)) return 3;
          if (r === 0 && c === 7) return 4;
          if (r === 1 && c <= 1) return 5;
          return 0;
        }, [base, satinBlack, roughBlack, chrome, mirror, plate]);
        if (ok) crushable.push(...o.material);
      } else if (o.name === 'Vios_Lights_Head') {
        // vỏ đen trong đèn không tự phát sáng; chóa phản xạ là kim loại sáng bóng và phát sáng khi bật đèn
        const reflector = keep(o.material);
        reflector.metalness = 0.85;
        reflector.roughness = 0.16;
        reflector.name = 'Vios_HeadReflector';
        const housing = new THREE.MeshStandardMaterial({ name: 'Vios_LampHousing', map, roughness: 0.4, metalness: 0 });
        const ok = splitByAtlasCell(o, (r, c) => (r === 6 && c === 1 ? 1 : 0), [reflector, housing]);
        if (ok) {
          this.lightMats.head = [reflector];
          crushable.push(reflector, housing);
        }
      }
    });
    // bánh xe: cao su đen nhám (cả hoa lốp lẫn chữ trên hông lốp), mâm hợp kim sơn bạc, logo giữa mạ crôm.
    // Chỉ 3 nhóm mỗi bánh để không thêm nhiều lệnh vẽ; 4 bánh dùng chung vật liệu.
    // Ô màu lốp trong atlas quá đen (~0,8 % phản xạ) -> nhân 2,5 cho ra ~2 % như cao su lốp thật.
    const rubber = new THREE.MeshStandardMaterial({ name: 'Vios_TyreRubber', map, color: new THREE.Color(2.5, 2.5, 2.5), roughness: 0.9, metalness: 0 });
    const alloy = new THREE.MeshPhysicalMaterial({
      name: 'Vios_AlloyRim', map, color: new THREE.Color(1.28, 1.28, 1.3), roughness: 0.32, metalness: 0.85,
      clearcoat: 0.6, clearcoatRoughness: 0.12,
    });
    for (const w of this.wheels) {
      const m = w.spinNode.children.find((c) => c.isMesh);
      if (!m) continue;
      splitByAtlasCell(m, (r, c) => (r === 1 && c === 4 ? 1 : r === 1 && c === 5 ? 2 : 0), [rubber, alloy, chrome]);
    }
    for (const m of crushable) addCrushShader(m, this.crushU);
  }

  // [MỚI chân thật] Đặt bóng tiếp xúc theo điểm chạm của các bánh (gọi mỗi khung hình từ syncVisuals)
  updateContactShadow() {
    const cs = this.contactShadow;
    if (!cs) return;
    const P = this._csP || (this._csP = new THREE.Vector3());
    const N = this._csN || (this._csN = new THREE.Vector3());
    const F = this._csF || (this._csF = new THREE.Vector3());
    const R = this._csR || (this._csR = new THREE.Vector3());
    P.set(0, 0, 0); N.set(0, 0, 0);
    let n = 0;
    for (const w of this.wheels) {
      if (!w.hitPoint) continue;
      P.add(w.hitPoint); N.add(w.normal); n++;
    }
    // mờ dần theo số bánh còn chạm đất (xe bay qua gờ thì bóng tan đi)
    const target = n >= 3 ? 1 : n / 4;
    this.contactShadowAlpha += (target - this.contactShadowAlpha) * 0.25;
    cs.visible = this.contactShadowAlpha > 0.02;
    cs.material.opacity = this.contactShadowAlpha;
    if (!n) return;
    P.divideScalar(n);
    N.normalize();
    // tâm bóng: điểm giữa 4 vết bánh (đúng tâm xe theo chiều dọc), nhích 1 cm lên khỏi mặt đường
    F.set(0, 0, -1).applyQuaternion(this.carGroup.quaternion);
    F.addScaledVector(N, -F.dot(N)).normalize();
    R.crossVectors(F, N).normalize();
    const e = cs.matrix.elements;
    // cột: trục X = phải, Y = pháp tuyến mặt đường, Z = phía sau xe
    e[0] = R.x; e[1] = R.y; e[2] = R.z; e[3] = 0;
    e[4] = N.x; e[5] = N.y; e[6] = N.z; e[7] = 0;
    e[8] = -F.x; e[9] = -F.y; e[10] = -F.z; e[11] = 0;
    e[12] = P.x + N.x * 0.015; e[13] = P.y + N.y * 0.015; e[14] = P.z + N.z * 0.015; e[15] = 1;
    cs.matrixWorldNeedsUpdate = true;
  }

  // [MỚI chân thật va chạm] cho bài thử: hàm đổi z (trục thân xe) của một điểm thân hiển thị theo độ nén hiện tại, null nếu không nén
  visualCrush() {
    const f = this.visCrushF || 0, r = this.visCrushR || 0;
    if (!(f + r > 0)) return null;
    return (_x, _y, z) => z + f * clamp((SQUASH.f0 - z) / (SQUASH.f0 - SQUASH.nose), 0, 1) - r * clamp((z - SQUASH.r0) / (SQUASH.tail - SQUASH.r0), 0, 1);
  }

  teleport(x, y, z, yawDeg = 0) {
    this.teleportSeq = (this.teleportSeq || 0) + 1; // [MỚI rung] tay cầm bỏ qua cú "va chạm" giả khi dịch chuyển xe
    const yawRad = THREE.MathUtils.degToRad(yawDeg);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawRad);
    this.body.resetForces(true);
    this.body.resetTorques(true);
    // [MỚI] Đặt xe đúng độ cao đứng yên trên mặt đường bên dưới (dò tia xuống tối đa 6 m), thay vì thả rơi
    // 0,4–1,2 m: giảm chấn kiểu Roblox êm hơn khi bị dập mạnh nên rơi từ cao xe sẽ nảy và trôi vài mét.
    let yUse = y;
    const rideH = this.wheels.reduce((a, w) => a + (this.C.wheelRadius + w.rest - w.staticComp - w.tyreDefl0 - w.mount.y), 0) / this.wheels.length;
    if (typeof this.world.updateSceneQueries === 'function') this.world.updateSceneQueries(); // mặt đất mới tạo cũng dò được
    const hit = this.world.castRay(new this.RAPIER.Ray({ x, y: y + 0.5, z }, { x: 0, y: -1, z: 0 }), 6.5, true, undefined, undefined, this.chassisCollider, this.body);
    if (hit) yUse = Math.max(y + 0.5 - hit.timeOfImpact + rideH + 0.01, y - 6);
    this.body.setTranslation({ x, y: yUse, z }, true);
    this.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.brakePress = 0;
    if (this.absCh) for (const ch of this.absCh) { ch.st = 0; ch.p = 0; ch.pLock = 0; ch.tHold = 0; }
    for (const w of this.wheels) {
      w.omega = 0;
      w.absP = 1;
      w.absOmPrev = 0;
      w.kappa = 0;
      w.anchor = null;
      w.comp = w.staticComp;
      w.lastComp = w.staticComp;
      w.compVel = 0; // [MỚI]
      w.hub = w.staticComp;
      w.hubVel = 0;
      w.cgLast = null;
      w.tanA = 0;
      w.lastFy = 0;
    }
    this.steerCompliance = 0; // [MỚI]
    this.vscRefYaw = 0;
    // [MỚI chân thật va chạm] xoá trạng thái va chạm; bỏ qua điểm chạm cũ của bước Rapier trước (ở chỗ cũ)
    if (this.crushPairs) this.crushPairs.clear();
    this.scrapeLevel = 0; this.crushDepth = 0; this.crushZone = null; this.visCrushF = 0; this.visCrushR = 0;
    this._crSkip = 2;
    this.prevLinVel = null;
    this.rackAngle = 0;
    this.speedMS = 0;
    if (this.transmission === 'Manual') this.gear = 0;
    this.syncVisuals(0);
  }

  getGearText() {
    if (this.transmission === 'Manual') {
      if (this.gear === -1) return 'R';
      if (this.gear === 0) return 'N';
      return String(this.gear);
    }
    if (this.selector === 'D') return `D${Math.max(1, this.gear)}`;
    return this.selector;
  }

  getRatio() {
    if (this.transmission === 'Manual') {
      if (this.gear === -1) return -this.C.reverseRatio;
      if (this.gear >= 1) return this.C.gears[this.gear - 1];
      return 0;
    }
    if (this.selector === 'D') return this.C.gears[Math.max(0, this.gear - 1)];
    if (this.selector === 'R') return -this.C.reverseRatio;
    return 0;
  }

  // [MỚI tay cầm vòng 2] vòng tua máy nếu cài số g (1..5) ở tốc độ hiện tại
  rpmInGear(g) {
    return (Math.abs(this.speedMS) / this.C.wheelRadius) * this.C.gears[g - 1] * this.C.finalDrive * 60 / (Math.PI * 2);
  }

  // [MỚI tay cầm vòng 2] số hợp tốc độ khi gài lại từ N lúc xe đang chạy:
  //  - số vừa rời (nếu máy quay trong khoảng 1200 v/p .. vạch đỏ) — như người lái rút N lúc trôi rồi gài lại số cũ
  //  - không thì số thấp nhất mà máy ≤ 80% vạch đỏ (~5000 v/p), còn phanh động cơ tốt mà không gào
  //  - không thì số thấp nhất mà máy chưa quá vạch đỏ
  fittingGear(prefer = 0) {
    const n = this.C.gears.length;
    if (prefer >= 1 && prefer <= n) {
      const r = this.rpmInGear(prefer);
      if (r >= 1200 && r <= this.C.redlineRPM) return prefer;
    }
    for (let g = 1; g <= n; g++) if (this.rpmInGear(g) <= this.C.redlineRPM * 0.8) return g;
    for (let g = 1; g <= n; g++) if (this.rpmInGear(g) <= this.C.redlineRPM) return g;
    return n;
  }

  shiftUp(clutchSeen = 0) {
    const effClutch = this.autoClutch ? 1.0 : Math.max(this.clutchPedal, clutchSeen);
    if (this.transmission === 'Manual') {
      if (effClutch < this.C.clutchShiftMin) {
        this.say(`⚠️ Chưa ${this.clutchHint} nên không sang số được!`);
        return false;
      }
      if (this.gear === -1) {
        this.gear = 0;
      } else if (this.gear < this.C.gears.length) {
        if (this.gear === 0 && this.speedMS < -1.5) {
          this.say('Dừng hẳn xe lùi rồi mới vào số 1');
          return false;
        }
        // [SỬA tay cầm vòng 2] Đang chạy mà ở N (vd. sau khi rút về N): nút lên số chọn luôn số thấp nhất mà máy không
        // quá vạch đỏ (giống người lái nhìn tốc độ rồi gài thẳng số hợp lý), thay vì chỉ thử số 1 rồi kẹt ở N.
        if (this.gear === 0 && this.speedMS > 1.5) {
          const g = this.fittingGear(this.lastDriveGear);
          if (g > 1) {
            this.gear = g;
            this.say(`Vào thẳng số ${g} cho hợp tốc độ (${Math.round(this.speedMS * 3.6)} km/h)`);
            return true;
          }
        }
        this.gear++;
      }
      return true;
    } else {
      const order = ['P', 'R', 'N', 'D'];
      const idx = order.indexOf(this.selector);
      if (idx < order.length - 1) {
        this.selector = order[idx + 1];
        if (this.selector === 'D') this.gear = 1;
        return true;
      }
      return false;
    }
  }

  shiftDown(clutchSeen = 0) {
    const effClutch = this.autoClutch ? 1.0 : Math.max(this.clutchPedal, clutchSeen);
    if (this.transmission === 'Manual') {
      if (effClutch < this.C.clutchShiftMin) {
        this.say(`⚠️ Chưa ${this.clutchHint} nên không về số được!`);
        return false;
      }
      if (this.gear === 0) {
        if (Math.abs(this.speedMS) > 0.5) {
          this.say(this.speedMS > 1.5
            ? this.hint('Đang chạy ở N: nhấn E (lên số) để vào số hợp tốc độ. Số lùi chỉ vào khi dừng hẳn', 'Đang chạy ở N: bấm nút lên số để vào số hợp tốc độ. Số lùi chỉ vào khi dừng hẳn')
            : 'Dừng hẳn xe rồi mới vào số lùi (R)');
          return false;
        }
        this.gear = -1;
      } else if (this.gear > -1) {
        // [MỚI vòng kiểm tra 1] Chặn về số quá thấp: nếu về số mà máy sẽ quay quá 7100 v/p (vạch đỏ + 800) thì
        // không cho vào số đó. Cần số chỉ dừng ở N (như cần số thật: rút khỏi số đang chạy nhưng không đẩy vào được số thấp).
        if (this.gear >= 2) {
          const newRpm = (Math.abs(this.speedMS) / this.C.wheelRadius) * this.C.gears[this.gear - 2] * this.C.finalDrive * 60 / (Math.PI * 2);
          if (newRpm > this.C.redlineRPM + 800) {
            // [SỬA tay cầm vòng 2] không vào được số thấp thì cần số ở lại số đang chạy (kêu rột rột), không rơi về N
            const target = this.gear - 1;
            this.say(`⚠️ Số thấp quá! Về số ${target} lúc này máy sẽ vọt lên ${Math.round(newRpm / 100) * 100} v/p — vẫn giữ số ${this.gear}`);
            return false;
          }
        }
        if (this.gear === 1) this.lastDriveGear = 1;
        this.gear--;
      }
      return true;
    } else {
      const order = ['P', 'R', 'N', 'D'];
      const idx = order.indexOf(this.selector);
      if (idx > 0) {
        if ((order[idx - 1] === 'R' || order[idx - 1] === 'P') && Math.abs(this.speedMS) > 0.5) {
          this.say('Dừng hẳn xe rồi mới chuyển về ' + order[idx - 1]);
          return false;
        }
        this.selector = order[idx - 1];
        return true;
      }
      return false;
    }
  }

  updateIgnition(dt, held) {
    if (held) {
      this.crankTimer = 0; // giữ phím đề thì bỏ lệnh đề của nút bấm
      this.ignitionHeldTime += dt;
      if (!this.engineOn && !this.ignitionUsed) {
        const effClutch = this.autoClutch ? 1.0 : this.clutchPedal;
        const ok =
          this.transmission === 'Manual'
            ? effClutch >= 0.8 // [SỬA tay cầm] Vios số sàn có công tắc ở bàn đạp côn: không đạp hết côn thì không đề được, kể cả ở N
            : (this.selector === 'P' || this.selector === 'N') && this.brakePedal >= 0.25;
        if (!ok) {
          this.cranking = false;
          if (this.ignitionHeldTime < dt * 2.5) {
            this.say(
              this.transmission === 'Manual'
                ? `⚠️ Số sàn phải ${this.clutchHint} rồi mới đề máy được!`
                : '⚠️ Về P/N và đạp phanh rồi mới đề máy!'
            );
          }
        } else {
          this.cranking = true;
          this.rpm = 340;
          this.engineOmega = (340 * Math.PI * 2) / 60;
          if (this.ignitionHeldTime >= 0.48) {
            this.cranking = false;
            this.engineOn = true;
            this.ignitionUsed = true;
            this.rpm = this.C.idleRPM + 220;
            this.engineOmega = (this.rpm * Math.PI * 2) / 60;
            this.say(this.hint('🟢 Máy đã nổ! Đạp côn (Left Shift) + E vào số 1.', '🟢 Máy đã nổ! Kéo cần phải (côn) + bấm nút lên số vào số 1.'));
          }
        }
      } else if (this.engineOn && !this.ignitionUsed && this.ignitionHeldTime >= 1.0 && Math.abs(this.speedMS) < 1.0) {
        this.engineOn = false;
        this.ignitionUsed = true;
        this.rpm = 0;
        this.engineOmega = 0;
        this.say('Đã tắt máy.');
      }
    } else {
      // [SỬA] Chỉ tắt trạng thái đề khi KHÔNG có lệnh đề từ nút "ĐỀ MÁY" đang chạy
      // (trước đây dòng này xoá cranking mỗi bước nên nút ĐỀ MÁY không bao giờ nổ máy).
      if (!(this.crankTimer > 0)) this.cranking = false;
      this.ignitionHeldTime = 0;
      this.ignitionUsed = false;
    }
  }

  toggleIgnition() {
    if (this.engineOn) {
      if (Math.abs(this.speedMS) > 1.5) {
        this.say('Không tắt máy khi xe đang chạy!');
        return;
      }
      this.engineOn = false;
      this.rpm = 0;
      this.engineOmega = 0;
      this.say('Đã tắt máy.');
      return;
    }
    const effClutch = this.autoClutch ? 1.0 : this.clutchPedal;
    if (this.transmission === 'Manual' && effClutch < 0.8) {
      this.say(`⚠️ Số sàn phải ${this.clutchHint} rồi mới đề máy được!`);
      return;
    }
    this.cranking = true;
    this.crankTimer = 0.48;
    this.rpm = 320;
    this.say('Đang đề máy...');
  }

  // [SỬA 2026-12-17] Viết lại toàn bộ vòng vật lý cho giống xe thật:
  //  - lực lốp Magic Formula (dọc + ngang gộp chung), bám giảm dần khi bánh chịu tải nặng
  //  - bánh xe tính "ẩn" (implicit) nên không rung lắc ở 120 Hz, phanh khoá bánh kiểu ma sát thật
  //  - côn: khi đủ lực thì khoá cứng máy với bánh, thiếu lực thì trượt -> nhả côn nhanh không ga sẽ chết máy
  //  - máy: ga-lăng-ti tự giữ 800 v/p, phanh động cơ khi nhả ga, tắt máy mà cài số thì xe bị giữ lại
  //  - ABS từng bánh (trục sau chung một kênh) giữ / xả / tăng áp ~10 lần mỗi giây, nghỉ dưới ~7 km/h; áp phanh trễ ~50 ms sau bàn đạp
  //  - lực mặt đường đẩy theo pháp tuyến mặt đường -> xe số N trên đường bằng đứng yên, không tự trôi
  step(dt, controls, env = null) {
    this.stepCount = (this.stepCount || 0) + 1; // [MỚI rung] tay cầm biết game đang chạy hay tạm dừng
    // [MỚI aaa3] Cập nhật độ bám & lực cản lăn theo thời tiết (mưa) và loại mặt đường (nhựa / cát biển)
    if (env) {
      if (env.surface === 'sand') {
        this.surfaceGripMult = 0.56;
        this.surfaceRollMult = 4.2;
        this.surfaceName = 'sand';
      } else {
        const wet = clamp(env.wetness || 0, 0, 1);
        const wetFactor = clamp((wet - 0.35) / 0.65, 0, 1);
        this.surfaceGripMult = 1.0 - 0.28 * wetFactor;
        this.surfaceRollMult = 1.0 + 0.18 * wetFactor;
        this.surfaceName = wetFactor > 0.3 ? 'wet' : 'asphalt';
      }
    } else if (this.surfaceGripMult === undefined) {
      this.surfaceGripMult = 1.0;
      this.surfaceRollMult = 1.0;
      this.surfaceName = 'asphalt';
    }
    // [PHASE 3] Mặt đường vật lý: null khi công tắc TẮT → mọi chỗ bên dưới đi đúng đường code cũ
    const SP = this.surface && this.surface.enabled ? this.surface : null;
    if (SP) SP.beginStep(env);
    // IMPORTANT: Clear persistent Rapier force/torque accumulators from previous step!
    this.body.resetForces(true);
    this.body.resetTorques(true);

    const C = this.C;
    // [SỬA] bướm ga điện tử: ga thật đuổi theo chân ga trong ~0,07 s (Roblox ThrottleResponse)
    if (this.throttleSmooth === undefined) this.throttleSmooth = 0;
    this.throttleSmooth += (clamp(controls.throttle, 0, 1) - this.throttleSmooth) * Math.min(1, dt * C.throttleResponse);
    this.throttle = this.throttleSmooth;
    this.brakePedal = clamp(controls.brake, 0, 1);
    const hardMax = THREE.MathUtils.degToRad(C.maxSteerDeg);
    this.steerAngle = clamp(controls.steerAngle, -hardMax, hardMax); // góc tài xế đánh (vô lăng trong xe)
    // [MỚI] Đàn hồi hệ lái + độ trễ hệ lái (như Roblox): lực ngang ở bánh trước làm bánh quay ít hơn vô lăng,
    // và bánh đi theo vô lăng trễ ~0,06 s. Góc trái dương, lực ngang sang phải dương -> cộng lực vào góc là giảm góc.
    if (this.steerCompliance === undefined) this.steerCompliance = 0;
    const fyFront = (this.wheels[0].lastFy || 0) + (this.wheels[1].lastFy || 0);
    const complTarget = THREE.MathUtils.degToRad((C.steerComplianceDegPerKN * fyFront) / 1000);
    this.steerCompliance += (complTarget - this.steerCompliance) * clamp(dt * 25, 0, 1);
    const effSteer = clamp(this.steerAngle + this.steerCompliance, -hardMax, hardMax);
    if (this.rackAngle === undefined) this.rackAngle = effSteer;
    this.rackAngle += (effSteer - this.rackAngle) * clamp(dt / C.steerLagS, 0, 1);
    this.horn = !!controls.horn;

    // Auto-clutch assist option for smooth keyboard driving if toggled
    if (this.transmission === 'Manual') {
      if (this.autoClutch) {
        if (this.gear === 0) {
          this.clutchPedal = 0;
        } else {
          const targetBite = this.throttle > 0.05
            ? clamp(1.0 - (this.rpm - 1100) / 900, 0, 0.72)
            : (Math.abs(this.speedMS) < 2.2 ? 1.0 : 0.0);
          this.clutchPedal += (targetBite - this.clutchPedal) * Math.min(1, dt * 10);
        }
      } else {
        this.clutchPedal = clamp(controls.clutch, 0, 1);
      }
    } else if (C.dct) {
      // [PHASE 3] Hộp số ly hợp kép (chỉ xe có C.dct): máy tự mở ly hợp ~60 ms khi sang số (lên số: ngắt lửa; về số: nhồi ga
      // cho vòng tua khớp số mới), tự nhả ly hợp lúc khởi hành theo vòng tua, còn lại đóng hẳn.
      this.dctShiftT = Math.max(0, this.dctShiftT - dt);
      const D = C.dct;
      let target = 0;
      if (this.dctShiftT > 0) {
        target = 1;
        if (this.dctBlipRPM > 0) this.throttle = this.rpm < this.dctBlipRPM ? 1 : 0; // nhồi ga về số
        else this.throttle = 0; // lên số: ngắt lửa
      } else if (this.getRatio() === 0) {
        target = 1;
      } else if (Math.abs(this.speedMS) < D.launchSpeed && (this.gear <= 1 || this.selector === 'R')) {
        // [PHASE 3 sửa vòng kiểm tra 2] Không đạp ga mà ĐANG đạp phanh: mở ly hợp như hộp số ly hợp kép thật, để xe
        // phanh dừng hẳn được. Trước đây ly hợp đóng lại ở 1–6 m/s nên xe bò mãi ~4 km/h, máy 760 v/p, phanh hết cỡ vẫn bò.
        // Không phanh, không ga thì giữ như cũ (đang lăn trên 1 m/s thì ly hợp đóng, xe bò theo vòng cầm chừng như số D).
        if (this.throttle > 0.05) {
          target = clamp(1.0 - (this.rpm - D.launchRPM) / D.launchSpanRPM, 0, 0.72);
        } else if (this.brakePedal > 0.05) {
          target = 1.0;
        } else {
          target = Math.abs(this.speedMS) < 1.0 ? 1.0 : 0.0;
        }
      }
      const launching = Math.abs(this.speedMS) < D.launchSpeed;
      if (this.dctShiftT > 0 || target > this.clutchPedal || !launching) this.clutchPedal = target; // sang số xong: đóng ngay (ly hợp tự trượt tới khi khớp)
      else this.clutchPedal += (target - this.clutchPedal) * Math.min(1, dt * D.engageRate);
    } else {
      this.clutchPedal = 0;
    }

    // Hold-to-crank / hold-to-stop ignition (D-pad Up / I key)
    if (controls.ignitionHeld !== undefined) {
      this.updateIgnition(dt, !!controls.ignitionHeld);
    }

    // [SỬA vòng kiểm tra 2] TRC kiểu Toyota: bánh trước quay trơn quá điểm bám → giảm mô-men máy thật nhanh,
    // bánh bám lại → trả ga từ từ. (Bản cũ chỉ nhân ga 0,4 khi trượt gấp 2,2 lần, lại tắt sẵn.)
    this.tcsActive = false;
    const d0 = this.wheels[this.drivenIdx[0]], d1 = this.wheels[this.drivenIdx[1]]; // [PHASE 3] bánh kéo
    const driveSlip = Math.max(Math.abs(d0.kappa || 0), Math.abs(d1.kappa || 0));
    const trcOn = C.peakSlipRatio * C.trcSlipOn;
    if (this.tcs && this.engineOn && driveSlip > trcOn && this.throttle > 0.05 && this.brakePedal < 0.1) {
      this.trcCut = Math.max(0.1, this.trcCut - dt * 6 * (Math.min(1, (driveSlip - trcOn) / C.peakSlipRatio) + 0.3));
      this.tcsActive = true;
    } else {
      this.trcCut = this.tcs ? Math.min(1, this.trcCut + dt * 3) : 1;
    }

    // Starter cranking (from UI button click)
    if (this.cranking && this.crankTimer > 0) {
      this.crankTimer -= dt;
      this.rpm = 340;
      this.engineOmega = (340 * Math.PI * 2) / 60;
      if (this.crankTimer <= 0) {
        this.cranking = false;
        this.engineOn = true;
        this.rpm = C.idleRPM + 220;
        this.engineOmega = (this.rpm * Math.PI * 2) / 60;
        this.say(this.hint('🟢 Máy đã nổ! Đạp côn (Left Shift) + E vào số 1.', '🟢 Máy đã nổ! Kéo cần phải (côn) + bấm nút lên số vào số 1.'));
      }
    }

    // Read chassis pose & velocities from Rapier (linvel is the velocity of the centre of mass)
    const t = this.body.translation();
    const r = this.body.rotation();
    const lv = this.body.linvel();
    const av = this.body.angvel();
    const cm = this.body.worldCom();

    const q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    const pos = new THREE.Vector3(t.x, t.y, t.z);
    const com = new THREE.Vector3(cm.x, cm.y, cm.z);
    const linVel = new THREE.Vector3(lv.x, lv.y, lv.z);
    const angVel = new THREE.Vector3(av.x, av.y, av.z);

    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const down = up.clone().negate();
    const rightV = new THREE.Vector3(1, 0, 0).applyQuaternion(q);

    this.speedMS = linVel.dot(forward);

    // Automatic transmission: shift points follow the throttle like a real AT
    this.shiftCooldown = Math.max(0, (this.shiftCooldown || 0) - dt);
    if (this.transmission === 'Auto' && this.selector === 'D' && this.engineOn && this.shiftCooldown <= 0) {
      const g = Math.max(1, this.gear);
      const wheelRpmPerRatio = (Math.abs(this.speedMS) / C.wheelRadius) * C.finalDrive * 60 / (Math.PI * 2);
      const rk = C.redlineRPM / 6300; // [PHASE 3] điểm sang số theo vạch đỏ của từng xe (Vios: rk = 1, y như cũ)
      const upAt = (1900 + this.throttle * 3900) * rk;
      const downAt = (1150 + this.throttle * 1900) * rk;
      if (g < C.gears.length && wheelRpmPerRatio * C.gears[g - 1] > upAt) {
        this.gear = g + 1; this.shiftCooldown = 0.7;
        if (C.dct) { this.dctShiftT = C.dct.shiftTime; this.dctBlipRPM = 0; this.shiftCooldown = C.dct.cooldown; }
      } else if (g > 1 && wheelRpmPerRatio * C.gears[g - 1] < downAt && wheelRpmPerRatio * C.gears[g - 2] < 5600 * rk) {
        this.gear = g - 1; this.shiftCooldown = 0.7;
        if (C.dct) { this.dctShiftT = C.dct.shiftTime; this.dctBlipRPM = wheelRpmPerRatio * C.gears[g - 2]; this.shiftCooldown = C.dct.cooldown; }
      }
    }

    // 1. Raycast Suspension for 4 Wheels
    // [SỬA vòng kiểm tra 3] Dò mặt đường ở 5 điểm dọc vòng bánh (bánh tròn lăn lên gờ), rồi tính bánh xe như một khối
    // ~35 kg nối với thân qua lò xo + giảm chấn và với mặt đường qua độ đàn hồi của lốp. Trước đây bánh "dính" vào mặt đường
    // và độ nén nhảy tức thì khi gặp gờ, nên gờ 8 cm ở 20 km/h giật thân xe tới ~1,4 g (xe thật 0,3–0,5 g).
    const maxRay = C.restLengthFront + C.wheelRadius + 0.12;
    const Rw0 = C.wheelRadius;
    const gW = this.world.gravity;
    const gUp = gW.x * up.x + gW.y * up.y + gW.z * up.z; // trọng lực theo trục đứng của thân (≈ -9,81)
    let aBodyUp = 0;
    if (this.prevLinVel) {
      aBodyUp = ((linVel.x - this.prevLinVel.x) * up.x + (linVel.y - this.prevLinVel.y) * up.y + (linVel.z - this.prevLinVel.z) * up.z) / dt;
      aBodyUp = clamp(aBodyUp, -60, 60);
      // [PHASE 3] chỉ để hiển thị (Mini Telemetry): gia tốc dọc/ngang của thân xe, lọc nhẹ
      const aLon = ((linVel.x - this.prevLinVel.x) * forward.x + (linVel.y - this.prevLinVel.y) * forward.y + (linVel.z - this.prevLinVel.z) * forward.z) / dt;
      const aLat = ((linVel.x - this.prevLinVel.x) * rightV.x + (linVel.y - this.prevLinVel.y) * rightV.y + (linVel.z - this.prevLinVel.z) * rightV.z) / dt;
      const tg = this.telemetryG || (this.telemetryG = { lat: 0, lon: 0 });
      const kf = Math.min(1, dt * 12);
      tg.lon += (clamp(aLon / 9.81, -3, 3) - tg.lon) * kf;
      tg.lat += (clamp(aLat / 9.81, -3, 3) - tg.lat) * kf;
    } else {
      this.prevLinVel = new THREE.Vector3();
    }
    this.prevLinVel.copy(linVel);
    // [TỐI ƯU] Tái sử dụng Vector3 & Ray để không sinh ~25k object rác mỗi giây trong vòng 120 Hz
    const _sc = this._stepScratch || (this._stepScratch = {
      wm: new THREE.Vector3(), org: new THREE.Vector3(), n: new THREE.Vector3(),
      rVec: new THREE.Vector3(), ptVel: new THREE.Vector3(), cr: new THREE.Vector3(),
      wf: new THREE.Vector3(), fLat: new THREE.Vector3(), fLon: new THREE.Vector3(),
      pLat: new THREE.Vector3(), pLon: new THREE.Vector3(),
      ray: new this.RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }),
    });
    _sc.ray.dir.x = down.x; _sc.ray.dir.y = down.y; _sc.ray.dir.z = down.z;
    for (const w of this.wheels) {
      w.steer = w.front ? ackermann(this.rackAngle, w.isLeft, C.wheelbase, C.trackFront) : 0;
      const worldMount = _sc.wm.copy(w.mount).applyQuaternion(q).add(pos);
      // độ cao mặt đường ở từng điểm (quy ra độ nén), và bao của bánh tròn cứng
      let gSum = 0, wSum = 0, rigid = -1, best = null, bestX = 0, center = null;
      let bestToi = 0, bestNx = 0, bestNy = 1, bestNz = 0;
      let centerToi = 0, centerNx = 0, centerNy = 1, centerNz = 0;
      for (const x of C.contactOffsets) {
        const org = _sc.org.copy(worldMount).addScaledVector(forward, x);
        _sc.ray.origin.x = org.x; _sc.ray.origin.y = org.y; _sc.ray.origin.z = org.z;
        const hit = this.world.castRayAndGetNormal(_sc.ray, maxRay + 0.1, true, undefined, undefined, this.chassisCollider, this.body);
        let gx = hit ? w.rest + Rw0 - hit.timeOfImpact : -0.5; // mặt đường cao bao nhiêu so với lúc bánh vừa chạm
        // [PHASE 3] nắp cống / khe cầu / gờ sơn nổi / sỏi có đăng ký (vật nhìn thấy được): cộng độ cao vào mặt đường dò được
        if (SP && hit) {
          const hb = SPheightAt(org.x + down.x * hit.timeOfImpact, org.z + down.z * hit.timeOfImpact);
          if (hb !== 0) gx += hb;
        }
        const wx = Math.pow(Math.cos((Math.PI * 0.5 * x) / C.tyreEnvelopeLen), 2);
        gSum += wx * gx; wSum += wx;
        const c = gx - (Rw0 - Math.sqrt(Rw0 * Rw0 - x * x)); // độ nén nếu bánh cứng chạm điểm này
        if (hit && c > rigid) { rigid = c; best = hit; bestX = x; bestToi = hit.timeOfImpact; bestNx = hit.normal.x; bestNy = hit.normal.y; bestNz = hit.normal.z; }
        if (x === 0 && hit) { center = hit; centerToi = hit.timeOfImpact; centerNx = hit.normal.x; centerNy = hit.normal.y; centerNz = hit.normal.z; }
      }
      // lốp ôm mấp mô: lấy độ cao trung bình có trọng số quanh vết tiếp xúc, nhưng không để vành 'xuyên' gờ cao
      let cg = Math.max(gSum / wSum, rigid - C.tyreMaxDefl);
      if (cg > rigid) cg = rigid; // không cao hơn bánh cứng (mép ổ gà, chạy ra khỏi mép đường)
      if (center && rigid - (w.rest + Rw0 - centerToi) < 0.005) { best = center; bestX = 0; bestToi = centerToi; bestNx = centerNx; bestNy = centerNy; bestNz = centerNz; }
      w.lastComp = w.comp;
      const touching = best !== null && cg > 0;
      if (touching) {
        if (!w.hitPoint) w.hitPoint = new THREE.Vector3();
        w.hitPoint.copy(worldMount).addScaledVector(forward, bestX).addScaledVector(down, bestToi);
        const n = _sc.n.set(bestNx, bestNy, bestNz);
        if (n.dot(up) < 0) n.negate();
        if (!w.normal) w.normal = new THREE.Vector3();
        if (n.lengthSq() > 0.5) w.normal.copy(n).normalize(); else w.normal.copy(up);
      } else {
        w.hitPoint = null;
      }
      // [PHASE 3] loại mặt đường dưới bánh này (vũng nước, cát, sỏi) → độ bám & cản lăn riêng từng bánh
      if (SP) SP.classifyWheel(w, touching ? best : null, this.surfaceGripMult || 1.0, this.surfaceRollMult || 1.0, this.speedMS);
      // tốc độ mặt đường dâng lên dưới bánh (để tính giảm chấn của lốp), làm mượt nhẹ
      const cgUse = touching ? cg : -1;
      const cgRate = touching && w.cgLast !== null && w.cgLast > -0.5 ? clamp((cgUse - w.cgLast) / dt, -8, 8) : 0;
      w.cgPrev = w.cgLast;
      w.cgLast = cgUse;
      w.cgNow = cgUse;
      w.cgRate = cgRate;
      w.cgPeak = Math.max(w.cgPeak || 0, Math.abs(cgRate)); // [MỚI rung] mặt đường giật mạnh nhất từ lần tay cầm đọc trước
      w.cgAud = Math.max(w.cgAud || 0, Math.abs(cgRate)); // [MỚI âm thanh] như trên, riêng cho âm thanh (tiếng lốp dập gờ/ổ gà)
      // camber: thân xe nghiêng khi cua làm bánh ngoài nghiêng dương -> mất bám (như Roblox)
      const camberDeg = (w.front ? C.staticCamberFront : C.staticCamberRear)
        + (w.front ? C.camberGainFront : C.camberGainRear) * (w.hub - w.staticComp);
      let effCamber = camberDeg;
      if (touching) {
        const rollRad = Math.asin(clamp(rightV.dot(w.normal), -0.7, 0.7));
        effCamber = camberDeg - (w.isLeft ? -1 : 1) * THREE.MathUtils.radToDeg(rollRad);
      }
      w.camberGrip = clamp(1 - Math.abs(effCamber + 1.5) * C.camberGripLoss, 0.78, 1.02);
    }

    // Anti-roll bar forces (FL-FR and RL-RR) - theo vị trí bánh đầu bước tính
    const arFront = (this.wheels[0].hub - this.wheels[1].hub) * C.antiRollFront;
    const arRear = (this.wheels[2].hub - this.wheels[3].hub) * C.antiRollRear;
    const arForces = [arFront, -arFront, arRear, -arRear];

    // Lực lò xo + giảm chấn + cao su chặn theo độ nén và tốc độ nén của bánh
    const suspForce = (w, comp, vel, ar) => {
      // [SỬA] giảm chấn digressive khi nén + cao su chặn hành trình lũy tiến (như Roblox).
      // GIỮ SỐ THẬT 2 chỗ: chiều trả (rebound) giữ tuyến tính, và cao su chặn trả lại chỉ 30% lực khi bung ra.
      const fDamp = vel > 0
        ? digressive(vel, w.damperBump, C.damperKneeVel, C.highSpeedDamperRatio)
        : digressive(clamp(vel, -3.5, 3.5), w.damperRebound, C.reboundKneeVel, C.reboundHighRatio);
      let f = comp * w.springK + fDamp + ar;
      const ex = comp - (w.staticComp + (w.front ? C.bumpStopJounce : C.bumpStopJounceRear));
      if (ex > 0) {
        if (vel > 0.3) w.bumpHit = true; // [MỚI rung] chạm cao su chặn (cú dằn mạnh)
        const bs = C.bumpStopLinear * ex + C.bumpStopK * ex * ex;
        f += (vel < 0 ? bs * C.bumpStopReturn : bs) + digressive(Math.max(0, vel), C.bumpStopDamper, 0.35, 0.35);
      }
      // GIỮ SỐ THẬT: lúc bánh bung ra, lực đẩy tối đa chỉ 2,5 lần tải tĩnh
      return clamp(f, 0, w.staticLoad * (vel < 0 ? 2.5 : 4.2));
    };

    const SUB = 4;
    const h = dt / SUB;
    const mU = C.unsprungMass;
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      let fsSum = 0, ftSum = 0;
      const hubVel0 = w.hubVel;
      for (let k = 0; k < SUB; k++) {
        let ft = 0;
        if (w.cgNow > -0.5) {
          // mặt đường dâng dần trong bước tính (nội suy) thay vì nhảy một lần
          const cgK = w.cgPrev !== null && w.cgPrev > -0.5 ? w.cgPrev + (w.cgNow - w.cgPrev) * ((k + 1) / SUB) : w.cgNow;
          const defl = cgK - w.hub;
          if (defl > 0) ft = Math.max(0, C.tyreVertK * defl + C.tyreVertC * (w.cgRate - w.hubVel));
        }
        const fs = suspForce(w, w.hub, w.hubVel, arForces[i]);
        // bánh: lốp đẩy lên, lò xo đẩy xuống, trọng lực, và thân xe đang tăng/giảm tốc theo phương đứng
        const acc = (ft - fs) / mU + gUp - aBodyUp;
        w.hubVel += acc * h;
        w.hub += w.hubVel * h;
        if (w.hub < 0) { w.hub = 0; if (w.hubVel < 0) w.hubVel = 0; }
        if (w.hub > w.rest) { w.hub = w.rest; if (w.hubVel > 0) w.hubVel = 0; }
        fsSum += fs; ftSum += ft;
      }
      w.comp = w.hub;
      w.compVel = w.hubVel;
      w.rawCompVel = w.hubVel;
      w.fz = ftSum / SUB; // tải lốp lên mặt đường (dùng cho độ bám)
      w.grounded = w.hitPoint !== null && w.fz > 0;
      // lực lên thân xe = lực lốp trừ phần làm bánh tăng tốc lên/xuống (khối thân Rapier đã gồm cả khối bánh)
      w.fBody = ftSum / SUB - (mU * (w.hubVel - hubVel0)) / dt;
      if (!w.grounded) w.fz = 0;
    }

    // 2. Tyre state before the drivetrain solve (slip, force and its slope for the implicit wheel update)
    const Rw = C.wheelRadius;
    const nominalWheelLoad = (C.mass * 9.81) / 4;
    for (const w of this.wheels) {
      w.fx0 = 0; w.kSlope = 0; w.vx = 0; w.vy = 0; w.mu = 0;
      if (!w.grounded || w.fz <= 0) { w.tanA *= 1 - Math.min(1, dt * 12); continue; }
      const n = w.normal;
      const rVec = _sc.rVec.copy(w.hitPoint).sub(com);
      const ptVel = _sc.ptVel.copy(linVel).add(_sc.cr.crossVectors(angVel, rVec));
      const wf = _sc.wf.copy(forward).applyAxisAngle(up, w.steer);
      if (!w.wF) w.wF = new THREE.Vector3();
      if (!w.wR) w.wR = new THREE.Vector3();
      const wF = w.wF.copy(wf).addScaledVector(n, -wf.dot(n)).normalize(); // wheel heading in the road plane
      const wR = w.wR.crossVectors(wF, n).normalize();
      w.vx = ptVel.dot(wF);
      w.vy = ptVel.dot(wR);
      // [SỬA] bám theo tải giống Roblox: (tải / tải tĩnh)^-0,11, nhân thêm mất bám do camber
      const loadRatio = clamp(w.fz / Math.max(w.staticLoad, 500), 0.25, 3.0);
      w.mu = C.grip * (SP ? w.sGrip : (this.surfaceGripMult || 1.0)) * (w.front ? C.gripFront : C.gripRear) * Math.pow(loadRatio, -C.loadSensitivity) * w.camberGrip;
      w.vRef = Math.max(Math.abs(w.vx), C.lowSpeedRef);
      // [MỚI] góc trượt đỉnh lớn dần theo tải (CorneringLoadExp của Roblox)
      w.ap = Math.tan(THREE.MathUtils.degToRad(w.front ? C.peakSlipAngleDegFront : C.peakSlipAngleDegRear))
        * Math.pow(clamp(w.fz / nominalWheelLoad, 0.3, 2.5), C.corneringLoadExp);
      // [MỚI] độ trễ thành lốp (relaxation length): góc trượt "thật" đuổi theo góc trượt hình học sau ~0,6 m lăn
      const targetTan = w.vy / Math.max(Math.abs(w.vx), 1.0);
      const tau = C.tyreRelaxLength / Math.max(Math.abs(w.vx), 2.5);
      w.tanA += (targetTan - w.tanA) * clamp(dt / Math.max(tau, dt), 0, 1);
      const kappa = (w.omega * Rw - w.vx) / w.vRef;
      const f0 = this.tyreForce(w, kappa, w.tanA);
      const f1 = this.tyreForce(w, kappa + 0.004, w.tanA);
      w.fx0 = f0.fx;
      // [SỬA vòng kiểm tra 1] Lấy độ dốc lớn hơn giữa độ dốc tại chỗ và "độ dốc về điểm không trượt" (lực / độ trượt).
      // Nếu chỉ dùng độ dốc tại chỗ, quanh đỉnh bám nó gần 0 nên bánh tự do (bánh sau) bị lắc qua lại mỗi bước tính,
      // và lực lốp lắc không đều làm xe đứng yên ở số N tự bò lùi. Cách này giữ bánh quay khớp mặt đường.
      const secant = Math.abs(kappa) > 1e-4 ? Math.abs(f0.fx / kappa) : 0;
      w.kSlope = Math.max(0, (f1.fx - f0.fx) / 0.004, secant) * Rw / w.vRef; // dFx/dω  (N per rad/s)
    }

    // [MỚI vòng kiểm tra 2] HAC: đứng yên trên dốc, đạp phanh rồi nhả → xe tự giữ phanh tối đa 2 giây
    // (đủ thời gian chuyển chân sang ga và nhả côn), nhả ra khi lực kéo của máy đủ thắng dốc.
    {
      const g = this.world.gravity;
      const gLen = Math.hypot(g.x, g.y, g.z) || 9.81;
      const sinUp = -(g.x * forward.x + g.y * forward.y + g.z * forward.z) / gLen; // >0: mũi xe hướng lên dốc
      const reverse = this.transmission === 'Manual' ? this.gear === -1 : this.selector === 'R';
      const dir = reverse ? -1 : 1;
      const upAlong = sinUp * dir;
      const stopped = Math.abs(this.speedMS) < 0.3;
      if (!this.hacActive) {
        if (stopped && this.brakePedal > 0.3 && upAlong > C.hacGrade && this.throttle < 0.05 && !this.parkingBrake) this.hacArmed = true;
        else if (!stopped || upAlong <= C.hacGrade) this.hacArmed = false;
        if (this.hacArmed && this.brakePedal < 0.05) {
          this.hacActive = true;
          this.hacArmed = false;
          this.hacTimer = C.hacHoldTime;
        }
      } else {
        this.hacTimer -= dt;
        const slopeForce = C.mass * 9.81 * Math.max(upAlong, 0);
        if (this.hacTimer <= 0 || this.brakePedal > 0.3 || this.parkingBrake || this.speedMS * dir > 0.3 || upAlong <= C.hacGrade * 0.5 ||
            this.lastDriveForce * dir > 0.9 * slopeForce) {
          this.hacActive = false;
        }
      }
      const slopeF = C.mass * 9.81 * Math.max(upAlong, 0);
      // giữ đủ chống trôi dốc, rồi nhả dần theo lực kéo máy để không ghì máy tới chết
      this.hacHoldF = this.hacActive
        ? Math.min(2500, (slopeF * 1.6) / 4) * Math.min(1, this.hacTimer / 0.25) * clamp(1.15 - (this.lastDriveForce * dir) / Math.max(slopeF, 1), 0, 1)
        : 0;
    }

    // [MỚI vòng kiểm tra 3] VSC (cân bằng điện tử) kiểu đơn giản: so tốc độ xoay thân xe với tốc độ xoay "lẽ ra phải có"
    // theo góc lái; xoay nhiều quá (văng đuôi) thì bóp phanh bánh trước phía ngoài, xoay ít quá (trượt đầu) thì bóp
    // bánh sau phía trong và bớt ga. Bật/tắt cùng TRC (phím T).
    this.vscActive = false;
    this.vscCut = Math.min(1, this.vscCut + dt * 2.5);
    for (let i = 0; i < 4; i++) this.vscBrake[i] = 0;
    if (this.tcs && this.speedMS > C.vscMinSpeed) {
      const v = this.speedMS;
      const yaw = angVel.dot(up);
      const rMax = (0.85 * C.grip * (this.surfaceGripMult || 1.0) * 9.81) / v;
      const rRefRaw = clamp((v * this.rackAngle) / (C.wheelbase + C.vscUndersteerK * v * v), -rMax, rMax);
      if (this.vscRefYaw === undefined) this.vscRefYaw = 0;
      this.vscRefYaw += (rRefRaw - this.vscRefYaw) * (1 - Math.exp(-dt / C.vscRefTau));
      const rRef = this.vscRefYaw;
      const e = yaw - rRef;
      const db = C.vscDeadband + 0.15 * Math.abs(rRef);
      if (Math.abs(e) > db) {
        const ex = Math.abs(e) - db;
        const turnSign = Math.abs(rRef) > 0.02 ? Math.sign(rRef) : Math.sign(yaw);
        const over = e * turnSign > 0; // xoay quá tay theo chiều cua = văng đuôi
        const right = e > 0; // cần mô-men xoay sang phải -> phanh bánh bên phải
        const idx = (over ? 0 : 2) + (right ? 1 : 0);
        this.vscBrake[idx] = Math.min(C.vscMaxBrake, ex * (over ? C.vscGainOver : C.vscGainUnder));
        if (!over) this.vscCut = Math.max(0.3, this.vscCut - dt * 4 * Math.min(1, ex / 0.1));
        this.vscActive = true;
      }
    } else {
      this.vscRefYaw = 0;
    }

    // 3. Brake torques (per-wheel ABS modulator)
    // [MỚI chân thật] áp tổng phanh đuổi theo bàn đạp với độ trễ thủy lực (bậc 1), đạp và nhả khác nhau chút
    {
      const tau = this.brakePedal > this.brakePress ? C.brakeLagApply : C.brakeLagRelease;
      this.brakePress += (this.brakePedal - this.brakePress) * (1 - Math.exp(-dt / tau));
      if (this.brakePress < 1e-4 && this.brakePedal === 0) this.brakePress = 0;
    }
    const pm = this.brakePress;
    // [SỬA chân thật] ABS theo pha như bộ điều khiển thật. Mỗi kênh (bánh trước trái, phải, trục sau) có áp riêng p ≤ áp tổng:
    //  0 BÌNH THƯỜNG: van nạp mở, p = áp tổng
    //  1 XẢ ÁP: bánh sắp bó (trượt quá ngưỡng và đang ghìm chậm mạnh, hoặc trượt quá nhiều) -> van xả mở, áp tụt nhanh
    //  2 GIỮ ÁP: bánh hết ghìm chậm -> đóng cả hai van, chờ bánh quay lên lại
    //  3 TĂNG ÁP: bánh đã bám lại -> nạp nhanh về gần mức sắp bó rồi tăng từng nấc, tới khi bánh lại sắp bó -> quay về 1
    // Trục sau 'chọn bánh yếu' (lấy bánh trượt nhiều hơn) để đuôi xe ổn định khi phanh trong cua, như ABS 4 kênh thường gặp.
    this.absActive = false;
    const pk = C.peakSlipRatio;
    const chSlip = [-1e9, -1e9, -1e9], chAcc = [1e9, 1e9, 1e9], chOk = [false, false, false];
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const c = i < 2 ? i : 2;
      if (w.absOmPrev === undefined) w.absOmPrev = w.omega;
      const aw = ((w.omega - w.absOmPrev) / dt) * Rw * Math.sign(w.vx || 1); // gia tốc vành lốp theo chiều chạy (âm = đang chậm lại)
      w.absOmPrev = w.omega;
      if (!w.grounded || Math.abs(w.vx) <= C.absMinSpeed) continue;
      chOk[c] = true;
      chSlip[c] = Math.max(chSlip[c], -((w.omega * Rw - w.vx) / w.vRef) * Math.sign(w.vx));
      chAcc[c] = Math.min(chAcc[c], aw);
    }
    for (let c = 0; c < 3; c++) {
      const ch = this.absCh[c];
      if (!this.abs || pm < 0.02 || !chOk[c]) { ch.st = 0; ch.p = pm; continue; }
      const sl = chSlip[c], aw = chAcc[c];
      const nearLock = (sl > pk * C.absSlipDump && aw < -C.absDecelThr) || sl > pk * C.absSlipHard;
      if (ch.st === 0 || ch.st === 3) {
        if (nearLock) { ch.st = 1; ch.pLock = Math.max(ch.p, 0.05); this.absDumpSeq++; }
      } else if (ch.st === 1) {
        if (aw > 0 || sl < pk * C.absSlipLow) { ch.st = 2; ch.tHold = 0; }
      } else if (ch.st === 2) {
        ch.tHold += dt;
        if (sl < pk * C.absSlipLow || (aw < C.absAccelThr && sl < pk * C.absSlipDump)) {
          ch.st = 3; ch.p = Math.max(ch.p, ch.pLock * C.absReapplyJump);
        } else if (ch.tHold > C.absHoldMax) {
          if (sl > pk * C.absSlipHard) { ch.st = 1; this.absDumpSeq++; } else { ch.st = 3; ch.p = Math.max(ch.p, ch.pLock * C.absReapplyJump); }
        }
      }
      if (ch.st === 0) ch.p = pm;
      else if (ch.st === 1) { ch.p -= C.absDumpRate * ch.pLock * dt; if (c < 2) this.absDump = true; } // bàn đạp giật chủ yếu theo hai kênh trước
      else if (ch.st === 3) {
        ch.p += C.absReapplyRate * ch.pLock * dt;
        if (ch.p >= pm) ch.st = 0; // áp đã bằng áp tổng: thôi can thiệp
      }
      ch.p = clamp(ch.p, 0, pm);
      if (ch.st !== 0) this.absActive = true;
    }
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const ch = this.absCh[i < 2 ? i : 2];
      w.absP = pm > 0.02 ? ch.p / pm : 1; // phần áp ABS cho qua (1 = không can thiệp)
      let brakeF = ch.p * C.brakeForce * (w.front ? C.brakeBias : 1 - C.brakeBias) * 0.5;
      if (SP && brakeF > 0) brakeF *= SP.brakeFade(w); // [PHASE 3] phanh nóng quá thì yếu đi (đổ đèo)
      // [MỚI] EBD: bánh sau càng nhẹ tải (phanh chúi đầu, bánh trong khi cua) càng bớt phanh - như Roblox
      if (C.ebd && !w.front && brakeF > 0) brakeF *= clamp((w.grounded ? w.fz : w.staticLoad) / w.staticLoad, 0.25, 1);
      if (this.hacHoldF > 0) brakeF = Math.max(brakeF, this.hacHoldF); // [MỚI vòng kiểm tra 2] HAC giữ xe
      // [MỚI vòng kiểm tra 2] TRC bóp phanh bánh trước đang quay trơn (vi sai thường: một bánh quay tít thì bánh kia mất lực)
      if (w.driven && this.tcs && this.throttle > 0.05 && this.brakePedal < 0.1) {
        const sl = Math.abs(w.kappa || 0);
        brakeF += C.trcBrakeForce * clamp((sl - C.peakSlipRatio * C.trcSlipOn) / C.peakSlipRatio, 0, 1);
      }
      if (this.vscBrake[i] > 0 && w.grounded) {
        // VSC không được làm bó cứng bánh: bánh trượt phanh quá điểm bám thì bớt lực
        const vr = Math.max(Math.abs(w.vx), 1);
        const bs = -((w.omega * Rw - w.vx) / vr) * Math.sign(w.vx);
        brakeF += this.vscBrake[i] * clamp(1.5 - bs / C.peakSlipRatio, 0, 1);
      }
      if (!w.front && this.parkingBrake) brakeF += C.handbrakeForce * 0.5;
      if (this.transmission === 'Auto' && this.selector === 'P' && w.driven) brakeF += 6000;
      w.brakeT = brakeF * Rw;
      w.iEff = C.wheelInertia + dt * w.kSlope * Rw;
    }

    // 4. Engine torque (net at the crank) and its stiffness for the implicit update
    const ratio = this.getRatio();
    const G = ratio * C.finalDrive;
    const eta = C.drivetrainEff;
    let rpmNow = (this.engineOmega * 60) / (Math.PI * 2);
    const fricT = C.frictionBase + Math.abs(rpmNow) * C.frictionPerRPM;
    let engT = 0;
    let engK = 0; // -dT/dω (≥0)
    const crankingNow = this.cranking && this.crankTimer > 0;
    if (this.engineOn) {
      // [SỬA] dưới 1000 v/p mô-men tụt dần (máy ì khi chạy số cao tua thấp) - như Roblox
      // [SỬA vòng kiểm tra 2] máy thật dưới 1000 v/p vẫn còn khá nhiều mô-men (trước tụt xuống 18% làm nhả côn không ga là chết máy)
      const lowEnd = clamp(0.45 + (0.55 * rpmNow) / 1000, 0.45, 1);
      const maxT = sampleCurve(C.torqueCurve, Math.max(rpmNow, 1000)) * lowEnd;
      let comb = Math.pow(this.throttle, C.throttleExp) * (maxT + fricT) * this.trcCut * this.vscCut; // TRC/VSC cắt bớt phần ga
      if (rpmNow < C.idleRPM + 150) {
        // [SỬA chân thật] sức của bộ giữ ga giảm dần dưới idleFullRPM, về 0 ở stallRPM (máy ì quá thì không cứu được)
        // Đang nhả côn (bàn đạp chưa buông hết, có số): ECU 'chống chết máy' khi xe lăn bánh cho thêm ga cầm chừng,
        // nhưng không bao giờ quá mô-men máy có được khi đạp hết ga ở vòng tua đó
        const launch = this.transmission === 'Manual' && Math.abs(G) > 0.01 && this.clutchPedal > C.idleLaunchPedal;
        const idleMax = launch ? Math.min(C.idleLaunchTorqueMax, maxT + fricT) : C.idleTorqueMax;
        const idleFull = launch ? C.idleLaunchFullRPM : C.idleFullRPM;
        const idleCap = idleMax * clamp((rpmNow - C.stallRPM) / (idleFull - C.stallRPM), 0, 1);
        const idleRaw = fricT + (C.idleRPM - rpmNow) * C.idleGain;
        const idleReq = clamp(idleRaw, 0, idleCap);
        if (idleReq > comb) {
          // [SỬA vòng kiểm tra 3] van gió cầm chừng cộng thêm vào phần ga người lái đang đạp (không chỉ lấy cái lớn hơn),
          // nên đề-pa dốc có ga nhẹ với xe nặng 1150 kg không bị tụt máy chết như trước
          comb = idleReq + 0.5 * comb;
          if (idleRaw < idleCap) engK += (C.idleGain * 60) / (Math.PI * 2);
        }
      }
      // [SỬA chân thật] cắt xăng bật/tắt có độ trễ thay cho đường giảm mượt (trước kim đứng im phẳng ở 6362)
      if (this.fuelCut) {
        this.fuelCutT += dt;
        if (rpmNow < C.revResumeRPM || this.fuelCutT >= C.revCutMaxTime) this.fuelCut = false;
      } else if (rpmNow > C.revCutRPM) {
        this.fuelCut = true;
        this.fuelCutT = 0;
      }
      if (this.fuelCut) comb = 0;
      // [PHASE 3 sửa sau kiểm tra] Giới hạn tốc độ lùi (chỉ xe có C.reverseMaxKmh, vd siêu xe; Vios không có): như ECU, bớt dần
      // phần đốt cháy trong 15% cuối trước mức giới hạn, tới giới hạn thì như nhả ga.
      if (C.reverseMaxKmh && G < 0) {
        comb *= clamp((C.reverseMaxKmh - Math.abs(this.speedMS) * 3.6) / (0.15 * C.reverseMaxKmh), 0, 1);
      }
      this.engLoad = clamp(comb / (maxT + fricT), 0, 1); // [MỚI âm thanh] tải đốt cháy cho tiếng máy
      engT = comb - fricT;
      // [MỚI vòng kiểm tra 4] nhả hết ga ở vòng tua cao: bướm ga đóng, máy phải 'hút' qua khe hẹp (tổn thất bơm) nên vòng tua tụt
      // nhanh hơn như xe thật. Dưới pumpStartRPM (1000 v/p) không đổi gì (cầm chừng, bò xe, chết máy giữ nguyên).
      const closed = (1 - this.throttle) * (1 - this.throttle);
      if (rpmNow > C.pumpStartRPM && closed > 0) {
        engT -= C.closedThrottlePump * ((rpmNow - C.pumpStartRPM) / 1000) * closed;
        engK += (C.closedThrottlePump / 1000) * (60 / (Math.PI * 2)) * closed;
      }
    } else if (!crankingNow) {
      // Stopped engine: compression + friction holds the crank (Coulomb, smoothed below 0.02 rad/s)
      // [SỬA vòng kiểm tra 6] vùng làm mượt 0,2 → 0,02 rad/s: tắt máy cài số 1/R trên dốc 20% không phanh, xe thật gần như
      // đứng im (nén xi-lanh giữ trục), trước đó xe bò ~0,3 m trong 10 s vì vùng làm mượt quá rộng
      const hold = C.engineOffDrag + fricT;
      if (Math.abs(this.engineOmega) < 0.02) {
        engT = -hold * this.engineOmega / 0.02;
        engK = hold / 0.02;
      } else {
        engT = -hold * Math.sign(this.engineOmega);
      }
    }
    if (!this.engineOn) { this.fuelCut = false; this.engLoad = 0; }
    let iE = C.engineInertia + dt * engK;

    // 5. Drivetrain: clutch (manual) or torque converter (auto) → torque at each front wheel
    const fl = d0; // [PHASE 3] hai bánh kéo (Vios: trước trái/phải như cũ; siêu xe: sau trái/phải)
    const fr = d1;
    let wheelDriveEach = 0;
    let clutchT = 0;
    let coupledManual = false;
    this.clutchSlip = 0;

    const movingBrake = (w) => (Math.abs(w.omega) > 0.3 ? w.brakeT * Math.sign(w.omega) : 0);
    const freeTerm = (w) => w.omega + (dt * (-w.fx0 * Rw - movingBrake(w))) / w.iEff;

    if (crankingNow) {
      this.engineOmega = (340 * Math.PI * 2) / 60;
    } else if ((this.transmission === 'Manual' || C.dct) && Math.abs(G) > 0.01) {
      const e = clamp((C.clutchBiteEnd - this.clutchPedal) / (C.clutchBiteEnd - C.clutchBiteStart), 0, 1);
      this.clutchEngage = e;
      const cap = C.clutchMaxTorque * Math.pow(e, C.clutchExp);
      if (cap > 0.5) {
        coupledManual = true;
        const A = freeTerm(fl) + freeTerm(fr);
        const B = (dt * G * eta * 0.5) * (1 / fl.iEff + 1 / fr.iEff);
        const tLock = (this.engineOmega + (dt * engT) / iE - G * 0.5 * A) / (dt / iE + G * 0.5 * B);
        const diff = this.engineOmega - G * (fl.omega + fr.omega) * 0.5;
        if (Math.abs(tLock) <= cap) {
          clutchT = tLock;
        } else {
          clutchT = cap * (Math.abs(diff) > 0.5 ? Math.sign(diff) : Math.sign(tLock));
          this.clutchSlip = clamp(Math.abs(diff) / 100, 0, 1) * clamp(cap / 60, 0, 1);
        }
        wheelDriveEach = clutchT * G * eta * 0.5;
      }
    } else if (!C.dct && this.transmission === 'Auto' && Math.abs(G) > 0.01 && this.engineOn) {
      // Fluid coupling with torque multiplication (stall ratio 2.0)
      const pump = Math.max(this.engineOmega, 1);
      const turbine = G * (fl.omega + fr.omega) * 0.5;
      const sr = turbine / pump;
      const cap = Math.pow(Math.max(rpmNow, 0) / C.torqueConverterK, 2);
      const tp = (cap * Math.tanh(2.5 * (1 - sr))) / Math.tanh(2.5);
      const tr = sr < 0.85 ? 2.0 - (sr / 0.85) : 1.0;
      clutchT = tp;
      wheelDriveEach = tp * (tp > 0 ? tr : 1) * G * eta * 0.5;
      // [MỚI] Biến mô thủy lực rất "cứng" khi bánh trượt quay tít: đưa độ cứng của nó vào quán tính hiệu dụng
      // của bánh trước và máy (giải ẩn) để không bị dao động tăng dần tới NaN ở 120 bước/giây.
      const t25 = Math.tanh(2.5);
      const sech2 = 1 - Math.pow(Math.tanh(2.5 * (1 - sr)), 2);
      const kw = ((tp > 0 ? tr : 1) * G * G * eta * cap * 2.5 * sech2) / (4 * t25 * pump);
      fl.iEff += dt * kw;
      fr.iEff += dt * kw;
      iE += dt * Math.max(0, (2 * tp) / pump + (cap * 2.5 * sech2 * turbine) / (pump * pump * t25));
      this.clutchSlip = 0;
      this.clutchEngage = 1;
    }
    if (!coupledManual && (this.transmission === 'Manual' || C.dct)) this.clutchEngage = Math.abs(G) > 0.01 ? clamp((C.clutchBiteEnd - this.clutchPedal) / (C.clutchBiteEnd - C.clutchBiteStart), 0, 1) : 0;

    this.lastDriveForce = (wheelDriveEach * 2) / Rw; // cho HAC biết lực kéo của máy ở bước sau

    // 6. Wheel spin update (implicit tyre, Coulomb brakes)
    for (const w of this.wheels) {
      const drive = w.driven ? wheelDriveEach : 0;
      const tyreT = w.grounded ? -w.fx0 * Rw : 0;
      const free = w.omega + (dt * (drive + tyreT)) / w.iEff;
      const brakeImp = (dt * w.brakeT) / w.iEff;
      if (Math.abs(free) <= brakeImp) w.omega = 0;
      else w.omega = free - Math.sign(free) * brakeImp;
      if (!w.grounded) w.omega *= 1 - dt * 0.15; // bearing drag in the air
    }

    if (SP) {
      for (const w of this.wheels) w.brakeTUsed = w.brakeT; // [PHASE 3] công phanh → nhiệt đĩa
      SP.updateThermal(dt, this.speedMS);
    }

    // 7. Engine speed
    if (!crankingNow) {
      this.engineOmega += (dt * (engT - clutchT)) / iE;
      rpmNow = (this.engineOmega * 60) / (Math.PI * 2);
      if (this.engineOn) {
        const assisted = this.transmission === 'Auto' || this.autoClutch;
        if (rpmNow < C.stallRPM && !assisted) {
          this.engineOn = false;
          this.stallSeq++;
          this.say(this.hint('💥 Chết máy! Nhả ga, đạp hết côn (Left Shift) rồi giữ I để đề lại.', '💥 Chết máy! Nhả ga, kéo hết cần phải xuống (côn) rồi giữ D-pad lên để đề lại.'));
        } else if (assisted) {
          this.engineOmega = Math.max(this.engineOmega, (C.idleRPM * 0.8 * Math.PI * 2) / 60);
        }
      }
      if (!this.engineOn && !coupledManual) {
        // free-spinning stopped engine winds down
        if (Math.abs(this.engineOmega) < 0.5) this.engineOmega = 0;
      }
      this.rpm = Math.max(0, (this.engineOmega * 60) / (Math.PI * 2));
    }

    // 8. Tyre forces with the new wheel speeds → apply to chassis
    let maxSlip = 0;
    let latF = 0, latR = 0;
    let mzSum = 0, mzPkSum = 0, mzKSum = 0; // [SỬA chân thật] SAT: mô-men, mô-men đỉnh tham chiếu, độ cứng quanh 0
    // mô-men giữ của máy đã tắt truyền tới mỗi bánh trước (chỉ khi côn đóng hẳn, có số, trục máy gần đứng yên)
    const engOffHoldT = !this.engineOn && !crankingNow && this.transmission === 'Manual' && Math.abs(G) > 0.01 && this.clutchEngage > 0.95 && Math.abs(this.engineOmega) < 0.3
      ? (C.engineOffDrag + C.frictionBase) * Math.abs(G) * eta * 0.5
      : 0;
    for (const w of this.wheels) {
      if (!w.grounded || w.fz <= 0) {
        // bánh không chạm đất: thân xe chỉ nhận phản lực khi bánh bị kéo lên/xuống (bung hết hành trình)
        if (Math.abs(w.fBody) > 1) {
          const mp = w.mount.clone().applyQuaternion(q).add(pos);
          this.body.addForceAtPoint({ x: up.x * w.fBody, y: up.y * w.fBody, z: up.z * w.fBody }, { x: mp.x, y: mp.y, z: mp.z }, true);
        }
        w.kappa = 0; w.alpha = 0; w.lastFy = 0; w.mzSat = 0; w.spin -= w.omega * dt; continue;
      }
      const kappa = (w.omega * Rw - w.vx) / w.vRef;
      const f = this.tyreForce(w, kappa, w.tanA);
      w.kappa = kappa * Math.sign(w.vx || 1);
      w.alpha = Math.atan(w.tanA);
      maxSlip = Math.max(maxSlip, f.s);
      const latRatio = Math.abs(w.tanA) / (w.ap || 1);
      if (w.front) latF = Math.max(latF, latRatio); else latR = Math.max(latR, latRatio);

      // Wheel held still by the brake and the car (almost) stopped: static friction, no slow creep on hills
      let fxUse = f.fx;
      // [MỚI vòng kiểm tra 6] tắt máy mà vẫn cài số, nhả côn: nén xi-lanh khoá bánh trước qua hộp số. Lốp ở tốc độ gần 0
      // không đủ bám để giữ (mô hình lốp cho trượt chậm ~2,5 cm/s), nên dùng cùng cách giữ tĩnh như khi phanh.
      const engHold = w.driven && !this.engineOn && engOffHoldT > 0 && Math.abs(w.omega) < 0.05;
      if (((w.brakeT > 0 && w.omega === 0) || engHold) && Math.abs(w.vx) < 0.12) {
        if (!w.anchor) w.anchor = w.hitPoint.clone();
        const disp = w.hitPoint.clone().sub(w.anchor).dot(w.wF);
        // [SỬA vòng kiểm tra 6] lực cản trượt lấy đủ mạnh để dừng 1/4 khối lượng xe trong 1 bước (trước chỉ 4000·v, yếu hơn
        // lực bánh trượt nên xe đỗ dốc 20% phanh tay cứ dừng-trượt-dừng và bò ~1 m trong 10 s)
        const hold = -60000 * disp - ((C.mass * 0.25) / dt) * w.vx;
        const cap = Math.min((w.omega === 0 ? w.brakeT : 0) / Rw + (engHold ? engOffHoldT / Rw : 0), w.mu * C.gripLongFactor * w.fz);
        if (Math.abs(hold) <= cap) fxUse = hold;
        else w.anchor = null;
      } else {
        w.anchor = null;
      }
      // [SỬA] cản lăn tăng theo tốc độ: Crr·(1 + 0,45·(v / 100 km/h)²) như Roblox
      const vk = (Math.abs(w.vx) * 3.6) / 100;
      // ma sát lăn kiểu Coulomb, không vượt quá mức đủ dừng bánh trong 1 bước (như Roblox) -> xe số N trên đường bằng dừng hẳn
      let fRoll = -Math.sign(w.vx) * Math.min(C.rollingResistance * (SP ? w.sRoll : (this.surfaceRollMult || 1.0)) * (1 + C.rollingResistanceSpeed * vk * vk) * w.fz, (Math.abs(w.vx) * C.mass * 0.25) / dt);
      // [PHASE 3] lực cản nước của vũng dưới bánh này (bánh một bên vào vũng → xe bị kéo lệch về phía vũng)
      if (SP && w.waterDrag > 0) fRoll -= Math.sign(w.vx) * Math.min(w.waterDrag, (Math.abs(w.vx) * C.mass * 0.25) / dt);
      // [MỚI] lực ngang không vượt quá mức đủ dừng trượt ngang trong 1 bước (chống rung khi gần đứng yên) - như Roblox
      const stopY = (Math.abs(w.vy) * C.mass * 0.25) / dt;
      const fyUse = clamp(f.fy, -stopY, stopY);
      w.lastFy = fyUse;
      if (w.front) {
        // [SỬA chân thật] SAT quanh trụ lái = lực bên × (vệt khí nén + vệt caster); + = quay bánh sang trái.
        // Lực bên nằm sau trụ lái nên luôn kéo bánh xuôi theo hướng bánh đang lăn (về giữa khi cua bình thường).
        // Thêm mô-men nhấc thân xe (KPI + caster) kéo về giữa khi bánh lăn — cái làm vô lăng tự trả cả lúc chạy chậm.
        const roll = clamp(Math.abs(w.vx) / 1.0, 0, 1);
        const mzT = fyUse * this.frontTrail(f.s);
        const mzJ = -w.fz * C.kingpinJackLever * Math.sin(w.steer || 0) * roll;
        mzSum += mzT + mzJ;
        // [PHASE 3] lực cản nước × cánh tay đòn trụ lái: kéo vô lăng về phía bánh đang lội vũng
        if (SP && w.waterDrag > 0) mzSum += (w.isLeft ? 1 : -1) * w.waterDrag * SP.cfg.scrubRadius * Math.sign(w.vx || 1);
        // đỉnh SAT tham chiếu của bánh này (cùng tải, cùng độ bám) để biết SAT đã tụt bao nhiêu; bánh chưa qua đỉnh thì tính
        // chính nó là đỉnh (không tụt)
        mzPkSum += f.s > this.satPeakSlip() ? Math.max(w.mu * w.fz * this._satPeakShape, Math.abs(mzT)) : Math.abs(mzT);
        // độ cứng mô-men theo góc bánh quanh 0: độ cứng góc trượt × vệt bánh lúc chưa trượt + phần nhấc thân xe
        const Blat = Math.tan(Math.PI / (2 * C.shapeLat));
        mzKSum += (w.mu * w.fz * C.shapeLat * Blat / (w.ap || 0.15)) * this.frontTrail(0) + w.fz * C.kingpinJackLever * roll;
        w.mzSat = mzT;
      }
      const n = w.normal;
      // Normal force at the contact patch, tyre forces a few cm above it (suspension geometry share)
      const pN = w.hitPoint;
      this.body.addForceAtPoint(
        { x: n.x * w.fBody, y: n.y * w.fBody, z: n.z * w.fBody },
        { x: pN.x, y: pN.y, z: pN.z },
        true
      );
      // Sideways force acts at the suspension roll centre, drive/brake force near the ground (little anti-dive)
      const pLat = _sc.pLat.copy(w.hitPoint).addScaledVector(n, w.front ? C.rollCenterFront : C.rollCenterRear);
      const fLat = _sc.fLat.copy(w.wR).multiplyScalar(fyUse);
      this.body.addForceAtPoint({ x: fLat.x, y: fLat.y, z: fLat.z }, { x: pLat.x, y: pLat.y, z: pLat.z }, true);
      // [SỬA] lực phanh bánh trước đặt cao comHeight×antiDive, lực kéo bánh sau comHeight×antiSquat, còn lại ở mặt đường (Roblox)
      let longH = 0;
      if (w.front && fxUse * Math.sign(this.speedMS || 1) < 0) longH = C.comHeight * C.antiDive;
      else if (!w.front && fxUse > 0) longH = C.comHeight * C.antiSquat;
      const pLon = _sc.pLon.copy(w.hitPoint).addScaledVector(n, longH);
      const fLon = _sc.fLon.copy(w.wF).multiplyScalar(fxUse + fRoll);
      this.body.addForceAtPoint({ x: fLon.x, y: fLon.y, z: fLon.z }, { x: pLon.x, y: pLon.y, z: pLon.z }, true);
      w.slip = f.s;
      w.fxLast = fxUse; // [PHASE 3] cho nhiệt lốp (Mini Telemetry)
      w.spin -= w.omega * dt;
    }

    // 0 = rolling cleanly, 1 = sliding hard (sound, rumble, HUD)
    this.tireSlip = clamp((maxSlip - 0.7) / 1.3, 0, 1);
    this.frontSlipLat = Math.abs(this.speedMS) > 3 ? latF : 0;
    // [MỚI tay cầm vòng 3] độ trượt dọc của bánh trước (bánh kéo) so với điểm bám tốt nhất, cho rung cò ga khi quay trượt
    this.frontSlipLong = Math.max(Math.abs(this.wheels[0].kappa || 0), Math.abs(this.wheels[1].kappa || 0)) / this.C.peakSlipRatio;
    this.rearSlipLat = Math.abs(this.speedMS) > 3 ? latR : 0;
    this.drivenSlipLong = Math.max(Math.abs(d0.kappa || 0), Math.abs(d1.kappa || 0)) / this.C.peakSlipRatio; // [PHASE 3]
    this.stepSteerTorque(mzSum, mzPkSum, mzKSum);

    // Aerodynamic drag
    const speedSq = linVel.lengthSq();
    if (speedSq > 0.1) {
      const dragVec = linVel.clone().normalize().multiplyScalar(-C.dragCoef * speedSq);
      this.body.addForce({ x: dragVec.x, y: dragVec.y, z: dragVec.z }, true);
    }
    // [PHASE 3] lực ép khí động (chỉ xe có C.downforceCoef, vd siêu xe; Vios không có): F = k·v², chia trước/sau
    if (C.downforceCoef && speedSq > 1) {
      const vf = linVel.dot(forward);
      const fDown = C.downforceCoef * vf * vf;
      const zF = -C.wheelbase * 0.5, zR = C.wheelbase * 0.5;
      const zP = zF + (zR - zF) * (1 - C.downforceFront);
      const pt = (this._dfPt || (this._dfPt = new THREE.Vector3())).set(0, 0, zP).applyQuaternion(q).add(com); // dùng lại, không tạo mới mỗi bước
      this.body.addForceAtPoint({ x: -up.x * fDown, y: -up.y * fDown, z: -up.z * fDown }, { x: pt.x, y: pt.y, z: pt.z }, true);
    }

    this.stepCrush(dt); // [MỚI chân thật va chạm]
    this.syncVisuals(dt);
  }

  // [MỚI chân thật va chạm] Lực vùng hấp thụ xung lực + sự kiện va chạm (xem CRUSH ở đầu file).
  // Điểm chạm lấy từ Rapier (vỏ chỉ dò chạm, dò trước 0,35 m).
  // Mọi mảnh tam giác của cùng một vật gộp làm một chỗ chạm (đi dọc lan can không thành nhiều cú va).
  stepCrush(dt) {
    const skin = this.skinCollider, world = this.world;
    if (!skin || typeof world.contactPairsWith !== 'function') return;
    if (this._crSkip > 0) { this._crSkip--; return; }
    const CR = this.crushCfg;
    const r = this.body.rotation();
    const q = this._crQ || (this._crQ = new THREE.Quaternion());
    q.set(r.x, r.y, r.z, r.w);
    const qi = (this._crQi || (this._crQi = new THREE.Quaternion())).copy(q).invert();
    const tr = this.body.translation();
    const com = this.body.worldCom();
    const lv = this.body.linvel(), av = this.body.angvel();
    const V = this._crV || (this._crV = { n: new THREE.Vector3(), p: new THREE.Vector3(), w: new THREE.Vector3(), v: new THREE.Vector3(), sn: new THREE.Vector3(), sp: new THREE.Vector3(), lp: new THREE.Vector3(), vt: new THREE.Vector3() });
    const velAt = (p, out) => {
      const rx = p.x - com.x, ry = p.y - com.y, rz = p.z - com.z;
      return out.set(lv.x + av.y * rz - av.z * ry, lv.y + av.z * rx - av.x * rz, lv.z + av.x * ry - av.y * rx);
    };
    const seen = this._crSeen || (this._crSeen = new Set());
    seen.clear();
    let scrape = 0, scrapeV = 0, deep = 0, deepZone = null, deepPt = null, deepN = null, ev = null, visF = 0, visR = 0;
    const mass = this.C.mass;
    world.contactPairsWith(skin, (other) => {
      if (!other || other.isSensor()) return;
      // gộp mọi mảnh chạm của vật này
      let sw = 0, dMax = 0;
      V.sn.set(0, 0, 0); V.sp.set(0, 0, 0);
      world.contactPair(skin, other, (man, flipped) => {
        const nc = man.numContacts();
        if (!nc) return;
        const ln = flipped ? man.localNormal2() : man.localNormal1(); // pháp tuyến ra ngoài vỏ (trục thân xe)
        V.n.set(-ln.x, -ln.y, -ln.z).applyQuaternion(q); // hướng vật cản đẩy xe
        for (let i = 0; i < nc; i++) {
          const lp = flipped ? man.localContactPoint2(i) : man.localContactPoint1(i);
          V.p.set(lp.x, lp.y, lp.z).applyQuaternion(q).add(tr);
          // Rapier bản này cập nhật điểm chạm sau khi dời vật (đúng vị trí hiện tại); cộng quãng lún trong bước sắp tới (v·dt)
          // để lực tính theo vị trí cuối bước (bán ẩn) -> ổn định, không để xe lún sâu thêm cả bước mới có lực
          const vc = -velAt(V.p, V.v).dot(V.n); // tốc độ lún vào (+)
          const d = -man.contactDist(i) + vc * dt;
          if (!(d > 0)) continue;
          sw += d;
          V.sn.addScaledVector(V.n, d);
          V.sp.addScaledVector(V.p, d);
          if (d > dMax) dMax = d;
        }
      });
      if (!(sw > 0) || V.sn.lengthSq() < 1e-12) return;
      const h = other.handle;
      seen.add(h);
      const n = V.sn.normalize();
      const p = V.sp.multiplyScalar(1 / sw);
      const v = velAt(p, V.v);
      const vc = -v.dot(n);
      const d = Math.min(dMax, 0.8);
      // vùng của thân xe theo điểm chạm (trục thân xe)
      const lp = V.lp.copy(p).sub(tr).applyQuaternion(qi);
      const HZ = this.hull;
      const zone = lp.z < HZ.zoneFrontZ ? 'front' : lp.z > HZ.zoneRearZ ? 'rear' : lp.y > HZ.zoneRoofY ? 'roof' : 'side';
      const Z = CR.zones[zone];
      let st = this.crushPairs.get(h);
      // tách ra quá 0,1 s thì coi là lần chạm mới; nẩy tách ngắn hơn (xe lắc khi nằm/tựa) vẫn nhớ vết lún
      if (st && this.stepCount - st.seen > 12) st = null;
      const isNew = !st;
      if (!st) { st = { dmax: 0, Fmax: 0, age: 0, seen: 0 }; this.crushPairs.set(h, st); }
      st.age += dt;
      st.seen = this.stepCount;
      let F;
      const s = d / Z.d0;
      if (d >= st.dmax && vc > 0) {
        // chất tải: kết cấu bẹp thêm (chỉ khi còn đang lún vào)
        F = Z.Fp * s * s / (1 + s * s) + Z.ks * Math.max(0, d - Z.ds) ** 2 + Z.cl * vc * Math.min(1, s);
        F = Math.min(F, CR.capK * Z.Fp); // lún hết vùng hấp thụ thì lõi cứng (Rapier) chịu phần còn lại
        st.dmax = d; st.Fmax = F;
      } else {
        // nhả tải: chỉ phần đàn hồi trả lại; phần bẹp còn lại đẩy ra chậm (giảm chấn chống bật ra)
        if (d > st.dmax) st.dmax = d;
        else if (st.age > CR.relaxAge && Math.abs(vc) < CR.relaxV) st.dmax = Math.max(d, st.dmax - CR.relax * dt); // nằm/tựa yên lâu: vết lún cũ "quên" dần -> đỡ bằng phần đàn hồi, không rung rinh
        const recL = Math.max(1e-4, Math.min(CR.rec * st.dmax, st.Fmax / CR.unloadK));
        const dp = st.dmax - recL;
        let el = 0;
        if (d > dp) {
          const u = Math.min(1, (d - dp) / recL);
          // tính ẩn: phần đàn hồi rất cứng, nếu đẩy cả bước với lực lớn nhất thì xe bật ra mạnh hơn năng lượng đàn hồi thật
          const kEl = 1.5 * st.Fmax * Math.sqrt(u) / recL;
          el = st.Fmax * u ** 1.5 / (1 + kEl * dt * dt / (0.5 * mass));
        }
        const pu = Math.max(0, Math.min(CR.pushMax, CR.pushK * d) + CR.pushC * Math.min(0, vc));
        F = Math.max(el, pu);
      }
      const nLoc = V.w.copy(n).applyQuaternion(qi);
      if (d > deep) { deep = d; deepZone = zone; deepPt = lp.clone(); deepN = nLoc.clone(); }
      // độ nén hình thân xe tạm thời (mũi/đuôi) = độ lún ở cuối bước này (hình vẽ sau bước vật lý) quy về chiều dọc xe (+1,5 cm sai số vỏ)
      if (zone === 'front' || zone === 'rear') {
        const vis = Math.min(0.7, (d + 0.015) / Math.max(0.5, Math.abs(nLoc.z)));
        if (zone === 'front') visF = Math.max(visF, vis); else visR = Math.max(visR, vis);
      }
      const vt = V.vt.copy(v).addScaledVector(n, vc); // phần vận tốc tiếp tuyến (v − (v·n)n, vc = −v·n)
      const vtl = vt.length();
      if (isNew && vc >= CR.impactMin && (!ev || vc > ev.speed)) {
        ev = { speed: vc, tang: vtl, zone, x: lp.x, y: lp.y, z: lp.z, energy: 0.5 * mass * vc * vc };
      }
      if (!Number.isFinite(F) || F <= 0) return;
      // ma sát quẹt dọc vật cản
      const ft = vtl > 1e-4 ? (CR.mu * F) / (vtl + 0.08) : 0; // gần như ma sát khô (trượt rất chậm vẫn bị giữ)
      this.body.addForceAtPoint(
        { x: n.x * F - vt.x * ft, y: n.y * F - vt.y * ft, z: n.z * F - vt.z * ft },
        { x: p.x, y: p.y, z: p.z },
        true
      );
      if (vtl > 0.3) scrape += (Math.min(F, 40e3) / 20e3) * clamp((vtl - 0.3) / 5, 0, 1);
      scrapeV = Math.max(scrapeV, vtl);
    });
    for (const [h, st] of this.crushPairs) if (!seen.has(h) && this.stepCount - st.seen > 12) this.crushPairs.delete(h);
    this.scrapeLevel = clamp(scrape, 0, 1);
    this.scrapeSpeed = scrapeV;
    this.crushDepth = deep;
    this.crushZone = deepZone;
    this.visCrushF = visF;
    this.visCrushR = visR;
    this.crushPoint = deepPt;
    this.crushNormal = deepN;
    if (ev) {
      // cú va mới: cú mạnh hơn trong vòng 0,15 s thay cú trước (không đếm hai lần một cú va)
      const prev = this.lastCrash;
      const recent = prev && this.stepCount - prev.step < 18;
      if (!recent || ev.speed > prev.speed * 1.3) {
        ev.step = this.stepCount;
        this.lastCrash = ev;
        this.crashSeq++;
      }
    }
  }

  // [SỬA chân thật] Mô-men lên vô lăng từ SAT (ước tính, giả lập đơn giản):
  //   cột lái = tổng mô-men quanh 2 trụ lái / tỉ số lái 15,2; tay người lái = cột lái / (1 + trợ lực EPS theo tốc độ).
  //   Không tính mô-men xoay bánh tại chỗ khi xe đứng yên (lốp miết mặt đường) và lực truyền động lệch (torque steer).
  stepSteerTorque(mzSum, mzPkSum, mzKSum) {
    const C = this.C;
    const v = Math.abs(this.speedMS);
    this.frontMz = mzSum;
    const col = mzSum / C.steeringRatio;
    const assist = C.epsAssistHigh + (C.epsAssistLow - C.epsAssistHigh) / (1 + (v / C.epsAssistSpeed) ** 2);
    this.steerTorqueCol = col;
    this.steerTorque = col / (1 + assist);
    this.steerTorqueStiff = mzKSum / C.steeringRatio;
    // góc bánh mà mô-men về 0 (tuyến tính hoá quanh góc hiện tại; dùng cho tay cầm: buông tay thì vô lăng đi về đây)
    this.steerFreeAngle = this.steerTorqueStiff > 1e-3 ? (this.rackAngle ?? this.steerAngle) + col / this.steerTorqueStiff : this.steerAngle;
    // SAT đã tụt bao nhiêu so với đỉnh (chỉ tính khi bánh trước đã qua điểm SAT đỉnh, xe đang chạy)
    const mzTyre = Math.abs((this.wheels[0].mzSat || 0) + (this.wheels[1].mzSat || 0));
    this.satDrop = v > 3 && mzPkSum > 1 ? clamp(1 - mzTyre / mzPkSum, 0, 1) : 0;
  }

  // Normalised-slip Magic Formula: one curve for the combined slip vector, so braking or
  // accelerating in a corner automatically leaves less sideways grip (friction circle).
  tyreForce(w, kappa, tanA) {
    const C = this.C;
    const ap = w.ap || Math.tan(THREE.MathUtils.degToRad(w.front ? C.peakSlipAngleDegFront : C.peakSlipAngleDegRear));
    const sx = kappa / C.peakSlipRatio;
    const sy = tanA / ap;
    const s = Math.hypot(sx, sy);
    if (s < 1e-6) return { fx: 0, fy: 0, s: 0 };
    const shape = (C.shapeLong * sx * sx + C.shapeLat * sy * sy) / (s * s);
    const B = Math.tan(Math.PI / (2 * shape));
    const longShare = (sx * sx) / (s * s);
    let F = w.mu * (1 + (C.gripLongFactor - 1) * longShare) * w.fz * Math.sin(shape * Math.atan(B * s));
    // [MỚI vòng kiểm tra 3] trượt hẳn (gấp >2 lần điểm bám tốt nhất) thì cao su nóng chảy, bám tụt thêm tới slideGripMin
    if (s > 2) {
      const t = Math.min(1, (s - 2) / 4);
      F *= 1 - (1 - C.slideGripMin) * t * t * (3 - 2 * t);
    }
    return { fx: (F * sx) / s, fy: (-F * sy) / s, s };
  }

  syncVisuals() {
    const t = this.body.translation();
    const r = this.body.rotation();
    this.carGroup.position.set(t.x, t.y, t.z);
    this.carGroup.quaternion.set(r.x, r.y, r.z, r.w);
    // [MỚI chân thật va chạm] cập nhật ma trận thân xe + độ nén cho shader nén hình tạm thời
    if (this.crushU) {
      const U = this.crushU;
      U.uCrush.value.set(this.visCrushF || 0, this.visCrushR || 0);
      U.uCrushBody.value.compose(this.carGroup.position, this.carGroup.quaternion, this.carGroup.scale);
      U.uCrushBodyInv.value.copy(U.uCrushBody.value).invert();
    }

    for (const w of this.wheels) {
      const suspExt = w.rest - Math.min(w.comp, w.rest - 0.10);
      w.steerNode.position.set(w.mount.x, w.mount.y - suspExt, w.mount.z);
      w.steerNode.rotation.y = w.steer;
      w.spinNode.rotation.x = w.spin;
    }

    if (this.steeringSpinner) {
      this.steeringSpinner.rotation.z = this.steerAngle * this.C.steeringRatio;
    }
    this.updateContactShadow(); // [MỚI chân thật] bóng tiếp xúc dưới gầm bám mặt đường

    // Emissive Vehicle Lights
    const isBrake = this.brakePedal > 0.05;
    const isRev = (this.transmission === 'Manual' && this.gear === -1) || (this.transmission === 'Auto' && this.selector === 'R');
    const sig = this.signalLamps();
    const isTurnL = sig.L;
    const isTurnR = sig.R;
    const hiLit = this.highBeamLit();
    const headLit = this.headlightsOn || hiLit;

    this.lightMats.head.forEach((m) => {
      m.emissive.setHex(headLit ? 0xfff8e0 : 0x000000);
      m.emissiveIntensity = hiLit ? 3.6 : (headLit ? 2.4 : 0);
    });
    if (this.headSpotL && this.headSpotR) {
      // [SỬA chân thật] Cường độ đỉnh (cd): cốt soi mặt đường tới ~50 m, pha mạnh gấp ~4 lần và hẹp → ~100 m.
      // Đổi ảnh chiếu không làm biên dịch lại shader.
      const inten = hiLit ? HEAD_HIGH_CD : (this.headlightsOn ? HEAD_LOW_CD : 0);
      for (const s of [this.headSpotL, this.headSpotR]) {
        s.intensity = inten;
        s.map = hiLit ? this.beamTex.high : this.beamTex.low;
      }
    }
    this.lightMats.brake.forEach((m) => {
      m.emissive.setHex(isBrake ? 0xff1e1e : (headLit ? 0xdc1414 : 0x000000));
      m.emissiveIntensity = isBrake ? 3.8 : (headLit ? 1.85 : 0);
    });
    this.lightMats.rev.forEach((m) => {
      m.emissive.setHex(isRev ? 0xffffff : 0x000000);
      m.emissiveIntensity = isRev ? 2.0 : 0;
    });
    this.lightMats.turnL.forEach((m) => {
      m.emissive.setHex(isTurnL ? 0xff9900 : 0x000000);
      m.emissiveIntensity = isTurnL ? 2.5 : 0;
    });
    this.lightMats.turnR.forEach((m) => {
      m.emissive.setHex(isTurnR ? 0xff9900 : 0x000000);
      m.emissiveIntensity = isTurnR ? 2.5 : 0;
    });
  }
}

// [PHASE 3] Tên cũ vẫn dùng được: ViosVehicle = SimVehicle với spec Vios (main.js, mirrors.js, các test cũ)
export class ViosVehicle extends SimVehicle {
  constructor(RAPIER, world, scene) {
    super(RAPIER, world, scene, null);
  }
}
