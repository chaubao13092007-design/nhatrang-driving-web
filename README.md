# Mô Phỏng Lái Xe Toyota Vios 1.5E MT — Nha Trang • Đà Lạt • Hà Nội (Web 3D)

Bản chuyển đổi sang **Three.js (WebGL2 PBR) + Rapier3D (WASM 120 Hz)** từ dự án Roblox.

## Cách chạy nhanh
Nháy đúp vào `run_web.bat` (hoặc mở trình duyệt tại `http://127.0.0.1:8173` khi server đang chạy).

## Điểm nâng cấp vượt bậc so với bản Roblox
- **3 Gương chiếu hậu thật (`WebGLRenderTarget`)**: Phản chiếu trực tiếp cảnh thật (bầu trời, sóng biển, bóng đổ, Tháp Trầm Hương, đèo núi) thay vì `ViewportFrame`.
- **Vật lý Toyota Vios 1.5E MT (Rapier3D 120 Hz)**: Giữ nguyên thông số động cơ `2NR-FE 1.5L`, hộp số sàn 5 cấp `C50`, vùng điểm bám côn `28%–68%`, chết máy dưới `420 RPM`, hệ thống treo độc lập 4 bánh + thanh cân bằng + phanh ABS.
- **Bản đồ sửa triệt để các hạn chế địa lý cũ**:
  1. **Nha Trang**: khuôn phố **1:1 từ OpenStreetMap** (≈ 4 × 6,3 km từ Cầu Trần Phú xuống phía nam: mạng đường, vỉa hè, bờ biển, sông, cầu, khối nhà, công viên đúng vị trí thật; công cụ dựng ở `tools/city/`), mô hình **Tháp Trầm Hương** đặt đúng tâm OSM, Hòn Tre & núi quanh vịnh đúng tỉ lệ, shader sóng Biển Đông thời gian thực.
  2. **Đèo Khánh Lê (QL.27C)**: Đường đèo spline mượt với **3 khúc cua tay áo thực thụ** và sườn núi liền mạch (không còn bậc thang 40-stud lơ lửng).
  3. **Đà Lạt**: **Hồ Xuân Hương dáng cong lưỡi liềm**, **Cầu Ông Đạo** bắc qua dòng chảy thật sang **Chợ Đà Lạt** (có sạp dù phía trước), **Nhà thờ Con Gà** trên đồi phía Nam có cửa chính rõ ràng, biệt thự Pháp rải trên sườn đồi phía Đông.
  4. **Hà Nội**: **Hồ Hoàn Kiếm hình bầu dục**, **Phố Cổ** dạng ô bàn cờ 2×3 chạy xe xuyên qua được ở phía Bắc hồ, và **Quảng trường Ba Đình – Lăng Bác** đặt đúng ở phía **Tây – Tây Bắc** quay mặt về **hướng Đông**.

## Ghi công dữ liệu
- Bản đồ Nha Trang: © OpenStreetMap contributors, giấy phép ODbL (https://www.openstreetmap.org/copyright). Dữ liệu gốc đã dùng: `tools/city/data/osm_nhatrang.json.gz`.
- Nền đất liền xa: Copernicus DEM GLO-30 (© DLR e.V. 2010-2014, © Airbus Defence and Space GmbH 2014-2018, chương trình Copernicus của EU).
