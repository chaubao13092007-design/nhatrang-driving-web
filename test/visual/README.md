# Kịch bản vàng

9 tệp `scenarios/golden-*.json`. Luôn hỏng khi có lỗi trang, `console.error` hoặc một bước `check` không đạt; ảnh
chỉ được so khi cùng card đồ hoạ với ảnh chuẩn (khác card: báo "khác máy"). Ngưỡng lệch: 2 % số điểm ảnh.

**Chưa có ảnh chuẩn trong git.** Chụp trên máy có GPU, sau khi nhánh chính đã ổn định hình ảnh.

```bash
python3 -m http.server 3400          # ở thư mục gốc dự án, cửa sổ riêng
deno run -A npm:playwright@1.63.0 install chromium   # chỉ lần đầu
VISUAL_TEST_GPU=1 VISUAL_TEST_BASE_URL=http://localhost:3400 deno task visual:run golden-01-tranphu-ngay
```

PowerShell: đặt `$env:VISUAL_TEST_GPU=1; $env:VISUAL_TEST_BASE_URL="http://localhost:3400"` rồi chạy `deno task`.

- Liệt kê tên các kịch bản sau `visual:run`; không ghi tên thì chạy hết (gồm cả `nhatrang-doi-gio` cũ).
- Chưa có ảnh chuẩn thì lần chạy sạch lỗi sẽ ghi vào `golden/<tên>/`. **Mở từng ảnh xem**, rồi mới commit.
- Kiểm tra `renderer` trong `manifest.json` đúng là card thật (không phải SwiftShader).
- Chụp lại: xoá `golden/<tên>/` rồi chạy lại. Nhận một ảnh mới đã lệch: `deno task visual:accept <tên> anh`.
- Ảnh mới và ảnh khác biệt nằm trong `.parallax/golden-out/`.
