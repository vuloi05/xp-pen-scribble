# InkPad Scribble ✍️

Ứng dụng ghi chú và viết đè PDF mô phỏng tính năng **Scribble trên iPad**, tối ưu đặc biệt cho bảng vẽ **XP-Pen Deco 640** (hỗ trợ cảm ứng lực 8192 mức, không độ trễ).

---

## 🚀 Cách mở và sử dụng ngay

- **Cách 1 (Khuyên dùng — Web App / PWA trên Cloudflare Pages):**
  1. Mở đường link ứng dụng (ví dụ `https://xp-pen-scribble.pages.dev`) bằng **Microsoft Edge** hoặc **Google Chrome**.
  2. Bấm nút **Cài app** trên thanh công cụ (hoặc biểu tượng *Install / Cài đặt* trên thanh địa chỉ) → ghim ra **Desktop / Start Menu / Taskbar**.
  3. Từ lần sau, mở app như phần mềm Windows bình thường (cửa sổ độc lập, **dùng offline được** cho viết tay & PDF; chỉ nhận diện Scribble mới cần Internet). Mỗi khi push code mới lên GitHub, ứng dụng sẽ tự tải bản mới và hiện thông báo **Cập nhật ngay**.

  **Cấu hình deploy trên Cloudflare Pages (chỉ làm 1 lần):**
  1. Vào Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git** và chọn repo `xp-pen-scribble`.
  2. Framework preset: **Vite**.
  3. Build command: `npm run build` · Build output directory: `dist`. (Phiên bản Node `22` được đọc tự động từ `.nvmrc`, cache headers cho PWA được cấu hình trong `public/_headers`).
  4. Bấm **Save and Deploy** là có link dùng ngay.

- **Cách 2 (Chạy cục bộ / Dev):**
  - Chạy `npm run dev` để mở tại `http://localhost:5173`.
  - Sau khi sửa code, chạy `npm run build` để cập nhật `dist/` cho launcher Windows [`InkPad.exe`](InkPad.exe).

---

## ✨ Các tính năng đã hoàn thiện

1. **Viết → Chữ tự động (Scribble như iPad - Phím `S`)**:
   - Đặt bút XP-Pen viết từ/câu, nhấc bút khoảng `0.7s` nét mực tự biến thành chữ gõ máy ngay tại vị trí vừa viết.
   - **Hỗ trợ 3 ngôn ngữ**: **Tiếng Việt** (phím `1`), **English** (phím `2`), **日本語** (Kanji/Kana - phím `3`), hoặc phím `L` để đổi vòng.
   - **Viết nối dòng**: Viết tiếp ngay bên phải dòng chữ đã chuyển, chữ mới sẽ tự ghép tiếp vào dòng đó.
   - **Gạch xoá (Scratch-out)**: Quẹt zig-zag qua lại lên dòng chữ để xoá nhanh như iPad.
   - **Thanh sửa nhanh**: Chạm vào chữ để đổi các từ gợi ý khác, phóng to/thu nhỏ cỡ chữ, sửa bàn phím hoặc bấm `↶ Nét tay` để trả lại nét vẽ gốc.

2. **Ghi chú đè lên PDF, Word (`.docx`) & dán ảnh (`Ctrl+V`)**:
   - Bấm **Mở file** (`Ctrl+O`) hoặc kéo thả file `.pdf` / `.docx` vào cửa sổ (file Word được đọc trực tiếp trên trình duyệt, chạy offline, không tải file lên server).
   - Nhấn **`Ctrl+V`** để dán ảnh chụp màn hình (`Win+Shift+S`), ảnh copy từ web/Zalo/Word, hoặc kéo thả file ảnh (`.png`, `.jpg`, `.webp`) vào trang đang xem. Có thể viết tay/Scribble/dạ quang trực tiếp đè lên ảnh; dùng công cụ **Chọn (`V`)** để kéo di chuyển, kéo 4 góc để chỉnh cỡ giữ đúng tỉ lệ, và bấm `Delete` hoặc nút **Xoá** để bỏ (tẩy `E` sẽ không xoá nhầm ảnh).
   - Hỗ trợ cuộn nhiều trang, phóng to thu nhỏ mượt mà.

3. **Bút vẽ tay chuyên dụng**:
   - **Bút mực (Phím `P`)**: Viết tay, ký tên, vẽ sơ đồ giữ nguyên nét với lực nhấn thanh đậm tự nhiên từ XP-Pen (`perfect-freehand`).
   - **Dạ quang (Phím `H`)**: Tô sáng văn bản trong PDF (chế độ hòa trộn multiply không che khuất chữ in).
   - **Tẩy (Phím `E`)**: Xóa nét vẽ hoặc chữ khi quẹt qua. Nhấn nút bên hông bút XP-Pen để tẩy nhanh tức thì.
   - **Chọn / Kéo (Phím `V`)**: Chạm để di chuyển chữ gõ máy, nhấp đúp vào chỗ trống để gõ chữ bằng bàn phím.

4. **Xuất PDF chuẩn Unicode**:
   - Bấm **Xuất PDF** (`Ctrl+S`): Giữ nguyên file PDF gốc, nhúng toàn bộ chữ gõ máy (font Unicode M PLUS 1p hỗ trợ đầy đủ Tiếng Việt và Kanji Nhật) và các nét vẽ tay vector sắc nét.
   - Bấm biểu tượng **Copy** để sao chép toàn bộ văn bản đã nhận diện sang clipboard.

---

## ⚙️ Cấu hình tối ưu cho bảng vẽ XP-Pen Deco 640

1. **Bật Windows Ink**:
   - Mở ứng dụng **XP-Pen PenTablet** trên máy tính → chọn tab **Pen** → tích chọn **Windows Ink**. Việc này cho phép trình duyệt nhận đầy đủ 8192 mức lực nhấn và tần số quét cao của bút.
2. **Tắt độ trễ giữ chuột phải của Windows**:
   - Vào **Windows Settings** → **Bluetooth & devices** → **Pen & Windows Ink** → tắt tùy chọn *"Press and hold to right-click"*. Điều này giúp việc chấm dấu tiếng Việt và viết nét ngắn không bị khựng lại.
3. **Gán phím tắt nhanh cho 8 nút ExpressKey trên XP-Pen Deco 640**:
   - K1: `S` (Bút viết thành chữ Scribble)
   - K2: `P` (Bút mực vẽ tự do)
   - K3: `E` (Tẩy)
   - K4: `V` (Chọn & Di chuyển)
   - K5: `Ctrl+Z` (Hoàn tác)
   - K6: `Ctrl+Y` (Làm lại)
   - K7: `L` (Đổi nhanh ngôn ngữ Việt / Anh / Nhật)
   - K8: `Ctrl+S` (Xuất PDF)
