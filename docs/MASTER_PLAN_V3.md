# KẾ HOẠCH TỔNG THỂ CHUYÊN SÂU (MASTER ENGINEERING BLUEPRINT) — v3.1 (BẢN CHỐT ĐỐI CHIẾU HAI CHIỀU)
## Nâng Cấp `nhatrang-driving-web` Đạt Đẳng Cấp **Cảm Giác Lái & Cockpit ETS2** × **Đồ Họa Ảnh Chụp Forza Horizon 6** — 100% Web Game

> **Phiên bản v3.1 (21/12/2026) — Đã đối chiếu chéo hai chiều (Claude ↔ Gemini) trên commit `7952bf5` và môi trường máy Windows thật.**
> Bản v3.1 là tài liệu chuẩn duy nhất (Single Source of Truth) hợp nhất toàn bộ điểm đúng của v2, 9 kiểm chứng mã nguồn của v3, và **4 lỗi vừa được Claude phát hiện ngược + 2 chi tiết đa xe trong `gamepad.js:929-935`** (sửa trùng phím `G`/`F6`, giữ nguyên hệ thống rung `updateHaptics()` sẵn có và chỉ nối thêm bề mặt + tổng quát RWD/9000 RPM, áp mặc định tốc độ Thông tư 38/2024/TT-BGTVT, thêm 3 điều kiện cho `surface_physics.js`).

> [!IMPORTANT]
> **Ràng buộc cốt lõi đã chốt (mọi Agent bắt buộc tuân thủ):**
> - **100% Web Game thuần trình duyệt** (GitHub Pages / static HTTP, ES Modules + WebAssembly). **KHÔNG** chuyển sang Unity/Unreal/Native, **KHÔNG** cần backend khi chơi.
> - **Nền móng hiện có:** `C:\Users\chaub\.gemini\antigravity\scratch\nhatrang-driving-web` (baseline `7952bf5` — `aaa4`: Three.js r170 `WebGLRenderer`, Rapier3D WASM 120 Hz, OSM Nha Trang 1:1 `BBOX 12.215–12.272, 109.160–109.215`, Đèo Khánh Lê, Đà Lạt, Hà Nội, Blender 5.3, Deno + Playwright).
> - **Thứ tự ưu tiên tuyệt đối:** **(1) Cảm giác lái xe chân thật nhất có thể** → **(2) Cảnh quan Nha Trang & núi rừng đẹp như ảnh chụp**. Mọi tính năng phụ xếp sau hai mục này.
> - **Thiết bị mục tiêu:** PC/laptop, Chrome/Edge trên Windows. **Tay cầm (gamepad) là thiết bị điều khiển chính**; vô lăng là hỗ trợ thêm. Điện thoại **không** phải mục tiêu.
> - **Phạm vi đã loại bỏ vĩnh viễn:** **Không** có hư hại xe khi va chạm; **không** có sân sa hình / chấm điểm CHÍP (Phase 5 để trống vĩnh viễn).
> - **Cấu trúc Multi-Agent:** Phase `0 → 0.5 → 1 → 2 → 3 → 4 → 6 → 7 → 8 → 9 → 10 → 11` (+ `3B` và `12` tùy chọn). Mỗi Phase kèm ranh giới file, thiết kế kỹ thuật, tiêu chí nghiệm thu và **Prompt copy-paste**.

---

## BẢN VÁ v3.2 (22/12/2026) — ƯU TIÊN HƠN MỌI NỘI DUNG PHÍA DƯỚI NẾU MÂU THUẪN

1. **Tên thương hiệu thật được GIỮ NGUYÊN** (khách sạn, cửa hàng, địa điểm có thật ở Nha Trang) — chủ dự án quyết định 22/12/2026. Bỏ yêu cầu "tên hư cấu" ở Phase 8 và quy tắc 8 đối với công trình/cửa hàng.
2. **Độ cao mặt đường (thêm vào Phase 8):** đường phố Nha Trang đang phẳng `y = 0`. Phase 8 phải thêm cao độ từ Copernicus DEM (làm mượt, dốc hợp lý) và độ dốc ngang thoát nước ~1,5–2 %; mặt đường, vỉa hè, nhà, cây, va chạm cùng dùng một hàm cao độ.
3. **Worktree riêng cho từng Agent:** không Agent nào làm việc chung một thư mục. Dùng `git worktree add ../<tên-nhánh> -b <nhánh> origin/main`.
4. **Đo GPU theo từng pass:** `run_gpu.ts` và `PerfPanel` dùng `EXT_disjoint_timer_query_webgl2` để ra ms từng pass; ngân sách ms ở mục 4.1 nghiệm thu bằng số này, không suy từ FPS.
5. **Độ phân giải thật:** ngân sách 4.1 tính ở 1920×1080. Mỗi lần đo phải ghi kích thước drawing buffer thật (màn hình máy chủ dự án có thể là 2880×1800) và quy về cùng số điểm ảnh khi so sánh.
6. **GTAO không chạy ở `Vừa`** (đúng bảng 4.1), chỉ từ `Cao` trở lên.
7. **Prepass Phase 1 phải giữ alpha-test và biến dạng đỉnh** (lá cây, gió, người đi bộ GPU, instancing); nếu không, AO/SSR sẽ thấy tấm lá hình vuông và TAA để lại bóng ma.
8. **Phase 3 tách đôi:** 3-A mặt đường + cảm giác lái (làm trước), 3-S siêu xe + sơn (làm sau cùng của Đợt 4).
9. **Giấy phép:** `docs/ASSETS_LICENSES.md` phải ghi cả nguồn 2 model Sketchfab ghép thành Vios (chủ dự án cung cấp link).

### Nhật ký thực hiện (cập nhật 22/12/2026)

- **0.5 và 3-A: xong.** Tính năng mới: 1 tệp trong `src/features/` + 1 dòng import; phím: `src/core/keymap.js`; sau khi sửa chạy `python tools/stamp_versions.py`.
- **Giai đoạn 1: xong phần chính, khác kế hoạch ở 3 chỗ:**
  - Không có lượt prepass/velocity riêng. GTAO và TAA dùng thẳng độ sâu của lượt vẽ chính (pháp tuyến dựng lại từ độ sâu); xe người chơi dời điểm ảnh theo hộp bao → bớt hẳn 1 lượt vẽ cảnh.
  - Chưa nâng three.js khỏi r170: không có tính năng nào đang cần, mà nhiều shader phụ thuộc bản này.
  - TAA bật từ `Vừa` trở lên (thay SMAA). Vật trong suốt bay nhanh phải gọi `markReactive()` trong `src/taa_pass.js`.
- **Giai đoạn 2: xong phần chính.** `src/csm_shadows.js` (bóng 1–3 tầng + PCSS; bộ số ở `graphics.js`), `src/env_probe.js` + `src/features/car_probe.js` (phản chiếu quanh xe, từ `Cao`), AgX + phơi sáng tự động trong `src/postfx.js`, thời tiết `overcast` và mây che nắng trong `src/weather.js`. Bỏ LUT 3D (chỉnh màu sẵn có đủ dùng) và contact shadow màn hình (PCSS tầng 0 đã sát gầm).
- **Giai đoạn 8 (22/12):** mỗi căn trong ~93 nghìn nhà ống có mặt tiền riêng (`src/house_facades.js`, chi tiết 3D dựng dần quanh xe, bán kính 80–230 m theo mức đồ hoạ); 655 biển báo suy từ OSM (`tools/city/gen_traffic_signs.py`, `src/traffic_signs.js`); khôi phục 1.192 biển tên đường bị mất khi dựng lại phố; tốc độ tối đa + cảnh báo ngược chiều (`src/features/speed_limit.js`); vết vá, nứt, dầu, vệt phanh (`src/road_decals.js`); cỏ mới; bỏ 106 căn đâm xuyên cầu vượt. Chưa làm: bó vỉa vát, dốc ngang thoát nước.
- **Giai đoạn 4 (22/12):** `src/windshield.js` (nước trên kính, chạy sau TAA; mặt kính là đa thức khớp lưới mô hình), `src/features/wipers.js` (X), `infotainment.js` (F2), `seat_mirror.js` (F4), `cockpit_rig.js` (cần số, bàn đạp, phanh tay); tách chi tiết khỏi lưới gộp bằng `src/core/mesh_parts.js`. Hai ảnh của composer giờ có độ sâu riêng: pass đọc `taa.sceneDepth` không được vẽ vào ảnh giữ nó, và không được xoá độ sâu. Chưa làm: tay người lái nắm vô lăng, gương cầu lồi phụ.
- **Giai đoạn 9 (22/12), phần xe cộ:** đồ thị làn dựng từ dữ liệu OSM (`tools/city/build_lane_graph.py` → `nt_lane_graph.json`); mô phỏng `src/lane_sim.js` (không dính three.js, thử bằng `node test/traffic_sim.mjs x z giây`): giữ khoảng cách IDM, xe máy luồn và dồn đầu vạch, nhường đường ở ngã tư, đèn 3 màu có số đếm lùi thật theo từng cột (`src/core/signals.js`, `src/signal_lights.js`); hình xe `src/vehicles_ai.js` (6 loại xe + xe máy có người lái, đèn hậu, xi-nhan, vệt đèn pha trên đường); nối vào game ở `src/traffic_nt.js` + `src/features/traffic.js`. Hộp va chạm của xe khác là loại động học: không bao giờ bật khi đang chồng lên xe người chơi (sẽ hất văng). `src/core/road_area.js` tra điểm có nằm trên lòng đường không, dùng để dọn đồ đạc đặt lấn đường.
- **Giai đoạn 9 (22/12), phần người đi bộ:** lưới người + hoạt ảnh xương dựng bằng code (`src/people_nt.js`), lối đi vỉa hè/quảng trường/bãi cát (`tools/city/build_walkways.py` → `nt_walkways.bin`), hành vi ở `src/features/pedestrians.js` (đi, đứng nói chuyện, chờ đèn rồi qua vạch, né xe người chơi); `ctx.crowd.crossers` để xe cộ nhường. Xe AI không bao giờ tự lăn vào xe người chơi (`boxHit` trong `lane_sim.js`); chỗ đáp được dọn trước mỗi lần `car.teleport`. Chưa làm: người qua đường ở ngã tư không có vạch, vỉa hè còn đứt đoạn vài chỗ, gương xe không thấy người.
- **Giai đoạn 10 (22/12), phần âm thanh:** `src/audio_reverb.js` (tia vật lý đo khoảng cách tới tường, cột, xe đỗ → tiếng dội trễ đúng 2d/343 m/s từng bên; vang phố hẹp và gầm cầu), `src/audio_traffic.js` (7 giọng xe gần nhất, hoà âm theo loại máy, vòng tua theo tốc độ và ga, Doppler), `src/features/soundscape.js` (chim, dế, còi tàu gần Ga, thanh âm lượng), `src/features/windows.js` (phím Y, kính trượt thật). Mọi tiếng của thế giới đổ vào `audio.worldBus`; phát tiếng tại một chỗ bằng `ctx.sound.playAt(buf, x, z, to)`. Đồ thị âm thanh chỉ dựng sau thao tác đầu tiên → dùng `audio.whenBuilt(fn)`. Chưa làm: tiếng máy siêu xe (đợi giai đoạn 3-S), lá khô / sỏi rừng (đợi 6A).
- **Giai đoạn 10 (22/12), phần tay cầm:** mọi hằng số cần/cò nằm trong `PAD` (`src/gamepad.js`), bảng chỉnh `src/features/gamepad_settings.js` (lưu `nt_gamepad`); rung cát và vũng nước từng bên bánh; giữ View + D-pad ↑/↓ = gạt mưa / kính; vô lăng cơ bản (dò trục, 270–900°, chưa phản lực, chưa thử trên thiết bị thật).
- **Giai đoạn 6A (22/12):** đèo cũ ~1 km vẽ tay được thay bằng khu đèo riêng dựng từ **độ cao vệ tinh thật** (Copernicus 30 m, 1:1, `tools/biome/build_mountain.py khanhle` → `mt_khanhle.bin/.json`): đường **QL.27C thật theo OpenStreetMap** (`tools/biome/data/road_khanhle.json`), 16,8 km, cao 188→1.067 m, dốc TB 5,2 %, lớn nhất 10 %, bán kính cua nhỏ nhất 27 m, 5 cua tay áo. Đã lấy sẵn tuyến Hòn Bà ĐT.657K cho 6B: `tools/biome/data/road_honba.json`. `src/mountain_field.js` (cao độ, đào/đắp, không dính three.js), `src/mountain.js` (địa hình cây tứ phân, đường, rãnh, hộ lan, va chạm nạp dần), `src/mountain_materials.js`, `src/mountain_props.js` (biển QCVN, gương cầu, đá), `src/forest_kit.js` + `src/forest_field.js` (8 loài cây, 3 mức chi tiết + ảnh xa, tầng thấp rạp theo bánh xe), ảnh đất `tools/biome/bake_forest_pbr.py`, nối vào game ở `src/features/mountain.js`. Khu khác (6B Hòn Bà): thêm 1 mục vào `SITES`. Chưa làm: xe cộ trên đèo, gương xe thấy rừng, hạt lá/bùn bắn sau lốp, POM.
- **Giai đoạn 7 (22/12):** `src/light_grid_2d.js` (lưới 16×16 ô × 15 m, 8 đèn/ô, vá thẳng vào shader chung nên MỌI vật liệu có đèn đều nhận; nguồn đèn gom ở `src/features/lights.js`), `src/ssr_pass.js` (phản chiếu mặt đường ướt nửa độ phân giải; mặt đường ghi độ bóng nước vào alpha = 2 + r bằng `writeReflectivity()`, không cần ảnh pháp tuyến), `src/volumetrics.js` (tia nắng đọc ảnh bóng CSM, quầng đèn từ lưới đèn, chùm đèn pha, sương thung lũng ở đèo), `src/atmosphere_pass.js` (ghép cả hai trước TAA, vẽ ra ảnh riêng rồi gán `taa.input`), số liệu theo giờ/thời tiết ở `src/features/atmosphere.js`. SSR thay gương phẳng `road_reflection.js` từ mức Vừa trở lên. Mây khối 3D chỉ ở Siêu thực (`src/volumetric_clouds.js`, raymarch vào ảnh vòm trời, 1/16 mỗi khung). Vật liệu trong xe có `LG_CABIN` để nóc xe che đèn. Số bước vòng lặp trong shader để ở uniform, không để hằng số (D3D bung vòng lặp).
- **Giảm việc CPU (22/12):** `src/core/static_group.js` (vật đứng yên bỏ qua `force`; thêm vật bằng `add()` thì tự dò lại), `src/core/merge_solid.js` (gộp vật đặc một màu, thông số vẫn đọc từ vật liệu gốc mỗi khung), `src/core/shadow_proxy.js` (bóng xe/tháp gộp lưới), `src/core/render_tweaks.js`; đất xa gộp 3×3 ô. Số đo: `test/perf/rtx4060_1440x812_gd7.md`.
- **Giai đoạn 3-S (22/12):** siêu xe `supercar_gt` "GT Flat-6": thông số `src/vehicles_db.js`, mô hình + sơn `tools/vehicles/prepare_supercar.py` → `supercar_gt.glb`, `src/car_materials.js` (thân V12 Goblin + vô lăng CarConcept, đều CC BY 4.0, ghi công trong bảng chọn xe; bản thân đẹp hơn thay ngày 22/12), tiếng máy `src/audio_flat6.js` (AudioWorklet), đổi xe + màu sơn ở `src/features/garage.js` (Tab), đồng hồ `src/gt_cluster.js`; màn hình giữa dùng chung `infotainment.js`. Phép thử vật lý: `node test/vehicle_physics.mjs`. Chưa làm: kính ướt/gạt mưa và hạ kính của GT, chọn xe bằng tay cầm, bùn bám thân.
- **Sửa đường (23/12):** bề rộng ~30 phố đo theo ảnh vệ tinh, Trần Phú theo từng đoạn, nút giao Ngọc Hội dựng lại thành vòng xuyến trên cao, bo góc ngã tư, vuốt bề rộng chỗ nối, lề bộ hành cầu Trần Phú, xe AI không còn nhảy lên mặt cầu khi chui gầm. Dựng lại bằng `tools/city/rebuild_all.sh`, soát mọi làn bằng `tools/city/check_roads.py`. Phím F9 trong game đánh dấu chỗ sai (`src/features/mark_spot.js`).
- **Giai đoạn 6B (23/12): Hòn Bà.** Không chỉ đoạn mẫu 3–5 km mà cả đường **ĐT.657K thật theo OSM, 23,4 km**, từ 94 m lên 1.558 m (Copernicus 30 m, 1:1), dốc tới 12 %, cua tay áo bán kính 10 m, mặt nhựa hẹp 6 m không vạch: `tools/biome/build_mountain.py honba` → `mt_honba.bin/.json`. Chỉ nạp khi đi tới (phím 7, `world.loadHonBa()`), dùng chung lớp `Mountain`/`MountainField` (`world.mountains`, `map.mountain` = khu đang đứng). Rừng mây trên 1.000 m, tầng mây vắt ngang sườn núi (`src/features/atmosphere.js`), sân đỉnh núi + nhà làm việc của bác sĩ Yersin dựng theo ảnh (`src/landmark_honba.js`). Lái thử cả tuyến không cần trình duyệt: `node test/mountain_drive.mjs honba 34 [down]`.
- **Xe thứ ba `gt_v8` (22/12):** coupe máy trước V8 tăng áp kép; `tools/vehicles/prepare_gtv8.py` → `gt_v8.glb` (cùng bộ nút GT_* nên dùng chung `car_materials.js`), thông số `GTV8_CONFIG` trong `src/vehicles_db.js`, tiếng `src/audio_v8.js`, bảng màu `GTV8_PAINTS`. Thêm xe mới = 1 spec trong `VEHICLES` (khoá `engineSound`, `paints`, `mirrorClip`). Thử vật lý: `node test/vehicle_physics.mjs --car gt_v8`. Kính ướt, gạt mưa, hạ kính: `GlassSurface.fit` trong `src/windshield.js` tự khớp mặt kính từng xe, khai trong `RACE` ở `src/features/wipers.js`.
- **Mặt đường + âm thanh (23/12, nhánh feat/surface):** xe AI nháy pha thật khi bị chắn; khe co giãn ở 2 đầu cầu cao (`src/features/expansion_joints.js`, dữ liệu không có nhịp giữa nên chỉ làm 2 đầu); lề đá dăm trên đèo gồ ghề ±40 mm xét từng bánh (`Mountain.groundKind`); tiếng sỏi, đá văng gầm, lá khô, gió và ve rừng, vang rừng / biển. Thử: `node test/surface_feel.mjs`. Chưa làm: gờ giảm tốc (OSM trong repo không có gờ nào, chỉ có `choker`).
- **Giai đoạn 11 (23/12):** tua lại (giữ Backspace; tay cầm giữ View + D-pad →) và xem lại (F8; tay cầm chạm View + D-pad →) 60 giây: `src/features/replay.js`; chụp ảnh (O) `src/features/photo_mode.js` + `src/photo_dof.js` (tiêu cự, khẩu, màn trập, PNG 4K ghép 3×3 ô), mở được ngay trong lúc xem lại; 9 kịch bản kiểm chứng `test/visual/scenarios/golden-*.json` (cách chụp ảnh chuẩn trên máy có GPU: `test/visual/README.md`, **chưa chụp**); bài kiểm tự động mỗi lần đẩy mã `.github/workflows/kiem-tra.yml`. Xem lại không ghi xe AI, thời tiết, vệt lốp.
- **Xe trên đèo (23/12):** `src/lane_rural.js` (`RuralSim` kế thừa `LaneSim`), `ctx.map.traffic` = bên đang chạy (`null` khi đua tính giờ). Thử: `node test/mountain_traffic.mjs`.
- **Vỏ xe và rừng (23/12):** bùn đất + giọt mưa bám vỏ mọi xe `src/features/body_dirt.js` (nút Rửa xe ở bảng Tab), lá và sỏi văng `src/features/forest_debris.js`, rừng trong gương (lớp `LAYER_MIRROR`), đất rừng lồi lõm theo góc nhìn (`mtLayer`), màu đèn đậm không bị cháy hồng (`postfx.js`). Chọn xe bằng tay cầm: View + D-pad ←.
- **Khe cửa Vios (23/12):** `src/vios_panels.js` (rãnh đo từ lưới, vẽ trong shader sơn; nhựa cabin lòi ra vỏ được đẩy vào).
- **Xe AI trong nút giao (23/12):** `lane_sim.js` giữ vệt thân xe theo đường sắp đi, xếp thứ tự qua nút để phá vòng chờ, không còn xe đi xuyên nhau có chủ ý. Đo 11 nút × 3 hạt × 300 s: cặp ô tô chồng 126 → 39 → 6, cặp có xe máy 1.647 → 455 → 63, tốc độ trung bình giữ nguyên. Còn lại: 6 cặp ô tô, vài xe đứng quá 90 s (nút -580,-484 và -22,200), nút -627,-790 giảm ~11 % lưu lượng.
- **Chợ đêm Đà Lạt (23/12):** bỏ khu Đà Lạt cũ, dựng lại 1:1 đúng khu chợ theo mặt bằng OSM và ảnh thật (vòng xoay + tượng, nhà Chợ Đà Lạt, Nguyễn Thị Minh Khai, cầu thang lớn, cầu bộ hành, Khu Hòa Bình, Phan Bội Châu, Lê Thị Hồng Gấm, Lê Đại Hành, bờ hồ). Dữ liệu: `tools/dalat/build_dalat.py` → `assets/data/dalat_cho.bin`; mã: `src/dalat_market.js` (nền, đường, nhà, va chạm), `src/dalat_hero.js` (công trình chính), `src/dalat_stalls.js` (351 sạp, ~2.000 người, vẽ tối đa 300 người gần nhất, xe đỗ), `src/features/dalat.js` (nạp khi đi tới, phím 3, tự chuyển sang đêm). Sạp chỉ bày ban đêm. Nối với đỉnh đèo Khánh Lê qua đầu đông đường Trần Quốc Toản. Xe AI: `src/dalat_lanes.js` (đồ thị làn dựng trong bộ nhớ, hai vòng xoay một chiều, phố bị rào thì xe không vào), thử bằng `node test/dalat_traffic.mjs 300`. Mặt hồ `matHo()` soi đèn phố ban đêm.
- **Đo trên RTX 4060 Laptop, 120 Hz, cửa sổ 1440×812 ×2 (23/12, bản 4f72175):** FPS trung bình theo cảnh: Thấp 117–120, Vừa 120, Cao 101–118 (GPU 7,8–9,3 ms), Siêu thực 44–68 (GPU 14–22 ms). Xe chạy 50 km/h ở mức Cao: khoang lái trên đèo 17 % khung lệch nhịp vì GPU vượt 8,3 ms của màn hình 120 Hz → thêm `src/frame_pacer.js` (nhịp đều ~60, nút trong Tiện ích), đo lại còn 0 %.
- **Lao khỏi đường núi:** `node test/mountain_offroad.mjs honba|khanhle` (96 lần, 0 lần xuyên đất).
- **Gương cầu lồi (23/12):** hai gương nhỏ dán góc dưới phía ngoài gương cửa Vios (`src/mirrors.js`, `_renderSpot`: góc ~94°, vẽ luân phiên mỗi 3 khung; F4 để tắt; mức Thấp không có). Không làm tay người lái (chủ dự án chốt).
- **Bóng tiếp xúc (23/12):** đã thử bóng tiếp xúc theo ảnh độ sâu (screen-space) rồi **bỏ**: ảnh bóng nhiều tầng đã phủ hết chân xe, lớp thêm chỉ đẻ ra bóng giả ở mép vạch sơn. Thay vào đó bóng gầm xe AI đậm ra tới sát lốp (`makeContactShadow` trong `vehicles_ai.js`).
- **Biển báo bổ sung (23/12):** 183 biển chỉ hướng, R.420/R.421, P.125/DP.133 trên đèo, 132 ram dốc vỉa hè: `tools/city/gen_road_signs.py`. Vị trí suy từ dữ liệu OSM, không phải khảo sát.
- **Quyết định không làm:** dốc ngang thoát nước và bó vỉa dựng hình (phải dựng lại cả lưới phố, lợi ích nhìn thấy nhỏ), gờ giảm tốc (không có dữ liệu thật), Giai đoạn 12 WebGPU (phải viết lại mọi shader, chỉ nên làm khi đo được trên máy có card).
- Sau `build_city.py` phải chạy lại `clean_houses.py`, `gen_street_signs.py`, `gen_traffic_signs.py` (xem `tools/city/README.md`).
- **Bỏ việc nâng cao độ cả phố ở Giai đoạn 8** (thay mục 2 của bản vá v3.2): đo từ Copernicus DEM, các trục chính trung tâm dốc dưới ~1 %, phần nhấp nhô còn lại chủ yếu là mái nhà trong dữ liệu 30 m. Chỉ giữ dốc ngang thoát nước.
- Shader lấy mẫu trong vòng lặp phải dùng `textureLod`/`texelFetch` (trình biên dịch D3D trên Windows bung vòng lặp có đạo hàm, rất chậm).
- Số đo toàn màn hình trên 780M sau giai đoạn 2: `test/perf/igpu_780m_1440x812_gd2.json` (Vừa 70–77 FPS; mục đầu tiên bị sai do thẻ trình duyệt bị ẩn giữa chừng).
- `sw.js` lưu tệp game trên máy người chơi theo `?v=`; thư mục `vendor/` không có `?v=` nên đổi thư viện thì phải tăng số `CACHE`.
- Shader dùng `gl_FragCoord` phải chia cho `postfx.mainSize`, không dùng cỡ màn hình.
- Số đo mốc: `test/perf/baseline_igpu_780m_nho.json` (card tích hợp Radeon 780M, cửa sổ nhỏ).

**Thứ tự thực hiện chốt:** sửa đèn pha + GTAO → 0.5 → 3-A → 1 → 2 → 8 (kèm cao độ) → 4 → 9 → 10 → 6A → 7 → 3-S → 6B → 11.
- **Đợt soi độ thật + so Forza Horizon (chiều 23/12):** 2 agent chấm từ ảnh chụp thật trên RTX 4060.
  - Lỗi nặng: lần đầu tới đèo / Hòn Bà đứng hình 47–64 s (`features/mountain.js` tính cực đại trong vòng lặp điểm ảnh) → còn 1,5–1,8 s.
  - Độ thật: hạt nhựa phố 1–2 cm (`UV_SCALE` 0,42), bóng râm bớt xanh, kính trong `src/clear_glass.js`, trời quang thì đường khô, mưa ướt đều cả vỉa hè, trời đêm, đèn hậu, camera sau theo hướng + độ dốc đường.
  - Gần 3A: `src/motion_blur.js` (nút 💨 trong Tiện ích), bloom xét kênh màu mạnh nhất, mây mép xù, luống phân cách liền mạch, `src/features/street_dress.js` (đồ trước cửa nhà, cột điện + dây ở phố cũ), chân tường bẩn.
  - CHƯA ĐO: FPS sau đợt này trên máy thật (máy mất kết nối). Chưa làm: thẻ kết quả nhiệm vụ, tiền có chỗ tiêu, % đường đã khám phá; Đà Lạt còn đồ chơi.

- **Tối 23/12 — bốn việc nối tiếp:**
  - Chợ Đầm: `src/cho_dam.js` dựng theo ảnh chụp thẳng (tỉ lệ 0,36 m mỗi điểm ảnh, công thức `P(px, py)` ở đầu tệp); sạp và người dùng chung `src/sap_cho.js`. Sân chợ bỏ nhà sinh tự động bằng `SAN_CHO_DAM` trong `city_nt.js`. Phím 8.
  - Trần Phú về đêm: `src/bien_dem.js` (5 quán hải sản, 13 xe đồ ăn, 11 cột đèn rọi bãi, thuyền câu). Vệt đèn trên nước: `matDem()` / `vetDen()` trong `src/textures.js`, chỉ chạy khi `uNight > 0,5`.
  - Sự nghiệp: `src/features/career.js` (bảng kết quả, cuốc taxi ngẫu nhiên đi theo lưới làn đường, mua và nâng cấp xe, bản đồ khám phá; phím 0). Dữ liệu: `nt_career_v1`, `nt_kham_pha_v1`. Nâng cấp chỉ thay `car.C`, bản gốc trong `vehicles_db.js` không đổi.
  - Biển số xe AI ở Đà Lạt đầu 49 (`setPlateProvince`).
  - Đo trên RTX 4060 (19:25, Chrome 1440×812 ×2, bản 138a65b4), FPS trung bình: Vừa 105–120 (GPU 5,6–8,6 ms), Cao 93–120 (GPU 7,6–10 ms), Siêu thực 50–62, riêng Đà Lạt đêm 37 (GPU 26 ms). Chạy 58 km/h dọc Trần Phú ban đêm 24 giây ở mức Vừa: không khung nào quá 28 ms.

- **Tối 23/12 — hệ ánh sáng mới (thay trời Preetham, GTAO):**
  - `src/bau_troi.js`: một hàm `troiMau(hướng)` cho vòm trời, ảnh phản chiếu, mặt biển, kính nhà, mù xa. Đổi màu theo giờ ở bảng `TROI`, nắng ở `TIME_PRESETS` (world.js), tông phim ở `PROFILES` (postfx.js).
  - `src/ssgi.js`: ánh sáng dội + che khuất theo ảnh màn hình (visibility bitmask, nửa độ phân giải), ghép trong `atmosphere_pass.js`. Mức: Vừa 1 tia × 5 bước, Cao 2 × 7, Siêu thực 3 × 9.
  - Mù xa tính ở hậu kỳ theo hướng nắng; `beginMain()` tắt sương của vật liệu trong lượt vẽ chính (gương, ảnh phản chiếu vẫn dùng sương cũ). Ban đêm vẫn sương cũ.
  - Tia nắng: 18 bước về phía mặt trời trong `atmosphere_pass.js` (`tia` trong `features/atmosphere.js`).
  - Cao / Siêu thực: ảnh môi trường chụp quanh xe (`env_probe.js`) làm `scene.environment` ban ngày. Mây 3D bật cả ở mức Cao.
  - `src/features/chi_tiet.js`: loang màu, vệt mưa, mạch ghép cho vật liệu một màu.

---

## PHẦN 0. TỔNG HỢP LỊCH SỬ RÀ SOÁT (v1 → v2 → v3)

### 0.1. Những điểm sửa xuất sắc từ v2 được giữ nguyên hoàn toàn
- Giữ `WebGLRenderer + GLSL` suốt Phase 1–11, tách chuyển đổi `WebGPURenderer + TSL` sang **Phase 12** độc lập (tránh viết đôi toàn bộ shader).
- Thêm **Velocity Pass** cho vật thể động (chống nhòe/bóng ma thân xe ở Chase/Cockpit) và dùng **AMD FidelityFX FSR 1 (EASU + RCAS)** khi `renderScale < 1`.
- Thêm **Phase 0.5** (Feature Registry, Keymap duy nhất, VehicleSpec, PostChain, tự động đóng dấu phiên bản, đo GPU thật `test/perf/run_gpu.ts`, sổ giấy phép `docs/ASSETS_LICENSES.md`).
- Tách riêng **ngân sách GPU** và **CPU main thread**, thêm dòng Main Pass, chốt trần triển khai GitHub Pages **≤ 700 MB** (`< 50 MB`/file).
- Tách Phase 6 thành **6A (Đèo Khánh Lê)** và **6B (Hòn Bà — tuyến QL1A → Suối Cát riêng biệt)**, dùng hệ thực vật nhiệt đới thường xanh Khánh Hòa.
- Đổi biển báo sang **QCVN 41:2024/BGTVT**, lưu VAT dạng thô Half-Float/PNG16 (không nén KTX2), xuất ảnh 4K Photo Mode bằng cộng dồn khung hình jitter, bỏ logo/tên thương mại trên bản công khai.

### 0.2. 9 lỗ hổng kỹ thuật trong v2 đã được kiểm chứng trên mã nguồn thật & khắc phục trong v3

| # | Mức độ | Lỗ hổng còn sót trong v2 | Bằng chứng thực tế trên máy/repo | Cách sửa dứt điểm trong v3 |
| :-- | :-- | :--- | :--- | :--- |
| 1 | 🔴 Lỗi xung đột trực tiếp | Đề xuất phím `I` (taplo), `K` (gạt mưa), `J` (hạ kính), `X` (khẩn cấp) | Kiểm tra [src/main.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/main.js#L586-L838): **`I` đang là đề nổ máy**, **`K` là đổi kiểu lái Real/Pad**, **`J` là đèn pha**, **`H` ĐÃ là đèn khẩn cấp**, và **`G` là còi** (dòng 837)! | Chốt **Bảng Phím Tắt Không Xung Đột** ở Phase 0.5: giữ nguyên 100% phím cũ; cấm dùng phím trình duyệt (`F1, F5, F6, F7, F10, F11, F12`); gán phím trống thật (`X` gạt mưa, **`F2`** màn hình taplo, `Y` hạ/nâng kính, `F4` chỉnh ghế/gương, `Tab` Garage, `Backspace` tua lại, **`F8`** Replay). |
| 2 | 🔴 Lỗi pipeline môi trường | Giả định có sẵn `gltfpack`/`toktx`, fallback sang WebP nếu thiếu | Đã kiểm tra PATH trên máy: **`gltfpack`, `toktx`, `ktx`, `node` đều CHƯA CÀI**. WebP giải nén thành RGBA8 thô → **KHÔNG giảm 1 byte VRAM nào**! | Phase 0 bổ sung bước cài/tải portable binary chính chủ vào `tools/bin/` (gitignored) hoặc `winget`; **cấm fallback WebP âm thầm** — chỉ pass Phase 0 khi thực sự sinh `.ktx2` & Meshopt `.glb`. |
| 3 | 🔴 Lỗi xác nhận trong code | Đoán `mirrors.js`/`cluster.js` có thể đọc `position.array` | Đã đọc [src/cluster.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/cluster.js#L204-L208) & [src/mirrors.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/mirrors.js#L23-L83): `cluster.js` dùng `pos.getX()` **chưa nhân matrix node** + so `uv` theo hằng số `PHOTO_UV`; `mirrors.js` so `GLASS_UV` dung sai `0.004` → `KHR_mesh_quantization` & `KHR_texture_transform` sẽ **làm vỡ chắc chắn** dù không đụng `.array`! | Xe hero bắt buộc nén `gltfpack -cc -noq -kn -km` (hoặc sửa `cluster.js`/`mirrors.js` nhân `toModel` + UV matrix) và đặt **assertion tự động** `mirrors.mirrors.length === 3 && removedClusterTris > 0`. |
| 4 | 🔴 Lỗi thứ tự hậu kỳ HDR/LDR | Để `FSR 1 (EASU/RCAS)` chạy **trước** `AgX/LUT`, và `TAA` chạy trên HDR thô | FSR 1 RCAS/EASU trên HDR tuyến tính `[0..50]` gây **viền đen ringing nặng** quanh đèn xe/nắng; TAA trên HDR thô gây nổ hạt **fireflies**. | Sửa đúng thứ tự chuẩn ngành: **Main HDR → Velocity → Shared Depth/Normal → GTAO+SSR+Volumetric → TAA (Karis luma-weighted) → Bloom → AutoExp + AgX/LUT (HDR→LDR) → FSR 1 (EASU→RCAS) → Grain/Vignette**. |
| 5 | 🔴 Lỗi G-Buffer thiếu Normal | Không nhắc `nt_city_*.glb` thiếu thuộc tính `NORMAL` | [src/postfx.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/postfx.js#L173-L176) phải bật `flatShading = true` trên `gtao.normalMaterial` vì OSM tile không lưu vertex normal. Nếu Phase 7 SSR vẽ normal pass riêng mà quên điều này sẽ lỗi toàn bộ phản chiếu đường & nhà! | Bắt buộc dùng chung **1 Shared Depth + Flat-Aware Normal Prepass** cho cả GTAO (Phase 1–2) lẫn SSR (Phase 7) — vừa tránh lỗi normal đen, vừa không vẽ lại toàn thành phố 2–3 lần! |
| 6 | 🔴 Lỗi bẫy đo hiệu năng | `run_gpu.ts` chỉ nói "mở Chrome có cửa sổ" | Trên Windows, Chrome thường bị **khóa VSync 60 Hz** (4 ms hay 14 ms đều báo 60 FPS!) và Playwright có thể rơi về SwiftShader âm thầm. | `run_gpu.ts` bắt buộc (a) **assert `UNMASKED_RENDERER_WEBGL` không chứa SwiftShader/llvmpipe**, (b) hỗ trợ 2 chế độ: **Uncapped GPU (`--disable-gpu-vsync --disable-frame-rate-limit`)** để đo trần hiệu năng thực và **VSync 60 Hz** để đo `1% low` pacing. |
| 7 | 🟠 Lỗi thiếu đầu tư Ưu tiên #1 | Ưu tiên #1 là "cảm giác lái chân thật nhất có thể", nhưng 90% kế hoạch là đồ họa & map | Đường OSM hiện tại phẳng tuyệt đối (`y = 0`) → hệ thống treo `unsprungMass` + giảm chấn digressive + `CockpitHead` gần như không được kích hoạt trên phố; chưa có độ bám bất đối xứng khi 1 bên bánh vào vũng nước hay nóng phanh khi đổ Đèo Khánh Lê! | Bổ sung vào **Phase 3 (3A)** mảng **Vật lý Bề mặt & Micro-Road Physics** (mấp mô vi mô, khe co giãn cầu, nắp cống, trượt nước bất đối xứng 4 bánh, nhiệt lốp & nóng phanh đổ đèo) + telemetry lái mini tùy chọn & phản hồi rung tay cầm theo trượt đầu/đuôi ở Phase 10! |
| 8 | 🟠 Lỗi hiệu năng ẩn ở Phase 2 & 7 | Phase 2 gọi `PMREMGenerator.fromCubemap` mỗi 100 ms ở `256²`; Phase 7 chia 16×9×24 = **3.456 cụm 3D** trên CPU mỗi frame | `fromCubemap(256²)` dồn GPU trong 1 frame dễ gây khựng nhịp (micro-stutter 10 Hz); duyệt 3.456 cụm × 64 đèn trên CPU JS tốn 1.5–2.5 ms vô ích cho game lái xe vốn nằm trên mặt phẳng 2.5D! | Phase 2 dùng cubemap **`128²`** (sơn xe đã lọc mờ nên 128² tương đương 256² nhưng nhẹ 4×) và chỉ regen khi xe dịch `> 3.5 m` hoặc ánh sáng đổi (crossfade 300 ms). Phase 7 dùng **Lưới đèn 2.5D World-Space 16×16 ô (240 m × 240 m, 15 m/ô)** → chỉ 256 ô, **< 0.15 ms CPU**! |
| 9 | 🟠 Lỗi thực tế dữ liệu OSM & Cache-Busting | Phase 8 đòi đặt trạm thu phí theo OSM; Phase 6B đòi tuyến Hòn Bà từ OSM+DEM; `stamp_versions.py` chỉ đóng dấu JS+worklet | Đã kiểm tra `osm_nhatrang.json.gz`: toàn vùng 6×4 km có **5 node `barrier=toll_booth`** (2 điểm tên `"Mien Phe"`, đều là cổng nội thành/giữ xe, không phải trạm BOT) + 1 cầu gỗ xe máy Phú Kiểng, và **105/4.069 đoạn `maxspeed`**; vùng OSM+DEM hiện tại **chưa bao gồm Cam Lâm / Hòn Bà**; ngoài JS còn `styles.css`, `nt_city.json`, `nt_gen_houses.bin`, `vios_15emt.glb` dùng `?v=`. | Phase 8 không dựng trạm BOT/ETC giả trong nội đô, áp mặc định tốc độ **60/50 km/h theo Thông tư 38/2024/TT-BGTVT** cho đoạn không có `maxspeed`; Phase 6B thêm script tải OSM+DEM riêng cho **đoạn mẫu 3–5 km rừng đỉnh Hòn Bà** (`12.115°N, 108.948°E`); `stamp_versions.py` sinh cả `importmap` lẫn `src/core/asset_versions.js` cho mọi CSS/JSON/GLB/KTX2/Worklet! |

### 0.3. Các điểm sửa chéo bổ sung từ vòng phản biện v3 → v3.1
- **Phím `G` và `F6`:** [src/main.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/main.js#L837) dùng `KeyG` làm còi xe; Chrome dùng `F6` nhảy lên thanh địa chỉ → đổi màn hình taplo sang **`F2`**, Replay sang **`F8`**, và cấm toàn bộ phím hệ thống trình duyệt **`F1, F5, F6, F7, F10, F11, F12`** trong `keymap.js`.
- **Rung tay cầm trong [src/gamepad.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/gamepad.js#L880-L966) đã rất đầy đủ:** Đã có cả `trigger-rumble` (cò Xbox) lẫn `dual-rumble` cho ABS thật theo van xả, SAT drop trượt đầu, trượt đuôi, máy ì, sang số, mặt đường trái/phải và va chạm → Phase 10 **KHÔNG viết lại**, chỉ **nối thêm** tín hiệu bề mặt mới (sỏi/lá rừng, khe cầu, trượt nước) và sửa 2 chỗ hardcode cho Vios ở dòng 929–935 (`frontSlipLong` → `drivenSlipLong` cho siêu xe RWD; ngưỡng rung vòng tua `5000` → `redline * 0.78` cho máy 9000 RPM).
- **3 điều kiện bắt buộc cho `surface_physics.js` (Phase 3):** (1) Chỉ tạo cú dằn rời rạc ở nơi **nhìn thấy có vật thật** (khe co giãn cầu, nắp cống/decal thấy được, gờ giảm tốc, đường đất/sỏi — không tạo "ổ gà tàng hình" trên nhựa phẳng), (2) có **công tắc bật/tắt**, (3) **không sửa bất kỳ con số nào trong `VIOS_CONFIG`**.

---

## PHẦN I. PHÂN TÍCH DNA THỊ GIÁC & KỸ THUẬT TỪ 2 MẪU THAM CHIẾU

### 1.1. Hai trụ cột tham chiếu

````carousel
![Tham chiếu 1: Cockpit ETS2 — Gương chiếu hậu thật, cụm đồng hồ sống, bố cục cột A & kính lái](/C:/Users/chaub/.gemini/antigravity/brain/1963eff0-98d7-441a-88a3-d412bb5778ef/.user_uploaded/media_1797868546110_ba282f0e.jpg)
<!-- slide -->
![Tham chiếu 2: Forza Horizon 6 Real-Life / DLSS 5 — Sơn đỏ rượu vang metallic phản chiếu tán cây, mặt đất ẩm lá mục, ánh sáng overcast nhiếp ảnh](/C:/Users/chaub/.gemini/antigravity/brain/1963eff0-98d7-441a-88a3-d412bb5778ef/.user_uploaded/media_1797868562307_7efdb704.jpg)
````

> **Phạm vi trích xuất từ 2 ảnh:**
> - **Ảnh 1 (ETS2):** Chỉ lấy **độ chân thực khoang lái (Cockpit POV, gương thật, F4 chỉnh ghế/gương, cần gạt mưa, màn hình taplo sống) và cảm giác vận hành mô phỏng**. Không làm sân sa hình / chíp.
> - **Ảnh 2 (Forza Horizon 6):** Lấy **công thức đồ họa nhiếp ảnh** (TAA + FSR 1 siêu nét không shimmer, tông màu AgX overcast tự nhiên không bão hòa nhựa, sơn Clearcoat + Flake phản chiếu tán cây từ Local Probe, mặt đất ẩm POM + scatter lá 3D + bóng tiếp xúc đặc) áp dụng lên **hệ thực vật nhiệt đới thường xanh Khánh Hòa** (Đèo Khánh Lê, Hòn Bà) và phố biển Nha Trang.

### 1.2. Ma trận khoảng cách (Gap Analysis) vs baseline `7952bf5` (`aaa4`)

| Hạng mục | Hiện trạng (`aaa4`) | Mục tiêu v3 (100% Web) | Giai đoạn |
| :--- | :--- | :--- | :--- |
| **Tài sản & VRAM** | `vios_15emt.glb` **7.46 MB**, 11 texture PNG/JPG thô (~80 MB VRAM); chưa cài `gltfpack`/`toktx` | Bootstrap CLI `tools/bin/` + **KTX2/BasisU** (linear/sRGB chuẩn) + **Meshopt** (`-noq` cho xe hero) + ngân sách **≤ 700 MB** | **Phase 0** |
| **Hợp đồng & Đo GPU** | `main.js` ôm hết; `?v=` rải tay cả trong JS/fetch/HTML; chưa có harness đo GPU thật | Feature Registry + **Keymap không xung đột** + VehicleSpec + PostChain + `stamp_versions.py` (`importmap` + `asset_versions.js`) + `run_gpu.ts` (anti-SwiftShader + uncapped/VSync) | **Phase 0.5** |
| **Render & "Web DLSS"** | Three.js r170 + SMAA đơn khung (shimmer lá/viền xe) | Three.js mới nhất (`WebGLRenderer`) + **Shared Depth/Normal Prepass** + **Dynamic Velocity Pass** + **Karis-weighted TAA** + **FSR 1 (EASU/RCAS sau AgX)** + Dynamic Scale | **Phase 1** (WebGPU: Phase 12) |
| **Ánh sáng & Màu ảnh thật** | 1 shadow ±68 m, PMREM trời tĩnh, ACES bão hòa | **CSM 3 tầng + PCSS tầng 0**, **Amortized Local Probe 128²** (kích hoạt theo dịch chuyển, không giật), **AgX / Neutral + Natural LUT + AutoExp + Overcast** | **Phase 2** |
| **Cảm giác lái & Đa xe (Ưu tiên #1)** | [physics.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/physics.js) (2267 dòng) rất tốt nhưng hardcode Vios & mặt đường phẳng tuyệt đối `y=0` | `SimVehicle` (Vios giữ nguyên `VIOS_CONFIG` + Siêu xe trình diễn + `3B` tải/khách tùy chọn) + **Micro-Road Roughness, Hydroplaning 4 bánh, Nhiệt phanh đổ đèo** + **Automotive Clearcoat Shader** | **Phase 3** |
| **Khoang lái ETS2** | Đã có 3 gương phẳng & kim đồng hồ; mưa kính 2D `#rain-glass` | **Taplo sống (GPS / Camera lùi số R / Thông tin xe)**, **gương cầu lồi**, **F4 chỉnh ghế/gương**, **gạt mưa 3D + kính khúc xạ**, cần số/bàn đạp 3D | **Phase 4** |
| ~~Sa hình & Chíp~~ | — | **Loại bỏ vĩnh viễn** | ~~Phase 5~~ |
| **Rừng nhiệt đới Khánh Hòa** | Đèo Khánh Lê mới có thông alpha-card & đá procedural | **6A:** Đèo Khánh Lê nhiệt đới thường xanh (scan CC0 + POM + scatter 3D + SSS + bóng đốm); **6B:** Hòn Bà (fetch OSM+DEM riêng cho đoạn 3–5 km gần đỉnh) | **Phase 6** |
| **Phản chiếu & Khí quyển** | Planar reflection chỉ ở `y=0` Trần Phú | **SSR 1/2 dùng chung Shared Normal** + **Height Fog & Volumetric Godrays 1/2** + **Lưới đèn 2.5D World-Space 16×16 (< 0.15 ms CPU)** | **Phase 7** |
| **Đô thị Nha Trang & QCVN** | Đường sạch đều, thiếu decal; `osm_nhatrang` có 105 `maxspeed` | **Road Decals KTX2**, **3D Beveled Curbs**, mở rộng dọn di tích Po Nagar/Long Sơn/Nhà Thờ Núi, **Hero Shops KTX2**, **Biển báo QCVN 41:2024** theo OSM `maxspeed` | **Phase 8** |
| **Giao thông & Đám đông** | Loop đơn giản, người đi bộ hình trụ | **Lane-Graph + IDM** (xi-nhan, xếp hàng đèn đỏ, xe máy nghiêng cua) + **VAT Pedestrians** (Half-Float/PNG16 thô, ≤ 4 draw calls) | **Phase 9** |
| **Âm thanh & Tay cầm (Ưu tiên #1)** | 1 hồ sơ máy Vios; chưa có Reverb theo không gian | **Đa động cơ Worklet** (Vios I4 / Flat-6 9000RPM + nổ pô) + **Convolution Reverb + Cách âm Cabin (`J`→`Y`)** + **Rung tay cầm theo trượt lốp/ABS/mặt đường** | **Phase 10** |
| **Photo Mode, Replay & CI** | Phím `O` chỉ ẩn HUD | **Photo Mode** (DOF, Shutter Motion Blur, 4K jitter accumulation) + **Replay/Rewind 60 s** + **8 kịch bản CI + GPU perf gate** | **Phase 11** |

---

## PHẦN II. KIẾN TRÚC TỔNG THỂ (100% WEB-ONLY)

### 2.1. Sơ đồ Đường ống Render Chuẩn (Đã sửa thứ tự HDR → TAA → AgX → FSR 1 & Shared Prepass)

```mermaid
flowchart TD
    subgraph OFFLINE["1. OFFLINE ASSET PIPELINE (Windows + Blender 5.3 + tools/bin)"]
        SRC["Asset CC0 / CC-BY (docs/ASSETS_LICENSES.md)\n+ Blender 5.3 chuẩn hóa / Geometry Nodes"]
        OSM["OSM + Copernicus DEM\n(Nha Trang + fetch riêng Hòn Bà 6B)"]
        PACK["compress_assets.py (ktx/toktx + gltfpack)\n+ Kiểm tra trần 700 MB / file < 50 MB"]
        STAMP["stamp_versions.py\n(importmap + src/core/asset_versions.js)"]
        SRC --> PACK
        OSM --> PACK
        PACK --> STAMP
    end

    subgraph RUNTIME["2. BROWSER RUNTIME (Static GitHub Pages • WebGLRenderer + GLSL)"]
        CORE["Core (Phase 0.5): Features + Keymap + VehicleSpec + PostChain"]
        PHYS["Rapier3D 120 Hz + Micro-Road / Hydroplaning / Brake Thermal\n+ Gamepad Dual-Rumble Telemetry"]
        AI["Lane-Graph IDM Traffic + VAT Crowd"]
        AUD["Multi-Engine AudioWorklet + Convolution Reverb"]

        subgraph RENDER["RENDER PIPELINE (Đúng không gian màu Linear HDR → Perceptual LDR)"]
            CSM["Pass 1: CSM 3 tầng (PCSS tầng 0)"]
            PROBE["Pass 2: Local Probe 128² (1 face/frame khi xe chạy >3.5m)\n+ Gương & Cam lùi (chỉ khi Cockpit)"]
            PRE["Pass 3: Shared Depth + Flat-Aware Normal Prepass (renderScale)\n+ Dynamic Velocity Pass (xe người chơi, bánh, AI)"]
            MAIN["Pass 4: Main Linear HDR Pass (Halton Jitter, renderScale)\nClearcoat + POM + SSS Foliage + 2.5D Light Grid 16x16"]
            COMP["Pass 5: Half-Res GTAO + Half-Res SSR + Half-Res Volumetrics\n→ Composite vào Linear HDR"]
            TAA["Pass 6: Karis Luma-Weighted TAA (renderScale)\n(Chống HDR fireflies & bóng ma xe)"]
            TONE["Pass 7: Half-Res Bloom + Auto-Exposure\n+ AgX / Neutral + Natural 3D LUT (HDR → LDR)"]
            UP["Pass 8: FSR 1 EASU (renderScale → 1.0x) + RCAS (1.0x)\n+ Micro-Grain / Vignette → Screen"]
            CSM --> MAIN
            PROBE --> MAIN
            PRE --> MAIN --> COMP --> TAA --> TONE --> UP
        end
    end

    STAMP --> RUNTIME
    CORE --> RENDER
    PHYS --> MAIN
    PHYS --> AUD
    AI --> MAIN
    AI --> PHYS
```

### 2.2. Đồ thị Phụ thuộc & Lịch Chạy Song Song Nhiều Agent

```mermaid
flowchart LR
    P0["Phase 0\nKTX2 + Meshopt"] --> GATE{{"Cổng tích hợp:\nPhase 0 + 0.5 đã merge"}}
    P05["Phase 0.5\nHợp đồng + Keymap + GPU Perf"] --> GATE

    GATE --> P1["Phase 1\nThree.js mới + TAA/FSR1"]
    GATE --> P3["Phase 3\nĐa xe + Mặt đường/Lái + Sơn"]
    GATE --> P8["Phase 8\nNha Trang Decals + QCVN 41:2024"]

    P1 --> P2["Phase 2\nCSM3 + Probe 128² + AgX"]
    P2 --> P6["Phase 6\nRừng nhiệt đới (6A → 6B)"]
    P2 --> P7["Phase 7\nSSR + Volumetric + Lưới đèn 2.5D"]

    P3 --> P4["Phase 4\nCockpit ETS2 + Gạt mưa 3D"]
    P4 --> P10["Phase 10\nÂm thanh + Rung Tay cầm"]
    P6 -.->|"mặt đất lá/sỏi"| P10

    P8 --> P9["Phase 9\nGiao thông IDM + VAT NPC"]

    P7 --> P11["Phase 11\nPhoto Mode + Replay + CI"]
    P9 --> P11
    P10 --> P11
    P11 -.-> P12["Phase 12 (tùy chọn)\nWebGPU + TSL"]
```

| Đợt | Phase chạy | Agent song song | Điều kiện qua đợt |
| :-- | :-- | :-- | :-- |
| **1** | `0` và `0.5` | 1–2 | Merge cả hai vào `main`, có `test/perf/baseline.json` từ GPU thật |
| **2** | `1`, `3`, `8` | 3 | Nhánh nào pass nghiệm thu trước merge trước; nhánh sau rebase |
| **3** | `2`, `4`, `9` | 3 | Phase 2 cần Phase 1; Phase 4 cần Phase 3; Phase 9 cần Phase 8 |
| **4** | `6` (6A→6B), `7`, `10` | 3 | Phase 6 & 7 cần Phase 2; Phase 10 cần Phase 4 |
| **5** | `11` | 1 | Nghiệm thu đủ 8 kịch bản vàng & GPU perf gate |
| **Sau** | `3B`, `12` (tùy chọn) | 1 | Khi chủ dự án muốn thêm tải/khách hoặc lên WebGPU |

---

## PHẦN III. LỘ TRÌNH CHI TIẾT (AGENT WORK PACKAGES)

---

### GIAI ĐOẠN 0: Hạ tầng Nén Tài sản & Bootstrap Công cụ (KTX2/BasisU + Meshopt + Asset Manager)

- **Mục tiêu:** Giảm **50–75% dung lượng tải** và **≥ 65% VRAM GPU** bằng nén GPU gốc (KTX2) + Meshopt; cài đặt sẵn công cụ nén CLI sạch sẽ cho máy Windows này.
- **Phụ thuộc:** Không (làm đầu tiên).
- **Files chỉnh sửa / tạo mới:**
  - `tools/bin/` (**thêm vào `.gitignore`**): script `tools/pipeline/install_tools.ps1` tự kiểm tra & tải bản chính thức Win64 của **`gltfpack.exe`** (`zeux/meshoptimizer`) và **`ktx` / `toktx`** (`KhronosGroup/KTX-Software`, qua `winget` hoặc zip release) — **không bắt người dùng cài tay, không fallback WebP âm thầm**.
  - `vendor/addons/loaders/KTX2Loader.js`, `vendor/addons/libs/basis/` (`basis_transcoder.js`, `basis_transcoder.wasm`), `vendor/addons/libs/meshopt_decoder.module.js` (khớp đúng Three.js r170 hiện tại; Phase 1 sẽ đồng bộ khi nâng Three.js). **Không thêm `DRACOLoader`.**
  - Tạo mới: `tools/pipeline/compress_assets.py`, `src/asset_manager.js`.
  - Cập nhật: [index.html](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/index.html) (importmap), [src/world.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/world.js), [src/city_nt.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/city_nt.js), [src/graphics.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/graphics.js) (`PerfPanel` thêm VRAM ước tính, số texture/geometry, trạng thái `KTX2+Meshopt: ON`).

#### Thiết kế kỹ thuật
1. **Bảo vệ tuyệt đối `vios_15emt.glb`, `mirrors.js` và `cluster.js` (ĐÃ KIỂM CHỨNG):**
   - [src/cluster.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/cluster.js#L204-L208) đọc `pos.getX(i)` trong tọa độ local chưa nhân `matrixWorld` và so `uv.getX(i)` với hằng số `PHOTO_UV`; [src/mirrors.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/mirrors.js#L23-L83) so UV với `GLASS_UV = [0.9375, 0.0625]` (`UV_TOL = 0.004`).
   - Do đó, `compress_assets.py` bắt buộc phân loại 2 profile nén:
     - **Profile `hero_vehicle` (`vios_15emt.glb`, sau này là siêu xe):** dùng `gltfpack -cc -noq -kn -km` (giữ nguyên tọa độ float + UV không lượng tử hóa, vẫn nén mạnh bằng Meshopt vertex/index compression) — hoặc nâng cấp `cluster.js`/`mirrors.js` dùng `toModel` + `map.matrix` trước khi cho phép quantization!
     - **Profile `world_mesh` (tile thành phố, kiến trúc, cây cối, traffic):** dùng full `gltfpack -cc -kn -km`.
2. **Texture KTX2 chuẩn màu:**
   - Kiểm tra cờ chính xác bằng `ktx create --help` hoặc `toktx --help` trước khi sinh lệnh.
   - **Normal / ORM / Height:** nén **UASTC** + siêu nén zstd, gắn cờ **linear (`--assign-oetf linear` / `R8G8B8A8_UNORM`)** để `KTX2Loader` giữ `LinearSRGBColorSpace` (nếu sai oetf, ánh sáng trên nhựa đường & shop sẽ bị sai góc!).
   - **Albedo / Emissive / Foliage:** nén **ETC1S** (hoặc UASTC cho hero car/lá cận cảnh), gắn cờ **sRGB** + **luôn sinh đủ Mipmap (`--generate-mipmap`)**.
3. **Ngân sách & AssetManager (`src/asset_manager.js`):**
   - 1 instance `GLTFLoader` duy nhất gắn `KTX2Loader` + `MeshoptDecoder`; cache theo URL; `dispose()` khi đổi xe/rời chunk; ngân sách VRAM ước tính (tính theo định dạng BC7/ASTC/ETC2/RGBA8 × `w × h × 1.33` mipmap): 384 MB (`Vừa`) / 768 MB (`Cao`, `Siêu Thực`).
   - **Trần triển khai GitHub Pages:** `compress_assets.py` cộng tổng `assets/`, **dừng với mã lỗi** nếu tổng `> 700 MB` hoặc bất kỳ file nào `> 48 MB`.

#### Tiêu chí nghiệm thu (Hard Gates)
- `gltfpack` và `ktx`/`toktx` thực sự chạy thành công; các texture lớn (`TP_Asphalt_*`, `NT_Shops_*`, `Plaza24_Color`) đã chuyển sang `.ktx2` và nạp bằng `KTX2Loader` (**không dùng WebP fallback**).
- Tổng dung lượng tải ban đầu giảm **≥ 50%**; VRAM ước tính texture giảm **≥ 60%**.
- Assertion tự động trong Chrome: `window.__dbg` (hoặc console check) xác nhận **`0 console errors`**, **`mirrors.ready === true`**, **`mirrors.mirrors.length === 3`**, đồng hồ `cluster.js` tháo sạch ảnh cũ và kim quay bình thường; `deno task visual:run` pass.

> **Prompt giao việc cho Agent (Phase 0):**
> ```text
> Thực hiện Phase 0 trong `master_plan_aaa_webgame.md` (v3) tại `C:\Users\chaub\.gemini\antigravity\scratch\nhatrang-driving-web`.
> (1) Viết `tools/pipeline/install_tools.ps1` cài/tải `gltfpack.exe` và `ktx`/`toktx` (KTX-Software Win64) vào `tools/bin/` (thêm `tools/bin/` vào `.gitignore`). KHÔNG fallback âm thầm sang WebP.
> (2) Thêm `KTX2Loader.js`, `basis_transcoder.{js,wasm}`, `meshopt_decoder.module.js` khớp Three.js r170 vào `vendor/addons/`; không thêm Draco.
> (3) Viết `src/asset_manager.js` (nạp/cache/dispose, ước tính VRAM theo định dạng nén) và `tools/pipeline/compress_assets.py` (dùng Python của Blender `C:\Program Files\Blender Foundation\Blender 5.3\5.3\python\bin\python.exe`, kiểm tra `--help` của ktx/toktx, tách profile `-noq` cho `vios_15emt.glb` vì `cluster.js`/`mirrors.js` so local pos/UV, kiểm tra trần 700 MB & <48 MB/file).
> (4) Kiểm chứng trong Chrome: 0 lỗi console, `mirrors.mirrors.length === 3`, ảnh cận gương + đồng hồ + Trần Phú trước/sau khớp, `deno task visual:run` pass, báo cáo dung lượng & VRAM ước tính trước/sau. Không commit `deno.lock`.
> ```

---

### GIAI ĐOẠN 0.5: Hợp Đồng Tích Hợp, Bảng Phím Tắt Không Xung Đột & Bộ Đo Hiệu Năng GPU Thật

- **Mục tiêu:** Dựng sẵn "khung ổ cắm" sạch sẽ để Đợt 2–4 có thể chạy 3 Agent song song mà không đụng độ `main.js`, `index.html`, phím tắt, hay chuỗi `?v=`, đồng thời chốt chuẩn đo FPS trên **GPU thật**.
- **Phụ thuộc:** Không (song song hoặc ngay sau Phase 0; **bắt buộc merge trước Đợt 2**).
- **Files tạo mới / cập nhật:**
  - `src/core/features.js` — Registry: `registerFeature({ id, order, init(ctx), update(dt, ctx), fixedStep(dt, ctx), onCameraModeChange(mode), onPresetChange(preset), onVehicleChange(car), dispose() })`.
  - `src/features/index.js` — File duy nhất mỗi Phase thêm đúng 1 dòng import tính năng.
  - `src/core/keymap.js` — **Bảng phím tắt duy nhất toàn game** (đã đối chiếu toàn bộ [src/main.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/main.js#L540-L885) — **0 xung đột**):
    - **Cấm dùng các phím hệ thống trình duyệt:** `F1, F5, F6, F7, F10, F11, F12`.
    - **Giữ nguyên 100% phím đang có:** `WASD`/Mũi tên (lái), `Q/E` (số), `Space` (phanh tay / nhảy), `I` (đề nổ máy — giữ), `G` (còi xe — giữ), `M` (số sàn/tự động), `U` (hỗ trợ côn), `K` (kiểu vô lăng Real/Pad), `T` (TRC+VSC), `B` (ABS), `L` (đèn cốt), `J` (đèn pha), `F` (nháy pha), `Z/C` (xi-nhan trái/phải), `H` (đèn khẩn cấp Hazard), `V` (đổi góc nhìn), `, / .` (ngoái nhìn trái/phải), `P` (xuống xe đi bộ), `O` (Photo Mode / Cinema), `N` (ẩn/hiện HUD cockpit), `R` (đặt lại xe), `[ / ]` (FOV), `1–6` (dịch chuyển nhanh), `/` (hướng dẫn), `F3` (PerfPanel).
    - **Phím mới gán vào các ô trống thật:** **`F2`** (chuyển tab màn hình taplo Infotainment — có `e.preventDefault()`), **`F4`** (chỉnh ghế & gương ETS2 — `e.preventDefault()` trừ khi giữ `Alt`!), **`X`** (cần gạt mưa 4 nấc), **`Y`** (hạ/nâng kính cửa sổ), **`Tab`** (mở nhanh Garage đổi xe — chỉ `preventDefault()` khi không focus vào ô nhập/select), **`Digit7`** (dịch chuyển Hòn Bà 6B), giữ **`Backspace`** (tua lại Rewind 60 s), **`F8`** (mở trình Replay).
  - `src/core/vehicle_spec.js` — Schema `VehicleSpec` + `validateVehicleSpec()`. Spec của Vios **tự kế thừa trực tiếp từ `VIOS_CONFIG`** hiện có, cấm gõ lại số tay!
  - `src/core/post_chain.js` — Chuỗi hậu kỳ theo thứ tự chuẩn (`order` số cố định: `100` SharedPrepass, `200` MainHDR, `300` GTAO/SSR/Volumetric, `400` TAA, `500` Bloom, `600` ToneMap+LUT, `700` FSR1/SMAA, `800` Grain/HUD-Overlay).
  - `tools/stamp_versions.py` — Quét `src/**/*.js`, `styles.css`, `assets/data/*`, `assets/models/*`, `assets/textures/*`:
    1. Sinh khối `importmap` trong `index.html` ánh xạ `./src/foo.js` → `./src/foo.js?v=<hash8>`.
    2. Lint báo lỗi nếu bất kỳ câu `import ... from '...'` tĩnh nào trong `src/` còn tự gắn `?v=`.
    3. Sinh `src/core/asset_versions.js` chứa bảng hash cho `engine-worklet.js`, `styles.css`, JSON/BIN/GLB/KTX2 để `AssetManager` và `audio.js` tự động nối `?v=` (tránh cache cũ trên GitHub Pages).
  - `test/perf/run_gpu.ts` — Script Deno + Playwright mở **Chrome có cửa sổ trên GPU thật**:
    - Đọc `WEBGL_debug_renderer_info` (`UNMASKED_RENDERER_WEBGL`): **bắt buộc FAIL ngay nếu thấy `SwiftShader`, `llvmpipe`, hoặc `Microsoft Basic Render`**!
    - Hỗ trợ 2 mode: `--uncap` (thêm `--disable-gpu-vsync --disable-frame-rate-limit` để đo **FPS trần & ms GPU thực** không bị VSync 60 Hz che khuất!) và mode mặc định VSync để đo **`1% low` frame pacing**.
    - Đo tại 3 góc cố định (Trần Phú – Tháp Trầm Hương, Đèo Khánh Lê, Cockpit Vios), xuất JSON ra `test/perf/baseline.json`.
  - `docs/ASSETS_LICENSES.md` — Sổ quản lý nguồn gốc & giấy phép mọi tài sản bên ngoài.

#### Tiêu chí nghiệm thu
- Game vận hành y hệt trước refactor (`deno task visual:run` không regression, `0 console errors`).
- Chạy `stamp_versions.py`, mở Network tab kiểm chứng **0 module JS nào bị tải 2 bản** và sửa 1 file JS tự đổi hash nạp bản mới.
- `test/perf/run_gpu.ts` chạy thành công trên GPU thật (in rõ tên GPU card rời/iGPU thật, không phải SwiftShader), xuất `test/perf/baseline.json`.

> **Prompt giao việc cho Agent (Phase 0.5):**
> ```text
> Thực hiện Phase 0.5 trong `master_plan_aaa_webgame.md` (v3) tại `C:\Users\chaub\.gemini\antigravity\scratch\nhatrang-driving-web`.
> Tạo: `src/core/features.js`, `src/features/index.js`, `src/core/keymap.js` (GIỮ NGUYÊN 100% phím hiện có trong `src/main.js`: I=đề nổ, G=còi, K=kiểu lái, J=pha, H=hazard...; CẤM F1/F5/F6/F7/F10/F11/F12; chỉ gán các phím trống mới X/F2/Y/F4/Tab/Digit7/Backspace/F8), `src/core/vehicle_spec.js` (Vios kế thừa trực tiếp `VIOS_CONFIG`), `src/core/post_chain.js`, `tools/stamp_versions.py` (sinh cả importmap lẫn `src/core/asset_versions.js` cho CSS/Worklet/JSON/GLB/KTX2 + lint cấm `?v=` trong static import), `test/perf/run_gpu.ts` (Chrome có cửa sổ, FAIL nếu SwiftShader, hỗ trợ `--uncap` bỏ VSync để đo GPU headroom thực + xuất `test/perf/baseline.json`), và `docs/ASSETS_LICENSES.md`.
> Refactor `src/main.js` sang registry mà không đổi hành vi game. Kiểm chứng `visual:run` pass, 0 lỗi console, 0 module nạp 2 lần. Không commit `deno.lock`.
> ```

---

### GIAI ĐOẠN 1: Render Engine Mới & "Web DLSS" (Three.js mới nhất + Shared Prepass + Velocity TAA + FSR 1 Sau AgX)

- **Mục tiêu:** Khử triệt để răng cưa và nhấp nháy lá cây/lưới tản nhiệt xe; nâng cấp độ sắc nét ngang cảm giác "DLSS" trên Web ở 1080p–1440p; giữ vững 60 FPS nhờ Dynamic Resolution + FSR 1.
- **Phụ thuộc:** Phase 0, Phase 0.5.
- **Quyết định kiến trúc:** **Chỉ dùng `WebGLRenderer` + GLSL** (WebGPU/TSL tách sang Phase 12).
- **Files chỉnh sửa / tạo mới:**
  - Cập nhật `vendor/`: nâng Three.js từ r170 lên bản ổn định mới nhất + đồng bộ `vendor/addons/` (kể cả `KTX2Loader`/basis/meshopt từ Phase 0). Đọc kỹ Migration Guide từng bản và sửa sạch chỗ gãy.
  - Tạo mới: `src/renderer_core.js`, `src/shared_gbuffer.js` (**Shared Depth + Flat-Aware Normal + Dynamic Velocity Prepass**), `src/taa_pass.js` (**Karis Luma-Weighted TAA**), `src/fsr1_pass.js` (**EASU + RCAS chạy ở không gian LDR sau Tone Mapping!**), `src/dynamic_resolution.js`.
  - Cập nhật: [src/postfx.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/postfx.js) (chuyển sang `post_chain`), [src/graphics.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/graphics.js) (thêm preset **`SieuThuc`**).

#### Thiết kế kỹ thuật chuẩn xác (đã vá 3 lỗi pipeline của v2)
1. **Shared Depth + Flat-Aware Normal + Dynamic Velocity (`src/shared_gbuffer.js`):**
   - Dùng **WebGL2 MRT (`Multiple Render Targets`)** ở độ phân giải `renderScale` để ghi đồng thời Normal + Depth (với vật liệu override bật `flatShading = true` cho các lưới OSM không có vertex normal — giải quyết tận gốc vấn đề của `nt_city_*.glb` cho cả GTAO lẫn SSR ở Phase 7!).
   - **Dynamic Velocity Pass:** Vẽ riêng nhóm vật thể động (`userData.dynamicMotion = true`: xe người chơi, 4 bánh, nội thất, xe AI) dùng chung DepthBuffer để ghi vector vận tốc màn hình (`prevMVP * pos - currMVP * pos`), còn cảnh tĩnh tái chiếu tự động từ Depth + `prevViewProj * invViewProj` → **xe ở góc Chase/Cockpit có velocity ≈ 0, sắc nét tuyệt đối không nhòe!**
2. **Halton(2,3) 8-Phase Jitter + Karis Luma-Weighted TAA (`src/taa_pass.js`):**
   - Chỉ jitter **camera chính** (tuyệt đối không jitter gương, camera lùi, probe, shadow camera).
   - **Karis Weighting (bắt buộc trên HDR):** Nén nhẹ HDR bằng $c' = c / (1 + \text{luma}(c))$ trước khi chuyển sang YCoCg & kẹp hộp phương sai 3×3 (`gamma = 1.0–1.25`), sau đó giải nén $c = c' / (1 - \text{luma}(c'))$ → **triệt tiêu hoàn toàn chấm sáng nhấp nháy (HDR fireflies)** trên sơn xe & đèn đêm!
   - Reset lịch sử ngay khi đổi `camMode`, teleport, hoặc đổi preset.
3. **Thứ tự đúng HDR → ToneMap → FSR 1 (`src/fsr1_pass.js`):**
   - `Main HDR (renderScale)` → `GTAO` → `TAA (renderScale)` → `Bloom (0.5× renderScale)` → `Tone Mapping + Color Grading (HDR → Perceptual LDR)` → **`FSR 1 EASU (renderScale → native 1.0×)`** → **`FSR 1 RCAS (native 1.0×)`** → `Micro-Grain / Vignette`.
   - Khi `renderScale === 1.0`: bỏ qua EASU, chỉ chạy RCAS. Tắt SMAA khi TAA bật (giữ SMAA cho `Thấp`/`Vừa`).
4. **Dynamic Resolution (`src/dynamic_resolution.js`):**
   - Các nấc `1.0 → 0.85 → 0.75 → 0.67`; có độ trễ hysteresis (hạ nấc sau ~1 s vượt 88% ngân sách khung hình; tăng lại sau ~3 s dư dưới 70% ngân sách). Tần số mục tiêu tự đo từ `requestAnimationFrame` thực tế.

#### Tiêu chí nghiệm thu
- Ảnh cận tán lá Đèo Khánh Lê & viền chrome/đèn xe Vios: sạch răng cưa, không shimmer, **0 viền đen ringing** quanh đèn/nắng.
- Chase cam chạy 100 km/h dọc Trần Phú: thân xe sắc nét không kéo đuôi mờ; đổi camera/teleport không có bóng ma quá 2 frame.
- Đo bằng `test/perf/run_gpu.ts --uncap` trên GPU thật: `renderScale = 0.75 + TAA + FSR1` tăng FPS trần **≥ 20%** so với native `1.0×` với độ nét gần tương đương.
- Toàn bộ shader `onBeforeCompile` hiện có (`ntRoad8`, `ntBld6`, `ntVista2`, `ntMountainSkirt2`) chạy `0 lỗi console`.

> **Prompt giao việc cho Agent (Phase 1):**
> ```text
> Thực hiện Phase 1 trong `master_plan_aaa_webgame.md` (v3) tại `C:\Users\chaub\.gemini\antigravity\scratch\nhatrang-driving-web`.
> (1) Nâng `vendor/` Three.js lên bản ổn định mới nhất (giữ `WebGLRenderer`, KHÔNG thêm WebGPURenderer), đồng bộ `vendor/addons/`, sửa Migration Guide.
> (2) Tạo `src/renderer_core.js`, `src/shared_gbuffer.js` (MRT Depth + Flat-Aware Normal cho OSM tile thiếu normal + Velocity Pass vật thể động), `src/taa_pass.js` (Halton 8 pha chỉ camera chính, Karis luma-weighted YCoCg variance clipping, reset khi đổi cam/teleport), `src/fsr1_pass.js` (EASU + RCAS chạy SAU Tone Mapping trên LDR để chống ringing HDR!), `src/dynamic_resolution.js` (hysteresis). Đăng ký qua `post_chain.js`, thêm preset `SieuThuc` trong `graphics.js`.
> (3) Kiểm chứng: ảnh cận tán lá + Chase 100 km/h (không nhòe thân xe, không viền đen đèn), `test/perf/run_gpu.ts --uncap` chứng minh gain ≥ 20% ở scale 0.75, 0 lỗi console.
> ```

---

### GIAI ĐOẠN 2: Ánh Sáng, Bóng Đổ 3 Tầng, Local Reflection Probe Không Giật & Tông Màu Nhiếp Ảnh (CSM3 + AgX)

- **Mục tiêu:** Đạt chất lượng ánh sáng & màu sắc **"như chụp từ máy ảnh ngoài đời"** của ảnh Forza — xóa bóng đổ mờ/cắt cụt, sơn xe phản chiếu đúng tán cây/đèn phố xung quanh, bỏ tông màu hoạt hình.
- **Phụ thuộc:** Phase 1.
- **Files chỉnh sửa / tạo mới:**
  - Tạo mới: `src/csm_shadows.js`, `src/env_probe.js`, `src/color_lut.js`.
  - Cập nhật: [src/world.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/world.js), [src/postfx.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/postfx.js) (qua `post_chain`), [src/weather.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/weather.js) (thêm thời tiết **`overcast`**).

#### Thiết kế kỹ thuật
1. **CSM 3 Tầng + Texel Snapping + Cascade Blend (`src/csm_shadows.js`):**
   - **Tầng 0 (`0.1–18 m`, `2048²`):** ~2 cm/texel, áp dụng **PCSS (Poisson Disk)** — bóng sát bánh xe sắc nét, bóng tán cây cách 8 m mềm tơi tự nhiên.
   - **Tầng 1 (`18–85 m`, `1536²`):** PCF mềm cho nhà phố, cột đèn, hàng cây.
   - **Tầng 2 (`85–360 m`, `1024²`):** cao ốc & sườn núi, **chỉ cập nhật mỗi 2–3 frame**.
   - Dùng layer loại bỏ vật nhỏ (lá khô, decal, prop vỉa hè) khỏi Tầng 1–2; bổ sung **Screen-Space Contact Shadow** (4–6 bước raymarch trên Shared DepthBuffer từ Phase 1) cho khe hở dưới lốp và vật thể nhỏ.
2. **Amortized Local Cubemap Reflection Probe Không Giật (`src/env_probe.js` — đã vá bẫy micro-stutter v2):**
   - Dùng cubemap **`128²`** (cho cả `Cao` lẫn `SieuThuc` — đủ sắc cho phản chiếu sơn cong & nhẹ gấp 4× `256²`), `CubeCamera(0.6, 400)` bám tại tâm xe + 1.2 m (ẩn mesh xe, bỏ `LAYER_MAIN_ONLY`).
   - **Chống khựng nhịp 10 Hz:** Chỉ kích hoạt chu kỳ chụp 6 mặt (1 mặt/frame) khi **xe dịch chuyển `> 3.5 m`** HOẶC thời gian/thời tiết thay đổi; khi đủ 6 mặt thì sinh PMREM vào `envB` ở **frame thứ 7** (tách khỏi frame vẽ mặt 6!) rồi **crossfade mượt 300 ms** giữa `envA` và `envB` trong shader vật liệu xe → **0 khựng khung hình, 0 giật phản chiếu!**
3. **AgX / Neutral + Natural 3D LUT + Auto-Exposure (`src/color_lut.js`):**
   - Mặc định **`THREE.AgXToneMapping`** cho mood nhiếp ảnh (bảo toàn sắc đỏ rượu vang siêu xe & xanh rừng trầm tốt hơn ACES), cho phép đổi so sánh **`THREE.NeutralToneMapping`** (Khronos PBR Neutral) trong menu thử nghiệm.
   - 4 preset LUT 3D (`32³` đóng gói dạng strip PNG nhỏ): `RealLife_Overcast`, `Coastal_Natural`, `Golden_Hour_Film`, `Night_Cinema`; `uSaturation` mặc định `0.94–1.00`.
   - **Auto-Exposure:** lấy mẫu độ sáng 16×16 từ HDR buffer, chuyển phơi sáng mượt (`tau = 0.8 s`, kẹp dải `[0.65, 1.85]`) khi ra/vào bóng rừng hoặc hầm.
   - Thêm thời tiết **`overcast`** trong `weather.js`: ánh trời khuếch tán sáng dịu (`sunIntensity ≈ 1.2`), mây dày mềm, tôn độ tương phản micro-specular trên sơn xe & mặt đường ẩm.

#### Tiêu chí nghiệm thu
- 4 ảnh chuẩn: (1) xe dưới tán cây (bóng tầng 0 sắc + tán lá phản chiếu trên nắp ca-pô), (2) dọc Trần Phú 200 m (không thấy đường cắt giữa các tầng bóng), (3) `overcast` (màu ảnh thật, không nhựa), (4) đêm Trần Phú (đèn đường phản chiếu trên sơn xe).
- Đo bằng `test/perf/run_gpu.ts`: CSM3 + Probe thêm **≤ 2.2 ms GPU** ở `Cao` và **`1% low` không xuất hiện gai khựng chu kỳ** lúc sinh PMREM.

> **Prompt giao việc cho Agent (Phase 2):**
> ```text
> Thực hiện Phase 2 trong `master_plan_aaa_webgame.md` (v3) tại `C:\Users\chaub\.gemini\antigravity\scratch\nhatrang-driving-web`. WebGLRenderer + GLSL.
> (1) `src/csm_shadows.js`: CSM 3 tầng (0–18m PCSS, 18–85m PCF, 85–360m update mỗi 2–3 frame), texel snapping, blend tầng, loại vật nhỏ khỏi tầng 1–2, thêm screen-space contact shadow dùng Shared DepthBuffer Phase 1; thay single shadow trong `src/world.js`.
> (2) `src/env_probe.js`: Cubemap `128²`, vẽ 1 mặt/frame CHỈ khi xe di chuyển > 3.5m hoặc đổi thời tiết/giờ, tách frame sinh PMREM sang frame thứ 7 + crossfade 300 ms giữa 2 buffer để tuyệt đối không giật `1% low`.
> (3) `src/color_lut.js` + `src/postfx.js` (qua post_chain): AgX (hỗ trợ so sánh NeutralToneMapping), 4 LUT 3D 32³, Auto-Exposure mượt; thêm thời tiết `overcast` trong `src/weather.js`.
> Kiểm chứng bằng 4 ảnh (bóng cây, Trần Phú xa, overcast, đêm) và đo `test/perf/run_gpu.ts` (kiểm tra `1% low`).
> ```

---

### GIAI ĐOẠN 3: Ưu Tiên #1 Cảm Giác Lái Mặt Đường + Kiến Trúc Đa Xe & Sơn Xe Siêu Thực

- **Mục tiêu:** Nâng tầm **Ưu tiên #1 (cảm giác lái xe thật nhất)** bằng vật lý mấp mô mặt đường, trượt nước bất đối xứng từng bánh & nhiệt phanh đổ đèo; đồng thời thoát khỏi hardcode 1 xe với `SimVehicle`, thêm **Siêu xe trình diễn** và bộ **Automotive Clearcoat Shader**.
- **Phụ thuộc:** Phase 0, Phase 0.5 (hưởng lợi từ Phase 2 nhưng chạy song song được ở Đợt 2).
- **Files chỉnh sửa / tạo mới:**
  - Tạo mới: `src/vehicles_db.js` (theo schema `src/core/vehicle_spec.js`), `src/surface_physics.js` (**Micro-Road Roughness, Hydroplaning 4 bánh, Loose Surface Drag, Brake & Tire Thermal**), `src/car_materials.js` (**Automotive Photoreal Shader**).
  - Tạo mới: `tools/vehicles/prepare_vehicle.py` (Blender 5.3 chuẩn hóa model có giấy phép: tách node bánh/vô lăng/gương/đèn, gán tên chuẩn, tạo LOD0/LOD1, nén Meshopt `-noq` + KTX2).
  - Cập nhật: [src/physics.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/physics.js) (tổng quát hóa `ViosVehicle` → `SimVehicle`, nối `surface_physics.js`, xuất telemetry 4 bánh), [index.html](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/index.html) (UI Garage chọn xe & sơn màu + nút bật/tắt Mini Telemetry Lái cho người chơi khó tính).

#### Thiết kế kỹ thuật
1. **Nâng cấp Cảm Giác Lái & Vật Lý Mặt Đường (`src/surface_physics.js` — phục vụ Ưu tiên #1!):**
   - **3 điều kiện bắt buộc:** (a) **Chỉ tạo cú dằn rời rạc ở nơi nhìn thấy có vật thật** (khe co giãn cầu, nắp cống/decal nhìn thấy được, gờ giảm tốc vàng, mặt đường đất/sỏi rừng — tuyệt đối không tạo "ổ gà tàng hình" trên mặt nhựa phẳng!), (b) có **công tắc bật/tắt** trong menu (`Mặt đường vật lý: BẬT/TẮT`), (c) **không sửa bất kỳ thông số nào trong `VIOS_CONFIG`**!
   - **Micro-Road Undulations & Road Furniture Feedback:** Cộng biên độ vật lý (`±6–14 mm` tại khe cầu/nắp cống/gờ giảm tốc có thật, `±25–45 mm` trên đường mòn đất sỏi rừng) trực tiếp vào khoảng cách raycast 4 bánh ở 120 Hz → kích hoạt chân thật `unsprungMass`, giảm chấn digressive và lò xo cổ `CockpitHead`.
   - **Trượt nước bất đối xứng từng bánh (Per-Wheel Hydroplaning):** Đọc chính xác hàm `puddleMask(wheelX, wheelZ)` giống hệt shader mặt đường ướt! Khi 2 bánh bên phải lao vào vũng nước mưa ở tốc độ > 65 km/h, riêng 2 bánh phải tụt độ bám + tăng lực cản nước kéo lệch vô lăng (`steerTorqueCol`) về phía vũng nước y hệt lái xe ngoài đời!
   - **Nhiệt độ Lốp & Mất Phanh Khi Đổ Đèo (Brake Fade + Thermal Disc Glow):** Đạp rà phanh liên tục xuống Đèo Khánh Lê làm đĩa phanh tăng nhiệt lên `450–700°C` (đĩa phanh sáng đỏ cam qua shader + lực phanh giảm nhẹ nếu quá nhiệt), khuyến khích người lái **về số thấp phanh động cơ (Engine Braking)** chuẩn kỹ thuật đổ đèo Việt Nam!
   - **Mini Telemetry Lái (tùy chọn tắt/bật trong Drawer):** G-Force circle, độ nén 4 phuộc, tỷ lệ trượt từng lốp (FL/FR/RL/RR), nhiệt đĩa phanh — giúp kiểm chứng & thưởng thức vật lý 120 Hz.
2. **Đa Phương Tiện (`src/vehicles_db.js` & `SimVehicle`):**
   - **`vios_15emt` (xe chính):** kế thừa nguyên xi `VIOS_CONFIG` — **bắt buộc chứng minh bằng log so sánh rằng xe Vios lái y hệt trước refactor trên đường phẳng khô**.
   - **`supercar_gt` (siêu xe trình diễn lấy cảm hứng 911 GT3 RS 992):** ~1450 kg, động cơ đặt sau (~40/60), RWD, Flat-6 4.0L NA (~518 hp @ 8500 RPM, redline 9000), hộp số 7 cấp ly hợp kép (60 ms + rev-match blip), downforce khí động tăng theo $v^2$ (~400 kg @ 200 km/h), phanh gốm chịu nhiệt cao, màu mặc định đỏ rượu vang metallic.
   - **Nguồn & Pháp lý:** Lấy model có giấy phép cho phép phân phối lại (CC0 / CC-BY có ghi công), ghi đầy đủ vào `docs/ASSETS_LICENSES.md`, chuẩn hóa bằng Blender 5.3. Bản công khai dùng **tên hư cấu, không logo**. Không dựng xe từ số 0 bằng script Python.
3. **Automotive Photoreal Shader (`src/car_materials.js`):**
   - `MeshPhysicalMaterial` clearcoat `1.0`, `clearcoatRoughness: 0.035`, `anisotropy` có sẵn cho vân carbon/kim loại xước + `onBeforeCompile` thêm **Micro-Flake Normal** (fade sau 12 m) + **Fresnel Velvet Darkening** (đỏ rượu vang sâu góc thẳng, rực góc nghiêng).
   - **Bùn/nước bám động** (`uDirt` tăng khi chạy đường đất/cát, rửa khi mưa; `uRainWet` giọt nước trên clearcoat) + **Bóng tiếp xúc 2 lớp bám pháp tuyến mặt đất** dưới 4 bánh (đặc 0.88 dưới vết lốp + mềm 0.55 dưới gầm). **Không có hư hại va chạm.**

#### Tiêu chí nghiệm thu
- Chứng minh bằng log so sánh: Vios chạy bài thử tăng tốc 0–100, phanh 100–0, đánh lái slalom trên đường khô phẳng khớp sai số `< 1%` với trước refactor.
- Kiểm thử thực tế: lao 1 bên bánh vào vũng nước mưa ở 80 km/h thấy vô lăng kéo lệch & telemetry trượt bánh tăng đúng bên; đổ đèo rà phanh thấy đĩa phanh nóng lên; đổi qua lại giữa Vios & Siêu xe 10 lần không leak `renderer.info.memory`.
- Ảnh cận siêu xe đỏ rượu vang: rõ clearcoat, carbon cánh gió, đèn hậu LED, bóng tiếp xúc dính chặt đất; đủ mục giấy phép trong `docs/ASSETS_LICENSES.md`.

> **Prompt giao việc cho Agent (Phase 3):**
> ```text
> Thực hiện Phase 3 trong `master_plan_aaa_webgame.md` (v3) tại `C:\Users\chaub\.gemini\antigravity\scratch\nhatrang-driving-web`.
> (1) Tạo `src/surface_physics.js` (mấp mô mặt đường CHỈ tại vật thể nhìn thấy được như khe cầu/nắp cống/gờ giảm tốc/đường sỏi rừng + có công tắc bật/tắt + KHÔNG sửa bất kỳ số nào trong `VIOS_CONFIG`; hydroplaning bất đối xứng từng bánh khớp puddle mask; nhiệt độ lốp & brake fade đổ đèo) + Mini Telemetry tùy chọn.
> (2) Refactor `src/physics.js` sang `SimVehicle` dùng `src/core/vehicle_spec.js` + `src/vehicles_db.js` (`vios_15emt` giữ nguyên VIOS_CONFIG + `supercar_gt`). Chứng minh bằng log Vios lái y hệt trên mặt phẳng khô; không thêm hư hại va chạm.
> (3) Tạo `src/car_materials.js` (Clearcoat + Micro-Flake + Fresnel + anisotropy có sẵn cho carbon + brake glow + bùn/nước động + bóng tiếp xúc 2 lớp bám mặt đất).
> (4) Tìm model siêu xe giấy phép CC0/CC-BY (ghi `docs/ASSETS_LICENSES.md`, tên hư cấu không logo), chuẩn hóa bằng `tools/vehicles/prepare_vehicle.py` (Blender 5.3, nén Meshopt `-noq` + KTX2) và gắn Garage chọn xe/màu qua registry.
> Kiểm chứng đổi xe 10 lần không leak, ảnh Chase & Cockpit từng xe, 0 lỗi console.
> ```

#### Phase 3B (Tùy chọn, làm sau): Xe tải nhẹ & Xe khách
- `truck_light` (~5 tấn có tải, diesel turbo, 6MT, ngồi cao ~2.1 m, gương đôi cầu lồi) & `bus_29` (~6.9 tấn, treo mềm, phanh hơi có độ trễ) — tên chung chung, không logo hãng. Chỉ triển khai khi chủ dự án yêu cầu thêm sau khi Phase 3–4 ổn định.

---

### GIAI ĐOẠN 4: Khoang Lái Chuẩn ETS2 (Gương F4 + Gương Cầu Lồi + Màn Hình Taplo + Gạt Mưa 3D + Cần Số/Bàn Đạp)

- **Mục tiêu:** Khi bấm `V` vào **Cockpit**, người chơi có trải nghiệm y hệt ảnh tham chiếu 1: 3 gương soi rõ mặt đường, chỉnh ghế/gương bằng `F4`, màn hình taplo sống (GPS + Camera lùi), cần gạt mưa 3D quét sạch hạt mưa khúc xạ trên kính lái, vô lăng & cần số chuyển động thật.
- **Phụ thuộc:** Phase 3.
- **Files chỉnh sửa / tạo mới:**
  - Cập nhật: [src/mirrors.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/mirrors.js) (đọc danh sách gương từ `vehicleSpec.mirrors`, thêm **gương cầu lồi** `curb`/`wide`, API chỉnh góc yaw/pitch lưu `localStorage`, **tắt hẳn render gương khi ở ngoài Cockpit** & chỉ render gương trong Camera Frustum).
  - Tạo mới: `src/ets2_seat_ui.js` (**Phím `F4`** từ `keymap.js`: chỉnh ghế X/Y/Z, FOV 45°–80°, góc xoay từng gương trực tiếp; chặn `F4` mặc định nhưng **giữ nguyên `Alt+F4`**!).
  - Tạo mới: `src/infotainment.js` (**Phím `F2`** từ `keymap.js` đổi 3 tab trên màn hình taplo sống: **(1) Bản đồ dẫn đường**, **(2) Camera lùi góc rộng ~125° + vạch đánh lái cong Ackermann + cảm biến khoảng cách tự bật khi cài số `R`**, **(3) Thông tin chuyến đi & xe**: quãng đường, tốc độ TB, nhiên liệu, nhiệt độ nước & phanh).
  - Tạo mới: `src/windshield_wipers.js` (**Phím `X`** từ `keymap.js` chỉnh 4 nấc: Tắt / Ngắt quãng / Chậm / Nhanh — shader giọt mưa khúc xạ 3D trên mesh `Windshield_Glass` thay canvas 2D `#rain-glass` + 2 cần gạt nước 3D xoay xóa sạch vệt hình quạt bằng Wipe-Mask `128×64`).
  - Cập nhật: [src/cluster.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/cluster.js) (đèn báo phanh tay, hazard, ABS, TRC, nhiệt phanh).
  - Tạo mới: `src/cockpit_rig.js` (cần số H-pattern, 3 bàn đạp 3D, cần xi-nhan; tùy chọn 2 tay IK nắm vô lăng bật/tắt được).

#### Tiêu chí nghiệm thu
- Cockpit cả Vios & Siêu xe: thấy rõ 3 gương; bấm `F4` chỉnh ghế/gương và **reload trang vẫn giữ đúng cài đặt**.
- Trời mưa + bấm `X`: 2 cần gạt 3D chuyển động, quét sạch vệt mưa hình quạt, ban đêm đèn phố khúc xạ qua giọt mưa.
- Vào số `R`: màn hình taplo lập tức bật Camera Lùi thật + vạch cong xoay theo góc lái; ở `Chase`/`Hood`, gương & taplo tốn `0 ms` (xác nhận qua `PerfPanel F3`).
- Tuyệt đối không có bất kỳ tab hay logic nào của sa hình/chíp; không trùng phím nào trong `keymap.js`.

> **Prompt giao việc cho Agent (Phase 4):**
> ```text
> Thực hiện Phase 4 trong `master_plan_aaa_webgame.md` (v3) tại `C:\Users\chaub\.gemini\antigravity\scratch\nhatrang-driving-web`.
> (1) Nâng `src/mirrors.js` (đa xe theo `vehicleSpec`, gương cầu lồi, tắt hẳn khi ở ngoài Cockpit, frustum-cull gương);
> (2) Tạo `src/ets2_seat_ui.js` (F4 chỉnh ghế/FOV/gương lưu localStorage, không chặn Alt+F4), `src/infotainment.js` (phím F2: GPS / Camera lùi tự bật số R + vạch Ackermann / Thông tin chuyến đi & nhiệt xe), `src/windshield_wipers.js` (phím X 4 nấc, shader kính lái 3D khúc xạ mưa + 2 cần gạt 3D + Wipe-Mask), `src/cockpit_rig.js` (cần số, bàn đạp, tay IK tùy chọn). Mọi phím lấy từ `src/core/keymap.js`. KHÔNG thêm bất cứ gì về sa hình/chíp.
> Ảnh kiểm chứng: Cockpit ban ngày (3 gương + đồng hồ + GPS), Cockpit số R (camera lùi), Cockpit mưa đang gạt nước; kiểm tra F3 xác nhận gương tắt ở Chase cam.
> ```

---

### GIAI ĐOẠN 5: ~~Sân Sa Hình + Chíp~~ — ĐÃ LOẠI BỎ VĨNH VIỄN

> Giữ trống số Phase để tránh lệch tham chiếu giữa các nhánh git và tài liệu cũ. Không Agent nào được thêm lại bất kỳ tính năng sát hạch nào.

---

### GIAI ĐOẠN 6: Rừng Nhiệt Đới Khánh Hòa Siêu Thực (6A: Đèo Khánh Lê • 6B: Hòn Bà)

- **Mục tiêu:** Đạt độ chân thực ảnh chụp ngang tầm ảnh tham chiếu 2 cho cảnh rừng núi Khánh Hòa — **đúng địa lý và đúng hệ thực vật nhiệt đới thường xanh Việt Nam**.
- **Phụ thuộc:** Phase 0, Phase 1 (TAA khử shimmer lá), Phase 2 (CSM3 + Local Probe + Overcast).
- **Phạm vi tách rõ 2 bước:**
  - **6A (Làm trước):** Nâng cấp toàn bộ rừng dọc **Đèo Khánh Lê (QL27C)** đã có trong `src/world_cities.js`.
  - **6B (Làm sau 6A):** Tạo vùng **Hòn Bà** tách biệt hoàn toàn (không nối vào Đèo Khánh Lê!). Vì `osm_nhatrang.json.gz` hiện tại chưa phủ vùng Cam Lâm, tạo script `tools/biome/fetch_honba_osm_dem.py` tải dữ liệu OSM + Copernicus/SRTM DEM cho **đoạn mẫu 3–5 km rừng đỉnh Hòn Bà** (tuyến rẽ từ QL1A → Suối Cát → khu nhà bác sĩ Yersin đỉnh ~1.578 m, tọa độ quanh `12.115°N, 108.948°E`), thêm nút dịch chuyển **`7. Rừng Hòn Bà`** (`Digit7` trong `keymap.js`).
- **Hệ thực vật chuẩn Khánh Hòa:** Rừng nhiệt đới thường xanh nhiều tầng — cây gỗ lá rộng thân cong vỏ rêu, dây leo, cụm tre nứa, dương xỉ lớn, đá granite phủ rêu ẩm, **thảm lá mục nâu sẫm ẩm ướt** (tuyệt đối KHÔNG dùng lá vàng cam mùa thu châu Âu).
- **Files chỉnh sửa / tạo mới:**
  - Texture scan CC0 (Poly Haven / ambientCG: đất ẩm, bùn ướt, vỏ cây rêu, đá rêu, thảm lá rừng) → resize 2K → nén KTX2, ghi đầy đủ nguồn/giấy phép vào `docs/ASSETS_LICENSES.md`. `tools/biome/bake_forest_pbr.py` chỉ bake bổ sung phần thiếu.
  - Tạo mới: `tools/biome/build_forest_kit.py` (Blender 5.3 Geometry Nodes: 5 loài cây LOD0 `2.500–4.500` tris / LOD1 `~700` tris / LOD2 cross-billboard `> 90 m`, 3 bụi dương xỉ, cụm tre, 4 cụm đá rêu/thân gỗ đổ, cụm lá mục 3D), `tools/biome/fetch_honba_osm_dem.py` (6B), `src/terrain_forest.js`, `src/foliage_shader.js`.
  - Cập nhật: [src/world_cities.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/world_cities.js), [src/world.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/world.js), [src/vfx_car.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/vfx_car.js) (hạt lá khô & bùn bắn sau lốp).

#### Thiết kế kỹ thuật
1. **Height-Blended 4-Layer Terrain Splatting + POM gần (`src/terrain_forest.js`):**
   - Lớp 1 (vệt bánh): đất nâu ẩm + **Micro-Puddle (`roughness 0.05–0.12`)** phản chiếu ánh trời overcast.
   - Lớp 2 (giữa & mép đường): thảm lá mục với **Steep POM 8 bước CHỈ chạy trong bán kính ≤ 25 m quanh camera ở preset `Cao`/`Siêu Thực`** (ngoài 25 m tắt POM về Normal Map để giữ FPS!).
   - Lớp 3 (taluy): rêu xanh ẩm + đá granite; Lớp 4: nước đọng rãnh theo `weather.wetness`.
2. **GPU-Instanced 3D Scatter theo ô 25 m × 25 m:**
   - Kích hoạt trong bán kính 45 m: 15k (`Vừa`) / 35k (`Cao`) / 60k (`Siêu Thực`).
   - Truyền `uWheelPos[4]` làm cỏ/dương xỉ rạp khi bánh xe lăn qua; **lá khô nhỏ và cỏ đặt `castShadow = false`** (chỉ thân cây và bụi dương xỉ lớn đổ bóng CSM để tiết kiệm draw call!).
3. **Foliage SSS + Bóng Đốm Tán Lá (`src/foliage_shader.js`):**
   - Truyền sáng xuyên lá: `pow(clamp(dot(viewDir, -lightDir + normal * 0.45), 0.0, 1.0), 3.0) * translucencyMask * vec3(0.42, 0.65, 0.14)`.
   - Alpha-hash thân thiện TAA + `customDepthMaterial` (`alphaTest: 0.45`) để bóng đốm lá rơi thật từ CSM Tầng 0 xuống mui siêu xe + gió phân tầng thân/cành/lá.

#### Tiêu chí nghiệm thu
- Đặt siêu xe màu đỏ rượu vang ở 6A (và 6B khi hoàn thành), thời tiết `overcast`, góc 3/4 phía sau: thấy rõ lá mục 3D, vũng đất ướt phản chiếu trời, dương xỉ, cây thân cong vỏ rêu, tán cây phản chiếu sắc trên clearcoat, bóng tiếp xúc bánh xe đặc tự nhiên — **mang rõ bản sắc rừng nhiệt đới Việt Nam**.
- Đo bằng `test/perf/run_gpu.ts` trên GPU thật: **≥ 55 FPS** ở preset `Cao`; draw calls pass chính khu rừng `< 120`, pass bóng `< 150`.
- 6B: xác minh tuyến đường Hòn Bà khớp tọa độ OSM thật và tổng dung lượng thêm nằm gọn trong trần 700 MB.

> **Prompt giao việc cho Agent (Phase 6):**
> ```text
> Thực hiện Phase 6 trong `master_plan_aaa_webgame.md` (v3) tại `C:\Users\chaub\.gemini\antigravity\scratch\nhatrang-driving-web`. Làm 6A (rừng Đèo Khánh Lê) xong và nghiệm thu trước, rồi mới làm 6B (Hòn Bà).
> (1) Dùng texture scan CC0 (Poly Haven / ambientCG) chuyển 2K KTX2, ghi `docs/ASSETS_LICENSES.md`. Viết `tools/biome/build_forest_kit.py` (Blender 5.3 Geometry Nodes: 5 loài cây nhiệt đới thường xanh LOD0–2, tre, dương xỉ, đá rêu, lá mục nâu sẫm — KHÔNG rừng thu châu Âu).
> (2) Viết `src/terrain_forest.js` (Height-blend 4 lớp, POM 8 bước chỉ trong 25m ở Cao/SieuThuc, micro-puddle, scatter GPU-Instanced ô 25m có `uWheelPos[4]`, lá nhỏ `castShadow=false`) và `src/foliage_shader.js` (SSS, alpha-hash TAA, bóng đốm CSM).
> (3) 6B: Viết `tools/biome/fetch_honba_osm_dem.py` tải OSM+DEM riêng cho đoạn 3–5 km rừng đỉnh Hòn Bà (`12.115°N, 108.948°E`, nút teleport `Digit7`), KHÔNG nối vào Đèo Khánh Lê.
> Kiểm chứng: ảnh siêu xe đỏ trong rừng overcast + đo `test/perf/run_gpu.ts` trên GPU thật (≥ 55 FPS ở Cao).
> ```

---

### GIAI ĐOẠN 7: Phản Chiếu SSR Dùng Chung Normal, Khí Quyển Volumetric & Lưới Đèn 2.5D Siêu Nhẹ

- **Mục tiêu:** Đưa đêm mưa Trần Phú, sương mù thung lũng Đèo Khánh Lê và tia nắng xuyên tán rừng lên đẳng cấp AAA mà vẫn giữ CPU/GPU trong ngân sách 60 FPS.
- **Phụ thuộc:** Phase 1 (Shared Depth/Normal + Velocity), Phase 2 (CSM3 + Local Probe).
- **Files chỉnh sửa / tạo mới:**
  - Tạo mới: `src/ssr_pass.js`, `src/volumetrics.js`, `src/light_grid_2d.js` (**Lưới đèn 2.5D World-Space 16×16 thay thế cụm 3D nặng CPU của v2!**).
  - Cập nhật: [src/postfx.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/postfx.js) (qua `post_chain`), [src/road_reflection.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/road_reflection.js), [src/sky_clouds.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/sky_clouds.js) (tùy chọn mây 3D chỉ ở `SieuThuc`).

#### Thiết kế kỹ thuật
1. **Half-Res SSR Dùng Chung Shared Normal (`src/ssr_pass.js`):**
   - Đọc trực tiếp Depth + Flat-Aware Normal từ `src/shared_gbuffer.js` (Phase 1) → **0 tốn thêm pass vẽ cảnh và không bị lỗi normal đen trên đường OSM!**
   - Chỉ bắn tia ở pixel có `roughness < 0.55`; raymarch tuyến tính có bước thích nghi (nâng lên Hi-Z nếu cần) + lọc bilateral & temporal (dùng velocity từ Phase 1); khi tia ra ngoài khung hình rơi mượt về `Local Cubemap Probe`.
2. **Volumetric Height Fog & CSM Godrays (`src/volumetrics.js`):**
   - Sương theo độ cao $f(y) = d_0 \cdot e^{-k \cdot \max(0, y - y_0)}$ tạo biển mây dưới thung lũng Đèo Khánh Lê / Hòn Bà.
   - Godrays chạy ở **1/2 độ phân giải**: raymarch 12–16 bước có Blue Noise Jitter dò trực tiếp CSM Tầng 1–2 + bilateral upsample → tia nắng cắt khe cây rừng và cao ốc Trần Phú lúc bình minh chỉ tốn ~`0.7 ms`.
   - Nón sáng đèn pha & đèn đường volumetric tự bật theo cường độ mưa/sương/đêm.
3. **Lưới Đèn Cục Bộ 2.5D World-Space (`src/light_grid_2d.js` — cải tiến lớn so với v2):**
   - Thay vì chia 16×9×24 = 3.456 cụm 3D trên CPU mỗi frame, dùng lưới mặt bằng **16×16 ô (= 256 ô)** bao quanh vị trí xe (`240 m × 240 m`, mỗi ô `15 m × 15 m`).
   - Mỗi frame CPU chọn top 64–96 đèn gần nhất (đèn đường Trần Phú, đèn giao thông xanh/đỏ, đèn pha/phanh xe AI), phân vào các ô giao với bán kính đèn (tối đa **8 đèn/ô**) → chỉ tốn **< 0.15 ms CPU**!
   - Đóng gói vào 2 `DataTexture` nhỏ (`tLightData`, `tLightGrid`) → fragment shader đường/xe/nhà tra cứu $O(1)$ theo `(worldPos.xz - uGridOrigin) / 15.0` và chỉ duyệt tối đa 8 đèn của ô mình!

#### Tiêu chí nghiệm thu
- 3 ảnh chuẩn: (1) đêm mưa Trần Phú (đèn đường + đèn phanh xe AI chiếu sáng & phản chiếu thật trên nhựa đường ẩm), (2) bình minh rừng 6A/6B (Godrays cắt khe cây), (3) sáng sớm Đèo Khánh Lê (biển sương thung lũng).
- Đo `test/perf/run_gpu.ts`: tổng SSR + Volumetrics + Light Grid **≤ 2.8 ms GPU** ở `Siêu Thực`, CPU lưới đèn **< 0.3 ms**.

> **Prompt giao việc cho Agent (Phase 7):**
> ```text
> Thực hiện Phase 7 trong `master_plan_aaa_webgame.md` (v3) tại `C:\Users\chaub\.gemini\antigravity\scratch\nhatrang-driving-web`. WebGLRenderer + GLSL, đăng ký qua `post_chain.js`.
> (1) `src/ssr_pass.js`: SSR 1/2 độ phân giải đọc trực tiếp Shared Depth + Flat-Aware Normal từ Phase 1 (không vẽ lại normal riêng), lọc temporal dùng velocity Phase 1, fallback Local Cubemap.
> (2) `src/volumetrics.js`: Height Fog thung lũng + Godrays 1/2 res dò CSM có Blue Noise + nón sáng đèn pha/đèn đường.
> (3) `src/light_grid_2d.js`: Lưới đèn 2.5D World-Space 16×16 ô (15 m/ô, tối đa 8 đèn/ô, <0.15 ms CPU), inject vào mặt đường & xe.
> (4) Mây 3D trong `src/sky_clouds.js` chỉ bật ở `SieuThuc`.
> Kiểm chứng bằng 3 ảnh (đêm mưa Trần Phú, bình minh rừng, sáng Đèo Khánh Lê) và đo `test/perf/run_gpu.ts`.
> ```

---

### GIAI ĐOẠN 8: Đô Thị Nha Trang & Hạ Tầng Đường Bộ (Decals + Bó Vỉa 3D + Mặt Tiền KTX2 + Biển Báo QCVN 41:2024)

- **Mục tiêu:** Đường phố Nha Trang có chiều sâu vi mô như ảnh thật: nắp cống, vết vá nhựa, bó vỉa bo cạnh, mặt tiền phố biển có ban công/mái hiên, biển báo tốc độ theo quy chuẩn hiện hành **QCVN 41:2024/BGTVT**.
- **Phụ thuộc:** Phase 0, Phase 0.5.
- **Files chỉnh sửa / tạo mới:**
  - Tạo mới: `src/road_decals.js` (Atlas 2K KTX2 16 decal Việt Nam dùng `InstancedMesh` theo từng tile 500 m, ~1 draw call/ô phố).
  - Cập nhật: [tools/city/build_city.py](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/tools/city/build_city.py) (nâng bó vỉa `NT_Ground` thành **bó vỉa 3D bo cạnh** có ram dốc ngã tư; mở rộng & kiểm toán vùng đệm dọn nhà OSM procedural đang có ở dòng 623 quanh Tháp Bà Po Nagar, Chùa Long Sơn, Nhà Thờ Núi).
  - Cập nhật: [tools/city/build_shop_kit.py](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/tools/city/build_shop_kit.py) & [src/facades_nt.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/facades_nt.js) (mở rộng shop/khách sạn PBR KTX2 dọc Trần Phú, Nguyễn Thiện Thuật, Thái Nguyên, Lê Thánh Tôn; ban công lõm, cục nóng máy lạnh, mái hiên; biển hiệu tiếng Việt **tên hư cấu** có `emissiveIntensity` tăng về đêm).
  - Tạo mới: `src/vn_signage.js` & cập nhật [tools/city/gen_street_signs.py](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/tools/city/gen_street_signs.py) — biển báo chuẩn **QCVN 41:2024/BGTVT** (Thông tư 51/2024/TT-BGTVT, hiệu lực 01/01/2025) & tốc độ luật định **Thông tư 38/2024/TT-BGTVT**:
    - Đọc trực tiếp **105 đoạn `maxspeed` thật** có sẵn trong `osm_nhatrang.json.gz` để cắm biển báo vật lý; với **3.964 đoạn còn lại không có thẻ `maxspeed`**, áp tốc độ mặc định nội đô theo **Thông tư 38/2024/TT-BGTVT** (**60 km/h** cho đường đôi / một chiều ≥ 2 làn; **50 km/h** cho đường hai chiều không dải phân cách) để hiển thị chuẩn trên GPS HUD (chỉ cắm biển vật lý tại vị trí chuyển tốc độ/có thẻ OSM để tránh rải dày đặc).
    - Biển chỉ hướng xanh (Đà Lạt, Cam Ranh, Tuy Hòa), khu đông dân cư, cấm vượt.
    - **Không dựng trạm thu phí BOT/ETC giả trong nội đô Nha Trang** (5 node `barrier=toll_booth` trong `osm_nhatrang.json.gz` đều là cổng nội thành/bãi giữ xe — 2 điểm tên `"Mien Phe"` — và 1 way là cầu gỗ xe máy Phú Kiểng, không phải trạm BOT quốc lộ).

#### Tiêu chí nghiệm thu
- Ảnh cận mặt đường Trần Phú & ngã tư Nguyễn Thiện Thuật: thấy rõ bó vỉa 3D bo cạnh, nắp cống, vết vá đường, biển báo QCVN 41:2024, shop PBR có ban công/mái hiên (không có tên thương hiệu thật).
- Ảnh kiểm tra khuôn viên Tháp Bà Po Nagar, Chùa Long Sơn, Nhà Thờ Núi: sạch hoàn toàn nhà OSM procedural xâm lấn.

> **Prompt giao việc cho Agent (Phase 8):**
> ```text
> Thực hiện Phase 8 trong `master_plan_aaa_webgame.md` (v3) tại `C:\Users\chaub\.gemini\antigravity\scratch\nhatrang-driving-web`.
> (1) Tạo `src/road_decals.js` (Atlas 2K KTX2 16 decal mặt đường VN, InstancedMesh theo tile 500m);
> (2) Cập nhật `tools/city/build_city.py` (chạy bằng `uv run --with shapely --with pyproj --with numpy python ...`): nâng bó vỉa thành 3D bo cạnh + mở rộng kiểm toán vùng đệm dọn nhà OSM quanh Po Nagar / Chùa Long Sơn / Nhà Thờ Núi;
> (3) Nâng `build_shop_kit.py` + `src/facades_nt.js` (shop PBR KTX2, ban công, mái hiên, biển LED tên hư cấu);
> (4) Tạo `src/vn_signage.js` theo QCVN 41:2024/BGTVT: lấy 105 đoạn `maxspeed` thật từ `osm_nhatrang.json.gz` và áp tốc độ mặc định 60/50 km/h theo Thông tư 38/2024/TT-BGTVT cho phần còn lại trên GPS HUD (không dựng trạm BOT/ETC giả trong nội đô).
> Kiểm chứng bằng ảnh cận mặt đường, 3 di tích lớn, và biển báo góc minimap. 0 lỗi console.
> ```

---

### GIAI ĐOẠN 9: Giao Thông Việt Nam Thông Minh (Lane-Graph IDM) & Đám Đông Người Đi Bộ VAT

- **Mục tiêu:** Thành phố Nha Trang có nhịp sống giao thông Việt Nam tự nhiên: ô tô và **xe máy** đi đúng làn, xi-nhan khi rẽ, xếp hàng dừng đèn đỏ không xuyên nhau, và 250+ người đi bộ Blender có chuyển động xương thật tốn ≤ 4 draw calls.
- **Phụ thuộc:** Phase 0, Phase 8.
- **Files chỉnh sửa / tạo mới:**
  - Tạo mới: `tools/city/build_lane_graph.py` (từ `osm_nhatrang.json.gz` → đồ thị làn có hướng, kết nối ngã tư, đèn tín hiệu, tách làn ô tô / làn xe máy sát lề phải → `assets/data/nt_lane_graph.bin`).
  - Tạo mới: `tools/char/build_npc_vat.py` (Blender 5.3 bake 4 mẫu người đi bộ — du khách, dân địa phương, học sinh/sinh viên, công nhân — gồm Idle/Walk/CrossStreet ra **VAT lưu Half-Float thô `.bin` hoặc PNG 16-bit**, **TUYỆT ĐỐI KHÔNG nén KTX2/BasisU** để đỉnh không rung giật!).
  - Cập nhật: [tools/city/build_traffic_kit.py](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/tools/city/build_traffic_kit.py) (xe máy có người lái đội mũ bảo hiểm, taxi, SUV 7 chỗ, xe buýt, xe tải nhỏ — **kiểu dáng chung không logo/tên hãng**, tách vật liệu đèn pha/phanh/xi-nhan; gắn cờ `userData.dynamicMotion = true` để Phase 1 TAA Velocity Pass không làm nhòe xe AI!).
  - Nâng cấp lớn: [src/traffic_nt.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/traffic_nt.js) (**Intelligent Driver Model (IDM)** trên `nt_lane_graph.bin` + VAT Crowd Instancing).

#### Thiết kế kỹ thuật
1. **IDM trên Lane Graph:** Spatial hash 20 m dò xe phía trước (kể cả xe người chơi); đèn phanh sáng khi `accel < -1.2 m/s²`; xi-nhan nhấp nháy ~35 m trước khi rẽ; xe máy chạy làn phải, nghiêng thân vào cua $\theta = \arctan(v^2 / (gR))$; bị chắn đường thì phanh gấp + nháy pha + bấm còi.
2. **VAT Người đi bộ:** 30 khung/hoạt ảnh, 4 mẫu mesh → tối đa 4 draw calls (`aPhaseColor`: pha bước, tốc độ, màu trang phục); dừng chờ đèn đỏ & qua đường trên vạch kẻ ngựa vằn.

#### Tiêu chí nghiệm thu
- Quan sát 30 s tại ngã tư Trần Phú – Lê Thánh Tôn: xe xếp hàng đèn đỏ thẳng, rẽ có xi-nhan, đèn phanh sáng đúng lúc, xe máy nghiêng vào cua, **không xe nào đâm xuyên nhau**, không kéo bóng ma TAA.
- Cận vỉa hè Quảng trường 2/4: người đi bộ đúng tỷ lệ, bước chân mượt không rung giật, toàn bộ đám đông `≤ 4 draw calls`.

> **Prompt giao việc cho Agent (Phase 9):**
> ```text
> Thực hiện Phase 9 trong `master_plan_aaa_webgame.md` (v3) tại `C:\Users\chaub\.gemini\antigravity\scratch\nhatrang-driving-web`.
> (1) `tools/city/build_lane_graph.py` → `assets/data/nt_lane_graph.bin`;
> (2) `tools/char/build_npc_vat.py` (Blender 5.3, 4 mẫu người đi bộ VN, VAT lưu Half-Float `.bin` hoặc PNG 16-bit, KHÔNG nén KTX2);
> (3) Nâng `build_traffic_kit.py` (xe máy có người lái đội mũ, taxi, SUV, buýt, tải nhỏ — không logo hãng — đèn phanh/xi-nhan tách riêng, gắn `userData.dynamicMotion = true` cho TAA Velocity Pass);
> (4) Nâng `src/traffic_nt.js` (IDM, xi-nhan, đèn phanh, còi khi bị chắn, người đi bộ VAT ≤ 4 draw calls).
> Kiểm chứng tại ngã tư Trần Phú – Lê Thánh Tôn & Quảng trường 2/4 + đo `test/perf/run_gpu.ts`.
> ```

---

### GIAI ĐOẠN 10: Âm Thanh Không Gian & Phản Hồi Tay Cầm Chuyên Sâu (Ưu Tiên #1)

- **Mục tiêu:** Đưa cảm giác lái bằng **tay cầm** và **âm thanh mô phỏng** lên tầm Forza/ETS2: tiếng Flat-6 9000 RPM + nổ pô của siêu xe, cách âm khoang lái + hạ kính phím `Y`, vang hầm/phố hẹp, tiếng lốp trên lá/sỏi rừng, và **rung tay cầm 2 motor phản ánh trực tiếp độ bám lốp, trượt đầu/đuôi, ABS 10 Hz và độ nhám mặt đường**!
- **Phụ thuộc:** Phase 3 (Surface Physics & Telemetry), Phase 4 (Cockpit) (+ nối thêm bề mặt rừng từ Phase 6).
- **Files chỉnh sửa / tạo mới:**
  - Nâng cấp: [src/engine-worklet.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/engine-worklet.js) (đa hồ sơ theo `vehicleSpec.audioProfile`: `vios_i4` 1-3-4-2 êm + hú số lùi; `supercar_flat6` 1-6-2-4-3-5 rít 5.500→9.000 RPM + **nổ pô overrun pops** khi nhả ga trên 4.500 RPM; thêm `truck_diesel`/`bus_diesel` nếu triển khai Phase 3B).
  - Tạo mới: `src/audio_reverb.js` (Synthetic Impulse Responses cho `ConvolverNode`: `OpenCoast`, `DenseForest`, `UrbanCanyon`, `TunnelUnderpass`, `CabinInterior` — crossfade theo vị trí xe & camera; ở Cockpit lọc thông thấp `1800 Hz`, **phím `Y` hạ/nâng kính cửa sổ** mở dần lên `14000 Hz`!).
  - Cập nhật: [src/audio.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/audio.js) (tiếng lốp theo bề mặt: nhựa khô, nhựa ướt, lá khô/sỏi rừng, cát biển; âm thanh môi trường theo vùng: sóng biển Trần Phú, chim & gió rừng, còi tàu Ga Nha Trang; tiếng xi-nhan & gạt mưa trong cabin).
  - Nâng cấp: [src/gamepad.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/gamepad.js) (**Ưu tiên cao cho tay cầm — kế thừa nguyên hệ thống rung đã hoàn thiện!**):
    - **QUAN TRỌNG:** `gamepad.js` (dòng 795–966) **ĐÃ có sẵn hệ thống `updateHaptics()` hỗ trợ cả `trigger-rumble` (cò Xbox) lẫn `dual-rumble`** rất đầy đủ (ABS thật theo cờ xả áp `car.absDump`, SAT drop trượt đầu, trượt đuôi, máy ì, sang số, mặt đường trái/phải, quẹt tường, va chạm). **TUYỆT ĐỐI KHÔNG viết lại từ đầu!**
    - Chỉ **mở rộng nhẹ & tổng quát cho đa xe**:
      1. Nối thêm tín hiệu bề mặt mới từ Phase 3/6 (**sỏi, lá khô rừng, khe cầu, trượt nước từng bên bánh**) vào kênh `_hRoadL` / `_hRoadR` & hydroplane hiện có.
      2. Sửa 2 chỗ đang hardcode cho Vios FWD trong [src/gamepad.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/gamepad.js#L929-L935): đổi `car.frontSlipLong` → `car.drivenSlipLong` (để cò phải rung đúng khi bánh sau của siêu xe RWD quay trơn!) và đổi ngưỡng rung vòng tua cứng `5000` → `redline * 0.78` (để siêu xe 9000 RPM không rung liên tục từ 5000 RPM!).
      3. Thêm bảng UI tùy chỉnh deadzone, độ cong cần/cò phanh, độ nhạy lái (lưu `localStorage`).
    - **Vô lăng (hỗ trợ thêm):** Gamepad API nhận trục & UI hiệu chỉnh góc 270°–900°, bàn đạp riêng. Không làm WebHID FFB trừ khi chủ dự án yêu cầu thử nghiệm riêng.

#### Tiêu chí nghiệm thu
- Không clipping/NaN trên mọi hồ sơ động cơ; chuyển Cockpit ↔ Chase và bấm `Y` hạ kính nghe rõ sự thay đổi cách âm & reverb.
- Lái vào rừng nghe tiếng chim/gió + lốp nghiến lá/sỏi; lái ra Trần Phú nghe sóng biển stereo.
- Cắm tay cầm Xbox/PS trên Chrome: cảm nhận rõ từng nhịp ABS, khe cầu, sỏi rừng và ngưỡng trượt lốp khi vào cua gấp; trình duyệt không hỗ trợ rung vẫn `0 lỗi console`.

> **Prompt giao việc cho Agent (Phase 10):**
> ```text
> Thực hiện Phase 10 trong `master_plan_aaa_webgame.md` (v3) tại `C:\Users\chaub\.gemini\antigravity\scratch\nhatrang-driving-web`.
> (1) Nâng `src/engine-worklet.js` theo `vehicleSpec.audioProfile` (`vios_i4`, `supercar_flat6` 9000 RPM + nổ pô);
> (2) Tạo `src/audio_reverb.js` (ConvolverNode IR theo vùng + cách âm Cockpit + phím `Y` hạ/nâng kính từ `keymap.js`);
> (3) Nâng `src/audio.js` (lốp theo 4 bề mặt, âm thanh vùng rừng/biển/ga, xi-nhan, gạt mưa);
> (4) Nâng `src/gamepad.js`: GIỮ NGUYÊN `SteerController` và `updateHaptics()` (`trigger-rumble` + `dual-rumble` đã có rất đầy đủ!), KHÔNG viết lại — chỉ nối thêm tín hiệu bề mặt mới (sỏi/lá rừng/khe cầu/trượt nước), sửa 2 hardcode Vios dòng 929–935 (`frontSlipLong` → `drivenSlipLong` cho RWD và `rpm > 5000` → `redline * 0.78` cho máy 9000 RPM), và thêm UI chỉnh curve/deadzone; vô lăng chỉ hiệu chỉnh trục, không làm WebHID FFB.
> Kiểm chứng 0 lỗi AudioContext/Worklet, không rè/clipping, báo cáo bảng tham số tinh chỉnh.
> ```

---

### GIAI ĐOẠN 11: Forza Photo Mode (4K Jitter Accumulation), Replay/Rewind 60 s & Cổng Kiểm Chứng CI

- **Mục tiêu:** Chụp ảnh 4K đẹp như clip Forza ngay trong trình duyệt, tua lại & xem lại pha lái 60 giây, và khóa cứng chất lượng dự án bằng bộ test tự động 8 kịch bản vàng + GPU perf gate.
- **Phụ thuộc:** Phase 7, Phase 9, Phase 10.
- **Files chỉnh sửa / tạo mới:**
  - Tạo mới: `src/photo_mode.js` (**Phím `O`** từ `keymap.js`): camera bay tự do chống xuyên đất; tiêu cự `24/35/50/85 mm`; **Bokeh DOF `f/1.4–f/16`**; **Shutter Motion Blur** (làm mờ bánh xe quay & hậu cảnh khi chụp lúc đang chạy); chỉnh góc đánh lái bánh trước, đèn, giờ, mây, độ ướt; 6 preset LUT; **Xuất PNG 4K (3840×2160) bằng kỹ thuật cộng dồn 16–32 khung hình jitter** (siêu lấy mẫu cực sắc nét mà không cấp phát RenderTarget 8K gây WebGL Context Lost!).
  - Tạo mới: `src/replay.js` (ring buffer 60 s @ 30 Hz; **giữ `Backspace`** tua ngược Rewind khôi phục đầy đủ trạng thái vật lý Rapier của xe người chơi — vị trí, quaternion, vận tốc thẳng/góc, bánh, RPM, số — để thả tay ra lái tiếp mượt không giật; **`F8`** mở trình xem lại với camera tự do/quỹ đạo!).
  - Mở rộng: `test/visual/scenarios/` & [test/visual/run.ts](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/test/visual/run.ts) với **8 kịch bản vàng**: (1) Trần Phú ngày, (2) Trần Phú đêm mưa SSR+Lights, (3) Đèo Khánh Lê sương sớm, (4) Siêu xe trong rừng overcast (6A/6B), (5) Cockpit Vios ngày (3 gương + taplo), (6) Cockpit số R (camera lùi), (7) Đổi xe 10 lần (memory gate), (8) Ngã tư giao thông AI 30 s.
  - **Tùy chọn:** Nâng cấp nhẹ nhiệm vụ lái tự do (Taxi Nha Trang / Giao hàng) trong [src/missions.js](file:///C:/Users/chaub/.gemini/antigravity/scratch/nhatrang-driving-web/src/missions.js) chấm độ êm bằng **g-force/jerk & số lần va chạm** (không hư hại xe).

#### Tiêu chí nghiệm thu
- Photo Mode trong rừng với siêu xe (`35 mm, f/2.0`): hậu cảnh bokeh mượt, xe sắc nét; bấm "Chụp 4K" tải PNG 3840×2160 sạch HUD, **0 lỗi Context Lost** trên GPU tầm trung.
- Rewind 10 s lúc đang ôm cua Đèo Khánh Lê rồi lái tiếp: chuyển tiếp mượt, không văng xe.
- `deno task visual:run` pass cả 8 kịch bản (`0 console errors`, memory gate đạt) + `test/perf/run_gpu.ts` không tụt quá `10%` so với baseline tương ứng preset.

> **Prompt giao việc cho Agent (Phase 11):**
> ```text
> Thực hiện Phase 11 trong `master_plan_aaa_webgame.md` (v3) tại `C:\Users\chaub\.gemini\antigravity\scratch\nhatrang-driving-web`.
> (1) Tạo `src/photo_mode.js` (phím O từ keymap; free-fly cam, Bokeh DOF f/1.4–f/16, Shutter Motion Blur, chỉnh bánh/đèn/thời tiết, LUT, xuất PNG 4K bằng cộng dồn 16–32 khung jitter — KHÔNG tạo RT 2× khổng lồ);
> (2) Tạo `src/replay.js` (ring buffer 60 s @ 30 Hz, giữ Backspace Rewind khôi phục đầy đủ trạng thái vật lý Rapier xe người chơi, F8 xem lại);
> (3) Tạo 8 kịch bản vàng trong `test/visual/scenarios/` và chạy `deno task visual:run` + `test/perf/run_gpu.ts` nghiệm thu toàn diện.
> ```

---

### GIAI ĐOẠN 12 (TÙY CHỌN, LÀM SAU CÙNG): Di Trú Một Lần Sang `WebGPURenderer` + TSL

- **Lý do để cuối:** `WebGPURenderer` tự fallback về backend WebGL2 khi trình duyệt không có WebGPU, nhưng yêu cầu viết lại toàn bộ `onBeforeCompile` và pass hậu kỳ sang **TSL**. Làm 1 lần sau khi Phase 11 đã ổn định tránh gánh nặng bảo trì 2 nhánh suốt dự án.
- **Cách làm:** Kiểm kê toàn bộ shader tùy biến (`onBeforeCompile`, `ShaderMaterial`, `post_chain`) → viết lại sang TSL trên nhánh `feat/phase-12-webgpu` (tận dụng các node hậu kỳ chuẩn của Three.js) → khi 8 kịch bản vàng cho ảnh tương đương và hiệu năng GPU thật ≥ bản WebGL ở cả 2 backend thì **bỏ hẳn nhánh `WebGLRenderer`**.

---

## PHẦN IV. NGÂN SÁCH HIỆU NĂNG & QUY TẮC KỶ LUẬT MULTI-AGENT

### 4.1. Ngân sách Khung hình Khởi điểm (1920×1080 • 60 FPS = 16.6 ms — hiệu chỉnh sau khi có `baseline.json`)

**GPU (ms — đo bằng `test/perf/run_gpu.ts --uncap` trên GPU thật):**

| Pass | `Thấp` (iGPU) | `Vừa` (mặc định) | `Cao` (GTX 1660 / M1 Pro) | `Siêu Thực` (RTX 3060+) |
| :--- | :--- | :--- | :--- | :--- |
| **Shared Prepass + Velocity** | 0 (tắt) | 0 (tắt) | 1.0 | 1.2 |
| **Main Pass** (cảnh + rừng + decal + 2.5D lights) | 4.0 (scale 0.85) | 5.0 | 5.0 | 5.5 (dynamic 0.75–1.0) |
| **Bóng đổ** | 0.8 (1 tầng 1024²) | 1.2 (2 tầng) | 1.8 (CSM 3 tầng) | 2.2 (CSM 3 + PCSS + contact) |
| **Phản chiếu** | 0 (PMREM tĩnh) | 0.6 (+ planar 0.25×) | 0.8 (probe 128²) | 1.5 (probe 128² + SSR 1/2) |
| **Gương + Cam lùi** *(chỉ khi Cockpit)* | 0.6 | 1.0 | 1.3 | 1.5 |
| **Hậu kỳ & Khí quyển** | 0.5 (AgX) | 1.0 (Bloom+AgX+SMAA) | 2.0 (GTAO+TAA+AgX+FSR1) | 2.8 (+Volumetric 1/2+AutoExp) |
| **Tổng GPU (Chase / Cockpit)** | **≤ 5.3 / 5.9** | **≤ 7.8 / 8.8** | **≤ 10.6 / 11.9** | **≤ 13.2 / 14.7** |

**CPU — Main Thread (ms):**

| Hạng mục | `Thấp` | `Vừa` | `Cao` | `Siêu Thực` |
| :--- | :--- | :--- | :--- | :--- |
| Vật lý Rapier 120 Hz (~2 bước/frame) + Mặt đường | 1.6 | 1.6 | 1.9 | 1.9 |
| AI giao thông IDM + VAT Crowd + Lưới đèn 2.5D | 0.4 | 0.9 | 1.3 | 1.6 |
| Gửi lệnh vẽ (tổng mọi pass: chính + bóng + gương) | ≤ 800 calls | ≤ 1200 | ≤ 1800 | ≤ 2500 |
| **Tổng CPU Main Thread** | **≤ 6** | **≤ 7** | **≤ 8** | **≤ 9** |

> Âm thanh chạy độc lập trên AudioWorklet thread.
> **Trần VRAM ước tính:** `Thấp` ≤ 240 MB • `Vừa` ≤ 420 MB • `Cao` ≤ 680 MB • `Siêu Thực` ≤ 980 MB.
> **Trần dung lượng triển khai GitHub Pages:** toàn bộ `assets/` **≤ 700 MB**, mọi file **< 48 MB**.

---

### 4.2. 9 Quy Tắc Bắt Buộc Đính Kèm Khi Giao Việc Cho Mọi Agent

> [!CAUTION]
> Mọi Agent tham gia dự án phải tuân thủ tuyệt đối 9 quy tắc sau trước khi bàn giao:

1. **Môi trường Windows chuẩn của máy này:**
   - **KHÔNG chạy `python` trần** (Windows Store stub hỏng). Dùng Python của Blender 5.3: `& "C:\Program Files\Blender Foundation\Blender 5.3\5.3\python\bin\python.exe"`.
   - Blender CLI: `& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --python ...`.
   - Script OSM/địa lý (cần `shapely`/`pyproj`/`pillow`): `uv run --with shapely --with pyproj --with numpy python ...`.
   - Shell là Windows PowerShell 5.1: dùng `;` và kiểm tra `$LASTEXITCODE`, **không dùng `&&` hay `||`**.
2. **Đóng dấu phiên bản tự động:** Sau Phase 0.5, **cấm gõ tay `?v=`** trong câu `import`. Sửa xong chạy `tools/stamp_versions.py` để cập nhật đồng bộ `importmap` + `src/core/asset_versions.js`.
3. **Sạch Git tuyệt đối:** Không bao giờ commit `deno.lock`, `tools/bin/`, ảnh chụp tạm hay file rác; tắt mọi server chạy ngầm trước khi commit (`git status` sạch).
4. **Kiểm chứng thị giác thật:** Sau mỗi Phase, tự mở static server, chụp tối thiểu 3–5 ảnh ở góc trọng yếu, **tự đọc ảnh ra soi**, xác nhận **`0 console errors`**.
5. **Đo hiệu năng chỉ trên GPU thật:** Dùng `test/perf/run_gpu.ts` (Chrome có cửa sổ, xác nhận `UNMASKED_RENDERER_WEBGL` không phải SwiftShader, đo cả `--uncap` lẫn VSync). Tuyệt đối không lấy FPS từ headless làm kết quả hiệu năng.
6. **100% Web & Static Hosting:** Không backend runtime; chạy được trực tiếp trên GitHub Pages / `server.py`; vượt trần `700 MB` hoặc file `> 48 MB` là FAIL.
7. **Kỷ luật Hợp đồng Multi-Agent:** Cắm tính năng qua `src/features/index.js` (1 dòng), hậu kỳ qua `post_chain.js`, phím qua `keymap.js` (cấm sửa phím cũ đang chạy), xe qua `vehicle_spec.js`.
8. **Giấy phép & Bản quyền sạch:** Mọi asset ngoài phải có giấy phép cho phép phân phối lại (CC0 / CC-BY) và ghi đủ vào `docs/ASSETS_LICENSES.md`. Bản công khai **không dùng tên thương hiệu/logo thật** của hãng xe, taxi hay cửa hàng.
9. **Quy trình Git & Phạm vi bất biến:** Mỗi Phase 1 nhánh riêng (`feat/phase-0-ktx2`, `feat/phase-0.5-contracts`, `feat/phase-1-taa`...); chỉ merge vào `main` sau khi pass ảnh + test + GPU perf; nhánh làm song song phải rebase lên `main` rồi nghiệm thu lại. **Cấm thêm lại tính năng sa hình/chíp hay hư hại xe.**

---

### 4.3. Ma Trận Phân Công Model (Thuần Gemini & Phối Hợp Song Kiếm Gemini + Claude)

> [!TIP]
> **Nguyên tắc phối hợp "Song Kiếm" Gemini + Claude (tối ưu chất lượng & tránh lỗi 429 quota):**
> - **Claude Opus (Thinking):** Dành riêng cho các điểm **refactor rủi ro cao, kiến trúc hợp đồng, vật lý 120 Hz (`physics.js` 2.267 dòng) và kiểm toán chéo mã nguồn** (nhớ tránh spawn nhiều subagent đồng loạt bằng Opus để không dính 429 quota).
> - **Claude Sonnet:** Rất bén cho **TypeScript/Deno harness, công cụ build Python, UI/Cockpit JS sạch gọn, thuật toán IDM/Replay** với tốc độ nhanh và nhẹ quota hơn Opus.
> - **Gemini Carbon (`High`) / `Orchestrator (Carbon)`:** Rất mạnh cho **toán đồ họa WebGL2/GLSL/TSL dài hơi** (TAA, FSR 1, SSR, CSM, WebGPU) và kiến trúc đa file.
> - **Gemini Neon (`XHigh / High`) / `Orchestrator (Neon)`:** **Trùm mảng Thị giác + Blender 5.3 + PBR/Shader + Soi ảnh nghiệm thu** (vòng lặp Blender → render Playwright → tự soi ảnh → tinh chỉnh màu/vật liệu nhiều lượt không lo nghẽn quota).
> - **Gemini Helium (`XHigh / High`):** Cực kỳ tiết kiệm quota cho **chạy song song `/teamwork`, xử lý OSM, mở rộng asset/UI và chạy lặp CI**.
> - **Quy tắc Kiểm toán Chéo 2 Não:** Nhánh nào **Gemini viết code/shader → cho Claude đọc diff kiểm lỗi logic & edge-case**; nhánh nào **Claude viết code → cho Gemini Neon chụp ảnh & tự soi thị giác trong Chrome** trước khi merge vào `main`!

| Giai đoạn | Thuần Gemini (Khuyên dùng) | Phối hợp Gemini + Claude (Tối ưu nhất) | Tiết kiệm quota | Lý do kỹ thuật |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 0** *(KTX2 + Meshopt + CLI + AssetManager)* | `Gemini Neon (High)` | **Claude Sonnet** *(script CLI & `asset_manager.js`)* + **Gemini Neon** *(soi ảnh gương/đồng hồ)* | `Gemini Helium (High)` | Sonnet viết script CLI & kiểm tra `-noq` rất chặt; Neon soi ảnh trước/sau chuẩn xác. |
| **Phase 0.5** *(Hợp đồng tích hợp + Keymap + GPU Perf)* | `Orchestrator (Carbon)` | **Claude Opus** *(kiến trúc registry, `keymap.js`, `run_gpu.ts`)* | `Claude Sonnet` / `Gemini Neon (XHigh)` | Đúng sở trường số 1 của Opus: đọc kỹ `main.js` 1.108 dòng không bỏ sót phím/edge-case như lần soát v3. |
| **Phase 1** *(Three.js mới + MRT Prepass + Velocity TAA + FSR 1)* | `Gemini Carbon (High)` | **Gemini Carbon (High)** *(code GLSL/MRT/TAA/FSR1)* + **Claude Opus** *(review thứ tự pass & leak)* | `Gemini Neon (XHigh)` | Toán shader đồ họa + vòng lặp chụp ảnh sửa ringing/fireflies hợp Carbon/Neon nhất. |
| **Phase 2** *(CSM 3 tầng + Probe 128² + AgX/LUT)* | `Gemini Neon (XHigh)` | **Gemini Neon (XHigh)** *(CSM + Probe + soi màu ảnh thật AgX/overcast)* | `Gemini Neon (High)` | Phụ thuộc mạnh vào vòng lặp thị giác (soi bóng đổ, phản chiếu ca-pô, cân bằng màu overcast). |
| **Phase 3** *(Ưu tiên #1: Mặt đường vật lý + `SimVehicle` + Sơn xe)* | `Gemini Carbon (High)` | **Claude Opus** *(refactor `physics.js` 2.267 dòng + `surface_physics.js`)* + **Gemini Neon (XHigh)** *(Blender siêu xe + `car_materials.js`)* | `Orchestrator (Carbon)` | Tách đôi hoàn hảo: Opus giữ nguyên `< 1%` sai số vật lý Vios; Neon lo Blender & sơn clearcoat đẹp như ảnh. |
| **Phase 3B** *(Tùy chọn: Xe tải & Xe khách)* | `Gemini Helium (High)` | **Gemini Helium (High)** *(hoặc Claude Sonnet cho spec)* | `Gemini Hydrogen (High)` | Khung `SimVehicle` đã xong, chỉ chuẩn hóa model & thông số. |
| **Phase 4** *(Cockpit ETS2: Gương F4 + Taplo F2 + Gạt mưa 3D)* | `Orchestrator (Neon)` | **Claude Sonnet** *(UI F4, `infotainment.js`, `mirrors.js`)* + **Gemini Neon (High)** *(shader kính mưa 3D & gạt nước)* | `Gemini Helium (XHigh)` | Sonnet xử lý UI/state sạch sẽ; Neon cân phần shader khúc xạ giọt mưa & soi góc Cockpit. |
| **Phase 6** *(6A Đèo Khánh Lê + 6B Hòn Bà — Rừng nhiệt đới)* | `Gemini Neon (XHigh)` | **Gemini Neon (XHigh)** *(Blender 5.3 + POM/SSS + soi ảnh rừng)* + **Claude Sonnet** *(script `fetch_honba_osm_dem.py`)* | `Orchestrator (Neon)` | Nhiều vòng lặp dựng cây Blender & soi ảnh thẩm mỹ rừng Khánh Hòa — Neon xử lý mượt nhất. |
| **Phase 7** *(SSR 1/2 + Volumetrics + Lưới đèn 2.5D 16×16)* | `Gemini Carbon (High)` | **Gemini Carbon (High)** *(hoặc **Gemini Neon XHigh**)* + **Claude Sonnet** *(CPU `light_grid_2d.js`)* | `Gemini Neon (High)` | GLSL raymarch SSR/Godrays + tinh chỉnh ảnh đêm mưa hợp Carbon/Neon; lưới 2.5D JS gọn gàng với Sonnet. |
| **Phase 8** *(Đô thị Nha Trang Decals + Bó vỉa 3D + QCVN 41:2024)* | `Orchestrator (Neon)` | **Claude Sonnet** *(`build_city.py` OSM + `vn_signage.js` TT 38/2024)* + **Gemini Helium/Neon** *(decals & shop KTX2)* | `Gemini Helium (High)` | Xử lý dữ liệu địa lý Shapely/OSM chính xác với Sonnet; triển khai decal & kiểm ảnh bằng Gemini. |
| **Phase 9** *(Lane-Graph IDM + Người đi bộ VAT)* | `Gemini Neon (High)` | **Claude Opus / Sonnet** *(đồ thị làn & IDM tránh deadlock)* + **Gemini Neon** *(bake VAT Blender 5.3)* | `Gemini Helium (XHigh)` | Thuật toán giao thông IDM nhiều edge-case hợp Claude; pipeline Blender VAT hợp Neon. |
| **Phase 10** *(AudioWorklet đa động cơ + Reverb + Mở rộng `gamepad.js`)* | `Gemini Neon (High)` | **Claude Sonnet / Opus** *(nối `gamepad.js` 968 dòng + sửa 2 chỗ RWD/RPM)* + **Gemini Neon** *(DSP AudioWorklet + Reverb)* | `Gemini Helium (High)` | Claude nắm cực chắc `gamepad.js` sẵn có nên không bao giờ phá `updateHaptics()`. |
| **Phase 11** *(Photo Mode 4K Jitter + Replay/Rewind + 8 Kịch bản CI)* | `Orchestrator (Neon)` | **Claude Sonnet** *(`replay.js` Rapier state + 8 kịch bản CI)* + **Gemini Neon (High)** *(`photo_mode.js` Bokeh DOF & 4K)* | `Gemini Helium (XHigh)` | Tách rõ: trạng thái vật lý/CI giao Claude; quang học Photo Mode giao Neon. |
| **Phase 12** *(Tùy chọn: Di trú toàn bộ sang WebGPU + TSL)* | `Gemini Carbon (High)` | **Gemini Carbon (High)** + **Claude Opus** *(kiểm kê & đối chiếu tương đương từng shader)* | `Gemini Neon (XHigh)` | Di trú toàn dự án cần độ bền context dài + kiểm soát hồi quy chặt chẽ của cả 2 model mạnh nhất. |
| **Kiểm toán độc lập cuối mỗi Đợt** | `Gemini Neon (High)` | **Claude Opus/Sonnet** *(soát code/logic/memory)* + **Gemini Neon (High)** *(soi ảnh chụp Chrome)* | `Gemini Helium (Medium)` | Cặp kiểm toán chéo mạnh nhất — bắt gần như 100% cả lỗi logic lẫn lỗi hình ảnh. |


### 23/12/2026 (tối, đợt 2) — người, xe máy, nhà
- `src/nguoi_that.js`: 14 người Microsoft Rocketbox (MIT), 3 mức chi tiết, 22 xương, động tác diễn viên; đi bộ, nói chuyện, ngồi ghế nhựa, lái/ngồi sau xe máy. Mức Thấp vẫn dùng người cũ (`people_nt.js`).
- `src/vehicles_ai.js`: xe tay ga nhìn gần dựng lại (`xeGa`), xe đỗ dùng bản ít cạnh hơn (`GIAM`).
- `src/bui_cay.js`: bụi lá, khóm cỏ, nền cỏ, sân lát gạch (Quảng trường 2/4, Chợ Đầm).
- `src/house_facades.js`, `src/city_nt.js`, `src/landmark_ga.js`: ống nước, công tơ, chuồng cọp, đồ phơi, tường hông trát vá/lộ gạch, cửa sổ có khung và chớp.
- 23/12 (22h): Siêu thực bỏ kính `transmission` (vẽ lại cả cảnh lần hai), bóng 2048 ×12 mẫu, tỉ lệ vẽ 0,94. Người/xe máy ngoài khung nhìn không gửi lên card. Áo dài: `Ao_Dai_1/2` (hàm `themTa` trong `tools/char/nguoi_rocketbox.mjs`).
- 23/12 (22h20) đo lại RTX 4060 khi KHÔNG có game khác chạy cùng (1440×756 ×2, màn 120 Hz), xe đứng yên: Vừa/Cao/Siêu thực đều 116–120 ở Trần Phú, Chợ Đầm, trong xe; chợ đêm Đà Lạt Siêu thực 102. Đang chạy: Cao 115 (ngoài xe), 84 (trong xe), Siêu thực trong xe 61–110. Các số đo từ 21h15 đến 22h bị một game khác chiếm card nên thấp hơn thật, không dùng để so.
- Khựng 0,75 s khi xe vừa qua 20 km/h: chương trình nhoè chuyển động dịch giữa chừng → `postfx._dichLopAnh()` dịch sẵn lúc nạp; `bienDich()` trong `src/nguoi_that.js` làm tương tự cho người.
