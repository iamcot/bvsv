# Xác thực và phân quyền theo phạm vi (P1-01, P1-02, P1-03)

## Đăng nhập

- `POST /api/auth/login` `{ username, password, client: "web"|"mobile", deviceId? }`. Web: refresh token nằm trong cookie `bvsv_rt` (httpOnly, SameSite=Lax, Path `/api/auth`), body chỉ có access token. Mobile: cả hai token trong body.
- Access token JWT HS256, 15 phút (`JWT_SECRET` bắt buộc ≥ 32 ký tự). Refresh token ngẫu nhiên, lưu **băm SHA-256** ở bảng `sessions`, 30 ngày, **dùng một lần** (xoay vòng); dùng lại token cũ bị từ chối.
- `POST /api/auth/refresh`, `POST /api/auth/logout` (thu hồi ngay access token của phiên), `POST /api/auth/change-password` (đăng xuất mọi phiên khác), `GET /api/auth/me` (người dùng, quyền, phạm vi).
- Sai `MAX_FAILED_LOGINS` (5) lần liên tiếp: khóa tạm `LOGIN_LOCKOUT_SEC` (15 phút) theo tên đăng nhập, trả 429. Trạng thái trong **bộ nhớ một tiến trình**; khi chạy nhiều tiến trình phải chuyển sang Redis. `users.status = locked` là khóa của quản trị.
- Mật khẩu băm scrypt (`@bvsv/db`). Lỗi sai tên/mật khẩu trả cùng một thông điệp, có băm giả để không lộ tài khoản tồn tại.

## Web (P1-01)

`apps/web/lib/auth.ts`: access token chỉ giữ trong bộ nhớ trình duyệt; refresh token ở cookie `bvsv_rt` (JS không đọc được). Trình duyệt gọi cùng origin `/api/*`, Next rewrite sang NestJS. `AuthProvider` ở layout quản trị gọi refresh + `/auth/me` khi tải trang, chưa có phiên thì chuyển về `/dang-nhap`. Các lời gọi refresh đồng thời được gộp vì refresh token dùng một lần. Đăng xuất gọi `/auth/logout` rồi về trang đăng nhập.

## Mặc định chặn

`AuthGuard` đăng ký toàn cục: mọi route phải có Bearer hợp lệ trừ khi đánh dấu `@Public()` (chỉ `/health` và login/refresh). Quyền khai báo bằng `@RequirePermissions('people.write')`; vai trò mang quyền dạng `module.action` (xem `packages/db/src/roles.ts`), `*` là mọi quyền. Controller lấy ngữ cảnh bằng `@Auth()` (user, permissions, scope).

## Phạm vi (scope)

Hàm thuần `resolveScope` ở `packages/shared/src/scope.ts` (có test ma trận). Quy tắc đã chốt khi cài đặt:

- Vai trò **cấp đơn vị** (`admin`, `leadership`, `hr_head`, `hr_branch`, `accountant`): thấy mọi mục tiêu của nhánh `user_roles.org_unit_id` và con cháu.
- Vai trò **cấp mục tiêu** (`field_officer`, `site_commander`): gắn chi nhánh nhưng **chỉ thấy mục tiêu được giao** ở `user_sites` còn hiệu lực theo ngày công giờ VN.
- Ủy quyền hiệu lực trong `[from_at, to_at)` cộng thêm quyền của người ủy quyền; **không chuỗi**.
- Nhân viên thấy được nếu thuộc đơn vị mình quản lý, hoặc có biên chế (`assignments`) / điều động `active` tới mục tiêu trong phạm vi.
- API: `scope/scope-where.ts` (`siteWhere`, `employeeWhere`, `orgUnitWhere`) là điều kiện Prisma bắt buộc cho repository nghiệp vụ. Ngữ cảnh cache bộ nhớ **60 giây** (khóa tài khoản / đổi quyền có hiệu lực trong tối đa 1 phút). ADR ghi Redis 5 phút; chưa cần Redis cho đến khi chạy nhiều tiến trình.

## Nhật ký

`AuditService.append` nối chuỗi hash (`sha256(prevHash + nội dung chuẩn hóa)`) trong transaction khóa dòng cuối. Ghi: đăng nhập, đăng nhập sai (không lưu mật khẩu), đăng xuất, đổi mật khẩu. `pnpm --filter @bvsv/api audit:verify` (sau build) báo dòng đầu tiên bị sửa/xóa. `AuditService.logAccess` ghi `access_logs` khi xem dữ liệu nhạy cảm.

## Chưa làm

- Quản lý thiết bị mobile (duyệt thiết bị mới): login chỉ từ chối thiết bị đã `revoked` (P1-14).
- Trang quản trị người dùng/giao mục tiêu/ủy quyền (P1-16).
- Chưa chạy thử với MySQL 8.4 thật: bản bộ nhớ đã test, `PrismaAccessRepo`/`PrismaAuditRepo` chưa có test tích hợp.
- Ghi audit cho thay đổi dữ liệu nghiệp vụ nằm ở từng module khi viết.
