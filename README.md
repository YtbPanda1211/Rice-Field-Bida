# 🎱 Rice Field Bida — Hệ thống quản lý quán bida

Trang web quản lý quán bida đầy đủ: tính giờ bàn, tính tiền, gọi đồ uống tự trừ tồn kho,
chấm điểm QR, báo cáo doanh thu, audit trail chống gian lận — giao diện chủ đề bàn bida
(mài xanh, gỗ, vàng đồng), responsive cho quầy và mobile.

## Giao diện (Theme)

Topbar có nút **🎨** mở bộ chọn giao diện — **8 phong cách bida**, mỗi theme có màu sắc riêng + texture nền + kiểu khung/card + hiệu ứng, thiết lập được lưu:

| Theme | Phong cách | Điểm nhấn |
|---|---|---|
| **Mài Xanh** | Bida truyền thống — nỉ xanh + vàng đồng (mặc định) | texture chấm tròn mờ |
| **Đêm Neon** | Bóng đêm | glassmorphism, grid điện tử, bóng phát sáng |
| **Gỗ Ấm** | Gỗ amber — ấm cúng như quán cà phê | nền sọc chéo, khung ấm |
| **Nỉ Đỏ** | Billiards đỏ — nỉ đỏ đậm chất bida | hiệu ứng ánh tối |
| **Bạc Nhạt** | Tông sáng — mát mẻ, dễ nhìn | white card, điểm xám |
| **Xanh Lá** | Mint tươi | nền chấm sáng, xanh mướt |
| **Đen Vàng** | Hoàng gia — kim loại đen + vàng | khung rực rỡ |
| **Tím Đêm** | Quán đêm — ánh tím lấp lánh | glassmorphism, khung tím |

## Chạy

```bash
cd rice-field-bida
python3 -m http.server 8000 --bind 0.0.0.0
# mở http://localhost:8000
```

Dữ liệu lưu trong `localStorage` (mô phỏng backend/DB). Nút **⚙ Quản trị → Sao lưu/Khôi phục**
dùng file JSON; có thể reset lại demo anytime.

## Cấu trúc

```
index.html              Shell + router (#/floor, #/score, #/reports, #/admin, #/qr/<sessionId>)
css/styles.css          Theme bàn bida, responsive
js/db.js                Data layer (mô phỏng backend): bảng riêng, atomic close bill, audit, kho
js/utils.js             money/time format, toast, modal, in bill, QR
js/app.js               Router, realtime ticker (đồng hồ nhảy dây), offline queue + sync chống xung đột
js/views/floor.js       Sân bida: mở/đóng bàn, order, chốt bill, chuyển/gộp/tách, tạm dừng
js/views/score.js       QR chấm điểm: phiên theo bàn, +/- điểm, undo, reset, khóa sau chốt
js/views/reports.js     Báo cáo: doanh thu tiền bàn + đồ uống, theo giờ, theo bàn, theo ngày
js/views/admin.js       Quản trị: danh mục/giá, bàn/giá, config tính tiền, kho, khách quen, audit, phân quyền
assets/qrcode.min.js    QR offline
```

## Bảng tính năng ↔ yêu cầu

| Yêu cầu | Implement |
|---|---|
| Mở/đóng bàn, đồng hồ nhảy dây liên tục | Sân bida + ticker 1s, `start_time` timestamp |
| Chốt bill ra tổng tiền giờ bàn | `closeTable` atomic (mutex + version), snapshot tổng |
| Gọi đồ cộng dồn vào bill bàn, tự trừ tồn kho | Order panel + `addOrder`, chặn tồn kho âm |
| Chấm điểm QR: quét, chọn tên, cộng/trừ, lưu lịch sử | `#/qr/<sessionId>` + phiên gắn theo vòng đời bàn |
| Tổng hợp doanh thu cuối ngày | Báo cáo (tiền bàn + đồ uống + phụ phí − giảm giá, theo giờ/bàn/ngày) |
| Tính giờ & đồng bộ thời gian | block/phút + làm tròn, giờ cao điểm, tạm dừng, lưu timestamp chuẩn |
| Chuyển bàn / đổi loại bàn | Chuyển bàn: giữ mốc giờ hoặc tính lại giá mới |
| Gộp / tách bill | Gộp bill (2 bàn mở), tách bill (chọn món ra bill mới) |
| Khách quen / công nợ / gói giờ trả trước | Khách quen + công nợ theo tên/SĐT; gói trả trước tách riêng, không lệch doanh thu |
| Phụ phí riêng tách dòng | Phụ phí (cơ xịt/bóng/phòng/tip) là dòng riêng |
| Tốc độ thao tác 1–2 chạm | Nút lớn, luồng trực tiếp |
| Offline/rớt mạng, đồng bộ chống xung đột | Nút pill "Trực tuyến/Offline" — xếp hàng cục bộ, sync lại & báo xung đột |
| Phân quyền | Nhân viên chỉ bàn/order/chốt ca; quản lý xem báo cáo/tồn kho/audit |
| In bill & cấu hình trực tiếp | In bill (kèm mã bill chống nhầm bàn); config menu/giá/bàn/config tính tiền |
| QR chấm điểm: khóa sau chốt, chống spam/sửa lén | Phiên tự khóa khi chốt; rate limit; xác thực phiên; undo 1 chạm; reset ván; đổi tên; chế độ pool/libre/carom |
| Tách log giao dịch khỏi báo cáo | Log gốc (audit/stockLogs) tách riêng khỏi tổng hợp |
| Kiểm soát tồn kho âm, cảnh báo hết hàng, hoàn trả đúng chiều | Bán chặn âm, hủy/trả món hoàn kho, cảnh báo tồn kho thấp |
| Lịch sử biến động kho | nhập / bán / trả / kiểm kê / hao hụt |
| Audit trail bắt buộc | Mọi thao tác nhạy cảm kèm người + lý do + mốc thời gian |
| Cảnh báo bất thường | Bàn chạy > 8h, thao tác nhạy mật gần đây, kiểm tra cuối ca |
| Hạn chế sửa tay dữ liệu đã chốt | Bill đã chốt chỉ mở lại có lý do (khóa time-window) |
| Mã bill chống nhầm bàn / tái sử dụng | `RFB-XXX-YYYY` kèm bill in |
| Chốt ca lưu snapshot | Bill lưu payment snapshot (tiền mặt/chuyển khoản/giảm giá/công nợ) |
| Sao lưu + khôi phục | Export/import JSON |
| Chịu tải realtime | Ticker client-side, polling nhẹ, offline queue — MVP demo cho quy mô quán |

## Tài khoản & mật khẩu

- Mỗi tài khoản có mật khẩu riêng. **Chuyển sang tài khoản khác phải nhập đúng mật khẩu**
  (sidebar "Đang hoạt động" hoặc nút "Dùng" trong Quản trị → Phân quyền).
- Mật khẩu demo có sẵn cho 3 tài khoản ban đầu: **`123456`**。
- **Tạo tài khoản mới**: nhập mật khẩu **ít nhất 4 ký tự**; **bỏ trống = không có mật khẩu**
  (tài khoản đó chưa đăng nhập được — vào Quản trị → Phân quyền → Chỉnh sửa để đặt mật khẩu).
  Trên danh sách phân quyền có badge **(không có mật khẩu)** cho các tài khoản chưa đặt mật khẩu.
- Quản trị → Phân quyền: **Tạo tài khoản mới** (tên, vai trò, mật khẩu — bỏ trống dùng mặc định **123456**),
  **Chỉnh sửa** (tên, vai trò, đổi mật khẩu) và **Xóa** tài khoản. Tài khoản mới xuất hiện ngay trong
  trình chọn tài khoản ở sidebar. Tất cả ghi **audit trail**.
- Mọi lần đăng nhập thành công/thất bại và chỉnh sửa/xóa tài khoản đều ghi **audit trail**.
- **Audit trail có chức năng xóa lịch sử** (Quản trị → Audit trail): xóa từng dòng (có lý do),
  xóa toàn bộ, tìm kiếm và lọc theo hành động. Mỗi lần xóa được ghi lại 1 dòng audit riêng.

## Lưu ý giới hạn (MVP demo)

- Dữ liệu lưu client-side (localStorage) — cho demo/quán quy mô nhỏ. Để triển khai thật,
  backend cần thay layer này bằng API + DB thật, giữ nguyên contract (atomic close, audit, kho).
- Auth/phân quyền demo ở mức cục bộ: mật khẩu hash đơn giản + xác thực client-side;
  production cần session + role + bcrypt/argon2 ở backend.
