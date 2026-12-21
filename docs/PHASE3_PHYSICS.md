# Phase 3 — phần vật lý (Claude): khung nhiều xe + mặt đường vật lý

Nhánh: `feat/phase-3-physics` (tách từ `feat/phase-0.5-contracts`). Phần hình của Phase 3 (model siêu xe Blender,
`car_materials.js`, ảnh nghiệm thu) là việc của Gemini Neon, chưa có trong nhánh này.

## Có gì mới

| File | Việc |
| :--- | :--- |
| `src/physics.js` | `ViosVehicle` → `SimVehicle(RAPIER, world, scene, spec)`. Bánh kéo đọc từ `spec.drivetrain` (FWD/RWD). `ViosVehicle` vẫn còn (= SimVehicle với Vios) nên `main.js`, `mirrors.js` không phải đổi. Thêm: hộp số ly hợp kép (chỉ xe có `C.dct`), lực ép khí động (chỉ xe có `C.downforceCoef`), `getTelemetry()`, `dispose()`. |
| `src/surface_physics.js` | Mặt đường vật lý: vật mặt đường có đăng ký (nắp cống, khe cầu, gờ sơn nổi, sỏi), vũng nước từng bánh (cùng hàm `puddleMask` với shader đường Nha Trang), cát từng bánh, nhiệt phanh + yếu phanh khi quá nóng, nhiệt lốp (chỉ hiển thị). |
| `src/vehicles_db.js` | `vios_15emt` (chính `VIOS_CONFIG`) + `supercar_gt` (số vật lý ước tính, `modelReady: false` nên Garage còn ẩn). `makeVehicle(RAPIER, world, scene, id)`. |
| `src/features/surface_ui.js` | 2 nút trong ☰ Tiện ích: **🛣️ Mặt đường vật lý: BẬT/TẮT** và **📊 Telemetry lái** (vòng G, nén 4 phuộc, trượt 4 lốp, nhiệt phanh/lốp, loại mặt đường). Không thêm phím mới. |
| `src/main.js` | Chỉ thêm `sandAt` (cùng công thức bờ cát cũ) và `puddleScale` vào `physEnv`. |
| `src/city_nt.js` | Đánh dấu va chạm mặt đường `NT_Road` là "có vũng nước". |
| `src/street_life.js` | 64 nắp cống Trần Phú (đang vẽ sẵn) đăng ký thành chỗ trũng 1 cm. |
| `test/physics/` | Bộ đo headless + 13 bài kiểm tra (`deno task test:physics`). |

## 3 điều kiện của kế hoạch

1. **Cú dằn chỉ ở vật nhìn thấy:** `registerRoadFeature()` bắt buộc có `source` (mesh đang vẽ vật đó), cấm cao/sâu quá 6 cm. Không có vật thì `heightAt()` trả đúng 0. Hiện chỉ có 64 nắp cống Trần Phú vì game chưa vẽ khe co giãn cầu, gờ giảm tốc hay đường sỏi. Phase 8 (decal, bó vỉa) và Phase 6 (đường rừng) vẽ vật nào thì gọi `registerRoadFeature` cho vật đó.
2. **Công tắc:** `setSurfacePhysicsEnabled()`, nhớ trong `localStorage` (`nt_surface_physics`). TẮT thì `physics.js` đi đúng đường code cũ.
3. **Không sửa số nào trong `VIOS_CONFIG`:** mọi hằng số mới nằm ở `SURFACE_DEFAULTS` (xe khác ghi đè qua `spec.surface`).

## Mỗi bước vật lý (120 lần/giây) khi BẬT

1. Dò tia 5 điểm dưới mỗi bánh như cũ → nếu điểm dò rơi vào nắp cống/sỏi đã đăng ký thì cộng độ cao đó vào mặt đường → lốp, phuộc, đầu người lái, rung tay cầm tự phản ứng qua đường cũ.
2. Hỏi loại mặt dưới từng bánh: cát (`sandAt`), sỏi, vũng nước (`puddleMask × độ ướt`, chỉ trên `NT_Road`, và chỉ khi đồ hoạ có vẽ vũng).
3. Vũng nước: trên 65 km/h lốp bắt đầu nổi (tới 115 km/h còn 20% độ bám ở vũng sâu nhất) + lực cản nước ~420 N/bánh ở 80 km/h → xe và vô lăng bị kéo về phía vũng.
4. Lực phanh nhân hệ số yếu phanh (1 khi đĩa dưới 450 °C, còn 0,7 ở 720 °C). Sau khi tính vòng quay bánh: công phanh làm nóng đĩa, gió + bức xạ làm nguội.

## Số đo trước / sau (bộ đo headless, đường phẳng khô)

Vios trước và sau Phase 3 **khớp từng bit** (cả TẮT lẫn BẬT trên đường trống), ghi ở `test/physics/baseline_vios_before_phase3.json`
(đo ở commit `c93dce9`): 0–100 km/h 12,22 s · phanh 100–0 có ABS 42,12 m, không ABS 52,14 m · đỗ dốc 20% phanh tay 10 s
xê dịch 0,157 m · nhả côn 0,15 s không ga → chết máy sau 0,117 s · nhả côn 2,5 s → bò 5,9 km/h · số tự động 0–100 11,04 s.

Siêu xe (ước tính): 0–100 ~3,5 s, 0–200 ~10,6 s, 100–0 ~32 m.

## Chưa kiểm được

- Chưa chạy trong Chrome thật, chưa thử tay cầm thật (máy kiểm tra không có trình duyệt).
- Siêu xe chưa lái được trong game vì chưa có model (`modelReady: false`); vỏ va chạm của nó tạm dùng hình Vios.
- Phanh nóng lên chậm như xe thật: bộ đo dốc 10%, 60 km/h, số N rà phanh mất ~7 phút mới tới 450 °C (về số 3 chỉ ~150 °C). Chưa đo xem một lượt đổ Đèo Khánh Lê trong game dài bao lâu, nên có thể chưa đủ để thấy phanh yếu.
