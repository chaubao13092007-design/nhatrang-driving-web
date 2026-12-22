# tools/city — dựng khuôn phố Nha Trang 1:1 từ OpenStreetMap

Dữ liệu bản đồ © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), giấy phép ODbL.
Nền đất liền ngoài vùng phố: Copernicus DEM GLO-30 (© DLR / Airbus, chương trình Copernicus của EU).

## Chạy lại

```bash
pip install shapely pyproj numpy matplotlib          # (dem_land.py cần thêm: tifffile imagecodecs)
GLTFPACK="node .../gltfpack/cli.js" tools/city/rebuild_all.sh /tmp/nt_build   # dựng + mọi bước sau + nén + đóng dấu (~10 phút)
NT_GLB_DIR=/tmp/nt_build/assets/models python3 tools/city/check_roads.py      # soát mọi làn: hụt mặt đường, vật chắn, gãy bậc
python3 tools/city/plot_layers.py                    # ảnh soát 2D: tools/city/out/layers.png
# Thứ tự trong rebuild_all.sh: measure_dual → build_city → gen_real_pois → clean_houses → gen_street_signs → build_lane_graph
#   → gen_traffic_signs
#   → gen_road_signs (biển chỉ hướng, R.420/R.421) → build_walkways → extract_hero_frontages → gltfpack → stamp_versions. Các script đọc lưới CHƯA nén (NT_GLB_DIR).
python3 tools/city/dem_land.py                       # (chỉ khi cần) tạo lại data/dem_land.json.gz từ DEM
```

Mọi số ngẫu nhiên có hạt giống cố định → lần dựng nào cũng ra y hệt.

## Đầu vào

- `data/osm_nhatrang.json.gz` — OSM gộp từ 24 ô API `/api/0.6/map`, vùng lat 12.215–12.272, lon 109.178–109.215
  (≈ 4,0 × 6,3 km, từ Cầu Trần Phú xuống phía nam). Dạng `{nodes:{id:[lat,lon,tags]}, ways:{id:[[node ids],tags]}, rels:{...}}`.
- `data/dem_land.json.gz` — mặt nạ đất liền ±30 km (DEM > 0,5 m), dùng cho vùng ngoài khung phố.

## Đầu ra

| File | Nội dung |
|---|---|
| `assets/models/nt_city_<ix>_<iz>.glb` | ô 500 m: `NT_Road` (nhựa + vạch sơn cắt sẵn, COLOR_0.a = sơn), `NT_Ground` (vỉa hè, bó vỉa, dải phân cách, cỏ, cát, kè, bờ sông, cầu), `NT_Bld` (nhà thật OSM). Không có pháp tuyến (GLTFLoader/three tự đổ sáng phẳng). |
| `assets/models/nt_city_water.glb` | `NT_Water` (biển + sông hồ, toạ độ cục bộ x/bắc, xoay -90° quanh X) + `NT_FarLand` (đất liền ngoài vành theo DEM). |
| `assets/data/nt_gen_houses.bin` | nhà ống phát sinh, 24 byte/căn (định dạng ghi trong `nt_city.json → gen_houses`). Dựng lưới lúc nạp trong `src/city_nt.js`. |
| `assets/data/nt_walkways.bin` | lối đi bộ cho người (`src/features/pedestrians.js`): chuỗi điểm giữa vỉa hè, quảng trường, bãi cát + cạnh nối góc phố / qua đường trên vạch / ngang miệng hẻm. Định dạng ghi ở đầu `build_walkways.py`. |
| `assets/data/nt_city.json` | cây (OSM + hàng dừa Trần Phú + cây vỉa hè + công viên), cột đèn, đèn tín hiệu (OSM), mốc công trình (mặt bằng OSM), tên đường chính, điểm xuất phát, tuyến kiểm thử, thống kê. |

## Hệ toạ độ

1 đơn vị = 1 m, +X đông, +Z nam, +Y lên. Gốc = trọng tâm mặt bằng Tháp Trầm Hương (OSM way 232454020).
Phép chiếu Transverse Mercator k = 1 đặt tâm ở gốc (sai số tỉ lệ < 1e-7 trong vùng → dưới 1 mm).

## Quy ước cao độ

Lòng đường 0 m; vỉa hè / nền ô phố / quảng trường 0,15 m (bó vỉa đứng 0,15 m); mặt nước -0,75 m; chân kè -2 m;
bãi cát dốc ~3,5 % từ -0,35 m (chân kè) xuống -0,95 m ở mép nước rồi tiếp dưới nước. Cầu dài > 120 m (Trần Phú,
Xóm Bóng, Hà Ra…) có mặt cầu nâng: dốc 4 %, đường cong đứng 12 m, cao giữa nhịp ≤ 6 m (ƯỚC TÍNH, OSM không có cao độ).

## Đối chiếu ngoài đời (23/12/2026)

- Bề rộng lòng đường của ~30 phố đo trên ảnh vệ tinh: `ROAD_WIDTH_OVERRIDES` trong `build_city.py`; Trần Phú theo từng đoạn: `data/road_widths.json`.
- `data/node_fix.json`: nút OSM được dời (đường gom cạnh cầu vượt Ngọc Hội vẽ lọt dưới chân dốc).
- Nút giao Ngọc Hội, Cầu Xóm Bóng, Cầu Phong Châu: cao độ theo quãng đường dọc từng nhánh (`DeckNet`), cầu thẳng vẫn dùng một trục.
- Bo góc bó vỉa theo cấp đường (9 / 7,5 / 6 / 5 m, hẻm vát 3,5 m, vướng nhà thì nhỏ lại), vuốt bề rộng ở chỗ nối, đảo < 60 m² là đảo sơn.
- Trong game bấm F9 để đánh dấu chỗ đường sai (toạ độ + link Google Maps được chép sẵn).

## Quy tắc chính

- Bề rộng đường: tag `width` → `lanes` × 3,25–3,5 m → mặc định theo loại (primary 15 m / một chiều 8 m, secondary 12/7,
  tertiary 9/6, residential 6, service 4, hẻm 3–3,5 m). Đường một chiều cùng tên (Trần Phú…) tự sinh dải phân cách.
- Vỉa hè: trunk/primary 4 m, secondary 3,5, tertiary 3, residential/unclassified 2 m; hẻm/link không có.
- Nhà OSM: `height` → `building:levels` × 3,3 m (+ tầng trệt 4 m) → mặc định theo loại/diện tích.
- Nhà ống phát sinh: dọc mặt phố của các ô phố chưa có nhà, rộng 4–6 m (12 % là 7–10 m), sâu 12–20 m (thử 10, 7,5 m),
  1–8 tầng (đường chính cao hơn), chừa công viên, quảng trường, bãi cát, nước, khuôn viên trường/chùa/nhà thờ/bệnh
  viện/quân sự, nhà OSM (+1,2 m) và Tháp Trầm Hương.
