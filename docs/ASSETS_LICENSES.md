# Sổ nguồn gốc & giấy phép tài sản (ASSETS_LICENSES)

> Tạo ở Phase 0.5 (MASTER_PLAN v3.1, Quy tắc 8). **Mọi tài sản bên ngoài thêm vào repo phải có một dòng ở đây trước khi merge vào `main`.**
> Chỉ nhận giấy phép cho phép phân phối lại: CC0, CC-BY (ghi công đầy đủ), MIT/Apache/BSD cho code, ODbL cho dữ liệu OSM.
> Bản công khai không dùng tên thương hiệu / logo thật của hãng xe, hãng taxi, cửa hàng.
>
> Cột **Trạng thái**: `OK` = đã rõ nguồn & giấy phép · `CẦN XÁC NHẬN` = chủ dự án ghi lại nguồn gốc (Phase 0.5 không đoán).

## 1. Thư viện chạy trong trình duyệt (`vendor/`)

| Tệp | Nguồn | Giấy phép | Trạng thái |
| :-- | :-- | :-- | :-- |
| `vendor/three.module.js`, `vendor/addons/**` (GLTFLoader, KTX2Loader, Sky, BufferGeometryUtils, WorkerPool, ColorSpaces…) | three.js r170 — github.com/mrdoob/three.js | MIT | OK |
| `vendor/addons/libs/meshopt_decoder.module.js` | meshoptimizer — github.com/zeux/meshoptimizer | MIT | OK |
| `vendor/addons/libs/basis/basis_transcoder.{js,wasm}` | Basis Universal — github.com/BinomialLLC/basis_universal | Apache-2.0 | OK |
| `vendor/addons/libs/ktx-parse.module.js` | ktx-parse — github.com/donmccurdy/KTX-Parse | MIT | OK |
| `vendor/addons/libs/zstddec.module.js` | zstddec — github.com/donmccurdy/zstddec | MIT (zstd: BSD) | OK |
| `vendor/rapier.es.js`, `vendor/rapier_wasm3d_bg.wasm` | Rapier3D compat — github.com/dimforge/rapier.js | Apache-2.0 | OK |

## 2. Dữ liệu bản đồ

| Tệp | Nguồn | Giấy phép | Trạng thái |
| :-- | :-- | :-- | :-- |
| `assets/models/nt_city_*.glb`, `assets/models/nt_city_water.glb`, `assets/data/nt_city.json`, `assets/data/nt_gen_houses.bin`, `assets/data/nt_real_pois.json`, `assets/data/nt_hero_facades.json`, `assets/data/nt_speed_limits.json` (Phase 8), `assets/textures/NT_ZoneMask.png` | Sinh offline từ © OpenStreetMap contributors bằng `tools/city/*.py` | ODbL 1.0 — đã ghi công trong `index.html` (màn hình tải + góc dưới phải) | OK |
| Mặt biển P.127 (`src/vn_signage.js`, vẽ bằng canvas lúc chạy) | Theo hình mẫu QCVN 41:2024/BGTVT (quy chuẩn nhà nước, không phải thương hiệu); tốc độ mặc định theo Thông tư 38/2024/TT-BGTVT | Văn bản quy phạm pháp luật — không thuộc đối tượng bảo hộ quyền tác giả | OK |
| Mặt nạ đất liền / độ cao quanh vịnh (`tools/city/dem_land.py`) | Copernicus DEM GLO-30 © DLR e.V. 2010-2014 và © Airbus Defence and Space GmbH 2014-2018, chương trình Copernicus của EU | Giấy phép Copernicus DEM (dùng tự do, phải ghi nguồn) | OK — nên thêm dòng ghi nguồn này vào màn hình tải cạnh dòng OSM |

## 3. Mô hình 3D

| Tệp | Nguồn | Giấy phép | Trạng thái |
| :-- | :-- | :-- | :-- |
| `assets/models/tram_huong.glb` | Tự dựng bằng `tools/city/build_tramhuong.py` (Blender) | Của dự án | OK |
| `assets/models/longson_buddha.glb` | Tự dựng bằng `tools/city/build_buddha.py` | Của dự án | OK |
| `assets/models/nt_shop_kit.glb` | Tự dựng bằng `tools/city/build_shop_kit.py` | Của dự án | OK |
| `assets/models/nt_traffic_kit.glb` | Tự dựng bằng `tools/city/build_traffic_kit.py` | Của dự án | OK — lưu ý Quy tắc 8: tên/logo hãng taxi thật trên bản công khai |
| `assets/models/player_char.glb` | Tự dựng bằng `tools/char/build_character.py` | Của dự án | OK |
| `assets/models/vios_15emt.glb` | Chưa ghi nguồn trong repo | ? | CẦN XÁC NHẬN (mô hình gốc lấy từ đâu, giấy phép gì; Quy tắc 8 về tên/logo Toyota trên bản công khai) |
| `assets/models/nt_vista.glb`, `assets/models/nt_plants.glb` | Chưa ghi nguồn trong repo | ? | CẦN XÁC NHẬN |

## 4. Texture

| Tệp | Nguồn | Giấy phép | Trạng thái |
| :-- | :-- | :-- | :-- |
| `assets/textures/TP_Asphalt_{Color,Normal,Rough}.ktx2` | Chưa ghi nguồn trong repo | ? | CẦN XÁC NHẬN |
| `assets/textures/Plaza24_Color.ktx2` | Chưa ghi nguồn trong repo | ? | CẦN XÁC NHẬN |
| `assets/textures/NT_Shops_{Color,Normal,Rough,Emissive}.ktx2` | `tools/city/build_shop_pbr.py` | Của dự án (nếu không dùng ảnh ngoài) | CẦN XÁC NHẬN |
| `assets/textures/NT_Foam_v0.ktx2`, `assets/textures/Flag_VN.png` | Chưa ghi nguồn trong repo | ? | CẦN XÁC NHẬN |

## 5. Âm thanh

Toàn bộ âm thanh xe, mưa, sấm, phố là tổng hợp thủ tục bằng Web Audio (`src/audio.js`, `src/engine-worklet.js`), không dùng bản ghi âm ngoài. OK.

## Cách thêm dòng mới

```
| `assets/textures/Ten_File.ktx2` | ambientCG — https://ambientcg.com/view?id=... (tải ngày 2027-01-05) | CC0 1.0 | OK |
```
