# apps/mobile

App cho cán bộ chỉ huy (Expo SDK 58 / React Native 0.88 + expo-router). **Dữ liệu giả, chưa nối API** (kho trạng thái ở `src/store.tsx`, dữ liệu ở `src/data/mock.ts`).
Thiết kế: [`docs/06-ui-ux.md`](../../docs/06-ui-ux.md), mockup: [`docs/mockup/`](../../docs/mockup/index.html).

## Chạy thử

```bash
pnpm --filter @bvsv/mobile dev          # Expo; quét QR bằng Expo Go hoặc bấm w để mở trên web
pnpm --filter @bvsv/mobile export:web   # xuất bản web tĩnh vào apps/mobile/dist
```

**Chế độ:** đặt `EXPO_PUBLIC_API_URL` (vd. `http://192.168.1.10:4000/api`, xem `.env.example`) để đăng nhập qua API thật; để trống thì chạy chế độ dùng thử.

- Có API: `POST /auth/login` (`client: "mobile"`, `deviceId` sinh một lần và lưu), refresh token trong body, lưu bằng `expo-secure-store` (Keychain/Keystore; trên web chỉ dev dùng localStorage), access token chỉ giữ trong RAM, tự `refresh` khi gặp 401, mở lại app khôi phục phiên. Lớp gọi API ở `src/api/client.ts` (có test); `withFallback(path, mock)` dùng dữ liệu giả cho endpoint server chưa có (404/405/501/mất mạng), lỗi khác (403, 422…) vẫn báo ra.
- Dữ liệu thật đã nối: `GET /sites` + `/sites/:id/posts` (mục tiêu, vị trí, chốt lẻ = `isSingleGuard`), `GET /roster?from=hôm nay&to=hôm nay` (quân số + giờ ca), `GET /people?q=` (tìm nhân sự trong phạm vi quyền). Mapper ở `src/api/mappers.ts` (có test). Cần quyền `sites.read`, `roster.read`, `people.read`. Chưa có API chấm công/điều động/cảnh báo: lượt chấm, lệnh điều động chỉ lưu trên máy trong phiên, cảnh báo trống khi dùng dữ liệu thật. Server không trả định biên theo vị trí nên mỗi vị trí tạm tính 1 người; cấp chỉ huy suy ra từ chức danh.
- Không API: đăng nhập thử `quang.tm` / `saovang`. Đồng hồ mô phỏng 10/12/2026 08:10 (giờ VN), chạy tiếp theo thời gian thực.

## Đã có (giao diện + luật phía app)

- **Camera thật** (`expo-camera`): quét QR thẻ (token `BVSV:<mã>`; thẻ ngoài danh sách ca bị báo, chống quét lặp) và chụp ảnh kèm. Không có camera/quyền thì chọn thẻ từ danh sách, dùng ảnh giả lập.

- Đăng nhập, 4 tab: **Ca** (quân số theo vị trí, thiếu/đủ, đếm ngược ca), **Tìm người** (theo cấp chỉ huy, khu vực, tìm không dấu), **Cảnh báo** (nhận, điều người thay, đóng kèm lý do), **Tôi**.
- Chấm công hộ: QR + ảnh kèm (bắt buộc), chọn tay + lý do (giới hạn 5 lượt/tháng, gắn cờ), chấm ra; kiểm tra cửa sổ ca (mở trước 60 phút, khóa sau ca).
- Chấm hộ từ xa chỉ cho mục tiêu chốt lẻ: ghi chú cuộc gọi + ảnh nhận ca, gắn cờ.
- Điều động đột xuất: người cùng cán bộ có hiệu lực ngay; người của cán bộ khác/chi nhánh khác/ngoài danh sách thành **lệnh nháp chờ xác nhận**.
- Hàng đợi offline (giả lập mất mạng, đồng bộ lại).

## Chưa có (giữ chỗ)

- Nhận diện khuôn mặt (nút "sắp có", hoãn theo yêu cầu).
- Tải ảnh kèm lên storage (hiện giữ URI cục bộ trong lượt chấm), token QR thật (bản giả: token = mã nhân viên).
- Dữ liệu nghiệp vụ qua API, duyệt thiết bị mới, push, SQLite offline thật (P2-07), geofence/GPS.
- Luật ở `src/lib/rules.ts` chỉ để phản hồi sớm; server vẫn là nơi kiểm tra chính (P2-03).
