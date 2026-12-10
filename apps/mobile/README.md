# apps/mobile

App cho cán bộ chỉ huy (Expo SDK 58 / React Native 0.88 + expo-router). **Dữ liệu giả, chưa nối API** (kho trạng thái ở `src/store.tsx`, dữ liệu ở `src/data/mock.ts`).
Thiết kế: [`docs/06-ui-ux.md`](../../docs/06-ui-ux.md), mockup: [`docs/mockup/`](../../docs/mockup/index.html).

## Chạy thử

```bash
pnpm --filter @bvsv/mobile dev          # Expo; quét QR bằng Expo Go hoặc bấm w để mở trên web
pnpm --filter @bvsv/mobile export:web   # xuất bản web tĩnh vào apps/mobile/dist
```

Đăng nhập thử: `quang.tm` / `saovang`. Đồng hồ mô phỏng 10/12/2026 08:10 (giờ VN), chạy tiếp theo thời gian thực.

## Đã có (giao diện + luật phía app)

- Đăng nhập, 4 tab: **Ca** (quân số theo vị trí, thiếu/đủ, đếm ngược ca), **Tìm người** (theo cấp chỉ huy, khu vực, tìm không dấu), **Cảnh báo** (nhận, điều người thay, đóng kèm lý do), **Tôi**.
- Chấm công hộ: QR + ảnh kèm (bắt buộc), chọn tay + lý do (giới hạn 5 lượt/tháng, gắn cờ), chấm ra; kiểm tra cửa sổ ca (mở trước 60 phút, khóa sau ca).
- Chấm hộ từ xa chỉ cho mục tiêu chốt lẻ: ghi chú cuộc gọi + ảnh nhận ca, gắn cờ.
- Điều động đột xuất: người cùng cán bộ có hiệu lực ngay; người của cán bộ khác/chi nhánh khác/ngoài danh sách thành **lệnh nháp chờ xác nhận**.
- Hàng đợi offline (giả lập mất mạng, đồng bộ lại).

## Chưa có (giữ chỗ)

- Nhận diện khuôn mặt (nút "sắp có", hoãn theo yêu cầu), camera/quét QR thật (đang là giả lập), ảnh thật.
- Nối API/đăng nhập thật (P1-01), thiết bị, push, SQLite offline thật (P2-07), geofence/GPS.
- Luật ở `src/lib/rules.ts` chỉ để phản hồi sớm; server vẫn là nơi kiểm tra chính (P2-03).
