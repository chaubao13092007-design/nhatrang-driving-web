# Sổ nguồn gốc & giấy phép tài sản

Kiểm kê ngày 22/12/2026. Chỉ ghi những gì có bằng chứng trong repo (header file, script dựng, ghi chú, lịch sử git).
**CHƯA RÕ** = cần chủ dự án bổ sung trước khi công bố rộng. Không suy đoán.

## 1. Dữ liệu bản đồ

| Tài sản | Nguồn / bằng chứng | Giấy phép |
|---|---|---|
| `tools/city/data/osm_nhatrang.json.gz` | OpenStreetMap API `/api/0.6/map` (tools/city/README.md) | ODbL 1.0, ghi công "© OpenStreetMap contributors" (đã hiện trong game) |
| `assets/data/nt_city.json`, `nt_gen_houses.bin`, `nt_real_pois.json`, `nt_hero_facades.json` | Sinh từ dữ liệu OSM bằng `tools/city/*.py` | Dữ liệu phái sinh OSM: ODbL 1.0 |
| `assets/models/nt_city_*.glb`, `nt_city_water.glb` | `tools/city/build_city.py` (OSM + DEM) | OSM: ODbL 1.0; DEM: xem dòng dưới |
| `tools/city/data/dem_land.json.gz` (dùng trong `nt_city_water.glb`) | Copernicus DEM GLO-30 (`dem_land.py`, README) | Giấy phép Copernicus DEM, ghi công "© DLR e.V. 2010-2014, © Airbus Defence and Space GmbH 2014-2018, Copernicus programme (EU)" |
| `assets/textures/NT_ZoneMask.png` | `tools/city/gen_real_pois.py` (từ OSM) | Phái sinh OSM: ODbL 1.0 |

## 2. Mô hình 3D

| Tài sản | Nguồn / bằng chứng | Giấy phép |
|---|---|---|
| `vios_15emt.glb` (gồm ảnh atlas nhúng) | Theo chủ dự án: ghép từ **2 model Sketchfab** | **CHƯA RÕ** — cần link 2 model, tên tác giả, loại giấy phép (và có cho sửa/phát hành lại không) |
| `player_char.glb` | Dựng bằng `tools/char/build_character.py` (Blender, không nhập model ngoài) | Tự làm trong dự án |
| `tram_huong.glb` | `tools/city/build_tramhuong.py`; ảnh thật trên mạng chỉ làm tham khảo (ghi chú trong script) | Tự dựng trong dự án |
| `longson_buddha.glb` | `tools/city/build_buddha.py` | Tự dựng trong dự án |
| `nt_shop_kit.glb` | `tools/city/build_shop_kit.py` (dùng texture `NT_Shops_Color`, xem mục 3) | Hình khối tự dựng; texture CHƯA RÕ |
| `nt_plants.glb` | Có từ commit `44f89ef`; repo không có script dựng | **CHƯA RÕ** — cần chủ dự án bổ sung |
| `nt_vista.glb` (địa hình xa) | Có từ commit `44f89ef`; không có script dựng (ghi chú `world.js`: khớp DEM GLO-30) | **CHƯA RÕ** — cần chủ dự án bổ sung |

## 2b. Siêu xe `supercar_gt.glb`

Dựng bằng `tools/vehicles/prepare_supercar.py` (chạy lại được, kiểm sha256 tệp nguồn). Xe hư cấu, không dùng logo hay tên hãng.

| Phần | Nguồn, tác giả | Giấy phép |
|---|---|---|
| Thân, kính, đèn, mâm, lốp, phanh, gương ngoài, vỏ khoang lái, lưng ghế và các ảnh của chúng | [Fictional supercar - V12 Goblin](https://sketchfab.com/3d-models/fictional-supercar-v12-goblin-0a20e49ad5774d778567cb5c3f345786), © ollitei (Sketchfab) | **CC BY 4.0** (bắt buộc ghi công và nêu đã sửa) |
| Vành vô lăng | [CarConcept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept), © 2024 Darmstadt Graphics Group GmbH, Eric Chadwick | **CC BY 4.0** (bắt buộc ghi công và nêu đã sửa) |
| Mặt ngồi, cụm đồng hồ, màn hình giữa, cửa gió, bệ số, núm và phím, ốp giữa vô lăng, lẫy số, gương trong, dải sáng | Dựng bằng mã trong script | Tự làm trong dự án |
| Vật liệu sơn/carbon/mâm đồng, biển số `79A 000.00` | `src/car_materials.js` (sinh bằng mã) | Tự làm trong dự án |

Đã sửa so với V12 Goblin: đổi tỉ lệ (2,04 × 4,45 m), phóng bánh trước cho bằng bánh sau, bỏ lớp bóng và bóng đổ giả, bỏ huy hiệu "V12", đổi ảnh specular/gloss sang kim loại/độ nhám, tách đèn để bật tắt được, thay biển số, gầm mép dưới bằng carbon, dựng thêm nội thất. Tệp gốc không nằm trong kho mã; tải ở trang Sketchfab trên.

Dòng ghi công trong game nằm ở bảng chọn xe (`src/features/garage.js`).

## 2c. Coupe `gt_v8.glb`

Dựng bằng `tools/vehicles/prepare_gtv8.py` (kiểm sha256 tệp nguồn; tệp gốc không nằm trong kho mã). Xe hư cấu, không mang tên hay logo hãng nào.

| Phần | Nguồn, tác giả | Giấy phép |
|---|---|---|
| Thân, kính, đèn, mâm, lốp, phanh, khoang lái | [Generic Sport Coupé Car](https://sketchfab.com/3d-models/generic-sport-coupe-car-820a13c4831c41959ce75e6c2014e882), © MMC Works / Márcio Meireles (Sketchfab) | **CC BY 4.0** (bắt buộc ghi công và nêu đã sửa) |
| Khe gió ca-pô, hốc gió cản trước, thanh lưới tản nhiệt, đuôi gió, ống xả, biển số, tay nắm cửa, bệ số, lẫy số, dải sáng, gương trong | Dựng bằng mã trong script | Tự làm trong dự án |
| Tiếng máy V8 | `src/audio_v8.js` (tổng hợp) | Tự làm trong dự án |

Đã sửa so với bản gốc: hạ thấp và thu hẹp (2,00 × 4,58 × 1,23 m), bỏ khoang máy, thay toàn bộ vật liệu (sơn, carbon, da), nóc và gương đen, tách đèn để bật tắt.

Thông số lái lấy theo số liệu Toyota công bố cho mẫu GR GT (12/2025); mô hình không phải GR GT.

## 3. Texture / ảnh

| Tài sản | Nguồn / bằng chứng | Giấy phép |
|---|---|---|
| `NT_Shops_Color.ktx2` (atlas mặt tiền) | Thêm ở commit `7a9e907`; không rõ ảnh gốc từ đâu (chụp, vẽ hay AI tạo) | **CHƯA RÕ** — cần chủ dự án bổ sung |
| `NT_Shops_Normal/Rough/Emissive.ktx2` | `tools/city/build_shop_pbr.py` tính từ ảnh Color | Theo giấy phép ảnh Color: **CHƯA RÕ** |
| `TP_Asphalt_Color/Normal/Rough.ktx2` | Bản PNG có từ commit `44f89ef`; không có script/nguồn | **CHƯA RÕ** — cần chủ dự án bổ sung |
| `Plaza24_Color.ktx2` | như trên | **CHƯA RÕ** — cần chủ dự án bổ sung |
| `NT_Foam_v0.ktx2` | như trên | **CHƯA RÕ** — cần chủ dự án bổ sung |
| `Flag_VN.png` | như trên | **CHƯA RÕ** — cần chủ dự án bổ sung |

Biển hiệu, đồng hồ táp-lô, texture thủ tục được vẽ bằng mã lúc chạy (canvas/shader) trong `src/`.

**Vật liệu mặt đất rừng đèo** — `assets/textures/forest/` (`litter`, `soil`, `rock`, `grass`, `gravel`: `_c`, `_n`, `_h` `.webp` và `info.json`): tự dựng trong dự án bằng `tools/biome/bake_forest_pbr.py` (sinh hoàn toàn bằng chương trình, không dùng ảnh hay model bên ngoài).

## 4. Font

Repo không kèm file font nào. Giao diện và chữ vẽ trên canvas dùng font có sẵn của máy người chơi
(Segoe UI, Arial, Consolas, system-ui).

## 5. Thư viện (`vendor/`)

Repo chưa kèm file LICENSE của các thư viện; cần bổ sung khi phát hành (MIT/Apache yêu cầu kèm nội dung giấy phép).

| Thư viện | Bằng chứng trong file | Giấy phép |
|---|---|---|
| `three.module.js` (r170) | Header `@license ... SPDX-License-Identifier: MIT`, Three.js Authors | MIT |
| `addons/` (loaders, postprocessing, shaders, objects, utils, math/ColorSpaces) | Thuộc bộ three.js examples; phần lớn file không có header riêng | Đi theo three.js (MIT) |
| `addons/math/SimplexNoise.js` | Header: chuyển từ bản Java của Stefan Gustavson (Sean McCullough) | Trong file không ghi giấy phép riêng |
| `addons/shaders/SMAAShader.js`, `GTAOShader.js` | Header dẫn nguồn thuật toán (iryoku/smaa v2.8; bài báo GTAO) | Phân phối cùng three.js; giấy phép gốc của SMAA cần kiểm tra |
| `addons/libs/meshopt_decoder.module.js` | Header meshoptimizer 0.18, Arseny Kapoulkine | MIT |
| `addons/libs/basis/basis_transcoder.js/.wasm` | Không có header | **CHƯA RÕ trong repo** (Basis Universal của Binomial) — cần kèm file giấy phép gốc |
| `addons/libs/ktx-parse.module.js`, `zstddec.module.js` | Không có header | **CHƯA RÕ trong repo** — cần kèm file giấy phép gốc |
| `rapier.es.js`, `rapier_wasm3d_bg.wasm` | Gói `@dimforge/rapier3d-compat` (phiên bản không ghi trong file) | **CHƯA RÕ trong repo** — cần kèm file LICENSE của Dimforge |

Công cụ chỉ dùng lúc dựng (không phát hành): gltfpack 1.3, KTX-Software 4.4.2 (`tools/pipeline/install_tools.ps1`), Blender.

## 6. Âm thanh

Âm thanh được tổng hợp bằng mã (`src/audio.js`, `src/engine-worklet.js`); repo không có file âm thanh.

## 7. Tên thương hiệu

Tên khách sạn, cửa hàng, địa điểm thật ở Nha Trang và tên xe "Toyota Vios" **được giữ** theo quyết định chủ dự án
(22/12/2026). Đây là nhãn hiệu của chủ sở hữu tương ứng; dự án không được họ bảo trợ.

| `tools/biome/data/road_khanhle.json`, `road_honba.json` (và tim đường trong `assets/data/mt_khanhle.*`, `mt_honba.*`) | OpenStreetMap: QL.27C, ĐT.657K (tải 22/12/2026 qua Overpass API) | ODbL 1.0, ghi công "© OpenStreetMap contributors" (hiện ở góc màn hình khi ở khu đèo) |
| `assets/data/mt_khanhle.*`, `mt_honba.*` | Copernicus DEM GLO-30 (`tools/biome/build_mountain.py`) | © DLR e.V. 2010–2014 và © Airbus Defence and Space GmbH 2014–2018, cung cấp trong chương trình Copernicus bởi EU và ESA; được dùng và phân phối lại có ghi nguồn |

## Khu chợ đêm Đà Lạt (23/12/2026)
- Hình nhà, tim đường, công viên, bờ hồ: © OpenStreetMap contributors (ODbL) → `tools/dalat/nha_osm.json`, `assets/data/dalat_cho.bin`.
- Địa hình nền xa: Copernicus DEM GLO-30 © DLR e.V. 2010–2014, © Airbus Defence and Space GmbH 2014–2018, do EU và ESA cung cấp.
- Công trình, sạp hàng, tượng, biển hiệu: dựng bằng mã trong `src/dalat_hero.js`, `src/dalat_stalls.js`; ảnh thực địa chỉ dùng để nhìn theo, không có trong game.

## Người đi bộ, người lái xe máy (23/12/2026)

`assets/models/nguoi/` lấy từ **Microsoft Rocketbox** (https://github.com/microsoft/microsoft-rocketbox), giấy phép **MIT**, © 2020 Microsoft; toàn văn ở `assets/models/nguoi/LICENSE.txt`.
Dùng 14 người (7 nữ, 7 nam), thêm 2 người mặc áo dài ghép từ bộ này (tà và cổ áo tự dựng) và 9 động tác (đi, dạo, chạy, đứng, nhìn quanh, nói chuyện ×2, nghe, ngồi). Đã giảm lưới còn 6.400 / 2.200 / 1.000 tam giác, ghép ảnh, làm mặt nạ nhuộm áo quần, gộp còn 22 xương.
Tạo lại: `node tools/char/nguoi_rocketbox.mjs <thư mục rocketbox> <ra>` (cần `three`, `meshoptimizer` từ npm) rồi `python3 tools/char/nguoi_atlas.py <rocketbox> <ra> assets/models/nguoi`.
Nón lá, mũ lưỡi trai, mũ bảo hiểm, khẩu trang, ba lô, xe máy: tự dựng bằng code.
