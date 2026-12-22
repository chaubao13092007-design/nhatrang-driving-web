# tools/city — dựng khuôn phố Nha Trang 1:1 từ OpenStreetMap

Dữ liệu bản đồ © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), giấy phép ODbL.
Nền đất liền ngoài vùng phố: Copernicus DEM GLO-30 (© DLR / Airbus, chương trình Copernicus của EU).

## Chạy lại

```bash
pip install shapely pyproj numpy matplotlib          # (dem_land.py cần thêm: tifffile imagecodecs)
python3 tools/city/build_city.py                     # ~45 s, dựng lại toàn bộ
python3 tools/city/build_city.py --plots && python3 tools/city/plot_layers.py   # thêm ảnh soát 2D: tools/city/out/layers.png
# Bắt buộc chạy tiếp bốn bước sau (build_city.py ghi đè nt_city.json nên mất biển tên đường, biển báo, luật tốc độ).
# Bốn script đọc lưới CHƯA nén: trỏ NT_GLB_DIR vào kết quả build_city.py trước khi nén Meshopt.
NT_GLB_DIR=<thư mục> python3 tools/city/clean_houses.py        # bỏ nhà đâm xuyên cầu vượt
NT_GLB_DIR=<thư mục> python3 tools/city/gen_street_signs.py    # biển tên đường
NT_GLB_DIR=<thư mục> python3 tools/city/build_lane_graph.py    # làn đường cho xe AI + trụ đèn tín hiệu từng hướng
NT_GLB_DIR=<thư mục> python3 tools/city/gen_traffic_signs.py   # biển báo + tốc độ tối đa
NT_GLB_DIR=<thư mục> python3 tools/city/build_walkways.py     # lối đi bộ + chỗ qua đường → assets/data/nt_walkways.bin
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

## Quy tắc chính

- Bề rộng đường: tag `width` → `lanes` × 3,25–3,5 m → mặc định theo loại (primary 15 m / một chiều 8 m, secondary 12/7,
  tertiary 9/6, residential 6, service 4, hẻm 3–3,5 m). Đường một chiều cùng tên (Trần Phú…) tự sinh dải phân cách.
- Vỉa hè: trunk/primary 4 m, secondary 3,5, tertiary 3, residential/unclassified 2 m; hẻm/link không có.
- Nhà OSM: `height` → `building:levels` × 3,3 m (+ tầng trệt 4 m) → mặc định theo loại/diện tích.
- Nhà ống phát sinh: dọc mặt phố của các ô phố chưa có nhà, rộng 4–6 m (12 % là 7–10 m), sâu 12–20 m (thử 10, 7,5 m),
  1–8 tầng (đường chính cao hơn), chừa công viên, quảng trường, bãi cát, nước, khuôn viên trường/chùa/nhà thờ/bệnh
  viện/quân sự, nhà OSM (+1,2 m) và Tháp Trầm Hương.
