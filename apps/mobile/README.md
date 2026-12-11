# apps/mobile

> **Đã dừng phát triển (11/12/2026, docs/08 D3):** điểm danh chuyển sang web Next.js, trang gốc `/` của `apps/web`; quản trị ở `/quan-tri`. Thư mục này giữ làm tham chiếu logic (hàng đợi offline `src/lib/outbox.ts`, chấm hộ từ xa, GPS, camera/QR, client API `src/api/client.ts`, luật ở `src/lib`), không sửa thêm.

App cho cán bộ chỉ huy (Expo SDK 58 / React Native 0.88 + expo-router). **Dữ liệu giả, chưa nối API** (kho trạng thái ở `src/store.tsx`, dữ liệu ở `src/data/mock.ts`).
Thiết kế: [`docs/06-ui-ux.md`](../../docs/06-ui-ux.md), mockup: [`docs/mockup/`](../../docs/mockup/index.html).

## Chạy thử

```bash
pnpm --filter @bvsv/mobile dev          # Expo; quét QR bằng Expo Go hoặc bấm w để mở trên web
pnpm --filter @bvsv/mobile export:web   # xuất bản web tĩnh vào apps/mobile/dist
```

**Chế độ:** đặt `EXPO_PUBLIC_API_URL` (vd. `http://192.168.1.10:4000/api`, xem `.env.example`) để đăng nhập qua API thật; để trống thì chạy chế độ dùng thử.

- Có API: `POST /auth/login` (`client: "mobile"`, `deviceId` sinh một lần và lưu), refresh token trong body, lưu bằng `expo-secure-store` (Keychain/Keystore; trên web chỉ dev dùng localStorage), access token chỉ giữ trong RAM, tự `refresh` khi gặp 401, mở lại app khôi phục phiên. Lớp gọi API ở `src/api/client.ts` (có test); `withFallback(path, mock)` dùng dữ liệu giả cho endpoint server chưa có (404/405/501/mất mạng), lỗi khác (403, 422…) vẫn báo ra.
- Dữ liệu thật đã nối: `GET /sites` + `/sites/:id/posts` (mục tiêu, vị trí, chốt lẻ = `isSingleGuard`), `GET /roster?from=hôm nay&to=hôm nay` (quân số + giờ ca), `GET /people?q=` (tìm nhân sự trong phạm vi quyền). Mapper ở `src/api/mappers.ts` (có test). Cần quyền `sites.read`, `roster.read`, `people.read`.
- **Chấm công thật** (`docs/ops/cham-cong-api.md`): bảng ca `GET /attendance/sites/:id/board` (định biên, đã vào/thiếu theo vị trí; làm mới mỗi 45 giây và sau mỗi lượt chấm; mục tiêu không có quyền bảng ca thì lùi về `/roster`). Chấm vào/ra: tải ảnh `POST /uploads/attendance-photo` (thân thô) rồi `POST /attendance/events` với `idempotencyKey`, GPS (`expo-location`, gửi kèm `mockLocation`); chấm hộ từ xa gửi `note` + `callAt`. Lỗi nghiệp vụ của server (`body.code`/`message`) hiện nguyên văn. Cần ảnh thật khi chấm với máy chủ (ảnh "giả lập" chỉ dùng ở chế độ dùng thử).
- **Offline thật** (`src/lib/outbox.ts`, lưu AsyncStorage, sống qua tắt app): mất mạng thì lượt chấm vào hàng đợi với `idempotencyKey` cố định, `offline: true`, `deviceAt`; tự gửi lại mỗi 30 giây hoặc bấm "Đồng bộ ngay", gửi đúng thứ tự, dừng ở lỗi mạng; lượt bị server từ chối vì nghiệp vụ (ca đã khóa…) bị bỏ khỏi hàng đợi và báo trên màn Hàng đợi. Chưa có kiểm tra lệch giờ bằng đồng hồ đơn điệu (P2-07).
- **Điều động đột xuất thật**: `POST /dispatches` (cần chọn người trong hệ thống qua ô tìm; ca lấy từ bảng ca của mục tiêu nhận), `GET /dispatches`, `/confirm`, `/cancel`. Người cùng phạm vi có hiệu lực ngay, người khác thành lệnh nháp (người tạo vẫn chấm được); nút Xác nhận chỉ hiện khi server cho phép (`canConfirm`).
- **Tự đăng ký** (`POST /auth/register`, công khai): nút "Đăng ký" ở màn đăng nhập (chỉ khi có API) nhập CCCD (12 số, hoặc 9 số), SĐT, mật khẩu ≥ 8 ký tự; không trả token, đăng ký xong điền sẵn SĐT làm tên đăng nhập. Mọi lỗi 400 hiện một câu chung (không lộ lý do), 429 báo thử quá nhiều lần. Tài khoản mới chưa có quyền (`/auth/me` trả `permissions: []`) thì app hiện màn "Đang chờ quản lý cấp quyền" với nút Kiểm tra lại.
- **Đổi mật khẩu bắt buộc**: login/refresh trả `mustChangePassword: true` (hoặc mọi API trả 403 `password_change_required`) thì app chỉ cho vào màn "Đổi mật khẩu" (`POST /auth/change-password`, ≥ 8 ký tự, khác mật khẩu cũ); đổi xong dùng tiếp token hiện tại và nạp dữ liệu. Chưa có mục đổi mật khẩu tự nguyện trong tab Tôi.
- **Đơn giải trình** (`/requests`): khi server từ chối chấm vì ca đã khóa (`code: locked`) màn chấm hiện nút "Lập đơn giải trình" (quên chấm vào/ra/khác, giờ đề xuất đổi sang ISO theo ngày công, ca qua đêm đúng ngày bắt đầu); mục Tôi → "Đơn giải trình của tôi" liệt kê (`view=mine`) và cho hủy đơn đang chờ. Chưa làm loại `wrong_person` và `dispatch`, chưa đính kèm ảnh.
- **Cảnh báo thật** (`/alerts`, `/notifications`): tab Cảnh báo lấy cảnh báo đang mở (`active=true`), làm mới mỗi 45 giây và mỗi lần mở tab, badge là số cảnh báo đang mở; hiện cấp leo thang; Nhận xử lý (`/ack`), Đóng kèm lý do (`/close`), Điều người thay = tạo lệnh điều động rồi `/reassign {dispatchId}` để đóng kèm liên kết. Thông báo chưa đọc hiện thành dòng báo và được đánh dấu đã đọc khi mở tab. Push thật chưa có (server chưa nối kênh `push`).
- Chưa gắn nút hủy lượt chấm (`/events/:id/void`). Server không trả định biên theo vị trí nên mỗi vị trí tạm tính 1 người; cấp chỉ huy suy ra từ chức danh.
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
